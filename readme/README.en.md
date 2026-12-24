# RVizWeb

[中文](../README.md) · [Quick start](#quick-start) · [User guide (中文)](../docs/usage.md)

View ROS 1 or ROS 2 point clouds, robot trajectories, live charts, and camera feeds in a browser. Run RVizWeb on the machine that receives ROS topics. Other computers on the same network need only a browser.

![RVizWeb showing a point cloud, UAV pose, camera feed, and live charts](../img/1.png)

## Quick start

On a Linux machine with ROS installed, check that `rostopic list` (ROS 1) or `ros2 topic list` (ROS 2) shows your topics. Review the [system requirements (中文)](../docs/usage.md#启动) before installing.

### 1. Choose your ROS environment

```bash
git clone https://github.com/sheetung/rviz2-web.git
cd rviz2-web
./start.sh init
```

Enter `1` or `2` to create `.env` in the project root. Edit that file, not the templates.

| Choice | What to check |
| --- | --- |
| [1 · ROS 1](../config/ros1.env) | Point `ROS_MASTER_URI` at a running Master. For a multi-machine setup, set `ROS_IP` to the RVizWeb host’s LAN address. |
| [2 · ROS 2](../config/ros2.env) | Match `ROS_DOMAIN_ID` to the robot’s DDS domain. |

Check `ROS_SETUP_PATHS` in either case. For custom messages, add the path to your workspace’s `setup.bash` after the system setup path, separated by a space.

### 2. Install and start

```bash
./start.sh sync   # First installation or dependency changes
./start.sh        # Normal startup
```

Open [http://localhost:3000](http://localhost:3000) on the host or use the `LAN` address printed in the terminal from another computer. Press `Ctrl+C` to stop.

> **Use only on a trusted network.** LAN access is enabled by default, with no login. ROS is read-only by default, but visitors can still edit workspaces. To restrict access to the host, set `WEB_ACCESS=local` in `.env` and restart.

## View your first topic

The default workspace has no preset topics. If you see only a grid, start with a point cloud:

1. Under **Displays → Add → By topic**, select a `PointCloud2` topic.
2. Set **Global Options → Fixed Frame** to the cloud’s frame or one connected to it through TF. To show the robot’s path, select **Odom Topic** and enable the trajectory.
3. Open **More tools → Data chart → Add curve**. Select the odometry topic and plot `Position X` and `Position Z` together.
4. Save the `.rvizweb` workspace in **Settings**. The browser will try to reopen your last workspace next time.

## Common settings

| Task | What to change |
| --- | --- |
| Switch ROS environments | Stop the service. In a fresh shell, run `./start.sh init`. Confirm to back up and replace `.env`, review the settings, then run `./start.sh sync`. |
| Change the web port | Set `WEB_PORT` in `.env`. The default is `3000`. |
| Pick the first workspace | Set `RVIZWEB_CONFIG` to a filename in `rvizweb_configs/`. The default is [default.rvizweb](../rvizweb_configs/default.rvizweb). |
| Monitor flight status | Choose the flight mode and battery topics in **Global Options**. Voice alerts are optional. |
| Allow goal publishing | Set `ROS_PUBLISH_TOPIC_ALLOWLIST=/goal_pose`. This grants publishing access to that topic to everyone who can reach the page. |

Restart after editing `.env`. Displays, camera views, and layouts are saved in workspaces, which are kept when you switch ROS templates.

## Help and feedback

[FAQ (中文)](../docs/usage.md#常见问题) · [ROS 1 setup (中文)](../docs/ros1-testing.md) · [UAV simulation (中文)](../docs/uav-simulator.md)

[Report an issue](https://github.com/sheetung/rviz2-web/issues) · QQ group: 965312424

Based on [RVIZ-RQT-VISUAL](https://github.com/lovelyyoshino/RVIZ-RQT-VISUAL). Licensed under the [BSD 3-Clause License](../LICENSE).
