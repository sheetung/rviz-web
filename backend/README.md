# CloudTrace 后端

原生服务使用 roscpp 或 rclcpp，负责 ROS 数据和控制。`management/` 是独立的 FastAPI 服务，负责工作区、视频与系统状态。参阅[架构](../docs/architecture.md)和[部署](../docs/deployment.md)。

## 服务能力

- ROS 1 / ROS 2 分别构建，健康检查、能力发现、话题发现、订阅与退订。
- `sensor_msgs/msg/PointCloud2`：复用 RVPC 二进制封装，保留字段、原始字节、行填充、帧名和时间戳。
- `nav_msgs/msg/Odometry`：JSON，包含 pose、twist、协方差。
- 请求 ID、成功/失败确认、心跳、客户端订阅隔离；断线后由前端恢复订阅。
- 控制响应与数据使用独立有界队列。普通数据按话题保留最新帧，增量点云有单独的突发队列；退订清除待发送数据。
- TF / 静态 TF、LaserScan、Path、Marker / MarkerArray、OccupancyGrid；复用现有 Three.js 显示。
- ROS2 使用 C++ introspection 动态解码已安装工作空间消息，ROS1 使用 ShapeShifter 与发布者消息定义动态解码；数值曲线支持嵌套字段和数组统计。
- `/tf_static` 常驻订阅并合并多个发布者的边；客户端重连可恢复快照。Marker 发送独立显示快照，保留原始消息字段用于曲线。
- 原生发布目标、初始位姿与 Twist，发布白名单、消息校验、会话内回执去重；确认仅表示提交到 ROS。
- 前端固定使用 v2；断线与手动重连恢复订阅，控制命令不重放，配置与视频继续使用管理服务。

网络使用 Boost.Beast，JSON 使用 JsonCpp。ROS 适配器和网络协议分离；每个进程只加载一种 ROS。

## 构建

需要 Linux、C++17 编译器、CMake、Boost（含 system）、JsonCpp，以及对应 ROS 的 C++ 客户端、sensor_msgs / nav_msgs / geometry_msgs / tf2_msgs / visualization_msgs。ROS1 额外需要 topic_tools；ROS2 需要 rosidl_typesupport_introspection_cpp。

Ubuntu 通用依赖：

```bash
sudo apt install build-essential cmake libboost-system-dev libjsoncpp-dev
```

在仓库根目录，选择一种 ROS 环境后构建（不要在同一个终端混合 source 两种 ROS）：

```bash
source /opt/ros/humble/setup.bash # ROS 2；ROS 1 可用 /opt/ros/noetic/setup.bash
backend/scripts/build.sh
```

产物：`backend/build/ros1/cloudtrace_native` 或 `backend/build/ros2/cloudtrace_native`。
自定义 ROS 消息工作空间可在基础 ROS 环境之后 source。ROS2 自定义类型需要该工作空间提供的 C++ introspection 和序列化类型支持库；ROS1 可直接读取发布者提供的消息定义。

只编译协议测试，不依赖 ROS：

```bash
cmake -S backend -B /tmp/cloudtrace-v2-protocol -DCLOUDTRACE_WITH_ROS=OFF
cmake --build /tmp/cloudtrace-v2-protocol
ctest --test-dir /tmp/cloudtrace-v2-protocol --output-on-failure
```

## 一键启动

`./start.sh init` 选择 ROS 1 或 ROS 2 模板，后续从 `.env` 的 `ROS_SETUP_PATHS` 加载系统和工作空间，只编译对应的适配器。

运行 `./start.sh`（或 `./start.sh dev`）。日常启动只增量构建所选 ROS 的主程序；未修改源码时复用现有产物，ROS 构建环境变化时重新配置，不运行测试。直接运行 `backend/scripts/build.sh` 或 `./start.sh sync` 仍执行完整构建与测试。脚本同时启动 FastAPI 管理服务和前端；退出时统一清理。需要先安装下述构建依赖。网页使用 `WEB_PORT`（默认 3000），内部管理服务和原生服务分别固定在回环地址的 8000、8082 端口。


## 开发启动

先按主项目说明准备 `backend/management/.venv` 和前端依赖。三个终端分别运行：

```bash
# 1. 已 source 对应 ROS 环境；ROS 1 需要可访问的 ROS Master
backend/build/ros2/cloudtrace_native --host 127.0.0.1 --port 8082

# 2. FastAPI 管理服务；无需 source ROS
backend/scripts/start-management.sh

# 3. Vue 开发入口
cd frontend
npm run dev
```

也可运行 `backend/scripts/start-native.sh`，它会读取根目录的 `.env` 并加载 ROS 环境。直接运行二进制时需自行加载环境。

网页使用同源的 `/ws/v2/ros` 与 `/api/v2/ros/*` 连接原生服务，配置与视频交给管理服务。开发模式只监听本机。普通模式的网络范围见[设备配置](../docs/deployment.md)。

- `ROS_SUBSCRIBE_TOPIC_ALLOWLIST`：默认 `*`；逗号分隔的 glob，空值拒绝全部。
- `ROS_PUBLISH_TOPIC_ALLOWLIST`：默认禁止发布。仅在需要时填写允许发布的话题，权限面向所有可访问的客户端。

## 协议

HTTP GET：

- `/api/v2/ros/health`：ROS 就绪状态和能力。
- `/api/v2/ros/capabilities`：协议版本、消息类型、限制和只读标志。
- `/api/v2/ros/topics`：`{"topics":[...]}`，包含 `supported` 标志。
- `/api/v2/ros/metrics`：共享流、转换/限频/错误计数及点云处理配置。

WebSocket `/ws/v2/ros` 首条应用消息是 `{"version":2,"event":"hello","capabilities":{...}}`。

```json
{"version":2,"id":"subscribe-1","method":"topics.subscribe","params":{"topic":"/points","type":"sensor_msgs/msg/PointCloud2","reliability":"best_effort"}}
```

```json
{"version":2,"id":"subscribe-1","ok":true,"result":{"topic":"/points"}}
```

方法：`ping`、`capabilities`、`topics.list`、`topics.subscribe`、`topics.unsubscribe`、`topics.advertise`、`topics.publish`、`topics.unadvertise`、`session.stats`、`streams.stats`。退订 params 仅需 topic。失败返回同一 id、`ok:false` 和 `error.code/message`。

Odometry 数据为 `{"version":2,"event":"topic.message","topic":"/odom","type":"nav_msgs/msg/Odometry","msg":{...}}`。PointCloud2 为 RVPC 二进制帧，元数据携带 `version:2`，兼容现有前端解码器。

订阅类型统一采用 `package/msg/Type`。ROS2 的 `reliability` 可选 `best_effort` / `reliable`，`durability` 可选 `volatile` / `transient_local`，两者默认均为 `auto`。建立订阅时，若已发现的发布者全部持久，则自动选择持久订阅。普通非持久采样使用 best_effort / volatile。

ROS2 PointCloud2 默认只保留最新帧。同一话题、类型和请求 QoS 共享一个 DDS 订阅：有客户端请求 `incremental: true` 时接收深度切到 32，最后一个增量客户端退出后，仍有普通客户端则恢复到 1。每个客户端的发送策略独立。可在 `/api/v2/ros/metrics` 的 `streams[].cloud_history_depth` 查看当前接收深度。

增量点云使用自动可靠性时，仅当已发现发布者且全部支持 reliable 才选用 reliable；未发现发布者或包含 best_effort 发布者时选用 best_effort。显式指定的 QoS 优先。若发布者后续改变 QoS，可重新订阅以重新匹配。

`/tf_static` 固定采用 reliable / transient_local、depth 100，并常驻缓存；不能请求 volatile。普通消息队列深度 1，TF / Marker 深度 100，ROS1 的 PointCloud2 订阅深度 32。ROS1 保留发布者 latching 语义，不接受 DDS reliability / durability 选项。

服务最多同时接入 16 个 WebSocket（含升级中的连接），超额升级返回 HTTP 429。TCP 总连接上限为 24，给健康检查、指标查询等短请求留出余量。

单帧上限 16 MiB，单请求上限 64 KiB，每连接最多 32 个订阅、每秒 60 个请求。控制队列最多 32 条 / 1 MiB，数据队列最多 8 个话题 / 32 MiB，另有一条正在发送的帧。默认每个话题只保留最新帧；PointCloud2 订阅设置 `incremental: true` 后，每个话题按顺序缓存最多 32 帧，仍受数据队列总字节数限制。发送超过 2 秒或控制队列满时关闭连接；`session.stats` 提供队列统计。

## 实时验证

请在隔离 ROS 环境中，分别运行原生服务、`backend/build/ros2/ros_fixture` 和：

```bash
backend/management/.venv/bin/python backend/tests/smoke.py \
  --url ws://127.0.0.1:8082/ws/v2/ros --middleware ros2
```

ROS 1 改用 ros1 产物与 `--middleware ros1`。ROS 2 可用独立 `ROS_DOMAIN_ID` 和 `ROS_LOCALHOST_ONLY=1`；ROS 1 使用独立 Master。测试发布器仅向 `/v2_test/points`、`/v2_test/odom` 发布固定数据。浏览器添加前者为 PointCloud2、Odom Topic 选择后者，Fixed Frame 设为 `map`；应显示两个点，位姿为 `(1.250, -2.500, 3.000)`。

白名单验证：服务设置 `ROS_SUBSCRIBE_TOPIC_ALLOWLIST='/v2_test/*,/tf'`，smoke 命令追加 `--denied-topic /forbidden`；两种 ROS 均已验证拒绝订阅且不创建订阅资源。

## 诊断与限制

动态消息限制：单条序列化输入 / 输出最多 16 MiB、最多 100 万字段值、嵌套深度 32；ROS1 消息定义最多 1 MiB。非有限浮点数传为 null。Marker 缓存每订阅最多 2048 项 / 8 MiB，TF 最多 1024 个子坐标系 / 8 MiB。达到转换限制的消息跳过并计入转换错误。相同请求共享编码和快照，每个进程最多 64 个共享流、64 MiB 快照。最后一个订阅者离开时释放普通订阅。静态 TF 常驻。

```bash
curl --noproxy '*' http://127.0.0.1:3000/api/v2/ros/metrics
```

也可直接访问原生端口 8082。WebSocket 提供 `streams.stats`，返回同样的流统计及点云处理配置；原有 `session.stats` 提供当前客户端的队列与发送统计。

| 字段 | 含义 |
| --- | --- |
| received / encoded / throttled | 交给共享流的 ROS 回调数、成功编码数、主动限频数 |
| received_hz_average | 该共享流创建以来的平均回调频率，不是源发布频率 |
| encoded_bytes / encoded_bytes_per_second_average | 编码产物累计字节及平均速率，计一次共享编码，不是全部客户端网络流量 |
| conversion_ms_average / conversion_ms_max | 转换、可选过滤与编码时间；不含被限频跳过的样本 |
| conversion_errors / last_error | 累计转换错误与最近错误原因 |
| last_received_age_ms | 距最近回调经过的单调时钟时间，不是跨机器端到端延迟 |
| clients / snapshot_cached | 共享流客户端数、是否保留快照 |
| session.stats.queue | 排队字节/消息数、替换/容量淘汰/超大帧计数、按话题丢帧及待发字节 |
| session.stats.sent | 当前订阅话题已完成 WebSocket 写入的帧数和字节数，不等同于浏览器已渲染 |

会话每话题计数在退订后移除；共享流统计在最后一个客户端离开后移除。正在写入的单帧不计入队列字节。

转换失败会产生 `topic.error` 事件，带 `topic`、`error.code`、`error.message`；区分 `conversion_limit` 与 `conversion_failed`。每共享流最多每秒发送一条错误事件，但计数保留全部失败。错误使用有界数据通道，可被更新的数据覆盖，不挤占控制确认队列。可通过上述诊断接口查看。

参阅[点云过滤](../docs/deployment.md#可选点云处理)、[历史验收](../docs/history/)与[性能报告](../docs/ros2-v1-v2-map-benchmark.md)。
