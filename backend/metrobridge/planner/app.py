"""Planner (Condense Transform): which buses go where, and the controller's approval.

Stages (IDs match frontend/src/lib/pipelineStages.ts):
  bus_pool          trust + diversion cost per bus; busy routes protected (bus-pool)
  corridor_planner  activates and sizes shuttle corridors from live demand (corridor-demand)
  deployment_plan   lowest-cost trusted buses per corridor; plan versions; approve / edit /
                    reject from `controller-actions` (1 partition → processed in order, so a bus
                    can never be booked twice); approved buses go to `dispatch`
"""

import math
from dataclasses import dataclass, field
from typing import Any

from metrobridge.common.config import Settings
from metrobridge.common.corridors import (
    CORRIDORS, CORRIDOR_BY_ID, PEOPLE_PER_BUS, SHUTTLE_CAPACITY, corridor_waiting, cycle_minutes,
    eta_minutes, nearest_stop,
)
from metrobridge.common.envelope import ist_iso, parse_ms
from metrobridge.common.kafka import Publisher
from metrobridge.common.log import get_logger
from metrobridge.common.network import DEPOT_BY_ID, ROUTE_BY_ID, STATION_IDS
from metrobridge.common.transform import Transform

STAGES = ["bus_pool", "corridor_planner", "deployment_plan"]
STALE_AFTER_MS = 60_000
COST_RANK = {"none": 0, "low": 1, "medium": 2, "high": 3}
MIN_CORRIDOR_WAITING = 100
REPLAN_AFTER_REJECT_MIN = 3
POOL_EVERY_S = 3
PROJECT_MIN = 15  # size corridors for the crowd expected when buses arrive, not the crowd now


@dataclass
class Bus:
    id: str
    status: dict[str, Any] = field(default_factory=dict)
    pos: tuple[float, float] | None = None
    last_gps_ms: float = 0.0


class Planner(Transform):
    name = "planner"
    stages = STAGES
    inputs = ["demand", "bus-status", "bus-telemetry", "controller-actions"]

    def reset(self) -> None:
        self.buses: dict[str, Bus] = {}
        self.waiting: dict[str, float] = {s: 0.0 for s in STATION_IDS}
        self.growth: dict[str, float] = {s: 0.0 for s in STATION_IDS}
        self.affected: set[str] = set()
        self.incident_id: str | None = None
        self.decision: str | None = None
        self.plan: dict[str, Any] | None = None  # current plan (pending or approved)
        self.plan_count = 0
        self.revision = 1
        self.replan_at_ms: float | None = None
        self.ticks = 0

    # ------------------------------------------------------------------ routing

    def handle(self, topic: str, rec: dict[str, Any]) -> None:
        d = rec.get("data") or {}
        if topic == "bus-status":
            self.meter.record_in("bus_pool", rec)
            bus = self.buses.setdefault(d.get("bus_id", "?"), Bus(d.get("bus_id", "?")))
            bus.status = d
            if bus.pos is None and isinstance(d.get("lat"), (int, float)):
                bus.pos = (d["lat"], d["lng"])
            try:
                # The bus's own report of its last fix (in order per bus): an older value means
                # GPS has stopped, so take it as is.
                bus.last_gps_ms = parse_ms(d["last_gps_ts"])
            except (KeyError, ValueError, TypeError):
                pass
        elif topic == "bus-telemetry":
            self.meter.record_in("bus_pool")
            bus = self.buses.setdefault(d.get("bus_id", "?"), Bus(d.get("bus_id", "?")))
            bus.pos = (d["lat"], d["lng"])
            bus.last_gps_ms = self.now_ms
        elif topic == "demand":
            self._demand(rec)
        elif topic == "controller-actions":
            self._action(rec)

    def _demand(self, rec: dict[str, Any]) -> None:
        t, d = rec.get("type"), rec.get("data") or {}
        if t == "station-demand":
            self.meter.record_in("corridor_planner")
            self.waiting[d["station_id"]] = float(d.get("waiting_est", 0))
            self.growth[d["station_id"]] = float(d.get("growth_per_min", 0))
            if d.get("affected"):
                self.affected.add(d["station_id"])
            else:
                self.affected.discard(d["station_id"])
        elif t == "disruption-impact":
            self.incident_id = d.get("incident_id")
            self.affected = set(d.get("affected", []))
        elif t == "deploy-decision":
            self.meter.record_in("corridor_planner", rec)
            self.incident_id = d.get("incident_id", self.incident_id)
            self.decision = d.get("decision")
            if self.decision == "deploy" and self.plan is None and self.replan_at_ms is None:
                self._make_plan()

    def on_tick(self) -> None:
        self.ticks += 1
        if self.replan_at_ms is not None and self.now_ms >= self.replan_at_ms:
            self.replan_at_ms = None
            self.revision += 1
            self._publish_decision("deploy", ["✓ Queues still rising", "✓ Revised plan ready"])
            self._make_plan(revised=True)
        if self.ticks % POOL_EVERY_S == 0:
            for bus in self.buses.values():
                self._publish_pool(bus)
            if self.plan:
                self._publish_corridors()
                if self.plan["status"] == "pending":
                    self._check_plan_buses()

    # ------------------------------------------------------------------ bus_pool

    def trusted(self, bus: Bus) -> bool:
        return self.now_ms - bus.last_gps_ms <= STALE_AFTER_MS

    @staticmethod
    def cost(bus: Bus) -> str:
        cls, load = bus.status.get("class"), bus.status.get("load_pct", 0)
        if cls == "spare":
            return "none"
        if cls == "busy" or bus.status.get("route_protected"):
            return "high"
        if cls == "finishing":
            return "medium" if load > 40 else "low"
        return "low"

    def _reasons(self, bus: Bus) -> list[str]:
        s = bus.status
        if not self.trusted(bus):
            age = round((self.now_ms - bus.last_gps_ms) / 60000) if bus.last_gps_ms else None
            return [f"⚠ GPS stale ({age} min): excluded" if age else "⚠ GPS stale: excluded"]
        if self.cost(bus) == "high":
            return [f"✗ {s.get('route_name') or 'Route'} is {s.get('load_pct')}% full: protected"]
        if self.cost(bus) == "medium":
            return [f"✗ Mid-trip, {s.get('load_pct')}% full: kept on its route"]
        return {
            "spare": [f"✓ {s.get('depot_name') or 'Depot'} spare: no route impact"],
            "finishing": ["✓ Trip ends nearby"],
            "light": [f"✓ Light route ({s.get('load_pct')}% full)"],
        }.get(s.get("class"), [])

    def _publish_pool(self, bus: Bus) -> None:
        s = bus.status
        if not s:
            return
        data = {
            "bus_id": bus.id,
            "class": s.get("class"),
            "diversion_cost": self.cost(bus),
            "trusted": self.trusted(bus),
            "last_gps_ts": ist_iso(bus.last_gps_ms or self.now_ms),
            "eta_min": {sid: max(1, round(eta_minutes(bus.pos, sid))) for sid in sorted(self.affected)} if bus.pos else {},
            "reasons": self._reasons(bus),
        }
        if s.get("route_name"):
            data["route"] = s["route_name"]
        if s.get("depot_name"):
            data["depot"] = s["depot_name"]
        if isinstance(s.get("load_pct"), (int, float)):
            data["load_pct"] = s["load_pct"]
        self.out("ui-events", "bus-pool", data, key=bus.id, stage="bus_pool")

    # ------------------------------------------------------------------ corridor_planner

    def _active_corridors(self) -> list[dict[str, Any]]:
        projected = {s: self.waiting[s] + max(0.0, self.growth[s]) * PROJECT_MIN for s in self.waiting}
        out = []
        for c in CORRIDORS:
            waiting = corridor_waiting(c, projected)
            if waiting >= MIN_CORRIDOR_WAITING:
                out.append({**c, "waiting": waiting, "need": max(1, math.ceil(waiting / PEOPLE_PER_BUS))})
        return out

    def _publish_corridors(self) -> None:
        for cid in self.plan["allocation"]:
            c = CORRIDOR_BY_ID[cid]
            waiting = corridor_waiting(c, self.waiting)
            buses = len(self.plan["allocation"][cid])
            self.out("ui-events", "corridor-demand", {
                "corridor_id": cid, "stops": c["stops"], "waiting": round(waiting),
                "buses_needed": max(buses, math.ceil(waiting / PEOPLE_PER_BUS)),
            }, key=cid, stage="corridor_planner")

    # ------------------------------------------------------------------ deployment_plan

    def _make_plan(self, revised: bool = False) -> None:
        corridors = self._active_corridors()
        if not corridors:
            self.log.info("deploy decided but no corridor has demand yet")
            return
        self.meter.record_in("deployment_plan", n=len(self.buses))
        candidates, rejected = [], {}
        for bus in self.buses.values():
            if not bus.status or bus.status.get("corridor_id"):
                continue
            reasons = self._reasons(bus)
            if not self.trusted(bus) or self.cost(bus) in ("high", "medium") or not bus.pos:
                rejected[bus.id] = reasons
            else:
                candidates.append(bus)

        allocation: dict[str, list[str]] = {c["id"]: [] for c in corridors}
        need = {c["id"]: c["need"] for c in corridors}
        # Fill the corridor with the biggest unmet share first; per corridor take the cheapest,
        # then closest bus. Spares and finishing trips go before light-route buses.
        while candidates:
            open_ = [c for c in corridors if len(allocation[c["id"]]) < need[c["id"]]]
            if not open_:
                break
            c = max(open_, key=lambda x: (need[x["id"]] - len(allocation[x["id"]])) / need[x["id"]])
            stop = lambda b: nearest_stop(b.pos, c)  # noqa: E731
            best = min(candidates, key=lambda b: (COST_RANK[self.cost(b)], eta_minutes(b.pos, stop(b))))
            candidates.remove(best)
            allocation[c["id"]].append(best.id)
        for bus in candidates:  # usable, but not needed now
            rejected[bus.id] = ["Held in reserve: corridors fully covered"]

        allocation = {cid: ids for cid, ids in allocation.items() if ids}
        if not revised:
            self.plan_count += 1
            self.revision = 1
        plan_id = f"PLN-{self.plan_count}" + (f".R{self.revision}" if revised else "")
        self.plan = {"plan_id": plan_id, "status": "pending", "incident_id": self.incident_id,
                     "corridors": [CORRIDOR_BY_ID[cid] for cid in allocation],
                     "allocation": allocation, "rejected": rejected}
        self.log.info("plan %s: %s (%d buses), rejected %d", plan_id,
                      {k: len(v) for k, v in allocation.items()}, sum(map(len, allocation.values())), len(rejected))
        self._publish_corridors()
        self._publish_plan()

    def _publish_plan(self) -> None:
        p = self.plan
        assignments = []
        for cid, ids in p["allocation"].items():
            c = CORRIDOR_BY_ID[cid]
            for bid in ids:
                bus = self.buses[bid]
                eta = round(eta_minutes(bus.pos, nearest_stop(bus.pos, c))) if bus.pos else 0
                assignments.append({"bus_id": bid, "corridor_id": cid, "eta_min": eta,
                                    "reasons": [*self._reasons(bus), f"✓ ETA {eta} min"]})
        chosen = {b for ids in p["allocation"].values() for b in ids}
        spares: dict[str, int] = {}
        for bus in self.buses.values():
            if bus.status.get("class") == "spare" and bus.status.get("depot"):
                name = DEPOT_BY_ID[bus.status["depot"]]["name"]
                spares[name] = spares.get(name, 0) + (0 if bus.id in chosen else 1)
        data = {
            "plan_id": p["plan_id"],
            "assignments": assignments,
            "rejected": [{"bus_id": b, "reasons": r} for b, r in p["rejected"].items()],
            "impact": {
                "est_clear_min": self._est_clear_min(),
                "protected_routes": [r["id"] for r in ROUTE_BY_ID.values() if r["protected"]],
                "spares_remaining": spares,
            },
        }
        self.out("ui-events", "deployment-plan", data, key=p["plan_id"], stage="deployment_plan")
        self.out("plans", "plan", {k: p[k] for k in ("plan_id", "status", "incident_id", "corridors", "allocation")},
                 key=p["plan_id"])

    def _est_clear_min(self) -> int:
        worst = 0.0
        for cid, ids in self.plan["allocation"].items():
            c = CORRIDOR_BY_ID[cid]
            per_hour = len(ids) * SHUTTLE_CAPACITY * 60 / max(cycle_minutes(c), 1)
            worst = max(worst, corridor_waiting(c, self.waiting) / max(per_hour, 1) * 60 * 0.45)
        return round(min(180, max(20, worst)))

    def _check_plan_buses(self) -> None:
        """A planned bus that stops reporting GPS is dropped from the pending plan (plan changes)."""
        changed = False
        for ids in self.plan["allocation"].values():
            for bid in list(ids):
                if not self.trusted(self.buses[bid]):
                    ids.remove(bid)
                    self.plan["rejected"][bid] = self._reasons(self.buses[bid])
                    changed = True
        if changed:
            self.log.info("plan %s changed: a planned bus lost GPS", self.plan["plan_id"])
            self._publish_plan()

    # ------------------------------------------------------------------ controller actions

    def _action(self, rec: dict[str, Any]) -> None:
        action, p = rec.get("action"), rec.get("payload") or {}
        if action not in ("plan.approve", "plan.edit", "plan.reject"):
            return  # rebalance / incident actions belong to operations
        self.meter.record_in("deployment_plan", {"type": "controller-action", "ts": self.now_iso, "data": rec})
        plan = self.plan
        if plan is None or plan["status"] != "pending" or p.get("plan_id") != plan["plan_id"]:
            self.log.warning("%s for %s ignored: current plan is %s (%s)", action, p.get("plan_id"),
                             plan and plan["plan_id"], plan and plan["status"])
            if plan:
                self._publish_plan()  # make sure the UI shows the current version
            return
        if action == "plan.approve":
            self._approve()
        elif action == "plan.edit":
            self._edit(p.get("changes") or [])
        elif action == "plan.reject":
            self._reject()

    def _approve(self) -> None:
        plan = self.plan
        plan["status"] = "approved"
        sent = 0
        for cid, ids in plan["allocation"].items():
            c = CORRIDOR_BY_ID[cid]
            for bid in ids:
                bus = self.buses.get(bid)
                if bus is None or not self.trusted(bus) or self.cost(bus) == "high":
                    continue
                self.out("dispatch", "dispatch", {"bus_id": bid, "action": "assign", "corridor_id": cid,
                                                  "stops": c["stops"], "plan_id": plan["plan_id"]}, key=bid)
                self.out("ui-events", "bus-assignments", {"bus_id": bid, "corridor_id": cid, "status": "assigned"},
                         key=bid, stage="deployment_plan")
                sent += 1
        self.out("plans", "plan", {k: plan[k] for k in ("plan_id", "status", "incident_id", "corridors", "allocation")},
                 key=plan["plan_id"])
        self.log.info("plan %s approved: %d buses dispatched", plan["plan_id"], sent)

    def _edit(self, changes: list[dict[str, Any]]) -> None:
        plan = self.plan
        for ch in changes:
            bid, to = ch.get("bus_id"), ch.get("to_corridor")
            bus = self.buses.get(bid)
            if bus is None or self.cost(bus) == "high" or not self.trusted(bus):
                continue
            for ids in plan["allocation"].values():
                if bid in ids:
                    ids.remove(bid)
            if to in plan["allocation"]:
                plan["allocation"][to].append(bid)
                plan["rejected"].pop(bid, None)
            else:
                plan["rejected"][bid] = ["✗ Removed by controller"]
        self.log.info("plan %s edited: %d changes", plan["plan_id"], len(changes))
        self._publish_plan()

    def _reject(self) -> None:
        self.log.info("plan %s rejected by controller; re-planning in %d min", self.plan["plan_id"],
                      REPLAN_AFTER_REJECT_MIN)
        self.plan["status"] = "rejected"
        self.out("plans", "plan", {"plan_id": self.plan["plan_id"], "status": "rejected"}, key=self.plan["plan_id"])
        self.plan = None
        self.replan_at_ms = self.now_ms + REPLAN_AFTER_REJECT_MIN * 60000
        self._publish_decision("standby", ["⚠ Plan rejected by controller", "✓ Buses held on standby",
                                           f"✓ Re-planning in {REPLAN_AFTER_REJECT_MIN} min"])

    def _publish_decision(self, decision: str, reasons: list[str]) -> None:
        self.out("ui-events", "deploy-decision",
                 {"incident_id": self.incident_id or "INC-UNKNOWN", "decision": decision, "reasons": reasons},
                 key=self.incident_id)


def run(settings: Settings) -> int:
    Planner(settings, Publisher(settings, get_logger("planner"))).run_forever()
    return 0
