import { randomUUID } from 'node:crypto';
import { all, one, transaction } from '../../packages/db/index.mjs';
import { scheduledTasks } from '../../packages/domain/muse2.mjs';
import { ensureForwardIdentity } from '../../packages/qoder/forward-bindings.mjs';
import { checkedId } from '../../packages/qoder/forward.mjs';
import { collectPages } from '../../packages/qoder/client.mjs';
import { scheduleConfig } from './muse2-tools-executor.mjs';

const instructions = {
  daily_outfit: '给一句今日穿搭配色建议',
  weekly_buyer: '给一句本周搭配选购原则',
  long_term_delegation: '给一句选购衣物的注意事项',
  price_drop: '给一句判断衣物是否值得买的建议',
  monthly_review: '给一句本月衣橱复盘建议',
  idle_activation: '给一句激活闲置衣物的建议',
};

export function triggerPolicy(schedule) {
  const { timezone, cron_or_time: rule } = scheduleConfig(schedule);
  const interval = /^every_(\d+)h$/.exec(rule);
  if (interval) return { type: 'interval', expression: 'PT' + interval[1] + 'H' };
  const time = /^(?:(\w{3}) )?(\d{2}):(\d{2})$/.exec(rule);
  const days = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  const expression = time
    ? [Number(time[3]), Number(time[2]), '*', '*', time[1] ? days.indexOf(time[1]) : '*'].join(' ')
    : rule;
  return { type: 'cron', expression, timezone };
}

function assertRun(run, mapping, templateId) {
  checkedId(run.id, 'srun_');
  if (
    run.identity_id !== mapping.identity_id ||
    run.template_id !== templateId ||
    run.schedule_id !== mapping.remote_id
  )
    throw new Error('Unmatched Forward run');
  return run;
}

async function provision(pool, client, config, row) {
  const binding = await ensureForwardIdentity(pool, client, row.owner_id);
  const tag = row.id + ':' + row.revision;
  const matches = (
    await collectPages((page) =>
      client.request(
        '/schedules?limit=100&identity_id=' +
          binding.identity_id +
          '&template_id=' +
          client.templateId +
          (page ? '&after_id=' + encodeURIComponent(page.afterId) : ''),
      ),
    )
  ).filter((schedule) => schedule.metadata?.muse_binding === tag && !schedule.archived_at);
  if (matches.length > 1) throw new Error('Multiple remote schedules');
  const schedule =
    matches[0] ??
    (await client.request('/schedules', {
      method: 'POST',
      body: {
        identity_id: binding.identity_id,
        template_id: client.templateId,
        environment_id: config.forwardEnvironmentId,
        name: 'MUSE · ' + row.kind + ' · ' + row.id.slice(-8) + '-' + row.revision,
        metadata: { muse_binding: tag },
        trigger_policy: triggerPolicy(row),
        execution: { session_mode: 'new_session', max_attempts: 1, timeout_ms: 90000 },
        initial_events: [
          {
            type: 'user.message',
            content:
              '定时执行：' +
              instructions[row.kind] +
              '。限四十字。不要调用自定义工具，不要创建任务、检索外部来源或虚构天气、衣物、价格。应用另行核对衣橱和商品。',
          },
        ],
      },
    }));
  if (
    schedule.archived_at ||
    schedule.identity_id !== binding.identity_id ||
    schedule.template_id !== client.templateId ||
    schedule.metadata?.muse_binding !== tag
  )
    throw new Error('Forward schedule ownership mismatch');
  await pool.query(
    `INSERT INTO forward_schedules(schedule_id,owner_id,remote_id,revision)
    VALUES($1,$2,$3,$4)`,
    [row.id, row.owner_id, checkedId(schedule.id, 'sched_'), row.revision],
  );
}

async function archive(pool, client, mapping) {
  const path = '/schedules/' + checkedId(mapping.remote_id, 'sched_');
  const remote = await client.request(path);
  if (
    remote.identity_id !== mapping.identity_id ||
    remote.template_id !== client.templateId ||
    remote.metadata?.muse_binding !== mapping.schedule_id + ':' + mapping.revision
  )
    throw new Error('Forward schedule ownership mismatch');
  if (!remote.archived_at) {
    const result = await client.request(path + '/archive', { method: 'POST' });
    if (!result.archived_at) throw new Error('Archive not confirmed');
  }
  await pool.query('DELETE FROM forward_schedules WHERE remote_id=$1', [mapping.remote_id]);
}

async function deliver(pool, client, mapping, row) {
  const query =
    '/schedule_runs?limit=100&trigger_type=schedule&identity_id=' +
    mapping.identity_id +
    '&schedule_id=' +
    mapping.remote_id;
  const page = await client.request(query);
  const runs = page.data.filter((run) => run.trigger_context?.type === 'schedule');
  const cursor = runs.findIndex((run) => run.id === mapping.last_run_id);
  const unseen = cursor < 0 ? runs : runs.slice(0, cursor);
  for (const run of unseen.reverse()) {
    assertRun(run, mapping, client.templateId);
    if (['pending', 'running'].includes(run.status)) break;
    await transaction(pool, async (db) => {
      const current = await one(
        db,
        `SELECT s.* FROM schedules s JOIN users u ON u.id=s.owner_id
        WHERE s.id=$1 AND s.owner_id=$2 AND NOT s.paused AND NOT u.deleting AND s.revision=$3
        FOR UPDATE OF s`,
        [row.id, row.owner_id, mapping.revision],
      );
      if (!current) return;
      const id = randomUUID();
      if (run.status === 'completed') {
        await db.query(
          'INSERT INTO tasks(id,owner_id,type,schedule_id,input_snapshot) VALUES($1,$2,$3,$4,$5)',
          [
            id,
            row.owner_id,
            scheduledTasks[row.kind],
            row.id,
            {
              schedule_id: row.id,
              schedule_revision: row.revision,
              forward_run: run.id,
              ...(row.kind === 'monthly_review' ? { scope: 'full_history' } : {}),
              due_at: run.triggered_at,
              forward_advice: suggestion(run),
            },
          ],
        );
      } else {
        await db.query(
          `INSERT INTO schedule_runs(id,schedule_id,owner_id,status,summary)
          VALUES($1,$2,$3,'failed','云端定时运行未成功，未执行商品查询。')`,
          [id, row.id, row.owner_id],
        );
      }
      await db.query('UPDATE forward_schedules SET last_run_id=$2 WHERE remote_id=$1', [
        mapping.remote_id,
        run.id,
      ]);
    });
  }
}

function suggestion(run) {
  return typeof run.result_payload === 'string' ? run.result_payload.trim().slice(0, 200) : '';
}

export async function syncForwardSchedules(pool, client, config) {
  const lock = await pool.connect();
  try {
    if (
      !(
        await one(
          lock,
          "SELECT pg_try_advisory_lock(hashtext('muse-forward-schedules')) AS acquired",
        )
      ).acquired
    )
      return;
    const rows =
      config.qoderMode === 'forward' && config.schedulerEnabled
        ? await all(
            pool,
            `SELECT s.* FROM schedules s JOIN users u ON u.id=s.owner_id
        WHERE NOT u.deleting AND NOT s.paused AND s.kind=ANY($1::text[])`,
            [Object.keys(scheduledTasks)],
          )
        : [];
    const mappings = await all(
      pool,
      `SELECT f.*,i.identity_id FROM forward_schedules f
      JOIN forward_identities i ON i.owner_id=f.owner_id WHERE i.template_id=$1`,
      [client.templateId],
    );
    const active = new Map(
      rows
        .filter((row) => {
          const end = row.cadence_label?.split(' · 至 ')[1];
          return !end || Date.parse(end) > Date.now();
        })
        .map((row) => [row.id, row]),
    );
    for (const mapping of mappings) {
      const row = active.get(mapping.schedule_id);
      try {
        if (!row || row.revision !== mapping.revision || row.owner_id !== mapping.owner_id) {
          await archive(pool, client, mapping);
        } else {
          active.delete(row.id);
          await deliver(pool, client, mapping, row);
        }
      } catch (error) {
        active.delete(mapping.schedule_id);
        console.error(
          'Forward schedule sync failed',
          mapping.schedule_id,
          error.code ?? error.status,
        );
      }
    }
    for (const row of active.values()) {
      try {
        await provision(pool, client, config, row);
      } catch (error) {
        console.error('Forward schedule setup failed', row.id, error.code ?? error.status);
      }
    }
  } finally {
    try {
      await lock.query("SELECT pg_advisory_unlock(hashtext('muse-forward-schedules'))");
    } finally {
      lock.release();
    }
  }
}

export async function manualForwardRun(worker, task) {
  if (worker.config.qoderMode !== 'forward' || !worker.config.schedulerEnabled)
    throw new Error('Forward scheduling disabled');
  const mapping = await one(
    worker.pool,
    `SELECT f.*,i.identity_id FROM forward_schedules f
    JOIN forward_identities i ON f.owner_id=i.owner_id JOIN schedules s ON s.id=f.schedule_id
    WHERE f.schedule_id=$1 AND f.owner_id=$2 AND s.owner_id=f.owner_id AND NOT s.paused
    AND s.revision=f.revision AND f.revision=$3 AND i.template_id=$4`,
    [
      task.schedule_id,
      task.owner_id,
      task.input_snapshot.schedule_revision,
      worker.forward.templateId,
    ],
  );
  if (!mapping) {
    if (Date.now() - new Date(task.created_at).getTime() < 60000) return null;
    throw new Error('Forward schedule has not synchronized');
  }
  const run = await worker.operation(
    task,
    'schedule-run:' + task.id,
    'qoder',
    'schedule_run',
    { schedule: mapping.remote_id },
    () =>
      worker.forward.request('/schedules/' + checkedId(mapping.remote_id, 'sched_') + '/run', {
        method: 'POST',
        idempotencyKey: task.id,
      }),
  );
  assertRun(run, mapping, worker.forward.templateId);
  const latest = assertRun(
    await worker.forward.request(
      '/schedule_runs/' + run.id + '?identity_id=' + mapping.identity_id,
    ),
    mapping,
    worker.forward.templateId,
  );
  if (latest.id !== run.id) throw new Error('Unmatched manual run ID');
  if (['pending', 'running'].includes(latest.status)) return null;
  if (latest.status !== 'completed') throw new Error('Forward run failed');
  return suggestion(latest);
}
