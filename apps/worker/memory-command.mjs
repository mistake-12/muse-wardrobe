import {
  guardFatalErrors,
  redactEvent,
} from '../../packages/domain/redact.mjs';
guardFatalErrors();
import { verifyRuntime, createPool, one } from '../../packages/db/index.mjs';
import { configFromEnv } from '../../packages/domain/config.mjs';
import { ManagedQoder } from '../../packages/qoder/client.mjs';
import {
  provisionMemory,
  syncMemoryJobs,
  cleanWithdrawn,
  startDream,
  reconcileDream,
} from '../../packages/qoder/memory.mjs';
import { prepareReview } from '../../packages/memory-a/review.mjs';
const [command, ownerOrJob, store] = process.argv.slice(2);
if (
  ![
    'provision',
    'bind',
    'sync',
    'cleanup',
    'preview',
    'dream',
    'reconcile-dream',
  ].includes(command)
)
  throw new Error(
    'Usage: memory-command.mjs provision OWNER | bind OWNER STORE | sync | cleanup OWNER | preview OWNER | dream OWNER CONFIRMED_REVIEW_ID | reconcile-dream REVIEW_ID',
  );
const config = configFromEnv(process.env),
  pool = createPool(config.databaseUrl),
  client = new ManagedQoder({ accessToken: config.qoderToken });
try {
  await verifyRuntime(pool);
  if (!config.memoryEnabled) throw new Error('arch-a memory disabled');
  let result;
  if (command === 'provision')
    result = await provisionMemory({ pool, client, owner: ownerOrJob });
  if (command === 'bind') {
    if (!/^memstore_[a-zA-Z0-9_-]+$/.test(store ?? ''))
      throw new Error('Invalid Memory Store ID');
    result = await one(
      pool,
      "INSERT INTO memory_bindings(owner_id,active_store_id) SELECT owner_id,$2 FROM provider_operations WHERE owner_id=$1 AND kind='memory_store' AND provider='qoder' AND state='done' AND output->>'id'=$2 ON CONFLICT(owner_id) DO NOTHING RETURNING owner_id,active_store_id",
      [ownerOrJob, store],
    );
    if (!result)
      throw Error('Missing verified owner/store receipt or already bound');
  }
  if (command === 'sync')
    result = { synced: await syncMemoryJobs({ pool, client }) };

  if (command === 'preview') result = await prepareReview(pool, ownerOrJob);
  if (command === 'cleanup')
    result = await cleanWithdrawn({ pool, client, owner: ownerOrJob });
  if (['dream', 'reconcile-dream'].includes(command)) {
    if (!config.dreamEnabled) throw Error('arch-a dream disabled');
    const accounts = ['U1', 'U2'].map((key) => {
      const token = process.env['MUSE_A_PROBE_' + key + '_TOKEN'];
      const owner = process.env['MUSE_A_PROBE_' + key + '_OWNER'];
      const store = process.env['MUSE_A_PROBE_' + key + '_STORE'];
      if (!token || !owner || !store)
        throw Error('missing dedicated A canary configuration');
      return { owner, store, client: new ManagedQoder({ accessToken: token }) };
    });
    result =
      command === 'dream'
        ? await startDream({
            pool,
            client,
            owner: ownerOrJob,
            reviewId: store,
            accounts,
          })
        : await reconcileDream({ pool, client, jobId: ownerOrJob, accounts });
  }
  console.log(JSON.stringify(redactEvent(result)));
} finally {
  await pool.end();
}
