#!/usr/bin/env node
import {readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createTestPlan} from './test-plan.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const unitDirectory = path.join(root, 'tests', 'unit');
const explicitFiles = process.argv.slice(2).filter(value => !value.startsWith('-'));

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {cwd: root, stdio: 'inherit', ...options});
  if(result.status !== 0) process.exit(result.status || 1);
}

function captureGit(args) {
  const result = spawnSync('git', args, {cwd: root, encoding: 'utf8'});
  return result.status === 0 ? result.stdout : '';
}

function workingTreeFiles() {
  return captureGit(['status', '--porcelain=v1', '--untracked-files=all'])
    .split('\n')
    .filter(Boolean)
    .map(line => line.slice(3))
    .map(file => file.includes(' -> ') ? file.split(' -> ').at(-1) : file);
}

function latestCommitFiles() {
  return captureGit(['diff-tree', '--no-commit-id', '--name-only', '-r', 'HEAD'])
    .split('\n')
    .filter(Boolean);
}

const availableSuites = readdirSync(unitDirectory)
  .filter(name => /^test_.*\.js$/.test(name));
const changedFiles = explicitFiles.length ? explicitFiles : (workingTreeFiles().length ? workingTreeFiles() : latestCommitFiles());
const plan = createTestPlan(changedFiles, availableSuites);

console.log('Affected test plan');
console.log(`  Changed files: ${plan.files.length}`);

run('git', ['diff', '--check']);

if(plan.onlyDocumentation) {
  console.log('  Documentation-only change: formatting check passed; code tests skipped.');
  process.exit(0);
}

if(plan.needsTypecheck) {
  console.log('  Running TypeScript check');
  run('npm', ['run', 'typecheck']);
}

if(plan.suites.length) {
  console.log(`  Running ${plan.suites.length} related unit suite${plan.suites.length === 1 ? '' : 's'}`);
  run(process.execPath, [path.join(unitDirectory, 'run_unit_tests.mjs'), ...plan.suites]);
} else {
  console.log('  No related code suite selected.');
}

if(plan.visualSensitive) {
  console.log('  UI change detected: run npm run test:visual:capture when layout or overlap behavior changed.');
}
if(plan.releaseSensitive) {
  console.log('  Runtime/release change detected: run npm run test:full before publishing.');
}

console.log('Affected checks passed.');
