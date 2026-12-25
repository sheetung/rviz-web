# CloudTrace 项目指南

## 项目定位

CloudTrace 是一个面向 ROS 的浏览器可视化工具。前端使用 Vue 3、Three.js 和 Element Plus，后端使用 FastAPI，通过 rclpy 或 rospy 接入 ROS2 / ROS1。每个实例只运行一种 ROS 环境，不依赖独立的 rosbridge_server。

当前工程以本地开发运行方式为主。用户操作说明与界面功能介绍见 `README.md`，本文档重点说明工程结构、配置、启动和维护方式。

## 当前架构

```text
浏览器
  ├── HTTP /api/v1/*  ── FastAPI ── 配置文件与 ROS2 查询接口
  └── WebSocket /ws  ── RosGateway ── RosApplication ── Ros2Adapter/rclpy ── ROS2 图
```

- 前端：Vue 3、Vite、Three.js、Element Plus、Pinia。
- 后端：Python 3.10–3.12、FastAPI、Uvicorn、rclpy。
- Python 依赖：由 `backend/management/pyproject.toml`、`backend/management/uv.lock` 和 uv 管理。
- 前端依赖：由 `frontend/package.json`、`frontend/package-lock.json` 和 npm 管理。
- 可视化配置：保存在 `workspaces/*.cloudtrace`。

## 后端边界与演进规范

当前分层：

```text
FastAPI /ws → RosGateway（JSON、限流、连接生命周期）
                     ↓
HTTP API ─────→ RosApplication（权限、客户端所有权、消息转发、系统状态）
                     ↓ RosAdapter 契约 / 规范消息回调
                services/ros2/
                adapter.py（节点、QoS、图发现、订阅发布、spin）
                message_converter.py / message_types.py / frequency_tracker.py
```

- 公共层不得导入 rclpy 或 ROS 消息包。具体适配器仅在
  `dependencies.py` 创建应用时延迟加载；公共 API 可以在没有 ROS 的环境中导入。
- ROS2 适配器不持有 WebSocket、ConnectionManager 或浏览器客户端状态。
  它通过 `set_message_sink` 输出 `(topic, payload, message_type)`；
  JSON 和 PointCloud2 二进制传输封装属于公共连接层。
- 客户端订阅表、订阅数量限制、取消订阅和断线清理由公共应用层负责。
  最后一个订阅者退出时才销毁 ROS 订阅。Publisher 通过不透明 owner 标识
  获取/释放资源；适配器只管理资源引用，不解释客户端身份。
- 发布时先登记资源所有权，再转换和发布；REST 发布使用独立临时 owner，
  与 WebSocket 长期 owner 共享底层 publisher。未传 type 时只从当前会话推断。
- 关闭顺序为结束 Gateway 会话、释放 ROS 资源、删除连接元数据、停止 ROS 节点。
- 类型名称统一为 `package/msg/Type`；两段式名称仅在边界规范化。
  名称规范化不代表 ROS1/ROS2 消息结构相同；各适配器负责处理时间、
  Header、嵌套消息及保留消息语义。
- 每个实例只运行一种 ROS。用 `./start.sh init` 选择模板，`ROS_SETUP_PATHS` 依次加载系统和同一发行版的工作空间，不能在 `.env` 手填 `ROS_VERSION`。浏览器统一连接 `/ws/v2/ros`。
- 测试使用假适配器覆盖共享订阅、会话发布、关闭清理，并在子进程中禁止 ROS
  导入以验证公共层边界；ROS2 实际收发另做隔离 Domain 验证。

## 环境要求

- 已安装相应 ROS 1 或 ROS 2 C++ 开发包；[依赖说明](backend/README.md#构建)。
- Python 3.10–3.12。
- Node.js / npm 的精确版本分别固定在 `.node-version` / `.npm-version`。
  安装脚本检查版本，缺失或不匹配时从官网下载并校验，安装到项目 `.cache/`；
  启动脚本自动复用该环境，无需修改系统 Node 或手动设置 PATH。
  安装镜像只在安装时按需通过终端环境变量指定，不写入设备配置。
- npm、curl、`ss`、`setsid`。
- uv；如果系统中没有，`start.sh` 会通过 uv 官方安装脚本安装。

## 环境配置

- `config/ros1.env`、`config/ros2.env`：只用于初始化。首次执行 `./start.sh init` 交互选择，或指定 `init ros1` / `init ros2`。
- `.env`：唯一设备配置文件，只放系统和工作空间路径、ROS 网络参数、网页入口、话题权限与工作区默认文件名。显式重新初始化时确认后备份并替换。
- `workspaces/*.cloudtrace`：页面中的 Displays、坐标系、视角、布局等任务配置。浏览器最近使用的工作区优先于 `DEFAULT_WORKSPACE`。
- 后端内部参数不从设备配置读取。常用和进阶选项见[使用指南](docs/usage.md#启动)。

## 安装与启动

在项目根目录安装或同步依赖：

```bash
./start.sh sync
```

该命令会：

1. 同步管理服务 Python 依赖（独立于 ROS Python）；开启 ROS 1 本地 Master 时另装可选依赖。
2. 使用 `npm ci` 安装前端锁定依赖。
3. 构建所选 ROS 的原生后端并运行单元测试。

正常使用模式启动前后端：

```bash
./start.sh local
```

不传参数时默认也是 `local`。该模式先执行 `npm run build`，然后通过 `vite preview` 提供静态构建结果，不启用源码监听。开发时需要热更新可执行：

```bash
./start.sh dev
```

启动脚本加载 `.env` 与 ROS 环境，检查端口和依赖，启动管理服务、C++ 后端和网页并等待健康检查。按 `Ctrl+C` 停止服务。可追加 `LOG_ENABLED=true` 启用日志。

## 访问入口

普通启动使用 `WEB_ACCESS=lan`，打开 `http://设备局域网IP:3000/`，可通过 `WEB_PORT` 修改端口。设置 `WEB_ACCESS=local` 或使用开发模式时只允许本机。应用无登录鉴权，仅在可信局域网使用。ROS 发布默认关闭，允许的话题由 `ROS_PUBLISH_TOPIC_ALLOWLIST` 决定。

配置与视频走同源 `/api/v1`，ROS 走 `/api/v2/ros` 和 `/ws/v2/ros`，无需填写后端地址。

## 核心功能与消息类型

当前 3D 场景主要处理：

- `sensor_msgs/msg/PointCloud2`
- `sensor_msgs/msg/LaserScan`
- `nav_msgs/msg/Odometry`
- `nav_msgs/msg/Path`
- `nav_msgs/msg/OccupancyGrid`
- `visualization_msgs/msg/Marker`
- `visualization_msgs/msg/MarkerArray`
- `geometry_msgs/msg/PoseWithCovarianceStamped`

后端消息桥还包含 Image、CompressedImage、CameraInfo、Twist、TF 等类型的转换或发布支持，但“后端能转换”不等同于“3D 场景对该类型有完整渲染器”。新增类型时应分别检查后端类型映射、WebSocket 序列化和前端渲染逻辑。

Fixed Frame 使用 `/tf` 和 `/tf_static`。动态 TF 每个子坐标系保留最近 10 秒、最多 200 个样本；显示消息带有效时间戳时，平移使用线性插值，旋转使用四元数球面插值。早于或晚于缓存范围的查询当前使用最邻近样本，尚未提供 RViz/tf2 等价的外推错误语义。

## `.cloudtrace` 配置

- `default.cloudtrace`：通用界面配置，不应绑定特定机器人话题。
- `backups/`：覆盖或删除前保存的备份。

配置保存使用同目录临时文件和原子替换，并校验文件名、大小、版本及严格结构。
备份受文件数和总字节数配额约束。RTSP 凭据和查询令牌不允许写入配置。

工作区只保存 `version` 和 `config`，按文件名识别。API 的 `{name}` 为包含 `.cloudtrace` 后缀的完整文件名；POST 只传 `{"config": {...}}`。配置 API：

```text
GET    /api/v1/configs
GET    /api/v1/configs/{name}
POST   /api/v1/configs/{name}
DELETE /api/v1/configs/{name}
```

## 后端接口

主要 ROS2 查询接口位于 `/api/v1`：

- `/topics`、`/topics/frequencies`、`/topic-info`
- `/topics/publish`
- `/nodes`、`/status`

订阅和取消订阅必须通过 WebSocket 会话执行，REST 订阅端点保留为明确的
`405` 兼容提示，避免一个 HTTP 请求破坏其他客户端的共享订阅。

完整参数与响应模型应以运行时 `/docs` 为准。

## 目录结构

```text
RVIZ-RQT-VISUAL/
├── backend/management/
│   ├── app/
│   │   ├── api/v1/          # configs、ros、viz API
│   │   ├── core/            # Pydantic 环境配置
│   │   ├── models/          # API 数据模型
│   │   ├── services/        # ROS2 与 WebSocket 服务
│   │   └── main.py          # FastAPI 入口
│   ├── pyproject.toml
│   └── uv.lock
├── frontend/
│   ├── src/
│   │   ├── components/RViz/ # 3D 场景与 Displays
│   │   ├── components/panels/
│   │   ├── composables/     # WebSocket 与连接状态
│   │   ├── services/        # HTTP API 封装
│   │   └── utils/           # TF、调试与通用工具
│   ├── package.json
│   └── vite.config.js
├── workspaces/
├── .env
├── config/                    # ros1.env / ros2.env
├── Dockerfile
└── start.sh
```

## 开发与验证

前端检查：

```bash
cd frontend
npm test
npm run lint:check
npm run build
```

后端基础检查：

```bash
cd backend
uv run pytest -q
uv run flake8 app
uv run python -m compileall -q app
```

当前后端测试覆盖 `.cloudtrace` 原子保存、备份、安全会话、路径校验、RTSP
地址策略、消息大小限制、WebSocket 慢客户端与 publisher 所有权，以及
`start.sh` 的基础命令行为。ROS2 订阅、TF 和发布链路仍需在真实 ROS2
环境中做集成验证。

### 独立版本发布

- 前端版本唯一来源是 `frontend/package.json`，锁文件由发布脚本同步。
- 后端版本唯一来源是 `backend/management/pyproject.toml`，锁文件由发布脚本同步。
- `./release.sh frontend <version>` 只运行前端检查，并创建 `frontend-v<version>` 标签。
- `./release.sh backend <version>` 只运行后端检查，并创建 `backend-v<version>` 标签。
- 默认只在本地创建提交和标签；显式传入 `--push` 才会推送。

## Docker 状态

目前使用本地启动脚本，不提供 Docker 配置。

## 常见问题

### 前端看不到远端话题

先在运行后端的终端确认：

```bash
ros2 topic list -t
echo "${ROS_DOMAIN_ID:-0}"
echo "${ROS_LOCALHOST_ONLY:-0}"
```

远端设备需要使用相同 Domain ID，且网络多播、防火墙和 DDS 配置允许互相发现。

### 后端找不到 rclpy

重新执行 `./start.sh sync`，并确认脚本加载了正确的 ROS2 安装和工作空间。虚拟环境必须使用 `--system-site-packages` 创建。

### 端口已被占用

修改 `.env` 中的 `WEB_PORT`。内部 `8000` 和 `8082` 如果被占用，请先处理端口冲突。

### 配置未按预期恢复

检查启动终端输出（启用日志时检查 `logs/` 中对应启动目录）、浏览器控制台以及配置文件中的 `version`、`fixedFrame`、`displays` 等字段。读取失败时前端会保留当前状态，不会用损坏配置覆盖界面。
