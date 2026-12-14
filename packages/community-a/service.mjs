import { randomUUID } from 'node:crypto';
import { one, all } from '../db/index.mjs';
import { CATEGORIES, requireUUID, fail, validAsset } from '../domain/index.mjs';
import { catalog, getLook } from '../looks/store.mjs';
import { itemId } from '../looks/engine.mjs';

const deny = () => fail(403, 'denied', '当前未获得授权');
const missing = () => fail(404, 'not_found', '记录不存在');
function check(ok) {
  if (!ok) fail(422, 'invalid_input', '请核对输入与确认范围');
}
const label = (x) =>
  typeof x === 'string' &&
  x.trim().length > 0 &&
  x.length <= 150 &&
  !/[<>]|:\/\//.test(x);
const list = (x) => Array.isArray(x) && x.length > 0 && x.length <= 50;
const record = (x) => x && typeof x === 'object' && !Array.isArray(x);
export const paths = [
  'selfie',
  'outfit_image',
  'product_image',
  'note_link',
  'product_link',
  'closet_batch',
  'calendar_image',
  'voice_correction',
];
export function importDraft(b) {
  check(
    paths.includes(b.path) &&
      typeof b.sourceRef === 'string' &&
      b.sourceRef.length <= 1024 &&
      b.sourceRef.trim(),
  );
  if (b.path.endsWith('_link')) {
    let url;
    try {
      url = new URL(b.sourceRef);
    } catch {
      check(false);
    }
    check(
      url.protocol === 'https:' &&
        !url.username &&
        !url.password &&
        !url.port &&
        (b.path === 'note_link'
          ? /(^|\.)(xiaohongshu\.com|xhslink\.com)$/
          : /(^|\.)(taobao\.com|tmall\.com)$/
        ).test(url.hostname),
    );
  }
  if (b.path === 'calendar_image' && b.extractConsent !== true) deny();
  const items = b.items ?? [];
  check(Array.isArray(items) && items.length <= 50);
  const extracted =
    b.path === 'calendar_image'
      ? { date: b.date, occasion: b.occasion }
      : undefined;
  if (extracted) check(/^\d{4}-\d\d-\d\d$/.test(b.date) && label(b.occasion));
  return {
    path: b.path,
    sourceRef: b.sourceRef,
    extracted,
    confirmed: false,
    items: items.map((x) => {
      check(
        record(x) &&
          label(x.name) &&
          (!x.category || CATEGORIES.includes(x.category)),
      );
      return {
        id: randomUUID(),
        name: x.name,
        category: x.category,
        color: label(x.color) ? x.color : null,
        evidence: ['visual', 'text', 'manual'].includes(x.evidence)
          ? x.evidence
          : 'unknown',
        missing: ['category', 'color'].filter((k) => !x[k]),
        assetId: x.assetId,
      };
    }),
    unrecognized:
      items.length || extracted ? [] : ['缺少可核验的识别结果，请手动更正'],
  };
}
export function reviewRules(b) {
  check(
    Object.keys(b).every((k) => ['slots', 'scope'].includes(k)) &&
      b.scope === 'personal' &&
      list(b.slots) &&
      new Set(b.slots.map((x) => x?.category)).size === b.slots.length,
  );
  return {
    scope: b.scope,
    slots: b.slots.map((x) => {
      check(
        record(x) &&
          CATEGORIES.includes(x.category) &&
          Object.keys(x).every((k) =>
            ['category', 'alternatives'].includes(k),
          ) &&
          list(x.alternatives) &&
          x.alternatives.every(
            (a) =>
              typeof a === 'string' &&
              /^[\p{L}\p{N} ]{1,32}$/u.test(a) &&
              !/(bash|webfetch|https?|script)/i.test(a),
          ),
      );
      return x;
    }),
    status: 'pending',
    grants: {},
  };
}
function removeMember(d, user) {
  d.members = d.members.filter((x) => x !== user);
  d.invited = d.invited.filter((x) => x !== user);
  d.shares = d.shares.filter((x) => x.author !== user);
  for (const x of d.shares) delete x.votes[user];
}
export async function removeCommunityAccess(db, user) {
  const rows = await all(
    db,
    "SELECT * FROM a_documents WHERE (kind='room' AND (data->'members' ? $1 OR data->'invited' ? $1)) OR (kind='creator' AND data->'grants' ? $1) FOR UPDATE",
    [user],
  );
  for (const row of rows) {
    if (row.kind === 'room') removeMember(row.data, user);
    else delete row.data.grants[user];
    await db.query('UPDATE a_documents SET data=$3 WHERE kind=$1 AND id=$2', [
      row.kind,
      row.id,
      row.data,
    ]);
  }
}
const events = [
  'clickout',
  'conversion',
  'ownership',
  'wear',
  'week_return',
  'decision_cost',
];
export async function community(db, user, action, b, policy = {}) {
  check(record(b));
  async function create(kind, data, id = randomUUID()) {
    await db.query(
      'INSERT INTO a_documents(kind,id,owner_id,data) VALUES($1,$2,$3,$4)',
      [kind, id, user, data],
    );
    return { id };
  }
  async function load(kind, shared = false, id = b.id) {
    const row = await one(
      db,
      'SELECT * FROM a_documents WHERE kind=$1 AND id=$2 FOR UPDATE',
      [kind, requireUUID(id)],
    );
    if (!row || (!shared && row.owner_id !== user)) missing();
    return row;
  }
  async function save(row) {
    await db.query('UPDATE a_documents SET data=$3 WHERE kind=$1 AND id=$2', [
      row.kind,
      row.id,
      row.data,
    ]);
    return { id: row.id };
  }
  async function ledger(owner, kind, ref, amount = 0, units = 0) {
    await db.query(
      'INSERT INTO a_ledger(id,owner_id,kind,ref,amount_minor,units) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(owner_id,kind,ref) DO NOTHING',
      [randomUUID(), owner, kind, ref, amount, units],
    );
  }
  if (action === 'availability') {
    check(
      ['available', 'laundry', 'loaned', 'resale'].includes(b.status) &&
        Number.isSafeInteger(b.revision),
    );
    const g = await one(
      db,
      'UPDATE garments SET availability=$3,revision=revision+1,updated_at=now() WHERE owner_id=$1 AND id=$2 AND revision=$4 AND deleted_at IS NULL RETURNING id,availability,revision',
      [user, requireUUID(b.id), b.status, b.revision],
    );
    if (!g) missing();
    return g;
  }
  if (action === 'import-draft') return create('import', importDraft(b));
  if (action.startsWith('import-')) {
    const row = await load('import'),
      d = row.data;
    if (action === 'import-view') return d;
    check(!d.confirmed);
    if (action === 'import-correct' && d.path === 'calendar_image') {
      check(/^\d{4}-\d\d-\d\d$/.test(b.date) && label(b.occasion));
      d.extracted = { date: b.date, occasion: b.occasion };
    } else if (action === 'import-correct') {
      const i = d.items.find((x) => x.id === b.itemId);
      check(
        i && label(b.name) && CATEGORIES.includes(b.category) && label(b.color),
      );
      Object.assign(i, {
        name: b.name,
        color: b.color,
        category: b.category,
        evidence: 'manual',
        missing: [],
      });
    } else {
      check(
        action === 'import-confirm' &&
          b.confirm === true &&
          d.path === 'closet_batch' &&
          list(b.selected) &&
          new Set(b.selected).size === b.selected.length,
      );
      for (const id of b.selected) {
        const i = d.items.find((x) => x.id === id);
        check(i && i.category);
        await validAsset(db, requireUUID(i.assetId), user, 'garment');
        await db.query(
          'UPDATE media_assets SET retained=true,expires_at=NULL WHERE id=$1 AND owner_id=$2',
          [i.assetId, user],
        );
        i.garmentId = randomUUID();
        await db.query(
          "INSERT INTO garments(id,owner_id,name,category,color,image_asset_id,source,revision) VALUES($1,$2,$3,$4,$5,$6,'closet_batch',1)",
          [i.garmentId, user, i.name, i.category, i.color, i.assetId],
        );
      }
      d.confirmed = true;
    }
    return save(row);
  }
  if (action === 'signal-save' || action === 'aggregate-consent') {
    const kind = action === 'signal-save' ? 'signals' : 'consent';
    let data;
    if (kind === 'signals') {
      check(
        record(b.signals) &&
          Object.keys(b.signals).length <= 100 &&
          Object.values(b.signals).every((v) =>
            [
              'like',
              'dislike',
              'pretty_not_for_me',
              'want_to_try',
              'already_own_similar',
            ].includes(v),
          ) &&
          Number.isInteger(b.explorationRatio) &&
          b.explorationRatio >= 0 &&
          b.explorationRatio <= 100,
      );
      data = { signals: b.signals, explorationRatio: b.explorationRatio };
    } else {
      check(typeof b.allow === 'boolean');
      data = { allow: b.allow };
    }
    await db.query(
      'INSERT INTO a_documents(kind,id,owner_id,data) VALUES($1,$2,$2,$3) ON CONFLICT(kind,id) DO UPDATE SET data=excluded.data',
      [kind, user, data],
    );
    return data;
  }
  if (action === 'signals')
    return (
      (
        await one(
          db,
          "SELECT data FROM a_documents WHERE kind='signals' AND owner_id=$1",
          [user],
        )
      )?.data ?? { signals: {}, explorationRatio: 35 }
    );
  if (action === 'room-create') {
    check(label(b.theme) && Array.isArray(b.invited) && b.invited.length <= 20);
    return create('room', {
      theme: b.theme,
      invited: b.invited.map(requireUUID),
      members: [user],
      shares: [],
    });
  }
  if (action.startsWith('room-')) {
    const row = await load('room', true),
      d = row.data;
    if (action === 'room-join' && d.invited.includes(user)) {
      d.members = [...new Set([...d.members, user])];
      return save(row);
    }
    if (!d.members.includes(user)) missing();
    if (action === 'room-share') {
      check(b.approved === true && label(b.palette));
      const l = await getLook(db, user, requireUUID(b.versionId));
      const ctx = await catalog(db, user);
      const items = Object.values(l.slots).map(
        (x) =>
          (x.kind === 'owned' ? ctx.garments : ctx.snapshots).get(itemId(x))
            ?.name,
      );
      check(items.every(label));
      d.shares.push({
        id: randomUUID(),
        author: user,
        version: l.id,
        items,
        palette: b.palette,
        votes: {},
        accepted: false,
      });
    } else if (action === 'room-view')
      return {
        theme: d.theme,
        shares: d.shares.map((x) => ({
          id: x.id,
          mine: x.author === user,
          items: x.items,
          palette: x.palette,
          collision: d.shares.some(
            (y) => y.author !== x.author && y.palette === x.palette,
          ),
          votes: Object.values(x.votes),
          accepted: x.accepted,
        })),
      };
    else if (action === 'room-leave') {
      removeMember(d, user);
    } else {
      const share = d.shares.find((x) => x.id === b.share);
      if (!share) missing();
      if (action === 'room-vote') {
        check(label(b.suggestion) && typeof b.support === 'boolean');
        share.votes[user] = { suggestion: b.suggestion, support: b.support };
      } else if (
        action === 'room-confirm' &&
        share.author === user &&
        b.confirm === true
      )
        share.accepted = true;
      else deny();
    }
    return save(row);
  }
  if (action === 'creator-submit') return create('creator', reviewRules(b));
  if (action.startsWith('creator-')) {
    const row = await load('creator', true),
      d = row.data,
      author = row.owner_id;
    if (action === 'creator-review') {
      if (
        user === author ||
        !policy.reviewers?.includes(user) ||
        d.status !== 'pending'
      )
        deny();
      d.status = b.approve === true ? 'approved' : 'rejected';
    } else if (action === 'creator-grant') {
      if (author !== user || d.status !== 'approved') deny();
      const target = requireUUID(b.target);
      check(target !== author && !d.grants[target]);
      d.grants[target] = { active: true };
    } else if (action === 'creator-revoke') {
      if (author !== user) deny();
      d.status = 'revoked';
    } else {
      const grant = d.grants[user];
      if (!grant || (d.status !== 'approved' && action !== 'creator-refund'))
        deny();
      if (action === 'creator-buy') {
        check(!grant.purchase && b.confirm === true);
        grant.purchase = randomUUID();
        await ledger(user, 'purchase', grant.purchase, -1000);
        await ledger(author, 'share', grant.purchase, 800);
        await ledger(author, 'platform_fee', grant.purchase, 200);
      } else if (action === 'creator-refund') {
        check(grant.purchase && !grant.refunded);
        grant.refunded = true;
        await ledger(user, 'refund', grant.purchase, 1000);
        await ledger(author, 'share_return', grant.purchase, -800);
        await ledger(author, 'platform_return', grant.purchase, -200);
      } else {
        if (!grant.purchase || grant.refunded) deny();
        if (action === 'creator-adjust')
          return create('adjustment', {
            creatorId: row.id,
            status: 'requested',
            request: label(b.request) ? b.request : '请协助微调搭配',
          });
        check(action === 'creator-adapt');
        const ctx = await catalog(db, user);
        const items = [...ctx.garments.values()].filter(
          (g) => g.availability === 'available',
        );
        return {
          slots: d.slots.map((x) => ({
            category: x.category,
            garmentId:
              x.alternatives
                .map((a) =>
                  items.find(
                    (g) => g.category === x.category && g.name.includes(a),
                  ),
                )
                .find(Boolean)?.id ?? null,
          })),
        };
      }
    }
    return save(row);
  }
  if (action === 'history')
    return {
      entries: await all(
        db,
        'SELECT kind,ref,amount_minor,units,occurred_at FROM a_ledger WHERE owner_id=$1 ORDER BY occurred_at',
        [user],
      ),
    };
  if (action === 'aggregate') {
    if (!policy.exporters?.includes(user) || policy.riskReviewed !== true)
      deny();
    const rows = await all(
      db,
      "SELECT kind,count(*)::int AS participants FROM (SELECT DISTINCT l.owner_id,l.kind FROM a_ledger l JOIN a_documents d ON d.kind='consent' AND d.owner_id=l.owner_id WHERE d.data->>'allow'='true' AND l.kind=ANY($1::text[])) cohort GROUP BY kind HAVING count(*) >= $2",
      [events, Math.max(5, policy.k ?? 5)],
    );
    if (!rows.length) deny();
    return { rows };
  }
  if (
    !['single', 'subscription', 'tryon', 'affiliate'].includes(b.channel) ||
    !policy.channels?.includes(b.channel)
  )
    deny();
  if (action === 'attribution') {
    check(events.includes(b.event) && b.channel === 'affiliate');
    if (b.event === 'decision_cost' && !policy.reviewers?.includes(user))
      deny();
    const amount = b.event === 'decision_cost' ? b.amountMinor : 0;
    check(Number.isSafeInteger(amount) && amount >= 0 && amount <= 100000000);
    await ledger(user, b.event, requireUUID(b.ref), amount);
    return { disclosure: '商业推广 · 可能获得佣金' };
  }
  check(
    ['subscribe', 'consume'].includes(action) &&
      b.channel !== 'affiliate' &&
      b.confirm === true,
  );
  await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,2))', [
    user + b.channel,
  ]);
  const balance = async () =>
    Number(
      (
        await one(
          db,
          'SELECT coalesce(sum(units),0) AS n FROM a_ledger WHERE owner_id=$1 AND kind=ANY($2::text[])',
          [user, [b.channel + '_credit', b.channel + '_debit']],
        )
      ).n,
    );
  if (action === 'consume' && (await balance()) < 1)
    fail(409, 'quota', '额度不足');
  const credit = action === 'subscribe';
  await ledger(
    user,
    b.channel + (credit ? '_credit' : '_debit'),
    requireUUID(b.ref),
    credit ? -1000 : 0,
    credit ? (b.channel === 'subscription' ? 7 : 1) : -1,
  );
  return { remaining: await balance(), sandbox: true };
}
