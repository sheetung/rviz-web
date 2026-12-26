from __future__ import annotations

import os
import re
import shutil
import tempfile
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional
from urllib.parse import urlsplit

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from ...core.config import get_settings

router = APIRouter()

PROJECT_ROOT = Path(__file__).resolve().parents[5]
CONFIG_DIR = PROJECT_ROOT / "workspaces"
BACKUP_DIR = CONFIG_DIR / "backups"
CONFIG_SUFFIX = ".cloudtrace"
SAFE_NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]*" + re.escape(CONFIG_SUFFIX))
_storage_lock = threading.Lock()


class StrictConfigModel(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Vector3Config(StrictConfigModel):
    x: float = 0
    y: float = 0
    z: float = 0


class CameraConfig(StrictConfigModel):
    position: Vector3Config
    target: Vector3Config
    up: Vector3Config = Field(default_factory=lambda: Vector3Config(z=1))
    zoom: float = Field(default=1, gt=0, le=100)
    projection: Literal["perspective", "orthographic"] = "perspective"


class SceneConfig(StrictConfigModel):
    showGrid: bool = True
    showAxes: bool = True
    viewPreset: Literal["iso", "top", "front", "side"] = "iso"
    camera: Optional[CameraConfig] = None


class DisplayConfig(StrictConfigModel):
    name: str = Field(min_length=1, max_length=512)
    messageType: str = Field(min_length=1, max_length=256)
    visible: bool = True
    config: Dict[str, Any] = Field(default_factory=dict)


class LayoutConfig(StrictConfigModel):
    sceneWidth: float = Field(default=68, ge=20, le=90)
    panelHeights: Dict[str, float] = Field(default_factory=dict)
    collapsedPanels: Dict[str, bool] = Field(default_factory=dict)


class AppearanceConfig(StrictConfigModel):
    theme: Literal["dark", "light"] = "dark"


class VideoLayoutConfig(StrictConfigModel):
    x: Optional[float] = None
    y: Optional[float] = None
    width: float = Field(default=360, ge=160, le=4096)
    height: float = Field(default=240, ge=160, le=2160)


class VideoConfig(StrictConfigModel):
    sourceUrl: str = Field(default="", max_length=2048)
    visible: bool = False
    layout: VideoLayoutConfig = Field(default_factory=VideoLayoutConfig)

    @field_validator("sourceUrl")
    @classmethod
    def reject_persisted_credentials(cls, value: str) -> str:
        source_url = value.strip()
        if not source_url:
            return ""
        parsed = urlsplit(source_url)
        if (
            parsed.username is not None
            or parsed.password is not None
            or parsed.query
            or parsed.fragment
        ):
            raise ValueError("配置文件不能保存 RTSP 凭据或查询令牌，请在连接时输入")
        return source_url


class PositionConfig(StrictConfigModel):
    odomTopic: str = Field(default="", max_length=512)
    showRobotModel: bool = False
    showTrajectory: bool = True
    trajectoryLength: int = Field(default=100, ge=10, le=100)


class GoalConfig(StrictConfigModel):
    topic: str = Field(default="", max_length=512)
    x: float = 0
    y: float = 0
    z: float = 0
    yaw: float = 0  # degrees


class FrontendConfig(StrictConfigModel):
    fixedFrame: str = Field(default="map", min_length=1, max_length=256)
    followFrame: str = Field(default="", max_length=256)
    scene: SceneConfig = Field(default_factory=SceneConfig)
    displays: List[DisplayConfig] = Field(default_factory=list, max_length=256)
    layout: LayoutConfig = Field(default_factory=LayoutConfig)
    appearance: AppearanceConfig = Field(default_factory=AppearanceConfig)
    video: VideoConfig = Field(default_factory=VideoConfig)
    goal: GoalConfig = Field(default_factory=GoalConfig)
    position: PositionConfig = Field(default_factory=PositionConfig)


class ConfigPayload(StrictConfigModel):
    config: FrontendConfig


class StoredConfig(ConfigPayload):
    version: Literal[1]


class ConfigResponse(StoredConfig):
    name: str
    modified_at: datetime


class ConfigSaveResult(BaseModel):
    name: str
    status: Literal["saved"]
    modified_at: datetime


def _valid_filename(name: str) -> bool:
    return len(name) <= get_settings().config_name_max_length and SAFE_NAME.fullmatch(name) is not None


def _config_path(name: str) -> Path:
    if not _valid_filename(name):
        raise HTTPException(status_code=400, detail="工作区文件名无效，必须使用 .cloudtrace 后缀")
    path = CONFIG_DIR / name
    if path.is_symlink() or (path.exists() and not path.is_file()):
        raise HTTPException(status_code=400, detail="工作区必须是普通文件")
    return path


def _read_validated(path: Path) -> StoredConfig:
    try:
        limit = get_settings().config_max_bytes
        with path.open("rb") as stream:
            content = stream.read(limit + 1)
        if len(content) > limit:
            raise HTTPException(status_code=413, detail="工作区超过大小限制")
        return StoredConfig.model_validate_json(content)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail="工作区不存在") from exc
    except OSError as exc:
        raise HTTPException(status_code=500, detail="读取工作区失败") from exc
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail="工作区格式无效，请检查版本和字段") from exc


def _write_atomic(path: Path, encoded: bytes) -> None:
    temp_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(
            dir=CONFIG_DIR,
            prefix=f".{path.name}.",
            delete=False,
        ) as handle:
            temp_path = Path(handle.name)
            handle.write(encoded)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temp_path, path)
    except OSError as exc:
        if temp_path is not None:
            temp_path.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail="保存配置失败") from exc


def _modified_at(path: Path) -> datetime:
    return datetime.fromtimestamp(path.stat().st_mtime, tz=timezone.utc)


def _prune_backups() -> None:
    settings = get_settings()
    if not BACKUP_DIR.exists():
        return

    backups = sorted(
        (
            path
            for path in BACKUP_DIR.glob(f"*{CONFIG_SUFFIX}.bak")
            if path.is_file() and not path.is_symlink()
        ),
        key=lambda path: path.stat().st_mtime,
        reverse=True,
    )
    retained_bytes = 0
    for index, path in enumerate(backups):
        size = path.stat().st_size
        exceeds_count = index >= settings.config_backup_max_files
        exceeds_bytes = retained_bytes + size > settings.config_backup_max_bytes
        if exceeds_count or exceeds_bytes:
            path.unlink(missing_ok=True)
        else:
            retained_bytes += size


def _create_backup(path: Path) -> None:
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    backup_path = BACKUP_DIR / f"{path.stem}.{stamp}{CONFIG_SUFFIX}.bak"
    shutil.copy2(path, backup_path)
    _prune_backups()


@router.get("/configs", response_model=List[str])
def list_configs() -> List[str]:
    with _storage_lock:
        return sorted(
            path.name
            for path in CONFIG_DIR.glob(f"*{CONFIG_SUFFIX}")
            if _valid_filename(path.name) and not path.is_symlink() and path.is_file()
        )


@router.get("/configs/{name}", response_model=ConfigResponse)
def get_config(name: str) -> ConfigResponse:
    with _storage_lock:
        path = _config_path(name)
        stored = _read_validated(path)
        return ConfigResponse(
            name=path.name, version=stored.version, config=stored.config, modified_at=_modified_at(path)
        )


@router.post(
    "/configs/{name}",
    response_model=ConfigSaveResult,
)
def save_config(name: str, payload: ConfigPayload) -> ConfigSaveResult:
    with _storage_lock:
        path = _config_path(name)
        document = StoredConfig(version=1, config=payload.config)
        encoded = document.model_dump_json(indent=2, exclude_defaults=True).encode("utf-8")
        if len(encoded) > get_settings().config_max_bytes:
            raise HTTPException(status_code=413, detail="配置内容超过大小限制")

        CONFIG_DIR.mkdir(parents=True, exist_ok=True)
        if path.exists():
            _create_backup(path)

        _write_atomic(path, encoded)
        return ConfigSaveResult(
            name=path.name,
            status="saved",
            modified_at=_modified_at(path),
        )


@router.delete(
    "/configs/{name}",
)
def delete_config(name: str) -> Dict[str, str]:
    with _storage_lock:
        path = _config_path(name)
        if not path.exists():
            raise HTTPException(status_code=404, detail="配置文件不存在")
        if name == os.environ.get("DEFAULT_WORKSPACE", "default.cloudtrace"):
            raise HTTPException(status_code=409, detail="不能删除启动工作区，请先修改 DEFAULT_WORKSPACE")
        _create_backup(path)
        path.unlink()
        return {"name": path.name, "status": "deleted"}
