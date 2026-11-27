"""Topic names (without prefix) and partitions. Prefix comes from TOPIC_PREFIX."""

TOPICS: dict[str, int] = {
    "metro-status": 1,
    "gate-counts": 3,
    "bus-telemetry": 3,
    "bus-status": 3,
    "depots": 1,
    "demand": 3,
    "plans": 1,
    "ui-events": 1,
    "pipeline-stats": 1,
    "controller-actions": 1,  # must stay 1: approvals processed in order
    "demo-control": 1,
    "dispatch": 1,  # commands to buses (assign / release), in order
    "boardings": 3,  # bus passenger counters
}
