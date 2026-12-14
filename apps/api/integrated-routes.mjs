import { randomUUID } from 'node:crypto';
import { one, all } from '../../packages/db/index.mjs';
import {
  validAsset,
  owned,
  requireUUID,
} from '../../packages/domain/index.mjs';
import { getLook } from '../../packages/looks/store.mjs';
import { integrationManifest as sourceManifest } from '../../packages/products/integration-manifest.mjs';
import { createCirculation } from '../../packages/lifecycle/garment-circulation.mjs';
import { createStoreVisits } from '../../packages/lifecycle/instore-visit.mjs';
import style from '../../packages/memory-a/integration-manifest.mjs';
import { present, snapshot } from '../integration.mjs';

export function registerIntegration({
  route,
  pool,
  config,
  idempotent,
  integration: k,
  fail,
  validate,
}) {
  const { discoveryStore } = k.sources;
  const write = (method, path, fn, status = 200) =>
    route(method, path, (req, res) => {
      const key = path.replace(':id', '{id}');
      if (req.body !== undefined || method !== 'DELETE')
        validate(key, method.toLowerCase(), req.body);
      return idempotent(
        req,
        res,
        (db) => fn(db, req.user.id, req.body ?? {}, req),
        status,
      );
    });
  const tx = (db) => ({ transactionClient: db, query: db.query.bind(db) });
  const ctx = (db, req) => ({
    db,
    owner: req.user.id,
    timezone: req.user.timezone,
    id: req.params?.id,
    idempotencyKey: req.headers['idempotency-key'],
  });
  const consent = (value) => {
    if (value !== true) fail(403, 'confirmation_required', '请先确认本次操作');
  };
  route('GET', '/discovery', (req) =>
    k.discover(req.user.id, {
      season:
        req.query.season ??
        [
          '冬季',
          '冬季',
          '春季',
          '春季',
          '春季',
          '夏季',
          '夏季',
          '夏季',
          '秋季',
          '秋季',
          '秋季',
          '冬季',
        ][new Date().getUTCMonth()],
      occasion: req.query.occasion,
    }),
  );
  write(
    'POST',
    '/source-tasks',
    async (db, owner, { operation, args = {} }, req) => {
      if (!sourceManifest.agent.includes(operation))
        fail(400, 'unknown_source', '未知来源操作');
      const result = await k.execute(operation, args, ctx(db, req));
      if (operation === 'read_inspiration_note' && result.status === 'ok') {
        const noteId = randomUUID();
        await db.query(
          "INSERT INTO a_documents(owner_id,id,kind,data) VALUES($1,$2,'note',$3)",
          [owner, noteId, result.cards[0]],
        );
        return { ...result, noteId };
      }
      return result;
    },
  );
  route('GET', '/wear-stories', (req) =>
    discoveryStore(pool, req.user.id).experiences(req.query),
  );
  write(
    'POST',
    '/wear-stories',
    async (db, owner, b) => {
      await validAsset(db, b.mediaRef, owner);
      return discoveryStore(tx(db), owner).publish(b);
    },
    201,
  );
  write('DELETE', '/wear-stories/:id', async (db, owner, b, req) => ({
    removed: present(
      await discoveryStore(tx(db), owner).revoke(requireUUID(req.params.id)),
    ),
  }));
  write('POST', '/discovery/saves', async (db, owner, b) => {
    const p = await snapshot(db, owner, b.snapshotId);
    return {
      ref: await discoveryStore(tx(db), owner).save('wishlist_products', p),
    };
  });

  let photoRoute;
  for (const [key, action] of Object.entries(k.studio.actions)) {
    const [method, url] = key.split(' '),
      path = url.slice('/api/v1'.length);
    if (path === '/fit-tasks') continue;
    const handler = async (req, res) => {
      res.header('Cache-Control', 'no-store');
      const invoke = async (db) => {
        const c = ctx(db, req),
          b = req.body ?? {};
        if (path === '/fit-profile') {
          validate(path, 'put', b);
          consent(b.confirmed);
          await db.query(
            'SELECT pg_advisory_xact_lock(hashtextextended($1,0))',
            ['fit:' + c.owner],
          );
          await k.hydrate(db, c.owner);
          for (const ref of b.referenceGarments ?? []) {
            const g = await owned(db, 'garments', ref.id, c.owner);
            if (g.deleted_at || g.category !== ref.category) present(null);
          }
          const body = await action({ ...c, confirmed: true }, b);
          await db.query(
            'INSERT INTO a_fit_profiles(owner_id,data) VALUES($1,$2) ON CONFLICT(owner_id) DO UPDATE SET data=excluded.data',
            [c.owner, k.studio.fit.privateProfile(c.owner, true)],
          );
          return { body, status: 200 };
        }
        if (path === '/realtime-sessions') validate(path, 'post', b);
        if (path === '/tryon-consents' || path === '/tryon-tasks') {
          if (path === '/tryon-consents') validate(path, 'post', b);
          else if (!['single', 'outfit'].includes(b.mode))
            fail(422, 'invalid_mode', '请选择试穿模式');
          if (b.personRef) await validAsset(db, b.personRef, c.owner, 'person');
          c.accepted = b.accepted;
        }
        const result = await k.run(c, () => action(c, b));
        return Number.isInteger(result.status) && result.body
          ? result
          : { body: result, status: 200 };
      };
      if (method === 'GET') {
        const out = await invoke(pool);
        return res.code(out.status).send(out.body);
      }
      return idempotent(req, res, invoke, (out) => out.status);
    };
    if (path === '/tryon-tasks') photoRoute = handler;
    else route(method, path, handler);
  }
  route('GET', '/fit-profile', async (req, res) => {
    res.header('Cache-Control', 'no-store');
    return (await k.hydrate(pool, req.user.id)) ?? { revision: 0 };
  });
  write('POST', '/fit-tasks', async (db, owner, b, req) => {
    const target = await k.fitTarget(db, owner, b.snapshotId);
    const c = {
      ...ctx(db, req),
      target,
      fitAuthorized: b.fitAuthorized === true,
      descriptionAuthorized: b.descriptionAuthorized === true,
    };
    const references = b.referenceIds ?? (b.referenceId ? [b.referenceId] : []);
    if (references.length) {
      consent(c.fitAuthorized);
      const profile = await k.hydrate(db, owner);
      for (const id of references) {
        const g = await owned(db, 'garments', id, owner);
        if (
          g.deleted_at ||
          !profile?.referenceGarments.some((r) => r.id === id)
        )
          present(null);
      }
    }
    let chart;
    if (b.evidence)
      chart = await k.studio.actions['POST /api/v1/fit-tasks'](c, b.evidence);
    else chart = await k.execute('get_size_chart', b, c);
    if (!b.referenceId && !b.referenceIds) return chart;
    return k.execute(b.referenceIds ? 'compare_fit' : 'recommend_size', b, c);
  });
  write(
    'POST',
    '/instore-visits',
    async (db, owner, b) => {
      await snapshot(db, owner, b.snapshotId);
      for (const asset of [b.photoRef, b.tagRef].filter(Boolean))
        await validAsset(db, asset, owner);
      const visit = createStoreVisits().record(owner, b);
      present(visit);
      const result = await one(
        db,
        'INSERT INTO a_visits(owner_id,snapshot_id,data) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING data',
        [owner, b.snapshotId, visit],
      );
      if (!result) fail(409, 'snapshot_exists', '记录已存在');
      return result.data;
    },
    201,
  );
  route('GET', '/instore-visits', (req) =>
    all(pool, 'SELECT data FROM a_visits WHERE owner_id=$1', [req.user.id]),
  );
  write('POST', '/lifecycle', async (db, owner, b) => {
    const id = requireUUID(b.garmentId);
    const g = present(
      await one(
        db,
        'SELECT * FROM garments WHERE owner_id=$1 AND id=$2 AND deleted_at IS NULL FOR UPDATE',
        [owner, id],
      ),
    );
    const previous = (
      await one(
        db,
        'SELECT data FROM a_circulation WHERE owner_id=$1 AND garment_id=$2',
        [owner, id],
      )
    )?.data;
    const history = previous?.history ?? [];
    // Replay only validated transitions, so a failed DB commit leaves no in-memory state.
    const service = createCirculation();
    service.register({ owner, id, availability: 'available' });
    const apply = (step) =>
      step.returned
        ? service.confirmReturn(owner, step.loanId)
        : service.transition(owner, id, step);
    history.forEach(apply);
    if (!previous && g.availability !== 'available')
      fail(409, 'unavailable', '衣物不可用');
    if (b.returned) consent(b.confirmed);
    const step = {
      revision: b.revision,
      availability: b.availability,
      loanId: b.loanId,
      dueAt: b.dueAt,
      reminderConsent: b.reminderConsent === true,
      returned: b.returned === true,
    };
    if (step.returned && (previous?.loanId !== step.loanId || !step.loanId))
      present(null);
    const state = apply(step);
    const map = {
      in_laundry: 'laundry',
      lent: 'loaned',
      altering: 'unavailable',
      resold: 'resale',
      available: 'available',
    };
    await db.query(
      'UPDATE garments SET availability=$3,revision=revision+1 WHERE owner_id=$1 AND id=$2',
      [owner, id, map[state.availability]],
    );
    const data = {
      ...state,
      history: [...history, step],
      dueDate:
        step.reminderConsent && step.dueAt
          ? new Date(step.dueAt).toISOString().slice(0, 10)
          : null,
    };
    await db.query(
      'INSERT INTO a_circulation(owner_id,garment_id,data) VALUES($1,$2,$3) ON CONFLICT(owner_id,garment_id) DO UPDATE SET data=excluded.data',
      [owner, id, data],
    );
    return state;
  });
  route('GET', '/lifecycle', (req) =>
    all(
      pool,
      "SELECT data-'history' AS state FROM a_circulation WHERE owner_id=$1",
      [req.user.id],
    ),
  );
  write(
    'POST',
    '/looks/:id/ownership',
    async (db, owner, b, req) => {
      const look = await getLook(db, owner, req.params.id);
      consent(b.confirmed);
      const slots = {};
      for (const [category, s] of Object.entries(look.slots)) {
        let g;
        if (s.kind === 'candidate') {
          const p = await snapshot(db, owner, s.snapshotId);
          await validAsset(db, b.images?.[s.snapshotId], owner, 'garment');
          const prior = await one(
            db,
            'SELECT garment_id FROM a_ownership WHERE owner_id=$1 AND snapshot_id=$2',
            [owner, s.snapshotId],
          );
          if (prior) fail(409, 'already_owned', '已确认拥有');
          g = await one(
            db,
            "INSERT INTO garments(id,owner_id,name,category,image_asset_id,source) VALUES($1,$2,$3,$4,$5,'manual') RETURNING *",
            [randomUUID(), owner, p.name, category, b.images[s.snapshotId]],
          );
          await db.query(
            'INSERT INTO a_ownership(owner_id,snapshot_id,garment_id) VALUES($1,$2,$3)',
            [owner, s.snapshotId, g.id],
          );
        } else {
          g = await owned(db, 'garments', s.garmentId, owner);
          if (
            g.deleted_at ||
            g.revision !== s.revision ||
            g.availability !== 'available'
          )
            fail(409, 'stale_garment', '请重新检查衣物');
        }
        slots[category] = {
          source: 'wardrobe',
          ref_id: g.id,
          asset_id: g.image_asset_id,
          locked: look.lockedSlots.includes(category),
        };
      }
      const d = await one(
        db,
        "SELECT id,revision FROM outfit_drafts WHERE owner_id=$1 AND scene='daily'",
        [owner],
      );
      const id = randomUUID();
      await db.query(
        'INSERT INTO outfit_versions(id,owner_id,draft_id,source_revision,snapshot) VALUES($1,$2,$3,$4,$5)',
        [
          id,
          owner,
          d.id,
          d.revision,
          { slots, scene: 'daily', canvas_layout: {} },
        ],
      );
      return { id, slots };
    },
    201,
  );
  for (const [path, name] of Object.entries({
    '/profile/proposals': 'propose_preference',
    '/reports': 'get_style_report',
    '/schedules/preview': 'propose_schedule',
    '/schedules/:id/preview': 'manage_schedule',
  })) {
    write('POST', path, (db, owner, b, req) =>
      k.execute(name, { ...b, id: req.params?.id }, ctx(db, req)),
    );
  }
  route('GET', '/schedules', (req) =>
    all(
      pool,
      'SELECT id,spec,revision,next_at,paused FROM style_schedules WHERE owner_id=$1 AND revoked_at IS NULL',
      [req.user.id],
    ),
  );
  route('GET', '/evidence/:id', async (req) =>
    present(
      await one(
        pool,
        `SELECT id,actually_worn,fit_by_part,comment FROM wear_feedback WHERE owner_id=$1 AND id::text=$2 AND deleted_at IS NULL`,
        [req.user.id, req.params.id],
      ),
    ),
  );
  style.register({
    route,
    pool,
    config,
    idempotent,
    fail,
    ports: k.ports,
    options: k.options,
    issueConfirmation: k.draft,
    async resolveConfirmation(db, owner, action, confirmation, target) {
      if (action === 'forget') {
        present(
          await one(
            db,
            'SELECT id FROM wear_feedback WHERE owner_id=$1 AND id::text=$2 AND deleted_at IS NULL UNION SELECT id FROM style_rules WHERE owner_id=$1 AND id::text=$2',
            [owner, target],
          ),
        );
        return confirmation === true ? {} : null;
      }
      if (target)
        present(
          await one(
            db,
            'SELECT id FROM style_schedules WHERE owner_id=$1 AND id::text=$2',
            [owner, target],
          ),
        );
      if (!confirmation) return null;
      const { payload } = present(
        await one(
          db,
          "DELETE FROM style_artifacts WHERE owner_id=$1 AND id::text=$2 AND kind='confirmation' RETURNING payload",
          [owner, confirmation],
        ),
      );
      return payload.action === action &&
        payload.target === (target ?? null) &&
        payload.expires > Date.now()
        ? payload.data
        : null;
    },
  });
  return { photoRoute };
}
