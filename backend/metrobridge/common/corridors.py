"""Shuttle corridor playbook for the Purple Line (operator-defined, like a real bridging plan).

`corridor_planner` activates the corridors whose stops have demand and sizes them from live
waiting counts. `demand_share` = share of each stop's crowd that this corridor carries
(based on where those riders are heading).
"""

from metrobridge.common.geo import distance_km
from metrobridge.common.network import STATION_BY_ID

SHUTTLE_SPEED_KMH = 30
SHUTTLE_CAPACITY = 80
DWELL_MIN = 0.75
PEOPLE_PER_BUS = 200  # sizing rule: one bus per ~200 people waiting on its corridor

CORRIDORS = [
    {"id": "S1", "stops": ["mg_road", "kr_puram", "whitefield"], "gate": "Gate B",
     "demand_share": {"mg_road": 0.55, "kr_puram": 1, "whitefield": 1}},
    {"id": "S2", "stops": ["indiranagar", "mg_road", "majestic"], "gate": "Gate A",
     "demand_share": {"indiranagar": 0.65, "mg_road": 0.1, "majestic": 0.15}},
    {"id": "S3", "stops": ["majestic", "magadi_road"], "gate": "Gate C",
     "demand_share": {"majestic": 0.6, "magadi_road": 0.8}},
    {"id": "S4", "stops": ["mg_road", "kr_puram"], "gate": "Gate D",
     "demand_share": {"mg_road": 0.3}},
]
CORRIDOR_BY_ID = {c["id"]: c for c in CORRIDORS}


def corridor_waiting(c: dict, waiting: dict[str, float]) -> float:
    return sum(waiting.get(s, 0) * c["demand_share"].get(s, 0) for s in c["stops"])


def cycle_minutes(c: dict) -> float:
    """Round trip along the corridor including dwell at every stop."""
    d = sum(distance_km(_ll(a), _ll(b)) for a, b in zip(c["stops"], c["stops"][1:]))
    return 2 * d / SHUTTLE_SPEED_KMH * 60 + len(c["stops"]) * 2 * DWELL_MIN


def eta_minutes(pos: tuple[float, float], station_id: str) -> float:
    return distance_km(pos, _ll(station_id)) / SHUTTLE_SPEED_KMH * 60


def nearest_stop(pos: tuple[float, float], c: dict) -> str:
    return min(c["stops"], key=lambda s: distance_km(pos, _ll(s)))


def _ll(station_id: str) -> tuple[float, float]:
    s = STATION_BY_ID[station_id]
    return (s["lat"], s["lng"])
