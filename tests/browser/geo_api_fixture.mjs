import {createGeoApi} from '../../server/app.ts';
const api=await createGeoApi({origins:['null','http://127.0.0.1:'+process.argv[2]],timeoutMs:150,fetcher:async url=>{
  if(String(url).includes('open-meteo'))return Response.json({timezone:'Asia/Shanghai',daily:{time:['2026-09-04'],weather_code:[0]}});
  return Response.json({elements:[{type:'way',id:9,tags:{waterway:'river',name:'Mock river'},geometry:[{lat:29.71,lon:99.61},{lat:29.72,lon:99.62}]}]});
}});
await api.listen({host:'127.0.0.1',port:0});
console.log(JSON.stringify({port:api.server.address().port}));
process.on('SIGTERM',()=>void api.close().then(()=>process.exit(0)));
