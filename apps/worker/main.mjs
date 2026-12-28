import { enqueueDueRecommendations } from '../../packages/scheduler/member-five.mjs';
import { setDefaultAutoSelectFamily } from 'node:net';
import { setDefaultResultOrder } from 'node:dns';
import { createPool } from '../../packages/db/index.mjs';
import { configFromEnv } from '../../packages/domain/config.mjs';
import { PrivateMedia } from '../api/media.mjs';
import { ManagedQoder } from '../../packages/qoder/client.mjs';
import { syncMemoryJobs } from '../../packages/qoder/memory.mjs';
import { Worker } from './runtime.mjs';
import { SeedreamAdapter } from '../../packages/seedream/index.mjs';
import { EveryInfra } from '../../packages/inspiration/everyinfra.mjs';
import {
  JustOneApiClient,
  JustOneApiService,
  PostgresJustOneCacheStore,
  createJustOneInspirationProvider,
} from '../../packages/justoneapi/index.mjs';
// Some cloud networks fail the default IPv4/IPv6 connection race to Ark.
// Opt in per deployment; no retries or changes to request semantics.
if (process.env.OUTBOUND_IPV4_ONLY === 'true') {
  setDefaultAutoSelectFamily(false);
  setDefaultResultOrder('ipv4first');
}
const config = configFromEnv(process.env, { allowTeamDemo: true }),
  pool = createPool(config.databaseUrl);
const qoder = config.qoderToken
  ? new ManagedQoder({ accessToken: config.qoderToken })
  : null;
let justoneapi = null;
let cachePool = null;
if (config.sourceProvider === 'justoneapi' && config.justOneApiEnabled) {
  cachePool = createPool(config.databaseUrl);
  const cacheStore = new PostgresJustOneCacheStore(cachePool);
  await cacheStore.init();
  justoneapi = new JustOneApiService({
    client: new JustOneApiClient({
      apiKey: config.justOneApiKey,
      baseUrl: config.justOneApiBaseUrl,
      timeoutMs: config.justOneApiTimeoutMs,
    }),
    cacheStore,
    dailyLimit: config.justOneApiDailyLimit,
    monthlyLimit: config.justOneApiMonthlyLimit,
  });
} else if (config.everyinfraKey) {
  config.sourceProvider = 'everyinfra';
}
const everyinfra = config.everyinfraKey ? new EveryInfra({ apiKey: config.everyinfraKey }) : null;
const worker = new Worker({
  pool,
  config,
  media: new PrivateMedia({
    root: config.mediaRoot,
    secret: config.sessionSecret,
  }),
  qoder,
  justoneapi,
  everyinfra,
  inspiration: justoneapi
    ? createJustOneInspirationProvider(justoneapi)
    : everyinfra,
  seedream: config.tryonEnabled
    ? new SeedreamAdapter({ apiKey: config.arkKey, model: config.arkModel })
    : null,
});
process.on('SIGINT', () => {
  worker.stopping = true;
});
process.on('SIGTERM', () => {
  worker.stopping = true;
});
console.log('MUSE worker started');
let lastMaintenance = 0;
try {
  while (!worker.stopping) {
    const ran = await worker.runOnce();
    if (Date.now() - lastMaintenance > 30000) {
      if (config.schedulerEnabled) await enqueueDueRecommendations(pool);
      await worker.cleanupMedia();
      if (qoder && config.memoryEnabled) await syncMemoryJobs({ pool, client: qoder, includeStyle:config.dreamHistoryIsolationVerified });
      lastMaintenance = Date.now();
    }
    if (!ran) await new Promise((r) => setTimeout(r, 500));
  }
} finally {
  await Promise.all([pool.end(), cachePool?.end()]);
}
