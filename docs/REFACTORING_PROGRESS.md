# 阶段 0–5 重构实施与验收记录

基线为 v3.1.1 工作区。阶段划分和开源参考见 [原重构方案](REFACTORING_PLAN.md)。本轮保留原有版本号，已在本地生成可运行的便携版和 Web/PWA 版。

## 实施范围

| 阶段 | 交付内容 | 主要入口 |
| --- | --- | --- |
| 0 · 建立基线 | 记录原版本的 Chrome 功能、21.6 万点性能、响应式截图和旧数据库样本。原版本类型检查及 203 项浏览器功能检查通过，单元测试存在旧启动次序断言；本轮将其调整为实际启动契约。 | [大项目性能脚本](../tests/browser/test_large_project_performance.py)、[数据库迁移测试](../tests/unit/test_project_repository.js) |
| 1 · 领域与依赖 | 统一轨迹、标注和点列类型；增加受保护的项目读取视图、typed owner 依赖、core 导入边界检查；拆出信息对话框；确立水系数据和渲染端口。 | [project-model](../src/core/project-model.ts)、[sidebar dependencies](../src/ui/sidebar/dependencies.ts)、[水系端口](../src/features/waterways/ports.ts) |
| 2 · Svelte 试点 | 地图图层面板由 Svelte 5 组件呈现，控制器提供快照并继续管理现有地图/数据行为；中英切换和手机抽屉使用同一组件。 | [MapLayerControls](../src/ui/MapLayerControls.svelte) |
| 3 · 工作台 | 组件化 AppShell、导航、命令菜单、侧栏布局、海拔坞、地图工具面板、导入对话框及结果行、分组、主轨迹、轨迹卡、Day 摘要与下撤卡。工作台编排由 975 行缩至 840 行。 | [AppShell](../src/ui/layout/AppShell.svelte)、[侧栏组件装配](../src/ui/sidebar/component-views.ts)、[导入组件](../src/ui/import/KmlImportRow.svelte) |
| 4 · 数据层 | IndexedDB v2 repository 将项目元数据、轨迹记录和点列几何分表，旧 v1 快照兼容迁移；保存串行化、原子提交、跨标签 revision 检查；历史按实体字段记录差量；水系迁入 geoCache。 | [repository](../src/adapters/project-repository.ts)、[历史控制器](../src/features/history/controller.ts)、[水系缓存](../src/adapters/indexeddb-waterway-cache.ts) |
| 5 · Worker 与双发布 | 大型 KML 计算交由 Worker；提供共用同步算法作为回退；同时生成可双击运行的单 HTML 与带哈希资源的 Web/PWA，PWA 按构建资源清单缓存；更新按改动选择测试的映射。 | [计算客户端](../src/workers/kml-client.ts)、[构建脚本](../scripts/build/build_release.mjs)、[测试计划](../tests/test-plan.mjs) |

## 关键行为

- 水系支持按组自动下载、地理范围复用、手动强制刷新、旧请求取消和隔离、过期及容量清理。自动下载需先勾选设置并启用水系图层。联网查询仍使用 Overpass。
- 数据库版本从 1 升到 2，新增 `project`、`trailRecords`、`trackGeometry`、`geoCache`，旧 `trails/main` 保留供恢复。旧 archive schema 1/2 可读取；轨迹名称修改只写受影响记录，迁移测试实际检查未重复写点列几何。多标签不一致 revision 会拒绝覆盖并提示保存错误。
- 历史只保留变化字段及新增/移除的完整实体。重复编辑名称等元数据时，历史记录体积不再随几何点数增长。完整快照仍用于捕获和失败回滚。
- 5,000 点及以上的 KML 走 Worker 计算路径，浏览器已验证实际执行 Worker；DOMParser 和下撤计算仍在主线程。
- 日常 `npm test` 按变更匹配相关单元测试和类型检查，发布或跨模块变更使用 `npm run test:full`。

## 性能记录

同一台机器与 Chrome，使用 12 条轨迹、216,000 点、96 个标注的共同夹具。表中为基线和最终发布检查的单次观测值，后续应通过多次测量确定 p50/p95。

| 指标 | 重构前 | 重构后 |
| --- | ---: | ---: |
| 初次渲染 | 177.9 ms | 145.8 ms |
| 重复渲染 | 676.9 ms | 744.3 ms |
| 复位 | 66.7 ms | 66.8 ms |
| 项目归档 | 328.6 ms | 330.5 ms |
| 本地存储往返 | 283.5 ms | 367.8 ms |
| 峰值 JS 堆 | 248.3 MiB | 233.5 MiB |
| 稳定 JS 堆 | 43.5 MiB | 58.5 MiB |
| 便携单 HTML | 908,466 B | 980,150 B |

21.6 万原始点全部保留，地图显示点预算仍为 60,000；444 个轨迹图层、marker 数量和运行时清理注册数量在连续编辑测试中保持稳定。初次渲染观测值减少约 18%，重复渲染、本地存储往返和稳定堆变大。已有性能阈值全部通过，原方案约 20% 的关键耗时优化目标尚未全面达到。Svelte 与新增能力使单文件增长约 7.9%。Web 构建主 JS 约 806 KB，Vite 提示单 chunk 较大，后续可独立评估按需分块。

## 验收与使用

- `npm run typecheck` · TypeScript、Svelte 检查通过，Svelte 0 错误、0 警告。
- `npm run test:unit` · 全部单元测试通过，含旧 IndexedDB 迁移、差量写入、冲突处理、历史差量、水系请求和 Worker 共用算法检查。
- `npm run test:full` · 静态检查 54/54，真实 Chrome 功能 202/202，大项目性能 16/16，E2E 75/75，双构建的 PWA 离线启动及响应式视觉检查。
- `npm run build` · [根目录便携 HTML](../hiking-trail-mapper.html) 和 `dist/`，可双击打开。
- `npm run build:web` · `dist-web/`，通过 HTTP(S) 静态服务使用；GitHub Pages workflow 指向此目录。

## 仍需迭代的架构事项

本轮主体迁移完成。已有地图、Canvas、命令、原生对话框和部分复杂表单继续使用现有 controller；标注列表、选点及部分交互细节仍通过 DOM 更新。读取接口新增受保护视图，既有按对象标识缓存的 renderer 和 controller 暂保留原始 selector 引用；尚未将全部内部调用改为深只读。轨迹类型仍承接历史字段扩展。全地图渲染接口与 MapLibre 验证属于后续阶段 6。

数据层已实现增量写入和历史差量存储，每次保存仍需比较序列化后的几何，历史捕获仍需要全项目信息；进一步通过 revision 驱动计算可减少重复序列化。水系缓存当前按查询覆盖键复用，局部区域拼接、过期数据状态显示和更细粒度空间单元仍有扩展余地。Worker 暂未使用 transferable 点列。按影响面测试目前采用功能映射及回退规则，完整导入依赖图还需后续完善。

后续阶段 6、7、9 已进入 v3.2.0，参见 [阶段 6、7、9 重构记录](REFACTORING_679.md)。阶段 8 区域数据包仍按原方案规划。
