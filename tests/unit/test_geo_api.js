const assert = require('node:assert/strict');
const {createGeoApi} = require('../../server/app.ts');
const {createGeoApiClient,resolveGeoApiBase} = require('../../src/adapters/geo-api.ts');
const {normalizeWaterwayBounds,GeoServiceError} = require('../../src/features/geo/contracts.ts');
const {createWaterwaysController} = require('../../src/features/waterways/controller.ts');
const {createQueryCache} = require('../../server/query-cache.ts');

(async () => {
  const bounds = [[29.7,99.6,29.8,99.7]];
  const fixture = {elements:[{type:'way',id:10,tags:{waterway:'river',name:'River'},geometry:[{lat:29.71,lon:99.61},{lat:29.72,lon:99.62}]}]};
  let calls = 0;
  let mode = 'normal';
  const api = await createGeoApi({origins:['http://localhost:5173'], rateMax:50, timeoutMs:100, fetcher:async (url,init) => {
    calls++;
    if(mode === 'timeout') return new Promise(() => {});
    if(mode === 'rate') return new Response('',{status:429});
    if(mode === 'empty') return Response.json({elements:[]});
    if(String(url).includes('open-meteo')) return Response.json({timezone:'Asia/Shanghai', daily:{time:['2026-09-04'],weather_code:[0]}});
    assert.ok(String(init.body).includes('waterway'));
    await new Promise(resolve => setTimeout(resolve,5));
    return Response.json(fixture);
  }});
  const post = (body={bounds}) => api.inject({method:'POST',url:'/api/v1/geo/waterways/query',payload:body});
  try {
    assert.equal((await api.inject('/healthz')).statusCode,200);
    assert.equal((await api.inject('/api/v1/capabilities')).json().waterways,true);
    assert.equal((await api.inject({url:'/api/v1/capabilities',headers:{origin:'http://localhost:5173'}})).headers['access-control-allow-origin'],'http://localhost:5173');
    assert.equal((await api.inject({url:'/api/v1/capabilities',headers:{origin:'https://other.example'}})).headers['access-control-allow-origin'],undefined);
    assert.equal((await post({bounds:[[0,0,10,10]]})).statusCode,400);
    assert.equal((await post({bounds,query:'arbitrary'})).statusCode,400);
    assert.equal((await post({bounds:Array(17).fill(bounds[0])})).statusCode,400);
    assert.equal((await post({bounds:[['29.7',99.6,29.8,99.7]]})).statusCode,400);
    const [first,second] = await Promise.all([post(),post({bounds:[...bounds,...bounds]})]);
    assert.equal(first.statusCode,200); assert.equal(second.statusCode,200); assert.equal(calls,1);
    assert.equal(first.json().rows[0].id,10); assert.equal(first.json().source,'OpenStreetMap');
    await post(); assert.equal(calls,1);
    await post({bounds,refresh:true}); assert.equal(calls,2);
    mode='empty'; const empty = await post({bounds,refresh:true}); assert.deepEqual(empty.json().rows,[]);
    mode='rate'; assert.equal((await post({bounds,refresh:true})).statusCode,429);
    mode='timeout'; assert.equal((await post({bounds,refresh:true})).statusCode,504);
    mode='normal';
    const client = createGeoApiClient('http://localhost:8787', async (url,init) => {
      const path = new URL(String(url));
      const result = await api.inject({method:init?.method || 'GET',url:path.pathname+path.search,payload:init?.body,headers:init?.headers});
      return new Response(result.body,{status:result.statusCode});
    });
    assert.equal((await client.capabilities()).weather,true);
    assert.equal((await client.waterwayProvider.queryWaterways(bounds,new AbortController().signal,{force:true}))[0].id,10);
    const forecast = await client.weatherClient.load({lat:29.7,lng:99.6,name:'Private camp'});
    assert.equal(forecast.days[0].date,'2026-09-04'); assert.equal(forecast.location.name,'Private camp');
    assert.equal(resolveGeoApiBase({href:'https://example.com/?geo-api=http://localhost:8787',protocol:'https:'}),null);
    assert.equal(resolveGeoApiBase({href:'file:///trail.html?geo-api=http://127.0.0.1:8787',protocol:'file:'}),'http://127.0.0.1:8787');
    const unavailable = createGeoApiClient('http://localhost:8787',async () => {throw new Error('offline');});
    await assert.rejects(unavailable.capabilities(), error => error.code === 'unavailable');
    const controller = createWaterwaysController({activeGroupName:()=> 'A', activeGroupTracks:()=>[[[29.7,99.6],[29.71,99.61]]],cache:{entries:()=>[],put(){}},client:unavailable.waterwayProvider});
    await controller.loadActiveGroup(); assert.equal(controller.snapshot().status,'unavailable'); controller.destroy();
    const limited = await createGeoApi({rateMax:1,fetcher:async () => Response.json(fixture)});
    try {
      assert.equal((await limited.inject({method:'POST',url:'/api/v1/geo/waterways/query',payload:{bounds}})).statusCode,200);
      assert.equal((await limited.inject({method:'POST',url:'/api/v1/geo/waterways/query',payload:{bounds}})).statusCode,429);
    } finally {await limited.close();}
    let time=0;
    const cache=createQueryCache({ttlMs:10,maxBytes:100,maxEntries:1,concurrency:1,timeoutMs:100,now:()=>time});
    assert.equal(await cache.query('A',async()=>1),1); assert.equal(await cache.query('A',async()=>2),1);
    time=11; assert.equal(await cache.query('A',async()=>2),2); await cache.query('B',async()=>3);
    assert.equal(await cache.query('A',async()=>4),4); cache.close();
    console.log('Geo API: validation, CORS, canonical coverage, coalescing, refresh, TTL, limits, timeout, empty, weather, and offline status passed');
  } finally {await api.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
