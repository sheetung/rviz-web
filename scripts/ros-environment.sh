#!/usr/bin/env bash
# Shared local ROS loader. Only source trusted setup files.
check_ros_python() {
  local python_executable="$1"
  if [[ "${ROS_VERSION:-}" == 1 ]]; then
    "$python_executable" -c 'import rospy, roslib.message; from sensor_msgs.msg import PointCloud2; from geometry_msgs.msg import Twist' || return 1
  else
    "$python_executable" -c 'import rclpy'
  fi
}

# Noetic's Python modules are normally installed for the system interpreter,
# not for the newer Python used by FastAPI. Probe only opt-in ROS tools.
ros1_python() {
  local purpose="$1" python
  for python in /usr/bin/python3 python3 "$MANAGEMENT_DIR/.venv/bin/python"; do
    case "$purpose" in
      master) "$python" -c 'import rosmaster.master' 2>/dev/null || continue ;;
      demo) "$python" -c 'import numpy, rospy, tf2_msgs.msg, nav_msgs.msg, sensor_msgs.msg, geometry_msgs.msg' 2>/dev/null || continue ;;
      *) return 1 ;;
    esac
    printf '%s\n' "$python"
    return 0
  done
  return 1
}

load_ros_environment() {
  local setup_file previous_version="${ROS_VERSION:-}" previous_distro="${ROS_DISTRO:-}"
  local -a setup_paths
  read -r -a setup_paths <<< "${ROS_SETUP_PATHS:-}"
  ((${#setup_paths[@]})) || { echo "Set ROS_SETUP_PATHS to your ROS setup file" >&2; return 1; }
  for setup_file in "${setup_paths[@]}"; do
    [[ -f "$setup_file" ]] || { echo "ROS setup file missing: $setup_file" >&2; return 1; }
    set +u
    # shellcheck source=/dev/null
    source "$setup_file" || { set -u; echo "Failed loading ROS setup: $setup_file" >&2; return 1; }
    set -u
    [[ "${ROS_VERSION:-}" == 1 || "${ROS_VERSION:-}" == 2 ]] || {
      echo 'Setup must provide ROS_VERSION=1 or 2' >&2; return 1;
    }
    if [[ -n "$previous_version" && "$previous_version" != "$ROS_VERSION" ]] ||
       [[ -n "$previous_distro" && "$previous_distro" != "${ROS_DISTRO:-}" ]]; then
      echo 'Mixed ROS environments. Start from a clean shell with one ROS installation.' >&2
      return 1
    fi
    previous_version="$ROS_VERSION"
    previous_distro="${ROS_DISTRO:-}"
  done
  if [[ "$ROS_VERSION" == 1 ]]; then
    [[ -n "${ROS_IP:-}" ]] || unset ROS_IP
    [[ -n "${ROS_HOSTNAME:-}" ]] || unset ROS_HOSTNAME
    if [[ -n "${ROS_IP:-}" && -n "${ROS_HOSTNAME:-}" ]]; then
      echo 'Set only one of ROS_IP or ROS_HOSTNAME' >&2
      return 1
    fi
  fi
}
