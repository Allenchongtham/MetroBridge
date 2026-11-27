"""Simulator (Condense Input): runs the world in real time × speed and publishes sensor data.

Reads `demo-control` (reset / pause / speed / triggers) and `dispatch` (bus commands).
Every record carries `run`; a reset starts a new run so downstream apps clear their state.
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

TICK_S = 0.25  # world step (real seconds)
FAST_S = 1.0  # telemetry, gate counts
SLOW_S = 3.0  # bus status
STATIC_S = 10.0  # metro status, depots, full telemetry (topics keep only 30 min)
LOG_S = 10.0


class Simulator:
    def __init__(self, settings: Settings, publisher: Publisher) -> None:
        self.pub = publisher
        self.speed = settings.sim_speed
        self.seed = settings.sim_seed
        self.scenario_id = settings.scenario if settings.scenario in SCENARIOS else "main_disruption"
        self.playing = True
        self.plan_waiting = False  # a plan awaits the controller: run at 1× (like the mock)
        self.counts: dict[str, int] = {}
        self.new_run()

    def new_run(self) -> None:
        self.run = uuid.uuid4().hex[:8]
        self.plan_waiting = False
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

    def tick(self, real_dt: float) -> None:
        if self.playing:
            self.world.step(real_dt * (1.0 if self.plan_waiting else self.speed))


def run(settings: Settings) -> int:
    pub = Publisher(settings, log)
    sim = Simulator(settings, pub)
    consumer = make_consumer(settings, "simulator", offset_reset="latest")
    consumer.subscribe([settings.topic(t) for t in ("demo-control", "dispatch", "plans")])

    last = time.monotonic()
    due = {"fast": last, "slow": last, "static": last + STATIC_S, "log": last + LOG_S}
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
            if now >= due["fast"]:
                due["fast"] = now + FAST_S
                w.emit_telemetry()
                w.emit_gate_counts()
            if now >= due["slow"]:
                due["slow"] = now + SLOW_S
                w.emit_bus_status()
            if now >= due["static"]:
                due["static"] = now + STATIC_S
                w.emit_metro()
                w.emit_depots()
                w.emit_telemetry(everyone=True)
            if now >= due["log"]:
                due["log"] = now + LOG_S
                log.info("run=%s sim=%s metro=%s %s out=%s", sim.run, w.now_iso[11:19],
                         w.metro["status"], "playing" if sim.playing else "paused", sim.counts)
            pub.poll()
    finally:
        consumer.close()
        pub.flush()
