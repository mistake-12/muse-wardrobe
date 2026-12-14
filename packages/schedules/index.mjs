import { randomUUID } from 'node:crypto';
import { atomic, first, rows } from '../memory-a/sql.mjs';
import { content } from './content.mjs';
import {
  slot,
  local,
  nextSlot,
  quiet,
  validTime,
  plusDays,
  weekday,
} from './time.mjs';
export * from './content.mjs';
export * from './time.mjs';

const kinds = [
  'morning',
  'buyer',
  'sourcing',
  'price',
  'season',
  'weather_change',
  'laundry',
  'return',
];
const positive = (x) => Number.isSafeInteger(x) && x > 0;
const buyer = (s) => ['buyer', 'sourcing'].includes(s.kind);
const iso = (ms) => new Date(ms).toISOString();
const toTime = (t) => new Date(t).getTime();
const stop = 'aborted_revoked_or_paused';
const lockSchedule = (db, owner, id) =>
  first(
    db,
    `SELECT s.*,u.deleting FROM style_schedules s JOIN users u ON u.id=s.owner_id WHERE s.owner_id=$1 AND s.id=$2 FOR UPDATE OF s,u`,
    [owner, id],
  );
function gate(s, now, due, revision) {
  if (
    !s ||
    s.deleting ||
    !s.consent ||
    s.paused ||
    s.revoked_at ||
    s.revision !== revision
  )
    return stop;
  const rule = s.spec;
  if (rule.expiresAt && now >= Date.parse(rule.expiresAt)) return 'completed';
  const l = local(now, rule.timezone);
  if (
    rule.kind === 'morning' &&
    (now - due > Math.min(rule.staleWindowMinutes ?? 180, 180) * 60000 ||
      l.time > '10:30' ||
      l.date !== local(due, rule.timezone).date)
  )
    return 'skipped_stale_window';
  if (quiet(l.time, rule.quietHours)) return 'quiet_hours';
}
export function proposeSchedule(input, now = Date.now(), vocabulary = []) {
  const spec = { channel: 'inbox', driver: 'app', ...input };
  const { kind, channel, driver, quietHours, localTime, daysOfWeek, onceDate } =
    spec;
  if (
    (onceDate && plusDays(onceDate, 0) !== onceDate) ||
    (spec.staleWindowMinutes != null && !positive(spec.staleWindowMinutes))
  )
    throw Error('invalid_window');
  if (
    !kinds.includes(kind) ||
    !['app', 'forward'].includes(driver) ||
    !['inbox', 'push'].includes(channel) ||
    !validTime(localTime) ||
    (quietHours &&
      (!validTime(quietHours.start) || !validTime(quietHours.end))) ||
    (daysOfWeek &&
      (!Array.isArray(daysOfWeek) ||
        !daysOfWeek.length ||
        !daysOfWeek.every((d) => positive(d) && d <= 7))) ||
    (spec.expiresAt && !(Date.parse(spec.expiresAt) > now))
  )
    throw Error('invalid_schedule');
  if (kind === 'buyer' && daysOfWeek?.length !== 1)
    throw Error('weekly_required');
  if (buyer(spec)) {
    spec.hardAttributes ??= [];
    if (
      !positive(spec.budgetCapMinor) ||
      !/^[A-Z]{3}$/.test(spec.currency) ||
      !Array.isArray(spec.anchorGarmentIds) ||
      !spec.anchorGarmentIds.length ||
      !Array.isArray(spec.hardAttributes) ||
      ![spec.category, ...spec.hardAttributes].every((x) =>
        vocabulary.includes(x),
      ) ||
      (spec.limit != null && !positive(spec.limit))
    )
      throw Error('invalid_buyer');
    if (
      kind === 'sourcing' &&
      (!spec.expiresAt || !positive(spec.maxSearchRunsPerWeek))
    )
      throw Error('sourcing_limit_required');
  }
  if (
    ['season', 'return', 'laundry'].includes(kind) &&
    (!onceDate || !(kind === 'season' ? spec.season : spec.recordId))
  )
    throw Error('missing_reminder');
  if (kind === 'price' && !spec.snapshot?.skuId)
    throw Error('missing_snapshot');
  const next = nextSlot(spec, now);
  if (!next || (spec.expiresAt && next.ms >= Date.parse(spec.expiresAt)))
    throw Error('no_future_slot');
  return {
    kind: 'TaskCard',
    id: randomUUID(),
    spec,
    revision: 1,
    nextAt: iso(next.ms),
    status: 'draft',
    dstAdjustment: next.dstAdjustment,
  };
}

export class Scheduler {
  constructor(pool, ports, { clock = Date, vocabulary = [] } = {}) {
    this.pool = pool;
    this.ports = ports;
    this.clock = clock;
    this.vocabulary = vocabulary;
  }
  draft(spec) {
    return proposeSchedule(spec, this.clock.now(), this.vocabulary);
  }
  async enable(owner, draft) {
    if (draft.kind !== 'TaskCard' || draft.status !== 'draft')
      throw Error('invalid_draft');
    const plan = this.draft(draft.spec);
    return first(
      this.pool,
      `INSERT INTO style_schedules(id,owner_id,spec,next_at,consent)
 SELECT $1,id,$3,$4,true FROM users WHERE id=$2 AND NOT deleting RETURNING id,revision,next_at`,
      [draft.id, owner, plan.spec, plan.nextAt],
    );
  }
  async change(owner, id, revision, patch) {
    return atomic(this.pool, async (db) => {
      const s = await lockSchedule(db, owner, id);
      if (!s || s.revoked_at || revision !== s.revision)
        throw Error('stale_schedule');
      const paused = patch.paused ?? s.paused;
      const spec = { ...s.spec, ...patch.spec };
      if (
        spec.kind !== s.spec.kind ||
        spec.channel !== s.spec.channel ||
        spec.driver !== s.spec.driver
      )
        throw Error('new_subscription_required');
      const validated = patch.revoke || paused ? null : this.draft(spec);
      if (!validated && patch.spec) throw Error('separate_pause_and_edit');
      const next = validated?.nextAt ?? null;
      return first(
        db,
        `UPDATE style_schedules SET spec=$2,next_at=$3,paused=$4,consent=$5,revoked_at=$6,revision=revision+1 WHERE id=$1 RETURNING id,revision,next_at`,
        [
          id,
          spec,
          next,
          paused,
          !patch.revoke && s.consent,
          patch.revoke ? iso(this.clock.now()) : null,
        ],
      );
    });
  }
  async inbox(owner, id = null) {
    return rows(
      this.pool,
      `SELECT r.id,r.schedule_id,r.due_at,r.dst_adjustment,r.status,CASE WHEN r.status='sent' THEN r.result END AS result,o.state,o.sent_at FROM schedule_runs r LEFT JOIN style_outbox o ON r.id=o.run_id WHERE r.owner_id=$1 AND ($2::uuid IS NULL OR r.schedule_id=$2) ORDER BY r.due_at DESC`,
      [owner, id],
    );
  }
  async preview(owner, spec) {
    const now = this.clock.now();
    const s = this.draft(spec);
    return content(owner, s.spec, this.ports, {
      date: local(now, spec.timezone).date,
      now,
      history: [],
    });
  }
  async tick() {
    const due = await rows(
      this.pool,
      "SELECT id,owner_id,next_at FROM style_schedules WHERE next_at<=$1 AND spec->>'driver'='app' ORDER BY next_at",
      [iso(this.clock.now())],
    );
    for (const s of due) await this.run(s.owner_id, s.id, s.next_at, 'app');
    await this.recover();
  }
  // Forward is called only after K's identity bridge authenticates the callback.
  async run(owner, id, dueAt, driver) {
    const due = toTime(dueAt);
    const claim = await atomic(this.pool, async (db) => {
      const s = await lockSchedule(db, owner, id);
      const now = this.clock.now();
      if (
        !s?.next_at ||
        s.spec.driver !== driver ||
        toTime(s.next_at) !== due ||
        due > now
      )
        return;
      const rule = s.spec,
        date = local(due, rule.timezone).date;
      let status = gate(s, now, due, s.revision);
      const next = nextSlot(rule, now);
      const nextAt =
        next && (!rule.expiresAt || next.ms < Date.parse(rule.expiresAt))
          ? iso(next.ms)
          : null;
      await db.query('UPDATE style_schedules SET next_at=$2 WHERE id=$1', [
        id,
        nextAt,
      ]);
      if (!status && rule.kind === 'sourcing') {
        const monday = plusDays(date, 1 - weekday(date));
        const { n } = await first(
          db,
          'SELECT count(*)::int AS n FROM schedule_runs WHERE schedule_id=$1 AND local_date BETWEEN $2 AND $3',
          [id, monday, plusDays(monday, 6)],
        );
        if (n >= rule.maxSearchRunsPerWeek) status = 'weekly_limit';
      }
      const run = await first(
        db,
        `INSERT INTO schedule_runs(id,owner_id,schedule_id,due_at,local_date,rule_slot,revision,status,started_at,dst_adjustment)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING RETURNING id`,
        [
          randomUUID(),
          owner,
          id,
          iso(due),
          date,
          rule.localTime,
          s.revision,
          status ?? 'generating',
          iso(now),
          slot(date, rule.localTime, rule.timezone)?.dstAdjustment ?? null,
        ],
      );
      if (!run || status) return;
      const history = await rows(
        db,
        "SELECT result FROM schedule_runs WHERE schedule_id=$1 AND status='sent' AND result IS NOT NULL ORDER BY due_at DESC",
        [id],
      );
      return {
        runId: run.id,
        revision: s.revision,
        rule,
        context: { date, now, history: history.map((h) => h.result) },
      };
    });
    if (!claim) return;
    const { runId, rule, revision, context } = claim;
    let output;
    try {
      output = await content(owner, rule, this.ports, context);
    } catch {
      output = { status: 'source_failed' };
    }
    const pending = await atomic(this.pool, async (db) => {
      const live = await lockSchedule(db, owner, id);
      const status =
        gate(live, this.clock.now(), due, revision) ?? output.status;
      const r = await first(
        db,
        "UPDATE schedule_runs SET status=$2,result=$3 WHERE id=$1 AND status='generating' RETURNING id",
        [runId, status ?? 'pending', status ? null : output.result],
      );
      if (!r || status) return false;
      await db.query(
        "INSERT INTO style_outbox(run_id,channel,state) VALUES($1,$2,'pending') ON CONFLICT DO NOTHING",
        [runId, rule.channel],
      );
      return true;
    });
    if (pending) await this.deliver(runId);
  }
  async deliver(runId) {
    const work = await atomic(this.pool, async (db) => {
      const run = await first(db, 'SELECT * FROM schedule_runs WHERE id=$1', [
        runId,
      ]);
      if (!run || run.status !== 'pending') return;
      const s = await lockSchedule(db, run.owner_id, run.schedule_id);
      const now = this.clock.now();
      const out = await first(
        db,
        "SELECT * FROM style_outbox WHERE run_id=$1 AND state='pending' FOR UPDATE",
        [runId],
      );
      if (!out) return;
      let reason = gate(s, now, toTime(run.due_at), run.revision);
      if (!reason && ['return', 'laundry'].includes(s.spec.kind)) {
        const record = await first(
          db,
          'INSERT INTO lifecycle_notices VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING record_id',
          [run.owner_id, s.spec.recordId, s.spec.onceDate],
        );
        if (!record) reason = 'duplicate_reminder';
      }
      const state =
        reason ?? (out.channel === 'inbox' ? 'sent' : 'delivery_unconfirmed');
      await db.query(
        'UPDATE style_outbox SET state=$2,sent_at=$3 WHERE run_id=$1',
        [runId, state, state === 'sent' ? iso(now) : null],
      );
      await db.query(
        'UPDATE schedule_runs SET status=$2,result=CASE WHEN $3 THEN NULL ELSE result END WHERE id=$1',
        [runId, state, Boolean(reason)],
      );
      return state === 'delivery_unconfirmed' ? run : null;
    });
    if (work) {
      // Durable unknown before the network boundary. Recheck under the row lock at send.
      return atomic(this.pool, async (db) => {
        const s = await lockSchedule(db, work.owner_id, work.schedule_id);
        const reason = gate(
          s,
          this.clock.now(),
          toTime(work.due_at),
          work.revision,
        );
        if (!reason) {
          try {
            const receipt = await this.ports.push(work.owner_id, work.result, {
              idempotencyKey: runId + '/push',
            });
            if (receipt?.delivered !== true) return;
          } catch {
            return;
          }
        }
        await db.query(
          'UPDATE style_outbox SET state=$2,sent_at=$3 WHERE run_id=$1',
          [runId, reason ?? 'sent', reason ? null : iso(this.clock.now())],
        );
        await db.query(
          'UPDATE schedule_runs SET status=$2,result=CASE WHEN $3 THEN NULL ELSE result END WHERE id=$1',
          [runId, reason ?? 'sent', Boolean(reason)],
        );
      });
    }
  }
  async recover() {
    await this.pool.query(
      "UPDATE schedule_runs SET status='source_unconfirmed' WHERE status='generating' AND started_at<$1",
      [iso(this.clock.now() - 15 * 60000)],
    );
    const pending = await rows(
      this.pool,
      "SELECT run_id FROM style_outbox WHERE state='pending'",
    );
    for (const row of pending) await this.deliver(row.run_id);
  }
}
