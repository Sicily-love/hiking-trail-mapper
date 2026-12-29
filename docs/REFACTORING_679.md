# 阶段 6、7、9 重构与发布验收

版本 v3.2.0。延续 [阶段 0–5](REFACTORING_PROGRESS.md) 的本地优先架构，完成地图引擎原型、可选地理服务及本地发布交付。阶段 8 的区域数据加工、PMTiles 和离线区域包仍待实施。

## 阶段 6 · MapLibre 地图引擎原型

新增共享的 [MapRenderer 契约](../src/features/map/renderer.ts)，包含地图场景、轨迹、水系、标注、临时覆盖物、坐标投影、视角、尺寸与导出。Leaflet 轨迹渲染器实现抽取的 TrackMapRenderer；独立原型具有两种引擎的场景实现。核心轨迹计算和布局算法由两种引擎共享。

原型支持以下操作。

- 切换 MapLibre / Leaflet。WebGL 初始化失败时自动回退到 Leaflet。
- 载入 KML、完整项目归档、原始 OSM 水系 JSON，或合成测试样本。用户导入在验证页内独立使用。
- 叠加卫星栅格与矢量水系，显示间歇性水道、河流水系名称并调节透明度。
- 沿轨迹海拔 / Day 着色，预览指定 Day 和已导入下撤方案；标注使用共用标签碰撞规则。
- 拖动 A/B 测距端点吸附到轨迹，使用同一测距计算，按投影坐标绘制并导出 PNG，支持桌面鼠标与手机触屏。

[MapLibre 实现](../src/map-preview/maplibre.ts) 使用 GeoJSON sources、稳定 feature ID 与 `updateData` 差量修改。标签为本地字体 DOM 层，便携原型无远程字形或脚本依赖。卫星图片仅在开启底图时访问 Esri。独立构建把两个地图引擎及其依赖内联至 [map-preview.html](../dist-preview/map-preview.html)，约 1.41 MB。Web 版由“帮助 → 地图引擎验证”打开，并将该验证页纳入应用壳的离线缓存。主便携版仍为独立单文件，约 989 KB。

### 实测比较

本机 Chrome WebGL 2.0，ANGLE Metal Renderer Apple M4 Pro 硬件加速。使用同一合成夹具 12 条路线、216,000 点，显示预算 60,000 点。两次绘制帧等待用于记录交互耗时，记录 JS 堆作内存参考。以下为 v3.2.0 完整发布检查的观测值。

| 指标 | MapLibre | Leaflet |
| --- | ---: | ---: |
| 初始地图就绪及建模 | 114.2 ms | 21.6 ms |
| 21.6 万点装载及等待两帧 | 95.9 ms | 86.0 ms |
| Day 着色切换及等待两帧 | 68.3 ms | 41.0 ms |
| Day 渲染模型计算 | 47.0 ms | 37.6 ms |
| 稳定 JS 堆 | 33.9 MiB | 37.1 MiB |
| 显示点数 | 60,000 | 60,000 |

第一次冷启动阶段 MapLibre 初始化曾观测到约 1.6 s，后续运行约 0.1 s。JS 堆观测不包含 GPU 显存，当前测试也没有直接采集 GPU 使用率或功耗。结论为主编辑工作台继续使用 Leaflet，MapLibre 作为独立可体验和验证的原型。主编辑工作台的完整命令及各种编辑会话仍需进一步迁移适配，在相同工作台上重新测量后再评估默认引擎。

21 项真实浏览器检查验证两种引擎的文件/HTTP 启动、坐标往返、标签、轨迹端点定位、鼠标及触屏拖动、同规模渲染、模拟卫星瓦片、PNG 导出和 390 px 布局。卫星测试用本地生成的栅格图模拟实际服务响应；外部地理服务在线可用性需要在部署环境评估。

MapLibre 实现参考 [GeoJSONSource API](https://maplibre.org/maplibre-gl-js/docs/API/classes/GeoJSONSource/)、[RasterTileSource API](https://maplibre.org/maplibre-gl-js/docs/API/classes/RasterTileSource/)、[Marker API](https://maplibre.org/maplibre-gl-js/docs/API/classes/Marker/)。

## 阶段 7 · 可选 Fastify 在线增强

建立共享 [请求及响应契约](../src/features/geo/contracts.ts)、[Fastify 服务](../server/app.ts)、[有界请求缓存](../server/query-cache.ts) 以及 [前端 provider](../src/adapters/geo-api.ts)。服务提供 capabilities、healthz、水系查询、营地天气预报。包括坐标与输入限制、响应大小限制、并发合并、TTL 容量淘汰、上游超时、接口限流和明确错误码。服务端不记录项目文件、轨迹名称或私人坐标。

前端配置公开基地址后使用 API；未配置时直接访问已有 provider。地图图层“检测”可以查看增强服务是否可用。超时、限流、无覆盖、服务不可用均有明确 UI 反馈，已有浏览器水系缓存继续使用。天气与水系请求仍按用户操作触发。

新增的 API 使用内存缓存，由独立 Node.js 进程运行。启动、配置、接口参数和回退方式见 [自托管地理 API 指南](GEO_API.md)。测试覆盖模拟输入及响应，包括真实 Fastify inject 与 4 项 Chrome 浏览器流程，验证实际跨域连接、加载分组水系、服务停止和恢复静态模式。

服务实现参考 [Fastify Validation and Serialization](https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/)。本轮测试使用可控模拟外部响应，未建立公网生产 API。没有调用区域数据目录、PostGIS 或 PMTiles。

## 阶段 9 · v3.2.0 发布交付

使用项目版本脚本同步 `version.ts`、package/lock、双语 CHANGELOG、README 及便携 HTML。发布生成物与源文件 SHA-256 验证一致。`dist-web/` 保留主工作台及独立地图原型；`dist-preview/` 提供便携原型。保留现有旧归档和 IndexedDB v1 数据迁移机制。主版本只有用户显式启用测试参数时提供测试观察接口，原型也只有 `preview-test` 参数存在时提供测试工具。现有测试仍使用的兼容读取入口继续保留。

最终 `npm run test:full` 的七个检查阶段均通过。

| 验收项 | 结果 |
| --- | --- |
| TypeScript、Svelte 与单元套件 | 通过，0 TypeScript/Svelte 错误，0 Svelte 警告 |
| 发布元数据及生成物 | 通过，版本 v3.2.0 |
| 静态检查 | 54/54 |
| 主工作台 Chrome | 202/202 |
| 21.6 万点大项目 | 16/16 |
| MapLibre / Leaflet 原型 | 21/21 |
| Fastify 前端联调 | 4/4 |
| 主工作台端到端 | 75/75 |
| 便携、Web/PWA 离线 | 通过 |
| 桌面和移动端视觉回归 | 通过 |

主工作台同一大项目夹具首次渲染 144.6 ms、重复渲染 743.8 ms、复位 66.7 ms、归档往返 331.3 ms、本地存储往返 246.2 ms。性能门槛全部通过，与阶段 0–5 的单次观测相比，存储耗时变化较大，仍需多次测量才能得出稳定结论。

日常局部改动继续使用 `npm run test:affected -- <相关文件>`；本轮因涉及跨层和正式版本交付，执行完整发布检查。可运行的文件已经生成在本地，尚未远程部署，也尚未推送 Git 代码。

### 本地回退路径

- 正常编辑直接打开根目录 [hiking-trail-mapper.html](../hiking-trail-mapper.html)，使用经回归测试的 Leaflet 工作台。
- 在地图原型中选择 Leaflet，便可在相同夹具上继续验证；主工作台数据由其原始保存机制维护。
- 移除增强 API 地址或使用 `?geo-api=` 恢复直接查询模式。数据库或浏览器存储位置变化前可导出 v2 项目备份，在兼容版本中恢复。
- 若后续需要发布阶段 8，从当前 GeoDataProvider 与 MapRenderer 接口扩展区域资源，不必调整现有项目归档格式。
