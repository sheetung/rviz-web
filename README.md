# CloudTrace

[English](readme/README.en.md) · [快速开始](#快速开始) · [使用指南](docs/usage.md)

CloudTrace 是面向无人机和移动机器人的 ROS 1 / ROS 2 可视化工作台。你可以在浏览器中查看三维点云、飞行轨迹、实时曲线和相机视频。只需在接收话题的设备上运行 CloudTrace，局域网内的其他电脑无需安装 ROS 或 RViz。

![CloudTrace 实机界面：点云、无人机位姿、相机视频和实时曲线](img/1.png)

## 快速开始

在已安装 ROS 的 Linux 设备上，先用 `rostopic list`（ROS 1）或 `ros2 topic list`（ROS 2）确认能看到目标话题。首次安装前请核对[运行环境](docs/deployment.md#运行环境)。

### 1. 选择 ROS 环境

```bash
git clone https://github.com/sheetung/CloudTrace.git
cd CloudTrace
./start.sh init
```

输入 `1` 或 `2` 生成根目录的 `.env`。只需编辑这个文件，不用修改模板。

| 选择 | 需要核对的配置 |
| --- | --- |
| [1 · ROS 1](config/ros1.env) | `ROS_MASTER_URI` 指向运行中的 Master。跨设备通信时，将 `ROS_IP` 设为部署设备的局域网 IP。 |
| [2 · ROS 2](config/ros2.env) | `ROS_DOMAIN_ID` 与机器人所在的 DDS 域一致。 |

两种环境都要核对 `ROS_SETUP_PATHS`。使用自定义消息时，把工作空间的 `setup.bash` 路径追加到系统路径后，用空格分隔。

### 2. 安装并启动

```bash
./start.sh sync   # 首次安装或依赖变更时执行
./start.sh        # 日常启动
```

本机打开 [http://localhost:3000](http://localhost:3000)，其他设备打开终端打印的 `LAN` 地址。按 `Ctrl+C` 停止服务。

> **仅在可信局域网使用。** 网页默认允许局域网访问，无需登录。ROS 默认只读，但访问者仍可修改工作区。仅供本机使用时，在 `.env` 中设置 `WEB_ACCESS=local` 后重启。

## 第一次看数据

默认工作区没有预设话题。如果画面只有网格，可以从一条点云话题开始：

1. 在 **Displays → Add → By topic** 选择一条 `PointCloud2` 话题。
2. 在 **Global Options → Fixed Frame** 选择点云的坐标系，或通过 TF 与它相连的坐标系。要查看机器人轨迹，再选择 **Odom Topic** 并勾选「轨迹」。
3. 打开 **更多工具 → 数据图表 → 添加曲线**，选择里程计话题，勾选 `Position X` 和 `Position Z` 即可对比水平位置和高度变化。
4. 在 **设置 → 工作区** 输入名称并保存，自动添加 `.cloudtrace` 后缀。下次打开时，浏览器会优先恢复最近使用的工作区。

## 常用设置

| 想做什么 | 在哪里设置 |
| --- | --- |
| 换一个 ROS 环境 | 停止服务，在未加载其他 ROS 环境的终端执行 `./start.sh init`，确认后会备份并替换 `.env`。核对配置后重新执行 `./start.sh sync`。 |
| 修改网页端口 | 在 `.env` 中修改 `WEB_PORT`，默认 `3000`。 |
| 指定首次打开的工作区 | 将 `DEFAULT_WORKSPACE` 设为 `workspaces/` 下的文件名，默认是 [default.cloudtrace](workspaces/default.cloudtrace)。 |
| 查看增量点云 | 展开 **PointCloud2** 选择「增量累积」。默认保留原色，没有原色时按高度着色。 |
| 查看飞控状态 | 在 **Global Options** 选择模式和电池话题，可按需开启语音播报。 |
| 允许发布目标点 | 在 `.env` 中设置 `ROS_PUBLISH_TOPIC_ALLOWLIST=/goal_pose`。所有能访问网页的客户端都将获得该话题的发布权限。 |

修改 `.env` 后重启服务生效。显示项、相机视角和布局保存在工作区里，切换 ROS 模板不会删除它们。

## 帮助与交流

[常见问题](docs/usage.md#常见问题) · [ROS 1 部署](docs/ros1-testing.md) · [无人机仿真](docs/uav-simulator.md)

[反馈问题](https://github.com/sheetung/CloudTrace/issues) · QQ 群：965312424

本项目基于 [RVIZ-RQT-VISUAL](https://github.com/lovelyyoshino/RVIZ-RQT-VISUAL)，采用 [BSD 3-Clause 许可证](LICENSE)。
