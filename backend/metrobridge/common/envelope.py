"""Records on every topic use the UI envelope shape: {type, ts, data} (+ `run`).

`ts` is the **simulated** time as an IST ISO string (e.g. 2026-11-28T18:30:00+05:30).
`run` identifies one simulator run; a new run tells every app to reset its state.
"""

from datetime import datetime, timedelta, timezone
from typing import Any

IST = timezone(timedelta(hours=5, minutes=30))


def ist_iso(ms: float) -> str:
    return datetime.fromtimestamp(ms / 1000, IST).strftime("%Y-%m-%dT%H:%M:%S+05:30")


def parse_ms(iso: str) -> int:
    return int(datetime.fromisoformat(iso).timestamp() * 1000)


def ist_time_to_ms(date: str, time: str) -> int:
    """Epoch ms for an IST date + wall-clock time ("2026-11-28", "18:25:00")."""
    return parse_ms(f"{date}T{time}+05:30")


def envelope(type_: str, sim_ms: float, data: dict[str, Any], run: str | None = None) -> dict[str, Any]:
    env: dict[str, Any] = {"type": type_, "ts": ist_iso(sim_ms), "data": data}
    if run:
        env["run"] = run
    return env
