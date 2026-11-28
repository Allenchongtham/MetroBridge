"""The simulated physical world: Purple Line, station crowds, bus fleet.

Ported from the physics half of frontend/src/lib/stream/mock/MockWorld.ts. It only reports what
real sensors and operator systems would: metro status, gate counts, GPS, bus status, depot
stock and bus passenger counters. It never sends its true crowd numbers, decisions or plans;
the Condense transforms work those out. Buses obey `dispatch` commands (assign / release).
"""

import math
import random
from dataclasses import dataclass, field
from typing import Any, Callable

from metrobridge.common.envelope import ist_iso, ist_time_to_ms
from metrobridge.common.geo import LatLng, distance_km, heading_deg, lerp
from metrobridge.common.network import (
    DEPOT_BY_ID, METRO_LINE_NAME, ROUTE_BY_ID, STATION_BY_ID, fleet, stations,
)
from metrobridge.simulator.scenarios import Scenario

SHUTTLE_SPEED_KMH = 30
ROUTE_SPEED_KMH = 18
SHUTTLE_CAPACITY = 80
DWELL_SEC = 45
DISPERSAL_PER_MIN = 0.03  # share of a crowd per minute that finds another way
RESTORED_DRAIN_PER_MIN = 0.18  # metro back: crowds drain into trains
PARTIAL_DRAIN_PER_MIN = 0.1  # reduced service still carries part of the queue
FROZEN_GPS_AGE_MS = 61_000

# emit(topic, type, data, key)
Emit = Callable[[str, str, dict[str, Any], str], None]


@dataclass
class StationSim:
    id: str
    waiting: float = 0.0  # ground truth, never published
    surge_per_min: float = 0.0
    surge_decay_per_min: float = 0.0
    base_inflow_per_min: float = 0.0
    dest_split: dict[str, float] = field(default_factory=dict)
    # Gate counters since the last report (fractions carried over).
    entries: float = 0.0
    exits: float = 0.0


@dataclass
class BusSim:
    id: str
    bus_class: str
    route: str | None
    depot: str | None
    load_pct: int
    pos: LatLng
    home: LatLng
    heading: float = 0.0
    speed_kmh: float = ROUTE_SPEED_KMH
    mode: str = "parked"  # parked | route | to_corridor | shuttle | returning
    path: list[LatLng] = field(default_factory=list)
    route_forward: bool = True
    corridor_id: str | None = None
    stops: list[str] = field(default_factory=list)
    stop_idx: int = 0
    stop_forward: bool = True
    dwell_sec: float = 0.0
    onboard: int = 0
    last_gps_ms: float = 0.0
    gps_frozen: bool = False
    slow_until_ms: float = 0.0
    moved: bool = True


class World:
    def __init__(self, scenario: Scenario, seed: int, emit: Emit) -> None:
        self.scenario = scenario
        self.emit = emit
        self.random = random.Random(seed)
        self.start_ms = ist_time_to_ms(scenario.date, scenario.start_time)
        self.now_ms = float(self.start_ms)
        self.metro: dict[str, Any] = {"status": "normal", "line": METRO_LINE_NAME}
        self.restored_ms: float | None = None
        self.first_dispatch_ms: float | None = None
        self.plan_ready_ms: float | None = None  # set by the simulator when a plan first waits
        self.fired: set[str] = set()
        self.stations = {s["id"]: StationSim(s["id"]) for s in stations()}
        self.buses = [self._create_bus(r) for r in fleet()]
        self.bus_by_id = {b.id: b for b in self.buses}

    # ------------------------------------------------------------------ time

    @property
    def now_iso(self) -> str:
        return ist_iso(self.now_ms)

    def step(self, dt_sec: float) -> None:
        """Advance by dt_sec simulated seconds, in ≤ 5 s steps."""
        remaining = dt_sec
        while remaining > 0:
            dt = min(5.0, remaining)
            remaining -= dt
            self.now_ms += dt * 1000
            self._run_due_steps()
            self._update_stations(dt)
            self._update_buses(dt)
            self._settle_metro()

    def _run_due_steps(self) -> None:
        elapsed = (self.now_ms - self.start_ms) / 60000
        since_dispatch = (self.now_ms - self.first_dispatch_ms) / 60000 if self.first_dispatch_ms else -1
        for step in self.scenario.steps:
            if step.id in self.fired:
                continue
            if step.anchor == "dispatch":
                due = since_dispatch >= step.at_min
            elif step.anchor == "plan":
                due = self.plan_ready_ms is not None and (self.now_ms - self.plan_ready_ms) / 60000 >= step.at_min
            else:
                due = elapsed >= step.at_min
            if due:
                self.fired.add(step.id)
                step.run(self)

    # ------------------------------------------------------------ scenario API

    def set_metro(self, status: dict[str, Any]) -> None:
        self.metro = status
        self.emit_metro()

    def set_inflow(self, station_id: str, surge: float, base: float, dest_split: dict[str, float],
                   decay: float = 0.12) -> None:
        st = self.stations[station_id]
        st.surge_per_min, st.base_inflow_per_min, st.surge_decay_per_min = surge, base, decay
        st.dest_split = dest_split

    def restore_metro(self) -> None:
        if self.metro["status"] not in ("suspended", "partial"):
            return
        self.restored_ms = self.now_ms
        for st in self.stations.values():
            st.surge_per_min = st.base_inflow_per_min = 0
        self.set_metro({"status": "restored", "line": METRO_LINE_NAME, "cause": "Train fault cleared"})

    def delay_bus(self, preferred_id: str, minutes: int) -> None:
        """Traffic: slow one shuttle (operations should notice the ETA slipping)."""
        on_duty = [b for b in self.buses if b.corridor_id]
        bus = self.bus_by_id.get(preferred_id) if preferred_id in {b.id for b in on_duty} else None
        bus = bus or next((b for b in on_duty if b.mode == "to_corridor"), None) or (on_duty[0] if on_duty else None)
        if bus:
            bus.slow_until_ms = self.now_ms + minutes * 2 * 60000

    def freeze_gps(self, preferred_id: str) -> None:
        bus = self.bus_by_id.get(preferred_id)
        if bus is None or bus.gps_frozen:
            bus = next((b for b in self.buses if b.corridor_id and not b.gps_frozen), None)
        if bus:
            bus.gps_frozen = True
            bus.last_gps_ms = self.now_ms - FROZEN_GPS_AGE_MS
            self.emit_bus_status(bus)

    # ------------------------------------------------------------ dispatch

    def handle_dispatch(self, cmd: dict[str, Any]) -> None:
        bus = self.bus_by_id.get(cmd.get("bus_id", ""))
        if bus is None:
            return
        if cmd.get("action") == "assign":
            stops = [s for s in cmd.get("stops", []) if s in STATION_BY_ID]
            if len(stops) < 2:
                return
            self.first_dispatch_ms = self.first_dispatch_ms or self.now_ms
            nearest = min(stops, key=lambda s: distance_km(bus.pos, _ll(s)))
            bus.corridor_id = cmd.get("corridor_id")
            bus.stops = stops
            bus.mode = "to_corridor"
            bus.speed_kmh = SHUTTLE_SPEED_KMH
            bus.stop_idx = stops.index(nearest)
            bus.stop_forward = bus.stop_idx < len(stops) - 1
            bus.dwell_sec = 0
            bus.onboard = 0
            bus.path = [_ll(nearest)]
        elif cmd.get("action") == "release" and bus.corridor_id:
            self._send_home(bus)
        self.emit_bus_status(bus)

    # ------------------------------------------------------------ dynamics

    def _drain_rate(self) -> float:
        return {"restored": RESTORED_DRAIN_PER_MIN, "partial": PARTIAL_DRAIN_PER_MIN}.get(
            self.metro["status"], DISPERSAL_PER_MIN
        )

    def _update_stations(self, dt: float) -> None:
        dt_min = dt / 60
        restored = self.metro["status"] == "restored"
        for st in self.stations.values():
            footfall = (40 + self.random.random() * 30) * dt_min  # normal passengers in and out
            inflow_rate = st.surge_per_min + st.base_inflow_per_min
            arrived = inflow_rate * dt_min * (0.9 + self.random.random() * 0.2)
            left = st.waiting * self._drain_rate() * dt_min
            before = st.waiting
            st.waiting = max(0.0, before + arrived - left)
            if st.waiting < 3 and (restored or inflow_rate == 0):
                st.waiting = 0.0
            left = before + arrived - st.waiting  # what actually walked out (incl. rounding to 0)
            st.surge_per_min *= math.exp(-st.surge_decay_per_min * dt_min)
            st.entries += footfall + arrived
            st.exits += footfall + left

    def _settle_metro(self) -> None:
        """After a restore, the line is back to normal once crowds are gone (or after 30 min)."""
        if self.metro["status"] != "restored" or self.restored_ms is None:
            return
        since = (self.now_ms - self.restored_ms) / 60000
        total = sum(s.waiting for s in self.stations.values())
        if (total < 1 and since > 10) or since > 30:
            self.set_metro({"status": "normal", "line": METRO_LINE_NAME})

    def _update_buses(self, dt: float) -> None:
        for bus in self.buses:
            if not bus.gps_frozen:
                bus.last_gps_ms = self.now_ms
            if bus.mode == "parked":
                continue
            if bus.dwell_sec > 0:
                bus.dwell_sec = max(0.0, bus.dwell_sec - dt)
                if bus.dwell_sec == 0:
                    self._depart_stop(bus)
                continue
            slow = 0.35 if self.now_ms < bus.slow_until_ms else 1.0
            self._move(bus, bus.speed_kmh * slow * dt / 3600)

    def _move(self, bus: BusSim, km: float) -> None:
        while km > 0 and bus.path:
            target = bus.path[0]
            d = distance_km(bus.pos, target)
            if d < 1e-6:
                bus.path.pop(0)
                continue
            bus.heading = heading_deg(bus.pos, target)
            bus.moved = True
            if km >= d:
                bus.pos = target
                bus.path.pop(0)
                km -= d
            else:
                bus.pos = lerp(bus.pos, target, km / d)
                km = 0
        if not bus.path:
            self._arrive(bus)

    def _arrive(self, bus: BusSim) -> None:
        if bus.mode == "route":
            bus.route_forward = not bus.route_forward
            bus.path = self._route_path(bus)
        elif bus.mode in ("to_corridor", "shuttle"):
            bus.mode = "shuttle"
            self._serve_stop(bus)
        elif bus.mode == "returning":
            bus.corridor_id, bus.stops, bus.speed_kmh = None, [], ROUTE_SPEED_KMH
            if bus.route and bus.bus_class != "spare":
                bus.mode = "route"
                bus.path = self._route_path(bus)
            else:
                bus.mode, bus.path = "parked", []
            self.emit_bus_status(bus)

    def _serve_stop(self, bus: BusSim) -> None:
        station_id = bus.stops[bus.stop_idx]
        st = self.stations[station_id]
        terminal = bus.stop_idx in (0, len(bus.stops) - 1)
        bus.onboard = 0 if terminal else round(bus.onboard * 0.5)
        boarded = min(int(st.waiting), SHUTTLE_CAPACITY - bus.onboard)
        if boarded > 0:
            st.waiting -= boarded
            bus.onboard += boarded
            self.emit("boardings", "shuttle-boardings",
                      {"bus_id": bus.id, "station_id": station_id, "boarded": boarded}, bus.id)
        bus.dwell_sec = DWELL_SEC
        self.emit_bus_status(bus)

    def _depart_stop(self, bus: BusSim) -> None:
        if bus.mode != "shuttle" or not bus.stops:
            return
        last = len(bus.stops) - 1
        if bus.stop_idx >= last:
            bus.stop_forward = False
        if bus.stop_idx <= 0:
            bus.stop_forward = True
        bus.stop_idx += 1 if bus.stop_forward else -1
        bus.path = [_ll(bus.stops[bus.stop_idx])]

    def _send_home(self, bus: BusSim) -> None:
        bus.mode = "returning"
        bus.path = [bus.home]
        bus.onboard = 0
        bus.dwell_sec = 0

    # ------------------------------------------------------------ emission

    def emit_metro(self) -> None:
        self.emit("metro-status", "metro-status", self.metro, self.metro["line"])

    def emit_gate_counts(self) -> None:
        for st in self.stations.values():
            entries, exits = int(st.entries), int(st.exits)
            st.entries -= entries
            st.exits -= exits
            data: dict[str, Any] = {"station_id": st.id, "entries": entries, "exits": exits}
            if st.dest_split and (st.surge_per_min > 1 or st.base_inflow_per_min > 0):
                data["dest_split"] = st.dest_split
            self.emit("gate-counts", "station-gate-counts", data, st.id)

    def emit_telemetry(self, everyone: bool = False) -> None:
        for bus in self.buses:
            if bus.gps_frozen or not (bus.moved or everyone):
                continue
            bus.moved = False
            self.emit("bus-telemetry", "bus-telemetry", {
                "bus_id": bus.id,
                "lat": round(bus.pos[0], 5),
                "lng": round(bus.pos[1], 5),
                "heading": round(bus.heading),
                "speed": 0 if bus.mode == "parked" or bus.dwell_sec > 0 else round(bus.speed_kmh),
            }, bus.id)

    def emit_bus_status(self, bus: BusSim | None = None) -> None:
        for b in [bus] if bus else self.buses:
            route = ROUTE_BY_ID.get(b.route or "")
            self.emit("bus-status", "bus-status", {
                "bus_id": b.id,
                "class": b.bus_class,
                "route": b.route,
                "route_name": route["name"] if route else None,
                "route_protected": bool(route and route["protected"]),
                "depot": b.depot,
                "depot_name": DEPOT_BY_ID[b.depot]["name"] if b.depot else None,
                "load_pct": round(b.onboard / SHUTTLE_CAPACITY * 100) if b.mode == "shuttle" else b.load_pct,
                "mode": b.mode,
                "corridor_id": b.corridor_id,
                "next_stop": b.stops[b.stop_idx] if b.corridor_id and b.stops else None,
                "lat": round(b.pos[0], 5),
                "lng": round(b.pos[1], 5),
                "last_gps_ts": ist_iso(b.last_gps_ms),
            }, b.id)

    def emit_depots(self) -> None:
        for d in DEPOT_BY_ID.values():
            parked = sum(1 for b in self.buses if b.depot == d["id"] and b.mode == "parked")
            self.emit("depots", "depot-stock", {"depot_id": d["id"], "name": d["name"],
                                                "lat": d["lat"], "lng": d["lng"], "spares_parked": parked}, d["id"])

    def emit_snapshot(self) -> None:
        self.emit_metro()
        self.emit_depots()
        self.emit_bus_status()
        self.emit_telemetry(everyone=True)

    # ------------------------------------------------------------ construction

    def _create_bus(self, r: dict[str, Any]) -> BusSim:
        pos = (r["lat"], r["lng"])
        depot = r.get("depot")
        bus = BusSim(
            id=r["id"], bus_class=r["class"], route=r.get("route"), depot=depot, load_pct=r["loadPct"],
            pos=pos, home=(DEPOT_BY_ID[depot]["lat"], DEPOT_BY_ID[depot]["lng"]) if depot else pos,
            mode="route" if r.get("route") else "parked",
            route_forward=self.random.random() > 0.5,
            last_gps_ms=self.now_ms - 3 * 60000 if r.get("staleGps") else self.now_ms,
            gps_frozen=bool(r.get("staleGps")),
        )
        if bus.mode == "route":
            bus.path = self._route_path(bus)
        return bus

    def _route_path(self, bus: BusSim) -> list[LatLng]:
        route = ROUTE_BY_ID.get(bus.route or "")
        if not route:
            return []
        pts = [tuple(p) for p in (route["path"] if bus.route_forward else list(reversed(route["path"])))]
        nearest = min(range(len(pts)), key=lambda i: distance_km(bus.pos, pts[i]))
        ahead = pts[min(nearest + 1, len(pts) - 1):]
        return list(ahead) if ahead else [pts[-1]]


def _ll(station_id: str) -> LatLng:
    s = STATION_BY_ID[station_id]
    return (s["lat"], s["lng"])
