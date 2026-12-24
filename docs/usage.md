# RVizWeb 使用与开发指南

[返回项目首页](../README.md)

本文保留完整功能、配置、部署、排障与开发说明。下列命令默认从项目根目录执行，除非示例中明确切换目录。

## 目录

- [功能](#功能)
- [话题读取](#话题读取)
- [配置文件](#配置文件)
- [启动](#启动)
- [常见问题](#常见问题)
- [验证](#验证)
- [目录结构](#目录结构)
- [开发说明](#开发说明)
- [后续计划](#后续计划)

## 功能

- RViz 风格 Displays：
  - 从当前 ROS2 图读取话题并添加显示项。
  - 用眼睛图标控制显示/隐藏。
  - 支持添加、删除和修改话题；已添加 Display 的消息类型自动跟随 ROS2 话题，不单独编辑。
  - Add 弹窗支持 `By topic` 和 `By display type`；类型列表只包含当前 ROS2 图中确实存在话题的类型。
  - 隐藏或删除 Display 时同步清理消息缓存，TF 更新不会重新创建已隐藏对象。
  - 每个 Display 可保存独立配置。
- 3D 可视化：
  - `sensor_msgs/msg/PointCloud2`
  - `sensor_msgs/msg/LaserScan`
  - `nav_msgs/msg/Odometry`
  - `nav_msgs/msg/Path`
  - `visualization_msgs/msg/Marker`
  - `visualization_msgs/msg/MarkerArray`
  - `nav_msgs/msg/OccupancyGrid`
  - 自动订阅 `/tf` 和 `/tf_static`，将显示数据转换到选定的 Fixed Frame。
  - 找不到 TF 链时隐藏错误坐标的数据，并在对应 Display 显示原因。
- RViz 风格工具与相机：
  - 顶部工具栏提供移动相机、选择、聚焦、2D 位姿估计和 2D 目标。
  - Orbit 操作为左键旋转、中键平移、右键拖动或滚轮缩放。
  - 快捷键为 `M` 移动、`S` 选择、`F` 聚焦、`P` 2D 位姿、`G` 2D 目标、`Esc` 取消。
  - 选中对象后显示青色包围框；俯视预设使用正交相机。
  - 工具栏支持将当前 3D 画布截图为 PNG。
  - 支持以 30 FPS 录制 3D 画布，再次点击结束并下载 WebM；根据浏览器能力选择 VP9、VP8 或普通 WebM。
  - RTSP 工具按钮采用与系统状态框相同的配置浮层交互；点击按钮只展开地址输入和连接状态，不直接创建视频窗口。
  - 后端 FFmpeg 成功探测到首帧后，才在已保存位置显示无标题、无边框的实时视频；连接失败、超时或没有视频轨道时仅显示系统错误消息。
  - 播放时可直接拖动画面移动位置；左上角用于缩放，右上角用于关闭，左下角用于重连，右下角用于设置，悬浮时显示控件。
  - 后端使用 FFmpeg 将 RTSP 转为浏览器可显示的 MJPEG，播放 URL 只包含短期会话 ID；短暂卡顿会自动重连并保留最后一帧。
- 点云与路径样式：
  - PointCloud2 支持按话题选择 `Points` 或 `Boxes` 渲染，并分别设置 `Point Size` 或 `Box Size`。
  - 每个 PointCloud2 Display 可独立启用“稀疏显示”，设置每 2–32 个点保留 1 个点；该选项随 `.rvizweb` 配置保存。
  - 稀疏显示发生在前端 Worker 解码阶段，不改变原始点云字段和二进制传输，因此不会增加网络开销，也不会影响其他客户端。
  - `Boxes` 使用实例化立方体渲染，适合占用体素地图；`Points` 适合高频、大规模实时点云。
  - Path 支持按话题设置线宽和颜色。
  - Marker/MarkerArray 按 `(ns,id)` 更新，支持 `DELETE`、`DELETEALL`、生命周期以及常用几何类型；未知类型会显示错误，不会伪装成其他几何体。
  - MarkerArray 支持颜色覆盖和透明度设置；颜色留空时使用消息自身颜色。
- 无人机位姿：
  - 在 Displays 的 `Global Options` 中选择 odom 话题；右侧位姿信息面板只展示当前来源和位姿数值。
  - 内置无人机模型默认隐藏；选择 odom 后可启用“无人机模型”，并随 `.rvizweb` 配置保存。
  - 可独立开关轨迹显示并设置保留 10–100 个轨迹点。
  - 关闭内置模型不影响 Marker 或 MarkerArray 中的自定义机器人模型。
  - 当前 odom 订阅会被保护，避免 Displays 隐藏同名话题后无人机模型停止跟随。
- 期望目标：
  - 在位置信息下方输入目标 `Topic`、`X/Y/Z`。
  - `展示` 只在点云视图中预览目标。
  - `发布` 才向配置的话题发布 `geometry_msgs/msg/PoseStamped`。
  - 默认方向为 `+X`。
  - 发布状态实时读取当前 WebSocket 连接，不会因组件初始化时的旧状态误报未连接。
- 布局与视图：
  - 右侧面板支持手动拖拽高度。
  - Displays 的 `Global Options` 和每个显示项均可独立展开或收起。
  - 原“3D控制”面板已移除，位姿和轨迹选项统一归入 `Global Options`。
  - 点云视图和右侧功能区比例可保存。
  - 3D 画布会跟随分栏和底部 Dock 尺寸实时调整，避免拖拽后留下空白区域。
  - 网格、坐标轴、视角预设和相机状态可保存。
- 数据图表：
  - 以 3D 视图下方的可调高度 Dock 显示，启动时默认收起。
  - 从当前 ROS2 图中选择 Topic 的数值字段，支持多曲线显隐和删除。
  - 支持 10 秒到 10 分钟时间范围、滚轮缩放、拖动查看历史和回到实时。
  - 暂停只冻结画面，后台仍继续缓存数据。
  - X 轴显示相对时间：短窗口使用秒，1 分钟及以上自动切换为分钟。

> 地图文件设置入口当前暂时隐藏。`nav_msgs/msg/OccupancyGrid` 的底层显示与原有配置字段仍保留，便于后续恢复。

## 话题读取

Displays 添加话题时由原生 C++ 后端读取当前 ROS 1 / ROS 2 图。前端 Add 面板和 Topic 下拉框打开时会刷新话题列表，也可以手动点击 `Refresh`。

因此话题来源是当前 ROS 系统和 `.rvizweb` 配置文件，不来自 `.env` 或前端硬编码默认值。

## 配置文件

配置文件保存在：

```text
rvizweb_configs/*.rvizweb
```

通用配置为：

```text
rvizweb_configs/default.rvizweb
```

网页上的话题、坐标系、视角和布局保存在 `.rvizweb`，不写入 `.env`。浏览器优先恢复最近一次成功加载或保存的工作区；首次打开或找不到它时，读取 `.env` 的 `RVIZWEB_CONFIG`，默认为 `default.rvizweb`。该文件必须存在于 `rvizweb_configs/`。

保存配置采用同目录临时文件原子替换，覆盖和删除前的副本保存在 `rvizweb_configs/backups/`。后端会校验配置版本、结构、文件名和大小；读取旧配置时会自动迁移历史字段、移除已废弃的 3D 控制面板布局字段，并在修改前创建备份。无法识别的旧顶层字段会保存在 `extensions.legacy`，配置读取失败时前端保持当前状态不变。

右上角系统状态会显示当前加载的 `.rvizweb` 文件名、是否存在未保存修改以及配置文件的最近保存时间。设置、Displays、布局和相机视角变化都会更新该状态；保存或重新读取成功后恢复为“已保存”。

设置面板支持：

- 保存当前前端状态为 `.rvizweb`
- 读取已有配置
- 删除配置
- 切换深色或浅色主题，并随配置保存
- 自动兼容用户输入的 `.rviz` 后缀并保存为 `.rvizweb`

配置文件主要包含：

- `fixedFrame`
- `followFrame`（可选；相机跟随该 TF frame 的平移，视角不随姿态旋转）
- `scene.showGrid`
- `scene.showAxes`
- `scene.viewPreset`
- `scene.camera`
- `layout.sceneWidth`
- `layout.panelHeights`
- `layout.collapsedPanels`
- `appearance.theme`
- `video.sourceUrl`
- `video.visible`
- `video.layout.x/y/width/height`
- `goal.topic`
- `goal.x/y/z`
- `position.odomTopic`
- `position.showRobotModel`
- `position.showTrajectory`
- `position.trajectoryLength`
- `laser`
- `map`
- `displays`
- `extensions`（第三方扩展的命名空间）

配置结构采用严格版本化校验。RTSP 用户名、密码和查询令牌不会写入
`video.sourceUrl`；含凭据的地址仅在当前浏览器页面生命周期内使用。

后端配置 API：

```text
GET    /api/v1/configs
GET    /api/v1/configs/{name}
POST   /api/v1/configs/{name}
DELETE /api/v1/configs/{name}
```

RTSP 视频 API：

```text
GET    /api/v1/video/status
POST   /api/v1/video/sessions
GET    /api/v1/video/stream/{session_id}
DELETE /api/v1/video/sessions/{session_id}
```

## 启动

### 运行环境

以下准备工作只需在运行 RVizWeb 的 Linux 设备上完成，其他电脑用浏览器访问即可。

- 安装 ROS 1 或 ROS 2 及对应的 [C++ 依赖](../backend/README.md#构建)，只需准备其中一套。ROS 1 还需能连接到运行中的 Master。
- 准备 Python 3.10–3.12、`curl`、`tar`、`xz`、`ss` 和 `setsid`。管理服务使用独立的 Python 环境。
- `./start.sh sync` 检查 Node.js 和 npm，必要时下载到项目缓存。缺少 uv 或 FFmpeg 时，脚本会尝试安装，安装系统软件包可能需要管理员权限。

### 第一次使用

```bash
./start.sh init          # 输入 1 或 2；只生成配置，不安装或启动
# 核对根目录的 .env
./start.sh sync          # 安装依赖并完成构建与测试
./start.sh               # 平时只需这一步
```

没有 `.env` 时，直接执行 `./start.sh` 或 `./start.sh sync` 也会先询问。自动部署可在空目录配置阶段执行 `./start.sh init ros1` 或 `./start.sh init ros2`，不需要输入。已有 `.env` 时，正常启动和同步不会重写；仅显式运行 `init` 并输入 `y`，才会备份为 `.env.backup-*` 后替换。切换环境时先停止服务，在未加载另一套 ROS 的终端重新同步并启动。旧字段不做迁移。

### 设备配置：只编辑 .env

- **ROS 1**：[模板](../config/ros1.env)默认使用 Noetic。填写 `ROS_MASTER_URI`；远程通信时还要指定本机可达的 `ROS_IP` 或 `ROS_HOSTNAME`，二选一。
- **ROS 2**：[模板](../config/ros2.env)默认使用 Humble。修改 `ROS_DOMAIN_ID` 与机器人一致。
- **切换环境**：使用 `./start.sh init` 重新选择。不要同时填写两种 ROS 的网络参数；如果参数与 setup 实际加载的 ROS 不一致，脚本将停止并提示检查路径。
- **工作空间**：`ROS_SETUP_PATHS` 从左到右先加载系统再加载同一发行版的工作空间。例如 `ROS_SETUP_PATHS="/opt/ros/humble/setup.bash /home/ubuntu/ws/install/setup.bash"`。ROS 1 工作空间一般使用 `devel/setup.bash`。只能填可信路径，不支持空格路径、变量展开或命令替换。
- **网页**：`WEB_ACCESS=lan` 允许回环及私网来源（10/8、172.16/12、192.168/16），`local` 只监听本机。访问 `http://设备IP:3000/`；端口由 `WEB_PORT` 设置。开发模式 `./start.sh dev` 仅本机。浏览器自动通过同源代理连接；8000 和 8082 是内部回环端口，不对外开放。
- **ROS 发布**：`ROS_PUBLISH_TOPIC_ALLOWLIST=` 为空或缺失时只读。如需发布，请仅填需要的绝对话题名，例如 `/goal_pose,/initialpose`，用逗号分隔。按钮是否可用还取决于支持的消息类型。所有允许访问的客户端共用同一发布范围。

ROS 只读不限制工作区保存、删除或相机连接。没有账户鉴权，仅在可信网络使用，不要将网页端口映射到公网或通过不受控的代理转发。按 `Ctrl+C` 停止服务。修改 `.env` 后重新启动，变量一行一项，注释单独成行，未知或重复字段会报错。

### 按需追加的进阶参数

| 参数 | 用途 |
| --- | --- |
| `LOG_ENABLED=true` | 默认关闭。启用后在 `logs/` 按启动时间保存各服务的日志 |
| `ROS_SUBSCRIBE_TOPIC_ALLOWLIST` | 默认 `*`；逗号分隔的 glob，空值禁止全部订阅 |
| `ROS1_AUTOSTART_MASTER=true` | 只允许启动回环地址上的 Master，需额外依赖，见 [ROS 1 指南](ros1-testing.md) |
| `ROS_LOCALHOST_ONLY=1`、`RMW_IMPLEMENTATION` | ROS 2 的 DDS 隔离和中间件选择，与网页访问范围无关 |
| `RVIZWEB_POINTCLOUD_TOPICS`、`RVIZWEB_POINTCLOUD_MAX_HZ`、`RVIZWEB_POINTCLOUD_VOXEL_SIZE`、`RVIZWEB_POINTCLOUD_CROP` | [点云限频、降采样和裁剪](backend-v2-stage5.md)，默认不处理 |

仅安装时需要的下载源不写在 `.env`。可在当前终端为 `./start.sh sync` 设置 `NODE_DOWNLOAD_URLS`（空格分隔的 HTTPS 源）、`NPM_CONFIG_REGISTRY` 或 `RVIZWEB_UV_INSTALL_INDEX`（仅在缺少 uv 时通过 pip 安装 uv）。

### RTSP 相机


点击点云视图工具栏中的相机监视器按钮后，会在按钮下方展开连接配置浮层。输入地址并连接，例如：

```text
rtsp://192.168.1.66:8554/1
```

点击“保存”时，浮窗位置、大小和不含凭据的 RTSP 地址会写入当前
`.rvizweb` 配置。地址中的用户名、密码、查询参数和片段只保留在当前页面内；
刷新页面后需要重新输入，后端也会拒绝把这些内容写入配置文件。

“连接”会先等待后端取得有效视频首帧。只有探测成功才显示视频窗口；失败或无画面时不会创建空白窗口，而是通过页面系统消息报告具体错误。

局域网相机可以直接连接。后端解析域名并固定已通过校验的 IP，禁止回环、链路本地、组播和保留地址。转码参数、超时、并发和文件大小限制属于服务内部设置，不从 `.env` 读取。

## 常见问题

### 文件监听数量不足

仅开发模式可能遇到此问题。如果 `./start.sh dev` 启动时报：

```text
OS file watch limit reached
ENOSPC: System limit for number of file watchers reached
```

可以临时增大系统监听数量：

```bash
sudo sysctl fs.inotify.max_user_watches=524288
sudo sysctl fs.inotify.max_user_instances=1024
```

`./start.sh dev` 默认使用轮询。正常的 `./start.sh` 不监听源码文件。

### Displays 没有话题

先确认 ROS2 环境中能看到话题：

```bash
ros2 topic list -t
```

如果命令行有话题但前端没有，检查后端是否 source 了正确的 ROS2 workspace，并重启后端。

### 修改配置后没有生效

保存配置前会捕获当前视角、布局比例和面板高度。读取配置后会恢复 Fixed Frame、Displays、视图、网格、坐标轴、目标点、odom 话题和布局。

### 截图或录像没有下载

截图和录像使用浏览器下载能力，请确认站点具有下载权限。录像依赖 `MediaRecorder` 和 `canvas.captureStream()`，推荐使用当前版本的 Chrome、Edge 或 Firefox。录像统一使用 WebM 格式，不包含工具栏和右侧面板。

### RTSP 视频无法连接

先在运行后端的机器上确认 FFmpeg 可用，并能直接读取相机：

```bash
ffmpeg -rtsp_transport tcp -i 'rtsp://<相机地址>/<路径>' -t 3 -f null -
```

浏览器不直接访问相机，真正连接 RTSP 的是后端进程，因此后端机器必须能访问相机所在网络。请仅在可信网络中开放网络流转码接口。

## 验证

前端构建：

```bash
cd frontend
npm run build
```

前端静态检查：

```bash
cd frontend
npm run lint:check
```

后端测试与静态检查：

```bash
cd backend/management
uv run pytest -q
uv run flake8 app
uv run python -m compileall -q app
```

前端单元测试（当前覆盖 TF、配置状态、RTSP 脱敏、视频帧与后端 URL）：

```bash
cd frontend
npm test
```

前端和后端使用独立语义化版本。前端版本来自 `frontend/package.json`，
C++ 后端版本来自 `backend/VERSION`，管理服务版本来自 `backend/management/pyproject.toml`。独立发布示例：

```bash
./release.sh frontend 1.4.0
./release.sh backend 2.0.0-dev.5
./release.sh management 1.4.0
```

发布标签分别为 `frontend-v1.4.0` 和 `backend-v2.0.0-dev.5`；管理服务使用 `management-v1.4.0`；加上 `--push` 才会推送分支和标签。

## 目录结构

```text
rviz-web/
├── backend/
│   ├── src/adapters/         # ROS1 / ROS2 原生实现与解码
│   ├── include/rvizweb/      # 公共接口与数据处理
│   ├── management/app/      # FastAPI 配置、视频与系统状态
│   ├── tests/               # C++ / ROS 集成测试
│   └── scripts/             # 构建与启动
├── frontend/                # Vue / Three.js
├── scripts/                 # 工具与独立模拟器
└── rvizweb_configs/          # 用户配置
```

## 开发说明

- 新增右侧面板：在 `MainLayout.vue` 接入组件，并把需要持久化的状态写入配置快照。
- 新增可视化类型：优先扩展 `Scene3D.vue` 的订阅和渲染逻辑，再在 Displays 中补充对应的配置项。
- 新增后端接口：放在 `backend/management/app/api/v1/`，前端统一通过 `frontend/src/services/api.js` 封装。
- 页面成功、提示、警告和错误消息统一通过 `frontend/src/composables/useSystemMessage.js` 展示；该入口统一控制显示时长、关闭按钮、重复消息抑制和后端错误解析。
- 配置项命名保持稳定，避免破坏已有 `.rvizweb` 文件。

## 后续计划

- 完善 ROS1 / ROS2 跨机器与长时间运行验证。
- 为 TF 增加严格的过去/未来外推错误状态，并继续覆盖 Display 生命周期。
- 增加 WebSocket 重连和真实 ROS2 图的自动化集成测试。
- 清理未引用的历史布局与示例组件，进一步降低维护成本。

