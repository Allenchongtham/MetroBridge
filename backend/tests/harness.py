"""Run the simulator world and transforms together in memory (no Kafka) for tests."""

from typing import Any

from metrobridge.common.config import Settings
from metrobridge.common.envelope import envelope
from metrobridge.simulator.scenarios import SCENARIOS
from metrobridge.simulator.world import World

SETTINGS = Settings(
    app="test", kafka_bootstrap="x", kafka_username="x", kafka_password="x",
    security_protocol="PLAINTEXT", sasl_mechanism="x", topic_prefix="t_", group_tag="", port=0,
    log_level="INFO",
)


class Recorder:
    def __init__(self) -> None:
        self.sent: list[tuple[str, dict[str, Any]]] = []

    def send(self, topic: str, value: dict[str, Any], key: str | None = None) -> None:
        self.sent.append((topic, value))

    def of(self, topic: str, type_: str | None = None) -> list[dict[str, Any]]:
        return [v for t, v in self.sent if t == topic and (type_ is None or v.get("type") == type_)]

    def poll(self) -> None: ...
    def flush(self, timeout: float = 0) -> None: ...


class Loop:
    """World + transforms. Every simulated `report_s` the world reports like the real simulator;
    records flow to every transform that subscribes to the topic, outputs flow on."""

    def __init__(self, scenario: str, transforms: list, run: str = "r1") -> None:
        self.run = run
        self.raw: list[tuple[str, dict[str, Any]]] = []
        self.world = World(SCENARIOS[scenario], 2026, self._emit)
        self.transforms = transforms
        self.world.emit_snapshot()
        self._deliver()

    def _emit(self, topic: str, type_: str, data: dict[str, Any], key: str) -> None:
        self.raw.append((topic, envelope(type_, self.world.now_ms, data, self.run)))

    def _deliver(self) -> None:
        while self.raw:
            topic, rec = self.raw.pop(0)
            if topic == "dispatch":
                self.world.handle_dispatch(rec.get("data", {}))
            for t in self.transforms:
                if topic in t.inputs:
                    before = len(t.pub.sent)
                    t.accept(topic, rec)
                    for out_topic, value in t.pub.sent[before:]:
                        if out_topic not in ("ui-events", "pipeline-stats"):
                            self.raw.append((out_topic, value))

    def run_for(self, minutes: float, report_s: float = 10) -> None:
        steps = int(minutes * 60 / report_s)
        for i in range(steps):
            self.world.step(report_s)
            self.world.emit_telemetry()
            self.world.emit_gate_counts()
            if i % 3 == 0:
                self.world.emit_bus_status()
            self._deliver()
            for t in self.transforms:
                before = len(t.pub.sent)
                t.on_tick()
                self.raw.extend((o, v) for o, v in t.pub.sent[before:] if o not in ("ui-events", "pipeline-stats"))
            self._deliver()

    def action(self, action: str, **payload: Any) -> None:
        """A controller click arriving on `controller-actions` (as the gateway writes it)."""
        rec = {"action": action, "payload": payload, "run": self.run}
        for t in self.transforms:
            if "controller-actions" in t.inputs:
                before = len(t.pub.sent)
                t.accept("controller-actions", rec)
                self.raw.extend((o, v) for o, v in t.pub.sent[before:] if o not in ("ui-events", "pipeline-stats"))
        self._deliver()
