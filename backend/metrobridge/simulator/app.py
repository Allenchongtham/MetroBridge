"""Simulator (Condense Input): runs the world in real time × speed and publishes sensor data.

Reads `demo-control` (reset / pause / speed / triggers) and `dispatch` (bus commands).
Every record carries `run`; a reset starts a new run so downstream apps clear their state.

Skip triggers (Plan / Live / Summary buttons) run a demo autopilot: the world runs at turbo speed
until the requested moment. For Live / Summary it approves the plan on the controller's behalf
(a normal `plan.approve` on `controller-actions`), so the planner on Condense still does the dispatch.
"""

import time
import uuid
from typing import Any

from metrobridge.common.config import Settings
from metrobridge.common.envelope import envelope
from metrobridge.common.kafka import Publisher, decode, make_consumer
from metrobridge.common.log import get_logger
from metrobridge.simulator.scenarios import SCENARIOS
from metrobridge.simulator.world import World

log = get_logger("simulator")

TICK_S = 0.1  # world step (real seconds)
# Report cadence: every N real seconds, or every N simulated seconds when the clock runs fast, so
# downstream apps see the same data density at any speed (bus GPS never looks stale at 60×).
FAST_S, FAST_SIM_S = 1.0, 10.0  # telemetry, gate counts
SLOW_S, SLOW_SIM_S = 3.0, 30.0  # bus status
STATIC_S, STATIC_SIM_S = 10.0, 100.0  # metro status, depots, full telemetry (topics keep only 30 min)
LOG_S = 10.0

TURBO_SPEED = 60.0  # autopilot speed while skipping ahead
GOAL_TIMEOUT_MIN = 90  # give up on a goal after this many simulated minutes (e.g. no plan in a glitch)
LIVE_AFTER_DISPATCH_MIN = 16  # "Live": delay alert (14 min) and rebalance window (15 min) have started
REBALANCE_LEAD_MIN = 33  # the first rebalance suggestion comes ~35 min after dispatch (seed 2026)
SERVICE_BEFORE_RESTORE_MIN = 20  # "Summary": shuttles run this long, then the metro comes back
SUMMARY_AFTER_CLEAR_MIN = 5  # operations writes the summary 4 min after queues clear
SUMMARY_AFTER_RESTORE_MAX_MIN = 26  # ... or 25 min after the restore at the latest
SKIPS: dict[str, list[tuple[str, float]]] = {
    "skip_to_plan": [("plan", 0)],
    "skip_to_live": [("plan", 0), ("approve", 0), ("after_dispatch", LIVE_AFTER_DISPATCH_MIN)],
    "skip_to_rebalance": [("plan", 0), ("approve", 0), ("after_dispatch", REBALANCE_LEAD_MIN)],
    "skip_to_summary": [("plan", 0), ("approve", 0), ("after_dispatch", SERVICE_BEFORE_RESTORE_MIN),
                        ("trigger:restore_metro", 0), ("summary", 0)],
}


class Simulator:
    def __init__(self, settings: Settings, publisher: Publisher) -> None:
        self.pub = publisher
        self.speed = settings.sim_speed
        self.seed = settings.sim_seed
        self.scenario_id = settings.scenario if settings.scenario in SCENARIOS else "main_disruption"
        self.playing = True
        self.plan_waiting = False  # a plan awaits the controller: run at 1× (like the mock)
        self.plan_id: str | None = None  # latest plan of this run (for the autopilot's approval)
        self.goals: list[tuple[str, float]] = []  # autopilot queue, see SKIPS
        self.counts: dict[str, int] = {}
        self.new_run()

    def new_run(self) -> None:
        self.run = uuid.uuid4().hex[:8]
        self.plan_waiting = False
        self.plan_id = None
        self.goals = []
        self.goal_started_ms = 0.0
        self.approval_sent = False
        self.cleared_since_ms: float | None = None
        self.world = World(SCENARIOS[self.scenario_id], self.seed, self._emit)
        log.info("new run %s: scenario=%s seed=%d speed=%gx start=%s",
                 self.run, self.scenario_id, self.seed, self.speed, self.world.now_iso)
        self.world.emit_snapshot()
        for trigger in self.world.scenario.demo_start:
            self.trigger(trigger)

    def _emit(self, topic: str, type_: str, data: dict[str, Any], key: str) -> None:
        self.pub.send(topic, envelope(type_, self.world.now_ms, data, self.run), key=key)
        self.counts[topic] = self.counts.get(topic, 0) + 1

    # ------------------------------------------------------------ commands

    def handle(self, topic: str, rec: dict[str, Any]) -> None:
        if topic.endswith("plans"):
            if rec.get("run") == self.run:
                status = (rec.get("data") or {}).get("status")
                self.plan_id = (rec.get("data") or {}).get("plan_id") or self.plan_id
                if status == "pending" and self.world.plan_ready_ms is None:
                    self.world.plan_ready_ms = self.world.now_ms
                if (status == "pending") != self.plan_waiting:
                    self.plan_waiting = status == "pending"
                    log.info("plan %s %s: running at %s", rec["data"].get("plan_id"), status,
                             "1x until it is decided" if self.plan_waiting else f"{self.speed:g}x")
            return
        if topic.endswith("dispatch"):
            if rec.get("run") in (None, self.run):
                self.world.handle_dispatch(rec.get("data", {}))
            return
        p = rec.get("payload", rec)  # demo.control payload as sent by the browser
        if isinstance(p.get("speed"), (int, float)) and p["speed"] > 0:
            self.speed = float(p["speed"])
        if isinstance(p.get("seed"), int):
            self.seed = p["seed"]
        action = p.get("action")
        log.info("demo control: %s", {k: v for k, v in p.items() if v is not None})
        if action == "reset":
            if p.get("scenario") in SCENARIOS:
                self.scenario_id = p["scenario"]
            self.playing = True
            self.new_run()
        elif action == "pause":
            self.playing = False
        elif action == "start":
            self.playing = True
        elif action == "trigger" and p.get("trigger"):
            self.trigger(p["trigger"])

    def trigger(self, name: str) -> None:
        if name in SKIPS:
            log.info("autopilot: %s (turbo %gx)", name, TURBO_SPEED)
            self._queue(SKIPS[name])
        elif self.goals:
            self._queue([(f"trigger:{name}", 0)])  # e.g. "recovery" = skip to live, then restore
        else:
            self._run_trigger(name)

    def _queue(self, goals: list[tuple[str, float]]) -> None:
        if not self.goals:
            self.goal_started_ms = self.world.now_ms
        self.goals.extend(goals)

    def _run_trigger(self, name: str) -> None:
        w = self.world
        if name == "restore_metro":
            w.restore_metro()
        elif name == "delay_bus":
            w.delay_bus("KA-01-F-3388", 6)
        elif name == "freeze_bus_gps":
            w.freeze_gps("KA-01-F-3501")
        else:
            log.warning("trigger %s not handled by the simulator yet", name)

    # ------------------------------------------------------------ loop

    @property
    def effective_speed(self) -> float:
        if self.goals:
            return TURBO_SPEED
        return 1.0 if self.plan_waiting else self.speed

    def tick(self, real_dt: float) -> None:
        if self.playing:
            self.world.step(real_dt * self.effective_speed)
        while self.goals and self._goal_done(*self.goals[0]):
            self.goals.pop(0)
            self.goal_started_ms = self.world.now_ms
            self.approval_sent = False
            if not self.goals:
                log.info("autopilot: arrived at %s, back to %s", self.world.now_iso[11:19],
                         "1x (plan waiting)" if self.plan_waiting else f"{self.speed:g}x")

    def _goal_done(self, goal: str, minutes: float) -> bool:
        w = self.world
        if (w.now_ms - self.goal_started_ms) / 60000 > GOAL_TIMEOUT_MIN:
            log.warning("autopilot: gave up on %s after %d sim-min", goal, GOAL_TIMEOUT_MIN)
            self.goals.clear()
            return False
        if goal == "plan":
            return self.plan_waiting or bool(w.first_dispatch_ms)
        if goal == "approve":
            if w.first_dispatch_ms:
                return True
            if self.plan_waiting and self.plan_id and not self.approval_sent:
                self._approve(self.plan_id)
            return False
        if goal == "after_dispatch":
            return bool(w.first_dispatch_ms) and (w.now_ms - w.first_dispatch_ms) / 60000 >= minutes
        if goal.startswith("trigger:"):
            self._run_trigger(goal.split(":", 1)[1])
            return True
        if goal == "summary":
            if not w.restored_ms:
                return False
            # Same test operations uses for its summary: no shuttle working, queues empty.
            busy = any(b.mode in ("to_corridor", "shuttle") for b in w.buses)
            if busy or sum(st.waiting for st in w.stations.values()) >= 1:
                self.cleared_since_ms = None
            elif self.cleared_since_ms is None:
                self.cleared_since_ms = w.now_ms
            after_clear = self.cleared_since_ms is not None and (
                w.now_ms - self.cleared_since_ms) / 60000 >= SUMMARY_AFTER_CLEAR_MIN
            return after_clear or (w.now_ms - w.restored_ms) / 60000 >= SUMMARY_AFTER_RESTORE_MAX_MIN
        log.warning("autopilot: unknown goal %s", goal)
        return True

    def _approve(self, plan_id: str) -> None:
        """Approve as the controller would: the planner on Condense dispatches the buses."""
        self.approval_sent = True
        record = {"action": "plan.approve", "payload": {"plan_id": plan_id, "by": "demo autopilot"},
                  "run": self.run, "received_ms": int(time.time() * 1000)}
        self.pub.send("controller-actions", record, key=plan_id)
        log.info("autopilot: approved %s on the controller's behalf", plan_id)


def run(settings: Settings) -> int:
    pub = Publisher(settings, log)
    sim = Simulator(settings, pub)
    consumer = make_consumer(settings, "simulator", offset_reset="latest")
    consumer.subscribe([settings.topic(t) for t in ("demo-control", "dispatch", "plans")])

    last = time.monotonic()
    due = {"fast": last, "slow": last, "static": last + STATIC_S, "log": last + LOG_S}
    sim_last = {"fast": sim.world.now_ms, "slow": sim.world.now_ms, "static": sim.world.now_ms}

    def report_due(name: str, now: float, real_s: float, sim_s: float) -> bool:
        w = sim.world
        if w.now_ms < sim_last[name]:  # new run: its clock restarted
            sim_last[name] = w.now_ms
        if now >= due[name] or w.now_ms - sim_last[name] >= sim_s * 1000:
            due[name] = now + real_s
            sim_last[name] = w.now_ms
            return True
        return False

    try:
        while True:
            msg = consumer.poll(TICK_S)
            if msg is not None and not msg.error():
                rec = decode(msg)
                if rec is not None:
                    sim.handle(msg.topic(), rec)
            elif msg is not None:
                log.warning("consumer: %s", msg.error())

            now = time.monotonic()
            sim.tick(now - last)
            last = now
            w = sim.world
            if report_due("fast", now, FAST_S, FAST_SIM_S):
                w.emit_telemetry()
                w.emit_gate_counts()
            if report_due("slow", now, SLOW_S, SLOW_SIM_S):
                w.emit_bus_status()
            if report_due("static", now, STATIC_S, STATIC_SIM_S):
                w.emit_metro()
                w.emit_depots()
                w.emit_telemetry(everyone=True)
            if now >= due["log"]:
                due["log"] = now + LOG_S
                log.info("run=%s sim=%s metro=%s %s %gx%s out=%s", sim.run, w.now_iso[11:19],
                         w.metro["status"], "playing" if sim.playing else "paused", sim.effective_speed,
                         f" autopilot={sim.goals[0][0]}" if sim.goals else "", sim.counts)
            pub.poll()
    finally:
        consumer.close()
        pub.flush()
