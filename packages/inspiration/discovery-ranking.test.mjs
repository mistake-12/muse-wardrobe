import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createUnifiedServices,
  createDiscoveryLibrary,
  rankDiscovery,
  seasonalKeyword,
  verifiedNote,
  withoutExpiredImage,
} from '../products/integration-manifest.mjs';
import f from '../products/fixtures/justoneapi.json' with { type: 'json' };

test('S07 public coarse season, private ranking outside cache and image evidence', async () => {
  const calls = [];
  const services = createUnifiedServices({
    offlineFetch: async (url) => {
      calls.push(new URL(url).searchParams.get('keyword'));
      return Response.json(f.xhs_v6);
    },
  });
  const channel = {
    season: '冬季',
    climate: '湿冷',
    occasion: '通勤',
    city: '上海',
    name: '某某',
    memory: '165cm',
    notes: '秘密',
  };
  assert.equal(seasonalKeyword(channel), '冬季 通勤 穿搭');
  channel.locationGranted = true;
  const r = await services.discover(
    channel,
    { owner: 'a' },
    { hiddenAuthors: ['authorA'] },
  );
  assert.equal(r.data.cards.length, 0);
  const c = (await services.discover(channel, { owner: 'b' })).data.cards[0];
  assert.deepEqual(calls, ['冬季 湿冷 通勤 叠穿 穿搭']);
  assert.throws(() =>
    verifiedNote(c, {
      authorized: true,
      analyzed: true,
      image: c.cover,
      noteRef: 'wrong',
    }),
  );
  assert.equal(
    verifiedNote(c, {
      authorized: true,
      analyzed: true,
      image: c.cover,
      noteRef: c.noteRef,
    }).analysisBasis,
    'image_verified',
  );
  assert.equal(c.analysisBasis, 'text_only');
  assert.equal(withoutExpiredImage(c).sourceRef, c.sourceRef);
  assert.equal(withoutExpiredImage(c).cover, null);
  const lib = createDiscoveryLibrary();
  lib.save('a', 'inspirations', c);
  lib.save('a', 'wishlist_products', {
    id: '1',
    itemId: '12345',
    platform: 'taobao',
    priceMinor: 29000,
    priceBasis: 'page',
    fetchedAt: c.fetchedAt,
  });
  lib.save('a', 'pending_looks', {
    lookVersion: 3,
    lockedSlots: ['pants'],
    owner: 'a',
  });
  assert.equal(lib.list('a', 'inspirations')[0].noteRef, c.noteRef);
  assert.equal(lib.list('a', 'wishlist_products')[0].owned, false);
  assert.equal(lib.list('a', 'pending_looks')[0].lookVersion, 3);
  assert.deepEqual(lib.list('b', 'pending_looks'), []);
  assert.throws(() =>
    lib.save('b', 'pending_looks', { owner: 'a', lookVersion: 3 }),
  );
});
test('cold start normalization, filters and slider precede ranking', () => {
  const row = {
    platform: 'xiaohongshu',
    signals: { style: 1, freshness: 0.1 },
  };
  const rows = [
    { ...row, id: '1' },
    { ...row, id: '1' },
    { ...row, id: '2', signals: { style: 0.5, freshness: 1 } },
    { ...row, id: '3', authorRef: 'hide' },
    { ...row, id: '4', topics: ['窄肩'] },
    { ...row, id: '5', title: '雨鞋' },
    { id: '6', kind: 'ProductCard', priceMinor: 30100 },
    { id: '7', kind: 'ProductCard', priceMinor: null },
  ];
  const options = {
    hiddenAuthors: ['hide'],
    taboos: ['窄肩'],
    hiddenTopics: ['雨鞋'],
    maxMinor: 30000,
  };
  const ranked = rankDiscovery(rows, options);
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].score, 26 / 35);
  assert.equal(ranked[0].coldStart, true);
  assert.equal(rankDiscovery(rows, { ...options, explore: 0 })[0].id, '1');
  assert.equal(rankDiscovery(rows, { ...options, explore: 1 })[0].id, '2');
});
test('S17 verified wear only, explicit conditions, audience and revoke. S12 replica uses viewer wardrobe only', () => {
  const lib = createDiscoveryLibrary();
  const post = {
    confirmed: true,
    wearConfirmed: true,
    imageKind: 'real_wear',
    audience: ['b'],
    filters: { walking: 'long', climate: '湿冷', budget: 'low' },
    mediaRef: 'private',
    formula: ['灰色外套'],
  };
  assert.throws(() => lib.publish('a', { ...post, wearConfirmed: false }));
  const card = lib.publish('a', post);
  const ai = lib.publish('a', { ...post, imageKind: 'ai_preview' });
  const ref = lib.publish('a', { ...post, imageKind: 'community_reference' });
  assert.equal(new Set([card.label, ai.label, ref.label]).size, 3);
  assert.equal(lib.readStory(card.storyRef, 'c'), null);
  assert.deepEqual(lib.experiences('b', { walking: 'long', climate: '湿冷' }), [
    card,
  ]);
  assert.deepEqual(lib.experiences('b', { budget: 'high' }), []);
  assert.doesNotMatch(JSON.stringify(card), /private/);
  const id = card.storyRef;
  lib.save('b', 'inspirations', card);
  assert.deepEqual(
    lib.replicate(id, 'b', [
      { id: 'one', owner: 'a', available: true },
      { id: 'two', owner: 'b', available: true },
    ]).availableRefs,
    ['two'],
  );
  assert.throws(() => lib.revoke('b', id));
  lib.revoke('a', id);
  assert.equal(lib.resolveMedia(id, 'b'), null);
  assert.equal(lib.readStory(id, 'b'), null);
  assert.deepEqual(lib.list('b', 'inspirations'), []);
  assert.deepEqual(lib.experiences('b'), []);
  assert.throws(() => lib.replicate(id, 'b', []));
});
