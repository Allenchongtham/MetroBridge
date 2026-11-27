from metrobridge.demand.app import Demand
from metrobridge.planner.app import Planner
from tests.harness import SETTINGS, Loop, Recorder


def planner_loop():
    d, p = Demand(SETTINGS, Recorder()), Planner(SETTINGS, Recorder())
    return Loop("main_disruption", [d, p]), p


def last_plan(p):
    return p.pub.of("ui-events", "deployment-plan")[-1]["data"]


def act(loop, p, action, **payload):
    p.accept("controller-actions", {"action": action, "payload": payload, "run": loop.run})
    loop.raw.extend((t, v) for t, v in p.pub.sent[-50:] if t == "dispatch" and v not in [r for _, r in loop.raw])


def test_plan_protects_busy_routes_and_stale_gps():
    loop, p = planner_loop()
    loop.run_for(12)
    plan = last_plan(p)
    assert plan["plan_id"] == "PLN-1"
    chosen = {a["bus_id"] for a in plan["assignments"]}
    rejected = {r["bus_id"]: r["reasons"][0] for r in plan["rejected"]}
    assert len(chosen) == 18
    assert {"KA-01-F-0456", "KA-01-F-0472", "KA-01-F-0901", "KA-01-F-0915"} <= rejected.keys()
    assert "protected" in rejected["KA-01-F-0456"]
    assert "GPS stale" in rejected["KA-01-F-0789"]
    assert "KA-01-F-2730" in rejected  # mid-trip, 55% full
    assert all(a["reasons"][-1].startswith("✓ ETA") for a in plan["assignments"])
    assert plan["impact"]["protected_routes"] == ["201", "500-D"]


def test_approve_dispatches_each_bus_once_and_stale_version_is_ignored():
    loop, p = planner_loop()
    loop.run_for(12)
    act(loop, p, "plan.approve", plan_id="PLN-0")  # wrong version
    assert not p.pub.of("dispatch")
    act(loop, p, "plan.approve", plan_id="PLN-1")
    act(loop, p, "plan.approve", plan_id="PLN-1")  # double click
    dispatched = [v["data"]["bus_id"] for v in p.pub.of("dispatch")]
    assert len(dispatched) == 18 and len(set(dispatched)) == 18
    loop._deliver()
    loop.run_for(20)
    assert sum(1 for b in loop.world.buses if b.mode in ("to_corridor", "shuttle")) == 18


def test_reject_then_revised_plan():
    loop, p = planner_loop()
    loop.run_for(12)
    act(loop, p, "plan.reject", plan_id="PLN-1", reason="test")
    decisions = [e["data"]["decision"] for e in p.pub.of("ui-events", "deploy-decision")]
    assert decisions[-1] == "standby"
    loop.run_for(4)
    assert last_plan(p)["plan_id"] == "PLN-1.R2"


def test_edit_moves_a_bus():
    loop, p = planner_loop()
    loop.run_for(12)
    bus = last_plan(p)["assignments"][0]["bus_id"]
    act(loop, p, "plan.edit", plan_id="PLN-1", changes=[{"bus_id": bus, "to_corridor": None}])
    plan = last_plan(p)
    assert bus not in {a["bus_id"] for a in plan["assignments"]}
    assert {r["bus_id"]: r["reasons"] for r in plan["rejected"]}[bus] == ["✗ Removed by controller"]
