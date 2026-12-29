# Outdoor Route Studio 测试指南

**[中文](TESTING.md) · [English](TESTING.en.md)**

测试体系同时保护模块化源码、direct runtime、真实浏览器行为和 Vite 单文件发布物。

## 常用命令

```bash
npm test
npm run test:unit
npm run typecheck
npm run build
npm run build:web
./tests/run_full_test_suite.sh
npm run test:visual:capture
```

- `npm test`：根据当前改动运行类型检查和关联单元测试；纯文档改动只检查格式。
- `npm run test:unit`：运行全部 Node 单元与契约测试。
- `npm run typecheck`：TypeScript 与 Svelte 类型检查。
- `npm run build`：从小壳和 `src/` 生成自包含发布物。
- `npm run build:web`：生成独立 Web 资源和 PWA 离线缓存清单。
- `./tests/run_full_test_suite.sh`：发布前完整检查。
- `npm run test:visual:capture`：真实 KML、桌面/移动断点和交互状态截图。

### 地图原型与增强服务

```bash
npm run build:preview
python3 tests/browser/test_map_preview.py
npm run test:unit -- test_map_preview.js test_geo_api.js
npm run build:web
python3 tests/browser/test_geo_api_browser.py
```

引擎原型使用启用 GPU 的 Chrome、相同的 21.6 万点夹具、卫星栅格模拟响应和真实指针/触屏事件进行验证。没有可用 GPU 的 CI 环境使用 SwiftShader 运行 WebGL 兼容测试。地理服务使用本机 Fastify 和模拟上游响应，覆盖浏览器跨域、服务检测和关闭服务后的状态。本轮已将两项检查加入完整发布链。

## 按改动风险选择测试

日常开发默认使用 `npm test`，不要求每次改动都运行完整链：

| 级别 | 命令 | 适用范围 |
|------|------|----------|
| 轻量 / 对应测试 | `npm test` | 文案、样式、单个 core、adapter、controller 或测试文件改动 |
| 全部单元 | `npm run test:unit` | 跨模块、公共状态或难以准确归类的逻辑改动 |
| 完整发布 | `npm run test:full` | 发布前，以及启动、构建、存储、导入导出或核心流程改动 |

`npm test` 从工作区改动生成计划；工作区干净时检查最近一次提交。也可以显式指定文件：

```bash
npm run test:affected -- src/core/waterways.ts src/features/waterways/controller.ts
```

自动计划始终运行 `git diff --check`。TypeScript 与 Svelte 改动会运行类型检查；测试文件只运行自身；core、UI、runtime 和 adapter 会匹配相应单元套件。UI 改动会提示何时补跑视觉检查，runtime 或发布链改动会提示发布前补跑完整测试，但不会在日常开发中自动启动重型检查。

- 纯文档和说明文字：格式检查即可。
- 局部纯逻辑：类型检查 + 对应单元测试。
- UI 样式或局部交互：对应 UI 单元测试；确实改变布局、遮挡或断点时再跑视觉测试。
- 浏览器业务流程：对应单元测试 + 相关浏览器/E2E 部分；发布前统一跑完整链。
- 生成物只在交付单 HTML、检查构建链或准备发布时构建。

视觉与真实 Chrome 检查需要本机可启动浏览器；受限沙箱可能无法运行这部分。正式发布不能因为浏览器环境缺失而把它们视为通过。

## 测试原则

1. `src/` 是行为真源，测试不把生成 HTML 当作可编辑实现。
2. `index.html` 与 `hiking-trail-mapper.html` 的职责不同，不能再断言两者内容相同。
3. `runtime/studio.ts` 必须由 bootstrap 直接 import；测试拒绝 raw import、composer、脚本执行桥和已删除 owner 回归。
4. 纯函数使用 Node 单元测试；DOM/Canvas/Leaflet 行为使用浏览器测试；完整用户流程使用 E2E。
5. 从 direct runtime 迁出行为时，先保留行为测试，再接入 typed controller/adapter，最后在同一提交删除旧实现。

## 完整检查

`tests/run_full_test_suite.sh` 是本地和发布准备的统一入口，按以下层次验证：

### Phase 1：TypeScript 与 Vite 临时发布

```bash
npm run typecheck
npm run check:generated
```

`check:generated` 以只读模式构建 `.vite-build/`，并检查受跟踪的 `hiking-trail-mapper.html` 是否可由当前源码重现。完整脚本还会从临时单 HTML 提取唯一内联 module，并用 `node --check` 验证语法。

构建契约：

- Vite 入口是根目录小壳 `index.html`。
- `index.html` 只含 `#app`、产品元信息和 `/src/main.ts`。
- `src/main.ts` 导入样式并调用 `bootstrapOutdoorRouteStudio()`。
- bootstrap 挂载 Workbench，通过 Vite 模块图加载 vendor 和 typed modules，然后直接调用 `startStudioRuntime()`。
- 临时 `.vite-build/index.html` 不引用外部 JavaScript/CSS asset。
- `.vite-build/hiking-trail-mapper.html` 是内容相同的兼容别名。
- `.vite-build/release.json` 记录产品、版本、日期、hash 和入口。

不要恢复“`index.html` 必须等于 `hiking-trail-mapper.html`”的旧测试。正确断言是：前者保持小壳，后者可由当前 `src/` 与构建配置重现。

### Phase 2：Node 单元与契约

| 测试 | 主要覆盖 |
|------|----------|
| `test_math.js` / `test_enrich.js` | 距离、海拔、统计、标注吸附与内容 hash |
| `test_core_contract.js` / `test_kml_core.js` | `src/core` 出口、KML 坐标、`gx:Track`、waypoint 和 import model |
| `test_storage_core.js` / `test_indexeddb_adapter.js` | IndexedDB snapshot、事务提交、Set 序列化、每组主轨迹和 legacy 恢复 |
| `test_project_archive.js` / `test_project_history.js` | schema 迁移、输入预算、恢复回滚，以及历史分支、条数/字节边界和撤销/重做 |
| `test_storage_controller.js` / `test_file_import_controller.js` / `test_waypoint_controller.js` | typed 存储、导入、标注点 controller 与 direct runtime 边界 |
| `test_file_export_controller.js` | KML/Markdown 模型、ZIP/Blob adapter、导出 controller 与 direct DOM 边界 |
| `test_measure_controller.js` | typed 测距会话、拖动抑制、计算失效和 direct runtime 边界 |
| `test_segment_controller.js` | typed 分段编辑、营地重编号、Day 提交和 direct runtime 边界 |
| `test_day_preview_controller.js` | typed Day 预览计划、选择生命周期和 core/runtime 边界 |
| `test_escape_controller.js` | 下撤 A/B 吸附、正反向统计、抽稀、提交/删除和 direct runtime 边界 |
| `test_measure_itinerary.js` | A/B 测距、分段、Day 范围、海拔布局和 render model |
| `test_performance_core.js` | 海拔分段、Canvas min/max 抽稀、waypoint diff、track revision、触摸命中与复位计划 |
| `test_app_architecture.js` | app state、feature controller、adapter 与 Workbench fit 计划 |
| `test_runtime_composition.js` | direct runtime 启动契约，以及 raw/composer/旧 owner 缺失断言 |
| `test_interaction_manager.js` | 会话互斥、owner/session guard、AbortController、timer/RAF 清理 |
| `test_interaction_runtime.js` | 五种地图模式接入统一交互状态机的 runtime 契约 |
| `test_render_scheduler.js` | dirty mask 合并、固定 flush 顺序、下一帧重入和 fit epoch |
| `test_render_runtime.js` | 七阶段调度接线、海拔降采样、marker diff 和最后一次复位保护 |
| `test_command_dialog.js` | 命令注册/状态/dispatch、四类入口接线，以及原生 dialog 安全、焦点、Escape |
| `test_ui_contract.js` / `test_safe_content.js` | Workbench 响应式布局、无障碍，以及导入文本、URL、图片和颜色安全边界 |
| `test_floating_panel_controller.js` / `test_toast_controller.js` | 浮动面板边界、拖动位置记忆、重置，以及 Toast 语义、避让、计时和销毁 |
| `test_lightbox_controller.js` / `test_primary_mini_controller.js` / `test_map_inspection.js` | 图片缩放与监听器清理、主轨迹浮卡边界/持久化、轨迹点 Marker 生命周期 |
| `test_vite_entry.js` | 小壳、`main.ts`、`bootstrap.ts`、direct runtime 与单文件构建 |
| `test_release_pipeline.js` | 构建重现、release metadata、版本工具和 GitHub Pages workflow |
| `test_release_alignment.js` | 生成发布物使用 `src/core` 行为且没有恢复重复 core fallback |

所有 Node 单元测试直接导入 `src/core/index.ts`，不再保留测试镜像或兼容导入桥。

### Phase 3：发布元数据

`python3 scripts/release/check_release_metadata.py` 应检查：

- `package.json` / lockfile、`src/app/version.ts`、localization CHANGELOG 和 README 版本一致；
- 产品名为 Outdoor Route Studio；
- 小壳 title、runtime 发布元数据和生成 HTML 注释一致；
- `release.json` 与单 HTML hash/字节数一致；
- Vite、TypeScript、npm scripts 与 Pages workflow 路径正确。

该步骤只验证，不应改写业务源码。

### Phase 4：静态浏览器契约

`tests/browser/test_static_release.py` 读取小壳和生成发布物，至少验证：

- `#app`、地图、路线侧栏、海拔坞、工具面板和 dialog 所需 DOM；
- 中英文 i18n key 对齐；
- Leaflet / fflate 已进入生成单文件；
- 没有外部脚本/样式依赖；
- 生成物包含 Outdoor Route Studio 启动标记和 direct runtime。

### Phase 5：真实 Chrome 功能

`tests/browser/test_studio_browser.py` 在真实浏览器中检查启动、导入、DOM 更新和核心交互。随后 `test_large_project_performance.py` 加载 12 条轨迹、21.6 万点和 96 个标注，验证首帧合并、Leaflet 图层上限、Marker 稳定复用、海拔降采样、复位耗时和堆内存保护。相关断言应等待 `window.__OUTDOOR_ROUTE_STUDIO__.ready`，避免把启动中的中间状态当作失败。

重点覆盖：

- 从 IndexedDB 恢复后只执行一次有效 fit；
- 测距、分段、标注、下撤、Day 预览互斥；
- 取消/替换交互后旧回调不生效；
- 顶部菜单、桌面/移动活动栏、分析栏和 Escape 派发统一语义命令；
- dialog 的取消、确认、Escape 和焦点恢复；
- 生成 HTML 在 `file://` 下无运行时错误。
- 完整项目恢复先校验并确认，保留 Day/标注/下撤数据，且只请求一次最终复位。
- schema 1 备份迁移到 schema 2；撤销/重做按钮、快捷键、分支清空和失败回滚行为一致。
- 触摸点击抖动阈值、44px 拖点命中区和自适应复位动画在真实浏览器中保持可用。

### Phase 6：端到端流程

`tests/e2e/test_end_to_end.py` 覆盖空工作区、KML/ZIP 导入、去重、分组与主轨迹、批量移动、反向、删除、waypoint 筛选、Day/测距/分段、IndexedDB、完整项目归档往返、i18n、导出和 `file://`。

E2E 以用户结果为准，不直接依赖 manager 私有字段。manager 内部细节由 Phase 2 测试保护。

### Phase 7：真实 Chrome 视觉回归

`tests/visual/capture_workbench.py` 使用同一份临时发布物和真实示例轨迹，检查 1440、1024、390 与 320 像素布局，并覆盖轨迹组、长名称、Day、测距、分段、拼接、标注对话框、标注信息卡、海拔收放和提示条。几何断言或截图状态缺失都会使完整检查失败。

七个阶段结束后，脚本还会做只读发布一致性检查：

- `.vite-build/index.html`、兼容别名和受跟踪发布物字节一致；
- `release.json` 的 hash 与字节数匹配临时发布物；
- 根目录 `hiking-trail-mapper.html` 没有手工漂移；
- Pages 上传 `dist-web/` 中的 Web/PWA 构建；
- 文档、CHANGELOG 和发布 metadata 没有版本漂移。

## 四个管理器的最低测试集

### InteractionManager

- 激活新 kind 会取消并 abort 前一个会话。
- owner、sessionId 或 kind 不匹配的事件被拒绝。
- 同一个事件对象最多消费一次。
- phase 改变会清理旧 phase 的 RAF/delay。
- cancel/dispose 幂等，旧 session 不能恢复为 current。

### RenderScheduler

- dirty flag 是互不重叠的 bit，顺序固定。
- 同一帧多次 invalidate 只调度一次 RAF。
- flush 中产生的新 invalidation 留到下一帧。
- fit 保留最后请求，旧 epoch guard 失效。
- runtime 的七类刷新只由一个 scheduler 调度，旧 redraw 入口只发 dirty flag。
- Canvas 降采样保留全量命中数据，普通 marker 保留未变化实例。
- 连续 reset 的 Promise 依次得到 `false` / `true`，最终 bounds 属于最后一次请求。
- handler 抛错不阻止其他 phase 清理，错误按约定汇总。

### CommandRegistry

- 重复或空命令 ID 被拒绝。
- disabled 命令不执行，checked 状态按 context 计算。
- 同步、异步和抛错 dispatch 都只发一次生命周期事件。
- dispose / unsubscribe 幂等。

### DialogController

- 所有用户文本走 `textContent`，不出现 `innerHTML` 注入。
- confirm/prompt 的默认、取消和危险状态正确。
- Escape 与 native cancel 一致。
- 关闭后恢复焦点，destroy 后拒绝新请求并清理挂起 dialog。

## Workbench 响应式测试

至少覆盖宽桌面、窄桌面、390px 和 320px：

- 桌面侧轨与移动底栏均提供四项互不重复的活动入口。
- 切换断点不会复制 command handler 或触发两次 dispatch。
- More/bottom sheet 不遮挡地图关键控件。
- 路线侧栏、海拔坞和工具面板不会互相覆盖。
- 文本不会溢出按钮，最长中英文 label 都可见或按设计截断。
- 键盘焦点顺序、`aria-expanded` 和 reduced-motion 行为正确。

视觉回归应使用真实示例 KML，至少捕获空状态、路线列表、Day、A/B 测距、两日分段、dialog 和移动侧栏。

## Android 真机验收

自动化覆盖 390×844、360×800、320×568 和横屏视口，但不能替代 vivo S30 mini 等真实设备。发布冻结前按以下顺序验收一次：

1. 用 Chrome 打开 Pages 和下载后的单 HTML；确认缓存恢复后只复位一次，侧栏、底栏、海拔坞不遮挡地图。
2. 导入约 5 万、10 万、20 万点项目；切换轨迹组、主轨迹、海拔/标注模式，连续缩放与拖动均不出现白屏或浏览器退出。
3. 完成测距 A/B 拖动、Day 预览、分段应用/还原、标注新增、下撤和部分轨迹拼接。
4. 导出 KML、行程、ZIP 和完整项目备份，再从完整备份恢复；Day、标注图片、下撤方案和工作区选择应一致。
5. 首次在线打开后切换飞行模式，确认应用壳和本地数据可用。卫星底图仍依赖网络，不把第三方瓦片缓存视为离线地图保证。

验收记录至少包含设备、Android/Chrome 版本、项目点数、是否通过和异常截图。自动测试只报告模拟视口通过，不能写成“已在 vivo 真机验证”。

## 失败定位

```bash
# manager 与入口
node tests/unit/test_interaction_manager.js
node tests/unit/test_render_scheduler.js
node tests/unit/test_command_dialog.js
node tests/unit/test_vite_entry.js

# core 与生成物
node tests/unit/test_measure_itinerary.js
node tests/unit/test_storage_core.js
node tests/unit/test_release_alignment.js

# 发布与浏览器
python3 scripts/release/check_release_metadata.py
python3 tests/browser/test_static_release.py
uv run --with websocket-client python3 tests/e2e/test_end_to_end.py
```

判断顺序：

1. 实现是否引入回归；优先修实现。
2. 行为是否被有意改变；更新实现、测试和中英文文档。
3. 生成物是否陈旧；重新构建，不手工编辑 HTML。
4. 是否只是浏览器环境不可用；明确记录未运行项，不能伪报通过。

## 添加测试

- 纯计算：在相关 `src/core` 模块旁补 Node 单元测试。
- manager：使用注入的 scheduler/RAF/document fake，断言公开契约，不依赖真实时间。
- DOM 与 direct runtime：放入 `tests/browser`。
- 多步骤用户流程：放入 `tests/e2e`。
- 布局、遮挡和断点：放入 `tests/visual`。

新增测试文件后，把它接入 `npm run test:unit` 或完整检查入口；只创建文件而不接入流水线不算完成。
