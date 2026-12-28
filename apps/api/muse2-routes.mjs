import { memberFiveCadence, nextMemberFiveRun, recommendationInbox } from '../../packages/scheduler/member-five.mjs';
import { datedStyleReport } from '../../packages/qoder/style-reports.mjs';
import { personalWeather, replaceStyling } from '../../packages/domain/personal-style.mjs';
import { markFitExclusions } from '../../packages/db/wardrobe.mjs';
import { adjustDrafts, careTransition, lockWardrobe } from './wardrobe-adjustments.mjs';
import { randomUUID } from 'node:crypto';
import {
  all,
  one,
  transaction,
  emitEvent,
  digest,
  stableJSON,
} from '../../packages/db/index.mjs';
import {
  fail,
  owned,
  requireUUID,
  uuid,
  validAsset,
  publicGarment,
  publicDraft,
  iso,
  validateSlots,
  validateOutfit,
  isGarmentWearable,
  computeDiscoverWeights,
  summarizeWardrobeGain,
  validateProduct,
  validateMemoryEntry,
  canMemoryOverride,
  validateRealtimeTryonSession,
  validateRealtimeTryonSwitch,
  safeProductUrl,
  MULTIMODAL_INTENTS,
  normalizeMoneyFen,
} from '../../packages/domain/index.mjs';
import {
  createOfflineJustOneApiClient,
  normalizeTaobaoSearch,
  normalizeXhsNotes,
} from '../../packages/justoneapi/index.mjs';
import {
  styles,
  inspirationInput,
  noteURL,
} from '../../packages/inspiration/domain.mjs';
import {
  fuseInspirationWithWardrobeAndProducts,
  aggregateTrends,
  rankDiscoverFeed,
} from '../../packages/inspiration/discover.mjs';
import {
  calculateWardrobeGain,
  extractProductSizeInfo,
} from '../../packages/products/wardrobe-gain.mjs';
import { garmentSignals } from '../../packages/products/garment-signals.mjs';
import {
  normalizeBodyArchive,
  normalizeReferenceGarment,
  recommendSize,
  toSizeCardBlock,
  applyFitFeedback,
} from '../../packages/size/index.mjs';
import {
  runDailyOutfitBriefing,
  runWeeklyPersonalBuyer,
  computeNextRunAt,
  evaluateDelegationWatch,
  diagnoseWardrobe,
  transitionGarmentLifecycle,
  buildIdleActivationPlan,
  planTravelPacking,
} from '../../packages/scheduler/index.mjs';
import { color, neutral } from '../../packages/scheduler/shared.mjs';
import { generateThreeTierOutfits } from '../../packages/qoder/lumi-engine.mjs';
import {
  scoreStylePersonalityQuiz,
  buildSeasonalReport,
} from '../../packages/qoder/memory-v2.mjs';
import {
  buildLumiReplyEnvelope,
  buildTaskCard,
} from '../../packages/qoder/cards.mjs';
import { IKAWN_BROWSER_SDK_URL } from '../../packages/seedream/index.mjs';

const now = () => new Date().toISOString();
const localDay = (timezone) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: timezone,
    dateStyle: 'short',
  }).format(new Date());
const season = () =>
  ['winter', 'spring', 'summer', 'autumn'][
    Math.floor(((new Date().getMonth() + 1) % 12) / 3)
  ];
const missing = () => fail(404, 'not_found', '记录不存在');
function revision(actual, expected) {
  if (actual !== expected)
    fail(409, 'revision_conflict', '版本已更新', { current_revision: actual });
}
async function wardrobe(db, owner) {
  const garments = (
    await all(
      db,
      'SELECT * FROM garments WHERE owner_id=$1 AND deleted_at IS NULL ORDER BY id',
      [owner],
    )
  ).map(publicGarment);
  return markFitExclusions(db, owner, garments);
}
async function products(db, owner) {
  return (
    await all(
      db,
      'SELECT data FROM product_snapshots WHERE owner_id=$1 ORDER BY updated_at DESC,id LIMIT 100',
      [owner],
    )
  ).map((r) => r.data);
}
async function productById(db, owner, id) {
  const row = await one(
    db,
    'SELECT data FROM product_snapshots WHERE owner_id=$1 AND id=$2',
    [owner, owner + ':' + id],
  );
  return row?.data ?? missing();
}
function lockedSlots(garments, ids = []) {
  const slots = {};
  for (const id of ids) {
    const g = garments.find((x) => x.id === id);
    if (!isGarmentWearable(g) || slots[g.category])
      fail(422, 'invalid_lock', '锁定衣物不可穿或槽位冲突');
    slots[g.category] = id;
  }
  return slots;
}
function gain(product, garments, body = {}) {
  const locks = lockedSlots(garments, body.locked_garment_ids);
  const result = calculateWardrobeGain(
    product,
    garments.filter((g) => !locks[g.category] || locks[g.category] === g.id),
    { scene: body.scene },
  );
  result.combinations = result.combinations.filter((c) =>
    Object.values(locks).every((id) => c.garment_ids.includes(id)),
  );
  return summarizeWardrobeGain(result);
}
function withGain(product, garments) {
  const category = garmentSignals(product).slot;
  const data = validateProduct(product);
  if (data.sku_summary) {
    const { sku_id, color_label, sizes_available, selected_size, stock_state } =
      data.sku_summary;
    data.sku_summary = {
      sku_id,
      color_label,
      sizes_available:
        sizes_available ?? extractProductSizeInfo(product).sku_size_labels,
      selected_size,
      stock_state,
    };
  }
  return { ...data, category, wardrobe_gain: gain(product, garments) };
}
async function task(
  db,
  owner,
  type,
  input,
  { reply = null, schedule = null, confirmation = false } = {},
) {
  const id = randomUUID(),
    status = reply ? 'succeeded' : 'queued';
  await db.query(
    `INSERT INTO tasks(id,owner_id,type,input_snapshot,status,result,reply_envelope,schedule_id,confirmation_required,confirmed_at)
 VALUES($1,$2,$3,$4,$5,$6,$6,$7,$8,$9)`,
    [
      id,
      owner,
      type,
      input,
      status,
      reply,
      schedule,
      confirmation,
      input.confirmed_by_user === true ? now() : null,
    ],
  );
  await emitEvent(db, id, 'task.updated', {
    task_id: id,
    status,
    stage: null,
    progress: null,
  });
  return { task_id: id, status };
}

export function registerMuse2Routes({
  queueMemory,
  route,
  pool,
  config,
  idempotent,
  validate,
  contract,
  media,
}) {
  // Use the same operation for Fastify registration, validation, replay policy and status.
  function register(method, path, handler) {
    const verb = method.toLowerCase(),
      op = contract.paths[path][verb];
    const status = Number(
      Object.keys(op.responses).find((k) => k.startsWith('2')),
    );
    const replay = op.parameters?.some(
      (p) => p.$ref === '#/components/parameters/IdempotencyKey',
    );
    const queries = op.parameters?.filter((p) => p.in === 'query') ?? [];
    route(method, path.replace(/\{(\w+)\}/g, ':$1'), async (req, reply) => {
      if (op.requestBody) validate(path, verb, req.body);
      const query = { ...req.query };
      if (queries.length) {
        const properties = {};
        for (const { name, schema } of queries) {
          properties[name] = schema;
          if (query[name] === undefined && schema.default !== undefined)
            query[name] = schema.default;
          if (
            ['number', 'integer'].includes(schema.type) &&
            typeof query[name] === 'string' &&
            query[name].trim()
          ) {
            query[name] = Number(query[name]);
            if (!Number.isFinite(query[name]))
              fail(400, 'invalid_request', '查询数值无效');
          }
        }
        validate(path, 'query', query, { type: 'object', properties });
      }
      const work = (db) =>
        handler({
          db,
          owner: req.user.id,
          user: req.user,
          id: req.params.id,
          params: req.params,
          query,
          b: req.body,
          headers: req.headers,
          reply,
        });
      if (replay) return idempotent(req, reply, work, status);
      const result =
        method === 'GET' ? await work(pool) : await transaction(pool, work);
      return reply.code(status).send(status === 204 ? undefined : result);
    });
  }
  register('GET', '/recommendations/inbox', async ({ db, owner }) => ({ data: await recommendationInbox(db, owner) }));
  register('GET', '/today/briefing', async ({ db, owner, user, query }) => {
    const date = localDay(user.timezone);
    const styleProfile = await style(db, owner);
    const weather = personalWeather(styleProfile.base_profile, {
      city: query.city,
      temp_min_c: query.temp_c,
      temp_max_c: query.temp_c,
    });
    const r = runDailyOutfitBriefing({
      wardrobe: await wardrobe(db, owner),
      styleProfile,
      date,
      weather,
    });
    return {
      date,
      city: weather.city ?? '',
      temp_min_c: weather.temp_min_c,
      temp_max_c: weather.temp_max_c,
      condition: 'unknown',
      material_warnings: r.warnings,
      recommended_look: r.outfit,
      generated_at: now(),
    };
  });
  register('GET', '/calendar', async ({ db, owner, user, query }) => {
    const start = new Date(query.week_start ?? localDay(user.timezone));
    if (!query.week_start)
      start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
    const days = Array.from({ length: 7 }, (_, i) => ({
      date: new Date(+start + i * 86400000).toISOString().slice(0, 10),
      outfits: [],
    }));
    const rows = await all(
      db,
      'SELECT id,snapshot,worn_date::text AS day FROM outfit_versions WHERE owner_id=$1 AND worn_date BETWEEN $2 AND $3 ORDER BY created_at',
      [owner, days[0].date, days[6].date],
    );
    for (const r of rows)
      days
        .find((d) => d.date === r.day)
        ?.outfits.push({ id: r.id, ...r.snapshot });
    return { timezone: user.timezone, week_start: days[0].date, days };
  });
  register('POST', '/travel-packing-tasks', ({ db, owner, b }) =>
    task(db, owner, 'travel_packing', b),
  );
  register('POST', '/deep-research-tasks', ({ db, owner, b }) =>
    task(db, owner, 'deep_research', b),
  );

  const offline = createOfflineJustOneApiClient();
  async function notes(db, owner, style) {
    const selected = styles.filter((s) => !style || s.id === style);
    const notes = [];
    for (const s of selected) {
      const { cache_key } = inspirationInput(
        { action: 'search', style_id: s.id },
        owner,
      );
      const cache = await one(
        db,
        'SELECT data FROM inspiration_cache WHERE cache_key=$1',
        [cache_key],
      );
      for (const item of cache?.data?.data ?? [])
        notes.push({ ...item, style_id: s.id });
    }
    if (!notes.length && !config.inspirationEnabled && selected.length) {
      const sample = normalizeXhsNotes(await offline.searchNotes());
      for (const item of sample.data)
        notes.push({ ...item, style_id: selected[0].id, offline: true });
    }
    return notes;
  }
  register('GET', '/discover/trends', async ({ db, owner }) => {
    const trends = aggregateTrends({
      season: season(),
      notes: await notes(db, owner),
    });
    return {
      season: trends.season,
      topics: [
        ...trends.trending_styles,
        ...trends.hot_silhouettes,
        ...trends.rising_keywords.map((name) => ({ name })),
      ],
      fetched_at: now(),
    };
  });
  const saved = (db, owner) =>
    all(
      db,
      'SELECT id,bucket,ref_id,snapshot,created_at FROM saved_items WHERE owner_id=$1 ORDER BY created_at DESC,id',
      [owner],
    );
  register('GET', '/discover/saved', async ({ db, owner, query }) => ({
    data: (await saved(db, owner)).filter(
      (s) => !query.bucket || s.bucket === query.bucket,
    ),
    next_cursor: null,
  }));
  register('POST', '/discover/saved', ({ db, owner, b }) =>
    one(
      db,
      `INSERT INTO saved_items(id,owner_id,bucket,ref_id,snapshot) VALUES($1,$2,$3,$4,$5)
 ON CONFLICT(owner_id,bucket,ref_id) DO UPDATE SET snapshot=excluded.snapshot RETURNING id,bucket,ref_id,snapshot,created_at`,
      [randomUUID(), owner, b.bucket, b.ref_id, b.snapshot ?? {}],
    ),
  );
  register('GET', '/discover', async ({ db, owner, query: q }) => {
    const { sub_tab, exploration_ratio, style_id, limit, max_price_fen } = q;
    const offset = Number(q.cursor ?? 0);
    if (!Number.isSafeInteger(offset) || offset < 0)
      fail(400, 'invalid_cursor', '分页位置无效');
    const garments = await wardrobe(db, owner),
      bookmarks = await saved(db, owner);
    const candidates = (await products(db, owner))
      .filter(
        (p) =>
          max_price_fen === undefined ||
          (p.price_fen != null && p.price_fen <= max_price_fen),
      )
      .map((p) => withGain(p, garments));
    const items =
      sub_tab === 'saved'
        ? bookmarks
            .filter(
              (s) =>
                (!style_id || s.snapshot.style_id === style_id) &&
                (max_price_fen === undefined ||
                  s.snapshot.price_fen == null ||
                  s.snapshot.price_fen <= max_price_fen),
            )
            .map((s) => ({
              id: s.ref_id,
              title: String(s.snapshot.title ?? ''),
              style_id:
                typeof s.snapshot.style_id === 'string'
                  ? s.snapshot.style_id
                  : undefined,
              snapshot: s.snapshot,
              bucket: s.bucket,
              saved: true,
            }))
        : [
            ...(await notes(db, owner, style_id)).map((note) =>
              fuseInspirationWithWardrobeAndProducts({
                note,
                wardrobeGarments: garments,
                candidateProducts: candidates,
              }),
            ),
            ...(!style_id ? candidates : []),
          ];
    const ranked = rankDiscoverFeed({
      items,
      wardrobe: garments,
      styleProfile: await one(
        db,
        'SELECT * FROM style_profiles WHERE owner_id=$1',
        [owner],
      ),
      behavior: { saved_ids: bookmarks.map((s) => s.ref_id) },
      weather: { season: season() },
      subTab: sub_tab,
      explorationRatio: exploration_ratio,
    });
    return {
      sub_tab,
      exploration_ratio,
      weights: computeDiscoverWeights(exploration_ratio),
      data: ranked.slice(offset, offset + limit),
      next_cursor:
        ranked.length > offset + limit ? String(offset + limit) : null,
      fetched_at: now(),
    };
  });
  register('POST', '/products/search', async ({ db, owner, b }) => {
    const { keyword, page = 1, min_price_fen: min, max_price_fen: max } = b;
    if (min > max) fail(400, 'invalid_price_range', '价格范围无效');
    const service = config.justOneApiService;
    const cached = service
      ? []
      : (await products(db, owner)).filter((p) => p.title.includes(keyword));
    const payload = service
      ? await service.searchTaobaoProducts(
          { keyword, page },
          { ownerId: owner, scope: owner },
        )
      : cached.length
        ? null
        : await offline.searchTaobaoProducts({ keyword, page });
    const garments = await wardrobe(db, owner);
    const data = (payload ? normalizeTaobaoSearch(payload) : cached).filter(
      (p) =>
        (!b.category || garmentSignals(p).slot === b.category) &&
        (min == null || (p.price_fen != null && p.price_fen >= min)) &&
        (max == null || (p.price_fen != null && p.price_fen <= max)),
    );
    for (const p of data) {
      // Retain structured merchant charts for the fit consultant without another
      // provider request. Never treat a list of SKU labels as measurements.
      const source = payload?.data.itemsArray.find(
        (row) =>
          row &&
          String(
            row.itemId ??
              row.item_id ??
              row.itemNumId ??
              row.nid ??
              row.num_iid ??
              row.id,
          ) === p.external_id,
      );
      if (source) {
        const info = extractProductSizeInfo(source);
        const chart = info.size_chart_tables.length
          ? info.size_chart_tables
          : info.size_chart_text;
        if (chart) p.size_chart = chart;
        if (info.sku_size_labels.length)
          p.sku_summary = { sizes_available: info.sku_size_labels };
      }
      await db.query(
        `INSERT INTO product_snapshots(id,owner_id,platform,external_id,data,queried_at) VALUES($1,$2,$3,$4,$5,$6)
 ON CONFLICT(id) DO UPDATE SET data=excluded.data,queried_at=excluded.queried_at,updated_at=now() WHERE product_snapshots.owner_id=excluded.owner_id`,
        [owner + ':' + p.id, owner, p.platform, p.external_id, p, p.queried_at],
      );
    }
    return {
      data: data.map((p) => withGain(p, garments)),
      query: keyword,
      cached: payload?.cached ?? true,
      fetched_at: payload?.fetched_at ?? data[0]?.queried_at ?? now(),
    };
  });
  register('GET', '/products/{id}', async ({ db, owner, id }) =>
    withGain(await productById(db, owner, id), await wardrobe(db, owner)),
  );
  register(
    'POST',
    '/products/{id}/wardrobe-gain',
    async ({ db, owner, id, b }) =>
      gain(await productById(db, owner, id), await wardrobe(db, owner), b),
  );

  registerLooks(register);
  registerMirror(register, config, media);
  registerProfiles(register, config, queueMemory);
  registerWardrobe(register);
}

async function saveVersion(db, owner, look) {
  if (look.parent_revision == null)
    await db.query(
      'INSERT INTO looks(id,owner_id,scene,tier,title,current_revision,data) VALUES($1,$2,$3,$4,$5,$6,$7)',
      [look.id, owner, look.scene, look.tier, look.title, look.revision, look],
    );
  else
    await db.query(
      'UPDATE looks SET current_revision=$3,data=$4,updated_at=now() WHERE id=$1 AND owner_id=$2',
      [look.id, owner, look.revision, look],
    );
  await db.query(
    'INSERT INTO look_versions(id,look_id,owner_id,revision,parent_revision,data) VALUES($1,$2,$3,$4,$5,$6)',
    [randomUUID(), look.id, owner, look.revision, look.parent_revision, look],
  );
  return look;
}
function checkedLook(input, garments, locks) {
  const look = validateOutfit(input, {
    ownedGarmentIds: garments.map((g) => g.id),
    requiredLockedSlots: locks,
  });
  for (const item of look.items) {
    if (item.source !== 'owned') continue;
    const garment = garments.find((g) => g.id === item.ref_id);
    if (
      garment.category !== item.slot ||
      (item.asset_id && item.asset_id !== garment.image_asset_id)
    )
      fail(422, 'invalid_garment_reference', '衣物或图片与槽位不符');
    item.asset_id = garment.image_asset_id;
  }
  return look;
}
// Named threads (e.g. "default") live in the owner's namespace.
function thread(owner, id) {
  if (uuid(id)) return id;
  const h = digest([owner, id]);
  return [
    h.slice(0, 8),
    h.slice(8, 12),
    '4' + h.slice(13, 16),
    'a' + h.slice(17, 20),
    h.slice(20, 32),
  ].join('-');
}
function registerLooks(register) {
  register('POST', '/looks', async ({ db, owner, b }) =>
    saveVersion(
      db,
      owner,
      checkedLook(
        { ...b, id: randomUUID(), revision: 1 },
        await wardrobe(db, owner),
      ),
    ),
  );
  register('POST', '/looks/{id}/revisions', async ({ db, owner, id, b }) => {
    const row = await one(
      db,
      'SELECT * FROM looks WHERE id=$1 AND owner_id=$2 FOR UPDATE',
      [requireUUID(id), owner],
    );
    if (!row) missing();
    revision(row.current_revision, b.expected_revision);
    const prev = row.data,
      locks = {};
    for (const item of prev.items.filter((i) => i.locked)) {
      locks[item.slot] = item.ref_id;
      const change = b.replace_items.find((i) => i.slot === item.slot);
      if (
        change &&
        (change.source !== item.source ||
          change.ref_id !== item.ref_id ||
          !change.locked ||
          change.price_fen !== item.price_fen ||
          change.name !== item.name ||
          (change.asset_id && change.asset_id !== item.asset_id) ||
          (change.image_url && change.image_url !== item.image_url))
      )
        fail(422, 'locked_slot_changed', '不可替换锁定单品');
    }
    const items = [
      ...prev.items.filter(
        (i) => !b.replace_items.some((r) => r.slot === i.slot),
      ),
      ...b.replace_items,
    ];
    return saveVersion(
      db,
      owner,
      checkedLook(
        {
          ...prev,
          revision: prev.revision + 1,
          parent_revision: prev.revision,
          items,
          rationale: b.rationale ?? prev.rationale,
          created_at: now(),
          unlocked_evidence: [],
          unlocked_combinations_count: 0,
        },
        await wardrobe(db, owner),
        locks,
      ),
    );
  });
  register('POST', '/looks/{id}/adoptions', async ({ db, owner, id, b }) => {
    const version = await one(
      db,
      'SELECT data FROM look_versions WHERE look_id=$1 AND owner_id=$2 AND revision=$3',
      [requireUUID(id), owner, b.look_revision],
    );
    if (!version) missing();
    const slots = {};
    for (const item of version.data.items) {
      if (item.source !== 'owned')
        fail(422, 'unowned_garment', '仅可采纳自有衣物');
      const g = await one(
        db,
        'SELECT * FROM garments WHERE id=$1 AND owner_id=$2 FOR UPDATE',
        [item.ref_id, owner],
      );
      if (!isGarmentWearable(g) || g.image_asset_id !== item.asset_id)
        fail(422, 'garment_unwearable', '该衣物不可穿或已变更');
      slots[item.slot] = {
        source: 'wardrobe',
        ref_id: item.ref_id,
        asset_id: g.image_asset_id,
        locked: item.locked,
      };
    }
    await validateSlots(db, slots, owner);
    const draft = await one(
      db,
      `UPDATE outfit_drafts SET slots=$3,canvas_layout='{}',revision=revision+1,updated_at=now()
 WHERE owner_id=$1 AND scene=$2 AND revision=$4 RETURNING *`,
      [owner, b.scene, slots, b.expected_draft_revision],
    );
    if (!draft) fail(409, 'revision_conflict', '搭配草稿已更新');
    await db.query('INSERT INTO style_adoptions(id,owner_id,look_id,look_revision) VALUES($1,$2,$3,$4)',
      [randomUUID(), owner, id, b.look_revision]);
    return publicDraft(draft);
  });
  register('GET', '/conversations/{id}/turns', async ({ db, owner, id }) => {
    const key = thread(owner, id);
    await owned(db, 'conversations', key, owner);
    return {
      conversation_id: id,
      turns: await all(
        db,
        'SELECT id,seq,role,request,reply_envelope,task_id,created_at FROM conversation_turns WHERE conversation_id=$1 AND owner_id=$2 ORDER BY seq',
        [key, owner],
      ),
    };
  });
  register(
    'POST',
    '/conversations/{id}/turns',
    async ({ db, owner, id, b }) => {
      if (!b.text?.trim() && !b.attachments?.length && !b.card_action)
        fail(400, 'empty_turn', '请提供对话内容');
      for (const a of b.attachments ?? []) {
        if (a.intent && !MULTIMODAL_INTENTS.includes(a.intent))
          fail(400, 'invalid_attachment', '附件意图无效');
        if (a.asset_id) await validAsset(db, a.asset_id, owner);
        if (a.url && !safeProductUrl(a.url)) {
          if (typeof a.url !== 'string' || noteURL(a.url) !== a.url)
            fail(400, 'invalid_attachment', '链接无效');
        }
        if (!a.asset_id && !a.url && !a.transcript?.trim?.())
          fail(400, 'invalid_attachment', '缺少附件内容');
      }
      const key = thread(owner, id);
      await db.query(
        'INSERT INTO conversations(id,owner_id,title) VALUES($1,$2,$3) ON CONFLICT(id) DO NOTHING',
        [key, owner, b.text?.slice(0, 80) ?? 'Lumi'],
      );
      const conversation = await one(
        db,
        'SELECT * FROM conversations WHERE id=$1 AND owner_id=$2 FOR UPDATE',
        [key, owner],
      );
      if (!conversation) missing();
      if (b.expected_seq != null) revision(conversation.seq, b.expected_seq);
      const items = await wardrobe(db, owner);
      const output = generateThreeTierOutfits({
        wardrobe: items,
        candidateProducts: await products(db, owner),
        scene: b.scene,
        occasion: b.text,
        lockedSlots: lockedSlots(items, b.locked_garment_ids),
        maxAddedBudgetFen: b.budget_cap_fen,
        styleProfile: await style(db, owner),
      });
      for (const look of output.outfits) await saveVersion(db, owner, look);
      const turn = randomUUID(),
        seq = conversation.seq + 1;
      const blocks = output.blocks.length
        ? output.blocks
        : [{ kind: 'text', text: '请先添加可穿衣物。' }];
      const reply = {
        kind: 'lumi_reply',
        ...buildLumiReplyEnvelope({
          turnId: turn,
          blocks,
          state: output.blocks.length ? output.envelope.state : 'needs_input',
        }),
      };
      const result = await task(
        db,
        owner,
        'styling',
        { ...b, conversation_id: id, seq },
        { reply },
      );
      await db.query(
        'UPDATE conversations SET seq=$3,updated_at=now() WHERE id=$1 AND owner_id=$2',
        [key, owner, seq],
      );
      await db.query(
        "INSERT INTO conversation_turns(id,conversation_id,owner_id,seq,role,request,reply_envelope,task_id) VALUES($1,$2,$3,$4,'user',$5,$6,$7)",
        [turn, key, owner, seq, b, reply, result.task_id],
      );
      return result;
    },
  );
}

function registerMirror(register, config, media) {
  const client = config.ikawnClient;
  const expiry = () => new Date(Date.now() + 15 * 60000).toISOString();
  async function remote(method, arg) {
    if (!config.realtimeTryonEnabled || !client?.[method])
      fail(503, 'realtime_unconfigured', '实时试穿未配置');
    try {
      return await client[method](arg);
    } catch {
      fail(502, 'realtime_unavailable', '实时试穿服务暂不可用');
    }
  }
  async function session(db, owner, id) {
    const row = await one(
      db,
      'SELECT * FROM tryon_sessions WHERE id=$1 AND owner_id=$2 FOR UPDATE',
      [id, owner],
    );
    if (!row || row.released_at) missing();
    return row;
  }
  function updateRemote(view, r) {
    if (!r) return;
    if (r.status === 'queue_full')
      fail(429, 'realtime_queue_full', '实时试穿队列已满');
    if (['queued', 'pending'].includes(r.status)) view.status = 'queued';
    if (['active', 'live', 'ready'].includes(r.status)) view.status = 'live';
    if (Number.isSafeInteger(r.queue_position) && r.queue_position >= 0)
      view.queue_position = r.queue_position;
    if (Number.isFinite(Date.parse(r.expires_at)))
      view.expires_at = new Date(r.expires_at).toISOString();
    const token = r.session_token ?? r.client_token ?? r.connection?.token;
    if (
      typeof token === 'string' &&
      (!config.ikawnApiKey || !token.includes(config.ikawnApiKey))
    )
      view.session_token = view.client_token = token;
  }
  register(
    'POST',
    '/realtime-tryon-sessions',
    async ({ db, owner, b, headers }) => {
      const input = validateRealtimeTryonSession(b);
      const {
        provider,
        capability,
        execution_mode,
        live_quota_confirmed,
        reference_asset_id,
        reference_image_url,
        prompt,
      } = input;
      if (reference_asset_id) await validAsset(db, reference_asset_id, owner);
      if (input.look_id) await owned(db, 'looks', input.look_id, owner);
      const live = execution_mode === 'live_inference';
      const view = {
        session_id: randomUUID(),
        provider,
        capability,
        execution_mode,
        live_quota_confirmed,
        status: 'safe_preview',
        active_slot: input.initial_slot,
        active_item_id: input.initial_item_id,
        reference_asset_id,
        reference_image_url,
        prompt,
        model: input.model ?? config.ikawnModel ?? null,
        expires_at: expiry(),
      };
      if (live) {
        if (
          provider !== 'ikawn' ||
          b.live_quota_confirmed !== true ||
          b.camera_consent !== true ||
          !client?.endSession
        )
          fail(503, 'realtime_unconfigured', '实时试穿未配置');
        const result = await remote('createSession', {
          capability,
          model: view.model ?? undefined,
          queue: input.queue,
          idempotencyKey: digest([owner, headers['idempotency-key']]),
        });
        view.status = 'connecting';
        updateRemote(view, result);
        const sid = result?.session_id ?? result?.id;
        if (
          typeof sid !== 'string' ||
          !/^[-A-Za-z0-9_]{1,160}$/.test(sid) ||
          (config.ikawnApiKey && sid.includes(config.ikawnApiKey))
        )
          fail(502, 'realtime_unavailable', '会话创建失败');
        view.session_id = sid;
        view.sdk_url = config.ikawnSdkUrl ?? IKAWN_BROWSER_SDK_URL;
      }
      await db.query(
        'INSERT INTO tryon_sessions(id,owner_id,provider,capability,execution_mode,status,data) VALUES($1,$2,$3,$4,$5,$6,$7)',
        [
          view.session_id,
          owner,
          provider,
          capability,
          execution_mode,
          view.status,
          { view, switch_history: [] },
        ],
      );
      return view;
    },
  );
  async function refresh(db, owner, row) {
    const { view } = row.data;
    await db.query(
      'UPDATE tryon_sessions SET data=$3,status=$4,updated_at=now() WHERE id=$1 AND owner_id=$2',
      [row.id, owner, row.data, view.status],
    );
    return view;
  }
  register(
    'PATCH',
    '/realtime-tryon-sessions/{id}',
    async ({ db, owner, id, b }) => {
      const row = await session(db, owner, id),
        change = validateRealtimeTryonSwitch(b),
        { view, switch_history } = row.data;
      if (change.reference_asset_id || change.reference_image_url) {
        view.reference_asset_id = change.reference_asset_id;
        view.reference_image_url = change.reference_image_url;
      }
      if (change.slot) view.active_slot = change.slot;
      if (change.item_id) view.active_item_id = change.item_id;
      if (change.prompt) view.prompt = change.prompt;
      const referenceImage = view.reference_asset_id
        ? media.url(
            await validAsset(db, view.reference_asset_id, owner),
            'download',
          )
        : view.reference_image_url;
      switch_history.push({
        at: now(),
        method: 'live.set',
        args: { referenceImage, prompt: view.prompt },
        slot: view.active_slot,
        item_id: view.active_item_id,
      });
      return refresh(db, owner, row);
    },
  );
  register(
    'POST',
    '/realtime-tryon-sessions/{id}/heartbeat',
    async ({ db, owner, id }) => {
      const row = await session(db, owner, id);
      if (row.execution_mode === 'live_inference')
        updateRemote(row.data.view, await remote('heartbeat', id));
      else row.data.view.expires_at = expiry();
      return refresh(db, owner, row);
    },
  );
  register(
    'DELETE',
    '/realtime-tryon-sessions/{id}',
    async ({ db, owner, id }) => {
      const row = await session(db, owner, id);
      if (row.execution_mode === 'live_inference')
        await remote('endSession', id);
      const { view } = row.data;
      delete view.client_token;
      delete view.session_token;
      view.status = 'ended';
      view.released_at = now();
      await db.query(
        "UPDATE tryon_sessions SET status='ended',data=$3,released_at=now(),updated_at=now() WHERE id=$1 AND owner_id=$2",
        [id, owner, row.data],
      );
    },
  );
}

// Profiles are provisioned lazily so accounts created before this migration work too.
async function profile(db, owner, table, lock = false) {
  if (!['fit_profiles', 'style_profiles'].includes(table))
    throw new Error('Invalid profile table');
  await db.query(
    `INSERT INTO ${table}(id,owner_id) VALUES($1,$2) ON CONFLICT(owner_id) DO NOTHING`,
    [randomUUID(), owner],
  );
  const { id, owner_id, ...data } = await one(
    db,
    `SELECT * FROM ${table} WHERE owner_id=$1${lock ? ' FOR UPDATE' : ''}`,
    [owner],
  );
  return data;
}
async function saveFit(db, owner, p) {
  const { id, owner_id, ...result } = await one(
    db,
    `UPDATE fit_profiles SET revision=revision+1,body_measurements=$2,fit_preference=$3,
 reference_garments=$4,fit_feedback=$5,previous_body_measurements=$6,updated_at=now() WHERE owner_id=$1 RETURNING *`,
    [
      owner,
      p.body_measurements,
      p.fit_preference,
      JSON.stringify(p.reference_garments),
      JSON.stringify(p.fit_feedback),
      p.previous_body_measurements ?? null,
    ],
  );
  return result;
}
const memory = (row) =>
  validateMemoryEntry({
    ...row,
    confidence: row.confidence == null ? null : Number(row.confidence),
  });
async function style(db, owner) {
  const data = await profile(db, owner, 'style_profiles');
  data.memories = (
    await all(
      db,
      "SELECT * FROM memory_entries WHERE owner_id=$1 AND status!='revoked' AND (expires_at IS NULL OR expires_at>now()) ORDER BY observed_at,id",
      [owner],
    )
  ).map(memory);
  return data;
}
async function addMemory(db, owner, input) {
  const m = validateMemoryEntry({ ...input, id: randomUUID() });
  if (m.scope !== 'persistent')
    m.expires_at = new Date(
      Date.now() + (m.scope === 'session_only' ? 3600000 : 90 * 86400000),
    ).toISOString();
  await db.query(
    `INSERT INTO memory_entries(id,owner_id,layer,kind,scope,status,statement,evidence_refs,confidence,observed_at,expires_at)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [
      m.id,
      owner,
      m.layer,
      m.kind,
      m.scope,
      m.status,
      m.statement,
      JSON.stringify(m.evidence_refs),
      m.confidence,
      m.observed_at,
      m.expires_at,
    ],
  );
  return m;
}
function registerProfiles(register, config, queueMemory) {
  register('GET', '/fit-profile', ({ db, owner }) =>
    profile(db, owner, 'fit_profiles'),
  );
  register('PUT', '/fit-profile', async ({ db, owner, b }) => {
    await lockWardrobe(db, owner);
    const p = await profile(db, owner, 'fit_profiles', true);
    revision(p.revision, b.expected_revision);
    normalizeBodyArchive(b.body_measurements);
    const changed = b.body_measurements && stableJSON(p.body_measurements) !== stableJSON(b.body_measurements);
    const result = await saveFit(db, owner, {
      ...p, ...b,
      previous_body_measurements: changed ? p.body_measurements : p.previous_body_measurements,
    });
    const rerank = result.fit_preference !== p.fit_preference;
    if (changed || rerank) await adjustDrafts(db, owner, { rerank });
    return result;
  });
  register(
    'POST',
    '/fit-profile/reference-garments',
    async ({ db, owner, b }) => {
      normalizeReferenceGarment(b);
      if (b.garment_id) {
        const g = await owned(db, 'garments', b.garment_id, owner);
        if (g.deleted_at || g.category !== b.category)
          fail(422, 'invalid_reference_garment', '参考衣物类别不符');
      }
      const p = await profile(db, owner, 'fit_profiles', true);
      p.reference_garments = [
        ...p.reference_garments.filter((r) => r.id !== b.id),
        b,
      ];
      await saveFit(db, owner, p);
      return b;
    },
  );
  register('POST', '/fit-feedback', async ({ db, owner, b }) => {
    const p = await profile(db, owner, 'fit_profiles', true);
    const next = applyFitFeedback(p, { ...b, id: randomUUID() });
    next.fit_feedback = [
      ...p.fit_feedback,
      { ...next.fit_feedback.at(-1), item_name: b.item_name },
    ];
    return saveFit(db, owner, next);
  });
  register(
    'POST',
    '/size-recommendations',
    async ({ db, owner, b, headers, reply }) => {
      const fitProfile = await profile(db, owner, 'fit_profiles');
      const product = await productById(db, owner, b.product_id);
      if (
        b.reference_garment_id &&
        !fitProfile.reference_garments.some(
          (g) =>
            g.id === b.reference_garment_id ||
            g.garment_id === b.reference_garment_id,
        )
      )
        missing();
      const asset = b.size_chart_asset_id
        ? await validAsset(db, b.size_chart_asset_id, owner, 'size_chart')
        : null;
      const sizeChart = asset ? await config.readSizeChart?.(asset) : undefined;
      const r = recommendSize({
        fitProfile,
        product,
        category: garmentSignals(product).slot,
        referenceGarmentId: b.reference_garment_id,
        sizeChart,
      });
      const best = r.comparisons.find((c) => c.size === r.recommended_size);
      const dimensions = [
        'chest',
        'length',
        'shoulder',
        'sleeve',
        'waist',
        'hip',
        'inseam',
      ];
      const result = {
        kind: 'size_recommendation',
        product_id: product.id,
        product_title: product.title,
        sku_label: b.sku_id ?? null,
        recommended_size: r.recommended_size,
        size_matrix: r.comparisons.map((c) => ({
          size_label: c.size,
          ...Object.fromEntries(
            c.deltas
              .filter((d) => dimensions.includes(d.key))
              .map((d) => [d.key + '_cm', d.candidate_cm]),
          ),
        })),
        reference_garment_name: r.reference_garment?.name ?? null,
        deltas: (best?.deltas ?? []).map(({ label, ...d }) => ({
          ...d,
          delta_text: label,
        })),
        expected_fit_feel: r.expected_fit_feel ?? r.explanation,
        confidence: r.confidence,
        missing_fields: r.missing_chart_fallback
          ? ['size_chart']
          : r.missing_dimensions,
        caveat: r.disclaimer,
      };
      // SizeRecommendation is closed. Offer the card as a separate representation.
      const cardType = 'application/vnd.muse.size-card+json';
      if (headers.accept === cardType) {
        reply.type(cardType);
        const card = toSizeCardBlock(r);
        return {
          ...card,
          entity_ref: product.id,
          evidence_refs: card.evidence_refs.map((e) => e.id),
          data: result,
        };
      }
      return result;
    },
  );
  register('GET', '/style-profile', ({ db, owner }) => style(db, owner));
  register('PUT', '/style-profile/styling', async ({ db, owner, b }) => {
    await lockWardrobe(db, owner);
    const current = await profile(db, owner, 'style_profiles', true);
    revision(current.revision, b.expected_revision);
    const base = replaceStyling(current.base_profile, b.styling);
    await db.query(
      'UPDATE style_profiles SET base_profile=$2,revision=revision+1,updated_at=now() WHERE owner_id=$1',
      [owner, base],
    );
    if (stableJSON(base) !== stableJSON(current.base_profile))
      await adjustDrafts(db, owner, { rerank: true });
    return style(db, owner);
  });
  register('POST', '/style-profile/memories', async ({ db, owner, b }) => {
    await profile(db, owner, 'style_profiles', true);
    const m = await addMemory(db, owner, b);
    await db.query(
      'UPDATE style_profiles SET revision=revision+1,updated_at=now() WHERE owner_id=$1',
      [owner],
    );
    if(config.memoryEnabled && config.dreamHistoryIsolationVerified)await queueMemory(db,owner,'preferences');
    return m;
  });
  async function editMemory({ db, owner, id, b }) {
    await profile(db, owner, 'style_profiles', true);
    const row = await one(
      db,
      'SELECT * FROM memory_entries WHERE id=$1 AND owner_id=$2 FOR UPDATE',
      [requireUUID(id), owner],
    );
    if (!row || row.status === 'revoked') missing();
    const old = memory(row);
    const candidate = { ...old, ...b };
    if (b.promote_to_explicit)
      Object.assign(candidate, {
        kind: 'explicit',
        status: 'active',
        layer: 'explicit_preference',
        scope: b.scope ?? 'persistent',
      });
    if (!canMemoryOverride(candidate, old))
      fail(422, 'explicit_memory_protected', '推测不能覆盖明确偏好');
    const m = validateMemoryEntry(candidate);
    if (m.scope !== old.scope)
      m.expires_at =
        m.scope === 'persistent'
          ? null
          : new Date(
              Date.now() +
                (m.scope === 'session_only' ? 3600000 : 90 * 86400000),
            ).toISOString();
    if (m.status === 'revoked') m.revoked_at = now();
    await db.query(
      `UPDATE memory_entries SET layer=$3,kind=$4,scope=$5,status=$6,statement=$7,confidence=$8,revoked_at=$9,expires_at=$10,updated_at=now() WHERE id=$1 AND owner_id=$2`,
      [
        id,
        owner,
        m.layer,
        m.kind,
        m.scope,
        m.status,
        m.statement,
        m.confidence,
        m.revoked_at,
        m.expires_at,
      ],
    );
    await db.query(
      `UPDATE style_profiles SET revision=revision+1,updated_at=now()${m.revoked_at ? ",style_dna='[]',common_formulas='[]',signature_garments='[]',representative_palette='[]',last_dream_at=NULL" : ''} WHERE owner_id=$1`,
      [owner],
    );
    if(config.memoryEnabled && config.dreamHistoryIsolationVerified)await queueMemory(db,owner,'preferences');
    return m;
  }
  register('PATCH', '/style-profile/memories/{id}', editMemory);
  register('DELETE', '/style-profile/memories/{id}', (ctx) =>
    editMemory({ ...ctx, b: { status: 'revoked' } }),
  );
  register('GET', '/style-profile/history-review', async ({ db, owner }) => {
    const review = await one(db, `SELECT r.id,r.history_state,r.result,t.status,t.error,r.created_at
      FROM dream_reviews r JOIN tasks t ON t.id=r.task_id AND t.owner_id=r.owner_id
      WHERE r.owner_id=$1 ORDER BY r.created_at DESC,r.id LIMIT 1`, [owner]);
    if (!review) return null;
    const coverage = await all(db, `SELECT status,count(*)::integer AS count FROM dream_review_sessions
      WHERE review_id=$1 GROUP BY status ORDER BY status`, [review.id]);
    return { status: review.status, history_status: review.result?.history?.status ??
      (review.history_state?.done ? 'completed' : null), coverage, created_at: review.created_at };
  });
  register('POST', '/style-profile/dream-reviews', async ({ db, owner, b }) => {
    const review_id = randomUUID(),
      scope = b.scope ?? 'full_history';
    if (scope === 'full_history') {
      await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', ['review-request:' + owner]);
      const active = await one(db, `SELECT t.id AS task_id,t.status FROM dream_reviews r
        JOIN tasks t ON t.id=r.task_id AND t.owner_id=r.owner_id
        WHERE r.owner_id=$1 AND r.scope=$2 AND t.status IN ('queued','running')
        AND t.cancel_requested_at IS NULL ORDER BY r.created_at DESC LIMIT 1`, [owner,scope]);
      if (active) return active;
    }
    const result = await task(
      db,
      owner,
      'dream_review',
      { ...b, scope, review_id },
      { confirmation: true },
    );
    await db.query(
      'INSERT INTO dream_reviews(id,owner_id,task_id,scope,status) VALUES($1,$2,$3,$4,$5)',
      [review_id, owner, result.task_id, scope, result.status],
    );
    return result;
  });
  register('POST', '/style-profile/quiz', async ({ db, owner, b }) => {
    if (b.answers.some((a) => !a.style_tag.trim() || !a.card_id.trim()))
      fail(400, 'invalid_quiz', '请提供风格与卡片');
    const { profile: scored } = scoreStylePersonalityQuiz(b.answers);
    await profile(db, owner, 'style_profiles', true);
    for (const entry of scored.memories) await addMemory(db, owner, entry);
    await db.query(
      'UPDATE style_profiles SET revision=revision+1,style_dna=$2,updated_at=now() WHERE owner_id=$1',
      [owner, JSON.stringify(scored.style_dna)],
    );
    return style(db, owner);
  });
  register('PUT', '/style-profile/growth-plan', async ({ db, owner, b }) => {
    await profile(db, owner, 'style_profiles', true);
    const plan = { ...b, updated_at: now() };
    await db.query(
      'UPDATE style_profiles SET revision=revision+1,growth_plan=$2,updated_at=now() WHERE owner_id=$1',
      [owner, plan],
    );
    return plan;
  });
  async function evidenceReport(db, owner, user, kind, query) {
    if (!['seasonal','style','annual'].includes(kind)) fail(400,'invalid_report','报告类型无效');
    const year = query.year;
    if (year != null && (!Number.isInteger(year) || year < 2000 || year > 2099))
      fail(400,'invalid_report_year','年份无效');
    const report = await datedStyleReport(db,owner,user.timezone,kind,year);
    const review = await one(db, `SELECT history_state->'report' AS report FROM dream_reviews
      WHERE owner_id=$1 AND history_state->'report'->>'status'='completed'
      ORDER BY created_at DESC LIMIT 1`, [owner]);
    const cloud = review?.report?.reports?.[kind];
    return { ...report, ...(cloud?.version === report.version ? { notes:cloud.notes } : {}) };
  }
  register('GET', '/style-profile/evidence-reports/{kind}', ({ db, owner, user, params, query }) =>
    evidenceReport(db, owner, user, params.kind, query));
  register('POST', '/style-profile/evidence-reports/{kind}/confirm', async ({ db, owner, user, params, b }) => {
    await profile(db, owner, 'style_profiles', true);
    const report = await evidenceReport(db, owner, user, params.kind, b);
    if (report.version !== b.version) fail(409,'report_changed','报告已更新，请刷新后再确认');
    const finding = report.findings.find((entry) => entry.key === b.finding_key);
    if (!finding || finding.evidence_insufficient) fail(422,'insufficient_evidence','证据不足');
    const prefixes = { color:'常穿色系',silhouette:'常穿廓形',garment:'常穿单品',scene:'常见穿搭场景' };
    const source = 'report-finding:' + finding.key;
    const existing = await one(db, `SELECT * FROM memory_entries WHERE owner_id=$1
      AND evidence_refs ? $2 AND status='active' LIMIT 1`, [owner,source]);
    if (existing) return memory(existing);
    const entry = await addMemory(db, owner, {
      layer:'explicit_preference', kind:'explicit',scope:'persistent',status:'active',
      statement: prefixes[finding.type] + ' · ' + finding.label,
      evidence_refs:[source,'report:' + report.version,...finding.evidence.slice(0,20).map((e)=>e.ref)],
    });
    await db.query('UPDATE style_profiles SET revision=revision+1,updated_at=now() WHERE owner_id=$1',[owner]);
    if(config.memoryEnabled && config.dreamHistoryIsolationVerified)await queueMemory(db,owner,'preferences');
    return entry;
  });
  register(
    'GET',
    '/style-profile/reports/{kind}',
    async ({ db, owner, params, user }) => {
      const { kind } = params;
      if (['dna', 'style_dna', 'growth_plan'].includes(kind)) {
        const p = await style(db, owner);
        return kind === 'growth_plan'
          ? { growth_plan: p.growth_plan }
          : {
              style_dna: p.style_dna,
              representative_palette: p.representative_palette,
              common_formulas: p.common_formulas,
              signature_garments: p.signature_garments,
            };
      }
      if (!['seasonal', 'monthly'].includes(kind))
        fail(400, 'invalid_report', '报告类型无效');
      const outfits = await all(
        db,
        'SELECT * FROM outfit_versions WHERE owner_id=$1',
        [owner],
      );
      const wearFeedback = await all(
        db,
        'SELECT * FROM wear_feedback WHERE owner_id=$1 AND deleted_at IS NULL',
        [owner],
      );
      if (kind === 'monthly') {
        const month = localDay(user.timezone).slice(0, 7);
        return {
          report_kind: 'monthly',
          month,
          outfits_worn_count: outfits.filter((o) =>
            iso(o.worn_date)?.startsWith(month),
          ).length,
          feedback_count: wearFeedback.filter((f) =>
            iso(f.created_at).startsWith(month),
          ).length,
        };
      }
      const { owner_id, ...report } = buildSeasonalReport({
        ownerId: owner,
        season: season(),
        wardrobe: await wardrobe(db, owner),
        outfits,
        wearFeedback,
      }).report;
      return report;
    },
  );
}

function scheduleConfig(s) {
  const cap = normalizeMoneyFen(s.budget_cap_fen);
  if (cap > 2147483647) fail(400, 'invalid_money_fen', '预算过大');
  return {
    id: s.id,
    kind: s.kind,
    enabled: !s.paused,
    cron_or_time: s.cron_or_rule,
    timezone: s.timezone,
    conditions: {
      keywords: s.constraints,
      ...(cap === null ? {} : { budget_fen: cap }),
    },
  };
}
function publicSchedule(row) {
  const { owner_id, created_at, updated_at, ...s } = row;
  if (s.cadence_label === null) delete s.cadence_label;
  return s;
}
async function scheduleRun(db, owner, s) {
  if (s.paused) return { status: 'paused_before_send', summary: '计划已暂停' };
  const items = await wardrobe(db, owner),
    candidateProducts = await products(db, owner);
  const common = {
    wardrobe: items,
    candidateProducts,
    styleProfile: await one(
      db,
      'SELECT * FROM style_profiles WHERE owner_id=$1',
      [owner],
    ),
  };
  switch (s.kind) {
    case 'long_term_delegation':
    case 'price_drop': {
      const r = evaluateDelegationWatch({
        ...common,
        schedule: scheduleConfig(s),
      });
      return {
        status: r.triggered ? 'succeeded' : 'skipped_no_match',
        summary: r.notification_summary,
        data: r.matched_products,
      };
    }
    case 'weekly_buyer': {
      const r = runWeeklyPersonalBuyer({
        ...common,
        budgetFen: s.budget_cap_fen ?? 50000,
      });
      return {
        status: r.shortlist.length ? 'succeeded' : 'skipped_no_match',
        summary: r.task_card.title,
        data: r.shortlist,
      };
    }
    case 'idle_activation':
    case 'care_reminder': {
      const data =
        s.kind === 'idle_activation'
          ? buildIdleActivationPlan(common)
          : items.filter((g) => g.lifecycle_state === 'care');
      return {
        status: data.length ? 'succeeded' : 'skipped_no_match',
        summary: s.title + ' · ' + data.length + ' 件',
        data,
      };
    }
    case 'monthly_review':
      return {
        status: 'succeeded',
        summary: s.title,
        data: diagnoseWardrobe({
          ...common,
          budgetFen: s.budget_cap_fen ?? 30000,
        }).report_card.data,
      };
    case 'growth_plan_checkin': {
      const data = common.styleProfile?.growth_plan;
      return {
        status: data ? 'succeeded' : 'skipped_no_match',
        summary: s.title,
        data,
      };
    }
    case 'travel_packing':
      return {
        status: 'succeeded',
        summary: s.title,
        data: planTravelPacking({ wardrobe: items, destination: s.goal }),
      };
    case 'weather_alert':
      return { status: 'skipped_no_match', summary: '暂无已确认的天气预警' };
    default: {
      const r = runDailyOutfitBriefing({
        ...common,
        date: localDay(s.timezone),
      });
      return {
        status: r.outfit ? 'succeeded' : 'skipped_no_match',
        summary: r.rationale,
        data: r.outfit,
      };
    }
  }
}

// Count complete outfits under the same one-accent rule as diagnoseWardrobe.
function combinationCount(items) {
  const groups = new Map();
  for (const g of items.filter(isGarmentWearable)) {
    const tone = neutral(g) ? null : color(g);
    if (!groups.has(tone)) groups.set(tone, {});
    const group = groups.get(tone);
    group[g.category] = (group[g.category] ?? 0) + 1;
  }
  const base = groups.get(null) ?? {};
  const count = (extra) =>
    ['top', 'bottom', 'shoes', 'coat', 'bag'].reduce(
      (n, k) =>
        n *
        ((base[k] ?? 0) +
          (extra[k] ?? 0) +
          Number(['coat', 'bag'].includes(k))),
      1,
    );
  const plain = count({});
  groups.delete(null);
  return [...groups.values()].reduce((n, g) => n + count(g) - plain, plain);
}
function registerWardrobe(register) {
  register('GET', '/wardrobe/diagnosis', async ({ db, owner, query }) => {
    const items = await wardrobe(db, owner),
      budget_cap_fen = query.budget_cap_fen;
    const r = diagnoseWardrobe({
      wardrobe: items,
      budgetFen: budget_cap_fen,
      candidateProducts: await products(db, owner),
    });
    const count = (state) =>
      items.filter((g) => g.lifecycle_state === state).length;
    const current_combinations = combinationCount(items);
    return {
      kind: 'wardrobe_diagnosis',
      total_garments: items.length,
      active_count: items.filter(g => g.lifecycle_state === 'active' && isGarmentWearable(g)).length,
      care_count: count('care'),
      idle_count: count('idle'),
      category_balance: Object.entries(r.category_balance.counts).map(
        ([category, count]) => ({
          category,
          count,
          ratio: r.category_balance.ratios[category],
        }),
      ),
      duplicate_warnings: r.duplicate_clusters,
      hard_to_style_items: r.hard_to_style,
      missing_basics: r.missing_basics.map((g) => g.category),
      budget_upgrade_plan: {
        budget_cap_fen,
        currency: 'CNY',
        current_combinations,
        projected_combinations:
          current_combinations + r.upgrade_plan.estimated_new_outfit_count,
        priority_buys: r.upgrade_plan.recommendations,
      },
      generated_at: now(),
    };
  });
  register('POST', '/wardrobe/batch-intake', async ({ db, owner, b }) => {
    for (const id of b.asset_ids) await validAsset(db, id, owner);
    return task(
      db,
      owner,
      'garment_extract',
      { ...b, auto_commit: false },
      { confirmation: true },
    );
  });
  register('POST', '/garments/{id}/lifecycle', async ({ db, owner, id, b }) => {
    await lockWardrobe(db, owner);
    const g = await one(
      db,
      'SELECT * FROM garments WHERE id=$1 AND owner_id=$2 AND deleted_at IS NULL FOR UPDATE',
      [requireUUID(id), owner],
    );
    if (!g) missing();
    revision(g.revision, b.expected_revision);
    const care = careTransition(g, b);
    const next = transitionGarmentLifecycle(g, {
      nextState: care.state,
      wornAt: b.increment_wear_count ? now() : undefined,
      careNote: care.note ?? b.care_alert,
    });
    const saved = await one(
      db,
      `UPDATE garments SET lifecycle_state=$3,wear_count=$4,last_worn_at=$5,care_alert=$6,care_progress=$7,
 revision=revision+1,updated_at=now() WHERE id=$1 AND owner_id=$2 RETURNING *`,
      [
        id,
        owner,
        next.lifecycle_state,
        next.wear_count,
        next.last_worn_at ?? null,
        next.care_alert,
        care.progress,
      ],
    );
    if (g.lifecycle_state !== next.lifecycle_state) await adjustDrafts(db, owner);
    return publicGarment(saved);
  });
  register('GET', '/schedules', async ({ db, owner }) => ({
    data: (
      await all(
        db,
        'SELECT * FROM schedules WHERE owner_id=$1 ORDER BY created_at,id',
        [owner],
      )
    ).map(publicSchedule),
  }));
  register('POST', '/schedules', async ({ db, owner, b, user }) => {
    const s = {
      timezone: user.timezone,
      constraints: [],
      channel: 'in_app',
      ...b,
    };
    if (s.ends_on) {
      computeNextRunAt(scheduleConfig(s));
      const end = await one(db, 'SELECT ($1::date + 1)::timestamp AT TIME ZONE $2 AS expires', [s.ends_on,s.timezone]);
      s.ends_at = end.expires;
    }
    if (s.ends_at && Date.parse(s.ends_at) <= Date.now()) fail(400,'invalid_end','到期日须在未来');
    if (Object.hasOwn(memberFiveCadence, s.kind)) {
      await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', ['subscription:' + owner]);
      const existing = await one(db, 'SELECT id FROM schedules WHERE owner_id=$1 AND kind=$2 AND confirmed_at IS NOT NULL AND (ends_at IS NULL OR ends_at>now())', [owner,s.kind]);
      if (existing) fail(409,'subscription_exists','该订阅已存在');
    }
    const next = Object.hasOwn(memberFiveCadence,s.kind) ? nextMemberFiveRun(s) : computeNextRunAt(scheduleConfig(s));
    return publicSchedule(
      await one(
        db,
        `INSERT INTO schedules(id,owner_id,kind,title,goal,cadence_label,cron_or_rule,timezone,budget_cap_fen,constraints,channel,next_run_at,confirmed_at,ends_at,run_limit)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,now(),$13,$14) RETURNING *`,
        [
          randomUUID(),
          owner,
          s.kind,
          s.title,
          s.goal,
          s.cadence_label ?? null,
          s.cron_or_rule,
          s.timezone,
          s.budget_cap_fen ?? null,
          JSON.stringify(s.constraints),
          s.channel,
          next,
          s.ends_at ?? null,
          s.run_limit ?? null,
        ],
      ),
    );
  });
  const lockedSchedule = async (db, owner, id) =>
    (await one(
      db,
      'SELECT * FROM schedules WHERE id=$1 AND owner_id=$2 FOR UPDATE',
      [requireUUID(id), owner],
    )) ?? missing();
  register('PATCH', '/schedules/{id}', async ({ db, owner, id, b }) => {
    const s = { ...(await lockedSchedule(db, owner, id)), ...b };
    revision(s.revision, b.expected_revision);
    const next = Object.hasOwn(memberFiveCadence,s.kind) ? nextMemberFiveRun(s) : computeNextRunAt(scheduleConfig(s));
    return publicSchedule(
      await one(
        db,
        `UPDATE schedules SET paused=$3,budget_cap_fen=$4,constraints=$5,cron_or_rule=$6,next_run_at=$7,
 revision=revision+1,updated_at=now() WHERE id=$1 AND owner_id=$2 RETURNING *`,
        [
          id,
          owner,
          s.paused,
          s.budget_cap_fen,
          JSON.stringify(s.constraints),
          s.cron_or_rule,
          next,
        ],
      ),
    );
  });
  register('DELETE', '/schedules/{id}', async ({ db, owner, id }) => {
    if (
      !(await one(
        db,
        'DELETE FROM schedules WHERE id=$1 AND owner_id=$2 RETURNING id',
        [requireUUID(id), owner],
      ))
    )
      missing();
  });
  register('POST', '/schedules/{id}/run-now', async ({ db, owner, id }) => {
    const s = await lockedSchedule(db, owner, id);
    const result = await scheduleRun(db, owner, s);
    const type = ['long_term_delegation', 'price_drop'].includes(s.kind)
      ? 'long_term_delegation'
      : s.kind === 'weekly_buyer'
        ? 'proactive_buyer'
        : 'proactive_daily';
    const reply = {
      kind: 'lumi_reply',
      ...buildLumiReplyEnvelope({
        blocks: [buildTaskCard({ schedule_id: id, title: s.title, ...result })],
      }),
    };
    const accepted = await task(
      db,
      owner,
      type,
      { schedule: publicSchedule(s) },
      { schedule: id, reply },
    );
    await db.query(
      'INSERT INTO schedule_runs(id,schedule_id,owner_id,task_id,status,summary,result) VALUES($1,$2,$3,$4,$5,$6,$7)',
      [
        randomUUID(),
        id,
        owner,
        accepted.task_id,
        result.status,
        result.summary,
        result,
      ],
    );
    await db.query(
      'UPDATE schedules SET last_run_at=now(),updated_at=now() WHERE id=$1 AND owner_id=$2',
      [id, owner],
    );
    return accepted;
  });
  register('GET', '/schedules/{id}/runs', async ({ db, owner, id }) => {
    await owned(db, 'schedules', id, owner);
    return {
      data: await all(
        db,
        'SELECT id,schedule_id,task_id,status,summary,COALESCE(scheduled_for,created_at) AS due_at FROM schedule_runs WHERE schedule_id=$1 AND owner_id=$2 ORDER BY created_at DESC',
        [id, owner],
      ),
    };
  });
}
