# CloudTrace 部署指南

[首页](../README.md) · [使用指南](usage.md) · [架构与测试](architecture.md)

在仓库根目录执行下列命令。

## 运行环境

以下准备工作只需在运行 CloudTrace 的 Linux 设备上完成，其他电脑用浏览器访问即可。

- 安装 ROS 1 或 ROS 2 及对应的 [C++ 依赖](../backend/README.md#构建)，只需准备其中一套。ROS 1 还需能连接到运行中的 Master。
- 准备 Python 3.10–3.12、`curl`、`tar`、`xz`、`ss` 和 `setsid`。管理服务使用独立的 Python 环境。
- `./start.sh sync` 检查 Node.js 和 npm，必要时下载到项目缓存。缺少 uv 或 FFmpeg 时，脚本会尝试安装，安装系统软件包可能需要管理员权限。

## 第一次使用

```bash
./start.sh init          # 输入 1 或 2；只生成配置，不安装或启动
# 核对根目录的 .env
./start.sh sync          # 安装依赖并完成构建与测试
./start.sh               # 平时只需这一步
```

没有 `.env` 时，直接执行 `./start.sh` 或 `./start.sh sync` 也会先询问。自动部署可在空目录配置阶段执行 `./start.sh init ros1` 或 `./start.sh init ros2`，不需要输入。已有 `.env` 时，正常启动和同步不会重写；仅显式运行 `init` 并输入 `y`，才会备份为 `.env.backup-*` 后替换。切换环境时先停止服务，在未加载另一套 ROS 的终端重新同步并启动。旧字段不做迁移。

## 设备配置：只编辑 .env

- **ROS 1**：[模板](../config/ros1.env)默认使用 Noetic。填写 `ROS_MASTER_URI`；远程通信时还要指定本机可达的 `ROS_IP` 或 `ROS_HOSTNAME`，二选一。
- **ROS 2**：[模板](../config/ros2.env)默认使用 Humble。修改 `ROS_DOMAIN_ID` 与机器人一致。
- **切换环境**：使用 `./start.sh init` 重新选择。不要同时填写两种 ROS 的网络参数；如果参数与 setup 实际加载的 ROS 不一致，脚本将停止并提示检查路径。
- **工作空间**：`ROS_SETUP_PATHS` 从左到右先加载系统再加载同一发行版的工作空间。例如 `ROS_SETUP_PATHS="/opt/ros/humble/setup.bash /home/ubuntu/ws/install/setup.bash"`。ROS 1 工作空间一般使用 `devel/setup.bash`。只能填可信路径，不支持空格路径、变量展开或命令替换。
- **网页**：`WEB_ACCESS=lan` 允许回环及私网来源（10/8、172.16/12、192.168/16），`local` 只监听本机。访问 `http://设备IP:3000/`；端口由 `WEB_PORT` 设置。开发模式 `./start.sh dev` 仅本机。浏览器自动通过同源代理连接；8000 和 8082 是内部回环端口，不对外开放。
- **ROS 发布**：`ROS_PUBLISH_TOPIC_ALLOWLIST=` 为空或缺失时只读。如需发布，请仅填需要的绝对话题名，例如 `/goal_pose,/initialpose`，用逗号分隔。按钮是否可用还取决于支持的消息类型。所有允许访问的客户端共用同一发布范围。

ROS 只读不限制工作区保存、删除或相机连接。没有账户鉴权，仅在可信网络使用，不要将网页端口映射到公网或通过不受控的代理转发。按 `Ctrl+C` 停止服务。修改 `.env` 后重新启动，变量一行一项，注释单独成行，未知或重复字段会报错。

## 按需追加的进阶参数

| 参数 | 用途 |
| --- | --- |
| `LOG_ENABLED=true` | 默认关闭。启用后在 `logs/` 按启动时间保存各服务的日志 |
| `ROS_SUBSCRIBE_TOPIC_ALLOWLIST` | 默认 `*`；逗号分隔的 glob，空值禁止全部订阅 |
| `ROS1_AUTOSTART_MASTER=true` | 只允许启动回环地址上的 Master，需额外依赖，见 [ROS 1 指南](ros1-testing.md) |
| `ROS_LOCALHOST_ONLY=1`、`RMW_IMPLEMENTATION` | ROS 2 的 DDS 隔离和中间件选择，与网页访问范围无关 |
| `CLOUDTRACE_POINTCLOUD_TOPICS`、`CLOUDTRACE_POINTCLOUD_MAX_HZ`、`CLOUDTRACE_POINTCLOUD_VOXEL_SIZE`、`CLOUDTRACE_POINTCLOUD_CROP` | [点云限频、降采样和裁剪](#可选点云处理)，默认不处理 |

仅安装时需要的下载源不写在 `.env`。可在当前终端为 `./start.sh sync` 设置 `NODE_DOWNLOAD_URLS`（空格分隔的 HTTPS 源）、`NPM_CONFIG_REGISTRY` 或 `CLOUDTRACE_UV_INSTALL_INDEX`（仅在缺少 uv 时通过 pip 安装 uv）。

## 可选点云处理

默认关闭，原始点云字节、字段、行填充、大小端和时间戳保持原样。需要时在 `.env` 中设置并重新启动：

```dotenv
CLOUDTRACE_POINTCLOUD_TOPICS=/sim/uav/points
CLOUDTRACE_POINTCLOUD_MAX_HZ=5
CLOUDTRACE_POINTCLOUD_VOXEL_SIZE=0.15
CLOUDTRACE_POINTCLOUD_CROP=-20,-20,-5,20,20,10
```

- TOPICS：逗号分隔的 glob 模式；默认 `*`。仅匹配的话题使用这些设置，建议明确指定扫描话题，避免无意改变完整地图。
- MAX_HZ：0 关闭限频，范围 0–200；采用单调时钟，转换前跳过过密样本，不创建待处理队列。
- VOXEL_SIZE：0 关闭体素过滤，范围 0–100，单位与点云坐标一致（通常米）。每个体素保留第一个原始点，**不是求质心**。
- CROP：空值关闭裁剪；六个值是 xmin,ymin,zmin,xmax,ymax,zmax，边界包含在内。坐标属于该点云消息 frame，不执行 TF 转换或动态跟随机器人。
- 过滤保留选中点的整条记录，包括 intensity、rgb 和自定义字段；输出变为 height=1 的非组织点云，移除行填充，保留消息头。无效 XYZ 点被过滤。
- 过滤要求唯一的标量 FLOAT32/FLOAT64 XYZ，支持大小端；过滤输入最多 100 万点且受原有帧限制。不支持的格式明确报错，不悄悄输出错误坐标。
- 配置作用于进程，不支持各浏览器单独选择过滤参数。修改环境需要重启。

增量地图依赖连续的更新帧。希望保留完整历史时请勿限频；只想降低绘制压力时，可在浏览器打开单层的稀疏显示。

## 检查与升级

```bash
python3 tools/packaging/check-deployment.py --url http://127.0.0.1:3000 --middleware ros2
# ROS1 实例使用 --middleware ros1
```

该检查只读取页面和健康/能力接口，不发布控制。浏览器数据固定连接 `/ws/v2/ros`，配置和视频仍由 FastAPI 处理。

### 工作区

工作区保存在 `workspaces/*.cloudtrace`，只接受当前结构。文件名由路径决定，读取不会写盘。保存时原子替换，覆盖与删除前保留备份。

升级前停止当前进程并备份 `workspaces/` 与 `.env`。在新目录恢复工作区，运行 `./start.sh init`，按新模板填写设备参数；不兼容旧环境字段。默认只读，发布目标需明确设置 `ROS_PUBLISH_TOPIC_ALLOWLIST`。执行 `./start.sh sync` 后启动。

## 源码发布包

```bash
python3 tools/packaging/package-source.py 2.0.0-dev.4
cd dist
sha256sum -c cloudtrace-2.0.0-dev.4-source.tar.gz.sha256
tar -xzf cloudtrace-2.0.0-dev.4-source.tar.gz
```

打包命令不修改 Git、不创建 tag、不推送。相同目标文件已存在时拒绝覆盖；可用 `--output /其他目录` 创建另一个包。

包内包含前后端源码、锁文件、启动与安装脚本、默认配置和文本说明；不包含本机 `.env`、用户配置、依赖缓存、编译产物、数据集或 Docker 部署文件。包中 `MANIFEST.json` 记录源码哈希、Git 提交及工作区是否有未提交改动；压缩包另有 SHA-256 校验文件。它是源码包，目标机器仍需安装依赖并编译，不是离线二进制安装包。文档引用的历史大附件需在仓库中查看。

## 回退

保留上一版完整目录及升级前配置备份。停止新版，将备份复制回上一版目录，按上一版要求准备依赖并启动。回退以完整版本目录为单位，不新增 V1/V2 配置开关；不会自动重放任何控制命令。
