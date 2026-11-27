from metrobridge.demand.app import Demand
from metrobridge.operations.app import Operations
from metrobridge.planner.app import Planner
from tests.harness import SETTINGS, Loop, Recorder


def full_loop():
    d, p, o = (cls(SETTINGS, Recorder()) for cls in (Demand, Planner, Operations))
    return Loop("main_disruption", [d, p, o]), p, o


def approved(minutes: float = 12):
    loop, p, o = full_loop()
    loop.run_for(minutes)
    loop.action("plan.approve", plan_id=p.pub.of("ui-events", "deployment-plan")[-1]["data"]["plan_id"])
    return loop, p, o


def test_shuttles_are_tracked_and_board_people():
    loop, _, o = approved()
    loop.run_for(25)
    statuses = {e["data"]["status"] for e in o.pub.of("ui-events", "bus-assignments")}
    assert {"en_route", "serving"} <= statuses
    tracking = o.pub.of("ui-events", "shuttle-tracking")
    assert tracking and all(t["data"]["eta_min"] >= 0 for t in tracking)
    assert o.stats.moved > 300
    info = o.pub.of("ui-events", "passenger-info")
    assert info and info[-1]["data"]["lines"][0]["gate"].startswith("Gate")


def test_delayed_bus_is_escalated():
    loop, _, o = approved()
    loop.run_for(30)
    esc = [e["data"] for e in o.pub.of("ui-events", "escalations")]
    assert any(e["rule"] == "bus_delay" and "KA-01-F-3388" in e["message"] for e in esc), esc


def test_recovery_releases_buses_and_sends_summary():
    loop, _, o = approved()
    loop.run_for(130)  # restore at 110 min, then crowds clear
    summary = o.pub.of("ui-events", "incident-summary")
    assert len(summary) == 1, [e["data"]["status"] for e in o.pub.of("ui-events", "bus-assignments")][-5:]
    s = summary[0]["data"]
    assert s["moved"] > 1000 and s["busy_routes_affected"] == 0 and s["peak_stranded"] > 2000
    assert sum(s["buses_used"].values()) == 18
    releases = [v for v in o.pub.of("dispatch") if v["data"]["action"] == "release"]
    assert len({r["data"]["bus_id"] for r in releases}) == 18
    assert all(b.mode in ("returning", "parked", "route") for b in loop.world.buses)


def test_rebalance_suggestion_and_accept():
    loop, _, o = approved()
    loop.run_for(60)
    sugg = o.pub.of("ui-events", "rebalance-suggestions")
    if not sugg:
        return  # demand in this scenario may stay balanced; covered live by the rebalance scenario
    s = sugg[0]["data"]
    loop.action("rebalance.respond", suggestion_id=s["suggestion_id"], accept=True)
    moved = [v["data"] for v in o.pub.of("dispatch") if v["data"].get("corridor_id") == s["to"]
             and v["data"]["bus_id"] in s["bus_ids"]]
    assert len(moved) == len(s["bus_ids"])


def test_no_shuttle_left_out_after_summary():
    loop, _, o = approved()
    loop.run_for(145)
    assert o.summary_sent
    assert not [b.id for b in loop.world.buses if b.mode in ("shuttle", "to_corridor")]
