const assert = require('node:assert/strict');
const {indexedDB} = require('fake-indexeddb');
const {openIndexedDbDatabase, executeIndexedDbOperation} = require('../../src/adapters/indexed-db.ts');
const {createIndexedDbProjectRepository, PROJECT_STORES} = require('../../src/adapters/project-repository.ts');
const {createIndexedDbWaterwayCache} = require('../../src/adapters/indexeddb-waterway-cache.ts');

(async () => {
  const name = 'hiking_trail_db';
  const legacy = {trails:[{id:'a', name:'Old trail', group:'A', track:[[29,99,1000],[29.01,99.01,1100]], waypoints:[{id:'camp', tag:'camp', lat:29, lng:99}], day_meta:[{d:1}], escape_routes:[{id:'escape'}]}], activeGroup:'A', activeTrails:['a'], primaryByGroup:{A:'a'}};
  let db = await openIndexedDbDatabase(indexedDB, name, 1, ['trails']);
  await executeIndexedDbOperation(db, {kind:'write', mode:'readwrite', storeName:'trails', key:'main', value:legacy});
  db.close();
  db = await openIndexedDbDatabase(indexedDB, name, 2, PROJECT_STORES);
  const repo = createIndexedDbProjectRepository();
  const old = await repo.read(db);
  assert.deepEqual(old, legacy);
  await repo.write(db, {...old, title:'Migrated', workspace:{mode:'waypoint', showLabel:false}});
  const before = await executeIndexedDbOperation(db, {kind:'read', mode:'readonly', storeName:'trackGeometry', key:'a'});
  const competing = createIndexedDbProjectRepository();
  await competing.read(db);
  const next = await repo.read(db);
  next.trails[0].name = 'Renamed';
  const {IDBObjectStore} = require('fake-indexeddb');
  const originalPut = IDBObjectStore.prototype.put;
  let geometryWrites = 0;
  IDBObjectStore.prototype.put = function(...args) {
    if(this.name === 'trackGeometry') geometryWrites++;
    return originalPut.apply(this,args);
  };
  try { await repo.write(db,next); } finally { IDBObjectStore.prototype.put = originalPut; }
  assert.equal(geometryWrites,0);
  assert.deepEqual(await executeIndexedDbOperation(db, {kind:'read', mode:'readonly', storeName:'trackGeometry', key:'a'}), before);
  const actual = await createIndexedDbProjectRepository().read(db);
  assert.equal(actual.trails[0].name, 'Renamed');
  assert.equal(actual.title, 'Migrated');
  assert.equal(actual.workspace.showLabel, false);
  await assert.rejects(competing.write(db, legacy), /another tab/);
  assert.equal((await repo.read(db)).trails[0].name, 'Renamed');
  // Failed duplicate write must leave the previously committed project intact.
  await assert.rejects(repo.write(db,{trails:[...next.trails, ...next.trails]}), /Duplicate/);
  assert.equal((await repo.read(db)).trails.length, 1);
  await repo.clear(db);
  assert.deepEqual((await createIndexedDbProjectRepository().read(db)).trails, []);
  assert.deepEqual(await executeIndexedDbOperation(db,{kind:'read',mode:'readonly',storeName:'trails',key:'main'}),legacy);
  const water = createIndexedDbWaterwayCache(indexedDB, null, error => {throw error;});
  await water.ready;
  water.cache.put({key:'region', rows:[{id:1,name:'River',kind:'river',intermittent:false,points:[[29,99],[29.01,99.01]]}], time:Date.now()});
  // Wait for the write transaction to commit, then reconnect.
  for(let i=0;i<15;i++) await new Promise(resolve => setImmediate(resolve));
  water.dispose();
  const restoredCache = createIndexedDbWaterwayCache(indexedDB, null, error => {throw error;});
  await restoredCache.ready;
  assert.equal(restoredCache.cache.entries()[0].key, 'region');
  restoredCache.dispose(); db.close();
  console.log('Project repository: migration, incremental geometry, conflict, rollback, clear, and geo cache passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
