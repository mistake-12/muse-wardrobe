import { createPool } from '../../packages/db/index.mjs';
import { configFromEnv } from '../../packages/domain/config.mjs';
import { createApp } from './app.mjs';
import {
  JustOneApiClient,
  JustOneApiService,
  PostgresJustOneCacheStore,
} from '../../packages/justoneapi/index.mjs';
import { IkawnMirrorClient } from '../../packages/seedream/index.mjs';
const config = configFromEnv(process.env),
  pool = createPool(config.databaseUrl);
// Provider constructors are lazy. Schema provisioning belongs to db:migrate.
// Search holds an idempotency transaction while the service reserves quota.
// Give the independent quota transaction its own pool to avoid pool starvation.
const cachePool = config.justOneApiEnabled
  ? createPool(config.databaseUrl)
  : undefined;
const justOneApiService = config.justOneApiEnabled
  ? new JustOneApiService({
      client: new JustOneApiClient({
        apiKey: config.justOneApiKey,
        baseUrl: config.justOneApiBaseUrl,
        timeoutMs: config.justOneApiTimeoutMs,
      }),
      cacheStore: new PostgresJustOneCacheStore(cachePool),
      dailyLimit: config.justOneApiDailyLimit,
      monthlyLimit: config.justOneApiMonthlyLimit,
    })
  : undefined;
const ikawnClient =
  config.ikawnEnabled && config.realtimeTryonEnabled
    ? new IkawnMirrorClient({
        apiKey: config.ikawnApiKey,
        baseUrl: config.ikawnBaseUrl,
      })
    : undefined;
const app = await createApp({
  pool,
  ...config,
  justOneApiService,
  ikawnClient,
});
await app.listen({ host: config.host, port: config.port });
console.log(`MUSE API listening on ${config.host}:${config.port}`);
let closing = false;
async function close() {
  if (closing) return;
  closing = true;
  await app.close();
  await Promise.all([pool.end(), cachePool?.end()]);
}
process.on('SIGINT', () => close());
process.on('SIGTERM', () => close());
