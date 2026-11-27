from metrobridge.demand.app import Demand
from tests.harness import SETTINGS, Loop, Recorder


def demand_loop(scenario: str):
    d = Demand(SETTINGS, Recorder())
    return Loop(scenario, [d]), d


def test_main_disruption_estimates_and_decides_deploy():
    loop, d = demand_loop("main_disruption")
    loop.run_for(16)  # 18:41
    ui = d.pub.of("ui-events")
    impact = [e for e in ui if e["type"] == "disruption-impact"]
    assert impact and impact[0]["data"]["affected"] == [
        "magadi_road", "majestic", "cubbon_park", "mg_road", "indiranagar"]
    assert impact[0]["data"]["severity"] == "high"
    decisions = [e["data"] for e in ui if e["type"] == "deploy-decision"]
    assert decisions[-1]["decision"] == "deploy"
    # Estimate rebuilt from gate counts matches the simulator's hidden truth.
    for sid, st in loop.world.stations.items():
        assert abs(d.stations[sid].waiting - st.waiting) < 5, sid
    mg = [e["data"] for e in ui if e["type"] == "station-demand" and e["data"]["station_id"] == "mg_road"][-1]
    assert mg["status"] == "critical" and mg["waiting_est"] > 1000 and mg["dest_split"]


def test_glitch_decides_no_buses():
    loop, d = demand_loop("short_glitch")
    loop.run_for(12)
    decisions = [e["data"] for e in d.pub.of("ui-events", "deploy-decision")]
    assert [x["decision"] for x in decisions] == ["none"]
    assert decisions[0]["incident_id"].startswith("INC-1128-")


def test_validate_trust_drops_bad_records():
    d = Demand(SETTINGS, Recorder())
    d.accept("bus-telemetry", {"type": "bus-telemetry", "ts": "2026-11-28T18:30:00+05:30",
                               "data": {"bus_id": "X", "lat": 51.5, "lng": 0.1, "heading": 0, "speed": 20}})
    d.accept("gate-counts", {"type": "station-gate-counts", "ts": "2026-11-28T18:30:00+05:30",
                             "data": {"station_id": "nowhere", "entries": 1, "exits": 1}})
    assert d.dropped == 2 and not d.pub.of("ui-events")


def test_new_run_restarts_the_clock():
    loop, d = demand_loop("main_disruption")
    loop.run_for(20)
    loop2 = Loop("main_disruption", [d], run="r2")  # reset: sim time jumps back to 18:25
    loop2.run_for(16)
    impact = [e for e in d.pub.of("ui-events", "disruption-impact") if e["run"] == "r2"]
    assert impact[0]["ts"].startswith("2026-11-28T18:30")
    mg = [e["data"] for e in d.pub.of("ui-events", "station-demand") if e["run"] == "r2"
          and e["data"]["station_id"] == "mg_road"][-1]
    assert mg["growth_per_min"] > 20
