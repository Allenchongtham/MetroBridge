"""Operations (Condense Transform): runs the approved plan until the incident is over.

Stages (IDs match frontend/src/lib/pipelineStages.ts):
  shuttle_tracking  assignment status, next stop, ETA and delay per shuttle; boardings;
                    passenger information per station
  rebalancer        suggests moving buses from clearing corridors to busy ones
  escalations       crowding, delays, lost GPS, stations without shuttle cover
  recovery          after the metro resumes: release buses, then the incident summary
"""

from dataclasses import dataclass, field
from typing import Any

from metrobridge.common.config import Settings
from metrobridge.common.corridors import CORRIDOR_BY_ID, corridor_waiting, cycle_minutes, eta_minutes
from metrobridge.common.envelope import ist_iso
from metrobridge.common.kafka import Publisher
from metrobridge.common.log import get_logger
from metrobridge.common.network import STATION_BY_ID, STATION_IDS, station_name
from metrobridge.common.transform import Transform

STAGES = ["shuttle_tracking", "rebalancer", "escalations", "recovery"]
STATUS_BY_MODE = {"to_corridor": "en_route", "shuttle": "serving", "returning": "returning"}
STALE_AFTER_MS = 60_000
DELAY_ALERT_MIN = 4
REBALANCE_AFTER_MIN = 15
REBALANCE_COOLDOWN_MIN = 8
MAX_REBALANCES = 2
RELEASE_BELOW = 60  # metro running again: below this a corridor is back to normal footfall


@dataclass
class Shuttle:
    id: str
    corridor_id: str
    status: str = "assigned"
    mode: str = ""
    next_stop: str | None = None
    pos: tuple[float, float] | None = None
    last_gps_ms: float = 0.0
    leg_due_ms: float | None = None  # when it should reach next_stop (set at leg start)
    delay_min: int = 0
    bus_class: str | None = None


@dataclass
class IncidentStats:
    start_ms: float | None = None
    approved_ms: float | None = None
    restored_ms: float | None = None
    peak: float = 0.0
    moved: int = 0
    wait_sum: float = 0.0
    wait_weight: float = 0.0
    rebalances: int = 0
    deployed: dict[str, str] = field(default_factory=dict)  # bus → class


class Operations(Transform):
    name = "operations"
    stages = STAGES
    inputs = ["plans", "bus-status", "bus-telemetry", "boardings", "demand", "metro-status", "controller-actions"]

    def reset(self) -> None:
        self.plan: dict[str, Any] | None = None
        self.shuttles: dict[str, Shuttle] = {}
        self.classes: dict[str, str] = {}
        self.stations: dict[str, dict[str, Any]] = {s: {"waiting": 0.0, "est_wait": 0.0} for s in STATION_IDS}
        self.metro = "normal"
        self.incident_id: str | None = None
        self.stats = IncidentStats()
        self.escalated: set[str] = set()
        self.pending_rebalance: dict[str, Any] | None = None
        self.rebalance_count = 0
        self.cooldown_until = 0.0
        self.summary_sent = False
        self.ticks = 0
        self.last_tick_ms: float | None = None

    # ------------------------------------------------------------------ routing

    def handle(self, topic: str, rec: dict[str, Any]) -> None:
        d = rec.get("data") or {}
        if topic == "plans":
            self._plan(d)
        elif topic == "bus-status":
            self.classes[d.get("bus_id", "")] = d.get("class")
            sh = self.shuttles.get(d.get("bus_id", ""))
            if sh:
                self.meter.record_in("shuttle_tracking", rec)
                self._bus_status(sh, d)
        elif topic == "bus-telemetry":
            sh = self.shuttles.get(d.get("bus_id", ""))
            if sh:
                self.meter.record_in("shuttle_tracking")
                sh.pos = (d["lat"], d["lng"])
                sh.last_gps_ms = self.now_ms
        elif topic == "boardings":
            self._boarding(d)
        elif topic == "demand":
            self._demand(rec)
        elif topic == "metro-status":
            self._metro(d)
        elif topic == "controller-actions":
            self._action(rec)

    def _plan(self, d: dict[str, Any]) -> None:
        if d.get("status") != "approved":
            return
        self.plan = {"plan_id": d["plan_id"], "allocation": {k: list(v) for k, v in d["allocation"].items()}}
        self.stats.approved_ms = self.now_ms
        for cid, ids in self.plan["allocation"].items():
            for bid in ids:
                self.shuttles[bid] = Shuttle(bid, cid, bus_class=self.classes.get(bid))
                self.stats.deployed[bid] = self.classes.get(bid) or "unknown"
        self.log.info("tracking plan %s: %d shuttles", d["plan_id"], len(self.shuttles))

    def _demand(self, rec: dict[str, Any]) -> None:
        t, d = rec.get("type"), rec.get("data") or {}
        if t == "station-demand":
            self.stations[d["station_id"]] = {"waiting": float(d.get("waiting_est", 0)),
                                              "est_wait": float(d.get("est_wait_min", 0))}
            self.meter.record_in("escalations")
        elif t == "disruption-impact":
            if d.get("incident_id") != self.incident_id:
                self.incident_id = d.get("incident_id")
                self.stats = IncidentStats(start_ms=self.now_ms)
                self.summary_sent = False

    def _metro(self, d: dict[str, Any]) -> None:
        status = d.get("status", "normal")
        if status == "restored" and self.metro != "restored":
            self.stats.restored_ms = self.now_ms
            self.pending_rebalance = None
            self.meter.record_in("recovery", {"type": "metro-status", "ts": self.now_iso, "data": d})
            self.log.info("metro restored: recovery started")
        self.metro = status

    # ------------------------------------------------------------------ shuttle_tracking

    def _bus_status(self, sh: Shuttle, d: dict[str, Any]) -> None:
        mode = d.get("mode", "")
        if d.get("corridor_id") and d["corridor_id"] != sh.corridor_id:
            sh.corridor_id = d["corridor_id"]
        status = STATUS_BY_MODE.get(mode)
        if status is None and sh.status in ("returning", "en_route", "serving") and not d.get("corridor_id"):
            status = "released"
        if status and status != sh.status:
            sh.status = status
            self.out("ui-events", "bus-assignments", {"bus_id": sh.id, "corridor_id": sh.corridor_id,
                                                      "status": status}, key=sh.id, stage="shuttle_tracking")
        if d.get("next_stop") != sh.next_stop:
            sh.next_stop = d.get("next_stop")
            sh.leg_due_ms = None  # new leg: due time set on the next tick from a fresh position
        sh.mode = mode

    def _boarding(self, d: dict[str, Any]) -> None:
        if d.get("station_id") not in STATION_BY_ID:
            return
        n = int(d.get("boarded", 0))
        self.stats.moved += n
        self.meter.record_in("shuttle_tracking")
        self.out("ui-events", "shuttle-boardings", {"bus_id": d["bus_id"], "station_id": d["station_id"],
                                                    "boarded": n}, key=d["bus_id"], stage="shuttle_tracking")

    def _track(self) -> None:
        for sh in self.shuttles.values():
            if sh.status not in ("en_route", "serving") or not sh.next_stop or sh.pos is None:
                continue
            eta = eta_minutes(sh.pos, sh.next_stop)
            if sh.leg_due_ms is None:
                sh.leg_due_ms = self.now_ms + eta * 60000
            sh.delay_min = max(0, round((self.now_ms + eta * 60000 - sh.leg_due_ms) / 60000))
            self.out("ui-events", "shuttle-tracking", {
                "bus_id": sh.id, "corridor_id": sh.corridor_id, "next_station": sh.next_stop,
                "eta_min": round(eta), "delay_min": sh.delay_min,
            }, key=sh.id, stage="shuttle_tracking")
            if sh.delay_min >= DELAY_ALERT_MIN:
                self._escalate(f"delay-{sh.id}-{sh.next_stop}", rule="bus_delay", corridor_id=sh.corridor_id,
                               level="warning", message=f"{sh.id} delayed +{sh.delay_min} min on {sh.corridor_id} (traffic)")
            if self.now_ms - sh.last_gps_ms > STALE_AFTER_MS and sh.last_gps_ms:
                self._escalate(f"gps-{sh.id}", rule="gps_stale", corridor_id=sh.corridor_id, level="warning",
                               message=f"{sh.id} GPS stale; ETA on {sh.corridor_id} unreliable")

    def _passenger_info(self) -> None:
        if not self.plan:
            return
        served = {s for cid in self.plan["allocation"] for s in CORRIDOR_BY_ID[cid]["stops"]}
        for sid in served:
            lines = []
            for cid, ids in self.plan["allocation"].items():
                c = CORRIDOR_BY_ID[cid]
                if sid not in c["stops"]:
                    continue
                active = [self.shuttles[b] for b in ids if b in self.shuttles and self.shuttles[b].status != "released"]
                terminal = c["stops"][-1] if c["stops"][0] == sid else c["stops"][0]
                etas = [eta_minutes(s.pos, sid) for s in active if s.next_stop == sid and s.pos]
                line = {"corridor_id": cid, "to": station_name(terminal), "gate": c["gate"],
                        "every_min": max(2, round(cycle_minutes(c) / max(len(active), 1)))}
                if etas:
                    line["next_min"] = round(min(etas))
                lines.append(line)
            if lines:
                self.out("ui-events", "passenger-info", {"station_id": sid, "lines": lines}, key=sid,
                         stage="shuttle_tracking")

    # ------------------------------------------------------------------ rebalancer

    def _check_rebalance(self) -> None:
        if not self.plan or self.pending_rebalance or self.rebalance_count >= MAX_REBALANCES:
            return
        if self.now_ms < self.cooldown_until or self.stats.restored_ms:
            return
        if not self.stats.approved_ms or self.now_ms - self.stats.approved_ms < REBALANCE_AFTER_MIN * 60000:
            return
        self.meter.record_in("rebalancer")
        waiting = {s: v["waiting"] for s, v in self.stations.items()}
        load = []
        for cid, ids in self.plan["allocation"].items():
            active = [b for b in ids if b in self.shuttles and self.shuttles[b].status in ("en_route", "serving")]
            load.append({"id": cid, "buses": active, "waiting": corridor_waiting(CORRIDOR_BY_ID[cid], waiting)})
        donors = sorted([l for l in load if len(l["buses"]) >= 2 and l["waiting"] < 150], key=lambda l: l["waiting"])
        receivers = sorted([l for l in load if l["waiting"] > 500 and (not donors or l is not donors[0])],
                           key=lambda l: -l["waiting"])
        if not donors or not receivers:
            return
        donor, receiver = donors[0], receivers[0]
        self.rebalance_count += 1
        bus_ids = donor["buses"][:2]
        to = CORRIDOR_BY_ID[receiver["id"]]
        busiest = max(to["stops"], key=lambda s: waiting[s])
        self.pending_rebalance = {"suggestion_id": f"REB-{self.rebalance_count}", "from": donor["id"],
                                  "to": receiver["id"], "bus_ids": bus_ids}
        reason = (f"{station_name(CORRIDOR_BY_ID[donor['id']]['stops'][0])} is clearing (~{round(donor['waiting'])} left). "
                  f"Move {len(bus_ids)} buses {donor['id']} → {receiver['id']}; "
                  f"{station_name(busiest)} still has ~{round(waiting[busiest]):,}.")
        self.out("ui-events", "rebalance-suggestions", {**self.pending_rebalance, "reason": reason},
                 key=self.pending_rebalance["suggestion_id"], stage="rebalancer")
        self.log.info("rebalance suggested: %s", reason)

    def _action(self, rec: dict[str, Any]) -> None:
        action, p = rec.get("action"), rec.get("payload") or {}
        if action == "rebalance.respond":
            self.meter.record_in("rebalancer", {"type": "controller-action", "ts": self.now_iso, "data": rec})
            pending = self.pending_rebalance
            if not pending or pending["suggestion_id"] != p.get("suggestion_id"):
                return
            self.pending_rebalance = None
            self.cooldown_until = self.now_ms + REBALANCE_COOLDOWN_MIN * 60000
            if not p.get("accept"):
                self.log.info("rebalance %s dismissed", pending["suggestion_id"])
                return
            to = CORRIDOR_BY_ID[pending["to"]]
            for bid in pending["bus_ids"]:
                for ids in self.plan["allocation"].values():
                    if bid in ids:
                        ids.remove(bid)
                self.plan["allocation"].setdefault(pending["to"], []).append(bid)
                self.shuttles[bid].corridor_id = pending["to"]
                self.out("dispatch", "dispatch", {"bus_id": bid, "action": "assign", "corridor_id": pending["to"],
                                                  "stops": to["stops"]}, key=bid)
                self.out("ui-events", "bus-assignments", {"bus_id": bid, "corridor_id": pending["to"],
                                                          "status": "en_route"}, key=bid, stage="rebalancer")
            self.stats.rebalances += 1
            self.log.info("rebalance %s accepted: %s → %s", pending["suggestion_id"], pending["bus_ids"], pending["to"])
        elif action == "incident.close":
            self.meter.record_in("recovery")
            for sh in self.shuttles.values():
                if sh.status != "released":
                    self.out("dispatch", "dispatch", {"bus_id": sh.id, "action": "release"}, key=sh.id)
            self.log.info("incident %s closed by controller", p.get("incident_id"))
            self.plan, self.shuttles = None, {}

    # ------------------------------------------------------------------ escalations

    def _escalate(self, key: str, **data: Any) -> None:
        if key in self.escalated:
            return
        self.escalated.add(key)
        self.out("ui-events", "escalations", {"escalation_id": f"ESC-{len(self.escalated)}", **data},
                 key=key, stage="escalations")

    def _check_crowds(self) -> None:
        if not self.plan or self.metro == "restored":
            return
        served = {s for cid in self.plan["allocation"] for s in CORRIDOR_BY_ID[cid]["stops"]}
        since_approval = (self.now_ms - (self.stats.approved_ms or self.now_ms)) / 60000
        for sid, st in self.stations.items():
            cap = STATION_BY_ID[sid]["capacity"]
            if st["waiting"] > cap * 0.85:
                self._escalate(f"crowd-{sid}", rule="crowding_threshold", station_id=sid, level="critical",
                               message=f"{station_name(sid)} crowding above safe level (~{round(st['waiting']):,}). Request crowd control.")
            if sid not in served and st["waiting"] > 250 and since_approval > 3:
                self._escalate(f"unserved-{sid}", rule="no_shuttle_coverage", station_id=sid, level="warning",
                               message=f"{station_name(sid)}: ~{round(st['waiting'])} waiting with no shuttle stop. Advise walking to the nearest corridor stop.")

    # ------------------------------------------------------------------ recovery

    def _recover(self) -> None:
        if self.metro != "restored" or not self.plan or self.summary_sent:
            return
        waiting = {s: v["waiting"] for s, v in self.stations.items()}
        for cid, ids in self.plan["allocation"].items():
            if corridor_waiting(CORRIDOR_BY_ID[cid], waiting) >= RELEASE_BELOW:
                continue
            for bid in ids:
                sh = self.shuttles.get(bid)
                if sh and sh.status in ("assigned", "en_route", "serving"):
                    sh.status = "releasing"
                    self.out("dispatch", "dispatch", {"bus_id": bid, "action": "release"}, key=bid)
        total = sum(waiting.values())
        since = (self.now_ms - (self.stats.restored_ms or self.now_ms)) / 60000
        if (total < 1 and since > 4) or since > 25:
            self._summary()

    def _summary(self) -> None:
        self.summary_sent = True
        for sh in self.shuttles.values():  # anything still out goes home with the summary
            if sh.status in ("assigned", "en_route", "serving"):
                sh.status = "releasing"
                self.out("dispatch", "dispatch", {"bus_id": sh.id, "action": "release"}, key=sh.id)
        s = self.stats
        start = s.start_ms or self.now_ms
        used: dict[str, int] = {}
        for cls in s.deployed.values():
            used[cls] = used.get(cls, 0) + 1
        data = {
            "incident_id": self.incident_id or "INC-UNKNOWN",
            "start": ist_iso(start),
            "end": self.now_iso,
            "peak_stranded": round(s.peak),
            "moved": s.moved,
            "avg_wait_min": round(s.wait_sum / s.wait_weight) if s.wait_weight else 0,
            "time_to_plan_min": round((s.approved_ms - start) / 60000) if s.approved_ms else 0,
            "buses_used": used,
            "busy_routes_affected": used.get("busy", 0),
            "rebalances": s.rebalances,
        }
        self.out("ui-events", "incident-summary", data, key=data["incident_id"], stage="recovery")
        self.log.info("incident summary: %s", data)

    # ------------------------------------------------------------------ clock

    def on_tick(self) -> None:
        self.ticks += 1
        dt = (self.now_ms - self.last_tick_ms) / 1000 if self.last_tick_ms else 0
        self.last_tick_ms = self.now_ms
        total = sum(v["waiting"] for v in self.stations.values())
        self.stats.peak = max(self.stats.peak, total)
        if self.stats.approved_ms and total > 50 and dt > 0:
            for st in self.stations.values():
                if st["waiting"] >= 5:
                    self.stats.wait_sum += st["est_wait"] * st["waiting"] * dt
                    self.stats.wait_weight += st["waiting"] * dt
        self._track()
        if self.ticks % 3 == 0:
            self._passenger_info()
        self._check_rebalance()
        self._check_crowds()
        self._recover()


def run(settings: Settings) -> int:
    Operations(settings, Publisher(settings, get_logger("operations"))).run_forever()
    return 0

