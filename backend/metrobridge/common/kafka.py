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
