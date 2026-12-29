# Outdoor Route Studio Testing Guide

**[中文](TESTING.md) · [English](TESTING.en.md)**

The test system protects modular source, the direct runtime, real-browser behavior, and the Vite single-file release.

## Common Commands

```bash
npm test
npm run test:unit
npm run typecheck
npm run build
npm run build:web
./tests/run_full_test_suite.sh
npm run test:visual:capture
```

- `npm test`: run type checking and related unit suites for current changes; documentation-only changes receive a formatting check.
- `npm run test:unit`: run all Node unit and contract suites.
- `npm run typecheck`: TypeScript boundaries.
- `npm run build`: generate the self-contained release from the small shell and `src/`.
- `npm run build:web`: generate the hosted PWA and its hashed resources.
- `./tests/run_full_test_suite.sh`: complete pre-release verification.
- `npm run test:visual:capture`: real KML, desktop/mobile breakpoints, and interaction-state screenshots.

## Choose tests by change risk

Use `npm test` during normal development instead of running the complete chain for every change:

| Level | Command | Use it for |
|------|---------|------------|
| Lightweight / affected | `npm test` | Copy, styles, one core module, adapter, controller, or test-file changes |
| All unit suites | `npm run test:unit` | Cross-module logic, shared state, or changes that are hard to classify |
| Full release | `npm run test:full` | Releases and high-risk startup, build, storage, import/export, or core workflow changes |

`npm test` builds a plan from working-tree changes, or from the latest commit when the tree is clean. Files can also be supplied explicitly:

```bash
npm run test:affected -- src/core/waterways.ts src/features/waterways/controller.ts
```

The affected plan always runs `git diff --check`. TypeScript changes receive a type check; changed unit files run themselves; core, UI, runtime, and adapter files select related suites. UI changes print a visual-test reminder, while runtime and release changes print a full-release reminder without forcing heavyweight checks into every development iteration.

Visual and real-Chrome checks require an environment that can launch a browser. A restricted sandbox may not run them. A release must not treat missing browser execution as a pass.

### Map Preview and Geo API

```bash
npm run build:preview
python3 tests/browser/test_map_preview.py
npm run test:unit -- test_map_preview.js test_geo_api.js
npm run build:web
python3 tests/browser/test_geo_api_browser.py
```

The preview uses GPU-enabled Chrome, a shared 216k-point fixture, controlled raster responses, and actual pointer/touch input. CI may use SwiftShader for WebGL compatibility. The geo API browser test starts a localhost Fastify process with mocked upstream responses. Both checks run in the full release pipeline.

## Testing Principles

1. `src/` is the behavior source of truth; tests do not treat generated HTML as editable implementation.
2. `index.html` and `hiking-trail-mapper.html` have different roles and must no longer be asserted byte-identical.
3. Bootstrap must import `runtime/studio.ts` directly; tests reject raw imports, composers, script-execution bridges, and deleted owners.
4. Pure functions use Node unit tests; DOM/Canvas/Leaflet behavior uses browser tests; complete user workflows use E2E.
5. When behavior moves out of the direct runtime, preserve its behavior test, connect the typed controller/adapter, then delete the old implementation in the same change.

## Full Check

`tests/run_full_test_suite.sh` is the shared local and release-preparation entrypoint. It validates these layers:

### Phase 1: TypeScript and Temporary Vite Release

```bash
npm run typecheck
npm run check:generated
```

`check:generated` builds `.vite-build/` in read-only mode and checks that tracked `hiking-trail-mapper.html` is reproducible from current source. The full script also extracts the single inline module from the temporary HTML and validates its syntax with `node --check`.

Build contracts:

- The Vite entry is the root `index.html` shell.
- `index.html` contains only `#app`, product metadata, and `/src/main.ts`.
- `src/main.ts` imports styles and calls `bootstrapOutdoorRouteStudio()`.
- Bootstrap mounts the Workbench, loads vendors and typed modules through the Vite graph, then calls `startStudioRuntime()` directly.
- Temporary `.vite-build/index.html` references no external JavaScript/CSS assets.
- `.vite-build/hiking-trail-mapper.html` is an identical compatibility alias.
- `.vite-build/release.json` records product, version, date, hash, and entrypoints.

Do not restore the old “`index.html` must equal `hiking-trail-mapper.html`” test. The correct contract is that the former stays small and the latter is reproducible from current `src/` and build configuration.

### Phase 2: Node Units and Contracts

| Test | Primary coverage |
|------|------------------|
| `test_math.js` / `test_enrich.js` | Distance, elevation, stats, waypoint snapping, and content hashes |
| `test_core_contract.js` / `test_kml_core.js` | `src/core` exports, KML coordinates, `gx:Track`, waypoints, and import models |
| `test_storage_core.js` / `test_indexeddb_adapter.js` | IndexedDB snapshots and commit timing, Set serialization, per-group primary trails, and legacy restore |
| `test_project_archive.js` / `test_project_history.js` | Schema migration, input budgets, restore rollback, history branching, entry/byte bounds, and Undo/Redo |
| `test_storage_controller.js` / `test_file_import_controller.js` / `test_waypoint_controller.js` | Typed storage, import, waypoint controllers, and direct-runtime boundaries |
| `test_file_export_controller.js` | KML/Markdown models, ZIP/Blob adapters, export controller, and direct DOM boundary |
| `test_measure_controller.js` | Typed measurement session, drag suppression, compute invalidation, and direct-runtime boundary |
| `test_segment_controller.js` | Typed segment editing, camp renumbering, Day commit, and direct-runtime boundary |
| `test_day_preview_controller.js` | Typed Day-preview planning, selection lifecycle, and core/runtime boundary |
| `test_escape_controller.js` | Escape A/B snapping, direction-aware stats, thinning, commit/delete, and direct-runtime boundary |
| `test_measure_itinerary.js` | A/B measurement, segmentation, Day ranges, elevation layout, and render models |
| `test_performance_core.js` | Elevation segmentation, Canvas min/max downsampling, waypoint diffs, track revisions, touch targets, and reset planning |
| `test_app_architecture.js` | App state, feature controllers, adapters, and Workbench fit planning |
| `test_runtime_composition.js` | Direct-runtime startup contract and rejection of raw/composer/deleted-owner paths |
| `test_interaction_manager.js` | Session exclusivity, owner/session guards, AbortController, and timer/RAF cleanup |
| `test_interaction_runtime.js` | Runtime contracts wiring all five map modes to the unified interaction state machine |
| `test_render_scheduler.js` | Dirty-mask coalescing, fixed flush order, next-frame re-entry, and fit epochs |
| `test_render_runtime.js` | Seven-phase runtime wiring, elevation downsampling, marker diffs, and final-reset protection |
| `test_command_dialog.js` | Command registration/state/dispatch, four-surface wiring, and native-dialog safety, focus, and Escape |
| `test_ui_contract.js` / `test_safe_content.js` | Responsive Workbench, accessibility, and safe boundaries for imported text, URLs, images, and colors |
| `test_floating_panel_controller.js` / `test_toast_controller.js` | Floating-panel boundaries, persisted drag positions, reset behavior, and toast semantics, placement, timing, and disposal |
| `test_lightbox_controller.js` / `test_primary_mini_controller.js` / `test_map_inspection.js` | Image zoom/listener disposal, primary-card bounds and persistence, and transient inspection-marker lifecycle |
| `test_vite_entry.js` | Small shell, `main.ts`, `bootstrap.ts`, direct runtime, and single-file build |
| `test_release_pipeline.js` | Reproducible builds, release metadata, version tools, and the GitHub Pages workflow |
| `test_release_alignment.js` | Generated release behavior uses `src/core` without restoring duplicate core fallbacks |

All Node unit tests import `src/core/index.ts` directly; no test mirror or compatibility import bridge remains.

### Phase 3: Release Metadata

`python3 scripts/release/check_release_metadata.py` should verify:

- `package.json` / lockfile, `src/app/version.ts`, localization CHANGELOG, and README versions agree;
- the product name is Outdoor Route Studio;
- the shell title, runtime release metadata, and generated HTML comment agree;
- `release.json` matches the single-HTML hash and byte count;
- Vite, TypeScript, npm scripts, and Pages workflow paths are correct.

This phase validates only and must not rewrite business source.

### Phase 4: Static Browser Contracts

`tests/browser/test_static_release.py` reads both the shell and generated release and verifies at least:

- required DOM for `#app`, map, route sidebar, elevation dock, tool panels, and dialogs;
- matching Chinese and English i18n keys;
- Leaflet / fflate are present in the generated single file;
- no external script or style dependencies remain;
- the generated release contains Outdoor Route Studio boot markers and the direct runtime.

### Phase 5: Real-Chrome Functionality

`tests/browser/test_studio_browser.py` checks startup, imports, DOM updates, and core interactions in a real browser. It is followed by `test_large_project_performance.py`, which loads 12 trails, 216,000 points, and 96 waypoints to guard first-frame coalescing, Leaflet layer bounds, stable Marker reuse, elevation downsampling, reset latency, and heap use. Assertions should await `window.__OUTDOOR_ROUTE_STUDIO__.ready` so an intermediate boot state is not treated as failure.

Key coverage:

- IndexedDB restore performs exactly one valid fit;
- measure, segment, waypoint, escape, and Day preview are mutually exclusive;
- stale callbacks do not run after interaction cancellation/replacement;
- top menu, desktop/mobile activity rail, analysis bar, and Escape dispatch shared semantic commands;
- dialog cancel, confirm, Escape, and focus restoration;
- generated HTML has no runtime errors over `file://`.
- complete project restore validates and confirms first, preserves Day/waypoint/escape data, and requests one final reset.
- schema 1 backups migrate to schema 2; Undo/Redo buttons, shortcuts, branching, and failed-edit rollback agree.
- touch-jitter policy, 44px drag targets, and adaptive reset transitions remain usable in a real browser.

### Phase 6: End-to-End Workflows

`tests/e2e/test_end_to_end.py` covers empty startup, KML/ZIP import, deduplication, groups and primary trails, batch moves, reverse, delete, waypoint filters, Day/measure/segment, IndexedDB, complete-project archive round trips, i18n, export, and `file://`.

E2E tests assert user outcomes instead of manager private fields. Phase 2 protects manager internals.

### Phase 7: Real-Chrome Visual Regression

`tests/visual/capture_workbench.py` uses the same temporary release and real sample trail to validate 1440, 1024, 390, and 320 pixel layouts. It covers trail groups, long names, Day, measure, segment, stitch, waypoint dialogs and information cards, elevation collapse, and toast feedback. Missing screenshot states or failed geometry assertions fail the full check.

After all seven phases, the script performs a read-only release-consistency check:

- `.vite-build/index.html`, its compatibility alias, and the tracked release are byte-identical;
- the `release.json` hash and byte count match the temporary artifact;
- root `hiking-trail-mapper.html` has no hand-edited drift;
- Pages uploads the hosted PWA from `dist-web/`;
- docs, CHANGELOG, and release metadata have no version drift.

## Minimum Manager Test Sets

### InteractionManager

- Activating a new kind cancels and aborts the previous session.
- Events with mismatched owner, sessionId, or kind are rejected.
- One event object can be consumed at most once.
- A phase change clears RAF/delay work from the old phase.
- Cancel/dispose are idempotent and an old session cannot become current again.

### RenderScheduler

- Dirty flags are non-overlapping bits in a fixed order.
- Multiple invalidations in one frame schedule one RAF.
- Invalidations raised during flush run in the next frame.
- Fit keeps the latest request and invalidates old epoch guards.
- One scheduler owns all seven runtime refresh classes; legacy redraw entrypoints only raise dirty flags.
- Canvas downsampling retains full hit-test data, and unchanged regular markers retain their instances.
- Consecutive reset promises resolve `false` / `true`, with final bounds owned by the latest request.
- A throwing handler does not prevent cleanup of other phases; errors follow the aggregation contract.

### CommandRegistry

- Duplicate and empty command IDs are rejected.
- Disabled commands do not execute; checked state derives from context.
- Sync, async, and throwing dispatch each emit one lifecycle event.
- Dispose / unsubscribe are idempotent.

### DialogController

- User text goes through `textContent`; no `innerHTML` injection path exists.
- Confirm/prompt default, cancel, and danger states are correct.
- Escape matches native cancel behavior.
- Focus returns on close; destroy rejects new requests and clears pending dialogs.

## Responsive Workbench Testing

Cover at least wide desktop, narrow desktop, 390px, and 320px:

- Desktop side rail and mobile bottom bar expose the same four non-duplicated activities.
- Crossing breakpoints does not clone command handlers or double-dispatch.
- More/bottom sheets do not obscure critical map controls.
- Route sidebar, elevation dock, and tool panels do not overlap incoherently.
- Labels fit controls; the longest Chinese and English labels remain visible or intentionally truncate.
- Keyboard focus order, `aria-expanded`, and reduced-motion behavior remain correct.

Visual regression should use real sample KML and capture at least empty state, route list, Day, A/B measurement, two-day segmentation, dialogs, and the mobile sidebar.

## Android Device Acceptance

Automation covers 390×844, 360×800, 320×568, and landscape viewports, but it cannot replace a real device such as the vivo S30 mini. Run this checklist once before freezing a release:

1. Open both Pages and the downloaded single HTML in Chrome. After cache restore, confirm there is one reset and that the sidebar, bottom bar, and elevation dock do not cover the map.
2. Import projects around 50k, 100k, and 200k points. Switch groups, primary trails, and elevation/waypoint modes, then pan and zoom repeatedly without a blank screen or browser exit.
3. Exercise A/B measurement dragging, Day preview, segment apply/restore, waypoint creation, escape planning, and partial-trail stitching.
4. Export KML, itinerary, ZIP, and a complete project backup, then restore that backup. Days, waypoint images, escape plans, and workspace selection must match.
5. After one online launch, enable airplane mode and confirm that the app shell and local data still work. Satellite tiles still require a network connection and are not treated as guaranteed offline maps.

Record the device, Android/Chrome versions, project point count, result, and screenshots for failures. Simulated viewport coverage must not be reported as completed vivo device testing.

## Failure Diagnostics

```bash
# Managers and entry
node tests/unit/test_interaction_manager.js
node tests/unit/test_render_scheduler.js
node tests/unit/test_command_dialog.js
node tests/unit/test_vite_entry.js

# Core and generated artifact
node tests/unit/test_measure_itinerary.js
node tests/unit/test_storage_core.js
node tests/unit/test_release_alignment.js

# Release and browser
python3 scripts/release/check_release_metadata.py
python3 tests/browser/test_static_release.py
uv run --with websocket-client python3 tests/e2e/test_end_to_end.py
```

Use this judgment order:

1. Did implementation regress? Fix implementation first.
2. Was behavior intentionally changed? Update implementation, tests, and both language docs.
3. Is the generated artifact stale? Rebuild it; do not edit HTML by hand.
4. Is browser execution unavailable? Record the unrun check explicitly; do not report it as passing.

## Adding Tests

- Pure calculations: add Node units around the relevant `src/core` module.
- Managers: inject scheduler/RAF/document fakes and assert public contracts without real time.
- DOM and direct runtime: use `tests/browser`.
- Multi-step user workflows: use `tests/e2e`.
- Layout, occlusion, and breakpoints: use `tests/visual`.

After adding a test file, wire it into `npm run test:unit` or the full-check entrypoint. A test file that never runs in the pipeline is not complete.
