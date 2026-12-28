import { one } from '../db/index.mjs';
import {
  enqueueDueRecommendations,
  memberFiveCadence,
} from './member-five.mjs';

// Server-side provisioning only. Never reuse Managed credentials or accept a client-supplied owner.
export async function provisionForward(pool, owner, id, forward, send = fetch) {
  const { token, identityId, templateId, environmentId } = forward;
  if (
    !token ||
    !/^idn_[\w-]+$/.test(identityId) ||
    !/^tmpl_[\w-]+$/.test(templateId) ||
    !/^env_[\w-]+$/.test(environmentId)
  )
    throw Error('Missing Forward configuration');
  const s = await one(
    pool,
    `SELECT s.* FROM schedules s JOIN users u ON u.id=s.owner_id
 WHERE s.id=$1 AND s.owner_id=$2 AND NOT s.paused AND s.confirmed_at IS NOT NULL AND NOT u.deleting
 AND s.next_run_at IS NOT NULL AND (s.ends_at IS NULL OR s.ends_at>now())`,
    [id, owner],
  );
  if (
    !s ||
    !Object.hasOwn(memberFiveCadence, s.kind) ||
    memberFiveCadence[s.kind] !== s.cron_or_rule
  )
    throw Error('Inactive or unsupported delegation');
  const claim = await one(
    pool,
    `INSERT INTO forward_schedule_links(schedule_id,owner_id,identity_id,template_id,environment_id,revision)
 VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING schedule_id`,
    [id, owner, identityId, templateId, environmentId, s.revision],
  );
  if (!claim)
    throw Error('Forward link already exists or needs reconciliation');
  // An ambiguous POST is left pending. Never automatically repeat a potentially billed creation.
  const response = await send(
    'https://api.qoder.com.cn/api/v1/forward/schedules',
    {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        identity_id: identityId,
        template_id: templateId,
        environment_id: environmentId,
        name: 'MUSE ' + s.kind,
        initial_events: [
          {
            type: 'user.message',
            content: 'Trigger the linked MUSE delegation only.',
          },
        ],
        trigger_policy: {
          type: 'cron',
          expression: s.kind === 'daily_outfit' ? '30 7 * * *' : '0 10 * * 6',
          timezone: s.timezone,
        },
        execution: {
          session_mode: 'new_session',
          max_concurrent_runs: 1,
          max_attempts: 1,
        },
      }),
    },
  );
  if (!response.ok) throw Error('Forward dispatch needs reconciliation');
  const remote = await response.json();
  if (
    !/^sched_[\w-]+$/.test(remote.id) ||
    remote.identity_id !== identityId ||
    remote.template_id !== templateId ||
    remote.environment_id !== environmentId
  )
    throw Error('Unexpected Forward binding');
  return one(
    pool,
    'UPDATE forward_schedule_links SET remote_id=$3 WHERE schedule_id=$1 AND owner_id=$2 RETURNING remote_id',
    [id, owner, remote.id],
  );
}
// Call only from an authenticated Forward integration. The business worker remains a fallback.
export function dispatchVerifiedForward(pool, trigger) {
  if (
    !/^sched_[\w-]+$/.test(trigger?.remoteId) ||
    !/^idn_[\w-]+$/.test(trigger?.identityId) ||
    !Number.isFinite(Date.parse(trigger?.scheduledFor))
  )
    throw Error('Invalid Forward trigger');
  return enqueueDueRecommendations(pool, trigger);
}
