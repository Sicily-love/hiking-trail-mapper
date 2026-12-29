const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../../src/core/waterways.ts'), 'utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
const shim = {exports:{}};
new Function('module','exports',source)(shim,shim.exports);
const {parseWaterways,waterwayBoundsForTracks,waterwayQuery,waterwayQueryForBounds} = shim.exports;
const valid = {type:'way',id:1,tags:{waterway:'river','name:zh':'河流',name:'River',intermittent:'yes'},geometry:[{lat:29.7,lon:99.6},{lat:29.71,lon:99.61}]};
assert.equal(parseWaterways({elements:[valid]})[0].name,'河流');
assert.equal(parseWaterways({elements:[valid]})[0].intermittent,true);
assert.equal(parseWaterways({elements:[{...valid,geometry:[{lat:NaN,lon:0},{lat:1,lon:1}]}]}).length,0);
assert.equal(parseWaterways({elements:[{...valid,tags:{waterway:'drain'}}]}).length,0);
assert.equal(parseWaterways({elements:[valid,{...valid,tags:{...valid.tags,name:'Duplicate'}}]}).length,1);
assert.throws(()=>parseWaterways({elements:[],remark:'timeout'}));
assert.throws(()=>waterwayQuery([20,90,30,100]));
assert.throws(()=>waterwayQuery([30,100,29,99]));
assert.throws(()=>waterwayQuery([0,NaN,.1,.1]));
assert.match(waterwayQuery([29.7,99.6,29.8,99.7]),/river\|stream/);

const groupBounds = waterwayBoundsForTracks([
  [[29.70,99.60],[29.74,99.65],[29.78,99.68]],
  [[29.72,99.62],[29.73,99.64]],
]);
assert.ok(groupBounds.length >= 1 && groupBounds.length <= 16);
assert.ok(groupBounds.every(([south,west,north,east]) => north - south <= .25 && east - west <= .25));
assert.ok(groupBounds.some(([south,west,north,east]) => south < 29.70 && north > 29.70 && west < 99.60 && east > 99.60));
assert.throws(()=>waterwayBoundsForTracks([[[0,0],[10,10]]], {maxBoxes:2}));
assert.throws(()=>waterwayBoundsForTracks([]));
const groupedQuery = waterwayQueryForBounds(groupBounds);
assert.equal((groupedQuery.match(/way\[/g) || []).length, groupBounds.length);
assert.match(groupedQuery,/timeout:25/);

const read = relative => fs.readFileSync(path.join(__dirname, '../..', relative), 'utf8');
const controller = read('src/features/waterways/controller.ts');
const runtimeOwner = read('src/features/waterways/runtime-owner.ts');
const overpassAdapter = read('src/adapters/overpass-waterways.ts');
const leafletAdapter = read('src/adapters/leaflet-waterways.ts');
const panel = read('src/ui/map-layers-panel.ts');
const shell = read('src/ui/layout/ImportDialog.svelte');
assert.match(controller, /createWaterwaysController/);
assert.match(runtimeOwner, /createWaterwaysRuntime/);
assert.match(overpassAdapter, /createOverpassWaterwayClient/);
assert.match(leafletAdapter, /createLeafletWaterwaysLayer/);
assert.match(panel, /createMapLayersPanel/);
assert.match(shell, /id="waterways-import-slot"/);
assert.match(panel, /getElementById\('waterways-import-slot'\)/);
assert.ok(!panel.includes("querySelector('.project-restore-row')"));

console.log('Waterway parsing, trail corridors, and bounded queries passed');

(async () => {
  const {createWaterwaysController} = require('../../src/features/waterways/controller.ts');
  const {createWaterwayCacheStore} = require('../../src/adapters/overpass-waterways.ts');
  let time = 100_000;
  let group = 'A';
  let tracks = [[[29.7,99.6],[29.71,99.61]]];
  let pending = [];
  const row = parseWaterways({elements:[valid]})[0];
  const cache = createWaterwayCacheStore(null, () => time);
  const controller = createWaterwaysController({activeGroupName:() => group, activeGroupTracks:() => tracks, cache,
    now:() => time, client:{queryWaterways:(bounds, signal) => new Promise(resolve => pending.push({bounds, signal, resolve}))}});
  const first = controller.loadActiveGroup();
  assert.equal(controller.snapshot().loading,true);
  pending.shift().resolve([row]); await first;
  assert.equal(controller.snapshot().rows.length, 1);
  time += 10001;
  const refresh = controller.loadActiveGroup();
  assert.equal(pending.length,1,'manual refresh must query even with a fresh cache');
  const stale = pending.shift();
  group = 'B'; tracks = [[[30.7,100.6],[30.71,100.61]]]; controller.syncActiveGroup();
  assert.equal(stale.signal.aborted,true);
  stale.resolve([row]); await refresh;
  assert.equal(controller.snapshot().rows.length,0);
  group = 'Renamed A'; tracks = [[[29.7,99.6],[29.71,99.61]]]; controller.syncActiveGroup();
  assert.equal(controller.snapshot().rows.length,1,'cache identity is independent of group name');
  time += 8*86400000;
  assert.equal(cache.entries().length,0);
  for(let i=0;i<10;i++) cache.put({key:String(i),rows:[row],time});
  assert.equal(cache.entries().length,8);
  assert.ok(waterwayBoundsForTracks([[[30,179.99],[30,-179.99]]]).length <= 4);
  controller.destroy();
  console.log('Waterway controller: force refresh, abort, group identity, TTL, and cache budget passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
