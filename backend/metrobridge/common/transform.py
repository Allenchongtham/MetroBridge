"""Shared loop for the Transform apps (demand, planner, operations).

Consumes its topics, hands each record to `handle(topic, record)`, publishes `pipeline-stats`
every STATS_INTERVAL_MS, logs one line per stage every 10 s, and resets state on a new run.
Subclasses write outputs with `out(topic, type, data, key, stage)`.
"""

import time
from typing import Any

from metrobridge.common.config import Settings
from metrobridge.common.envelope import envelope, ist_iso, parse_ms
from metrobridge.common.kafka import Publisher, decode, make_consumer
from metrobridge.common.log import get_logger
from metrobridge.common.stats import StageMeter

LOG_EVERY_S = 10.0


class Transform:
    name = "transform"
    stages: list[str] = []
    inputs: list[str] = []

    def __init__(self, settings: Settings, publisher: Publisher | None = None) -> None:
        self.settings = settings
        self.log = get_logger(self.name)
        self.pub = publisher
        self.meter = StageMeter(self.stages)
        self.run: str | None = None
        self.now_ms = 0.0  # latest simulated time seen
        self.reset()

    # -------------------------------------------------------------- override

    def reset(self) -> None:
        """Clear all state (new simulator run)."""

    def handle(self, topic: str, rec: dict[str, Any]) -> None:
        raise NotImplementedError

    def on_tick(self) -> None:
        """Called about once per real second."""

    # -------------------------------------------------------------- helpers

    @property
    def now_iso(self) -> str:
        return ist_iso(self.now_ms or time.time() * 1000)

    def out(self, topic: str, type_: str, data: dict[str, Any], key: str | None = None,
            stage: str | None = None) -> dict[str, Any]:
        env = envelope(type_, self.now_ms, data, self.run)
        if self.pub:
            self.pub.send(topic, env, key=key)
        if stage:
            self.meter.record_out(stage, env)
        return env

    def accept(self, topic: str, rec: dict[str, Any]) -> None:
        """Track run + simulated time, then handle. Records from older runs are ignored."""
        run = rec.get("run")
        if run and run != self.run:
            if self.run is not None:
                self.log.info("new run %s: state cleared", run)
            self.run = run
            self.now_ms = 0.0  # the new run's clock starts again
            self.reset()
        ts = rec.get("ts")
        if isinstance(ts, str):
            try:
                self.now_ms = max(self.now_ms, parse_ms(ts))
            except ValueError:
                pass
        self.handle(topic, rec)

    def flush_stats(self) -> None:
        for data in self.meter.flush(self.now_iso):
            self.out("pipeline-stats", "pipeline-stats", data, key=data["stage"])

    # -------------------------------------------------------------- loop

    def run_forever(self) -> None:
        consumer = make_consumer(self.settings, self.name, offset_reset="latest")
        topics = [self.settings.topic(t) for t in self.inputs]
        consumer.subscribe(topics)
        prefix = len(self.settings.topic_prefix)
        self.log.info("consuming %s as group %s", ", ".join(topics), self.settings.group(self.name))
        now = time.monotonic()
        next_stats = now + self.settings.stats_interval_ms / 1000
        next_tick = now + 1
        next_log = now + LOG_EVERY_S
        try:
            while True:
                msg = consumer.poll(0.1)
                if msg is not None:
                    if msg.error():
                        self.log.warning("consumer: %s", msg.error())
                    else:
                        rec = decode(msg)
                        if rec is not None:
                            self.accept(msg.topic()[prefix:], rec)
                now = time.monotonic()
                if now >= next_tick:
                    next_tick = now + 1
                    self.on_tick()
                if now >= next_stats:
                    next_stats = now + self.settings.stats_interval_ms / 1000
                    self.flush_stats()
                if now >= next_log:
                    next_log = now + LOG_EVERY_S
                    for line in self.meter.log_lines():
                        self.log.info("%s", line)
                if self.pub:
                    self.pub.poll()
        finally:
            consumer.close()
            if self.pub:
                self.pub.flush()
