"""Kafka producer / consumer with the Condense SASL settings."""

import json
import time
from typing import Any

from confluent_kafka import Consumer, Producer

from metrobridge.common.config import Settings


def _base(settings: Settings) -> dict[str, Any]:
    conf: dict[str, Any] = {"bootstrap.servers": settings.kafka_bootstrap}
    if settings.security_protocol.upper() != "PLAINTEXT":
        conf.update(
            {
                "security.protocol": settings.security_protocol,
                "sasl.mechanisms": settings.sasl_mechanism,
                "sasl.username": settings.kafka_username,
                "sasl.password": settings.kafka_password,
            }
        )
    return conf


def make_producer(settings: Settings) -> Producer:
    return Producer({**_base(settings), "linger.ms": 20, "client.id": settings.group(settings.app)})


def make_consumer(settings: Settings, name: str, offset_reset: str = "latest") -> Consumer:
    return Consumer(
        {
            **_base(settings),
            "group.id": settings.group(name),
            "auto.offset.reset": offset_reset,
            "enable.auto.commit": True,
        }
    )


def to_json(value: Any) -> bytes:
    return json.dumps(value, separators=(",", ":")).encode()


def now_ms() -> int:
    """Real wall-clock time for Kafka timestamps (simulated time goes in the payload)."""
    return int(time.time() * 1000)


class Publisher:
    """JSON producer: topic names are given without prefix; real Kafka timestamps."""

    def __init__(self, settings: Settings, log) -> None:
        self._settings = settings
        self._producer = make_producer(settings)
        self._log = log
        self._errors = 0
        self.sent = 0

    def send(self, topic: str, value: Any, key: str | None = None) -> None:
        full = self._settings.topic(topic)
        payload = to_json(value)
        for _ in range(3):
            try:
                self._producer.produce(
                    full, key=key.encode() if key else None, value=payload,
                    timestamp=now_ms(), on_delivery=self._on_delivery,
                )
                break
            except BufferError:
                self._producer.poll(0.2)  # local queue full: let it drain
        self._producer.poll(0)
        self.sent += 1

    def _on_delivery(self, err, msg) -> None:
        if err is not None:
            self._errors += 1
            if self._errors <= 5 or self._errors % 100 == 0:
                self._log.error("delivery failed (%d so far) on %s: %s", self._errors, msg.topic(), err)

    def poll(self) -> None:
        self._producer.poll(0)

    def flush(self, timeout: float = 5) -> None:
        self._producer.flush(timeout)


def decode(msg) -> dict[str, Any] | None:
    """Parse a consumed record; None if it isn't a JSON object."""
    try:
        value = json.loads(msg.value())
    except (TypeError, ValueError):
        return None
    return value if isinstance(value, dict) else None
