import { loadEnv, readConfig } from './lib/config.js';
import { MemoryStore, RedisStore } from './lib/store.js';
import { createWeb } from './lib/web.js';

loadEnv();
let config;
try { config = readConfig(); } catch (e) { console.error(`Not starting:\n- ${e.message}`); process.exit(1); }
const store = config.redis ? new RedisStore(config) : new MemoryStore(config);
try { await store.ready(); } catch (e) { console.error(`Not starting: cannot use Redis (${e.message}). Check REDIS_HOST, REDIS_PORT and REDIS_PASSWORD.`); process.exit(1); }

const { server } = createWeb({ config, store });
server.on('error', (e) => { console.error(`Cannot open port ${config.port}: ${e.code}`); process.exit(1); });
server.listen(config.port, config.host, () => console.log(`Chipka Do: http://localhost:${config.port}${config.redis ? '' : ' (memory only, pastes are lost on restart)'}`));
const sweeper = setInterval(() => store.sweep().catch((e) => console.error('sweep:', e.message)), 60_000);

let closing = false;
function stop() {
  if (closing) return; closing = true; clearInterval(sweeper); setTimeout(() => process.exit(0), 5000).unref();
  server.close(async () => { await store.close(); process.exit(0); }); server.closeIdleConnections();
}
process.on('SIGTERM', stop); process.on('SIGINT', stop);
process.on('unhandledRejection', (e) => console.error('unhandled:', e?.message || e));
