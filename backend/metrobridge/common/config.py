"""Settings from environment variables (same names locally and on Condense)."""

import os
from dataclasses import dataclass, field

from dotenv import find_dotenv, load_dotenv


class ConfigError(RuntimeError):
    pass


@dataclass(frozen=True)
class Settings:
    app: str
    kafka_bootstrap: str
    kafka_username: str
    kafka_password: str = field(repr=False)
    security_protocol: str
    sasl_mechanism: str
    topic_prefix: str
    group_tag: str
    port: int
    log_level: str
    sim_speed: float = 10.0
    sim_seed: int = 2026
    scenario: str = "main_disruption"
    stats_interval_ms: int = 1000

    def topic(self, name: str) -> str:
        """Full topic name, e.g. metro-status -> glitch_metro-status."""
        return f"{self.topic_prefix}{name}"

    def group(self, name: str) -> str:
        """Consumer group, e.g. demand -> glitch_demand (glitch_local-demand on a laptop)."""
        return f"{self.topic_prefix}{self.group_tag}{name}"


def _required(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        raise ConfigError(f"missing env var {name}")
    return value


def load_settings() -> Settings:
    # Local runs read the repo's .env; on Condense there is none and env vars are used.
    load_dotenv(find_dotenv(usecwd=True), override=False)
    return Settings(
        app=os.environ.get("APP", "").strip(),
        kafka_bootstrap=_required("KAFKA_BOOTSTRAP"),
        kafka_username=_required("KAFKA_USERNAME"),
        kafka_password=_required("KAFKA_PASSWORD"),
        security_protocol=os.environ.get("KAFKA_SECURITY_PROTOCOL", "SASL_PLAINTEXT"),
        sasl_mechanism=os.environ.get("KAFKA_SASL_MECHANISM", "SCRAM-SHA-512"),
        topic_prefix=_required("TOPIC_PREFIX"),
        group_tag=os.environ.get("GROUP_TAG", ""),
        port=int(os.environ.get("PORT", "8080")),
        log_level=os.environ.get("LOG_LEVEL", "INFO"),
        sim_speed=float(os.environ.get("SIM_SPEED", "10")),
        sim_seed=int(os.environ.get("SIM_SEED", "2026")),
        scenario=os.environ.get("SCENARIO", "main_disruption"),
        stats_interval_ms=int(os.environ.get("STATS_INTERVAL_MS", "1000")),
    )
