#!/usr/bin/env bash
set -Eeuo pipefail

export PATH="$HOME/.local/bin:$PATH"

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MANAGEMENT_DIR="$PROJECT_ROOT/backend/management"
FRONTEND_DIR="$PROJECT_ROOT/frontend"
ENV_FILE="$PROJECT_ROOT/.env"

log() { printf '[CloudTrace] %s\n' "$*"; }
fail() { printf '[CloudTrace] ERROR: %s\n' "$*" >&2; exit 1; }

check_command() {
  command -v "$1" >/dev/null 2>&1 || fail "Missing command: $1"
}

source "$PROJECT_ROOT/scripts/environment.sh"

ensure_uv() {
  command -v uv >/dev/null 2>&1 && return

  log "uv not found; installing uv"
  if [[ -n "${CLOUDTRACE_UV_INSTALL_INDEX:-}" ]]; then
    check_command python3
    python3 -m pip install --user --only-binary=:all: \
      --index-url "$CLOUDTRACE_UV_INSTALL_INDEX" uv
  else
    check_command curl
    curl -LsSf https://astral.sh/uv/install.sh | sh \
      || fail "Unable to install uv. Set CLOUDTRACE_UV_INSTALL_INDEX to a reachable PyPI mirror, or install uv manually."
  fi
  hash -r
  command -v uv >/dev/null 2>&1 || fail "uv installation completed but uv is not available in PATH"
}

run_as_root() {
  if [[ "$(id -u)" -eq 0 ]]; then
    "$@"
    return
  fi

  check_command sudo
  sudo "$@"
}

ensure_ffmpeg() {
  local ffmpeg_command="ffmpeg"
  command -v "$ffmpeg_command" >/dev/null 2>&1 && return

  log "ffmpeg not found; installing ffmpeg"
  if command -v apt-get >/dev/null 2>&1; then
    run_as_root apt-get update
    run_as_root apt-get install -y ffmpeg
  elif command -v dnf >/dev/null 2>&1; then
    run_as_root dnf install -y ffmpeg
  elif command -v yum >/dev/null 2>&1; then
    run_as_root yum install -y ffmpeg
  elif command -v pacman >/dev/null 2>&1; then
    run_as_root pacman -Sy --noconfirm ffmpeg
  else
    fail "ffmpeg is missing and no supported package manager was found; install ffmpeg manually"
  fi

  hash -r
  command -v ffmpeg >/dev/null 2>&1 || fail "ffmpeg installation completed but ffmpeg is not available in PATH"
}

check_management_python() {
  "$MANAGEMENT_DIR/.venv/bin/python" -c 'import sys; assert (3, 10) <= sys.version_info[:2] < (3, 13); import fastapi, uvicorn'
  if [[ "$ROS_VERSION" == 1 && "${ROS1_AUTOSTART_MASTER:-false}" == true ]]; then
    ros1_python master >/dev/null \
      || fail "Automatic Master startup requires Python 3 with rosmaster; check the ROS setup or use an existing Master"
  fi
}

install_dependencies() {
  log "Installing/updating backend dependencies"
  (
    cd "$MANAGEMENT_DIR"
    if [[ ! -d .venv ]]; then
      # Management no longer imports rospy/rclpy; ROS C++ and Python versions are independent.
      uv venv --python '>=3.10,<3.13' --system-site-packages .venv
    fi
    local -a optional_dependencies=()
    if [[ "$ROS_VERSION" == 1 && "${ROS1_AUTOSTART_MASTER:-false}" == true ]] &&
       ! /usr/bin/python3 -c 'import rosmaster.master' 2>/dev/null; then
      optional_dependencies=(--extra ros1)
    fi
    VIRTUAL_ENV="$MANAGEMENT_DIR/.venv" uv sync --active --frozen --no-dev "${optional_dependencies[@]}"
    check_management_python

  )

  log "Installing/updating frontend dependencies"
  (cd "$FRONTEND_DIR" && npm ci)
}

main() {
  ensure_env
  load_env
  load_ros
  source "$PROJECT_ROOT/scripts/frontend-runtime.sh"
  ensure_frontend_runtime || fail "Unable to install pinned frontend runtime"
  ensure_uv
  check_command npm
  check_command ss
  check_command setsid
  check_command cmake
  check_command c++
  ensure_ffmpeg
  install_dependencies
  "$PROJECT_ROOT/backend/scripts/build.sh"
  log "Installation complete"
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  main "$@"
fi
