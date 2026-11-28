"""Scenario scripts: physical events only (metro faults, crowds arriving, restore, traffic).

Decisions and plans are NOT scripted here; the Condense transforms compute them from the data.
Times are simulated minutes after the scenario start.
"""

from dataclasses import dataclass, field
from typing import Any, Callable

from metrobridge.common.network import METRO_LINE_NAME


@dataclass
class Step:
    id: str
    at_min: float
    run: Callable[[Any], None]
    # "start": minutes after scenario start · "dispatch": minutes after the first bus was dispatched
    # · "plan": minutes after the first plan started waiting for the controller
    anchor: str = "start"


@dataclass
class Scenario:
    id: str
    title: str
    date: str
    start_time: str
    steps: list[Step] = field(default_factory=list)
    demo_start: list[str] = field(default_factory=list)


def _main_suspension(w) -> None:
    w.set_metro(
        {
            "status": "suspended",
            "line": METRO_LINE_NAME,
            "from": "magadi_road",
            "to": "mg_road",
            "est_duration_min": [60, 120],
            "cause": "Train fault near Cubbon Park",
        }
    )
    # Same calibration as the browser mock (≈ 5,800 stranded by 18:40).
    w.set_inflow("magadi_road", 62, 8, {"Majestic": 50, "Vijayanagar": 30, "Other": 20})
    w.set_inflow("majestic", 195, 26, {"Whitefield": 35, "Indiranagar": 30, "Other": 35})
    w.set_inflow("cubbon_park", 72, 10, {"MG Road side": 60, "Majestic": 40})
    w.set_inflow("mg_road", 430, 58, {"Whitefield": 40, "KR Puram": 25, "Majestic": 20, "Other": 15})
    w.set_inflow("indiranagar", 285, 38, {"Majestic": 45, "Magadi Road": 30, "Other": 25})


def _glitch_hold(w) -> None:
    w.set_metro(
        {
            "status": "partial",
            "line": METRO_LINE_NAME,
            "from": "cubbon_park",
            "to": "mg_road",
            "est_duration_min": [8, 12],
            "cause": "Signal hold near Cubbon Park",
        }
    )
    w.set_inflow("cubbon_park", 30, 4, {"MG Road side": 60, "Majestic": 40}, decay=0.15)
    w.set_inflow("mg_road", 45, 6, {"Whitefield": 40, "Majestic": 35, "Other": 25}, decay=0.15)


MAIN = Scenario(
    "main_disruption", "Main disruption", "2026-11-28", "18:25:00",
    [
        Step("metro-suspended", 5, _main_suspension),
        # Traffic slows one shuttle 14 min after the buses were dispatched.
        Step("bus-delayed", 14, lambda w: w.delay_bus("KA-01-F-3388", 6), anchor="dispatch"),
        Step("metro-restored", 110, lambda w: w.restore_metro()),
    ],
)

SCENARIOS: dict[str, Scenario] = {
    "main_disruption": MAIN,
    "short_glitch": Scenario(
        "short_glitch", "Short glitch", "2026-11-28", "18:25:00",
        [Step("metro-partial", 5, _glitch_hold), Step("metro-restored", 15, lambda w: w.restore_metro())],
    ),
    "busy_route_protection": Scenario(**{**MAIN.__dict__, "id": "busy_route_protection", "demo_start": ["skip_to_plan"]}),
    "stale_bus": Scenario(
        **{
            **MAIN.__dict__,
            "id": "stale_bus",
            # ~30 s after the plan appears (the clock runs at 1× while the plan awaits approval).
            "steps": [*MAIN.steps, Step("gps-freeze", 0.5, lambda w: w.freeze_gps("KA-01-F-3501"), anchor="plan")],
            "demo_start": ["skip_to_plan"],
        }
    ),
    "rebalance": Scenario(**{**MAIN.__dict__, "id": "rebalance", "demo_start": ["skip_to_rebalance"]}),
    "recovery": Scenario(**{**MAIN.__dict__, "id": "recovery", "demo_start": ["skip_to_live", "restore_metro"]}),
    "idle": Scenario("idle", "All normal", "2026-11-28", "18:20:00"),
}
