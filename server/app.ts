import Fastify from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import {parseWaterways, waterwayQueryForBounds} from '../src/core/waterways.ts';
import {buildOpenMeteoForecastUrl, parseOpenMeteoForecast, type CampWeatherForecast} from '../src/core/weather.ts';
import {GEO_LIMITS, GeoServiceError, normalizeWaterwayBounds, normalizeWeatherLocation, readBoundedJson, validateWaterwaysResponse, type WaterwaysResponse} from '../src/features/geo/contracts.ts';
import {createQueryCache} from './query-cache.ts';

const statusCodes = {invalid:400, timeout:504, 'rate-limit':429, unavailable:503, 'too-large':413};
const boundsSchema = {type:'array', minItems:1, maxItems:GEO_LIMITS.maxBoxes, items:{type:'array', minItems:4, maxItems:4, items:{type:'number'}}} as const;

export async function createGeoApi(options:{fetcher?:typeof fetch; origins?:string[]; timeoutMs?:number; rateMax?:number; now?:()=>number} = {}) {
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? Date.now;
  const api = Fastify({logger:false, bodyLimit:8192, requestTimeout:30000, ajv:{customOptions:{coerceTypes:false, removeAdditional:false}}});
  const allowed = new Set(options.origins ?? []);
  await api.register(cors, {origin:(origin, callback) => callback(null, !!origin && allowed.has(origin)), methods:['GET','POST','OPTIONS'], allowedHeaders:['Content-Type']});
  await api.register(rateLimit, {global:false, max:options.rateMax ?? 30, timeWindow:60_000});
  const waterways = createQueryCache<WaterwaysResponse>({ttlMs:24*60*60*1000, maxBytes:24_000_000, maxEntries:32, concurrency:4, timeoutMs:options.timeoutMs ?? 20_000, now});
  const weather = createQueryCache<CampWeatherForecast>({ttlMs:30*60*1000, maxBytes:8_000_000, maxEntries:64, concurrency:4, timeoutMs:options.timeoutMs ?? 12_000, now});
  api.addHook('onClose', async () => { waterways.close(); weather.close(); });
  api.setErrorHandler((error, _request, reply) => {
    const status = (error as {statusCode?:number} | null)?.statusCode;
    const code = error instanceof GeoServiceError ? error.code : status === 429 ? 'rate-limit' : status === 413 ? 'too-large' : status === 400 ? 'invalid' : 'unavailable';
    void reply.code(statusCodes[code]).send({error:code});
  });
  api.get('/healthz', async () => ({status:'ok'}));
  api.get('/api/v1/capabilities', async () => ({version:1, waterways:true, weather:true, limits:GEO_LIMITS}));
  api.post<{Body:{bounds:number[][]; refresh?:boolean}}>('/api/v1/geo/waterways/query', {
    config:{rateLimit:{}}, schema:{body:{type:'object', additionalProperties:false, required:['bounds'], properties:{bounds:boundsSchema, refresh:{type:'boolean'}}}},
  }, async request => {
    const bounds = normalizeWaterwayBounds(request.body.bounds);
    const key = JSON.stringify(bounds);
    return waterways.query(key, async signal => {
      const response = await fetcher('https://overpass.private.coffee/api/interpreter', {method:'POST', body:new URLSearchParams({data:waterwayQueryForBounds(bounds)}), signal});
      const rows = parseWaterways(await readBoundedJson(response,GEO_LIMITS.maxResponseBytes));
      const result:WaterwaysResponse = {version:1, source:'OpenStreetMap', fetchedAt:new Date(now()).toISOString(), bounds, rows};
      if(rows.length > GEO_LIMITS.maxRows || Buffer.byteLength(JSON.stringify(result)) > GEO_LIMITS.maxResponseBytes) throw new GeoServiceError('too-large');
      return validateWaterwaysResponse(result,bounds);
    }, request.body.refresh);
  });
  api.get<{Querystring:{lat:string; lng:string; elevationM?:string; refresh?:string}}>('/api/v1/weather/forecast', {
    config:{rateLimit:{}}, schema:{querystring:{type:'object', additionalProperties:false, required:['lat','lng'], properties:{lat:{type:'string', minLength:1, maxLength:24,pattern:'^-?\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?$'}, lng:{type:'string', minLength:1,maxLength:24,pattern:'^-?\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?$'}, elevationM:{type:'string',minLength:1,maxLength:16,pattern:'^-?\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?$'}, refresh:{type:'string',enum:['true','false']}}}},
  }, async request => {
    const location = normalizeWeatherLocation({lat:Number(request.query.lat), lng:Number(request.query.lng), elevationM:request.query.elevationM === undefined ? undefined : Number(request.query.elevationM)});
    const url = buildOpenMeteoForecastUrl(location);
    return weather.query(url, async signal => parseOpenMeteoForecast(await readBoundedJson(await fetcher(url,{signal}), 1_000_000), location, new Date(now())), request.query.refresh === 'true');
  });
  await api.ready();
  return api;
}
