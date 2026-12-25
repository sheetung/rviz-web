#!/usr/bin/env bash
set -Eeuo pipefail

export PATH="$HOME/.local/bin:$PATH"

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MANAGEMENT_DIR="$PROJECT_ROOT/backend/management"
FRONTEND_DIR="$PROJECT_ROOT/frontend"
LOG_DIR="$PROJECT_ROOT/logs"
ENV_FILE="$PROJECT_ROOT/.env"
BACKEND_PID=""
NATIVE_PID=""
FRONTEND_PID=""
ROS_MASTER_PID=""
LOG_RUN_DIR=""
START_LOG_FILE=""
BACKEND_LOG_FILE=""
NATIVE_LOG_FILE=""
FRONTEND_LOG_FILE=""
LAST_STARTED_PID=""

log() {
  printf '[CloudTrace] %s\n' "$*"
  [[ -z "$START_LOG_FILE" ]] || printf '[CloudTrace] %s\n' "$*" >> "$START_LOG_FILE"
}

fail() {
  printf '[CloudTrace] ERROR: %s\n' "$*" >&2
  [[ -z "$START_LOG_FILE" ]] || printf '[CloudTrace] ERROR: %s\n' "$*" >> "$START_LOG_FILE"
  exit 1
}

source "$PROJECT_ROOT/scripts/environment.sh"

configure_logging() {
  local enabled="${LOG_ENABLED:-false}"
  case "${enabled,,}" in
    false) return ;;
    true) ;;
    *) fail "LOG_ENABLED must be true or false: $enabled" ;;
  esac

  mkdir -p "$LOG_DIR"
  local timestamp candidate sequence=1
  timestamp="$(date '+%Y%m%d-%H%M%S')"
  candidate="$LOG_DIR/$timestamp"
  while ! mkdir "$candidate" 2>/dev/null; do
    ((sequence += 1))
    candidate="$LOG_DIR/$timestamp-$sequence"
  done
  LOG_RUN_DIR="$candidate"
  START_LOG_FILE="$LOG_RUN_DIR/start.log"
  BACKEND_LOG_FILE="$LOG_RUN_DIR/backend.log"
  NATIVE_LOG_FILE="$LOG_RUN_DIR/native.log"
  FRONTEND_LOG_FILE="$LOG_RUN_DIR/frontend.log"
  log "Logging to $LOG_RUN_DIR"
}

failure_output_hint() {
  local component="${1:-}"
  if [[ -n "$LOG_RUN_DIR" ]]; then
    case "$component" in
      native) printf 'see %s' "$NATIVE_LOG_FILE" ;;
      backend) printf 'see %s' "$BACKEND_LOG_FILE" ;;
      frontend) printf 'see %s' "$FRONTEND_LOG_FILE" ;;
      *) printf 'see %s' "$LOG_RUN_DIR" ;;
    esac
  else
    printf 'see the process output above'
  fi
}

run_with_optional_log() {
  local output_file="$1"
  shift
  if [[ -n "$output_file" ]]; then
    "$@" >>"$output_file" 2>&1
  else
    "$@"
  fi
}

start_in_background() {
  local output_file="$1"
  shift
  if [[ -n "$output_file" ]]; then
    "$@" >>"$output_file" 2>&1 &
  else
    "$@" &
  fi
  LAST_STARTED_PID=$!
}

build_frontend() {
  cd "$FRONTEND_DIR"
  npm run build
}

run_backend() {
  local backend_host="$1" backend_port="$2"
  cd "$MANAGEMENT_DIR"
  exec setsid "$MANAGEMENT_DIR/.venv/bin/python" -m uvicorn app.main:app --host "$backend_host" --port "$backend_port" --ws websockets
}

run_native() {
  local -a cmd=("$PROJECT_ROOT/backend/build/ros$ROS_VERSION/cloudtrace_native" --host 127.0.0.1 --port "$1")
  if [[ "$ROS_VERSION" == 1 ]]; then
    exec setsid "$MANAGEMENT_DIR/.venv/bin/python" "$PROJECT_ROOT/scripts/ros1-master.py" supervise "${cmd[@]}"
  fi
  exec setsid "${cmd[@]}"
}

run_ros_master() {
  exec setsid "$1" "$PROJECT_ROOT/scripts/ros1-master.py" run
}

ensure_ros_master() {
  [[ "$ROS_VERSION" == 1 ]] || return 0
  local helper="$PROJECT_ROOT/scripts/ros1-master.py"
  local python="$MANAGEMENT_DIR/.venv/bin/python"
  local autostart="${ROS1_AUTOSTART_MASTER:-false}"
  [[ "$autostart" == true || "$autostart" == false ]] || fail "ROS1_AUTOSTART_MASTER must be true or false"
  if "$python" "$helper" check >/dev/null 2>&1; then
    log "Using ROS1 Master: ${ROS_MASTER_URI:-http://127.0.0.1:11311}"
    return 0
  fi
  [[ "$autostart" == true ]] || fail "ROS1 Master unavailable: ${ROS_MASTER_URI:-http://127.0.0.1:11311}. Start your Master, correct ROS_MASTER_URI, or set ROS1_AUTOSTART_MASTER=true for a local Master."
  "$python" "$helper" validate-local || fail "Cannot start a remote ROS Master"
  local master_python
  master_python="$(ros1_python master)" || fail "Local Master requires Python 3 with rosmaster; check the ROS setup or run ./start.sh sync"
  log "Starting local ROS1 Master"
  start_in_background "$START_LOG_FILE" run_ros_master "$master_python"
  ROS_MASTER_PID="$LAST_STARTED_PID"
  for _ in {1..30}; do
    kill -0 "$ROS_MASTER_PID" 2>/dev/null || fail "Local ROS1 Master exited; check its output and run ./start.sh sync if dependencies are missing"
    "$python" "$helper" check >/dev/null 2>&1 && return 0
    sleep 0.2
  done
  fail "Local ROS1 Master did not become ready"
}

run_frontend() {
  local frontend_mode="$1"
  cd "$FRONTEND_DIR"
  if [[ "$frontend_mode" == "dev" ]]; then
    export CHOKIDAR_USEPOLLING="${CHOKIDAR_USEPOLLING:-true}"
    export CHOKIDAR_INTERVAL="${CHOKIDAR_INTERVAL:-500}"
    exec setsid npm run dev
  fi
  exec setsid npm run preview
}

check_command() {
  command -v "$1" >/dev/null 2>&1 || fail "Missing command: $1"
}

is_initialized() {
  (
    [[ -f "$ENV_FILE" ]] || exit 1
    command -v uv >/dev/null 2>&1 || exit 1
    check_frontend_runtime || exit 1
    command -v ffmpeg >/dev/null 2>&1 || exit 1
    [[ -x "$MANAGEMENT_DIR/.venv/bin/python" ]] || exit 1
    [[ -d "$FRONTEND_DIR/node_modules" ]] || exit 1
  )
}

ensure_initialized() {
  is_initialized && return

  local install_script="$PROJECT_ROOT/install.sh"
  [[ -x "$install_script" ]] || fail "Installation script is missing or not executable: $install_script"
  log "Project is not initialized; running install.sh"
  "$install_script"
  configure_frontend_runtime
  is_initialized || fail "Installation completed but the project is still not initialized"
}

check_port() {
  local port="$1"
  if ss -ltn "sport = :$port" 2>/dev/null | grep -q LISTEN; then
    fail "Port $port is already in use"
  fi
}

wait_for_http() {
  local url="$1" name="$2" pid="$3" timeout_seconds="${4:-60}"
  local max_attempts=$(( timeout_seconds * 5 ))

  for ((attempt=1; attempt<=max_attempts; attempt++)); do
    kill -0 "$pid" 2>/dev/null || fail "$name exited during startup; $(failure_output_hint "$name")"
    # Health checks target loopback services and must never be routed through
    # HTTP_PROXY/HTTPS_PROXY inherited from the user's shell.
    curl --noproxy '*' --connect-timeout 1 --max-time 2 -fsS "$url" >/dev/null 2>&1 && return 0

    if (( attempt % 20 == 0 )); then
      log "Still waiting for $name at $url ($attempt/$max_attempts)"
    fi

    sleep 0.2
  done

  fail "$name did not become ready within ${timeout_seconds}s: $url"
}

log_access_urls() {
  log "Application: http://127.0.0.1:$WEB_PORT"
  if [[ "$WEB_ACCESS" == lan ]]; then
    local candidate
    for candidate in $(hostname -I 2>/dev/null || true); do
      [[ "$candidate" =~ ^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.) ]] || continue
      log "LAN:         http://$candidate:$WEB_PORT"
    done
  fi
  if [[ -n "${ROS_PUBLISH_TOPIC_ALLOWLIST//[[:space:],]/}" ]]; then
    log "ROS publish: $ROS_PUBLISH_TOPIC_ALLOWLIST (all permitted clients)"
  else
    log "ROS:         read-only"
  fi
}

cleanup() {
  trap - INT TERM EXIT
  log "Stopping services"
  for pid in "$FRONTEND_PID" "$BACKEND_PID" "$NATIVE_PID" "$ROS_MASTER_PID"; do
    [[ -n "$pid" ]] || continue
    kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
  done
  for _ in {1..30}; do
    local alive=0
    for pid in "$FRONTEND_PID" "$BACKEND_PID" "$NATIVE_PID" "$ROS_MASTER_PID"; do
      [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null && alive=1
    done
    [[ "$alive" -eq 0 ]] && return
    sleep 0.1
  done
  for pid in "$FRONTEND_PID" "$BACKEND_PID" "$NATIVE_PID" "$ROS_MASTER_PID"; do
    [[ -n "$pid" ]] && kill -KILL -- "-$pid" 2>/dev/null || true
  done
}

start_local() {
  local frontend_mode="${1:-local}"
  ensure_env
  load_env
  # Development exposes source and hot reload; keep it on the host.
  if [[ "$frontend_mode" == dev ]]; then export WEB_ACCESS=local; fi
  source "$PROJECT_ROOT/scripts/frontend-runtime.sh"
  configure_frontend_runtime
  ensure_initialized
  check_command curl
  check_command uv
  check_command npm
  check_command node
  check_command ss
  check_command setsid
  configure_logging
  load_ros

  check_command ffmpeg
  check_command cmake
  check_command c++

  local app_port="$WEB_PORT" backend_port=8000 native_port=8082
  check_port "$backend_port"
  check_port "$app_port"
  check_port "$native_port"
  [[ -f "$PROJECT_ROOT/workspaces/$DEFAULT_WORKSPACE" && ! -L "$PROJECT_ROOT/workspaces/$DEFAULT_WORKSPACE" ]] ||\
    fail "Invalid or missing workspace: workspaces/$DEFAULT_WORKSPACE"

  trap cleanup EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM
  ensure_ros_master

  log "Incremental build of C++ backend for ROS $ROS_VERSION"
  run_with_optional_log "$NATIVE_LOG_FILE" "$PROJECT_ROOT/backend/scripts/build.sh" --startup \
    || fail "Native build failed; $(failure_output_hint native)"
  start_in_background "$NATIVE_LOG_FILE" run_native "$native_port"
  NATIVE_PID="$LAST_STARTED_PID"
  wait_for_http "http://127.0.0.1:$native_port/api/v2/ros/health" native "$NATIVE_PID" 60

  if [[ "$frontend_mode" == "local" ]]; then
    log "Building frontend for normal local use"
    run_with_optional_log "$FRONTEND_LOG_FILE" build_frontend \
      || fail "Frontend build failed; $(failure_output_hint frontend)"
  fi

  log "Starting backend on $backend_port (management)"
  start_in_background "$BACKEND_LOG_FILE" run_backend 127.0.0.1 "$backend_port"
  BACKEND_PID="$LAST_STARTED_PID"

  log "Starting frontend on $app_port ($frontend_mode mode)"
  start_in_background "$FRONTEND_LOG_FILE" run_frontend "$frontend_mode"
  FRONTEND_PID="$LAST_STARTED_PID"

  wait_for_http "http://127.0.0.1:$backend_port/health" backend "$BACKEND_PID" 120
  wait_for_http "http://127.0.0.1:$app_port" frontend "$FRONTEND_PID" 120
  wait_for_http "http://127.0.0.1:$app_port/api/v2/ros/health" native-proxy "$NATIVE_PID" 30
  wait_for_http "http://127.0.0.1:$app_port/health" management-proxy "$BACKEND_PID" 30

  log_access_urls
  log "Workspace:   workspaces/$DEFAULT_WORKSPACE"
  local -a service_pids=("$BACKEND_PID" "$FRONTEND_PID")
  [[ -z "$NATIVE_PID" ]] || service_pids+=("$NATIVE_PID")
  [[ -z "$ROS_MASTER_PID" ]] || service_pids+=("$ROS_MASTER_PID")
  wait -n "${service_pids[@]}"
  fail "A service stopped unexpectedly; $(failure_output_hint)"
}

show_help() {
  printf 'Usage: %s [init [ros1|ros2]|local|dev|install|sync|help]\n' "$0"
  printf '  init     Select a ROS template and create .env (confirm before replacing)\n'
  printf '  install  Install/update system, backend, and frontend dependencies\n'
  printf '  sync     Alias for install\n'
  printf '  local  Build and start for normal local use (default)\n'
  printf '  dev    Start with Vite hot reload for development\n'
}

main() {
  case "${1:-local}" in
    init) [[ $# -le 2 ]] || { show_help; return 2; }; init_env "${2:-}" ;;
    install|sync) "$PROJECT_ROOT/install.sh" ;;
    local) start_local local ;;
    dev) start_local dev ;;
    help|-h|--help) show_help ;;
    *) show_help; return 2 ;;
  esac
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  main "$@"
fi
