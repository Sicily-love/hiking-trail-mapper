<div align="center">

# Outdoor Route Studio

**徒步轨迹查看、测距和行程规划工具**

[English](README.en.md) · [在线使用](https://sicily-love.github.io/hiking-trail-mapper/) · [功能说明](docs/FEATURES.md)

![version](https://img.shields.io/badge/version-v3.2.0-blue)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6)
![license](https://img.shields.io/badge/license-MIT-green)

</div>

Outdoor Route Studio 用于查看和比较多条徒步轨迹，测量局部路段，规划每日行程，并管理标注点、下撤方案和轨迹拼接。项目可通过 GitHub Pages 使用，也提供能够直接打开的单 HTML 文件。

## 开始使用

### 在线版

打开 [GitHub Pages](https://sicily-love.github.io/hiking-trail-mapper/)。Android 和桌面 Chrome 可以将其安装为 PWA。安装后应用界面能够离线启动，但卫星底图仍需要网络。

### 单文件版

下载并打开 [`hiking-trail-mapper.html`](hiking-trail-mapper.html)。代码、样式和运行库已经内联，不需要安装 Node.js，也不需要启动本地服务器。

### 导入数据

点击“添加轨迹”，在导入区域选择或拖入文件：

| 文件 | 用途 |
|---|---|
| `.kml` | 导入一条或多条轨迹 |
| `.zip` / `.kml.zip` | 读取压缩包内的 KML 文件 |
| `.ors-project.json` | 通过“恢复完整项目”恢复轨迹、行程、标注和工作区设置 |

目前不直接解析 GPX 或 GeoJSON，请先将其转换为 KML。

## 功能

| 功能 | 说明 |
|---|---|
| 轨迹与分组 | 设置主轨迹，组织轨迹组，并控制多条轨迹的叠加显示 |
| 测距 | 选择和拖动 A/B 点，查看沿轨迹距离、爬升、下降和海拔剖面 |
| 行程规划 | 调整每日分段，统计距离、高差、最高/最低海拔和营地信息 |
| 标注点 | 记录类型、名称、说明和可选图片 |
| 营地天气 | 查看未来 7 日的每日、逐小时或 3 小时预报，重点显示雨雪与风况；支持 Windy / meteoblue 坐标入口 |
| 下撤方案 | 从主轨迹或同组其他轨迹选择路段，并关联一个或多个行程日 |
| 轨迹拼接 | 裁剪、反向、排序并拼接轨迹片段；断点不计入里程和高差 |
| 撤销与重做 | 撤销或恢复轨迹、分段、标注、下撤和拼接修改 |
| 导出 | 导出 KML、分组 ZIP、行程 Markdown 或完整项目备份 |

具体操作见 [功能说明](docs/FEATURES.md)。

## 离线与数据

- 轨迹、行程和工作区设置保存在当前浏览器的 IndexedDB 中。
- PWA 和单 HTML 可以离线运行应用及路线工具；未联网时无法加载卫星底图。
- 营地天气需要联网。预报按需获取并在内存中缓存 30 分钟；Windy 和 meteoblue 链接使用营地经纬度打开对应天气图。
- 小时预报使用营地当地时间。3 小时视图累计时段内降雨和降雪，风速、阵风与降水概率取小时最大值。
- 只有在查看营地天气时，对应营地的经纬度和海拔才会发送给 Open-Meteo。
- 应用没有用于上传轨迹的项目服务器。卫星底图仍会向地图服务商发起请求。
- 清理浏览器数据、切换浏览器或更换设备前，应先导出 `.ors-project.json` 完整项目备份。
- KML 和 ZIP 适合与其他地图软件交换路线，但不包含完整工作区状态。

## 本地开发

项目使用 Node.js 24、TypeScript 和 Vite。

```bash
git clone https://github.com/Sicily-love/hiking-trail-mapper.git
cd hiking-trail-mapper
npm ci
npm run dev
```

常用命令：

| 命令 | 用途 |
|---|---|
| `npm test` | 按当前改动运行轻量、对应测试 |
| `npm run typecheck` | 检查 TypeScript 与 Svelte |
| `npm run test:unit` | 运行 Node 单元测试 |
| `npm run build` | 生成 `dist/`、根目录单 HTML 和发布清单 |
| `npm run build:web` | 生成 `dist-web/` 中的 Web/PWA 版和带哈希的资源 |
| `npm run build:preview` | 构建独立 MapLibre / Leaflet 地图引擎验证页 |
| `npm run api:dev` | 启动可选本地 Fastify 地理 API |
| `npm run test:full` | 运行完整发布测试 |
| `npm run release:prepare` | 同步发布文件、完整测试并重新构建 `dist/` |

完整测试包含真实 Chrome 功能、大项目性能、PWA 离线启动、端到端流程和响应式视觉回归。运行要求见 [测试说明](docs/TESTING.md)。

Web 版可在“帮助 → 地图引擎验证”打开 MapLibre / Leaflet 对比页；自托管地理 API 的启动与参数见 [可选地理服务](docs/GEO_API.md)。主编辑工作台使用 Leaflet。

## 代码结构

`src/` 是应用源码，根目录 `index.html` 只负责加载 Vite 入口。`hiking-trail-mapper.html`、`dist/` 和 `dist-web/` 由构建生成。GitHub Pages 使用 `dist-web/` 部署 Web/PWA 版。

```text
src/
├── app/        启动、状态、命令和渲染调度
├── core/       不依赖 DOM 的计算与数据模型
├── features/   测距、分段、标注、行程、下撤等功能
├── adapters/   Leaflet、IndexedDB、文件、天气和浏览器接口
├── ui/         Svelte 组件、侧栏、面板和对话框
└── styles/     组件、布局和主题样式
```

模块职责和启动链路见 [架构说明](docs/ARCHITECTURE.md)。

## 文档

- [功能说明](docs/FEATURES.md)
- [架构说明](docs/ARCHITECTURE.md)
- [测试说明](docs/TESTING.md)
- [贡献指南](docs/CONTRIBUTING.md)
- [示例轨迹](examples/README.md)

## 版本

- 当前版本：v3.2.0
- 版本记录：[CHANGELOG.md](CHANGELOG.md)

## License

[MIT](LICENSE)
