#!/usr/bin/env node
import {readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const directory = path.dirname(fileURLToPath(import.meta.url));
const availableTests = readdirSync(directory)
  .filter(name => /^test_.*\.js$/.test(name))
  .sort((left, right) => left.localeCompare(right));

const requestedTests = process.argv.slice(2).map(value => {
  const filename = path.basename(value);
  return filename.endsWith('.js') ? filename : `${filename}.js`;
});

const unknownTests = requestedTests.filter(name => !availableTests.includes(name));
if(unknownTests.length) {
  console.error(`Unknown unit suite${unknownTests.length === 1 ? '' : 's'}: ${unknownTests.join(', ')}`);
  process.exit(2);
}

const tests = requestedTests.length ? [...new Set(requestedTests)] : availableTests;

for(const test of tests) {
  const result = spawnSync(process.execPath, [path.join(directory, test)], {stdio:'inherit'});
  if(result.status !== 0) process.exit(result.status || 1);
}

console.log(`\nUnit suites: ${tests.length}/${tests.length} passed${requestedTests.length ? ' (targeted)' : ''}`);
