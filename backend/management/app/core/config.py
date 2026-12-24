"""管理服务内部参数。部署配置只由启动脚本读取，不从进程环境覆盖资源限制。"""

from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class Settings:
    # 工作区文件及备份
    config_max_bytes: int = 1_048_576
    config_name_max_length: int = 96
    config_backup_max_files: int = 50
    config_backup_max_bytes: int = 52_428_800

    # 视频转码
    ffmpeg_path: str = "ffmpeg"
    rtsp_transport: str = "tcp"
    rtsp_frame_rate: int = 12
    rtsp_width: int = 640
    rtsp_jpeg_quality: int = 5

    # 会话生命周期和并发
    rtsp_startup_timeout: float = 10.0
    rtsp_session_ttl: int = 300
    rtsp_max_sessions: int = 4
    rtsp_max_streams: int = 4
    rtsp_max_streams_per_session: int = 1


_SETTINGS = Settings()


def get_settings() -> Settings:
    return _SETTINGS
