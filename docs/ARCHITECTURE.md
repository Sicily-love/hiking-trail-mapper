# Outdoor Route Studio 架构

**[中文](ARCHITECTURE.md) · [English](ARCHITECTURE.en.md)**

## 当前基线

`v2.0.0` 只有一套应用源码：`src/`。根目录 `index.html` 是 Vite 小壳，`hiking-trail-mapper.html`、`dist/` 与 `dist-web/` 均由构建生成。生产启动链不再使用 raw import、`executeClassicScript()`、runtime composer 或 classic globals。

```text
index.html
  -> src/main.ts
  -> bootstrapOutdoorRouteStudio()
  -> mountWorkbenchShell()
  -> upgradeWorkbenchLayout()
  -> startStudioRuntime({ document, commands, dialogs })
```

第三方 Leaflet、PolylineDecorator 和 fflate 作为 Vite 模块图中的 side-effect import 加载。`src/app/runtime/studio.ts` 是普通 TypeScript 模块，不是字符串模板或第二套实现。

## 目录所有权

```text
src/
├── app/
│   ├── bootstrap.ts              启动与依赖装配
│   ├── version.ts                唯一版本真源
│   ├── state-store.ts            应用状态写入边界
│   ├── actions.ts                语义化 typed 状态动作
│   ├── selectors.ts              只读状态选择器
│   ├── project-store.ts          项目与轨迹数据写入边界
│   ├── project-actions.ts        语义化项目修改
│   ├── project-selectors.ts      只读项目查询
│   ├── command.ts                统一命令
│   ├── interactions/manager.ts   地图交互会话
│   ├── rendering/scheduler.ts    合帧与最后一次 fit
│   └── runtime/                  typed 服务上下文与启动胶水
│       ├── context.ts
│       ├── studio.ts             共享地图编排（约 1330 行）
│       └── test-inspector-owner.ts 只读测试观察面
├── core/                         无 DOM 的领域算法与 render model
├── features/                     垂直功能 controller 与数据
├── adapters/                     Leaflet、IndexedDB、文件、天气与浏览器副作用
├── ui/                           Workbench、dialog、sidebar/import owner 与 UI 组件
├── styles/                       布局、组件和主题
└── vendor/                       进入 Vite 模块图的浏览器依赖
```

## 边界规则

### Core

`core/` 只接收普通数据并返回确定性结果。距离、海拔、KML、测距、分段、统计、触摸策略、复位动画计划、抽稀、marker diff、revision 和版本化项目归档不依赖 DOM、Leaflet 或存储句柄。`project-archive.ts` 持有 schema 迁移链、输入预算和数据校验。

### App

`AppStateStore` 是工作区偏好状态的写入边界；`ProjectStore` 是项目、轨迹及其持久业务数据的写入边界。两者都产生带 revision 的 typed 事件。功能层通过 `AppStateActions` / `ProjectActions` 执行语义写入，通过 `AppStateSelectors` / `ProjectSelectors` 读取数据，不直接接触 raw store 或可写 project context。`CommandRegistry` 让顶部菜单、桌面侧栏、移动底栏和快捷键分发同一语义命令；`ProjectHistoryController` 基于轨迹字段差量和新增/删除实体实现有界撤销/重做，同时限制记录数与总字节，并在失败编辑后回滚。

`InteractionManager` 统一测距、分段、标注、下撤和 Day 预览的 `select -> preview -> dragging -> commit` 生命周期，并负责取消旧会话、timer、RAF 与异步回调。

`RenderScheduler` 合并地图、轨迹、marker、海拔、侧栏、分析面板和 fit 请求。连续复位只允许最后一个 epoch 提交。

### Features 与 Adapters

trail、storage、file import/export、project archive/history runtime、waypoint、measure、segment、itinerary、escape、stitch、elevation、waterways 和 localization 各自持有 typed controller、owner 或数据模块。项目归档与历史通知由 `features/project/runtime.ts` 编排；项目恢复的 input、状态文字和确认交互由 `ui/import/project-restore.ts` 持有。浏览器能力由 adapter 隔离：

- Leaflet adapter 接收 track/marker render model，并差异更新图层；
- elevation renderer 接收 Canvas context、尺寸和降采样 model；
- IndexedDB ProjectRepository 分离保存轨迹元数据和几何，支持 v1 快照迁移、原子事务及 revision 检查；
- file/browser adapter 负责 ZIP、Blob、ObjectURL、保存选择器和导出画布；
- weather adapter 通过固定的 Open-Meteo HTTPS 端点按需读取营地预报，并在内存中限时缓存；经纬度深链由纯 core 函数生成。
- Overpass adapter 实现 GeoDataProvider 查询接口；水系缓存按地理覆盖范围标识，具有 TTL 和容量约束，并保存到 IndexedDB geoCache。Leaflet waterways adapter 实现水系渲染接口。

标注点编辑器、图片读取、右键/长按手势与统一交互会话由 `features/waypoint/runtime-owner.ts` 持有。地图轨迹、Marker、提示卡与轨迹点检查由 `features/map/runtime-owner.ts` 统一组装 typed render model、Leaflet adapter 和 overlay controller。Lightbox 的缩放/拖动/触摸生命周期与侧栏收起后的主轨迹浮卡由 `ui/` controller 持有；`studio.ts` 不再持有这些 listener、timer、图层差异更新或位置状态。

水系领域解析与轨迹走廊计算位于 `core/waterways.ts`；请求生命周期在 `features/waterways/controller.ts`；`features/waterways/runtime-owner.ts` 只做编排；图层设置与导入入口由 `ui/map-layers-panel.ts` 呈现。导入位置由 App Shell 的显式 slot 提供，UI owner 不查询其他功能的 DOM 结构。

### Direct Runtime

`src/app/runtime/studio.ts` 已从约 6200 行压到约 1330 行。KML 项目构建、地图复位/fit、地图渲染、侧栏/行程 DOM、导入 DOM、轨迹拼接、测距、分段、标注点交互、下撤规划、水系和海拔 Canvas 分别由独立 controller/owner 持有；共享轨迹吸附和地图输入也由专门模块管理。侧栏再拆为轨迹库、行程与薄编排层，测试 inspector 在保留旧扁平接口的同时按 project/map/measure/planning/runtime/ui 分组。全部 TypeScript 源码通过严格检查，不再存在 `@ts-nocheck`。主 runtime 负责 store、actions、selectors、命令和浏览器能力的装配，不直接持有测距/分段 DOM 或 Leaflet 渲染实现。生产环境不发布业务全局，仅 `?studio-test=1` 创建深只读测试 inspector，并通过专用 `testDriver` 构造夹具。

真实浏览器测试在 URL 带 `?studio-test=1` 时获得冻结且嵌套对象不可写的 inspector；测试夹具修改通过 `testDriver` 进入 `ProjectActions`。正常发布不创建这些测试接口，也不暴露 `HikingTrailCore`、`HikingTrailApp`、命令或 dialog classic globals。

## UI 架构

Svelte 组件承担 AppShell、命令栏、活动栏、导入对话框和结果行、地图图层设置、轨迹卡片、Day 摘要和下撤卡片。既有 controller 管理命令、地图和 Canvas 交互。大型 KML 的轨迹计算通过 Worker 执行并保留共用的同步实现，DOMParser 在主线程运行。

Workbench 由顶部菜单、左侧功能栏、地图工作区、响应式侧栏和底部分析坞组成。最终结构在地图 runtime 启动前完成，Leaflet 直接绑定稳定容器。桌面与移动入口共享命令 ID；浮动 panel 和 dialog 使用统一组件、主题、焦点与 Escape 规则。地图右上角以统一“地图图层”面板承载水系设置，手机端展开为避让底部导航和海拔坞的抽屉。Workbench 样式按 foundation、navigation、map-analysis、overlays-responsive 分层，水系组件样式独立维护。

## 发布链

`npm run build:web` 生成 `dist-web/` 中带哈希的 JS/CSS 和 service worker 资源清单，供 GitHub Pages 部署。`npm run build` 生成便携单 HTML。两种构建共用源码。

```text
src + index.html
  -> Vite build
  -> JavaScript/CSS 内联
  -> dist/index.html
  -> dist/hiking-trail-mapper.html
  -> 根目录离线 HTML + release.json
```

`src/app/version.ts`、localization changelog、package/lock、README 和生成物由版本脚本同步。最终 HTML 无外部 JavaScript/CSS 依赖，并同时支持静态服务器、GitHub Pages 与 `file://`。

## 地图引擎与可选后端

`features/map/renderer.ts` 定义共享的地图场景、轨迹渲染、投影/反投影、fit、标注、临时覆盖物和 PNG 输出契约。`map-preview/` 的两个 adapter 复用现有海拔/Day 轨迹渲染模型与标签碰撞算法。MapLibre 使用稳定要素 ID 的 GeoJSON source 与分层差量更新；Leaflet 复用工作台轨迹渲染器。原型可在 `file://`、Web 和手机布局中运行，主界面继续用 Leaflet。发布流程独立构建原型，保持主 HTML 体积轻量。

`features/geo/contracts.ts` 是前后端公用的边界校验。`server/` 提供独立 Fastify 服务，`adapters/geo-api.ts` 接入 GeoDataProvider 与 CampWeatherClient。默认直连数据源，配置 API 基地址后才启用增强模式。服务器仅缓存有界公共查询，项目仍由 IndexedDB 持有。参见 [自托管地理 API](GEO_API.md)。

## 后续演进

Architecture 2.0 已删除双路径与 classic bridge。后续优化是小步缩小 `studio.ts` 的浏览器编排面积：先定义 typed render model 或 controller API，再迁移调用者，并在同一提交删除原实现。不要再次引入 composer、字符串执行或镜像状态。
