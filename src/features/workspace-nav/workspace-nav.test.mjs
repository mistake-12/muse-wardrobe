import test from 'node:test';
import assert from 'node:assert/strict';

import {
  WORKSPACE_TABS,
  createWorkspaceStore,
  fromLegacyEntrySurface,
  redactDiagnosticBag,
  sanitizeApiEndpoint,
  sanitizeArchBadge,
  toLegacyEntrySurface,
} from './workspaceStore.ts';

import {
  COLD_START_SIGNALS,
  GAP_RESOLUTION_OPTIONS,
  INITIAL_IN_STORE_CANDIDATES,
  INITIAL_LIFECYCLE_GARMENTS,
  TRAVEL_BUDGET_UPGRADES,
  TRAVEL_CAPSULE_ITEMS,
  TRAVEL_FIVE_DAY_PLANS,
  adoptSwapSuggestionBySelf,
  analyzeRoomCoordination,
  buildDeduplicatedPackingList,
  clampExplorationRatio,
  createInStoreCandidate,
  createInitialStyleRoomState,
  getRoomVisibleLooks,
  getUnavailableGarmentsForToday,
  getWearableGarmentsForToday,
  leaveStyleRoomAndRevoke,
  promoteInStoreCandidateToOwned,
  summarizeColdStartSignals,
  syncLifecycleReminders,
  updateGarmentAvailability,
} from './phaseLogic.ts';

test('five primary workspace tabs map cleanly and preserve origin, lookVersionId, productRef, and scrollAnchor across Discover -> Lumi -> return handoff', () => {
  assert.deepEqual(WORKSPACE_TABS, [
    'today',
    'discover',
    'lumi',
    'wardrobe',
    'profile',
  ]);
  assert.equal(toLegacyEntrySurface('wardrobe'), 'closet');
  assert.equal(toLegacyEntrySurface('profile'), 'mine');
  assert.equal(fromLegacyEntrySurface('closet'), 'wardrobe');
  assert.equal(fromLegacyEntrySurface('mine'), 'profile');

  const store = createWorkspaceStore({ activeTab: 'discover' });

  // User scrolls down Discover feed to a specific Xiaohongshu note.
  store.setScrollAnchor('discover', {
    scrollTop: 486,
    anchorId: 'xhs-note-2026-winter-01',
    section: 'for_you',
  });

  // Cross-entry handoff: Discover -> "保留短外套比例" -> Lumi
  const oatProduct = {
    productId: 'tb-coat-oat-289',
    skuId: 'sku-oat-L',
    title: '燕麦色微宽短款毛呢通勤外套',
    brand: '简素衣研',
    priceYuan: 289,
    sourcePlatform: 'taobao',
    ownershipStatus: 'candidate',
  };

  store.handoffLook({
    fromTab: 'discover',
    targetTab: 'lumi',
    lookId: 'look-commute-01',
    lookVersionId: 'lv-02-oat-289',
    selectedProductRef: oatProduct,
    scrollAnchor: {
      scrollTop: 486,
      anchorId: 'xhs-note-2026-winter-01',
      section: 'for_you',
    },
    sourceNoteId: 'xhs-note-2026-winter-01',
    sourceAuthor: '@林雾穿搭志',
    extractRule: '保留短外套比例',
    lockedGarmentIds: ['garment-black-trousers'],
    budgetYuan: 300,
  });

  const inLumi = store.getState();
  assert.equal(inLumi.activeTab, 'lumi');
  assert.equal(inLumi.origin, 'discover');
  assert.equal(inLumi.activeLookId, 'look-commute-01');
  assert.equal(inLumi.activeLookVersionId, 'lv-02-oat-289');
  assert.deepEqual(inLumi.selectedProductRef, oatProduct);
  assert.equal(inLumi.scrollAnchors.discover.scrollTop, 486);
  assert.equal(inLumi.scrollAnchors.discover.anchorId, 'xhs-note-2026-winter-01');
  assert.equal(inLumi.handoff?.extractRule, '保留短外套比例');
  assert.equal(inLumi.writeCount, 0);

  // Return to origin restores Discover tab AND preserves exact scrollAnchor & lookVersionId
  store.returnToOrigin();
  const returned = store.getState();
  assert.equal(returned.activeTab, 'discover');
  assert.equal(returned.origin, 'discover');
  assert.equal(returned.activeLookId, 'look-commute-01');
  assert.equal(returned.activeLookVersionId, 'lv-02-oat-289');
  assert.equal(returned.scrollAnchors.discover.scrollTop, 486);
  assert.equal(
    returned.scrollAnchors.discover.anchorId,
    'xhs-note-2026-winter-01',
  );
  assert.equal(returned.writeCount, 0);
});

test('opening, switching (TryOn <-> Size), previewing other SKUs, and closing drawers restores exact prior context with ZERO unintended writes', () => {
  const store = createWorkspaceStore({ activeTab: 'discover' });

  const originalProduct = {
    productId: 'tb-coat-oat-289',
    skuId: 'sku-oat-L',
    title: '燕麦色微宽短款毛呢通勤外套',
    priceYuan: 289,
    sourcePlatform: 'taobao',
    ownershipStatus: 'candidate',
  };

  store.handoffLook({
    fromTab: 'discover',
    targetTab: 'lumi',
    lookId: 'look-commute-01',
    lookVersionId: 'lv-02-oat-289',
    selectedProductRef: originalProduct,
    scrollAnchor: {
      scrollTop: 312,
      anchorId: 'xhs-note-2026-winter-01',
    },
    extractRule: '保留短外套比例',
    lockedGarmentIds: ['garment-black-trousers'],
  });

  store.setScrollAnchor('lumi', { scrollTop: 195, anchorId: 'card-v2' });

  // Open TryOn modal
  store.openModal({
    kind: 'tryon',
    title: '虚拟试衣预览',
    previewProductRef: originalProduct,
    previewLookVersionId: 'lv-02-oat-289',
  });

  // Switch to Size modal in arbitrary order AND preview a cheaper candidate inside the drawer
  const tempCheaperProduct = {
    productId: 'tb-coat-navy-219',
    skuId: 'sku-navy-L',
    title: '藏蓝色防风斜纹短款通勤外套',
    priceYuan: 219,
    sourcePlatform: 'taobao',
    ownershipStatus: 'candidate',
  };
  store.switchModal('size', '尺码与实测对照', {
    previewProductRef: tempCheaperProduct,
    previewLookVersionId: 'lv-03-navy-219',
  });
  store.previewInModal({
    previewProductRef: tempCheaperProduct,
    previewLookVersionId: 'lv-03-navy-219',
  });

  const whileOpen = store.getState();
  assert.equal(whileOpen.activeModal?.kind, 'size');
  assert.deepEqual(whileOpen.activeModal?.visitedKinds, ['tryon', 'size']);
  assert.equal(
    whileOpen.activeModal?.previewProductRef?.productId,
    'tb-coat-navy-219',
  );
  assert.equal(whileOpen.writeCount, 0);

  // Closing the modal discards ephemeral preview and restores exact pre-modal state with ZERO writes
  store.closeModal();
  const afterClose = store.getState();
  assert.equal(afterClose.activeModal, null);
  assert.equal(afterClose.activeTab, 'lumi');
  assert.equal(afterClose.origin, 'discover');
  assert.equal(afterClose.activeLookId, 'look-commute-01');
  assert.equal(afterClose.activeLookVersionId, 'lv-02-oat-289');
  assert.deepEqual(afterClose.selectedProductRef, originalProduct);
  assert.equal(afterClose.scrollAnchors.lumi.scrollTop, 195);
  assert.equal(afterClose.scrollAnchors.lumi.anchorId, 'card-v2');
  assert.equal(afterClose.scrollAnchors.discover.scrollTop, 312);
  assert.equal(afterClose.writeCount, 0);
  assert.equal(afterClose.committedWrites.length, 0);

  // Only explicit user write confirmation increments writeCount
  store.commitExplicitWrite({
    kind: 'save_wishlist',
    targetId: 'tb-coat-oat-289',
    summary: '显式确认收藏燕麦短外套',
  });
  assert.equal(store.getState().writeCount, 1);
  assert.equal(store.getState().committedWrites.length, 1);
});

test('ArchABadgeBar helpers enforce arch-a isolation checks and redact secrets/credentials (A00 / S14)', () => {
  const scrubbedUrl = sanitizeApiEndpoint(
    'http://admin:supersecret@127.0.0.1:8887/api/v1/health?token=secret123&mode=preview#hash',
  );
  assert.equal(scrubbedUrl, 'http://127.0.0.1:8887/api/v1/health?mode=preview');
  assert.ok(!scrubbedUrl.includes('supersecret'));
  assert.ok(!scrubbedUrl.includes('secret123'));

  const redactedBag = redactDiagnosticBag({
    IKAWN_API_KEY: 'ikawn-live-999',
    SESSION_SECRET: 'top-secret',
    justOneToken: 'tok-abc',
    bearerHeader: 'Bearer eyJhbGciOi',
    safeRegion: 'local-arch-a',
    retryCount: 0,
  });
  assert.deepEqual(redactedBag, {
    safeRegion: 'local-arch-a',
    retryCount: '0',
  });

  const cleanBadge = sanitizeArchBadge({
    buildId: 'arch-a-20261215.2',
    apiEndpoint: 'http://127.0.0.1:8887/api/v1',
    dbTarget: 'postgresql://muse:password123@127.0.0.1:56432/muse_a',
  });
  assert.equal(cleanBadge.arch, 'arch-a');
  assert.equal(cleanBadge.verified, true);
  assert.ok(!cleanBadge.dbTarget.includes('password123'));

  const legacyMismatch = sanitizeArchBadge({
    apiEndpoint: 'http://127.0.0.1:8787/api/v1',
  });
  assert.equal(legacyMismatch.verified, false);
  assert.match(legacyMismatch.warning ?? '', /8787/);
});

test('Cold-start preference quiz preserves all 5 distinct signal classes and familiarity-to-exploration slider (A15 / S11)', () => {
  assert.deepEqual(COLD_START_SIGNALS, [
    'like',
    'dislike',
    'pretty_not_for_me',
    'want_to_try',
    'already_own_similar',
  ]);

  const summary = summarizeColdStartSignals(
    {
      'cs-look-01': 'like',
      'cs-look-02': 'dislike',
      'cs-look-03': 'want_to_try',
      'cs-look-04': 'already_own_similar',
      'cs-look-05': 'pretty_not_for_me',
    },
    60,
  );

  assert.equal(summary.totalResponded, 5);
  assert.equal(summary.counts.like, 1);
  assert.equal(summary.counts.dislike, 1);
  assert.equal(summary.counts.pretty_not_for_me, 1);
  assert.equal(summary.counts.want_to_try, 1);
  assert.equal(summary.counts.already_own_similar, 1);

  // Crucial S11 distinction: "好看但不适合" MUST NOT leak into like or dislike buckets!
  assert.deepEqual(summary.aestheticOnlyIds, ['cs-look-05']);
  assert.deepEqual(summary.wearCandidateIds, ['cs-look-01']);
  assert.deepEqual(summary.excludedIds, ['cs-look-02']);
  assert.deepEqual(summary.exploreIds, ['cs-look-03']);
  assert.deepEqual(summary.overlapIds, ['cs-look-04']);
  assert.equal(summary.explorationBand, 'balanced');

  assert.equal(clampExplorationRatio(-15), 0);
  assert.equal(clampExplorationRatio(142), 100);
});

test('Travel capsule builds a 5-day 7-item deduplicated checklist and ¥300 budget upgrade comparison (A16 / S11)', () => {
  assert.equal(TRAVEL_FIVE_DAY_PLANS.length, 5);
  assert.equal(TRAVEL_CAPSULE_ITEMS.length, 7);

  const checklist = buildDeduplicatedPackingList(
    TRAVEL_FIVE_DAY_PLANS,
    TRAVEL_CAPSULE_ITEMS,
    new Set(['cap-black-trousers']),
  );

  // Strictly deduplicated to 7 unique physical garments across all 5 days
  assert.equal(checklist.length, 7);
  const uniqueIds = new Set(checklist.map((entry) => entry.item.id));
  assert.equal(uniqueIds.size, 7);

  const blackTrousers = checklist.find(
    (entry) => entry.item.id === 'cap-black-trousers',
  );
  assert.ok(blackTrousers);
  assert.equal(blackTrousers.reuseCount, 5);
  assert.deepEqual(blackTrousers.usedOnDays, [1, 2, 3, 4, 5]);
  assert.equal(blackTrousers.packed, true);

  // All ¥300 budget upgrade options remain within cap and quantify combo deltas
  for (const scenario of TRAVEL_BUDGET_UPGRADES) {
    assert.ok(scenario.spendYuan <= 300);
    assert.equal(scenario.budgetCapYuan, 300);
  }
  const oatUpgrade = TRAVEL_BUDGET_UPGRADES.find(
    (s) => s.id === 'upgrade-oat-289',
  );
  assert.equal(oatUpgrade?.comboDelta, 7);
});

test('In-store visit captures stay candidate_only until explicit purchase confirmation (A17 / S15)', () => {
  const captured = createInStoreCandidate({
    storeName: '来福士 MUJI',
    brand: 'MUJI',
    itemName: '米灰短款衬衫外套',
    skuCode: 'MJ-4550583-102',
    sizeTried: 'L',
    tagPriceYuan: 298,
    mobility: 'free',
    fitFeel: 'roomy',
    comfortScore: 5,
    comfortNotes: '抬手无束缚',
  });

  assert.equal(captured.ownershipState, 'candidate_only');
  assert.equal(captured.hangtagVerified, true);

  const list = [captured, ...INITIAL_IN_STORE_CANDIDATES];
  // Without explicit confirmation, status MUST stay candidate_only
  const unchanged = promoteInStoreCandidateToOwned(list, captured.id, false);
  assert.equal(unchanged[0].ownershipState, 'candidate_only');

  // With explicit purchase confirmation, only target item transitions to confirmed_purchased
  const promoted = promoteInStoreCandidateToOwned(list, captured.id, true);
  assert.equal(promoted[0].ownershipState, 'confirmed_purchased');
  assert.equal(promoted[1].ownershipState, 'candidate_only');
});

test('Style room shares ONLY approved candidates, flags clashes, requires self-confirm adoption, and revokes access on leave (A19 / S18)', () => {
  const initialRoom = createInitialStyleRoomState();
  const visible = getRoomVisibleLooks(initialRoom);

  // Private unapproved draft MUST NOT appear in room visible looks
  assert.ok(!visible.some((l) => l.id === 'room-look-self-private'));
  assert.ok(visible.every((l) => l.approvedForRoom === true));

  // Initial state has a clash: both self and 阿哲 wear 暖灰 short_jacket
  const beforeReport = analyzeRoomCoordination(initialRoom);
  assert.equal(beforeReport.status, 'clash_detected');
  assert.equal(beforeReport.clashes.length, 1);

  // Friend suggestion cannot auto-mutate without explicit self confirmation
  const noAutoAdopt = adoptSwapSuggestionBySelf(initialRoom, 'swap-01', false);
  assert.equal(noAutoAdopt, initialRoom);

  // Explicit self confirmation adopts swap and eliminates the clash
  const afterAdopt = adoptSwapSuggestionBySelf(initialRoom, 'swap-01', true);
  const afterReport = analyzeRoomCoordination(afterAdopt);
  assert.equal(afterReport.status, 'harmonious');
  assert.equal(afterReport.clashes.length, 0);

  // Leaving room immediately revokes all shared grants for self
  const afterLeave = leaveStyleRoomAndRevoke(afterAdopt, '2026-12-15T12:00:00Z');
  assert.equal(afterLeave.joined, false);
  assert.equal(afterLeave.accessRevoked, true);
  assert.deepEqual(afterLeave.revokedGrantIds, [
    'room-look-self-1',
    'room-look-self-2',
  ]);
  const visibleAfterLeave = getRoomVisibleLooks(afterLeave);
  assert.ok(visibleAfterLeave.every((l) => !l.isSelf));
  assert.equal(analyzeRoomCoordination(afterLeave).status, 'revoked');
});

test('Garment lifecycle excludes in_laundry, lent, and resold items from Today wearable set and deduplicates reminders (A20 / S19)', () => {
  assert.deepEqual(
    GAP_RESOLUTION_OPTIONS.map((o) => o.mode),
    ['buy', 'borrow', 'rent', 'alter'],
  );

  const wearable = getWearableGarmentsForToday(INITIAL_LIFECYCLE_GARMENTS);
  const unavailable = getUnavailableGarmentsForToday(INITIAL_LIFECYCLE_GARMENTS);

  const wearableIds = new Set(wearable.map((g) => g.id));
  // in_laundry (cream knit), lent (camel coat), resold (old blazer) MUST be excluded
  assert.ok(!wearableIds.has('garment-cream-knit'));
  assert.ok(!wearableIds.has('garment-camel-coat'));
  assert.ok(!wearableIds.has('garment-old-blazer'));

  // Available core pieces remain wearable
  assert.ok(wearableIds.has('garment-black-trousers'));
  assert.ok(wearableIds.has('garment-grey-jacket'));
  assert.equal(unavailable.length, 3);

  // Marking grey jacket in_laundry immediately removes it from Today's wearable set
  const afterLaundry = updateGarmentAvailability(
    INITIAL_LIFECYCLE_GARMENTS,
    'garment-grey-jacket',
    'in_laundry',
    { expectedReturnDate: '2026-12-17' },
  );
  assert.ok(
    !getWearableGarmentsForToday(afterLaundry).some(
      (g) => g.id === 'garment-grey-jacket',
    ),
  );

  // Syncing reminders twice produces zero duplicate reminder entries
  const pass1 = syncLifecycleReminders(afterLaundry, []);
  const pass2 = syncLifecycleReminders(afterLaundry, pass1);
  assert.equal(pass1.length, pass2.length);
  assert.equal(
    new Set(pass2.map((r) => r.dedupeKey)).size,
    pass2.length,
  );

  // Confirming return of lent camel coat restores it to Today's wearable set and resolves its reminder
  const afterReturn = updateGarmentAvailability(
    afterLaundry,
    'garment-camel-coat',
    'available',
  );
  assert.ok(
    getWearableGarmentsForToday(afterReturn).some(
      (g) => g.id === 'garment-camel-coat',
    ),
  );
  const resolvedReminders = syncLifecycleReminders(afterReturn, pass2);
  const loanRem = resolvedReminders.find(
    (r) => r.garmentId === 'garment-camel-coat',
  );
  assert.equal(loanRem?.resolved, true);
});
