import { randomUUID } from 'node:crypto';
import { all, emitEvent, one, transaction } from '../db/index.mjs';
import { computeNextRunAt } from './delegation.mjs';

export const memberFiveCadence = {
  daily_outfit: '07:30',
  weekly_buyer: 'SAT 10:00',
};

export function nextMemberFiveRun(schedule, after = new Date()) {
  const next = computeNextRunAt(
    {
      kind: schedule.kind,
      enabled: !schedule.paused,
      cron_or_time: schedule.cron_or_rule,
      timezone: schedule.timezone,
    },
    after,
  );
  return next &&
    (!schedule.ends_at || +new Date(next) <= +new Date(schedule.ends_at))
    ? next
    : null;
}

export async function enqueueDueRecommendations(pool, trigger = null) {
  return transaction(pool, async (db) => {
    const schedules = await all(
      db,
      `
      SELECT s.* FROM schedules s JOIN users u ON u.id=s.owner_id
      WHERE s.kind IN ('daily_outfit','weekly_buyer') AND NOT s.paused
        AND NOT u.deleting AND s.next_run_at<=now()
        AND ($1::text IS NULL OR (s.next_run_at=$2 AND EXISTS (
          SELECT 1 FROM forward_schedule_links l WHERE l.schedule_id=s.id AND l.owner_id=s.owner_id
          AND l.remote_id=$1 AND l.identity_id=$3 AND l.revision=s.revision))) AND s.confirmed_at IS NOT NULL
      ORDER BY s.next_run_at,s.id LIMIT 20 FOR UPDATE OF s SKIP LOCKED`,
      [
        trigger?.remoteId ?? null,
        trigger?.scheduledFor ?? null,
        trigger?.identityId ?? null,
      ],
    );
    for (const schedule of schedules) {
      const due = schedule.next_run_at;
      const used = schedule.run_limit
        ? (
            await one(
              db,
              'SELECT count(*)::integer AS n FROM schedule_runs WHERE schedule_id=$1 AND scheduled_for IS NOT NULL',
              [schedule.id],
            )
          ).n
        : 0;
      const next =
        schedule.run_limit && used + 1 >= schedule.run_limit
          ? null
          : nextMemberFiveRun(schedule);
      await db.query('UPDATE schedules SET next_run_at=$2 WHERE id=$1', [
        schedule.id,
        next,
      ]);
      if (schedule.ends_at && +new Date(schedule.ends_at) <= Date.now())
        continue;
      if (schedule.run_limit && used >= schedule.run_limit) continue;
      const taskId = randomUUID();
      const run = await one(
        db,
        `
        INSERT INTO schedule_runs(id,schedule_id,owner_id,task_id,status,summary,scheduled_for)
        VALUES($1,$2,$3,$4,'queued','等待执行',$5)
        ON CONFLICT(schedule_id,scheduled_for) DO NOTHING RETURNING id`,
        [randomUUID(), schedule.id, schedule.owner_id, taskId, due],
      );
      if (!run) continue;
      const date = new Intl.DateTimeFormat('sv-SE', {
        timeZone: schedule.timezone,
        dateStyle: 'short',
      }).format(new Date(due));
      await db.query(
        `
        INSERT INTO tasks(id,owner_id,type,input_snapshot,schedule_id,status)
        VALUES($1,$2,$3,$4,$5,'queued')`,
        [
          taskId,
          schedule.owner_id,
          schedule.kind === 'daily_outfit'
            ? 'proactive_daily'
            : 'proactive_buyer',
          {
            automatic: true,
            date,
            scheduled_for: due,
            schedule_revision: schedule.revision,
          },
          schedule.id,
        ],
      );
      await emitEvent(db, taskId, 'task.updated', {
        task_id: taskId,
        status: 'queued',
      });
    }
  });
}

export async function recommendationInbox(db, owner) {
  return all(
    db,
    `
    SELECT r.id,r.scheduled_for,s.kind,s.title,r.summary,t.reply_envelope,s.timezone,
      (r.scheduled_for AT TIME ZONE s.timezone)::date=(now() AT TIME ZONE s.timezone)::date AS is_today
    FROM schedule_runs r JOIN schedules s ON s.id=r.schedule_id AND s.owner_id=r.owner_id
    JOIN tasks t ON t.id=r.task_id AND t.owner_id=r.owner_id
    WHERE r.owner_id=$1 AND r.scheduled_for IS NOT NULL AND r.status='succeeded'
    ORDER BY r.scheduled_for DESC,r.id LIMIT 30`,
    [owner],
  );
}
