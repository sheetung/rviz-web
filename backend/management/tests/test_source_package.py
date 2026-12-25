import hashlib
import importlib.util
import json
from pathlib import Path
import tarfile

import pytest

ROOT = Path(__file__).resolve().parents[3]
spec = importlib.util.spec_from_file_location("package_source", ROOT / "tools/packaging/package-source.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def test_bundle_excludes_runtime_secrets_and_records_exact_sources(tmp_path):
    source = tmp_path / "source"
    for name, data in {
        "README.md": "test", ".env": "SECRET=private",
        "config/ros1.env": "ROS_SETUP_PATHS=/opt/ros/noetic/setup.bash",
        "config/ros2.env": "ROS_SETUP_PATHS=/opt/ros/humble/setup.bash",
        "config/local.env": "SECRET=private",
        "workspaces/default.cloudtrace": "{}",
        "workspaces/private.cloudtrace": "credentials",
        "frontend/src/App.vue": "<template/>",
        "frontend/src/.env": "secret",
        "backend/management/.venv/token": "secret",
        "backend/build/key.cpp": "secret",
        "Dockerfile": "obsolete",
        "scripts/run.sh": "#!/bin/bash\ntrue\n",
    }.items():
        path = source / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(data)
    (source / "scripts/run.sh").chmod(0o755)
    archive = module.package(source, tmp_path / "out", "2.0.0-dev.4")
    with tarfile.open(archive) as tar:
        names = tar.getnames()
        prefix = "cloudtrace-2.0.0-dev.4-source/"
        assert prefix + "frontend/src/App.vue" in names
        assert prefix + "config/ros1.env" in names
        assert prefix + "config/ros2.env" in names
        for suffix in (".env", "config/local.env", "workspaces/private.cloudtrace", "Dockerfile", "backend/management/.venv/token"):
            assert prefix + suffix not in names
        manifest = json.load(tar.extractfile(prefix + "MANIFEST.json"))
        for name, digest in manifest["files"].items():
            assert hashlib.sha256(tar.extractfile(prefix + name).read()).hexdigest() == digest
        assert tar.getmember(prefix + "scripts/run.sh").mode == 0o755
    assert archive.with_suffix(".gz.sha256").read_text().split()[0] == hashlib.sha256(archive.read_bytes()).hexdigest()
    with pytest.raises(FileExistsError):
        module.package(source, tmp_path / "out", "2.0.0-dev.4")


def test_bundle_rejects_symlink_sources(tmp_path):
    source = tmp_path / "source"
    (source / "scripts").mkdir(parents=True)
    secret = tmp_path / "private"
    secret.write_text("secret")
    (source / "scripts/unsafe.py").symlink_to(secret)
    with pytest.raises(ValueError, match="symlink"):
        module.package(source, tmp_path / "out", "2.0.0-dev.4")
    assert not list((tmp_path / "out").glob("*.tar.gz"))


def test_release_has_all_flight_audio_and_ros_test_interfaces():
    paths = set(module.source_files(ROOT))
    for name in ("config/ros1.env", "config/ros2.env", "scripts/environment.sh", "frontend/server/access.js"):
        assert Path(name) in paths
    for name in ("tools/packaging/package-source.py", "tools/packaging/sync-version.mjs",
                 "tools/simulation/simulate_uav.py", "tools/simulation/scene.py",
                 "tools/benchmarks/CMakeLists.txt", "tools/benchmarks/fastdds-shm.xml"):
        assert Path(name) in paths
    assert Path("frontend/public/cloudtrace.svg") in paths
    assert Path("frontend/src/config/brand.js") in paths
    assert Path("readme/README.en.md") in paths
    audio = set(Path("frontend/public/flight-audio").joinpath(name) for name in (
        "armed.wav", "disarmed.wav", "low-battery.wav", "mode-14.wav",
    ))
    audio.update(path.relative_to(ROOT) for path in (ROOT / "frontend/public/flight-audio").glob("*.wav"))
    assert audio <= paths
    for name in ("CMakeLists.txt", "msg/Telemetry.msg", "package.xml"):
        assert Path("backend/tests/interfaces", name) in paths


def test_windows_source_archive_has_runnable_linux_scripts(tmp_path):
    root = tmp_path / "source"
    root.mkdir()
    (root / "start.sh").write_bytes(b"#!/bin/bash\r\ntrue\r\n")
    (root / ".node-version").write_bytes(b"22.0.0\r\n")
    (root / "config").mkdir()
    (root / "config/ros2.env").write_bytes(b"ROS_DOMAIN_ID=0\r\n")
    archive = module.package(root, tmp_path / "out", "1.0.0")
    with tarfile.open(archive) as tar:
        prefix = "cloudtrace-1.0.0-source/"
        assert tar.extractfile(prefix + "start.sh").read() == b"#!/bin/bash\ntrue\n"
        assert tar.getmember(prefix + "start.sh").mode == 0o755
        assert tar.extractfile(prefix + ".node-version").read() == b"22.0.0\n"
        assert tar.extractfile(prefix + "config/ros2.env").read() == b"ROS_DOMAIN_ID=0\n"
