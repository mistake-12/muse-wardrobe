import { randomUUID } from 'node:crypto';
import {
  immutable,
  requireInput,
  publicKeyword,
  rawId,
} from '../products/source-intent.mjs';
import { budgetStatus } from '../products/unified-search-service.mjs';

export function seasonalKeyword({
  season,
  climate,
  locationGranted = false,
  manualClimate = false,
  occasion = '通勤',
}) {
  requireInput(
    ['春季', '夏季', '秋季', '冬季', '春夏', '秋冬'].includes(season) &&
      ['通勤', '日常', '上课', '约会', '旅行', '运动'].includes(occasion),
  );
  const weather =
    (locationGranted === true || manualClimate === true) &&
    ['湿冷', '干冷', '湿热', '炎热', '温暖', '凉爽'].includes(climate)
      ? climate
      : null;
  return publicKeyword(
    [season, weather, occasion, weather?.endsWith('冷') ? '叠穿' : null, '穿搭']
      .filter(Boolean)
      .join(' '),
  );
}
const weights = {
  relevance: [100, 0, 0, 0, 0, 0],
  initial: [25, 25, 15, 15, 10, 10],
  wardrobe: [15, 45, 15, 10, 5, 10],
};
const dimensions = [
  'style',
  'compatibility',
  'season',
  'behavior',
  'popularity',
  'freshness',
];
export function rankDiscovery(
  rows,
  {
    variant = 'initial',
    explore = 0.5,
    hiddenAuthors = [],
    hiddenTopics = [],
    taboos = [],
    maxMinor,
    shoppingLimit = Infinity,
  } = {},
) {
  requireInput(
    Object.hasOwn(weights, variant) &&
      Number.isFinite(explore) &&
      explore >= 0 &&
      explore <= 1,
  );
  const seen = new Set(),
    ranked = [];
  for (const item of rows) {
    const id = item.itemId ?? item.noteRef ?? item.id;
    const k = item.platform + ':' + id;
    const topics = [
      ...(item.topics ?? item.untrusted?.tags ?? []),
      ...Object.values(item.styleElements ?? {}).flat(),
    ];
    const product = item.kind === 'ProductCard';
    if (
      !id ||
      seen.has(k) ||
      hiddenAuthors.includes(item.authorRef) ||
      item.forbidden ||
      [...hiddenTopics, ...taboos].some(
        (t) => t && (topics.includes(t) || item.title?.includes(t)),
      ) ||
      (product &&
        maxMinor != null &&
        budgetStatus(
          {
            ...item,
            lowMinor: item.lowMinor ?? item.priceMinor,
            highMinor: item.highMinor ?? item.priceMinor,
          },
          maxMinor,
        ) !== 'strict_match')
    )
      continue;
    seen.add(k);
    let sum = 0,
      total = 0;
    const signals = item.signals ?? {};
    dimensions.forEach((name, index) => {
      const value = signals[name];
      if (!Number.isFinite(value) || value < 0 || value > 1) return;
      const factor = [
        1.5 - explore,
        1.5 - explore,
        1,
        1.5 - explore,
        1,
        0.5 + explore,
      ][index];
      const w = weights[variant][index] * factor;
      sum += w * value;
      total += w;
    });
    ranked.push({
      ...item,
      score: total ? sum / total : 0,
      coldStart:
        !Number.isFinite(signals.behavior) ||
        !Number.isFinite(signals.compatibility),
    });
  }
  let count = 0;
  return ranked
    .sort((a, b) => b.score - a.score)
    .filter((x) => x.kind !== 'ProductCard' || ++count <= shoppingLimit);
}
export function withoutExpiredImage(card) {
  return { ...card, images: [], cover: null, refreshRequiresConsent: true };
}
export function verifiedNote(card, { noteRef, image, analyzed, authorized }) {
  requireInput(
    authorized === true &&
      analyzed === true &&
      noteRef === card.noteRef &&
      card.images.includes(image),
  );
  return immutable({
    ...structuredClone(card),
    analysisBasis: 'image_verified',
  });
}

const sections = ['inspirations', 'wishlist_products', 'pending_looks'];
const labels = {
  real_wear: '真实穿着经验图',
  ai_preview: 'AI 试穿生成预览图',
  community_reference: '社区参考图',
};
const conditions = ['walking', 'climate', 'budget'];
const allowedConditions = {
  walking: ['short', 'medium', 'long'],
  climate: ['湿冷', '干冷', '湿热', '炎热', '温暖', '凉爽'],
  budget: ['low', 'medium', 'high'],
};
// Owner comes from the authenticated application. Store only projections and resolve grants on each read.
export function createDiscoveryLibrary({
  collections = new Map(),
  stories = new Map(),
} = {}) {
  function shelf(owner, section) {
    requireInput(owner && sections.includes(section));
    const key = JSON.stringify([owner, section]);
    if (!collections.has(key)) collections.set(key, new Map());
    return collections.get(key);
  }
  function readStory(id, viewer) {
    const row = stories.get(id);
    return viewer &&
      row &&
      (row.publicShare || row.audience.includes(viewer) || row.owner === viewer)
      ? row.card
      : null;
  }
  return {
    save(owner, section, value) {
      const target = shelf(owner, section);
      const ref = value.storyRef;
      let saved;
      if (ref) {
        requireInput(section === 'inspirations' && readStory(ref, owner));
        saved = { storyRef: ref };
      } else if (section === 'inspirations') {
        requireInput(
          value.kind === 'InspirationCard' &&
            value.platform === 'xiaohongshu' &&
            rawId(value.noteRef),
        );
        const { noteRef, authorRef, author, title, styleElements, sourceRef } =
          value;
        saved = { noteRef, authorRef, author, title, styleElements, sourceRef };
      } else if (section === 'wishlist_products') {
        requireInput(
          value.platform === 'taobao' &&
            value.itemId &&
            value.fetchedAt &&
            value.priceBasis &&
            !value.owned,
        );
        saved = { ...value, owned: false };
      } else {
        requireInput(value.owner === owner && value.lookVersion);
        saved = {
          lookVersion: value.lookVersion,
          lockedSlots: value.lockedSlots ?? [],
        };
      }
      const key = ref ?? saved.noteRef ?? saved.id ?? saved.lookVersion;
      target.set(key, immutable(structuredClone(saved)));
      return key;
    },
    list(owner, section) {
      return [...shelf(owner, section).values()]
        .map((x) => (x.storyRef ? readStory(x.storyRef, owner) : x))
        .filter(Boolean);
    },
    remove: (owner, section, key) => shelf(owner, section).delete(key),
    publish(
      owner,
      {
        confirmed,
        publicShare = false,
        audience = [],
        imageKind,
        mediaRef,
        wearConfirmed,
        filters = {},
        formula = [],
      },
    ) {
      requireInput(
        owner &&
          confirmed === true &&
          (publicShare === true || audience.length > 0) &&
          Array.isArray(audience) &&
          Object.hasOwn(labels, imageKind) &&
          rawId(mediaRef),
      );
      requireInput(imageKind !== 'real_wear' || wearConfirmed === true);
      requireInput(
        Object.keys(filters).every(
          (k) =>
            conditions.includes(k) && allowedConditions[k].includes(filters[k]),
        ),
      );
      const storyRef = randomUUID();
      const card = immutable({
        kind: 'InspirationCard',
        storyRef,
        imageKind,
        label: labels[imageKind],
        filters: { ...filters },
        formula: formula.map(publicKeyword),
      });
      stories.set(storyRef, {
        owner,
        card,
        mediaRef,
        publicShare: publicShare === true,
        audience: [...audience],
      });
      return card;
    },
    readStory,
    resolveMedia(id, viewer) {
      return readStory(id, viewer) ? stories.get(id).mediaRef : null;
    },
    experiences(viewer, selected = {}) {
      requireInput(
        Object.keys(selected).every(
          (k) =>
            conditions.includes(k) &&
            allowedConditions[k].includes(selected[k]),
        ),
      );
      return [...stories.keys()]
        .map((id) => readStory(id, viewer))
        .filter(
          (c) =>
            c?.imageKind === 'real_wear' &&
            Object.entries(selected).every(([k, v]) => c.filters[k] === v),
        );
    },
    replicate(id, viewer, wardrobe) {
      const card = readStory(id, viewer);
      requireInput(card);
      return {
        formula: card.formula,
        availableRefs: wardrobe
          .filter((w) => w.owner === viewer && w.available === true)
          .map((w) => w.id),
      };
    },
    revoke(owner, id) {
      requireInput(owner && stories.get(id)?.owner === owner);
      stories.delete(id);
      for (const saved of collections.values())
        if (saved.get(id)?.storyRef === id) saved.delete(id);
    },
  };
}
