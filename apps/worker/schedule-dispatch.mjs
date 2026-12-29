import { randomUUID } from 'node:crypto';
import { transaction, all } from '../../packages/db/index.mjs';
import { scheduleConfig, nextRun } from './muse2-tools-executor.mjs';

import { scheduledTasks as types } from '../../packages/domain/muse2.mjs';

export function dispatchDueSchedules(pool) {
  return transaction(pool, async db => {
    const rows = await all(db, `SELECT s.* FROM schedules s JOIN users u ON u.id=s.owner_id
      WHERE NOT s.paused AND NOT u.deleting AND s.next_run_at<=now()
      AND s.kind=ANY($1::text[])
      AND NOT EXISTS (SELECT 1 FROM forward_schedules f WHERE f.schedule_id=s.id)
      AND NOT EXISTS (SELECT 1 FROM tasks t WHERE t.schedule_id=s.id AND t.owner_id=s.owner_id
        AND t.status IN ('queued','running','waiting_tools','unconfirmed'))
      ORDER BY s.next_run_at LIMIT 20 FOR UPDATE OF s SKIP LOCKED`, [Object.keys(types)]);
    let queued = 0;
    for (const row of rows) {
      let config, next;
      try {
        config = scheduleConfig(row);
        next = nextRun(config);
      } catch {
        await db.query('UPDATE schedules SET paused=true WHERE id=$1', [row.id]);
        console.warn('Invalid schedule paused', row.id);
        continue;
      }
      const expired = config.conditions.cancelled || Date.parse(config.conditions.ends_at) <= Date.now();
      await db.query('UPDATE schedules SET next_run_at=$2 WHERE id=$1', [row.id, expired ? null : next]);
      if (expired || !types[row.kind]) continue;
      const type = types[row.kind];
      await db.query(`INSERT INTO tasks(id,owner_id,type,schedule_id,input_snapshot)
        VALUES($1,$2,$3,$4,$5)`, [randomUUID(), row.owner_id, type, row.id, {
        schedule_id: row.id, due_at: row.next_run_at, schedule_revision: row.revision,
        ...(type === 'dream_review' ? {scope:'full_history'} : {}),
      }]);
      queued++;
    }
    return queued;
  });
}
