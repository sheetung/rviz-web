import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from app.api.v1 import video


def _settings(**overrides):
    values = {
        "rtsp_transport": "tcp",
        "rtsp_frame_rate": 12,
        "rtsp_width": 640,
        "rtsp_jpeg_quality": 5,
        "rtsp_startup_timeout": 10.0,
        "rtsp_session_ttl": 300,
        "rtsp_max_sessions": 4,
        "rtsp_max_streams": 4,
        "rtsp_max_streams_per_session": 1,
        "ffmpeg_path": "ffmpeg",
    }
    values.update(overrides)
    return SimpleNamespace(**values)


@pytest.fixture(autouse=True)
def clear_video_state():
    video._pending_streams.clear()
    video._video_sessions.clear()
    video._active_stream_processes.clear()
    video._pending_probes = 0
    yield
    video._pending_streams.clear()
    video._video_sessions.clear()
    video._active_stream_processes.clear()
    video._pending_probes = 0


def test_ffmpeg_command_uses_configured_rtsp_source(monkeypatch):
    monkeypatch.setattr(video.shutil, "which", lambda _: "/usr/bin/ffmpeg")

    command = video._build_ffmpeg_command(
        _settings(),
        "rtsp://192.168.1.66:8554/1",
    )

    assert command[0] == "/usr/bin/ffmpeg"
    assert command[command.index("-i") + 1] == "rtsp://192.168.1.66:8554/1"
    assert command[command.index("-rtsp_transport") + 1] == "tcp"
    assert "fps=12,scale=640:-2:force_original_aspect_ratio=decrease" in command
    assert command[-2:] == ["image2pipe", "pipe:1"]
    assert "-rw_timeout" not in command

    probe_command = video._build_ffmpeg_command(
        _settings(),
        "rtsp://192.168.1.66:8554/1",
        frame_limit=1,
    )
    assert probe_command[probe_command.index("-frames:v") + 1] == "1"
    assert "-rw_timeout" not in probe_command


def test_jpeg_frames_are_extracted_without_losing_remainder():
    first = b"\xff\xd8first\xff\xd9"
    second = b"\xff\xd8second\xff\xd9"
    buffer = bytearray(b"noise" + first + second)

    assert video._pop_jpeg_frame(buffer) == first
    assert video._pop_jpeg_frame(buffer) == second
    assert video._pop_jpeg_frame(buffer) is None


def test_non_rtsp_source_is_rejected():
    with pytest.raises(ValueError):
        video._validated_rtsp_url("http://192.168.1.66/video")


def test_rejects_control_characters_before_process_creation():
    with pytest.raises(ValueError):
        video._validated_rtsp_url("rtsp://camera.invalid/stream\x00")


@pytest.mark.asyncio
async def test_deletion_during_launch_releases_slot_and_process(monkeypatch):
    monkeypatch.setattr(video, "get_settings", _settings)
    monkeypatch.setattr(video.shutil, "which", lambda _: "/usr/bin/ffmpeg")
    video._video_sessions["test"] = ("rtsp://camera.invalid/live", float("inf"))
    started, proceed = asyncio.Event(), asyncio.Event()
    process = object()

    async def launch(*args, **kwargs):
        started.set()
        await proceed.wait()
        return process

    stop = AsyncMock()
    monkeypatch.setattr(video.asyncio, "create_subprocess_exec", launch)
    monkeypatch.setattr(video, "_stop_process", stop)
    opening = asyncio.create_task(video.stream_video("test", None))
    await asyncio.wait_for(started.wait(), 1)
    with pytest.raises(video.HTTPException) as busy:
        await asyncio.wait_for(video.stream_video("test", None), 1)
    assert busy.value.status_code == 429
    await asyncio.wait_for(video.delete_video_session("test"), 1)
    proceed.set()
    with pytest.raises(video.HTTPException) as gone:
        await opening
    assert gone.value.status_code == 404
    stop.assert_awaited_once_with(process)
    assert not video._active_stream_processes and not video._pending_streams


@pytest.mark.asyncio
@pytest.mark.parametrize("disconnect", [True, False])
async def test_response_cleanup_on_early_disconnect_or_idle(monkeypatch, disconnect):
    monkeypatch.setattr(video, "get_settings", _settings)
    monkeypatch.setattr(video.shutil, "which", lambda _: "/usr/bin/ffmpeg")
    video._video_sessions["test"] = ("rtsp://camera.invalid/live", float("inf"))
    process = AsyncMock()
    process.stderr.readline.return_value = b""
    stop = AsyncMock()
    read = AsyncMock(side_effect=[b"frame", asyncio.TimeoutError()])
    monkeypatch.setattr(video, "_stop_process", stop)
    monkeypatch.setattr(video, "_read_jpeg_frame", read)
    monkeypatch.setattr(video.asyncio, "create_subprocess_exec", AsyncMock(return_value=process))
    request = AsyncMock()
    request.is_disconnected.return_value = False
    response = await video.stream_video("test", request)

    async def send(_message):
        if disconnect:
            raise RuntimeError("closed before iteration")

    scope = {"type": "http", "asgi": {"spec_version": "2.4"}}
    if disconnect:
        with pytest.raises(RuntimeError, match="closed before iteration"):
            await response(scope, AsyncMock(), send)
    else:
        await response(scope, AsyncMock(), send)
    assert read.await_count == (1 if disconnect else 2)
    stop.assert_awaited_once_with(process)
    assert not video._active_stream_processes and not video._pending_streams


@pytest.mark.asyncio
@pytest.mark.parametrize("host", ["192.168.1.66", "10.0.3.4", "172.31.1.9", "[fd00::12]"])
async def test_local_cameras_work_without_overrides(host):
    url = f"rtsp://{host}/live"
    assert await video._validated_rtsp_destination(url) == url


@pytest.mark.asyncio
@pytest.mark.parametrize("host", [
    "127.0.0.1", "0.0.0.0", "169.254.169.254", "224.1.2.3", "192.0.2.1",
    "[::1]", "[::ffff:127.0.0.1]", "[fe80::1]", "[ff02::1]",
])
async def test_rejects_special_camera_destinations(host):
    with pytest.raises(ValueError, match="不允许访问"):
        await video._validated_rtsp_destination(f"rtsp://{host}/live")


@pytest.mark.asyncio
async def test_rtsp_domain_is_pinned_to_the_validated_address(monkeypatch):
    monkeypatch.setattr(
        asyncio.get_running_loop(),
        "getaddrinfo",
        AsyncMock(
            return_value=[
                (
                    None,
                    None,
                    None,
                    None,
                    ("8.8.8.8", 554),
                )
            ]
        ),
    )

    destination = await video._validated_rtsp_destination(
        "rtsp://user:secret@camera.example:8554/live?profile=1",
    )

    assert destination == "rtsp://user:secret@8.8.8.8:8554/live?profile=1"


@pytest.mark.asyncio
async def test_video_status_does_not_expose_rtsp_url(monkeypatch):
    monkeypatch.setattr(video, "get_settings", lambda: _settings())
    monkeypatch.setattr(video.shutil, "which", lambda _: "/usr/bin/ffmpeg")

    status = await video.get_video_status()

    assert status.ready is True
    assert "192.168.1.66" not in status.model_dump_json()


@pytest.mark.asyncio
async def test_video_session_uses_an_opaque_stream_path(monkeypatch):
    monkeypatch.setattr(video, "get_settings", lambda: _settings())
    monkeypatch.setattr(video.shutil, "which", lambda _: "/usr/bin/ffmpeg")

    async def successful_probe(_settings, _source_url):
        return None

    monkeypatch.setattr(video, "_probe_rtsp_source", successful_probe)

    session = await video.create_video_session(
        video.VideoSessionRequest(source_url="rtsp://192.168.1.66:8554/1")
    )

    assert "192.168.1.66" not in session.stream_path
    assert session.session_id in session.stream_path


@pytest.mark.asyncio
async def test_video_session_is_not_created_when_probe_fails(monkeypatch):
    monkeypatch.setattr(video, "get_settings", lambda: _settings())
    monkeypatch.setattr(video.shutil, "which", lambda _: "/usr/bin/ffmpeg")

    async def failed_probe(_settings, _source_url):
        raise RuntimeError("no video stream")

    monkeypatch.setattr(video, "_probe_rtsp_source", failed_probe)

    with pytest.raises(video.HTTPException) as error:
        await video.create_video_session(
            video.VideoSessionRequest(source_url="rtsp://192.168.1.66:8554/1")
        )

    assert error.value.status_code == 504
    assert "未检测到可用视频流" in error.value.detail


@pytest.mark.asyncio
async def test_video_session_limit_is_enforced(monkeypatch):
    settings = _settings(rtsp_max_sessions=1)
    monkeypatch.setattr(video, "get_settings", lambda: settings)
    monkeypatch.setattr(video.shutil, "which", lambda _: "/usr/bin/ffmpeg")
    monkeypatch.setattr(video, "_probe_rtsp_source", AsyncMock(return_value=None))

    await video.create_video_session(
        video.VideoSessionRequest(source_url="rtsp://192.168.1.66/live")
    )
    with pytest.raises(video.HTTPException) as error:
        await video.create_video_session(
            video.VideoSessionRequest(source_url="rtsp://192.168.1.67/live")
        )

    assert error.value.status_code == 429


@pytest.mark.asyncio
async def test_deleting_session_stops_its_active_streams(monkeypatch):
    session_id = "active-session"
    process = object()
    stop_process = AsyncMock()
    monkeypatch.setattr(video, "_stop_process", stop_process)
    video._video_sessions[session_id] = ("rtsp://127.0.0.1/live", 999999.0)
    video._active_stream_processes[session_id] = {process}

    await video.delete_video_session(session_id)

    assert session_id not in video._video_sessions
    assert session_id not in video._active_stream_processes
    stop_process.assert_awaited_once_with(process)


def test_touching_session_renews_its_expiration(monkeypatch):
    session_id = "playing-session"
    video._video_sessions[session_id] = ("rtsp://127.0.0.1/live", 10.0)
    monkeypatch.setattr(video.time, "monotonic", lambda: 100.0)

    video._touch_video_session(session_id, 300)

    assert video._video_sessions[session_id] == (
        "rtsp://127.0.0.1/live",
        400.0,
    )
    video._video_sessions.pop(session_id)
