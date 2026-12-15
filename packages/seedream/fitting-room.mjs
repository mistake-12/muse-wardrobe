import { randomUUID } from 'node:crypto';
import { SLOT_ORDER } from './seedream-client.mjs';
import { IKAWN_BROWSER_SDK_URL } from './ikawn.mjs';
import {
  normalizeOutfitItemSource,
  normalizeMoneyFen,
  safeProductImageUrl,
  safeProductUrl,
  sumKnownFen,
  validateOutfit,
  formatFenYuan,
} from '../domain/muse2.mjs';
import {
  buildTryOnCard,
  buildComparisonCard,
  FIT_NOTICE,
} from '../qoder/cards.mjs';

const tags = {
  owned: '已拥有',
  candidate_product: '淘宝候选 · 未拥有',
  wishlist: '愿望单 · 未拥有',
};
function garment(raw) {
  const source = normalizeOutfitItemSource(raw.source);
  const slot = raw.slot ?? raw.category;
  const ref_id = String(raw.ref_id ?? raw.id ?? raw.external_id ?? '').trim();
  if (!SLOT_ORDER.includes(slot) || !ref_id)
    throw new TypeError('Invalid garment slot or reference');
  const owned = source === 'owned';
  if (
    !owned &&
    ((raw.currency && raw.currency !== 'CNY') ||
      (raw.platform && raw.platform !== 'taobao'))
  )
    throw new Error('Unsupported candidate');
  const image = raw.image_url ?? raw.image_urls?.[0];
  return {
    slot,
    ref_id,
    source,
    name: String(raw.name ?? raw.title ?? '').slice(0, 140),
    asset_id: raw.asset_id ?? raw.image_asset_id ?? null,
    image_url: owned ? (image ?? null) : safeProductImageUrl(image),
    price_fen: owned ? 0 : normalizeMoneyFen(raw.price_fen),
    currency: 'CNY',
    provenance: tags[source],
    source_url: owned ? null : safeProductUrl(raw.url),
    price_basis: owned ? null : (raw.price_basis ?? 'unknown'),
  };
}
function selection(items) {
  const result = {};
  for (const raw of items) {
    const g = garment(raw);
    if (result[g.slot]) throw new Error('Duplicate garment slot');
    result[g.slot] = g;
  }
  return result;
}
const ordered = (slots) => SLOT_ORDER.map((s) => slots[s]).filter(Boolean);
const provenance = (items) => [...new Set(items.map((i) => tags[i.source]))];

// Resolve asset ownership in the caller, then hydrate these references for Seedream.
export function planMixedPhotoTryon({
  person,
  outfit,
  items = outfit?.items ?? [],
  targetSlot,
}) {
  if (
    person?.kind !== 'person' ||
    typeof person.asset_id !== 'string' ||
    !person.asset_id.trim()
  )
    throw new Error('An original person asset is required');
  const slots = selection(items);
  const garments = targetSlot ? [slots[targetSlot]] : ordered(slots);
  if (
    !garments.length ||
    garments.some(
      (g) =>
        !g || (!g.asset_id && !g.image_url) || g.asset_id === person.asset_id,
    )
  )
    throw new Error('Missing or invalid garment image reference');
  const cost = sumKnownFen(garments.filter((g) => g.source !== 'owned'));
  const plan = {
    id: randomUUID(),
    mode: 'photo',
    selection_mode: garments.length === 1 ? 'single' : 'outfit',
    original_person_asset_id: person.asset_id,
    person: { kind: 'person', asset_id: person.asset_id },
    outfit_id: outfit?.id ?? null,
    outfit_revision: outfit?.revision ?? 0,
    scene: outfit?.scene ?? 'daily',
    title: outfit?.title ?? '照片试穿',
    unlocked_evidence: targetSlot
      ? []
      : structuredClone(outfit?.unlocked_evidence ?? []),
    items: garments,
    provenance_tags: provenance(garments),
    added_budget_fen: cost.total_fen,
    known_subtotal_fen: cost.known_subtotal_fen,
    cost_complete: cost.cost_complete,
    disclaimer: FIT_NOTICE,
    result_image_url: null,
  };
  return {
    ...plan,
    card: buildTryOnCard(plan, {
      status: 'partial',
      evidence_refs: garments.map((g) => g.ref_id),
    }),
  };
}

function review(cart) {
  const budget = sumKnownFen(cart);
  const priority = cart
    .slice()
    .sort(
      (a, b) =>
        b.wardrobe_gain_count - a.wardrobe_gain_count ||
        (a.price_fen ?? Infinity) - (b.price_fen ?? Infinity),
    );
  return {
    ...budget,
    priority: priority.map((g, i) => ({
      ref_id: g.ref_id,
      rank: i + 1,
      critique:
        g.price_fen === null
          ? '先核实价格，暂缓购买。'
          : priority.slice(0, i).some((row) => row.slot === g.slot)
            ? '已有同槽候选，先对比再取舍。'
            : g.wardrobe_gain_count
              ? '预计解锁 ' + g.wardrobe_gain_count + ' 套，先核对尺码。'
              : '缺少复用证据，建议暂缓。',
    })),
  };
}
function sdkInstruction(s) {
  return {
    sdk_method: 'live.set',
    payload: {
      referenceImage: s.current_reference_image,
      prompt: s.current_prompt,
    },
    execute: s.mode === 'live_ikawn' && s.status === 'active',
  };
}
const state = (s, extra = {}) => ({
  mode: s.mode,
  configured: s.configured,
  session: structuredClone(s),
  ...extra,
});
const terminal = new Set([
  'ended',
  'expired',
  'failed',
  'cancelled',
  'completed',
]);
function remoteStatus(remote) {
  if (terminal.has(remote.status)) return 'ended';
  if (['ending', 'queued'].includes(remote.status)) return remote.status;
  if (
    ['active', 'ready', 'allocated'].includes(remote.status) ||
    remote.http_status === 201
  )
    return 'active';
  throw Object.assign(new Error('iKawn session unavailable'), {
    code: remote.status,
  });
}

// A manager is scoped to one authenticated owner. No API credentials enter the browser state.
export class RealtimeFittingSessionManager {
  #sessions = new Map();
  #client;
  constructor({ ikawnClient } = {}) {
    this.#client = ikawnClient;
  }
  #session(id, editable = true) {
    const s = this.#sessions.get(id);
    if (!s || (editable && !['active', 'ready'].includes(s.status)))
      throw new Error('Session is not editable');
    return s;
  }
  async createSession({
    liveInferenceConfirmed = false,
    capability = 'tryon',
    queue = true,
    items = [],
    prompt = '',
    model,
    resolution,
    idempotencyKey,
  } = {}) {
    const active_garments = selection(items);
    const configured =
      typeof this.#client?.createSession === 'function' &&
      typeof this.#client?.endSession === 'function';
    const live = liveInferenceConfirmed === true && configured;
    const remote = live
      ? await this.#client.createSession({
          capability,
          queue,
          model,
          resolution,
          idempotencyKey,
        })
      : null;
    const status = live ? remoteStatus(remote) : 'ready';
    const session_id = live ? (remote.session_id ?? remote.id) : randomUUID();
    if (typeof session_id !== 'string' || !session_id)
      throw new Error('Missing session id');
    const existing = this.#sessions.get(session_id);
    if (existing) {
      if (existing.status === 'queued') existing.status = status;
      return state(
        existing,
        remote?.connection && existing.status === 'active'
          ? { connection: remote.connection }
          : {},
      );
    }
    const first = ordered(active_garments)[0];
    const session = {
      session_id,
      provider: 'ikawn',
      sdk_url: IKAWN_BROWSER_SDK_URL,
      configured,
      mode: live ? 'live_ikawn' : 'safe_preview',
      status,
      active_garments,
      current_reference_image: first?.image_url ?? first?.asset_id ?? null,
      current_prompt: String(prompt).slice(0, 500),
      virtual_cart: [],
      snapshots: [],
      switch_history: [],
      disclaimer: FIT_NOTICE,
    };
    this.#sessions.set(session_id, session);
    return state(
      session,
      remote?.connection && status === 'active'
        ? { connection: remote.connection }
        : {},
    );
  }
  async pollQueue(id) {
    const s = this.#session(id, false);
    if (s.status !== 'queued') throw new Error('Session is not queued');
    const remote = await this.#client.pollQueue(id);
    if (s.status === 'queued') s.status = remoteStatus(remote);
    return state(
      s,
      s.status === 'active' ? { connection: remote.connection } : {},
    );
  }
  switchGarment(id, item) {
    const s = this.#session(id);
    const next = garment(item);
    const image = next.image_url ?? next.asset_id;
    if (!image) throw new Error('Missing reference image');
    s.switch_history.push({
      slot: next.slot,
      previous_ref_id: s.active_garments[next.slot]?.ref_id ?? null,
      ref_id: next.ref_id,
      at: new Date().toISOString(),
    });
    s.active_garments[next.slot] = next;
    s.current_reference_image = image;
    return state(s, sdkInstruction(s));
  }
  applyPromptAdjustment(id, prompt) {
    const s = this.#session(id);
    if (typeof prompt !== 'string' || prompt.length > 500)
      throw new Error('Invalid prompt adjustment');
    s.current_prompt = prompt.trim();
    return state(s, sdkInstruction(s));
  }
  manageVirtualCart(id, { action, item, ref_id }) {
    const s = this.#session(id);
    if (action === 'add') {
      const g = garment(item);
      if (g.source === 'owned')
        throw new Error('Owned items cannot enter the cart');
      const count =
        item.wardrobe_gain?.unlocked_outfit_count ??
        item.unlocked_combinations_count;
      g.wardrobe_gain_count =
        Number.isSafeInteger(count) && count > 0 ? count : 0;
      s.virtual_cart = s.virtual_cart
        .filter((i) => i.ref_id !== g.ref_id)
        .concat(g);
    } else if (action === 'remove')
      s.virtual_cart = s.virtual_cart.filter((i) => i.ref_id !== ref_id);
    else if (action === 'clear') s.virtual_cart = [];
    else if (action !== 'review') throw new Error('Unsupported cart operation');
    return state(s, { review: review(s.virtual_cart) });
  }
  captureSnapshot(
    id,
    { asset_id = null, scene = 'daily', title = '试穿记录' } = {},
  ) {
    const s = this.#session(id);
    const items = ordered(s.active_garments);
    if (!items.length) throw new Error('No garments selected');
    const snapshot = {
      id: randomUUID(),
      mode: s.mode,
      scene,
      title,
      asset_id,
      items: structuredClone(items),
      prompt: s.current_prompt,
      provenance_tags: provenance(items),
      added_budget_fen: sumKnownFen(items.filter((i) => i.source !== 'owned'))
        .total_fen,
      created_at: new Date().toISOString(),
    };
    s.snapshots.push(snapshot);
    return state(s, {
      snapshot: structuredClone(snapshot),
      card: buildTryOnCard(snapshot),
    });
  }
  async closeSession(id) {
    const s = this.#session(id, false);
    if (s.status === 'ended') return state(s);
    if (s.mode === 'safe_preview') s.status = 'ended';
    else {
      const pending = s.status === 'ending';
      s.status = 'ending';
      // Reconcile an unknown close before dispatching another end request.
      let remote = pending
        ? await this.#client.getSession(id)
        : await this.#client.endSession(id);
      if (
        pending &&
        ['queued', 'active', 'allocated', 'ready'].includes(remote.status)
      )
        remote = await this.#client.endSession(id);
      if (terminal.has(remote.status)) s.status = 'ended';
    }
    const final = state(s, { review: review(s.virtual_cart) });
    if (s.status === 'ended') this.#sessions.delete(id);
    return final;
  }
}

export function compareTryonLooks({ looks = [], occasion = '' }) {
  if (looks.length < 2) throw new Error('At least two looks required');
  const entries = looks.map((look) => {
    const outfit = validateOutfit(look.outfit ?? look);
    const fit = occasion
      ? outfit.scene === occasion
        ? '符合指定场景'
        : '需核对场合'
      : outfit.scene;
    return {
      id: look.id ?? outfit.id,
      title: outfit.title,
      asset_id: look.asset_id ?? null,
      added_budget_fen: outfit.added_budget_fen,
      known_subtotal_fen: outfit.known_subtotal_fen,
      wardrobe_gain_count: outfit.unlocked_evidence.length,
      occasion_fit: fit,
      provenance_tags: provenance(outfit.items),
      metrics: {
        budget: formatFenYuan(outfit.added_budget_fen),
        occasion: fit,
        gain: String(outfit.unlocked_evidence.length),
      },
    };
  });
  const comparable = entries.every((e) => e.added_budget_fen !== null);
  const comparison = {
    id: randomUUID(),
    subject: 'outfit',
    entries,
    price_comparison_allowed: comparable,
    dimensions: [
      { key: 'budget', label: '新增预算' },
      { key: 'gain', label: '衣橱增益' },
      { key: 'occasion', label: '场合' },
    ],
    verdict: comparable
      ? '优先选择符合场景且可复用的组合。'
      : '部分价格未知，暂不比较总价。',
    disclaimer: FIT_NOTICE,
  };
  return {
    ...comparison,
    card: buildComparisonCard(comparison, {
      evidence_refs: entries.map((e) => e.id),
    }),
  };
}
export function summarizeTryonHistory(history = []) {
  const looks = history
    .slice()
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const summary = {
    id: randomUUID(),
    mode: 'compare',
    total: looks.length,
    latest_id: looks[0]?.id ?? null,
    counts_by_mode: Object.fromEntries(
      [...new Set(looks.map((l) => l.mode))].map((mode) => [
        mode,
        looks.filter((l) => l.mode === mode).length,
      ]),
    ),
    provenance_tags: provenance(
      looks.flatMap((l) => l.items ?? l.outfit?.items ?? []),
    ),
    compare_snapshots: looks.map((l) => {
      const look = l.outfit ?? l;
      const cost = look.items?.length
        ? validateOutfit(look).added_budget_fen
        : normalizeMoneyFen(look.added_budget_fen);
      return {
        id: l.id,
        label: l.title ?? look.title,
        asset_id: l.asset_id ?? null,
        added_budget_fen: cost,
      };
    }),
  };
  return {
    ...summary,
    card: buildTryOnCard(summary, {
      status: looks.length ? 'ready' : 'empty',
      evidence_refs: looks.map((l) => l.id),
    }),
  };
}
