# CloudTrace 使用指南

[首页](../README.md) · [安装与设备配置](deployment.md) · [工作区](#工作区) · [相机](#rtsp-相机) · [常见问题](#常见问题)

## 功能

- RViz 风格 Displays：
  - 从当前 ROS 图读取话题并添加显示项。
  - 每个话题对应一个显示项。选中显示项后用 `Duplicate` 把样式复制到另一个同类型话题；用眼睛图标控制显示/隐藏。
  - 支持添加、删除和修改话题；已添加 Display 的消息类型自动跟随 ROS 话题，不单独编辑。
  - Add 弹窗支持 `By topic` 和 `By display type`；类型列表只包含当前 ROS 图中确实存在话题的类型。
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
  - 在右侧展开 PointCloud2，选择“显示模式”。**单帧覆盖**适合完整地图或实时扫描，空帧会清除上一帧；可选 `Points` 或 `Boxes`，分别设置点或体素大小。
  - **增量累积**适合每次只发布新增点的地图。按接收顺序将每帧变换到 Fixed Frame 并追加，空帧保留历史。点云已经在 `world` 里时直接选择 `world`。没有所需 TF 的帧无法拼接。
  - ROS 2 增量模式会自动扩大接收队列。建议先启动点云发布端再开启增量累积，便于自动匹配可靠传输。若雷达仅支持 Best Effort，网络拥塞或突发发送时仍可能丢帧。
  - 增量模式只画点，不做去重。每个图层最多保留最近 4,194,304 个点。查看“已累积”或点击“清空”重建单层，`R` 清空所有点云。切换显示模式、固定坐标系或关闭图层也会清除该层历史。
  - 保存工作区会记住模式，不会保存已收到的点。回放前先选好话题和模式，再从包头播放。中途加入或掉线不会自动补发历史；需要完整地图时不要开启限频或稀疏显示。
  - **着色方式**默认“自动 · 原色优先”。有 RGB/RGBA 时保留原色（包括纯黑）；没有时按固定坐标系的 Z 高度着色。切换着色方式或色带会立即应用到已收到的点，不需要重新播放。
  - 看地形选“高度”，看回波差异选“反射强度”（`intensity` 或 `reflectivity`），区分多个图层可选“固定颜色”。没有强度字段时会提示并退回自动着色。高度和强度的色条标出自适应范围，超出色条的点仍保留。
  - “时间进度”只在增量模式下提供，按每批点的消息时间戳显示相对秒数；首批无时间戳时按非空批次从 0 编号，以“帧”标注。它表示当前已接收历史中的先后顺序，不是整个录包的播放百分比。
  - 色带可单独选择。自动模式下高度用 Turbo、强度用 Inferno、时间用 Viridis，也可选经典彩虹或灰度；所有图层配色随工作区保存。
  - 每个 PointCloud2 Display 可独立启用“稀疏显示”，设置每 2–32 个点保留 1 个点；该选项随 `.cloudtrace` 配置保存。
  - 稀疏显示发生在浏览器解码阶段，不改变原始点云字段和二进制传输，因此不会增加网络开销，也不会影响其他客户端。
  - `Boxes` 使用实例化立方体渲染，适合占用体素地图；`Points` 适合高频、大规模实时点云。
  - Path 支持按话题设置线宽和颜色。
  - Marker/MarkerArray 按 `(ns,id)` 更新，支持 `DELETE`、`DELETEALL`、生命周期以及常用几何类型；未知类型会显示错误，不会伪装成其他几何体。
  - MarkerArray 支持颜色覆盖和透明度设置；颜色留空时使用消息自身颜色。
- 飞控状态：
  - 在 Global Options 中选择模式和电池话题。ROS 1 MAVROS 通常为 `/mavros/state`（`mavros_msgs/State`）与 `/mavros/battery`（`sensor_msgs/BatteryState`），PX4 DDS 支持 `VehicleStatus` 和 `BatteryStatus`。未选择的话题不订阅。
  - 顶栏显示模式、解锁状态和电量。电量未知或飞控断开时不会当作零电量或已上锁。可在同一面板开关语音播报。
- 无人机位姿：
  - 在 Displays 的 `Global Options` 中选择 odom 话题；右侧位姿信息面板只展示当前来源和位姿数值。
  - 内置无人机模型默认隐藏；选择 odom 后可启用“无人机模型”，并随 `.cloudtrace` 配置保存。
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
  - 从当前 ROS 图中选择 Topic 的数值字段，支持多曲线显隐和删除。
  - 支持 10 秒到 10 分钟时间范围、滚轮缩放、拖动查看历史和回到实时。
  - 暂停时停止采样并保留已有曲线。收起图表会释放图表订阅，再次展开后恢复采样。
  - X 轴显示相对时间：短窗口使用秒，1 分钟及以上自动切换为分钟。

> 地图文件设置入口当前暂时隐藏。`nav_msgs/msg/OccupancyGrid` 的底层显示与原有配置字段仍保留，便于后续恢复。

## 话题读取

Displays 添加话题时由原生 C++ 后端读取当前 ROS 1 / ROS 2 图。前端 Add 面板和 Topic 下拉框打开时会刷新话题列表，也可以手动点击 `Refresh`。

因此话题来源是当前 ROS 系统和 `.cloudtrace` 配置文件，不来自 `.env` 或前端硬编码默认值。

## 工作区

在 **设置 → 工作区** 中输入名称，例如 `flight-01`，点击“保存”即可生成 `workspaces/flight-01.cloudtrace`。名称以英文字母或数字开头，可包含短横线和下划线，最长 85 个字符。只接受 `.cloudtrace` 后缀。

浏览器优先打开最近成功读取或保存的工作区。首次访问或最近的工作区不可用时，使用 `.env` 中的 `DEFAULT_WORKSPACE`，默认是 `default.cloudtrace`。启动文件必须存在，不能通过网页删除。设置中可切换工作区和主题；右上角系统状态显示当前文件、最近保存时间以及是否有未保存的修改。

文件是 UTF-8 JSON，只保存格式版本和配置，名称以文件名为准。未写出的选项采用默认值。下例在 `world` 坐标系中增量显示一张点云地图：

```json
{
  "version": 1,
  "config": {
    "fixedFrame": "world",
    "displays": [
      {
        "name": "/rolling_map_publisher/new_PC",
        "messageType": "sensor_msgs/msg/PointCloud2",
        "config": { "accumulate": true, "pointSize": 0.12 }
      }
    ]
  }
}
```

读取不会改写文件。保存采用同目录临时文件原子替换；覆盖和删除前的副本保存在 `workspaces/backups/`。无法读取的工作区不会替换当前视图。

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
- `displays`（各图层的话题、消息类型、可见性及样式）

配置结构采用严格版本化校验。RTSP 用户名、密码和查询令牌不会写入
`video.sourceUrl`；含凭据的地址仅在当前浏览器页面生命周期内使用。

## RTSP 相机

点击点云视图工具栏中的相机监视器按钮后，会在按钮下方展开连接配置浮层。输入地址并连接，例如：

```text
rtsp://192.168.1.66:8554/1
```

点击“保存”时，浮窗位置、大小和不含凭据的 RTSP 地址会写入当前
`.cloudtrace` 配置。地址中的用户名、密码、查询参数和片段只保留在当前页面内；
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

在部署设备上运行 `rostopic list`（ROS 1）或 `ros2 topic list -t`（ROS 2）。如果命令行有话题但网页没有，请检查[设备配置](deployment.md#设备配置只编辑-env)中的工作空间、Master 地址或 DDS 域、订阅白名单，重启后再刷新话题。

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
