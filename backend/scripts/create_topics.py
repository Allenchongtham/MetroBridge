"""Create the prefixed topics (skips ones that exist). Run from backend/: python scripts/create_topics.py

If the ACL refuses topic creation from code, create them in the Kafka dashboard instead.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from confluent_kafka.admin import AdminClient, NewTopic  # noqa: E402

from metrobridge.common.config import load_settings  # noqa: E402
from metrobridge.common.kafka import _base  # noqa: E402
from metrobridge.common.topics import TOPICS  # noqa: E402


def main() -> int:
    settings = load_settings()
    admin = AdminClient(_base(settings))
    existing = admin.list_topics(timeout=15).topics
    wanted = [
        NewTopic(settings.topic(name), num_partitions=parts, replication_factor=1)
        for name, parts in TOPICS.items()
        if settings.topic(name) not in existing
    ]
    for name, parts in TOPICS.items():
        if settings.topic(name) in existing:
            have = len(existing[settings.topic(name)].partitions)
            note = "" if have == parts else f"  (want {parts})"
            print(f"exists   {settings.topic(name)}  partitions={have}{note}")
    failed = 0
    if not wanted:
        print("all topics exist")
        return 0
    for topic, future in admin.create_topics(wanted, request_timeout=20).items():
        try:
            future.result()
            print(f"created  {topic}")
        except Exception as exc:
            failed += 1
            print(f"FAILED   {topic}: {exc}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
