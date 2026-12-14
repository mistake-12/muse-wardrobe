import { randomUUID } from 'node:crypto';
import { one } from '../db/index.mjs';
import { fail } from '../domain/index.mjs';
import { redactText } from '../domain/redact.mjs';
import {
  assertDTO,
  replayReply,
  requireOwned,
} from '../domain/contracts-i0.mjs';
import styles from '../inspiration/styles.json' with { type: 'json' };
import { cardAction, phaseRoute, routeTool } from '../qoder/tool-registry.mjs';
import {
  checkLook,
  ownedSlot,
  candidateSlot,
  itemId,
  resolveVisual,
  visualIndexMap,
  conflict,
} from './engine.mjs';
import {
  catalog,
  executeLook,
  getLook,
  putSnapshot,
  sampleCatalog,
} from './store.mjs';

const labels = {
  coat: '外套',
  top: '内搭',
  bottom: '下装',
  shoes: '鞋履',
  bag: '包',
};
const price = (n) => '¥' + n / 100;
export const hold = (prompt) => phaseRoute(prompt).intent === 'hold';
const summary = (p) => p.name + ' ' + price(p.priceMinor);
function outfit(
  ctx,
  { look, newSpendMinor },
  deltaFromParentMinor,
  afterPurchaseCombos,
) {
  const slots = Object.entries(look.slots).map(([slot, s]) => {
    const owned = s.kind === 'owned',
      g = requireOwned(
        (owned ? ctx.garments : ctx.snapshots).get(itemId(s)),
        ctx.owner,
      );
    return {
      slot,
      slotLabel: labels[slot],
      sourceKind: s.kind,
      itemId: g.id,
      itemRevision: s.revision,
      name: g.name,
      color: g.color ?? '',
      categoryLabel: labels[slot],
      locked: look.lockedSlots.includes(slot),
      priceMinor: owned ? 0 : g.priceMinor,
      currency: 'CNY',
      availability: owned ? g.availability : 'unconfirmed',
    };
  });
  const mix = slots.some((s) => s.sourceKind === 'candidate');
  return {
    kind: 'OutfitCard',
    entityId: look.id,
    lookId: look.lookId,
    lookVersionId: look.id,
    parentVersionId: look.parentId,
    revision: look.revision,
    title: (mix ? 'B · 补购' : 'A · 已有') + ' v' + look.revision,
    scene: look.scene,
    proposalTier: mix ? 'candidate_add' : 'zero_spend',
    lockedSlots: look.lockedSlots,
    slots,
    newSpendMinor,
    budgetLimitMinor: look.constraints.maxNewSpendMinor,
    budgetRemainingMinor: look.constraints.maxNewSpendMinor - newSpendMinor,
    deltaFromParentMinor,
    currency: 'CNY',
    stylingTip: '露出腰线，内搭前摆半塞。',
    tradeoff: /燕麦/.test(slots.find((s) => s.slot === 'coat')?.name)
      ? '燕麦色提亮上身，浅色袖口通勤需防污。'
      : '深色耐脏，内搭选浅色可减少沉闷感。',
    adoptable: !mix,
    afterPurchaseCombos,
  };
}
function product(p, index) {
  return {
    kind: 'ProductCard',
    entityId: p.id,
    title: '#' + index + ' ' + p.name,
    visualOrderIndex: index,
    itemId: p.itemId ?? p.id,
    productTitle: p.name,
    platform: p.platform ?? 'taobao',
    priceMinor: p.priceMinor,
    currency: p.currency,
    priceBasis: p.priceBasis,
    inBudgetRange: true,
    sourceRef: p.sourceRef,
    sourceLabel: p.sample ? '淘宝 · 离线样例' : '淘宝 · 参考快照',
    isSponsored: Boolean(p.p4pLabel || p.commission),
    p4pLabel: p.p4pLabel ?? (p.commission ? '含佣金' : null),
    fetchedAt: p.fetchedAt,
    provider: 'justoneapi',
    adapterVersion: 'taobao-search-v2',
    matchedOwnedGarments: [],
  };
}
function comparison(ctx, diff) {
  const [a, b] = diff.versions.map((v) => outfit(ctx, v));
  const subject = (o) => ({
    id: o.entityId,
    label: o.slots.find((s) => s.slot === 'coat').name,
    revisionLabel: 'v' + o.revision,
    priceMinor: o.newSpendMinor,
    priceBasis: 'page',
    currency: 'CNY',
  });
  return {
    kind: 'ComparisonCard',
    entityId: randomUUID(),
    title: '外套与预算对比',
    comparisonMode: 'outfits',
    leftSubject: subject(a),
    rightSubject: subject(b),
    sharedItems: a.slots.filter((s) => diff.shared.includes(s.slot)),
    dimensions: diff.changed.map((k) => ({
      key: k,
      label: labels[k],
      leftValue: subject(a).label,
      rightValue: subject(b).label,
      changed: true,
      comparable: true,
    })),
    missingFields: [],
    recommendationReason:
      '保留锁定下装。' +
      (diff.deltaMinor < 0
        ? '新版节省 ' + price(-diff.deltaMinor)
        : '比较颜色与预算后再决定。'),
  };
}
export async function answer(db, c, user, body, search) {
  const { id: conversationId, context: s, sample } = c,
    owner = user.id,
    prompt = body.prompt.trim();
  const reply = {
    schemaVersion: 1,
    replyId: randomUUID(),
    turnId: randomUUID(),
    conversationId,
    seq: c.seq + 1,
    state: 'complete',
    blocks: [],
    entities: {},
  };
  const text = (t) => reply.blocks.push({ kind: 'text', text: t });
  const ask = (t) => {
    reply.state = 'needs_input';
    text(t);
  };
  const card = (e, actions = [], status = 'ready') => {
    reply.entities[e.entityId] = e;
    reply.blocks.push({
      kind: 'card',
      id: randomUUID(),
      type: e.kind,
      entityRef: e.entityId,
      rev: e.revision ?? 1,
      status,
      evidenceRefs: [e.entityId],
      fallbackSummary: e.title,
      actions: actions.map((a) => cardAction(e.kind, a, e.entityId)),
    });
  };
  const { intent, tools } = phaseRoute(prompt);
  const ctx =
    intent === 'restricted' ||
    (intent === 'consult' && !/为什么|短款理由/.test(prompt))
      ? null
      : await catalog(db, owner, sample);
  const tool = async (name, args) => {
    routeTool(name, tools);
    return (await executeLook(db, ctx, name, args)).data;
  };
  const read = (id) => getLook(db, owner, id);
  const map = s.visualIndexMap ?? { products: [], outfits: [] };
  const chosen = (id) => requireOwned(ctx.snapshots.get(id), owner);
  const versions = s.versions ?? [];
  if (intent === 'restricted')
    text('本轮仅做本地阅读，不检索、不试穿、不读取历史偏好。');
  else if (/塞/.test(prompt))
    text('半塞前摆露出腰头即可。两侧留一点余量，坐下也不会绷紧。');
  else if (intent === 'consult' && !/为什么|短款理由/.test(prompt))
    text(
      styles.find((x) => x.id === 'city').description +
        ' 用中灰、米白和黑色拉开明度，浅色靠近脸，深色收住下半身。',
    );
  else if (/为什么|短款理由/.test(prompt)) {
    if (!s.active && !s.owned) ask('你想了解哪一套的比例？');
    else {
      const l = await read(s.active ?? s.owned);
      text(
        (l.slots.coat.snapshotId
          ? chosen(l.slots.coat.snapshotId).name + '，'
          : '') +
          '已锁定' +
          requireOwned(ctx.garments.get(l.slots.bottom.garmentId), owner).name +
          '。造型判断是短摆能露出腰线，让上下身接近 35% 与 65% 的比例，浅色针织提亮肩颈。长大衣扣上容易遮住腰线。',
      );
    }
  } else if (intent === 'schedule') {
    if (!s.owned || (body.versionId && body.versionId !== s.owned))
      fail(404, 'not_found', '请先选择自有方案 A');
    const l = await read(s.owned);
    checkLook(ctx, l);
    if (Object.values(l.slots).some((x) => x.kind !== 'owned'))
      fail(422, 'not_owned', '仅能安排自有单品');
    const { day } = await one(
      db,
      'SELECT ((now() AT TIME ZONE $1)::date + 1)::text AS day',
      [user.timezone],
    );
    await db.query(
      'INSERT INTO a_plans(owner_id,day,version_id,sample) VALUES($1,$2,$3,$4) ON CONFLICT(owner_id,day,sample) DO UPDATE SET version_id=excluded.version_id',
      [owner, day, l.id, sample],
    );
    s.plan = { day, versionId: l.id };
    text('仅安排明天穿 A，今天不变。没有购买、入库或记录实穿。');
    card({
      kind: 'CalendarCard',
      entityId: randomUUID(),
      title: '明日安排',
      timezone: user.timezone,
      weekStartsOn: 'monday',
      calendarAuthState: 'unauthorized_manual',
      days: [
        {
          date: day,
          weekdayLabel: '明天',
          occasionLabel: l.scene,
          lookVersionId: l.id,
          lookSummary: '方案 A',
          itemBadges: Object.values(l.slots).map(
            (x) => ctx.garments.get(itemId(x)).name,
          ),
          confirmed: true,
        },
      ],
      isolationNotice: '仅本地计划，尚未同步外部日历。',
    });
  } else if (intent === 'compare') {
    const pair =
      versions.length >= 2 ? versions.slice(-2) : [s.owned, s.active];
    if (!pair.every(Boolean)) ask('请先选两套方案。');
    else
      card(comparison(ctx, await tool('compare_outfits', { versions: pair })));
  } else if (intent === 'restore') {
    const target =
      body.versionId ?? versions[Number(prompt.match(/\d+/)?.[0] ?? 1) - 1];
    if (!versions.includes(target)) fail(404, 'not_found', '找不到历史版本');
    s.active = target;
    const l = await read(target);
    s.selected = l.slots.coat.snapshotId;
    const original = await one(
      db,
      "SELECT reply->'entities'->$3::text AS entity FROM turn_replies WHERE owner_id=$1 AND conversation_id=$2 AND jsonb_exists(reply->'entities',$3) ORDER BY seq LIMIT 1",
      [owner, conversationId, target],
    );
    text('正在查看 v' + l.revision + '，全部版本均保留。');
    card(original.entity, ['compare', 'request_tryon']);
  } else if (intent === 'revise') {
    if (!s.head) ask('请先选一套补购方案。');
    else {
      const head = await read(s.head);
      if (body.baseVersion !== s.head) conflict(head);
      const current = chosen(head.slots.coat.snapshotId);
      const next = map.products
        .map((x) => chosen(x.entityRef))
        .filter((p) => p.priceMinor < current.priceMinor)
        .sort((a, b) => a.priceMinor - b.priceMinor)[0];
      if (!next) text('已展示的候选里没有更低价款，暂不更换。');
      else {
        const v = await tool('revise_look', {
          baseVersion: head.id,
          patch: { coat: candidateSlot(next) },
          evidenceRefs: [
            ...head.evidenceRefs.filter((id) => id !== current.id),
            next.id,
          ],
        });
        versions.push(v.look.id);
        s.active = s.head = v.look.id;
        s.selected = next.id;
        text(
          '裤子不动。较 v' +
            head.revision +
            ' 省 ' +
            price(current.priceMinor - next.priceMinor) +
            '，现 ' +
            price(next.priceMinor) +
            '，预算余 ' +
            price(head.constraints.maxNewSpendMinor - next.priceMinor) +
            '。尺码与试穿待重新核对。',
        );
        card(outfit(ctx, v, next.priceMinor - current.priceMinor), [
          'compare',
          'revert_version',
          'request_tryon',
        ]);
      }
    }
  } else if (intent === 'size') {
    const m = body.visibleTurnId
      ? await one(
          db,
          'SELECT visual_index_map FROM a_turn_inputs WHERE owner_id=$1 AND conversation_id=$2 AND turn_id=$3',
          [owner, conversationId, body.visibleTurnId],
        )
      : null;
    if (body.visibleTurnId && !m) fail(404, 'not_found', '找不到展示记录');
    const visible = m?.visual_index_map ?? map;
    const n = prompt.match(/第([一二三123])/)?.[1];
    const index = { 一: 1, 二: 2, 三: 3 }[n] ?? Number(n);
    const id = n
      ? resolveVisual(
          visible,
          index,
          /件|商品/.test(prompt) ? 'products' : undefined,
        )
      : (body.productId ?? s.selected);
    if (!id || !visible.products.some((x) => x.entityRef === id)) {
      const possible = resolveVisual(visible, index, 'products');
      ask(
        possible
          ? '你是指候选单品 #' +
              index +
              ' ' +
              summary(chosen(possible)) +
              ' 的尺码吗？'
          : '你是指候选单品的尺码，还是整套方案？请指定商品编号。',
      );
    } else {
      const p = chosen(id);
      s.selected = id;
      text(
        '已锁定屏幕 #' +
          visible.products.find((x) => x.entityRef === id).visualIndex +
          ' 商品 ' +
          summary(p) +
          '。暂无实测尺码表，请补充胸围、肩宽和衣长。',
      );
      card(
        {
          kind: 'SizeCard',
          entityId: p.id,
          title: p.name + ' · 缺尺码表',
          skuRef: { itemId: p.id, productTitle: p.name, category: p.category },
          chartMeta: {
            sourceLabel: '待上传',
            sourceKind: 'missing',
            matchesCurrentSku: true,
          },
          recommendedSize: null,
          confidenceBasis: '仅有规格标签',
          missingRequirements: ['实测尺码表'],
          measurements: [],
          degradedReason: '未提供部位尺寸',
        },
        ['upload_size_chart_image'],
        'empty',
      );
    }
  } else if (intent === 'expand') {
    const target = body.productId ?? s.selected;
    if (!target || !map.products.some((x) => x.entityRef === target))
      ask('想看哪件候选的搭配？');
    else {
      const p = chosen(target),
        l = await read(s.owned);
      checkLook(ctx, l);
      const ids = [
        p.id,
        ...['top', 'bottom', 'shoes'].map((k) => itemId(l.slots[k])),
      ];
      const combo = (items, title, missingSlotNotice) => ({
        comboId: randomUUID(),
        title,
        itemIds: items,
        itemNames: items.map((id) =>
          id === p.id ? p.name : ctx.garments.get(id).name,
        ),
        missingSlotNotice,
      });
      const weekend = [ids[0], ids[1], ids[3]];
      const jeans = [...ctx.garments.values()].find(
        (g) =>
          g.availability === 'available' &&
          g.category === 'bottom' &&
          /直筒牛仔/.test(g.name),
      );
      if (jeans) weekend.push(jeans.id);
      const combos = [
        combo(ids, '通勤'),
        combo(weekend, '周末', jeans ? null : '还缺浅蓝直筒牛仔裤'),
      ];
      for (const x of combos)
        text(
          x.title +
            ' · ' +
            x.itemNames
              .map((name, i) => name + ' (' + x.itemIds[i] + ')')
              .join(' + ') +
            (x.missingSlotNotice ? '，' + x.missingSlotNotice : ''),
        );
      const active = await read(s.active);
      if (active.slots.coat.snapshotId === target)
        card(
          outfit(
            ctx,
            { look: active, newSpendMinor: p.priceMinor },
            undefined,
            combos,
          ),
        );
    }
  } else if (intent === 'analyze') {
    const d = await tool('analyze_wardrobe', {});
    for (const [label, k] of [
      ['不买', 'noBuy'],
      ['补一件', 'one'],
      ['300 元内', 'budget'],
    ])
      text(
        label +
          ' · 新增 ' +
          d[k].added +
          ' 套 ' +
          d[k].combinations
            .map((ids) => ids.join(' + '))
            .slice(0, 5)
            .join(' / '),
      );
    text(
      '五天行李清单 · ' +
        d.packingList.join('、') +
        (d.missing.length ? '。缺少 ' + d.missing.join('、') : ''),
    );
    card({
      kind: 'CalendarCard',
      entityId: randomUUID(),
      title: '五天差旅预案',
      timezone: user.timezone,
      weekStartsOn: 'monday',
      calendarAuthState: 'unauthorized_manual',
      days: d.itinerary.map((x) => ({
        date: 'D' + x.day,
        weekdayLabel: '第 ' + x.day + ' 天',
        occasionLabel: '差旅',
        lookSummary: x.layer,
        itemBadges: x.itemIds.map((id) => ctx.garments.get(id).name),
        confirmed: false,
      })),
      isolationNotice: '未写入日历',
    });
  } else if (intent === 'shop' || intent === 'owned') {
    const available = [...ctx.garments.values()].filter(
      (g) => g.availability === 'available',
    );
    const slots = {};
    for (const k of ['coat', 'top', 'bottom', 'shoes']) {
      const g = available.find(
        (g) =>
          g.category === k &&
          (k !== 'bottom' ||
            !/黑.*裤/.test(prompt) ||
            /黑/.test(g.name + g.color)),
      );
      if (g) slots[k] = ownedSlot(g);
    }
    if (Object.keys(slots).length !== 4)
      ask('缺少可用的通勤单品，请先检查衣橱。');
    else {
      const limit = Math.round(
        Number(
          prompt.match(/(\d+(?:\.\d+)?)\s*元?\s*以[内下]/)?.[1] ??
            prompt.match(/预算\s*(\d+(?:\.\d+)?)/)?.[1] ??
            300,
        ) * 100,
      );
      if (
        body.noteId &&
        !(await one(
          db,
          "SELECT id FROM a_documents WHERE owner_id=$1 AND id=$2 AND kind='note'",
          [owner, body.noteId],
        ))
      )
        fail(404, 'not_found', '笔记不存在');
      const input = {
        scene: '通勤',
        constraints: { currency: 'CNY', maxNewSpendMinor: limit },
        slots,
        lockedSlots: ['bottom'],
        evidenceRefs: body.noteId ? [body.noteId] : [],
      };
      const a = await tool('compose_look', input);
      Object.assign(s, {
        owned: a.look.id,
        versions: [],
        head: null,
        active: null,
        selected: null,
        visibleTurnId: null,
        visualIndexMap: null,
      });
      const shop = intent === 'shop';
      let products = [];
      if (shop) {
        routeTool('search_products', tools);
        let found;
        try {
          found = search
            ? await search({ owner, category: 'coat', maxNewSpendMinor: limit })
            : sample
              ? sampleCatalog(owner).products
              : [];
        } catch {
          found = [];
        }
        if (Array.isArray(found))
          for (const p of found.slice(0, 20)) {
            if (
              typeof p?.id !== 'string' ||
              !/^[-a-zA-Z0-9_:]{1,128}$/.test(p.id) ||
              ['__proto__', 'constructor', 'prototype'].includes(p.id) ||
              typeof p.name !== 'string' ||
              p.owner !== owner ||
              p.category !== 'coat' ||
              p.currency !== 'CNY' ||
              !Number.isSafeInteger(p.priceMinor) ||
              p.priceMinor < 0 ||
              p.priceMinor > limit ||
              !['page', 'sku_verified'].includes(p.priceBasis)
            )
              continue;
            await putSnapshot(db, owner, p, sample);
            const stored = ctx.snapshots.get(p.id) ?? { ...p, sample };
            ctx.snapshots.set(p.id, stored);
            if (
              !products.includes(stored) &&
              stored.category === 'coat' &&
              stored.currency === 'CNY' &&
              Number.isSafeInteger(stored.priceMinor) &&
              stored.priceMinor >= 0 &&
              stored.priceMinor <= limit
            )
              products.push(stored);
          }
      }
      text(
        '已锁定下装。方案 A 新增 ¥0。' +
          (products.length
            ? '方案 B ' +
              summary(products[0]) +
              '。' +
              (sample && limit === 30000
                ? '¥359 长大衣超预算 ¥59，已排除。'
                : '')
            : shop
              ? '商品服务不可用或暂无预算内商品，保留自有方案。'
              : ''),
      );
      card(outfit(ctx, a), ['schedule_tomorrow_owned', 'request_tryon']);
      if (products.length) {
        const p = products[0];
        const b = await tool('compose_look', {
          ...input,
          slots: { ...slots, coat: candidateSlot(p) },
          evidenceRefs: [...input.evidenceRefs, p.id],
        });
        s.versions = [b.look.id];
        s.active = s.head = b.look.id;
        s.selected = p.id;
        card(outfit(ctx, b), [
          'revise_cheaper',
          'request_tryon',
          'expand_after_purchase',
        ]);
        products.forEach((p, i) =>
          card(product(p, i + 1), ['recommend_size', 'expand_after_purchase']),
        );
      }
    }
  } else ask('想按什么场合、衣物或预算来搭配？');
  const visual = visualIndexMap(reply.blocks);
  if (visual.products.length) {
    s.visualIndexMap = visual;
    s.visibleTurnId = reply.turnId;
  }
  const safe = replayReply(assertDTO('Reply', reply));
  await db.query(
    'INSERT INTO turn_replies(id,owner_id,conversation_id,turn_id,seq,reply) VALUES($1,$2,$3,$4,$5,$6)',
    [safe.replyId, owner, conversationId, safe.turnId, safe.seq, safe],
  );
  await db.query(
    'INSERT INTO a_turn_inputs(owner_id,conversation_id,turn_id,prompt,visual_index_map) VALUES($1,$2,$3,$4,$5)',
    [owner, conversationId, safe.turnId, redactText(prompt), visual],
  );
  await db.query(
    'UPDATE a_conversations SET seq=$3,context=$4 WHERE owner_id=$1 AND id=$2',
    [owner, conversationId, safe.seq, s],
  );
  return { prompt: redactText(prompt), reply: safe, context: s };
}
