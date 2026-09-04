# Outdoor Route Studio Architecture

**[中文](ARCHITECTURE.md) · [English](ARCHITECTURE.en.md)**

## Current Baseline

`v2.0.0` has one application source: `src/`. Root `index.html` is the small Vite shell; `hiking-trail-mapper.html` and `dist/` are generated. Production startup no longer uses raw imports, `executeClassicScript()`, a runtime composer, or classic globals.

```text
index.html
  -> src/main.ts
  -> bootstrapOutdoorRouteStudio()
  -> mountWorkbenchShell()
  -> startStudioRuntime({ document, commands, dialogs })
  -> upgradeWorkbenchLayout()
```

Leaflet, PolylineDecorator, and fflate load as side-effect imports in the Vite module graph. `src/app/runtime/studio.ts` is a normal TypeScript module, not a string template or a second implementation.

## Directory Ownership

```text
src/
├── app/
│   ├── bootstrap.ts              Startup and dependency assembly
│   ├── version.ts                Single version source
│   ├── state-store.ts            Application state write boundary
│   ├── actions.ts                Semantic typed state actions
│   ├── selectors.ts              Read-only state selectors
│   ├── project-store.ts          Project and trail-data write boundary
│   ├── project-actions.ts        Semantic project mutations
│   ├── project-selectors.ts      Read-only project queries
│   ├── command.ts                Unified commands
│   ├── interactions/manager.ts   Map interaction sessions
│   ├── rendering/scheduler.ts    Frame batching and last-fit wins
│   └── runtime/                  Typed service context and startup glue
│       ├── context.ts
│       └── studio.ts             Shared map orchestration (~1,560 lines)
├── core/                         DOM-free domain algorithms and render models
├── features/                     Vertical feature controllers and data
├── adapters/                     Leaflet, IndexedDB, file, weather, and browser effects
├── ui/                           Workbench, dialogs, sidebar/import owners, and UI components
├── styles/                       Layout, components, and theme
└── vendor/                       Browser dependencies in the Vite graph
```

## Boundary Rules

### Core

`core/` accepts plain data and returns deterministic results. Distance, elevation, KML, measurement, segmentation, statistics, pointer policy, reset-transition planning, downsampling, marker diffs, revisions, and versioned project archives do not depend on the DOM, Leaflet, or storage handles. `project-archive.ts` owns the schema migration chain, input budgets, and validation.

### App

`AppStateStore` owns workspace-preference writes, while `ProjectStore` owns project, trail, and durable business-data writes. Both emit typed revisioned events. Features mutate through `AppStateActions` / `ProjectActions` and read through `AppStateSelectors` / `ProjectSelectors`; they no longer receive a raw store or writable project context. `CommandRegistry` lets the top menu, desktop rail, mobile bar, and keyboard shortcuts dispatch the same semantic commands. `ProjectHistoryController` stores compact versioned snapshots, bounds both entry count and retained bytes, and rolls back failed edits.

`InteractionManager` unifies the `select -> preview -> dragging -> commit` lifecycle for measure, segment, waypoint, escape, and Day preview. It cancels stale sessions, timers, RAF callbacks, and asynchronous work.

`RenderScheduler` coalesces map, track, marker, elevation, sidebar, analysis-panel, and fit requests. Only the newest epoch may commit after consecutive resets.

### Features and Adapters

Trail, storage, file import/export, project archive/history runtime, waypoint, measure, segment, itinerary, escape, stitch, elevation, and localization each own typed controllers, owners, or data modules. `features/project/runtime.ts` composes archives and history feedback, while `ui/import/project-restore.ts` owns restore inputs, status text, and confirmation interaction. Adapters isolate browser capabilities:

- Leaflet adapters consume track/marker render models and update layers by diff;
- the elevation renderer consumes a Canvas context, dimensions, and a downsampled model;
- the IndexedDB adapter owns transactions and snapshots;
- file/browser adapters own ZIP, Blob, ObjectURL, save-picker, and export-Canvas effects;
- the weather adapter reads camp forecasts on demand from a fixed Open-Meteo HTTPS endpoint and keeps a short in-memory cache; pure core helpers build coordinate deep links.

`features/waypoint/runtime-owner.ts` owns the waypoint editor, image reads, right-click/long-press gestures, and unified interaction session. `features/map/runtime-owner.ts` composes typed render models, Leaflet adapters, overlay UI, and track-point inspection for map tracks and markers. `ui/` controllers own the Lightbox zoom/drag/touch lifecycle and the collapsed-sidebar primary card. `studio.ts` no longer retains these listeners, timers, layer-diff updates, or position state.

### Direct Runtime

`src/app/runtime/studio.ts` has been reduced from roughly 6,200 to roughly 1,370 lines. KML project building, reset/fit ownership, map rendering, sidebar/itinerary DOM, import DOM, trail stitching, measurement, segmentation, waypoint interaction, escape planning, and elevation Canvas now have dedicated controllers or owners; shared trail snapping and map input also have dedicated modules. All TypeScript source passes strict checking without `@ts-nocheck`. The main runtime composes stores, actions, selectors, commands, and browser capabilities without retaining measurement/segment DOM or Leaflet rendering implementations. Production publishes no business globals, while `?studio-test=1` creates a deeply read-only test inspector and a dedicated fixture driver.

Real-browser tests receive a frozen, deeply read-only inspector only when the URL includes `?studio-test=1`; fixture changes enter `ProjectActions` through `testDriver`. Normal releases create neither test surface and do not expose `HikingTrailCore`, `HikingTrailApp`, command, or dialog classic globals.

## UI Architecture

The Workbench consists of the top menu, left activity rail, map workspace, responsive sidebar, and bottom analysis dock. Desktop and mobile entries share command IDs. Floating panels and dialogs share components, theme, focus, and Escape behavior. Lucide icons, the Forest Green / Stone / White / Orange palette, and responsive geometry live under `src/styles/`.

## Release Chain

```text
src + index.html
  -> Vite build
  -> inline JavaScript/CSS
  -> dist/index.html
  -> dist/hiking-trail-mapper.html
  -> root offline HTML + release.json
```

The version script synchronizes `src/app/version.ts`, localization changelog, package/lock data, READMEs, and generated artifacts. Final HTML has no external JavaScript/CSS dependencies and works from a static server, GitHub Pages, and `file://`.

## Further Evolution

Architecture 2.0 removed the dual path and classic bridge. Future work should shrink the browser-orchestration area of `studio.ts` incrementally: define a typed render model or controller API, migrate callers, and delete the old implementation in the same change. Do not reintroduce a composer, string execution, or mirrored state.
