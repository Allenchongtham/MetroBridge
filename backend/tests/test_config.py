from metrobridge.common.config import Settings
from metrobridge.common.topics import TOPICS


def make(group_tag: str = "") -> Settings:
    return Settings(
        app="probe", kafka_bootstrap="b:9093", kafka_username="u", kafka_password="secret",
        security_protocol="SASL_PLAINTEXT", sasl_mechanism="SCRAM-SHA-512",
        topic_prefix="glitch_", group_tag=group_tag, port=8080, log_level="INFO",
    )


def test_names_use_prefix():
    s = make()
    assert s.topic("demand") == "glitch_demand"
    assert s.group("demand") == "glitch_demand"
    assert make("local-").group("demand") == "glitch_local-demand"


def test_password_not_in_repr():
    assert "secret" not in repr(make())


def test_controller_actions_single_partition():
    assert TOPICS["controller-actions"] == 1
