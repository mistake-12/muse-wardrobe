import { randomUUID } from 'node:crypto';
import { one } from '../../packages/db/index.mjs';
import { fail, requireUUID } from '../../packages/domain/index.mjs';

// This stage has no live transport. A mock handle cannot authorize a provider call.
export function registerRealtime({
  route,
  config,
  validate,
  idempotent,
  pool,
}) {
  const path = '/realtime-sessions';
  route('POST', path, async (req, reply) => {
    validate(path, 'post', req.body);
    return idempotent(
      req,
      reply,
      async (db) => {
        const { lookVersionId, itemRef, capability, model } = req.body;
        const look = await one(
          db,
          'SELECT slots FROM look_versions WHERE owner_id=$1 AND id::text=$2',
          [req.user.id, lookVersionId],
        );
        if (
          !look ||
          !Object.values(look.slots).some(
            (s) =>
              s.kind === itemRef.sourceKind &&
              (s.garmentId ?? s.snapshotId) === itemRef.itemId,
          )
        )
          fail(404, 'not_found', '记录不存在');
        if (config.ikawnLiveCallsEnabled)
          fail(503, 'live_disabled', '当前版本仅支持模拟会话');
        const sessionId = randomUUID(),
          expiresAt = new Date(Date.now() + 60000).toISOString();
        await db.query(
          'INSERT INTO realtime_mock_sessions(id,owner_id,look_version_id,expires_at) VALUES($1,$2,$3,$4)',
          [sessionId, req.user.id, lookVersionId, expiresAt],
        );
        return {
          sessionId,
          sessionToken: 'mock-' + sessionId,
          provider: 'ikawn',
          mode: 'mock',
          capability,
          model,
          expiresAt,
          heartbeatIntervalMs: 15000,
          estimatedQuotaUnits: 0,
        };
      },
      201,
    );
  });
  for (const action of ['heartbeat', 'connection']) {
    route('POST', path + '/:id/' + action, async (req) => {
      validate(path + '/{id}/' + action, 'post', req.body);
      const session = await one(
        pool,
        'SELECT expires_at FROM realtime_mock_sessions WHERE owner_id=$1 AND id=$2 AND closed_at IS NULL AND expires_at>now()',
        [req.user.id, requireUUID(req.params.id)],
      );
      if (!session) fail(404, 'not_found', '记录不存在');
      return { ok: true, expiresAt: session.expires_at };
    });
  }
  route('DELETE', path + '/:id', async (req) => {
    const closed = await one(
      pool,
      'UPDATE realtime_mock_sessions SET closed_at=COALESCE(closed_at,now()) WHERE owner_id=$1 AND id=$2 RETURNING id',
      [req.user.id, requireUUID(req.params.id)],
    );
    if (!closed) fail(404, 'not_found', '记录不存在');
    return { ok: true };
  });
}
