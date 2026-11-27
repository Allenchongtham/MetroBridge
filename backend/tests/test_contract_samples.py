"""Writes one sample of every ui-events type the backend produces, for the frontend contract test
(frontend/src/types/__tests__/liveContract.test.ts validates them with the real Zod schemas)."""

import json
from pathlib import Path

from tests.test_operations import approved

FIXTURE = Path(__file__).parent / "fixtures" / "ui_samples.json"
EXPECTED = {
    "metro-status", "bus-telemetry", "station-gate-counts", "station-demand", "disruption-impact",
    "deploy-decision", "bus-pool", "corridor-demand", "deployment-plan", "bus-assignments",
    "shuttle-tracking", "shuttle-boardings", "passenger-info", "escalations", "rebalance-suggestions",
    "incident-summary", "pipeline-stats",
}


def test_write_ui_samples():
    loop, _, _ = approved()
    loop.run_for(130)
    samples: dict[str, dict] = {}
    for t in loop.transforms:
        t.flush_stats()
        for topic, env in t.pub.sent:
            if topic in ("ui-events", "pipeline-stats"):
                samples.setdefault(env["type"], env)
    FIXTURE.write_text(json.dumps(list(samples.values()), indent=1, ensure_ascii=False))
    assert EXPECTED <= samples.keys(), EXPECTED - samples.keys()
