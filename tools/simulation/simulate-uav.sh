#!/usr/bin/env bash
set -Eeuo pipefail
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
source "$PROJECT_ROOT/start.sh"
load_env
load_ros
# Limit numerical-library threads; a small live scan should not occupy every CPU.
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python="$MANAGEMENT_DIR/.venv/bin/python"
if [[ "$ROS_VERSION" == 1 ]]; then
  python="$(ros1_python demo)" || fail "ROS 1 simulation requires Python 3 with rospy, numpy and ROS message packages"
  "$python" "$PROJECT_ROOT/scripts/ros1-master.py" check \
    || fail "Start the ROS1 Master before the simulator"
else
  check_ros_python "$python" || fail "The simulator needs rclpy and numpy in backend/management/.venv."
fi
exec "$python" "$PROJECT_ROOT/tools/simulation/simulate_uav.py" "$@"
