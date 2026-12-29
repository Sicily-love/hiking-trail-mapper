import {createGeoApi} from './app.ts';

const port = Number(process.env.ORS_API_PORT ?? 8787);
const host = process.env.ORS_API_HOST ?? '127.0.0.1';
if(!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('ORS_API_PORT must be between 1 and 65535');
const origins = (process.env.ORS_API_ORIGINS ?? 'http://localhost:5173,http://127.0.0.1:5173').split(',').map(value => value.trim()).filter(Boolean);
const api = await createGeoApi({origins});
await api.listen({port,host});
console.log(`Outdoor Route Studio geo API listening at ${host}:${port}`);
for(const signal of ['SIGINT','SIGTERM'] as const) process.once(signal, () => { void api.close().then(() => process.exit(0)); });
