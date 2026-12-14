import { randomUUID } from 'node:crypto';
import { one, all, transaction } from '../../packages/db/index.mjs';
import { requireUUID, fail } from '../../packages/domain/index.mjs';
import { assertDTO, replayReply } from '../../packages/domain/contracts-i0.mjs';
import { routeTool } from '../../packages/qoder/tool-registry.mjs';
import {
  catalog,
  getLook,
  executeLook,
  adoptLook,
} from '../../packages/looks/store.mjs';
import { answer, hold } from '../../packages/looks/conversation.mjs';
import { community } from '../../packages/community-a/service.mjs';

export function registerPhase({ route, pool, config, idempotent, validate }) {
  const sampleAllowed = config.devAuth && !config.production;
  async function conversation(db, req, lock = false) {
    const c = await one(
      db,
      'SELECT * FROM a_conversations WHERE owner_id=$1 AND id=$2' +
        (lock ? ' FOR UPDATE' : ''),
      [req.user.id, requireUUID(req.params.id)],
    );
    if (!c || (c.sample && !sampleAllowed))
      fail(404, 'not_found', '会话不存在');
    return c;
  }
  route('POST', '/conversations', (req, res) =>
    idempotent(req, res, async (db) => {
      validate('/conversations', 'post', req.body);
      if (!req.body) fail(400, 'invalid_request', '缺少会话参数');
      const sample = req.body.sample === true;
      if (sample && !sampleAllowed) fail(403, 'denied', '样例仅供本地开发使用');
      return one(
        db,
        'INSERT INTO a_conversations(id,owner_id,sample) VALUES($1,$2,$3) ON CONFLICT(owner_id,sample) DO UPDATE SET sample=excluded.sample RETURNING id,sample',
        [randomUUID(), req.user.id, sample],
      );
    }),
  );
  route('GET', '/conversations/:id/turns', (req) =>
    transaction(pool, async (db) => {
      const after = Number(req.query.after ?? 0);
      if (!Number.isSafeInteger(after) || after < 0)
        fail(400, 'invalid_cursor', '游标无效');
      const c = await conversation(db, req, true);
      const rows = await all(
        db,
        'SELECT prompt,reply,visual_index_map FROM turn_replies JOIN a_turn_inputs USING(owner_id,conversation_id,turn_id) WHERE owner_id=$1 AND conversation_id=$2 AND seq>$3 ORDER BY seq',
        [req.user.id, c.id, after],
      );
      const ctx = await catalog(db, req.user.id, c.sample);
      return {
        context: c.context,
        seq: c.seq,
        garments: [...ctx.garments.values()],
        turns: rows.map((r) => ({
          prompt: r.prompt,
          reply: replayReply(r.reply),
          visualIndexMap: r.visual_index_map,
        })),
      };
    }),
  );
  route('POST', '/conversations/:id/turns', async (req, res) => {
    assertDTO('PhaseTurn', req.body);
    if (hold(req.body.prompt)) {
      await conversation(pool, req);
      return { held: true, message: '保留当前版本，先看看。' };
    }
    return idempotent(req, res, async (db) => {
      const c = await conversation(db, req, true);
      return answer(
        db,
        c,
        req.user,
        req.body,
        config.phaseSearch ?? (c.sample ? undefined : config.searchProducts),
      );
    });
  });
  route('GET', '/looks/:id', (req) =>
    getLook(pool, req.user.id, requireUUID(req.params.id)),
  );
  async function versionFor(db, req, version) {
    const id = requireUUID(req.params.id);
    const look = await getLook(db, req.user.id, version);
    if (id !== look.lookId && id !== look.id)
      fail(404, 'not_found', '搭配不存在');
    return look;
  }
  route('POST', '/looks/:id/revisions', (req, res) =>
    idempotent(req, res, async (db) => {
      validate('/looks/{id}/revisions', 'post', req.body);
      const base = await versionFor(db, req, req.body.baseVersion);
      const ctx = await catalog(db, req.user.id);
      const result = await executeLook(db, ctx, 'revise_look', {
        ...req.body,
        evidenceRefs: base.evidenceRefs,
      });
      return result.data.look;
    }),
  );
  route('POST', '/looks/:id/adoptions', (req, res) =>
    idempotent(req, res, async (db) => {
      validate('/looks/{id}/adoptions', 'post', req.body);
      const look = await versionFor(db, req, req.body.version);
      return adoptLook(
        db,
        await catalog(db, req.user.id),
        look,
        req.body.draftRevision,
      );
    }),
  );
  route('POST', '/looks/tools', (req, res) =>
    idempotent(req, res, async (db) => {
      const { name, input } = assertDTO('PhaseAction', req.body);
      if (routeTool(name) !== 'looks') fail(403, 'denied', '工具不允许');
      return executeLook(db, await catalog(db, req.user.id), name, input);
    }),
  );
  route('POST', '/community/:action', async (req, res) => {
    const { action } = req.params;
    const work = (db) =>
      community(db, req.user.id, action, req.body, config.communityPolicy);
    // A cached read would defeat revocation. Membership and licenses must be checked on every access.
    if (
      [
        'room-view',
        'creator-adapt',
        'aggregate',
        'history',
        'signals',
        'import-view',
      ].includes(action)
    )
      return transaction(pool, work);
    return idempotent(req, res, work);
  });
}
