import { guardFatalErrors } from '../../packages/domain/redact.mjs';
guardFatalErrors();
import { setDefaultAutoSelectFamily } from 'node:net';
import { setDefaultResultOrder } from 'node:dns';
import { verifyRuntime, createPool } from '../../packages/db/index.mjs';
import { configFromEnv } from '../../packages/domain/config.mjs';
import { PrivateMedia } from '../api/media.mjs';
import { ManagedQoder } from '../../packages/qoder/client.mjs';
import { syncMemoryJobs } from '../../packages/qoder/memory.mjs';
import { Worker } from './runtime.mjs';
import { SeedreamAdapter } from '../../packages/seedream/index.mjs';
import { verifyBindings } from '../../packages/qoder/skill-publisher.mjs';
// Some cloud networks fail the default IPv4/IPv6 connection race to Ark.
// Opt in per deployment; no retries or changes to request semantics.
if (process.env.OUTBOUND_IPV4_ONLY === 'true') {
  setDefaultAutoSelectFamily(false);
  setDefaultResultOrder('ipv4first');
}
const config = configFromEnv(process.env, { allowTeamDemo: true }),
  pool = createPool(config.databaseUrl);
await verifyRuntime(pool);
if (config.stylingEnabled) await verifyBindings(process.env);
const qoder = config.stylingEnabled
  ? new ManagedQoder({ accessToken: config.qoderToken })
  : null;
const worker = new Worker({
  pool,
  config,
  media: new PrivateMedia({
    root: config.mediaRoot,
    secret: config.sessionSecret,
  }),
  qoder,
  inspiration: null,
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
console.log(
  'MUSE worker started',
  config.archId,
  config.taskNamespace,
  config.buildId,
);
let lastMaintenance = 0;
try {
  while (!worker.stopping) {
    const ran = await worker.runOnce();
    if (Date.now() - lastMaintenance > 30000) {
      await worker.cleanupMedia();
      if (qoder) await syncMemoryJobs({ pool, client: qoder });
      lastMaintenance = Date.now();
    }
    if (!ran) await new Promise((r) => setTimeout(r, 500));
  }
} finally {
  await pool.end();
}
