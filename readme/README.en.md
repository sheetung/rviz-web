# CloudTrace

[中文](../README.md) · [Quick start](#quick-start) · [User guide (中文)](../docs/usage.md)

CloudTrace is a browser-based ROS 1 and ROS 2 workbench for drones and mobile robots. View 3D point clouds, trajectories, live charts, and camera feeds. Run CloudTrace on the machine that receives ROS topics. Other computers on the same network need only a browser.

![CloudTrace showing a bridge point cloud, UAV pose, and live XYZ position traces](../img/1.png)

*ROS 2 bridge inspection simulation: the point cloud is colored by height, and the chart shows the last 10 seconds of X, Y, and Z position data.*

## Quick start

On a Linux machine with ROS installed, check that `rostopic list` (ROS 1) or `ros2 topic list` (ROS 2) shows your topics. Review the [system requirements (中文)](../docs/deployment.md#运行环境) before installing.

### 1. Choose your ROS environment

```bash
git clone https://github.com/sheetung/CloudTrace.git
cd CloudTrace
./start.sh init
```

Enter `1` or `2` to create `.env` in the project root. Edit that file, not the templates.

| Choice | What to check |
| --- | --- |
| [1 · ROS 1](../config/ros1.env) | Point `ROS_MASTER_URI` at a running Master. For a multi-machine setup, set `ROS_IP` to the CloudTrace host’s LAN address. |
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

1. In **Layers (图层) → Add (添加) → By topic (按话题添加)**, double-click a `PointCloud2` topic.
2. Set **Reference frame (参考坐标系)** to the cloud’s frame or one connected to it through TF. Expand the point cloud layer to adjust coloring, palette, and point size.
3. Expand **Vehicle and trajectory (载体与轨迹)**, select an odometry topic, and enable the trajectory. Open **Pose and goal (位姿 · 目标)** to view the current pose, set the heading, and preview a waypoint.
4. On the left, open **Live charts (实时数据曲线) → Add signal (添加信号)**. Select the odometry topic and plot `Position X`, `Position Y`, and `Position Z`.
5. In **Workspace (工作区)**, enter a name and save. CloudTrace adds the `.cloudtrace` extension automatically. The browser will try to reopen the last workspace you used.

| Point cloud styling and trajectory | Pose and waypoint preview |
| --- | --- |
| [![Height palette, point size, and trajectory settings](../img/2.png)](../img/2.png) | [![Live pose, goal coordinates, and heading marker](../img/3.png)](../img/3.png) |

## Common settings

| Task | What to change |
| --- | --- |
| Switch ROS environments | Stop the service. In a fresh shell, run `./start.sh init`. Confirm to back up and replace `.env`, review the settings, then run `./start.sh sync`. |
| Change the web port | Set `WEB_PORT` in `.env`. The default is `3000`. |
| Pick the first workspace | Set `DEFAULT_WORKSPACE` to a filename in `workspaces/`. The default is [default.cloudtrace](../workspaces/default.cloudtrace). |
| View an incremental map | Expand the point cloud layer and select **Accumulate** (增量累积). Original colors are preserved when available; otherwise, height determines the color. |
| Monitor flight status | Choose the mode and battery topics in **Workspace → Flight telemetry and voice (飞控遥测 · 语音)**. Voice alerts are optional. |
| Allow goal publishing | Set `ROS_PUBLISH_TOPIC_ALLOWLIST=/goal_pose`. This grants publishing access to that topic to everyone who can reach the page. |

Restart after editing `.env`. Displays, camera views, and layouts are saved in workspaces, which are kept when you switch ROS templates.

## Help and feedback

[FAQ (中文)](../docs/usage.md#常见问题) · [ROS 1 setup (中文)](../docs/ros1-testing.md) · [UAV simulation (中文)](../docs/uav-simulator.md)

[Report an issue](https://github.com/sheetung/CloudTrace/issues) · QQ group: 965312424

Based on [RVIZ-RQT-VISUAL](https://github.com/lovelyyoshino/RVIZ-RQT-VISUAL). Licensed under the [BSD 3-Clause License](../LICENSE).
