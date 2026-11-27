"""Per-stage in/out counters → `pipeline-stats` envelopes and one readable log line per stage.

Same shape as the browser mock's PipelineMeter, but counted from what the app really handled.
Rates are averaged over the last 5 windows so slow stages don't flicker to 0.
"""

import time
from collections import deque
from typing import Any

SAMPLE_LIMIT = 5
RATE_WINDOWS = 5


class _Counter:
    def __init__(self) -> None:
        self.ins = 0
        self.outs = 0
        self.total_in = 0
        self.total_out = 0
        self.last_event_ts: str | None = None
        self.sample_in: deque = deque(maxlen=SAMPLE_LIMIT)
        self.sample_out: deque = deque(maxlen=SAMPLE_LIMIT)
        self.history: deque = deque(maxlen=RATE_WINDOWS)


class StageMeter:
    def __init__(self, stages: list[str]) -> None:
        self.stages = stages
        self._c = {s: _Counter() for s in stages}
        self._window_start = time.monotonic()

    def reset(self) -> None:
        self.__init__(self.stages)

    def record_in(self, stage: str, env: dict[str, Any] | None = None, n: int = 1) -> None:
        c = self._c[stage]
        c.ins += n
        c.total_in += n
        if env is not None:
            c.sample_in.append(_clean(env))

    def record_out(self, stage: str, env: dict[str, Any]) -> None:
        c = self._c[stage]
        c.outs += 1
        c.total_out += 1
        c.last_event_ts = env.get("ts")
        c.sample_out.append(_clean(env))

    def flush(self, fallback_ts: str) -> list[dict[str, Any]]:
        """Close the window; one `pipeline-stats` data dict per stage."""
        now = time.monotonic()
        secs = max(0.25, now - self._window_start)
        self._window_start = now
        out = []
        for stage in self.stages:
            c = self._c[stage]
            c.history.append((c.ins, c.outs, secs))
            ins = sum(h[0] for h in c.history)
            outs = sum(h[1] for h in c.history)
            total_secs = sum(h[2] for h in c.history)
            out.append(
                {
                    "stage": stage,
                    "in_per_s": round(ins / total_secs, 1),
                    "out_per_s": round(outs / total_secs, 1),
                    "last_event_ts": c.last_event_ts or fallback_ts,
                    "sample_in": list(c.sample_in),
                    "sample_out": list(c.sample_out),
                }
            )
            c.ins = c.outs = 0
        return out

    def log_lines(self) -> list[str]:
        return [f"{s} in={self._c[s].total_in} out={self._c[s].total_out}" for s in self.stages]


def _clean(env: dict[str, Any]) -> dict[str, Any]:
    """Samples shown in the UI inspector: the envelope without internal fields."""
    return {"type": env.get("type"), "ts": env.get("ts"), "data": env.get("data")}
