# Test Layout

Outdoor Route Studio 的测试目录与分层。 / Test directories and layers for Outdoor Route Studio.

## 中文

- `unit/`：core、app、四个 manager、Workbench、入口和发布契约的确定性 Node 测试。
- `browser/`：小壳、direct TypeScript runtime、生成单 HTML 的真实 Chrome 静态/功能检查，以及 12 条轨迹 / 21.6 万点性能基准。
- `e2e/`：导入、分组、测距、分段、存储、导出与 `file://` 用户流程。
- `visual/`：真实 KML、桌面七项侧栏、移动五项底栏、侧栏/bottom sheet、海拔坞和 dialog 的截图与几何断言。
- `run_full_test_suite.sh`：本地与发布准备共用的完整入口，包含真实 Chrome 功能、大项目性能、PWA 离线、端到端和视觉布局回归。

常用命令：

```bash
npm test
npm run test:unit
node tests/unit/test_indexeddb_adapter.js
node tests/unit/test_interaction_manager.js
node tests/unit/test_interaction_runtime.js
node tests/unit/test_render_scheduler.js
node tests/unit/test_render_runtime.js
node tests/unit/test_performance_core.js
node tests/unit/test_command_dialog.js
uv run --with websocket-client python3 tests/browser/test_large_project_performance.py
./tests/run_full_test_suite.sh
npm run test:visual:capture
```

`npm test` 是日常轻量入口，会根据当前改动选择对应单元套件并在需要时运行类型检查。`npm run test:unit` 运行全部单元套件；`npm run test:full` 保留给发布和高风险改动。

入口测试必须区分：

- `index.html` 是只加载 `src/main.ts` 的 Vite 小壳；
- `hiking-trail-mapper.html` / `dist/index.html` 是从 `src/` 生成的自包含发布物；
- `src/app/runtime/studio.ts` 由 bootstrap 直接启动，不含 raw import、composer 或脚本执行桥；浏览器测试通过 `?studio-test=1` 使用只读 inspector。

新增测试文件后必须接入 npm 或完整检查流水线。

## English

- `unit/`: deterministic Node tests for core, app, all four managers, Workbench, entry, and release contracts.
- `browser/`: real-Chrome static/functional checks for the small shell, direct TypeScript runtime, generated single HTML, and a 12-trail / 216,000-point performance budget.
- `e2e/`: user workflows for import, groups, measurement, segmentation, persistence, export, and `file://`.
- `visual/`: real-KML screenshots and geometry assertions for four focused desktop/mobile activities, sidebar panels, the elevation dock, and dialogs.
- `run_full_test_suite.sh`: shared full entrypoint for local and release preparation, including real-Chrome functionality, large-project performance, PWA offline startup, end-to-end, and visual layout regression.

Common commands:

```bash
npm test
npm run test:unit
node tests/unit/test_interaction_manager.js
node tests/unit/test_interaction_runtime.js
node tests/unit/test_render_scheduler.js
node tests/unit/test_command_dialog.js
./tests/run_full_test_suite.sh
npm run test:visual:capture
```

`npm test` is the lightweight daily entrypoint: it selects related unit suites from current changes and type-checks when needed. `npm run test:unit` runs every unit suite, while `npm run test:full` is reserved for releases and high-risk changes.

Entry tests must distinguish:

- `index.html` is the small Vite shell that only loads `src/main.ts`;
- `hiking-trail-mapper.html` / `dist/index.html` are self-contained releases generated from `src/`;
- `src/app/runtime/studio.ts` starts directly from bootstrap with no raw import, composer, or script-execution bridge; browser tests use its read-only inspector through `?studio-test=1`.

Wire every new test file into npm or the full-check pipeline.
