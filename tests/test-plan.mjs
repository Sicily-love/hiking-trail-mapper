import path from 'node:path';

const UNIT_PREFIX = 'test_';

const EXACT_UNIT_MAP = new Map([
  ['src/app/runtime/studio.ts', ['test_runtime_composition.js', 'test_runtime_lifecycle.js', 'test_runtime_ui_boundaries.js']],
  ['src/app/bootstrap.ts', ['test_runtime_composition.js', 'test_vite_entry.js']],
  ['src/main.ts', ['test_vite_entry.js']],
  ['src/ui/layout/app-shell.ts', ['test_ui_contract.js', 'test_workbench_ui.js']],
  ['src/ui/layout/workbench.ts', ['test_ui_contract.js', 'test_workbench_ui.js']],
  ['src/features/localization/translations.ts', ['test_localization_content.js', 'test_workbench_ui.js']],
]);

// Feature-level coverage for generic controller/owner filenames and cross-layer contracts.
const FEATURE_SUITES = [
  [/^server\/|features\/geo|adapters\/geo-api/, ['test_geo_api.js','test_waterways.js','test_weather_core.js']],
  [/map-preview|features\/map\/renderer/, ['test_map_preview.js','test_leaflet_rendering.js']],
  [/waterways|waterway-cache|MapLayerControls|map-layers-panel/, ['test_waterways.js','test_project_repository.js']],
  [/project-repository|features\/storage|core\/storage|indexed-db/, ['test_project_repository.js','test_storage_controller.js','test_storage_core.js','test_indexeddb_adapter.js']],
  [/features\/history|project-archive|project-model|project-store|project-selectors|project-actions/, ['test_project_history.js','test_project_archive.js','test_project_state.js','test_trail_controller.js','test_project_repository.js']],
  [/features\/files|ui\/import|workers\//, ['test_file_import_controller.js','test_file_export_controller.js','test_kml_core.js','test_kml_compute.js']],
  [/ui\/sidebar|features\/itinerary/, ['test_trail_controller.js','test_day_preview_controller.js','test_escape_controller.js','test_interaction_runtime.js']],
  [/features\/measure/, ['test_measure_controller.js','test_measure_itinerary.js','test_interaction_runtime.js']],
  [/features\/segment/, ['test_segment_controller.js','test_measure_itinerary.js','test_interaction_runtime.js']],
  [/features\/escape/, ['test_escape_controller.js','test_interaction_runtime.js']],
  [/features\/waypoint/, ['test_waypoint_controller.js','test_interaction_runtime.js']],
  [/features\/stitch/, ['test_workbench_ui.js', 'test_performance_core.js','test_interaction_runtime.js']],
  [/features\/map|adapters\/leaflet/, ['test_leaflet_rendering.js','test_map_safe_area.js','test_render_runtime.js']],
  [/features\/elevation/, ['test_elevation_canvas_renderer.js','test_render_runtime.js']],
];

const RELEASE_FILES = /^(?:package(?:-lock)?\.json|vite\.config\.[^/]+|index\.html|scripts\/build\/|scripts\/release\/|src\/app\/version\.ts|src\/app\/bootstrap\.ts|src\/main\.ts|public\/|\.github\/workflows\/)/;
const UI_FILES = /^(?:src\/ui\/|src\/styles\/|src\/features\/localization\/)/;
const RUNTIME_FILES = /^src\/app\/runtime\//;

function normalizeFile(file) {
  return file.replaceAll('\\', '/').replace(/^\.\//, '');
}

function matchingSuiteForSource(file, availableSuites) {
  const basename = path.posix.basename(file).replace(/\.(?:ts|mts|js|mjs|css)$/, '');
  const candidate = `${UNIT_PREFIX}${basename.replaceAll('-', '_')}.js`;
  return availableSuites.has(candidate) ? candidate : null;
}

export function createTestPlan(inputFiles, availableSuiteNames) {
  const files = [...new Set(inputFiles.map(normalizeFile).filter(Boolean))].sort();
  const availableSuites = new Set(availableSuiteNames);
  const suites = new Set();
  let needsTypecheck = false;
  let releaseSensitive = false;
  let visualSensitive = false;

  for(const file of files) {
    if(file.startsWith('tests/unit/') && /^test_.*\.js$/.test(path.posix.basename(file))) {
      suites.add(path.posix.basename(file));
      continue;
    }

    const directSuite = matchingSuiteForSource(file, availableSuites);
    if(directSuite) suites.add(directSuite);

    for(const suite of EXACT_UNIT_MAP.get(file) || []) {
      if(availableSuites.has(suite)) suites.add(suite);
    }

    for(const [pattern, related] of FEATURE_SUITES) {
      if(pattern.test(file)) for(const suite of related) if(availableSuites.has(suite)) suites.add(suite);
    }

    if(/^(?:src|server)\/.*\.(?:ts|mts|svelte)$/.test(file) || /^(?:vite\.config\.|scripts\/.*\.(?:ts|mts|mjs|js))/.test(file)) {
      needsTypecheck = true;
    }

    if(file.startsWith('src/core/')) {
      if(availableSuites.has('test_core_contract.js')) suites.add('test_core_contract.js');
      if(!directSuite && !FEATURE_SUITES.some(([pattern]) => pattern.test(file))) {
        for(const suite of ['test_math.js','test_performance_core.js','test_app_architecture.js']) if(availableSuites.has(suite)) suites.add(suite);
      }
    }

    if(file.startsWith('src/adapters/')) {
      if(availableSuites.has('test_app_architecture.js')) suites.add('test_app_architecture.js');
    }

    if(UI_FILES.test(file)) {
      visualSensitive = true;
      for(const suite of ['test_ui_contract.js', 'test_workbench_ui.js']) {
        if(availableSuites.has(suite)) suites.add(suite);
      }
    }

    if(RUNTIME_FILES.test(file)) {
      releaseSensitive = true;
      for(const suite of ['test_runtime_composition.js', 'test_runtime_ui_boundaries.js']) {
        if(availableSuites.has(suite)) suites.add(suite);
      }
    }

    if(RELEASE_FILES.test(file) || file.startsWith('src/workers/') || file.startsWith('server/') || file.startsWith('src/map-preview/') || file === 'map-preview.html') {
      releaseSensitive = true;
      for(const suite of ['test_vite_entry.js', 'test_release_pipeline.js']) {
        if(availableSuites.has(suite)) suites.add(suite);
      }
    }
  }

  const onlyDocumentation = files.length > 0 && files.every(file =>
    /^(?:docs\/|examples\/|README(?:\.[^/]+)?\.md$|CHANGELOG\.md$|LICENSE$)/.test(file)
  );

  return {
    files,
    needsTypecheck: needsTypecheck && !onlyDocumentation,
    onlyDocumentation,
    releaseSensitive,
    suites: [...suites].sort(),
    visualSensitive,
  };
}
