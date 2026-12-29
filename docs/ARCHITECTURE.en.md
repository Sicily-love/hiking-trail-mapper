# Outdoor Route Studio Architecture

**[中文](ARCHITECTURE.md) · [English](ARCHITECTURE.en.md)**

## Current Baseline

`v2.0.0` has one application source: `src/`. Root `index.html` is the small Vite shell; `hiking-trail-mapper.html`, `dist/`, and `dist-web/` are generated. Production startup no longer uses raw imports, `executeClassicScript()`, a runtime composer, or classic globals.

```text
index.html
  -> src/main.ts
  -> bootstrapOutdoorRouteStudio()
  -> mountWorkbenchShell()
  -> upgradeWorkbenchLayout()
  -> startStudioRuntime({ document, commands, dialogs })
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
│       ├── studio.ts             Shared map orchestration (~1,330 lines)
│       └── test-inspector-owner.ts Read-only test surface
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

`AppStateStore` owns workspace-preference writes, while `ProjectStore` owns project, trail, and durable business-data writes. Both emit typed revisioned events. Features mutate through `AppStateActions` / `ProjectActions` and read through `AppStateSelectors` / `ProjectSelectors`; they no longer receive a raw store or writable project context. `CommandRegistry` lets the top menu, desktop rail, mobile bar, and keyboard shortcuts dispatch the same semantic commands. `ProjectHistoryController` stores field-level trail deltas and whole added or removed entities, bounds entry count and retained bytes, and rolls back failed edits.

`InteractionManager` unifies the `select -> preview -> dragging -> commit` lifecycle for measure, segment, waypoint, escape, and Day preview. It cancels stale sessions, timers, RAF callbacks, and asynchronous work.

`RenderScheduler` coalesces map, track, marker, elevation, sidebar, analysis-panel, and fit requests. Only the newest epoch may commit after consecutive resets.

### Features and Adapters

Trail, storage, file import/export, project archive/history runtime, waypoint, measure, segment, itinerary, escape, stitch, elevation, waterways, and localization each own typed controllers, owners, or data modules. `features/project/runtime.ts` composes archives and history feedback, while `ui/import/project-restore.ts` owns restore inputs, status text, and confirmation interaction. Adapters isolate browser capabilities:

- Leaflet adapters consume track/marker render models and update layers by diff;
- the elevation renderer consumes a Canvas context, dimensions, and a downsampled model;
- the IndexedDB project repository separates metadata and geometry, migrates v1 snapshots, and applies atomic revisioned writes;
- file/browser adapters own ZIP, Blob, ObjectURL, save-picker, and export-Canvas effects;
- the weather adapter reads camp forecasts on demand from a fixed Open-Meteo HTTPS endpoint and keeps a short in-memory cache; pure core helpers build coordinate deep links.
- the Overpass adapter implements the GeoDataProvider port; the waterway cache uses geographic coverage keys, TTL, and the IndexedDB geoCache store. The Leaflet waterways adapter implements the waterway rendering port.

`features/waypoint/runtime-owner.ts` owns the waypoint editor, image reads, right-click/long-press gestures, and unified interaction session. `features/map/runtime-owner.ts` composes typed render models, Leaflet adapters, overlay UI, and track-point inspection for map tracks and markers. `ui/` controllers own the Lightbox zoom/drag/touch lifecycle and the collapsed-sidebar primary card. `studio.ts` no longer retains these listeners, timers, layer-diff updates, or position state.

Waterway parsing and trail-corridor calculations live in `core/waterways.ts`; request lifecycle lives in `features/waterways/controller.ts`; `features/waterways/runtime-owner.ts` only composes the pieces; `ui/map-layers-panel.ts` presents layer settings and import. The App Shell exposes an explicit import slot, so the UI owner does not query another feature's DOM structure.

### Direct Runtime

`src/app/runtime/studio.ts` has been reduced from roughly 6,200 to roughly 1,330 lines. KML project building, reset/fit ownership, map rendering, sidebar/itinerary DOM, import DOM, trail stitching, measurement, segmentation, waypoint interaction, escape planning, waterways, and elevation Canvas now have dedicated controllers or owners; shared trail snapping and map input also have dedicated modules. The sidebar is split into trail-library, itinerary, and thin composition owners. The test inspector keeps its legacy flat surface while also grouping accessors under project/map/measure/planning/runtime/ui. All TypeScript source passes strict checking without `@ts-nocheck`. The main runtime composes stores, actions, selectors, commands, and browser capabilities without retaining measurement/segment DOM or Leaflet rendering implementations. Production publishes no business globals, while `?studio-test=1` creates a deeply read-only test inspector and a dedicated fixture driver.

Real-browser tests receive a frozen, deeply read-only inspector only when the URL includes `?studio-test=1`; fixture changes enter `ProjectActions` through `testDriver`. Normal releases create neither test surface and do not expose `HikingTrailCore`, `HikingTrailApp`, command, or dialog classic globals.

## UI Architecture

Svelte components own the AppShell, command bar, activity rail, import dialog and result rows, map-layer controls, trail cards, day summaries, and escape-route cards. Existing runtime controllers coordinate commands and Canvas/map events. Large KML computation uses a Worker with a shared synchronous fallback; DOMParser remains in the browser main thread.

The Workbench consists of the top menu, left activity rail, map workspace, responsive sidebar, and bottom analysis dock. Its final structure is built before map runtime starts, so Leaflet binds directly to stable containers. Desktop and mobile entries share command IDs. Floating panels and dialogs share components, theme, focus, and Escape behavior. A unified Map Layers panel owns waterway settings at the top right; on phones it opens as a drawer that clears the bottom navigation and elevation dock. Workbench CSS is split into foundation, navigation, map-analysis, and overlays-responsive layers, with waterway component styles kept separately.

## Release Chain

`npm run build:web` produces `dist-web/` with hashed JS/CSS and a generated service-worker cache list for GitHub Pages. `npm run build` produces the portable self-contained HTML. Both use the same source.

```text
src + index.html
  -> Vite build
  -> inline JavaScript/CSS
  -> dist/index.html
  -> dist/hiking-trail-mapper.html
  -> root offline HTML + release.json
```

The version script synchronizes `src/app/version.ts`, localization changelog, package/lock data, READMEs, and generated artifacts. Final HTML has no external JavaScript/CSS dependencies and works from a static server, GitHub Pages, and `file://`.

## Map Engine and Optional API

`features/map/renderer.ts` defines the shared map-scene contract for tracks, coordinate projection, viewport fitting, markers, overlays, and image export. The two `map-preview/` adapters reuse the elevation/day track models and label collision planner. MapLibre uses stable GeoJSON feature IDs and incremental source updates. Leaflet reuses the existing track renderer. The preview is published separately and tested on `file://`, HTTP, and mobile layouts; the editing workspace continues to use Leaflet.

`features/geo/contracts.ts` contains frontend/server request and response validation. `server/` provides a standalone Fastify process; `adapters/geo-api.ts` implements the GeoDataProvider and CampWeatherClient interfaces. The API is selected by an explicit base URL. Project data remains local. See the [geo service deployment guide](GEO_API.md).

## Further Evolution

Architecture 2.0 removed the dual path and classic bridge. Future work should shrink the browser-orchestration area of `studio.ts` incrementally: define a typed render model or controller API, migrate callers, and delete the old implementation in the same change. Do not reintroduce a composer, string execution, or mirrored state.
