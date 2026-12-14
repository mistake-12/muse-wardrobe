import { guardFatalErrors } from '../../packages/domain/redact.mjs';
import { pathToFileURL } from 'node:url';
import { setDefaultAutoSelectFamily } from 'node:net';
import { setDefaultResultOrder } from 'node:dns';
import { verifyRuntime, createPool } from '../../packages/db/index.mjs';
import { configFromEnv } from '../../packages/domain/config.mjs';
import { PrivateMedia } from '../api/media.mjs';
import { ManagedQoder } from '../../packages/qoder/client.mjs';
import {
  cleanWithdrawn,
  createDreamLookup,
  reconcileDream,
  syncMemoryJobs,
} from '../../packages/qoder/memory.mjs';
import { Worker } from './runtime.mjs';
import { SeedreamAdapter } from '../../packages/seedream/index.mjs';
import { verifyBindings } from '../../packages/qoder/skill-publisher.mjs';

async function maintenanceStep(step, run) {
  // Only internal diagnostics, HTTP status and SQLSTATE can cross this boundary.
  const report = (code, status, sqlState) =>
    console.error(
      JSON.stringify({
        metric: 'worker_maintenance_errors_total',
        step,
        delta: 1,
        code,
        status:
          Number.isInteger(status) && status >= 100 && status <= 599
            ? status
            : undefined,
        sqlState: /^\d{5}$/.test(sqlState) ? sqlState : undefined,
      }),
    );
  try {
    await run(report);
  } catch (error) {
    report(undefined, error?.status, error?.code);
  }
}

export async function maintainMemory({ pool, qoder, config, probes }) {
  if (!qoder || !config.memoryEnabled) return;
  if (config.dreamEnabled && probes.every(Boolean)) {
    const active = await pool.query(
      "SELECT DISTINCT r.id FROM memory_reviews r JOIN dream_jobs j ON j.review_id=r.id WHERE r.state IN ('running','withdrawn') AND j.status IN ('queued','dispatching','unconfirmed','running','reconciling')",
    );
    for (const { id } of active.rows)
      await maintenanceStep('reconcileDream', (onDiagnostic) =>
        reconcileDream({
          pool,
          client: qoder,
          jobId: id,
          accounts: probes,
          lookupDream: createDreamLookup(qoder),
          onDiagnostic,
        }),
      );
  }
  const pending = await pool.query(
    'SELECT owner_id FROM memory_bindings WHERE cleanup_pending',
  );
  for (const { owner_id } of pending.rows)
    await cleanWithdrawn({ pool, client: qoder, owner: owner_id });
  await syncMemoryJobs({ pool, client: qoder });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  guardFatalErrors();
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
  const probes = ['U1', 'U2'].map((key) => {
    const prefix = 'MUSE_A_PROBE_' + key + '_';
    const token = process.env[prefix + 'TOKEN'],
      owner = process.env[prefix + 'OWNER'],
      store = process.env[prefix + 'STORE'];
    if (owner && store && token)
      return { owner, store, client: new ManagedQoder({ accessToken: token }) };
  });
  let lastMaintenance = 0;
  try {
    while (!worker.stopping) {
      const ran = await worker.runOnce();
      if (Date.now() - lastMaintenance > 30000) {
        await maintenanceStep('scheduler', () =>
          worker.integration.scheduler.tick(),
        );
        await maintenanceStep('cleanupMedia', () => worker.cleanupMedia());
        await maintenanceStep('maintainMemory', () =>
          maintainMemory({ pool, qoder, config, probes }),
        );
        lastMaintenance = Date.now();
      }
      if (!ran) await new Promise((r) => setTimeout(r, 500));
    }
  } finally {
    await pool.end();
  }
}
