# 可选地理数据服务

Outdoor Route Studio v3.2.0 支持一个独立运行的 Fastify API。它负责公共水系和营地天气查询。项目编辑、地图交互、轨迹文件、标注、图片和项目备份仍由浏览器管理。默认直接查询现有数据源，只有配置增强地址后才走此服务。

## 本地启动

在项目根目录执行以下命令，需 Node.js 24 和 npm。

```bash
npm ci
npm run api:dev
```

服务默认监听 `127.0.0.1:8787`，可以访问 `http://127.0.0.1:8787/healthz` 确认进程可用。另一个终端运行 `npm run dev`，在浏览器打开：

```text
http://127.0.0.1:5173/?geo-api=http://127.0.0.1:8787
```

打开地图图层面板，使用“检测”确认增强服务状态。之后按原有水系分组加载及营地天气流程操作即可。去掉 `geo-api` 参数即可回到直连数据源模式。如果 Web 版使用了构建时默认地址，可以通过空参数 `?geo-api=` 禁用该配置。

## 自托管配置

| 环境变量 | 默认值 | 用途 |
| --- | --- | --- |
| `ORS_API_HOST` | `127.0.0.1` | 服务监听地址 |
| `ORS_API_PORT` | `8787` | 服务端口 |
| `ORS_API_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | 逗号分隔的允许跨域来源 |
| `VITE_GEO_API_BASE` | 空 | 公开的前端 API 地址，构建时可选 |

线上环境示例。在反向代理中启用 HTTPS 并配置站点的真实 origin。

```bash
ORS_API_ORIGINS=https://trails.example.org npm run api:dev
VITE_GEO_API_BASE=https://geo.example.org npm run build:web
```

GitHub Pages 部署 `dist-web/`，API 需要单独运行的 Node.js 进程。默认只绑定本机，部署到公网时可由受控 HTTPS 反向代理转发。CORS 使用明确设置的来源，并非服务器身份认证。该服务仅处理有界公共地理查询。单 HTML 的文件来源通常为 `null`，若希望从便携版使用自己运行的本地 API，将 `null` 显式加入允许来源，并在文件 URL 上设置 `?geo-api=http://127.0.0.1:8787`。浏览器本地网络访问策略仍可能影响连接。

## 接口

| 方法与路径 | 入参 | 返回 |
| --- | --- | --- |
| `GET /healthz` | 无 | 进程健康状态 |
| `GET /api/v1/capabilities` | 无 | 契约版本、数据能力与查询预算 |
| `POST /api/v1/geo/waterways/query` | `bounds` 坐标框数组、可选 `refresh` | 规范化范围、OSM 数据、来源及获取时间 |
| `GET /api/v1/weather/forecast` | `lat`、`lng`、可选 `elevationM`、`refresh` | 标准化营地预报 |

例如查询一个小水系区域。实际查询将访问公共 Overpass 服务。

```bash
curl -X POST http://127.0.0.1:8787/api/v1/geo/waterways/query \
  -H 'Content-Type: application/json' \
  -d '{"bounds":[[29.70,99.60,29.78,99.68]],"refresh":false}'
```

服务只接受坐标参数，水系请求由服务端固定构造。每个查询至多 16 个小坐标框，单框各轴跨度最多 0.25°，返回最多 3,000 段水系和 4 MB 内容。天气坐标、海拔及查询字段也经过校验。客户端不会传输轨迹文件、名称、标注内容或图像。服务器默认不记录请求体或私人坐标。

同范围重复查询会合并并复用内存缓存，水系缓存保留 24 小时、最多 32 条、24 MB，天气保留 30 分钟、最多 64 条、8 MB。各类最多同时处理 4 个上游请求；每个客户端每分钟最多 30 个路由请求。手动刷新可请求更新共享缓存，失败时原来的缓存仍可供之后读取。水系和天气上游超时分别为 20 秒与 12 秒。上游、并发或限流失败使用标准 JSON 错误码和 400、413、429、503、504 状态。服务重启后内存缓存重新建立，浏览器 IndexedDB 水系缓存可继续使用。

## 测试和回退

```bash
npm run test:affected -- server/app.ts src/adapters/geo-api.ts
npm run test:full
```

Fastify 单元测试通过注入模拟上游，覆盖同范围并发、刷新、响应与输入限制、CORS、限流、超时、无结果及缓存。发布流程会启动本机 Fastify 测试服务，使用 Chrome 真实访问增强模式并验证关闭服务后的界面状态。所有外部网络响应在这些测试中均由夹具提供。真实 Overpass 与 Open-Meteo 的响应速度及可用性随运行环境变化。

服务不可用时，界面将显示具体状态。已有项目、已下载水系和文件导入路径可以继续使用。恢复服务后可重复检测及刷新。可选 API 不包含项目上传、账号、同步、区域离线包和 PostGIS 服务。后续区域数据能力属于阶段 8。
