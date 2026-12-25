"""Check interactive/non-interactive startup without installing or sourcing ROS."""
import os
from pathlib import Path
import shutil
import subprocess

import pytest

ROOT = Path(__file__).resolve().parents[3]


@pytest.fixture
def project(tmp_path):
    for file in ("start.sh", "install.sh", "scripts/environment.sh", "scripts/ros-environment.sh",
                 "config/ros1.env", "config/ros2.env"):
        (tmp_path / file).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / file, tmp_path / file)
    return tmp_path


def run(root, args, stdin="", **extra):
    return subprocess.run(
        ["bash", *args], cwd=root, input=stdin, text=True, capture_output=True,
        env={"PATH": os.environ["PATH"], "HOME": str(root), **extra}, timeout=8,
    )


@pytest.mark.parametrize("name,key,other", [
    ("ros1", "ROS_MASTER_URI", "ROS_DOMAIN_ID"),
    ("ros2", "ROS_DOMAIN_ID", "ROS_MASTER_URI"),
])
def test_init_creates_only_selected_profile(project, name, key, other):
    result = run(project, ["start.sh", "init", name])
    assert result.returncode == 0, result.stderr
    env = project / ".env"
    assert env.read_bytes() == (project / "config" / f"{name}.env").read_bytes()
    assert env.stat().st_mode & 0o777 == 0o600
    assert key in env.read_text() and other not in env.read_text()
    result = run(project, ["-c", 'source start.sh; load_env; echo "$WEB_ACCESS:$WEB_PORT:$ROS_PUBLISH_TOPIC_ALLOWLIST"'])
    assert result.returncode == 0, result.stderr
    assert result.stdout.endswith("lan:3000:\n")


@pytest.mark.parametrize("version", [1, 2])
def test_selected_profile_matches_setup_before_install(project, version):
    result = run(project, ["start.sh", "init"], f"{version}\n")
    assert result.returncode == 0, result.stderr
    setup = project / "setup.bash"
    setup.write_text(f"export ROS_VERSION={version}\n")
    env = project / ".env"
    lines = env.read_text().splitlines()
    env.write_text("\n".join(f"ROS_SETUP_PATHS={setup}" if line.startswith("ROS_SETUP_PATHS=") else line
                             for line in lines))
    loaded = run(project, ["-c", 'source start.sh; load_env; load_ros; echo "$ROS_VERSION"'])
    assert loaded.returncode == 0 and loaded.stdout.endswith(f"{version}\n"), loaded.stderr
    setup.write_text(f"export ROS_VERSION={3 - version}\n")
    mismatch = run(project, ["start.sh", "sync"])
    assert mismatch.returncode != 0 and "ROS_SETUP_PATHS" in mismatch.stderr, mismatch.stderr
    assert "frontend-runtime" not in mismatch.stderr


@pytest.mark.parametrize("entry", ["start.sh", "install.sh"])
def test_first_use_then_reuse_and_switch(project, entry):
    first = run(project, ["-c", f"source {entry}; ensure_env; load_env"], "2\n")
    assert first.returncode == 0, first.stderr
    assert "ROS 1" in first.stderr and "ROS 2" in first.stderr
    env = project / ".env"
    assert env.read_bytes() == (project / "config/ros2.env").read_bytes()
    original = env.read_text().replace("WEB_PORT=3000", "WEB_PORT=3201")
    env.write_text(original)
    reused = run(project, ["-c", f"source {entry}; ensure_env; load_env"])
    assert reused.returncode == 0 and not reused.stderr
    assert run(project, ["start.sh", "init"], "1\nn\n").returncode == 0
    assert env.read_text() == original and not list(project.glob(".env.backup-*"))
    switched = run(project, ["start.sh", "init"], "1\ny\n")
    assert switched.returncode == 0, switched.stderr
    assert env.read_bytes() == (project / "config/ros1.env").read_bytes()
    backups = list(project.glob(".env.backup-*"))
    assert len(backups) == 1 and backups[0].read_text() == original
    assert backups[0].stat().st_mode & 0o777 == 0o600


@pytest.mark.parametrize("args", [["start.sh"], ["start.sh", "sync"], ["start.sh", "init", "bad"]])
def test_no_choice_never_guesses_or_starts_installation(project, args):
    result = run(project, args)
    assert result.returncode != 0 and "ros2" in result.stderr
    assert not (project / ".env").exists()


@pytest.mark.parametrize("entry", [
    "ROS_VERSION=1", "ROS_WS_URL=/ws/ros1", "PATH=/tmp", "WEB_ACCESS=public",
    "WEB_PORT=8000", "WEB_PORT=8082", "WEB_PORT=0", "WEB_PORT=70000",
    "WEB_PORT=3000\nWEB_PORT=3100", "DEFAULT_WORKSPACE=../test.cloudtrace", 'WEB_ACCESS="lan',
    "DEFAULT_WORKSPACE=old.rvizweb", "DEFAULT_WORKSPACE=.cloudtrace", "DEFAULT_WORKSPACE=test",
    "DEFAULT_WORKSPACE=x.cloudtrace.cloudtrace", "DEFAULT_WORKSPACE=" + "x" * 86 + ".cloudtrace",
    "ROS_DOMAIN_ID=-1", "ROS_DOMAIN_ID=", "ROS_LOCALHOST_ONLY=yes",
    "ROS_DOMAIN_ID=0\nROS_MASTER_URI=http://localhost:11311",
    "ROS_IP=127.0.0.1\nROS_LOCALHOST_ONLY=1",
])
def test_rejects_unsupported_and_invalid_keys(project, entry):
    (project / ".env").write_text("ROS_SETUP_PATHS=/tmp/test\n" + entry + "\n")
    result = run(project, ["-c", "source start.sh; load_env"])
    assert result.returncode != 0 and entry.splitlines()[-1].split("=")[0] in result.stderr


def test_plain_values_crlf_and_no_inherited_publishing(project):
    (project / ".env").write_bytes(
        b'ROS_SETUP_PATHS="/one /two"\r\nWEB_ACCESS=local\r\nROS_IP=$(touch unwanted)'
    )
    result = run(project, ["-c", 'source start.sh; load_env; echo "$ROS_SETUP_PATHS:$WEB_ACCESS:$ROS_PUBLISH_TOPIC_ALLOWLIST"'],
                 ROS_PUBLISH_TOPIC_ALLOWLIST="*")
    assert result.returncode == 0, result.stderr
    assert result.stdout.endswith("/one /two:local:\n")
    assert not (project / "unwanted").exists()
