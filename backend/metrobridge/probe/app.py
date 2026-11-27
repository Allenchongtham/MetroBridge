"""Probe: checks Kafka login, a produce/consume round trip, and HTTP + WebSocket serving.

Used once to answer the open Condense questions, then its connectors are deleted.
"""

import threading
import time
import uuid

import uvicorn
from fastapi import FastAPI, WebSocket, WebSocketDisconnect

from metrobridge.common.config import Settings
from metrobridge.common.kafka import make_consumer, make_producer, now_ms, to_json
from metrobridge.common.log import get_logger

log = get_logger("probe")
TEST_TOPIC = "metro-status"

state: dict[str, object] = {"kafka": "checking", "round_trip_ms": None, "error": None}


def kafka_check(settings: Settings) -> None:
    topic = settings.topic(TEST_TOPIC)
    try:
        producer = make_producer(settings)
        meta = producer.list_topics(timeout=15)
        ours = sorted(t for t in meta.topics if t.startswith(settings.topic_prefix))
        log.info("connected: %d brokers, %d %s* topics visible", len(meta.brokers), len(ours), settings.topic_prefix)
        if topic not in meta.topics:
            raise RuntimeError(f"topic {topic} not found; create it in the Kafka dashboard")

        group = f"probe-{uuid.uuid4().hex[:6]}"  # own group per run, so two probe deploys don't compete
        consumer = make_consumer(settings, group, offset_reset="latest")
        assigned = threading.Event()
        consumer.subscribe([topic], on_assign=lambda c, p: assigned.set())
        deadline = time.time() + 20
        while not assigned.is_set() and time.time() < deadline:
            consumer.poll(0.5)
        if not assigned.is_set():
            raise RuntimeError(f"no partition assigned for group {settings.group(group)}")

        probe_id = uuid.uuid4().hex[:8]
        sent = time.time()
        producer.produce(
            topic,
            key=b"probe",
            value=to_json({"type": "probe", "ts": now_ms(), "data": {"probe_id": probe_id}}),
            timestamp=now_ms(),
        )
        producer.flush(10)
        log.info("produced probe %s to %s", probe_id, topic)

        while time.time() < sent + 20:
            msg = consumer.poll(1.0)
            if msg is None:
                continue
            if msg.error():
                raise RuntimeError(str(msg.error()))
            if probe_id.encode() in (msg.value() or b""):
                ms = round((time.time() - sent) * 1000)
                state.update(kafka="ok", round_trip_ms=ms)
                log.info("round trip ok: consumed probe %s as %s in %d ms", probe_id, settings.group(group), ms)
                break
        else:
            raise RuntimeError("probe message not consumed within 20 s")
        consumer.close()
    except Exception as exc:  # report, keep HTTP running so Logs and /health stay readable
        state.update(kafka="error", error=str(exc))
        log.error("kafka check failed: %s", exc)


def build_api() -> FastAPI:
    api = FastAPI(title="MetroBridge probe")

    @api.get("/health")
    def health() -> dict[str, object]:
        return {"ok": True, "app": "probe", **state}

    @api.websocket("/ws")
    async def echo(ws: WebSocket) -> None:
        await ws.accept()
        log.info("websocket client connected")
        await ws.send_json({"type": "hello", "app": "probe"})
        try:
            while True:
                await ws.send_text(f"echo: {await ws.receive_text()}")
        except WebSocketDisconnect:
            log.info("websocket client left")

    return api


def run(settings: Settings) -> int:
    log.info(
        "starting: bootstrap=%s user=%s prefix=%s group=%s port=%d",
        settings.kafka_bootstrap, settings.kafka_username, settings.topic_prefix,
        settings.group("probe-*"), settings.port,
    )
    threading.Thread(target=kafka_check, args=(settings,), daemon=True).start()
    uvicorn.run(build_api(), host="0.0.0.0", port=settings.port, log_level="warning")
    return 0
