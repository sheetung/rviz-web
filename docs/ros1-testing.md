# ROS1 本地部署与测试

当前使用 C++ roscpp 后端，FastAPI 仅管理配置与视频。Docker 部署暂时搁置，不提供 Docker 部署方法。

## 环境与启动

需要 C++17、CMake、Boost.System、JsonCpp 和 ROS1 开发包（roscpp、sensor_msgs、nav_msgs、geometry_msgs、tf2_msgs、visualization_msgs、topic_tools）。管理服务使用独立的 Python 3.10–3.12，不要求安装 rospy。不要在已经 source ROS2 的终端叠加 ROS1。

第一次执行 `./start.sh init ros1`，按设备情况修改生成的 `.env`：

```dotenv
ROS_SETUP_PATHS="/opt/ros/noetic/setup.bash"
ROS_MASTER_URI=http://192.168.1.10:11311
ROS_IP=192.168.1.100
WEB_ACCESS=lan
```

替换为实际安装路径与网络地址。ROS_IP 是运行 CloudTrace 的机器地址；Master 和各节点必须双向可达，TCPROS 使用动态端口。

```bash
./start.sh sync
./start.sh
python3 tools/packaging/check-deployment.py --url http://127.0.0.1:3000 --middleware ros1
```

脚本从 setup 自动识别 ROS 1。网页与 ROS 2 共用 `/ws/v2/ros`，无需配置 WebSocket URL。默认禁止 ROS 发布。

## Master 与可选 Python 工具

默认连接已有 Master，不自动启动。若设置 `ROS1_AUTOSTART_MASTER=true`，仅允许回环地址，需有能导入 `rosmaster.master` 的 Python 3；脚本只关闭自己启动的 Master。此功能及下方 Python 模拟数据脚本需要额外的兼容 ROS Python 包，不是 C++ 后端的运行前提。

Noetic 的 ROS Python 工具优先使用系统 Python 3，管理服务独立使用 Python 3.10–3.12。经 `./start.sh` 连接外部 Master 时，若连续两次探测失败或 Master PID 变化，仅重建原生后端。页面自动重新订阅；其他 ROS 节点也必须重新注册，历史数据和控制指令不会自动重放。

## 增量点云回放

先启动与真实机器人隔离的本地 Master 和 CloudTrace，确认两者使用同一个 `ROS_MASTER_URI`。在网页添加 PointCloud2，设置与点云一致的 Fixed Frame，选择“增量累积”。如尚未发现话题，先暂停回放并刷新话题，选好后再从头播放。只回放需要查看的数据，例如：

```bash
rosbag play --pause recording.bag --topics /rolling_map_publisher/new_PC
```

按空格开始。已对齐的局部扫描也可累积，但重叠区域不会去重。零时间戳消息按接收顺序追加；图层状态提示序号缺口时，检查 `session.stats` 和后端限频。对原始 ROS 1 消息的空白占位字段（空名称、零偏移、零类型、零计数）忽略，对非法有效字段仍报错。

网页已提前打开对应增量图层时，单话题回放也可等待订阅建立，避免首帧在连接前就发出：

```bash
rosbag play --wait-for-subscribers -d 2 recording.bag --topics /laserMapping/cloud_registered
```

这会等待每个选中话题有订阅者，不能保证等待的是特定浏览器。多话题中有未启用的图层时可改用上面的暂停方式。用完整地图核对点数前应关闭稀疏显示和后端抽样，注意图层的滚动上限。只用短包做对比时先清空图层。

## 验收与边界

- [第二阶段](history/backend-v2-stage2.md)：点云、里程计、TF、激光、路径、Marker、栅格、动态字段。
- [第三阶段](history/backend-v2-stage3.md)：实际模拟接收器检查控制消息、资源释放和浏览器重连。
- [第四阶段](history/backend-v2-stage4.md)：本地启动、配置兼容和源码包。

先检查话题发现与坐标系，再用隔离测试话题验证控制；不要把“提交到 ROS”当作机器人执行确认。真实跨机器 ROS 网络和实飞仍需单独验收。

在已 source Noetic、完成同步并启用项目 Node 环境的终端，可运行：

```bash
# 启停自有回环 Master 和测试发布器，检查重启后的订阅、点云和曲线
node frontend/tests/ros1MasterSmoke.mjs
# 已有只读 SUPER 仿真网页：3 个客户端、静态 TF、MAVROS、断开重连
node frontend/tests/gazeboSmoke.mjs 180 3000 ros1
```

第二条命令要求仿真正在发布 `/Odometry`、`/cloud_registered`、`/tf`、`/tf_static`、`/mavros/state`、`/mavros/battery` 和 `/fsm_node/rog_map/inf_occ`。

## 无雷达模拟点云

终端一运行 `./start.sh`；终端二在项目根目录运行：

```bash
./tools/simulation/demo-pointcloud.sh
```

该脚本需要系统 Python 3 或项目 Python 能导入 rospy、NumPy 和标准消息包。脚本按 `.env` 加载 ROS1 环境，默认每秒 5 帧同步发布：

- `/demo/points`：`sensor_msgs/PointCloud2`，坐标系为 `demo_lidar`。
- `/demo/odom`：`nav_msgs/Odometry`，父坐标系 `map`、子坐标系 `demo_lidar`。
- `/tf`：`map → demo_lidar`，与 odom 和点云使用相同时间戳和位姿。

雷达在半径 2 米的圆形轨迹上以 0.4 m/s 移动，场景包含固定的地面、四根立柱和球体。
点云按传感器位姿转换到局部坐标，模拟 360° 水平视角、32 个垂直通道（-30° 到 15°），
量程默认为 8 米，每束保留最近的表面采样点。这是采样近似模拟，不是物理级光线追踪。

在页面将 Fixed Frame 设为 `map`，添加 PointCloud2 显示项并选择 `/demo/points`；
在 Global Options 中选择 odom 话题 `/demo/odom`，可启用模型和轨迹查看运动。
`map` 视角下固定场景不应跟着雷达整体移动，但扫描到的点会变化；
将 Fixed Frame 改为 `demo_lidar` 可观察雷达自身视角下的环境运动。
按 Ctrl+C 停止发布；可用 `--rate 10 --duration 30 --range 6` 调整频率、运行时间和量程。
