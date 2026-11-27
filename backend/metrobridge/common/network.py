"""Static reference data: stations, depots, bus routes, fleet (copies of frontend/src/data/)."""

import json
from functools import cache
from pathlib import Path
from typing import Any

DATA_DIR = Path(__file__).resolve().parents[1] / "data"
METRO_LINE_NAME = "Purple Line"


def _load(name: str) -> list[dict[str, Any]]:
    return json.loads((DATA_DIR / name).read_text(encoding="utf-8"))


@cache
def stations() -> list[dict[str, Any]]:
    """Stations in line order (west → east)."""
    return _load("stations.json")


@cache
def depots() -> list[dict[str, Any]]:
    return _load("depots.json")


@cache
def bus_routes() -> list[dict[str, Any]]:
    return _load("busRoutes.json")


@cache
def fleet() -> list[dict[str, Any]]:
    return _load("busFleet.json")


def station(station_id: str) -> dict[str, Any]:
    return STATION_BY_ID[station_id]


def station_name(station_id: str) -> str:
    s = STATION_BY_ID.get(station_id)
    return s["name"] if s else station_id


STATION_BY_ID = {s["id"]: s for s in stations()}
STATION_IDS = [s["id"] for s in stations()]
DEPOT_BY_ID = {d["id"]: d for d in depots()}
ROUTE_BY_ID = {r["id"]: r for r in bus_routes()}
