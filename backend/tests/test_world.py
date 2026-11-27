from metrobridge.simulator.scenarios import SCENARIOS
from metrobridge.simulator.world import World


def make(scenario: str = "main_disruption"):
    out = []
    world = World(SCENARIOS[scenario], 2026, lambda topic, type_, data, key: out.append((topic, type_, data)))
    return world, out


def test_crowds_build_after_suspension_and_gates_report_them():
    w, out = make()
    w.step(4 * 60)
    w.emit_gate_counts()
    assert all(s.waiting == 0 for s in w.stations.values())
    w.step(10 * 60)  # 18:39
    assert w.metro["status"] == "suspended"
    total = sum(s.waiting for s in w.stations.values())
    assert 3000 < total < 9000
    out.clear()
    w.emit_gate_counts()
    gates = {d["station_id"]: d for t, _, d in out if t == "gate-counts"}
    assert gates["mg_road"]["entries"] > gates["mg_road"]["exits"]
    assert "dest_split" in gates["mg_road"]


def test_gate_counts_add_up_to_the_true_crowd():
    w, out = make()
    net = {sid: 0 for sid in w.stations}
    for _ in range(30):  # 15 simulated minutes, reported every 30 s
        w.step(30)
        out.clear()
        w.emit_gate_counts()
        for t, _, d in out:
            net[d["station_id"]] += d["entries"] - d["exits"]
    for sid, st in w.stations.items():
        assert abs(net[sid] - st.waiting) <= 2, sid


def test_dispatched_bus_shuttles_and_boards():
    w, out = make()
    w.step(10 * 60)
    w.handle_dispatch({"bus_id": "KA-01-F-1023", "action": "assign", "corridor_id": "S1",
                       "stops": ["mg_road", "kr_puram", "whitefield"]})
    w.step(90 * 60)
    bus = w.bus_by_id["KA-01-F-1023"]
    assert bus.mode == "shuttle"
    assert any(t == "boardings" for t, _, _ in out)
    w.handle_dispatch({"bus_id": bus.id, "action": "release"})
    w.step(60 * 60)
    assert bus.mode == "parked" and bus.corridor_id is None


def test_glitch_restores_and_frozen_bus_sends_no_gps():
    w, out = make("short_glitch")
    w.step(20 * 60)
    assert w.metro["status"] in ("restored", "normal")
    out.clear()
    w.emit_telemetry(everyone=True)
    ids = {d["bus_id"] for t, _, d in out if t == "bus-telemetry"}
    assert "KA-01-F-0789" not in ids and len(ids) == 23
