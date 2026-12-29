import { randomUUID } from 'node:crypto';
import { all, one, transaction } from '../db/index.mjs';
import { checkedId } from './forward.mjs';
import { QoderError } from './client.mjs';
import { withOwner, syncAll } from './memory.mjs';

function assertReceipt(dream, binding, job) {
  const principal = dream.inputs?.find((input) => input.type === 'identity_template');
  const sessions = dream.inputs?.find((input) => input.type === 'sessions')?.session_ids;
  if (
    dream.inputs?.length !== 2 ||
    principal?.identity_id !== binding.identity_id ||
    principal.template_id !== binding.template_id ||
    !Array.isArray(sessions) ||
    sessions.length !== job.session_ids.length ||
    !job.session_ids.every((id) => sessions.includes(id)) ||
    (job.remote_id && dream.id !== job.remote_id)
  )
    throw new Error('Unexpected Forward Dream receipt');
  checkedId(dream.id, 'drm_');
}

export async function forwardDreamStep(pool, client, task) {
  try {
    return await advanceDream(pool, client, task);
  } catch (error) {
    if (
      error instanceof QoderError &&
      !error.uncertain &&
      (!error.status || error.status === 429 || error.status >= 500) &&
      Date.now() - new Date(task.created_at).getTime() < 15 * 60000
    )
      return 'waiting';
    throw error;
  }
}

async function advanceDream(pool, client, task) {
  const owner = task.owner_id;
  return withOwner(pool, owner, async (db) => {
    const binding = await one(
      db,
      `SELECT f.* FROM forward_identities f JOIN users u ON u.id=f.owner_id
      WHERE f.owner_id=$1 AND f.template_id=$2 AND NOT u.deleting`,
      [owner, client.templateId],
    );
    if (!binding?.active_store_id) return 'no_sessions';
    const pending = await one(
      db,
      `SELECT d.*,t.status AS task_status FROM forward_dreams d
      JOIN tasks t ON t.id=d.task_id WHERE d.status IN ('dispatching','running','unconfirmed')`,
    );
    if (pending) {
      const abandoned = ['failed', 'unconfirmed', 'cancelled'].includes(pending.task_status);
      if (pending.owner_id !== owner || (pending.task_id !== task.id && !abandoned)) {
        if (abandoned) throw new Error('Another Dream must be reconciled');
        return 'waiting';
      }
      if (binding.active_store_id !== pending.input_store_id) throw new Error('Stale Dream input');
      const dream = pending.remote_id
        ? await client.getDream(pending.remote_id)
        : await client.findDream(pending.id);
      if (!dream) {
        if (Date.now() - new Date(pending.created_at).getTime() < 120000) return 'waiting';
        throw Object.assign(new Error('Unconfirmed Dream receipt'), { uncertain: true });
      }
      assertReceipt(dream, binding, pending);
      if (!pending.remote_id)
        await db.query("UPDATE forward_dreams SET status='running',remote_id=$1 WHERE id=$2", [
          dream.id,
          pending.id,
        ]);
      if (['pending', 'running'].includes(dream.status)) return 'waiting';
      if (['failed', 'cancelled', 'canceled'].includes(dream.status)) {
        await db.query("UPDATE forward_dreams SET status='failed' WHERE id=$1", [pending.id]);
        if (dream.error?.type === 'no_output') return 'no_output';
        throw new Error('Forward Dream failed');
      }
      const output = dream.outputs?.[0]?.memory_store_id;
      if (
        dream.status !== 'completed' ||
        dream.outputs?.length !== 1 ||
        !output ||
        (pending.output_store_id && pending.output_store_id !== output) ||
        output === binding.active_store_id ||
        (await client.defaultStore(binding.identity_id)) !== output
      )
        throw new Error('Forward Dream output does not match the mounted default');
      await db.query('UPDATE forward_dreams SET output_store_id=$1 WHERE id=$2', [
        output,
        pending.id,
      ]);
      await syncAll(db, client, owner, output);
      await transaction(pool, async (tx) => {
        const updated = await tx.query(
          `UPDATE forward_identities SET active_store_id=$1, generation=generation+1
          WHERE owner_id=$2 AND active_store_id=$3 AND generation=$4`,
          [output, owner, pending.input_store_id, binding.generation],
        );
        if (!updated.rowCount) throw new Error('Forward generation changed');
        await tx.query(
          "UPDATE forward_dreams SET status='promoted',output_store_id=$1 WHERE id=$2",
          [output, pending.id],
        );
      });
      if (pending.session_ids.length < 100) return 'completed';
      return 'waiting';
    }
    if (task.cancel_requested_at) return 'cancelled';
    const rows = await all(
      db,
      `SELECT a.qoder_session_id FROM agent_sessions a JOIN tasks t
      ON a.task_id=t.id AND a.owner_id=t.owner_id
      WHERE a.owner_id=$1 AND t.status='succeeded' AND t.type='styling'
      AND t.input_snapshot->'qoder'->>'mode'='forward'
      AND t.input_snapshot->'qoder'->>'templateId'=$2
      AND t.input_snapshot->>'consent_to_memory' IS DISTINCT FROM 'false'
      AND t.input_snapshot->>'scope' IS DISTINCT FROM 'session_only'
      AND t.created_at<=$3 AND ($4::boolean=false OR t.updated_at>=now()-interval '7 days')
      AND NOT EXISTS (SELECT 1 FROM forward_dreams d WHERE d.owner_id=$1
        AND d.status='promoted' AND d.session_ids ? a.qoder_session_id)
      ORDER BY t.created_at,t.id LIMIT 100`,
      [
        owner,
        client.templateId,
        task.created_at,
        task.input_snapshot.scope === 'incremental_weekly',
      ],
    );
    if (!rows.length) {
      const prior = await one(
        db,
        "SELECT id FROM forward_dreams WHERE task_id=$1 AND status='promoted'",
        [task.id],
      );
      return prior ? 'completed' : 'no_sessions';
    }
    const sessions = rows.map((row) => row.qoder_session_id);
    for (const id of sessions) {
      const session = client.verifySession(await client.getSession(id), binding.identity_id);
      if (session.id !== id) throw new Error('Unexpected Forward session ID');
    }
    const job = await one(
      db,
      `INSERT INTO forward_dreams(id,task_id,owner_id,input_store_id,session_ids,status)
      VALUES($1,$2,$3,$4,$5,'dispatching') ON CONFLICT DO NOTHING RETURNING *`,
      [randomUUID(), task.id, owner, binding.active_store_id, JSON.stringify(sessions)],
    );
    if (!job) return 'waiting';
    let receipt;
    try {
      receipt = await client.dream(binding.identity_id, sessions, job.input_store_id, job.id);
      assertReceipt(receipt, binding, job);
      await db.query("UPDATE forward_dreams SET status='running',remote_id=$1 WHERE id=$2", [
        receipt.id,
        job.id,
      ]);
    } catch (error) {
      const uncertain = !!receipt || error.uncertain === true;
      await db.query('UPDATE forward_dreams SET status=$1 WHERE id=$2', [
        uncertain ? 'unconfirmed' : 'failed',
        job.id,
      ]);
      if (uncertain) return 'waiting';
      throw error;
    }
    return 'waiting';
  });
}
