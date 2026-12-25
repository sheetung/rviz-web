#!/usr/bin/env bash
# Shared by install.sh, start.sh and the individual service launchers.
# A profile is copied once. At runtime .env is the only deployment file.
init_env() {
  local choice="${1:-}" template backup answer
  if [[ -z "$choice" ]]; then
    printf '请选择 ROS 环境：\n  1) ROS 1（Noetic）\n  2) ROS 2（Humble）\n选择 [1/2]：' >&2
    IFS= read -r choice || fail "请先执行 ./start.sh init ros1 或 ./start.sh init ros2"
  fi
  case "${choice,,}" in
    1|ros1) choice=ros1 ;;
    2|ros2) choice=ros2 ;;
    *) fail "请选择 1 (ros1) 或 2 (ros2)" ;;
  esac
  template="$PROJECT_ROOT/config/$choice.env"
  [[ -f "$template" ]] || fail "找不到模板：$template"
  [[ ! -L "$ENV_FILE" ]] || fail "不覆盖符号链接：$ENV_FILE"
  if [[ -e "$ENV_FILE" ]]; then
    [[ -f "$ENV_FILE" ]] || fail "$ENV_FILE 不是普通文件"
    printf '.env 已存在。是否备份并用 %s 模板替换？[y/N] ' "$choice" >&2
    IFS= read -r answer || answer=""
    case "${answer,,}" in
      y|yes) ;;
      *) log "已保留原配置"; return 0 ;;
    esac
    backup="$(mktemp "$ENV_FILE.backup-$(date +%Y%m%d-%H%M%S)-XXXXXX")"
    cp -- "$ENV_FILE" "$backup"
    log "原配置已备份：$backup"
  fi
  local staging
  staging="$(mktemp "$ENV_FILE.init-XXXXXX")"
  cp -- "$template" "$staging"
  mv -f -- "$staging" "$ENV_FILE"
  log "已根据 config/$choice.env 创建 .env，请核对 ROS_SETUP_PATHS 和网络设置"
}

ensure_env() {
  if [[ ! -f "$ENV_FILE" ]]; then init_env ""; fi
}

load_env() {
  [[ -f "$ENV_FILE" ]] || fail "请先执行 ./start.sh init"
  local line key value first last number=0
  local -A seen=()
  # Infer the profile from the ROS-specific keys in this file, never from
  # inherited shell variables. The sourced setup still determines ROS_VERSION.
  profile_ros_version=""
  while IFS= read -r line || [[ -n "$line" ]]; do
    ((number += 1))
    line="${line%$'\r'}"
    line="${line#"${line%%[![:space:]]*}"}"
    line="${line%"${line##*[![:space:]]}"}"
    [[ -z "$line" || "$line" == \#* ]] && continue
    [[ "$line" =~ ^[A-Z_][A-Z0-9_]*= ]] || fail ".env:$number 需要 KEY=value"
    key="${line%%=*}"
    case "$key" in
      ROS_MASTER_URI|ROS_IP|ROS_HOSTNAME|ROS1_AUTOSTART_MASTER)
        [[ "$profile_ros_version" != 2 ]] || fail ".env:$number 不能混用 ROS 1 和 ROS 2 参数：$key"
        profile_ros_version=1 ;;
      ROS_DOMAIN_ID|ROS_LOCALHOST_ONLY|RMW_IMPLEMENTATION)
        [[ "$profile_ros_version" != 1 ]] || fail ".env:$number 不能混用 ROS 1 和 ROS 2 参数：$key"
        profile_ros_version=2 ;;
      ROS_SETUP_PATHS|\
      WEB_ACCESS|WEB_PORT|DEFAULT_WORKSPACE|LOG_ENABLED|\
      ROS_SUBSCRIBE_TOPIC_ALLOWLIST|ROS_PUBLISH_TOPIC_ALLOWLIST|\
      CLOUDTRACE_POINTCLOUD_TOPICS|CLOUDTRACE_POINTCLOUD_MAX_HZ|CLOUDTRACE_POINTCLOUD_VOXEL_SIZE|CLOUDTRACE_POINTCLOUD_CROP) ;;
      *) fail ".env:$number 未知配置 $key，请检查 config/ 下的模板，或运行 ./start.sh init" ;;
    esac
    [[ -z "${seen[$key]:-}" ]] || fail ".env:$number 重复配置 $key"
    seen[$key]=1
    value="${line#*=}"
    value="${value#"${value%%[![:space:]]*}"}"
    value="${value%"${value##*[![:space:]]}"}"
    first="${value:0:1}"
    last="${value: -1}"
    if [[ "$first" == "'" || "$first" == '"' ]]; then
      [[ ${#value} -ge 2 && "$last" == "$first" ]] || fail ".env:$number 引号未闭合：$key"
      value="${value:1:${#value}-2}"
    fi
    export "$key=$value"
  done < "$ENV_FILE"
  [[ -v seen[ROS_SETUP_PATHS] && -n "${ROS_SETUP_PATHS//[[:space:]]/}" ]] || fail "请在 .env 设置 ROS_SETUP_PATHS"
  if [[ -v seen[ROS_DOMAIN_ID] && ! "$ROS_DOMAIN_ID" =~ ^[0-9]+$ ]]; then
    fail "ROS_DOMAIN_ID 必须是非负整数"
  fi
  if [[ -v seen[ROS_LOCALHOST_ONLY] && ! "$ROS_LOCALHOST_ONLY" =~ ^[01]$ ]]; then
    fail "ROS_LOCALHOST_ONLY 只能是 0 或 1"
  fi
  # Do not inherit publishing rights from an unrelated shell or parent service.
  if [[ ! -v seen[ROS_PUBLISH_TOPIC_ALLOWLIST] ]]; then export ROS_PUBLISH_TOPIC_ALLOWLIST=""; fi
  export WEB_ACCESS="${WEB_ACCESS-lan}" WEB_PORT="${WEB_PORT-3000}"
  export DEFAULT_WORKSPACE="${DEFAULT_WORKSPACE-default.cloudtrace}"
  case "$WEB_ACCESS" in
    local|lan) ;;
    *) fail "WEB_ACCESS 只能是 local 或 lan" ;;
  esac
  [[ "$WEB_PORT" =~ ^[1-9][0-9]{0,4}$ ]] && ((WEB_PORT <= 65535)) || fail "WEB_PORT 必须是 1 到 65535 的整数"
  [[ "$WEB_PORT" != 8000 && "$WEB_PORT" != 8082 ]] || fail "WEB_PORT 不能占用内部端口 8000 或 8082"
  [[ "$DEFAULT_WORKSPACE" =~ ^[a-zA-Z0-9][a-zA-Z0-9_-]*\.cloudtrace$ && ${#DEFAULT_WORKSPACE} -le 96 ]] ||
    fail "DEFAULT_WORKSPACE 必须是 workspaces/ 下的 .cloudtrace 文件名"
  log "Loaded $ENV_FILE"
}

load_ros() {
  source "$PROJECT_ROOT/scripts/ros-environment.sh"
  load_ros_environment || fail "Invalid ROS environment"
  if [[ -n "${profile_ros_version:-}" && "$profile_ros_version" != "$ROS_VERSION" ]]; then
    fail ".env 使用 ROS $profile_ros_version 参数，但 ROS_SETUP_PATHS 加载了 ROS $ROS_VERSION。请检查路径或运行 ./start.sh init 重新选择。"
  fi
}
