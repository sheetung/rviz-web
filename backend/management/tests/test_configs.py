import json
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app.api.v1 import configs


def _payload(fixed_frame: str = "map") -> configs.ConfigPayload:
    return configs.ConfigPayload(
        config=configs.FrontendConfig(fixedFrame=fixed_frame, displays=[]),
    )


@pytest.fixture
def config_storage(tmp_path, monkeypatch):
    config_dir = tmp_path / "workspaces"
    backup_dir = config_dir / "backups"
    settings = SimpleNamespace(
        config_max_bytes=1_048_576,
        config_name_max_length=96,
        config_backup_max_files=50,
        config_backup_max_bytes=52_428_800,
    )
    monkeypatch.setenv("DEFAULT_WORKSPACE", "default.cloudtrace")
    monkeypatch.setattr(configs, "CONFIG_DIR", config_dir)
    monkeypatch.setattr(configs, "BACKUP_DIR", backup_dir)
    monkeypatch.setattr(configs, "get_settings", lambda: settings)
    return config_dir, backup_dir, settings


def test_save_uses_atomic_replace_and_leaves_no_temp_file(
    config_storage, monkeypatch
):
    config_dir, _, _ = config_storage
    replacements = []
    real_replace = configs.os.replace

    def tracked_replace(source, destination):
        replacements.append((source, destination))
        real_replace(source, destination)

    monkeypatch.setattr(configs.os, "replace", tracked_replace)

    result = configs.save_config("flight.cloudtrace", _payload())

    saved = configs._read_validated(config_dir / "flight.cloudtrace")
    assert result.name == "flight.cloudtrace"
    assert result.status == "saved"
    assert result.modified_at.tzinfo is not None
    assert saved.config.fixedFrame == "map"
    assert len(replacements) == 1
    assert replacements[0][1] == config_dir / "flight.cloudtrace"
    assert not list(config_dir.glob(".flight.cloudtrace.*"))


def test_goal_yaw_and_zero_altitude_round_trip(config_storage):
    goal = configs.GoalConfig(topic="/goal_pose", x=3, y=-2, z=0, yaw=-72.5)
    payload = configs.ConfigPayload(config=configs.FrontendConfig(goal=goal))
    configs.save_config("flight.cloudtrace", payload)

    assert configs.get_config("flight.cloudtrace").config.goal == goal


def test_workspace_without_goal_yaw_defaults_to_zero(config_storage):
    directory, _, _ = config_storage
    directory.mkdir()
    path = directory / "flight.cloudtrace"
    path.write_text('{"version": 1, "config": {"goal": {"z": 2}}}', encoding="utf-8")

    goal = configs.get_config(path.name).config.goal
    assert goal.z == 2
    assert goal.yaw == 0


def test_get_config_returns_file_modification_time(config_storage):
    configs.save_config("flight.cloudtrace", _payload())

    result = configs.get_config("flight.cloudtrace")

    assert result.name == "flight.cloudtrace"
    assert result.modified_at.tzinfo is not None
    assert result.modified_at == configs._modified_at(
        config_storage[0] / "flight.cloudtrace"
    )


def test_overwrite_and_delete_create_backups(config_storage):
    config_dir, backup_dir, _ = config_storage

    configs.save_config("flight.cloudtrace", _payload("map"))
    configs.save_config("flight.cloudtrace", _payload("odom"))

    overwrite_backups = list(backup_dir.glob("flight.*.cloudtrace.bak"))
    assert len(overwrite_backups) == 1
    assert configs._read_validated(overwrite_backups[0]).config.fixedFrame == "map"

    result = configs.delete_config("flight.cloudtrace")

    assert result == {"name": "flight.cloudtrace", "status": "deleted"}
    assert not (config_dir / "flight.cloudtrace").exists()
    assert len(list(backup_dir.glob("flight.*.cloudtrace.bak"))) == 2


@pytest.mark.parametrize("name", [
    "../escape.cloudtrace", "/absolute.cloudtrace", "bad name.cloudtrace", "link/child.cloudtrace",
    "route", "route.rviz", "route.rvizweb", "route.json", ".cloudtrace",
    "route.cloudtrace.cloudtrace", "a" * 86 + ".cloudtrace",
])
def test_invalid_config_names_are_rejected(config_storage, name):
    with pytest.raises(HTTPException) as error:
        configs._config_path(name)
    assert error.value.status_code == 400


def test_symlink_config_is_rejected(config_storage):
    config_dir, _, _ = config_storage
    config_dir.mkdir(parents=True)
    target = config_dir / "target.cloudtrace"
    target.write_text("{}", encoding="utf-8")
    (config_dir / "link.cloudtrace").symlink_to(target)

    with pytest.raises(HTTPException) as error:
        configs._config_path("link.cloudtrace")
    assert error.value.status_code == 400


@pytest.mark.parametrize("chart_collapsed", [True, False])
def test_theme_and_collapsed_panels_round_trip(config_storage, chart_collapsed):
    config_dir, _, _ = config_storage
    payload = configs.ConfigPayload(
        config=configs.FrontendConfig(
            fixedFrame="map",
            displays=[],
            layout=configs.LayoutConfig(
                sceneWidth=64,
                collapsedPanels={"settings": False, "chart": chart_collapsed},
            ),
            appearance=configs.AppearanceConfig(theme="light"),
        ),
    )

    configs.save_config("light.cloudtrace", payload)
    saved = configs._read_validated(config_dir / "light.cloudtrace")

    assert saved.config.appearance.theme == "light"
    assert saved.config.layout.sceneWidth == 64
    assert saved.config.layout.collapsedPanels == {"settings": False, "chart": chart_collapsed}


def test_rtsp_video_settings_round_trip(config_storage):
    config_dir, _, _ = config_storage
    payload = configs.ConfigPayload(
        config=configs.FrontendConfig(
            fixedFrame="map",
            displays=[],
            video=configs.VideoConfig(
                sourceUrl="rtsp://192.168.1.66:8554/1",
                visible=True,
                layout=configs.VideoLayoutConfig(
                    x=120,
                    y=80,
                    width=480,
                    height=300,
                ),
            ),
        ),
    )

    configs.save_config("camera.cloudtrace", payload)
    saved = configs._read_validated(config_dir / "camera.cloudtrace")

    assert saved.config.video.sourceUrl == "rtsp://192.168.1.66:8554/1"
    assert saved.config.video.visible is True
    assert saved.config.video.layout.x == 120
    assert saved.config.video.layout.width == 480


def test_rtsp_credentials_cannot_be_persisted(config_storage):
    with pytest.raises(ValueError):
        configs.VideoConfig(sourceUrl="rtsp://camera:secret@192.168.1.66/live")


def test_unknown_top_level_config_fields_are_rejected(config_storage):
    with pytest.raises(ValueError):
        configs.FrontendConfig.model_validate(
            {
                "fixedFrame": "map",
                "unexpected": True,
            }
        )


def test_file_is_portable_and_only_nondefault_settings_are_written(config_storage):
    directory, backups, _ = config_storage
    configs.save_config("flight.cloudtrace", _payload("world"))
    path = directory / "flight.cloudtrace"
    assert json.loads(path.read_bytes()) == {"version": 1, "config": {"fixedFrame": "world"}}
    renamed = path.rename(directory / "route_2.cloudtrace")
    before = renamed.stat().st_mtime_ns
    result = configs.get_config(renamed.name)
    assert result.name == renamed.name
    assert result.config.fixedFrame == "world"
    assert result.config.displays == []
    assert renamed.stat().st_mtime_ns == before
    assert not backups.exists()


@pytest.mark.parametrize("doc", [
    {"fixedFrame": "map"},
    {"version": 1, "config": {"fixed_frame": "map"}},
    {"version": 1, "config": {"laser": {}}},
    {"version": 1, "config": {"map": {}}},
    {"version": 1, "config": {"unexpected": {}}},
    {"version": 1, "config": {}, "name": "old.rvizweb"},
    {"version": "1", "config": {}},
    {"version": 2, "config": {}},
    {"config": {}},
])
def test_invalid_workspace_read_never_modifies_the_file(config_storage, doc):
    directory, backups, _ = config_storage
    directory.mkdir()
    path = directory / "invalid.cloudtrace"
    original = json.dumps(doc).encode()
    path.write_bytes(original)
    with pytest.raises(HTTPException) as error:
        configs.get_config(path.name)
    assert error.value.status_code == 422
    assert path.read_bytes() == original
    assert not backups.exists()


def test_listing_only_offers_openable_names(config_storage):
    directory, _, _ = config_storage
    assert configs.list_configs() == []
    assert not directory.exists()
    configs.save_config("route-1.cloudtrace", _payload())
    for name in ("old.rvizweb", ".hidden.cloudtrace", "new.json", "bad.name.cloudtrace"):
        (directory / name).touch()
    (directory / "link.cloudtrace").symlink_to(directory / "route-1.cloudtrace")
    (directory / "folder.cloudtrace").mkdir()
    assert configs.list_configs() == ["route-1.cloudtrace"]


def test_protect_configured_startup_workspace(config_storage, monkeypatch):
    monkeypatch.setenv("DEFAULT_WORKSPACE", "sim.cloudtrace")
    configs.save_config("sim.cloudtrace", _payload())
    with pytest.raises(HTTPException) as error:
        configs.delete_config("sim.cloudtrace")
    assert error.value.status_code == 409
    assert configs.get_config("sim.cloudtrace").config.fixedFrame == "map"


def test_missing_and_oversize_workspaces_do_not_modify_state(config_storage):
    directory, backups, settings = config_storage
    with pytest.raises(HTTPException) as error:
        configs.get_config("absent.cloudtrace")
    assert error.value.status_code == 404
    configs.save_config("sim.cloudtrace", _payload())
    settings.config_max_bytes = 10
    for operation in (configs.get_config, lambda name: configs.save_config(name, _payload())):
        with pytest.raises(HTTPException) as error:
            operation("sim.cloudtrace")
        assert error.value.status_code == 413
    assert not backups.exists()
    assert (directory / "sim.cloudtrace").exists()


def test_robot_model_visibility_round_trip(config_storage):
    config_dir, _, _ = config_storage
    payload = configs.ConfigPayload(
        config=configs.FrontendConfig(
            fixedFrame="map",
            displays=[],
            position=configs.PositionConfig(
                odomTopic="/robot/odom",
                showRobotModel=True,
            ),
        ),
    )

    configs.save_config("robot-model.cloudtrace", payload)
    saved = configs._read_validated(config_dir / "robot-model.cloudtrace")

    assert saved.config.position.odomTopic == "/robot/odom"
    assert saved.config.position.showRobotModel is True
    assert configs.PositionConfig().showRobotModel is False
