# CloudTrace 架构

[部署与配置](deployment.md) · [用户操作](usage.md) · [原生协议与限制](../backend/README.md)

## 数据流

```text
浏览器 → 网页入口（WEB_PORT，默认 3000）
  ├── /ws/v2/ros、/api/v2/ros/* → 127.0.0.1:8082 → C++ → ROS 1 或 ROS 2
  └── /api/v1/*、/health       → 127.0.0.1:8000 → FastAPI → 工作区、FFmpeg、系统状态
```

- `frontend/src/`：Vue 负责交互和工作区状态，Three.js 负责显示。页面只访问同源入口；代理和访问控制见 `frontend/server/` 和 `frontend/vite.config.js`。
- `backend/src/adapters/`：每次构建选用一种 ROS。协议与共享订阅在 `backend/include/cloudtrace/` 和 `backend/src/server.cpp`。控制发布必须显式授权；重连只恢复订阅，不重放指令。
- `backend/management/app/`：管理服务独立运行，不加载 ROS 消息。写工作区前校验结构和路径，原子替换文件；RTSP 凭据不得持久化。
- `config/`：两份初始化模板。设备参数仅从根目录 `.env` 加载，显示和布局保存在 `workspaces/*.cloudtrace`。

新增显示类型时，分别处理消息解码、图层生命周期和显示项配置；不要在 UI 上重复解码 ROS 数据。普通话题使用最新帧，增量点云保留有界历史。释放图层时应同时释放订阅、回调及绘制资源。

## 前端模块

- `components/layout/MainLayout.vue` 组合各面板，`composables/` 管理布局、显示项同步、视频会话和图表订阅。
- `components/scene/Scene3D.vue` 只负责组装场景、路由消息、渲染循环和组件生命周期。每个实例独立持有 Three 对象，不放进 Vue 深度响应式状态。
- `scene/core/` 管理视口、订阅、TF 与资源释放；`scene/layers/` 负责各类图层；`scene/tools/` 负责选择、导航、截屏和录制。
- 单帧点云由 Worker 解码，只保留待处理的最新一帧；增量点云逐帧追加到有界历史，切换固定坐标系后清空。退订时丢弃尚未完成的解码结果，TF 刷新不能让已移除的图层复现。

## 工具与运行时

`scripts/` 只放启动、安装和 ROS 环境所需的脚本。其余命令在仓库根目录执行：

| 目录 | 用途 |
| --- | --- |
| `tools/simulation/` | [无人机仿真](uav-simulator.md)和 [ROS 1 演示点云](ros1-testing.md) |
| `tools/mapping/` | [室内](indoor-mapping-replay.md)和[室外](outdoor-mapping-replay.md)数据转换、建图和回放 |
| `tools/benchmarks/` | [性能基准](../tools/benchmarks/README.md) |
| `tools/packaging/` | [部署检查、打包](deployment.md)、组件版本校验 |
| `tools/tests/` | 运行 `backend/management/.venv/bin/python -m pytest -q tools/tests` |

## 管理接口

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

前端单元测试：

```bash
cd frontend
npm test
```

### 浏览器组件回归

在 `frontend/` 下运行 `npm run test:components`。需要独立安装 Playwright 和 Chromium，可通过 `PLAYWRIGHT_MODULE` 指定本机 Playwright 模块路径，`CHROMIUM_PATH` 指定浏览器可执行文件。测试在内存中构建页面，在独立浏览器中挂载实际组件，用测试数据替代 ROS 和相机，不读写设备配置。完成后关闭测试浏览器。

### ROS 2 隔离回归

在装有 ROS 2 和模拟器依赖的测试机上，先加载 ROS 环境，按 [后端说明](../backend/README.md) 构建原生服务与测试程序，再从仓库根目录运行：

```bash
backend/management/.venv/bin/python backend/tests/stage5_smoke.py --duration 12
```

该测试仅在本机 DDS 域 197 运行，请先确保该域及端口 18752 空闲。默认在独立临时目录生成测试地图、轨迹和结果；可用 `--data-root local_data` 改测已有室外数据。测试域不要连接真实设备。

已运行 Gazebo 和只读网页服务时，可用 `node frontend/tests/gazeboSmoke.mjs 15 3000 ros2` 验证三客户端订阅与重连。需要 `/gazebo_test/odometry`、`/gazebo_test/lidar_points`、`/tf` 和 `/tf_static`。最多等待 30 秒收齐各话题，之后才开始计时。

## 发布

前端和后端使用独立语义化版本。前端版本来自 `frontend/package.json`，
C++ 后端版本来自 `backend/VERSION`，管理服务版本来自 `backend/management/pyproject.toml`。独立发布示例：

```bash
./release.sh frontend 1.4.0
./release.sh backend 2.0.0-dev.5
./release.sh management 1.4.0
```

发布标签分别为 `frontend-v1.4.0` 和 `backend-v2.0.0-dev.5`；管理服务使用 `management-v1.4.0`；加上 `--push` 才会推送分支和标签。
