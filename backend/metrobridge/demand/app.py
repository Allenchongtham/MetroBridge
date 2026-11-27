"""Demand (Condense Transform): from raw sensor data to "how many people are stranded where,
and should we send buses?".

Stages (IDs match frontend/src/lib/pipelineStages.ts):
  validate_trust     schema / range checks; forwards clean metro, gate and GPS data to the UI
  affected_stations  metro status → stations where people pile up (disruption-impact)
  demand_windows     stranded estimate, growth and destination split per station (station-demand)
  deploy_decision    deploy / standby / none, with reasons (deploy-decision)
"""

from dataclasses import dataclass, field
from typing import Any

from metrobridge.common.config import Settings
from metrobridge.common.kafka import Publisher
from metrobridge.common.log import get_logger
from metrobridge.common.network import STATION_BY_ID, STATION_IDS
from metrobridge.common.transform import Transform

STAGES = ["validate_trust", "affected_stations", "demand_windows", "deploy_decision"]

# Bengaluru bounding box for plausible GPS.
LAT_RANGE = (12.7, 13.3)
LNG_RANGE = (77.3, 77.9)
MAX_SPEED_KMH = 120

CRITICAL_RATIO = 0.3
BUILDING_MIN_WAITING = 100
REOPEN_MIN_WAITING = 150
DECIDE_AFTER_MIN = 3  # observe queues this long before deciding
MIN_DURATION_FOR_BUSES = 20
DEPLOY_GROWTH_PER_MIN = 50
DEPLOY_WAITING = 1000
PEAK_HOURS = range(17, 21)


@dataclass
class StationState:
    id: str
    waiting: float = 0.0
    growth_per_min: float = 0.0
    board_rate_per_min: float = 0.0
    boarded_since: int = 0
    last_ms: float | None = None
    dest_split: dict[str, float] = field(default_factory=dict)
    status: str = "normal"
    affected: bool = False
    reports: int = 0


class Demand(Transform):
    name = "demand"
    stages = STAGES
    inputs = ["metro-status", "gate-counts", "bus-telemetry", "boardings"]

    def reset(self) -> None:
        self.stations = {sid: StationState(sid) for sid in STATION_IDS}
        self.metro: dict[str, Any] = {"status": "normal"}
        self.incident_id: str | None = None
        self.incident_count = 0
        self.incident_start_ms: float | None = None
        self.decision: str | None = None
        self.dropped = 0

    # ------------------------------------------------------------------ routing

    def handle(self, topic: str, rec: dict[str, Any]) -> None:
        data = rec.get("data")
        self.meter.record_in("validate_trust", rec)
        if topic == "boardings":
            self._boarding(data)
            return
        clean = self._validate(rec.get("type"), data)
        if clean is None:
            self.dropped += 1
            if self.dropped <= 5 or self.dropped % 100 == 0:
                self.log.warning("validate_trust dropped %d invalid records (latest: %.150s)", self.dropped, rec)
            return
        type_, data = clean
        key = data.get("bus_id") or data.get("station_id") or data.get("line")
        self.out("ui-events", type_, data, key=key, stage="validate_trust")
        if type_ == "metro-status":
            self._metro(data)
        elif type_ == "station-gate-counts":
            self._gate_counts(data, rec.get("data", {}).get("dest_split"))

    # ------------------------------------------------------------ validate_trust

    def _validate(self, type_: Any, d: Any) -> tuple[str, dict[str, Any]] | None:
        if not isinstance(d, dict):
            return None
        try:
            if type_ == "metro-status":
                if d["status"] not in ("normal", "suspended", "partial", "restored") or not isinstance(d["line"], str):
                    return None
                out = {k: d[k] for k in ("status", "line", "from", "to", "est_duration_min", "cause") if d.get(k) is not None}
                for k in ("from", "to"):
                    if k in out and out[k] not in STATION_BY_ID:
                        return None
                return type_, out
            if type_ == "station-gate-counts":
                if d["station_id"] not in STATION_BY_ID:
                    return None
                entries, exits = int(d["entries"]), int(d["exits"])
                if entries < 0 or exits < 0:
                    return None
                return type_, {"station_id": d["station_id"], "entries": entries, "exits": exits}
            if type_ == "bus-telemetry":
                lat, lng, speed = float(d["lat"]), float(d["lng"]), float(d["speed"])
                if not (LAT_RANGE[0] <= lat <= LAT_RANGE[1] and LNG_RANGE[0] <= lng <= LNG_RANGE[1]):
                    return None
                if not (0 <= speed <= MAX_SPEED_KMH) or not isinstance(d["bus_id"], str):
                    return None
                return type_, {"bus_id": d["bus_id"], "lat": lat, "lng": lng,
                               "heading": float(d.get("heading", 0)) % 360, "speed": speed}
        except (KeyError, TypeError, ValueError):
            return None
        return None

    # ------------------------------------------------------------ affected_stations

    def _metro(self, m: dict[str, Any]) -> None:
        prev = self.metro.get("status")
        self.metro = m
        self.meter.record_in("affected_stations", {"type": "metro-status", "ts": self.now_iso, "data": m})
        if m["status"] in ("suspended", "partial") and self.incident_id is None:
            self.incident_count += 1
            day = self.now_iso[5:10].replace("-", "")
            self.incident_id = f"INC-{day}-{self.incident_count:02d}"
            self.incident_start_ms = self.now_ms
            self.decision = None
            affected = self._affected_for(m)
            for sid in affected:
                self.stations[sid].affected = True
            max_min = (m.get("est_duration_min") or [0, 0])[-1]
            severity = "low" if m["status"] == "partial" or max_min < 20 else "high" if max_min >= 60 else "medium"
            self._publish_impact(affected, severity)
            self.log.info("incident %s: %s %s→%s, affected=%s", self.incident_id, m["status"],
                          m.get("from"), m.get("to"), affected)
        elif m["status"] == "normal" and prev != "normal" and self.incident_id:
            self.log.info("incident %s over: line normal", self.incident_id)
            self.incident_id = None
            self.decision = None
            for st in self.stations.values():
                st.affected = False

    @staticmethod
    def _affected_for(m: dict[str, Any]) -> list[str]:
        """Section between `from` and `to`; a full suspension also strands the next station
        each side, where trains turn back."""
        if m.get("from") not in STATION_BY_ID or m.get("to") not in STATION_BY_ID:
            return []
        a, b = sorted((STATION_IDS.index(m["from"]), STATION_IDS.index(m["to"])))
        if m["status"] == "suspended":
            a, b = max(0, a - 1), min(len(STATION_IDS) - 1, b + 1)
        return STATION_IDS[a:b + 1]

    def _publish_impact(self, affected: list[str], severity: str) -> None:
        data = {"incident_id": self.incident_id, "affected": affected, "severity": severity}
        self.out("ui-events", "disruption-impact", data, key=self.incident_id, stage="affected_stations")
        self.out("demand", "disruption-impact", data, key=self.incident_id)

    # ------------------------------------------------------------ demand_windows

    def _boarding(self, d: Any) -> None:
        if isinstance(d, dict) and d.get("station_id") in self.stations:
            n = max(0, int(d.get("boarded", 0)))
            st = self.stations[d["station_id"]]
            st.waiting = max(0.0, st.waiting - n)
            st.boarded_since += n
            self.meter.record_in("demand_windows", {"type": "shuttle-boardings", "ts": self.now_iso, "data": d})

    def _gate_counts(self, g: dict[str, Any], dest_split: Any) -> None:
        st = self.stations[g["station_id"]]
        self.meter.record_in("demand_windows")
        before = st.waiting
        st.waiting = max(0.0, st.waiting + g["entries"] - g["exits"])
        if isinstance(dest_split, dict) and dest_split:
            st.dest_split = {str(k): float(v) for k, v in dest_split.items()}
        dt_min = (self.now_ms - st.last_ms) / 60000 if st.last_ms else 0
        st.last_ms = self.now_ms
        if dt_min > 0:
            alpha = min(1.0, dt_min * 60 / 30)
            st.growth_per_min += ((st.waiting - before) / dt_min - st.growth_per_min) * alpha
            st.board_rate_per_min += (st.boarded_since / dt_min - st.board_rate_per_min) * alpha * 0.5
            st.boarded_since = 0
        st.status = self._next_status(st)
        st.reports += 1
        if st.waiting > 0 or st.status != "normal" or st.reports % 3 == 0:
            self._publish_station(st)
        if g["station_id"] == STATION_IDS[-1]:
            self._decide()  # once per round of gate reports

    def _drain_rate(self) -> float:
        return {"restored": 0.18, "partial": 0.1}.get(self.metro.get("status"), 0.03)

    def _next_status(self, st: StationState) -> str:
        """Hysteresis so a station doesn't flicker between states (same rules as the mock)."""
        incident = self.metro.get("status") in ("suspended", "partial")
        restored = self.metro.get("status") == "restored"
        prev = st.status
        if not incident and not restored:
            return "normal"
        small = REOPEN_MIN_WAITING if prev == "cleared" else BUILDING_MIN_WAITING
        if st.waiting < small:
            return "cleared" if prev != "normal" else "normal"
        if restored:
            return "recovering"
        if prev == "recovering" and st.growth_per_min < 25:
            return "recovering"
        if st.growth_per_min < -4 and prev in ("critical", "building"):
            return "recovering"
        return "critical" if st.waiting / STATION_BY_ID[st.id]["capacity"] >= CRITICAL_RATIO else "building"

    def _publish_station(self, st: StationState) -> None:
        outflow = st.board_rate_per_min + self._drain_rate() * st.waiting
        est_wait = min(60, st.waiting / max(outflow, 1)) if st.waiting > 5 else 0
        data = {
            "station_id": st.id,
            "waiting_est": round(st.waiting),
            "growth_per_min": round(st.growth_per_min),
            "dest_split": st.dest_split,
            "status": st.status,
            "est_wait_min": round(est_wait),
        }
        self.out("ui-events", "station-demand", data, key=st.id, stage="demand_windows")
        self.out("demand", "station-demand", {**data, "affected": st.affected,
                                               "board_rate_per_min": round(st.board_rate_per_min, 1)}, key=st.id)

    # ------------------------------------------------------------ deploy_decision

    def _decide(self) -> None:
        if not self.incident_id or self.incident_start_ms is None or self.decision == "deploy":
            return
        if self.metro.get("status") not in ("suspended", "partial"):
            return
        observed = (self.now_ms - self.incident_start_ms) / 60000
        if observed < DECIDE_AFTER_MIN:
            return
        self.meter.record_in("deploy_decision")
        affected = [s for s in self.stations.values() if s.affected]
        growth = sum(max(0.0, s.growth_per_min) for s in affected)
        waiting = sum(s.waiting for s in affected)
        lo, hi = (self.metro.get("est_duration_min") or [0, 0])[:2]
        hour = int(self.now_iso[11:13])
        duration = f"{lo}–{hi} min" if lo != hi else f"{hi} min"
        if hi < MIN_DURATION_FOR_BUSES:
            decision = "none"
            reasons = [f"✓ Est. duration ~{hi} min (< {MIN_DURATION_FOR_BUSES} min)",
                       f"✓ Queues {'stable' if growth < DEPLOY_GROWTH_PER_MIN else 'short-lived'} (~{round(waiting):,} waiting)",
                       "✓ Trains will clear the backlog"]
        elif growth >= DEPLOY_GROWTH_PER_MIN or waiting >= DEPLOY_WAITING:
            decision = "deploy"
            reasons = [f"✓ Est. duration {duration} (≥ {MIN_DURATION_FOR_BUSES} min)",
                       f"✓ Queues rising ~+{round(growth):,}/min (~{round(waiting):,} waiting)"]
            if hour in PEAK_HOURS:
                reasons.append("✓ Evening peak hour")
        else:
            decision = "standby"
            reasons = [f"✓ Est. duration {duration}", f"⚠ Queues small so far (~{round(waiting):,})",
                       "✓ Re-checking every minute"]
        if decision == self.decision:
            return
        self.decision = decision
        data = {"incident_id": self.incident_id, "decision": decision, "reasons": reasons}
        self.out("ui-events", "deploy-decision", data, key=self.incident_id, stage="deploy_decision")
        self.out("demand", "deploy-decision", data, key=self.incident_id)
        self.log.info("decision %s for %s: %s", decision, self.incident_id, "; ".join(reasons))


def run(settings: Settings) -> int:
    app = Demand(settings, Publisher(settings, get_logger("demand")))
    app.run_forever()
    return 0
