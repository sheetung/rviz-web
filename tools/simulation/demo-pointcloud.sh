#!/usr/bin/env bash
set -Eeuo pipefail
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
source "$PROJECT_ROOT/start.sh"
load_env
load_ros
[[ "$ROS_VERSION" == 1 ]] || fail "This point cloud demo requires ROS1"
python="$(ros1_python demo)" || fail "ROS 1 demo requires Python 3 with rospy, numpy and ROS message packages"
"$python" "$PROJECT_ROOT/scripts/ros1-master.py" check \
  || fail "Start ./start.sh (or your ROS Master) before this demo"
exec "$python" "$PROJECT_ROOT/tools/simulation/demo_pointcloud.py" "$@"
