"""Gateway (Condense Output, Expose HTTPs): WebSocket bridge between the pipeline and browsers.

- Forwards `ui-events` and `pipeline-stats` envelopes to every connected browser.
- Keeps the latest message per entity (and recent one-off events) and replays them to each new
  browser, so a page opened mid-incident shows the current state at once.
- Browser actions go to `controller-actions` (plan / rebalance / incident) or `demo-control`.
- `/health` reports status. No pipeline logic lives here.
"""

import asyncio
import json
import threading
import time
from collections import OrderedDict
from typing import Any

import uvicorn
from fastapi import FastAPI, WebSocket, WebSocketDisconnect

from metrobridge.common.config import Settings
from metrobridge.common.kafka import Publisher, decode, make_consumer
from metrobridge.common.log import get_logger

log = get_logger("gateway")

# Entity key per state type; anything else is a one-off event kept in a short history.
STATE_KEYS: dict[str, tuple[str, ...]] = {
    "metro-status": ("line",),
    "station-demand": ("station_id",),
    "station-gate-counts": ("station_id",),
    "bus-telemetry": ("bus_id",),
    "bus-pool": ("bus_id",),
    "bus-assignments": ("bus_id",),
    "shuttle-tracking": ("bus_id",),
    "corridor-demand": ("corridor_id",),
    "deployment-plan": (),
    "passenger-info": ("station_id",),
    "pipeline-stats": ("stage",),
    "disruption-impact": (),
    "deploy-decision": (),
    "shuttle-boardings": ("bus_id", "station_id"),  # cached as a running total, see Hub.accept
}
MAX_EVENTS = 300
ACTION_TOPICS = {
    "plan.approve": "controller-actions",
    "plan.edit": "controller-actions",
    "plan.reject": "controller-actions",
    "rebalance.respond": "controller-actions",
    "incident.close": "controller-actions",
    "demo.control": "demo-control",
}


class Hub:
    """Latest-state cache + fan-out to browser queues (runs on the asyncio loop)."""

    def __init__(self) -> None:
        self.cache: OrderedDict[str, dict[str, Any]] = OrderedDict()
        self.events = 0
        self.run: str | None = None
        self.clients: set[asyncio.Queue] = set()
        self.received = 0

    def accept(self, env: dict[str, Any]) -> None:
        self.received += 1
        run = env.get("run")
        if run and run != self.run:
            if self.run is not None:
                log.info("new run %s: clearing cache (%d entries)", run, len(self.cache))
            self.run = run
            self.cache.clear()
            self.events = 0
        env = {"type": env.get("type"), "ts": env.get("ts"), "data": env.get("data")}
        key = self._key(env)
        cached = env
        if env["type"] == "shuttle-boardings":
            # Boardings are increments. Cache a running total per bus + station so a browser
            # that joins late still adds up to the true number of people moved.
            prev = self.cache.get(key)
            total = (prev["data"]["boarded"] if prev else 0) + int((env["data"] or {}).get("boarded", 0))
            cached = {**env, "data": {**env["data"], "boarded": total}}
        # Updating a key keeps its first position: a late browser replays in the order things
        # happened (metro suspended → decision → plan), not in the order they last changed.
        self.cache[key] = cached
        if key.startswith("event:"):
            self.events += 1
            if self.events > MAX_EVENTS:
                oldest = next(k for k in self.cache if k.startswith("event:"))
                del self.cache[oldest]
                self.events -= 1
        text = json.dumps(env, separators=(",", ":"))
        for q in list(self.clients):
            if q.full():
                continue  # slow browser: drop rather than block everyone
            q.put_nowait(text)

    def _key(self, env: dict[str, Any]) -> str:
        t = env["type"]
        if t in STATE_KEYS:
            data = env.get("data") or {}
            return ":".join([t, *(str(data.get(f, "")) for f in STATE_KEYS[t])])
        return f"event:{self.received}"

    def snapshot(self) -> list[str]:
        return [json.dumps(e, separators=(",", ":")) for e in self.cache.values()]


def consume_forever(settings: Settings, hub: Hub, loop: asyncio.AbstractEventLoop) -> None:
    consumer = make_consumer(settings, "gateway", offset_reset="latest")
    consumer.subscribe([settings.topic("ui-events"), settings.topic("pipeline-stats")])
    log.info("consuming %s, %s", settings.topic("ui-events"), settings.topic("pipeline-stats"))
    while True:
        msg = consumer.poll(0.5)
        if msg is None:
            continue
        if msg.error():
            log.warning("consumer: %s", msg.error())
            continue
        env = decode(msg)
        if env and isinstance(env.get("type"), str):
            loop.call_soon_threadsafe(hub.accept, env)


def build_api(settings: Settings, hub: Hub, pub: Publisher) -> FastAPI:
    api = FastAPI(title="MetroBridge gateway")
    started = time.time()

    @api.on_event("startup")
    async def start_consumer() -> None:
        loop = asyncio.get_running_loop()
        threading.Thread(target=consume_forever, args=(settings, hub, loop), daemon=True).start()

    @api.get("/health")
    def health() -> dict[str, Any]:
        return {"ok": True, "app": "gateway", "clients": len(hub.clients), "cached": len(hub.cache),
                "received": hub.received, "run": hub.run, "uptime_s": round(time.time() - started)}

    @api.websocket("/ws")
    async def ws(socket: WebSocket) -> None:
        await socket.accept()
        queue: asyncio.Queue = asyncio.Queue(maxsize=2000)
        for text in hub.snapshot():
            queue.put_nowait(text)
        hub.clients.add(queue)
        log.info("browser connected (%d open), replayed %d", len(hub.clients), queue.qsize())

        async def pump() -> None:
            while True:
                await socket.send_text(await queue.get())

        sender = asyncio.create_task(pump())
        try:
            while True:
                handle_action(await socket.receive_text(), pub, hub)
        except WebSocketDisconnect:
            pass
        finally:
            sender.cancel()
            hub.clients.discard(queue)
            log.info("browser left (%d open)", len(hub.clients))

    return api


def handle_action(text: str, pub: Publisher, hub: Hub) -> None:
    try:
        action = json.loads(text)
        topic = ACTION_TOPICS[action["action"]]
        payload = action.get("payload") or {}
    except (ValueError, KeyError, TypeError):
        log.warning("ignored malformed action: %.200s", text)
        return
    key = payload.get("plan_id") or payload.get("suggestion_id") or payload.get("incident_id") or "demo"
    record = {"action": action["action"], "payload": payload, "run": hub.run, "received_ms": int(time.time() * 1000)}
    pub.send(topic, record if topic == "controller-actions" else payload, key=str(key))
    pub.flush(2)
    log.info("action %s → %s", action["action"], topic)


def run(settings: Settings) -> int:
    hub = Hub()
    pub = Publisher(settings, log)
    log.info("gateway on port %d (WebSocket /ws, health /health)", settings.port)
    uvicorn.run(build_api(settings, hub, pub), host="0.0.0.0", port=settings.port, log_level="warning")
    return 0
