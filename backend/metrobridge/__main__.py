"""Entry point: `python -m metrobridge` runs the app named by APP."""

import importlib
import sys

from metrobridge.common.config import load_settings
from metrobridge.common.log import get_logger, setup_logging

APPS = ("probe", "simulator", "demand", "planner", "operations", "gateway")


def main() -> int:
    settings = load_settings()
    setup_logging(settings.log_level)
    log = get_logger("main")
    if settings.app not in APPS:
        log.error("unknown APP=%r; expected one of %s", settings.app, ", ".join(APPS))
        return 2
    module = importlib.import_module(f"metrobridge.{settings.app}.app")
    return module.run(settings) or 0


if __name__ == "__main__":
    sys.exit(main())
