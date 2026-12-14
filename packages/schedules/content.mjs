import { randomUUID } from 'node:crypto';
import { local, plusDays } from './time.mjs';

const usable = (g, owner, exclude) =>
  g.owner === owner &&
  !g.deletedAt &&
  g.availability === 'available' &&
  Number.isInteger(g.revision) &&
  !exclude.some((x) => g.tags?.includes(x));
const ref = (g) => ({ garmentId: g.id, revision: g.revision });
const publicScenes = new Set([
  'client_meeting',
  'office_commute',
  'outdoor_walk',
  'daily',
]);
function outfit(items, weather, offset = 0, includeCoat = false) {
  const categories = ['top', 'bottom', 'shoes'];
  if (includeCoat || weather?.low < 16 || weather?.rain || weather?.windStrong)
    categories.push('coat');
  const choices = categories.map((category) =>
    items.filter((g) => g.category === category),
  );
  if (choices.some((list) => !list.length)) return null;
  const slots = choices.map((list) => {
    const chosen = list[offset % list.length];
    offset = Math.floor(offset / list.length);
    return ref(chosen);
  });
  return { kind: 'OutfitCard', items: slots, newSpendMinor: 0 };
}
export function recommend(owner, garments, weather, excludes = []) {
  const items = garments.filter((g) => usable(g, owner, excludes));
  const main = outfit(items, weather),
    alt = outfit(items, weather, 1);
  const backup = JSON.stringify(main) !== JSON.stringify(alt) ? alt : null;
  return {
    weather: {
      kind: 'WeatherCard',
      ...weather,
      impact: [
        weather.low < 16 ? '低温加外套' : null,
        weather.rain ? '带伞，优先防泼水鞋面' : null,
        weather.windStrong ? '选择防风外层' : null,
        '步行通勤优先舒适鞋履',
      ].filter(Boolean),
    },
    main,
    backup,
    missingBackup: !backup,
  };
}
export async function tomorrow(owner, timezone, now, ports) {
  const date = plusDays(local(now, timezone).date, 1);
  return recommend(
    owner,
    await ports.wardrobe(owner, date),
    await ports.weather(owner, date),
  );
}
async function planDay(owner, date, ports, granted, previous) {
  const scene =
    granted === true ? (await ports.calendar(owner, date))?.scene : null;
  const garments = await ports.wardrobe(owner, date);
  const items = garments
    .filter((g) => usable(g, owner, []))
    .sort(
      (a, b) =>
        Number(b.scenes?.includes(scene) ?? false) -
        Number(a.scenes?.includes(scene) ?? false),
    );
  const meetingLayer =
    scene === 'client_meeting' && items.some((g) => g.category === 'coat');
  const first = outfit(items, null, 0, meetingLayer);
  const look =
    previous && JSON.stringify(first) === JSON.stringify(previous.look)
      ? outfit(items, null, 1, meetingLayer)
      : first;
  return {
    date,
    id: randomUUID(),
    parentId: previous?.id ?? null,
    confirmed: false,
    scene: publicScenes.has(scene) ? scene : 'daily',
    look,
    conflicts:
      previous?.look?.items.filter(
        (r) =>
          !items.some((g) => g.id === r.garmentId && g.revision === r.revision),
      ) ?? [],
  };
}
export async function planWeek(
  owner,
  weekStart,
  timezone,
  ports,
  granted = false,
) {
  const days = [];
  for (let n = 0; n < 7; n++)
    days.push(await planDay(owner, plusDays(weekStart, n), ports, granted));
  return { kind: 'CalendarCard', owner, weekStart, timezone, days };
}
export async function changeDay(owner, week, dayId, ports, granted = false) {
  if (week.owner !== owner) throw Error('wrong_owner');
  const target = week.days.find((d) => d.id === dayId);
  if (!target) throw Error('stale_day');
  const replacement = await planDay(owner, target.date, ports, granted, target);
  return {
    ...week,
    days: week.days.map((d) => (d.id === dayId ? replacement : d)),
  };
}
const positive = (n) => Number.isSafeInteger(n) && n > 0;
const bases = ['page', 'list', 'promotion', 'sku'];
export function priceDrop(before, after, rule = {}) {
  if (
    !before ||
    !after ||
    !['platform', 'itemId', 'skuId', 'currency', 'priceBasis'].every(
      (key) =>
        typeof before[key] === 'string' &&
        before[key].trim() &&
        before[key] === after[key],
    ) ||
    !bases.includes(before.priceBasis) ||
    !positive(before.priceMinor) ||
    !positive(after.priceMinor) ||
    !(Date.parse(before.fetchedAt) < Date.parse(after.fetchedAt))
  )
    return null;
  const delta = before.priceMinor - after.priceMinor;
  if (
    delta <= 0 ||
    (rule.targetMinor != null && after.priceMinor > rule.targetMinor) ||
    delta < (rule.minDropMinor ?? 1) ||
    delta / before.priceMinor < (rule.minDropRatio ?? 0)
  )
    return null;
  return {
    before,
    after,
    delta,
    note: '同口径参考价，实际到手价以平台结算为准',
  };
}

export function pickProducts(
  owner,
  rule,
  catalog,
  candidates,
  seen = [],
  now = Date.now(),
) {
  const { garments, excludes = [], budgetCapMinor, currency } = catalog;
  if (
    currency !== rule.currency ||
    !positive(budgetCapMinor) ||
    !positive(rule.budgetCapMinor)
  )
    return [];
  const cap = Math.min(rule.budgetCapMinor, budgetCapMinor);
  const available = garments.filter((g) => usable(g, owner, excludes));
  const products = [],
    sent = new Set(seen);
  for (const candidate of candidates) {
    const { snapshot: p, category, tags = [], matchIds = [], risk } = candidate;
    if (
      !p ||
      !p.itemId ||
      !p.platform ||
      !p.id ||
      p.currency !== currency ||
      !positive(p.priceMinor) ||
      p.priceMinor > cap ||
      !(Date.parse(p.expiresAt) > now) ||
      !(Date.parse(p.fetchedAt) <= now) ||
      !bases.includes(p.priceBasis) ||
      category !== rule.category
    )
      continue;
    const key = JSON.stringify([p.platform, p.itemId]);
    if (
      sent.has(key) ||
      garments.some(
        (g) =>
          g.owner === owner &&
          !g.deletedAt &&
          ((g.itemId === p.itemId && g.platform === p.platform) ||
            (candidate.styleKey && g.styleKey === candidate.styleKey)),
      ) ||
      excludes.some((x) => tags.includes(x)) ||
      !rule.hardAttributes.every((x) => tags.includes(x)) ||
      !rule.anchorGarmentIds.every((id) => matchIds.includes(id))
    )
      continue;
    const match = [...new Set(matchIds)].map((id) =>
      available.find((g) => g.id === id),
    );
    if (
      !match.length ||
      match.includes(undefined) ||
      match.some((g) => g.category === category) ||
      !['top', 'bottom', 'shoes'].every(
        (c) => c === category || match.some((g) => g.category === c),
      )
    )
      continue;
    products.push({
      kind: 'ProductCard',
      snapshot: p,
      key,
      match: match.map(ref),
      remainingMinor: cap - p.priceMinor,
      risk: risk ?? '仍需核对尺码',
      duplicate: false,
    });
    sent.add(key);
    if (products.length >= Math.min(3, rule.limit ?? 3)) break;
  }
  return products;
}

export async function content(owner, rule, ports, { date, now, history }) {
  const silent = { status: 'silent_no_match' };
  const latest = history[0];
  switch (rule.kind) {
    case 'morning': {
      const context = await ports.profile(owner);
      const result = recommend(
        owner,
        await ports.wardrobe(owner, date),
        await ports.weather(owner, date),
        context.excludes,
      );
      return result.main ? { result } : silent;
    }
    case 'buyer':
    case 'sourcing': {
      const [budget, profile, garments] = await Promise.all([
        ports.budget(owner),
        ports.profile(owner),
        ports.wardrobe(owner, date),
      ]);
      if (
        !positive(budget.budgetCapMinor) ||
        budget.currency !== rule.currency ||
        !rule.anchorGarmentIds.every((id) =>
          garments.some(
            (g) => g.id === id && usable(g, owner, profile.excludes),
          ),
        )
      )
        return silent;
      // The port maps server-approved vocabulary to P's public search API.
      // Never pass owner, calendar, measurements or wardrobe text to search.
      const snapshots = await ports.searchProducts(
        {
          category: rule.category,
          attributes: rule.hardAttributes,
        },
        owner,
      );
      const candidates = (await ports.match(owner, snapshots, garments)).map(
        (c) => ({
          ...c,
          snapshot: snapshots.find((p) => p.id === c.snapshot?.id),
        }),
      );
      const products = pickProducts(
        owner,
        rule,
        { ...budget, garments, excludes: profile.excludes },
        candidates,
        history.flatMap((h) => h.products?.map((p) => p.key) ?? []),
        now,
      );
      return products.length ? { result: { products } } : silent;
    }
    case 'price': {
      const after = await ports.price(owner, rule.snapshot.id);
      const before = latest?.drop?.after ?? rule.snapshot;
      if (before.priceBasis !== after?.priceBasis)
        return { status: 'skipped_cross_basis' };
      const drop = priceDrop(before, after, rule);
      return drop &&
        Date.parse(after.expiresAt) > now &&
        Date.parse(after.fetchedAt) <= now
        ? { result: { drop } }
        : silent;
    }
    case 'weather_change': {
      const w = await ports.weather(owner, date);
      const last = latest?.weather ?? rule.baseline;
      return last &&
        (Math.abs(w.low - last.low) >= (rule.threshold ?? 5) ||
          (!last.rain && w.rain))
        ? { result: { weather: w } }
        : silent;
    }
    case 'season':
      return { result: { season: rule.season } };
    case 'laundry':
    case 'return': {
      const record = await ports.lifecycle(owner, rule.recordId);
      return record?.owner === owner &&
        record.dueDate === date &&
        record.availability ===
          (rule.kind === 'laundry' ? 'in_laundry' : 'lent')
        ? { result: { recordId: rule.recordId, dueDate: date } }
        : silent;
    }
    default:
      throw Error('invalid_schedule');
  }
}
