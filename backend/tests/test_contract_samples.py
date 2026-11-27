"""Writes one sample of every ui-events type the backend produces, for the frontend contract test
(frontend/src/types/__tests__/liveContract.test.ts validates them with the real Zod schemas)."""

import json
from pathlib import Path

from metrobridge.demand.app import Demand
from tests.harness import SETTINGS, Loop, Recorder

FIXTURE = Path(__file__).parent / "fixtures" / "ui_samples.json"


def test_write_ui_samples():
    apps = [Demand(SETTINGS, Recorder())]
    loop = Loop("main_disruption", apps)
    loop.run_for(20)
    for a in apps:
        a.flush_stats()
    samples: dict[str, dict] = {}
    for a in apps:
        for topic, env in a.pub.sent:
            if topic in ("ui-events", "pipeline-stats"):
                samples.setdefault(env["type"], env)
    FIXTURE.write_text(json.dumps(list(samples.values()), indent=1, ensure_ascii=False))
    assert {"metro-status", "station-demand", "deploy-decision", "pipeline-stats"} <= samples.keys()
