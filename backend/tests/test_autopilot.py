"""Skip buttons on the real simulator, wired in memory to demand → planner → operations."""

from dataclasses import replace
from typing import Any

from metrobridge.demand.app import Demand
from metrobridge.operations.app import Operations
from metrobridge.planner.app import Planner
from metrobridge.simulator import app as sim_app
from metrobridge.simulator.app import Simulator
from tests.harness import SETTINGS, Recorder

REAL_STEP_S = 0.1


class Pipeline:
    """Simulator + transforms. Records go where Kafka would send them; time runs in real steps
    of 0.1 s like the simulator's main loop, with reports on the simulated cadence."""

    def __init__(self, scenario: str = "main_disruption") -> None:
        self.queue: list[tuple[str, dict[str, Any]]] = []
        self.sim_pub = Recorder()
        self.sim_pub.send = lambda topic, value, key=None: self.queue.append((topic, value))
        self.sim = Simulator(replace(SETTINGS, scenario=scenario), self.sim_pub)
        self.apps = [Demand(SETTINGS, Recorder()), Planner(SETTINGS, Recorder()), Operations(SETTINGS, Recorder())]
        self.demand, self.planner, self.ops = self.apps
        self.sim_last = {"fast": 0.0, "slow": 0.0, "static": 0.0}
        self.steps = 0
        self.deliver()

    def control(self, **payload: Any) -> None:
        self.sim.handle("demo-control", payload)
        self.deliver()

    def deliver(self) -> None:
        while self.queue:
            topic, rec = self.queue.pop(0)
            if topic in ("plans", "dispatch"):
                self.sim.handle(topic, rec)
            for app in self.apps:
                if topic in app.inputs:
                    before = len(app.pub.sent)
                    app.accept(topic, rec)
                    self.queue.extend(app.pub.sent[before:])
        self.queue = [(t, v) for t, v in self.queue if t not in ("ui-events", "pipeline-stats")]

    def step(self) -> None:
        sim, w = self.sim, self.sim.world
        sim.tick(REAL_STEP_S)
        for name, every in (("static", sim_app.STATIC_SIM_S), ("slow", sim_app.SLOW_SIM_S),
                            ("fast", sim_app.FAST_SIM_S)):
            if w.now_ms < self.sim_last[name]:
                self.sim_last[name] = w.now_ms
            if w.now_ms - self.sim_last[name] >= every * 1000:
                self.sim_last[name] = w.now_ms
                {"static": w.emit_metro, "slow": w.emit_bus_status, "fast": w.emit_gate_counts}[name]()
                if name == "fast":
                    w.emit_telemetry()
        self.deliver()
        self.steps += 1
        if self.steps % 10 == 0:  # on_tick ≈ once per real second
            for app in self.apps:
                before = len(app.pub.sent)
                app.on_tick()
                self.queue.extend(app.pub.sent[before:])
            self.deliver()

    def until_autopilot_done(self, max_real_s: float = 600) -> float:
        """Run until the autopilot has arrived; returns the real seconds it took."""
        for i in range(int(max_real_s / REAL_STEP_S)):
            if not self.sim.goals:
                return i * REAL_STEP_S
            self.step()
        raise AssertionError(f"autopilot still on {self.sim.goals[0]} at {self.sim.world.now_iso}")

    def ui(self, type_: str) -> list[dict[str, Any]]:
        return [env["data"] for app in self.apps for env in app.pub.of("ui-events", type_)]


def test_skip_to_plan_stops_with_the_plan_waiting():
    p = Pipeline()
    p.control(action="reset", scenario="main_disruption", speed=10)
    p.control(action="trigger", trigger="skip_to_plan")
    took = p.until_autopilot_done()
    assert took < 20  # about 8 sim-min at 60×
    assert p.sim.plan_waiting and p.sim.effective_speed == 1.0
    assert p.ui("deployment-plan")[-1]["plan_id"] == "PLN-1"
    assert not p.planner.pub.of("dispatch")  # nothing approved on the controller's behalf
    plan = p.ui("deployment-plan")[-1]
    assert len(plan["assignments"]) == 18  # no spare looked stale at turbo speed


def test_skip_to_live_approves_and_lands_mid_operation():
    p = Pipeline()
    p.control(action="reset", scenario="main_disruption", speed=10)
    p.control(action="trigger", trigger="skip_to_live")
    took = p.until_autopilot_done()
    assert took < 45
    w = p.sim.world
    assert w.first_dispatch_ms and (w.now_ms - w.first_dispatch_ms) / 60000 >= sim_app.LIVE_AFTER_DISPATCH_MIN
    assigned = {r["data"]["bus_id"] for r in p.planner.pub.of("dispatch") if r["data"]["action"] == "assign"}
    assert len(assigned) == 18
    assert w.metro["status"] == "suspended"
    assert p.sim.effective_speed == 10.0
    assert sum(b["boarded"] for b in p.ui("shuttle-boardings")) > 1000


def test_skip_to_summary_runs_the_whole_incident():
    p = Pipeline()
    p.control(action="reset", scenario="main_disruption", speed=10)
    p.control(action="trigger", trigger="skip_to_summary")
    took = p.until_autopilot_done()
    assert took < 90
    summary = p.ui("incident-summary")
    assert len(summary) == 1
    assert summary[0]["busy_routes_affected"] == 0 and summary[0]["moved"] > 3000


def test_recovery_scenario_restores_only_after_reaching_live():
    p = Pipeline()
    p.control(action="reset", scenario="recovery", speed=10)
    assert p.sim.world.metro["status"] == "normal"  # restore waits behind skip_to_live
    p.until_autopilot_done()
    assert p.sim.world.metro["status"] == "restored"
    assert p.sim.world.first_dispatch_ms


def test_glitch_skip_gives_up_without_a_plan():
    p = Pipeline()
    p.control(action="reset", scenario="short_glitch", speed=10)
    p.control(action="trigger", trigger="skip_to_plan")
    p.until_autopilot_done(max_real_s=200)
    assert not p.ui("deployment-plan")
    assert p.sim.effective_speed == 10.0


def test_reset_cancels_a_running_skip():
    p = Pipeline()
    p.control(action="reset", scenario="main_disruption", speed=10)
    p.control(action="trigger", trigger="skip_to_summary")
    for _ in range(30):
        p.step()
    p.control(action="reset", scenario="idle", speed=10)
    assert not p.sim.goals and p.sim.effective_speed == 10.0


def test_stale_bus_freezes_soon_after_the_plan_and_is_swapped_out():
    p = Pipeline()
    p.control(action="reset", scenario="stale_bus", speed=10)
    p.until_autopilot_done()
    first = p.ui("deployment-plan")[-1]
    assert "KA-01-F-3501" in {a["bus_id"] for a in first["assignments"]}
    for _ in range(int(60 / REAL_STEP_S)):  # one real minute at 1× (plan waiting)
        p.step()
    latest = p.ui("deployment-plan")[-1]
    assert "KA-01-F-3501" not in {a["bus_id"] for a in latest["assignments"]}
    assert len(latest["assignments"]) == 17  # dropped, not replaced: the controller sees the change
    assert "GPS stale" in {r["bus_id"]: r["reasons"][0] for r in latest["rejected"]}["KA-01-F-3501"]


def test_rebalance_scenario_lands_just_before_the_suggestion():
    p = Pipeline()
    p.control(action="reset", scenario="rebalance", speed=10)
    p.until_autopilot_done()
    assert not p.ui("rebalance-suggestions")
    for _ in range(int(30 / REAL_STEP_S)):  # 30 real seconds at 10×
        p.step()
    assert p.ui("rebalance-suggestions")
