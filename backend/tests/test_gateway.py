from metrobridge.gateway.app import Hub


def env(type_, data, run="r1"):
    return {"type": type_, "ts": "2026-11-28T18:40:00+05:30", "data": data, "run": run}


def test_replay_keeps_boarding_totals_and_latest_state():
    hub = Hub()
    for n in (30, 50, 20):
        hub.accept(env("shuttle-boardings", {"bus_id": "B1", "station_id": "mg_road", "boarded": n}))
    hub.accept(env("shuttle-boardings", {"bus_id": "B2", "station_id": "mg_road", "boarded": 7}))
    hub.accept(env("station-demand", {"station_id": "mg_road", "waiting_est": 10}))
    hub.accept(env("station-demand", {"station_id": "mg_road", "waiting_est": 12}))
    import json
    replay = [json.loads(x) for x in hub.snapshot()]
    assert sum(e["data"]["boarded"] for e in replay if e["type"] == "shuttle-boardings") == 107
    assert [e["data"]["waiting_est"] for e in replay if e["type"] == "station-demand"] == [12]


def test_new_run_clears_replay():
    hub = Hub()
    hub.accept(env("station-demand", {"station_id": "mg_road", "waiting_est": 10}))
    hub.accept(env("metro-status", {"line": "purple", "status": "normal"}, run="r2"))
    assert len(hub.snapshot()) == 1
