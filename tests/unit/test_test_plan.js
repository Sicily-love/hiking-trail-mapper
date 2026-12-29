#!/usr/bin/env node
const assert = require('assert');
const path = require('path');
const {pathToFileURL} = require('url');

(async () => {
  const moduleUrl = pathToFileURL(path.join(__dirname, '..', 'test-plan.mjs')).href;
  const {createTestPlan} = await import(moduleUrl);
  const suites = [
    'test_app_architecture.js',
    'test_core_contract.js',
    'test_localization_content.js',
    'test_release_pipeline.js',
    'test_runtime_composition.js',
    'test_runtime_lifecycle.js',
    'test_runtime_ui_boundaries.js',
    'test_ui_contract.js',
    'test_vite_entry.js',
    'test_waterways.js',
    'test_workbench_ui.js',
  ];

  const docs = createTestPlan(['docs/TESTING.md', 'README.md'], suites);
  assert.strictEqual(docs.onlyDocumentation, true);
  assert.strictEqual(docs.needsTypecheck, false);
  assert.deepStrictEqual(docs.suites, []);

  const core = createTestPlan(['src/core/waterways.ts'], suites);
  assert.strictEqual(core.needsTypecheck, true);
  assert.deepStrictEqual(core.suites, ['test_core_contract.js', 'test_waterways.js']);

  const ui = createTestPlan(['src/styles/waterways.css', 'src/ui/layout/workbench.ts'], suites);
  assert.strictEqual(ui.visualSensitive, true);
  assert.deepStrictEqual(ui.suites, ['test_ui_contract.js', 'test_waterways.js', 'test_workbench_ui.js']);

  const runtime = createTestPlan(['src/app/runtime/studio.ts'], suites);
  assert.strictEqual(runtime.releaseSensitive, true);
  assert(runtime.suites.includes('test_runtime_composition.js'));
  assert(runtime.suites.includes('test_runtime_lifecycle.js'));
  assert(runtime.suites.includes('test_runtime_ui_boundaries.js'));

  const changedTest = createTestPlan(['tests/unit/test_waterways.js'], suites);
  assert.deepStrictEqual(changedTest.suites, ['test_waterways.js']);

  console.log('test_test_plan: ok');
})().catch(error => {
  console.error(error);
  process.exit(1);
});
