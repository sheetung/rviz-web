"""System parameters must not be overridden from the shell or a dotenv file."""

from dataclasses import FrozenInstanceError

import pytest

from app.core.config import Settings, get_settings


def test_system_parameters_ignore_environment(monkeypatch):
    monkeypatch.setenv("CONFIG_MAX_BYTES", "2048")
    monkeypatch.setenv("RTSP_TRANSPORT", "udp")
    monkeypatch.setenv("FFMPEG_PATH", "/tmp/custom-ffmpeg")
    settings = Settings()
    assert settings.config_max_bytes == 1_048_576
    assert settings.rtsp_transport == "tcp"
    assert settings.ffmpeg_path == "ffmpeg"


def test_system_parameters_are_immutable():
    with pytest.raises(FrozenInstanceError):
        get_settings().rtsp_transport = "udp"
