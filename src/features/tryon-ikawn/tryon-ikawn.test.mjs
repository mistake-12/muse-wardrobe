import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  DEFAULT_IKAWN_CLIENT_MODE,
  IKAWN_BACKEND_ENDPOINTS,
  IKAWN_LIVE_CALLS_ENABLED,
  IKAWN_MIRROR_CAPABILITY,
  IKAWN_MIRROR_MODEL,
  IkawnQuotaGuardError,
  assertSafeBackendEndpoint,
  createIkawnBackendApi,
  createMockCameraStream,
  loadIkawnMirrorBrowserSdk,
  startIkawnMirrorSession,
} from './ikawnClient.ts';
import {
  createIkawnTryOnController,
  isPreviewOnlyIntent,
  parseVoiceSwapCommand,
} from './useIkawnTryOn.ts';

const SUBJECT = {
  personRefId: 'person-demo-01',
  label: '我的全身参考照',
  sourceKind: 'upload',
  safetyVerified: true,
};

const OAT_COAT = {
  itemId: 'p-oat-289',
  skuId: 'sku-oat-289-L',
  name: '289元 燕麦色短款通勤外套',
  sourceKind: 'candidate',
  referenceImage: 'https://cdn.example.invalid/oat-289.jpg',
  lookVersionId: 'lv-1',
  lookRevision: 1,
  slot: 'coat',
  priceMinor: 28900,
  currency: 'CNY',
  colorLabel: '燕麦色',
};

const NAVY_COAT = {
  itemId: 'p-navy-219',
  skuId: 'sku-navy-219-L',
  name: '219元 藏蓝色短款通勤外套',
  sourceKind: 'candidate',
  referenceImage: 'https://cdn.example.invalid/navy-219.jpg',
  lookVersionId: 'lv-2',
  lookRevision: 2,
  slot: 'coat',
  priceMinor: 21900,
  currency: 'CNY',
  colorLabel: '藏蓝色',
};

const GREY_OWNED_COAT = {
  itemId: 'g-grey-coat',
  skuId: 'g-grey-coat',
  name: '自有灰色通勤外套',
  sourceKind: 'owned',
  referenceImage: 'https://cdn.example.invalid/grey-owned.jpg',
  lookVersionId: 'lv-0',
  lookRevision: 0,
  slot: 'coat',
  priceMinor: 0,
  currency: 'CNY',
  colorLabel: '灰色',
};

test('hard zero-live-call guard defaults to mock mode, blocks live api.ikawn.com calls, and never exposes IKAWN_API_KEY', async () => {
  assert.equal(DEFAULT_IKAWN_CLIENT_MODE, 'mock');
  assert.equal(IKAWN_LIVE_CALLS_ENABLED, false);
  assert.equal(IKAWN_MIRROR_MODEL, 'mirror-1');
  assert.equal(IKAWN_MIRROR_CAPABILITY, 'tryon');

  let sdkImportAttempted = false;
  await assert.rejects(
    loadIkawnMirrorBrowserSdk({ mode: 'live' }, async () => {
      sdkImportAttempted = true;
      return {};
    }),
    (err) => err instanceof IkawnQuotaGuardError && err.code === 'IKAWN_LIVE_DISABLED',
  );
  assert.equal(sdkImportAttempted, false);

  let cameraRequested = false;
  await assert.rejects(
    startIkawnMirrorSession({
      mode: 'live',
      item: OAT_COAT,
      consentToken: 'consent-ok',
      captureCamera: async () => {
        cameraRequested = true;
        return createMockCameraStream();
      },
    }),
    (err) => err instanceof IkawnQuotaGuardError && err.code === 'IKAWN_LIVE_DISABLED',
  );
  assert.equal(cameraRequested, false);

  assert.throws(
    () => assertSafeBackendEndpoint('https://api.ikawn.com/v1/realtime-sessions'),
    IkawnQuotaGuardError,
  );

  // Verify frontend source never reads IKAWN_API_KEY from env
  const clientSource = await readFile(new URL('./ikawnClient.ts', import.meta.url), 'utf8');
  assert.equal(clientSource.includes('VITE_IKAWN_API_KEY'), false);
  assert.equal(clientSource.includes('process.env.IKAWN_API_KEY'), false);
  assert.equal(clientSource.includes('import.meta.env.IKAWN_API_KEY'), false);
});

test('backend API contract sends Idempotency-Key, capability tryon, model mirror-1, heartbeat, connection, and DELETE', async () => {
  const calls = [];
  const api = createIkawnBackendApi({
    csrfToken: 'csrf-a-token',
    fetcher: async (url, init) => {
      calls.push({ url: String(url), method: init?.method, headers: init?.headers, body: init?.body });
      if (url === IKAWN_BACKEND_ENDPOINTS.createSession) {
        return new Response(
          JSON.stringify({
            sessionId: 'sess-a-1',
            sessionToken: 'scoped-short-token',
            expiresAt: '2026-12-15T05:00:00Z',
            heartbeatIntervalMs: 30000,
            capability: 'tryon',
            model: 'mirror-1',
            estimatedQuotaUnits: 1,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });

  const desc = await api.createSession(
    {
      capability: 'tryon',
      model: 'mirror-1',
      lookVersionId: 'lv-2',
      itemRef: {
        itemId: NAVY_COAT.itemId,
        skuId: NAVY_COAT.skuId,
        sourceKind: 'candidate',
        referenceImage: NAVY_COAT.referenceImage,
      },
      consentToken: 'consent-user-1',
    },
    'idem-key-123',
  );
  assert.equal(desc.sessionId, 'sess-a-1');
  await api.reportConnection('sess-a-1', 'connected');
  await api.heartbeat('sess-a-1');
  await api.deleteSession('sess-a-1');

  assert.equal(calls.length, 4);
  assert.equal(calls[0].url, '/api/v1/realtime-sessions');
  assert.equal(calls[0].headers['Idempotency-Key'], 'idem-key-123');
  assert.equal(calls[0].headers['X-CSRF-Token'], 'csrf-a-token');
  const body = JSON.parse(calls[0].body);
  assert.equal(body.capability, 'tryon');
  assert.equal(body.model, 'mirror-1');
  assert.equal(body.lookVersionId, 'lv-2');
  assert.equal(body.consentToken, 'consent-user-1');
  assert.equal(calls[1].url, '/api/v1/realtime-sessions/sess-a-1/connection');
  assert.equal(calls[2].url, '/api/v1/realtime-sessions/sess-a-1/heartbeat');
  assert.equal(calls[3].url, '/api/v1/realtime-sessions/sess-a-1');
  assert.equal(calls[3].method, 'DELETE');
});

test('M15: "看看链接里的图片，不要生成" triggers 0 generations, 0 camera calls, and requires explicit consent before start', async () => {
  assert.equal(isPreviewOnlyIntent('看看链接里的图片，不要生成'), true);
  assert.equal(isPreviewOnlyIntent('换成藏蓝外套'), false);

  let cameraCalls = 0;
  const ctrl = createIkawnTryOnController({
    subject: SUBJECT,
    activeWorkspaceLookVersionId: 'lv-1',
    initialCandidates: [OAT_COAT, NAVY_COAT],
    captureCamera: async () => {
      cameraCalls += 1;
      return createMockCameraStream();
    },
  });

  const parsed = await ctrl.executeVoiceCommand('看看链接里的图片，不要生成');
  assert.equal(parsed.kind, 'preview_only_no_gen');
  assert.equal(ctrl.getState().phase, 'preview_only');
  assert.equal(ctrl.getState().generationCount, 0);
  assert.equal(ctrl.getState().realtimeSessionCount, 0);
  assert.equal(ctrl.getState().cameraRequestCount, 0);
  assert.equal(cameraCalls, 0);

  // Opening start modal still does not start camera until consent checkbox is explicitly checked
  ctrl.requestStartRealtime(OAT_COAT);
  assert.equal(ctrl.getState().phase, 'consent_required');
  const blocked = await ctrl.confirmConsentAndStart();
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'CONSENT_NOT_CHECKED');
  assert.equal(cameraCalls, 0);

  ctrl.cancelConsentAndViewImageOnly();
  assert.equal(ctrl.getState().phase, 'preview_only');
  assert.equal(ctrl.getState().generationCount, 0);
});

test('M16: camera denied gracefully offers Seedream static photo fallback with 0 backend sessions and 0 automatic charges', async () => {
  let backendSessionCreates = 0;
  const backendApi = {
    async createSession() {
      backendSessionCreates += 1;
      throw new Error('Should never create session when camera is denied');
    },
    async heartbeat() {
      return { ok: true };
    },
    async reportConnection() {
      return { ok: true };
    },
    async deleteSession() {
      return { ok: true };
    },
  };

  const ctrl = createIkawnTryOnController({
    subject: SUBJECT,
    activeWorkspaceLookVersionId: 'lv-1',
    initialCandidates: [OAT_COAT, NAVY_COAT],
    backendApi,
    captureCamera: async () => {
      const err = new Error('User denied camera permission');
      err.name = 'NotAllowedError';
      throw err;
    },
  });

  ctrl.requestStartRealtime(OAT_COAT);
  ctrl.setConsentChecked(true);
  const startRes = await ctrl.confirmConsentAndStart();

  assert.equal(startRes.ok, false);
  assert.equal(startRes.reason, 'CAMERA_DENIED');
  assert.equal(ctrl.getState().phase, 'camera_denied');
  assert.equal(backendSessionCreates, 0);
  assert.equal(ctrl.getState().realtimeSessionCount, 0);
  assert.equal(ctrl.getState().staticPhotoChargesCount, 0);

  // Switching to static photo entry must NOT auto-charge or auto-generate
  ctrl.switchToStaticPhotoFallback();
  assert.equal(ctrl.getState().phase, 'static_photo_fallback');
  assert.equal(ctrl.getState().generationCount, 0);
  assert.equal(ctrl.getState().staticPhotoChargesCount, 0);
});

test('M17: strict isSwapping lock, monotonic swapSeq rejects late frames, and closing releases camera tracks + returns to look version', async () => {
  const mockCamera = createMockCameraStream('cam-m17');
  const deletedSessions = [];
  const backendApi = {
    async createSession(payload) {
      return {
        sessionId: `sess-${payload.lookVersionId}`,
        sessionToken: 'mock-tok',
        expiresAt: '2026-12-15T06:00:00Z',
        heartbeatIntervalMs: 0,
        capability: 'tryon',
        model: 'mirror-1',
        estimatedQuotaUnits: 0,
      };
    },
    async heartbeat() {
      return { ok: true };
    },
    async reportConnection() {
      return { ok: true };
    },
    async deleteSession(id) {
      deletedSessions.push(id);
      return { ok: true };
    },
  };

  let releaseSwapGate;
  const swapStarted = new Promise((resolve) => {
    releaseSwapGate = resolve;
  });
  let unlockSet;
  const setBlockedPromise = new Promise((resolve) => {
    unlockSet = resolve;
  });

  const ctrl = createIkawnTryOnController({
    subject: SUBJECT,
    activeWorkspaceLookVersionId: 'lv-2',
    initialCandidates: [OAT_COAT, NAVY_COAT, GREY_OWNED_COAT],
    backendApi,
    captureCamera: async () => mockCamera,
    mockOptions: {
      swapGate: async () => {
        releaseSwapGate();
        await setBlockedPromise;
      },
    },
  });

  ctrl.requestStartRealtime(OAT_COAT);
  ctrl.setConsentChecked(true);
  const started = await ctrl.confirmConsentAndStart();
  assert.equal(started.ok, true);
  assert.equal(ctrl.getState().acceptedSku?.skuId, OAT_COAT.skuId);
  assert.equal(ctrl.getState().swapSeq, 1);

  // Start swapping to Navy coat (enters isSwapping lock)
  const swapPromise = ctrl.swapGarment(NAVY_COAT);
  await swapStarted;
  assert.equal(ctrl.getState().isSwapping, true);
  assert.equal(ctrl.getState().requestedSku?.skuId, NAVY_COAT.skuId);
  // Accepted SKU stays on OAT_COAT until swap completes
  assert.equal(ctrl.getState().acceptedSku?.skuId, OAT_COAT.skuId);

  // Concurrent rapid tap while isSwapping === true MUST be blocked
  const concurrentAttempt = await ctrl.swapGarment(GREY_OWNED_COAT);
  assert.equal(concurrentAttempt.ok, false);
  assert.equal(concurrentAttempt.reason, 'SWAP_IN_PROGRESS');
  assert.equal(ctrl.getState().blockedConcurrentSwaps, 1);

  // Finish the Navy swap
  unlockSet();
  const swapDone = await swapPromise;
  assert.equal(swapDone.ok, true);
  assert.equal(swapDone.swapSeq, 2);
  assert.equal(ctrl.getState().isSwapping, false);
  assert.equal(ctrl.getState().acceptedSku?.skuId, NAVY_COAT.skuId);
  assert.equal(ctrl.getState().acceptedFrameSeq, 2);

  // Simulate late/out-of-order frame from old swapSeq #1 (OAT_COAT) arriving AFTER Navy #2
  const mockSession = ctrl.getActiveMockSession();
  assert.ok(mockSession);
  assert.equal(mockSession.liveNetworkCalls, 0);
  assert.equal(mockSession.setCalls.length, 1);

  const lateResult = ctrl.receiveIncomingFrame({
    swapSeq: 1,
    skuId: OAT_COAT.skuId,
    itemId: OAT_COAT.itemId,
    itemName: OAT_COAT.name,
    lookVersionId: 'lv-1',
    referenceImage: OAT_COAT.referenceImage,
    previewUrl: 'data:image/svg+xml,<svg/>',
    capturedAt: '2026-12-15T04:00:00Z',
    synthetic: true,
  });
  assert.equal(lateResult.accepted, false);
  assert.equal(lateResult.reason, 'STALE_SWAP_SEQ');
  assert.equal(ctrl.getState().lateFramesDropped, 1);
  // Displayed acceptedSku MUST NOT revert to OAT_COAT!
  assert.equal(ctrl.getState().acceptedSku?.skuId, NAVY_COAT.skuId);

  // Close session: must disconnect remote session, stop ALL camera tracks, DELETE session, return to lv-2
  await ctrl.closeSession('user_closed');
  assert.equal(ctrl.getState().phase, 'disconnected');
  assert.equal(mockSession.disconnected, true);
  assert.equal(mockCamera.tracks[0].stopped, true);
  assert.equal(mockCamera.tracks[0].readyState, 'ended');
  assert.deepEqual(deletedSessions, ['sess-lv-1']);
  assert.equal(ctrl.getState().returnedLookVersionId, 'lv-2');

  // Late frame after close is also rejected
  const postCloseLate = ctrl.receiveIncomingFrame({
    swapSeq: 3,
    skuId: NAVY_COAT.skuId,
    itemId: NAVY_COAT.itemId,
    itemName: NAVY_COAT.name,
    lookVersionId: 'lv-2',
    referenceImage: NAVY_COAT.referenceImage,
    previewUrl: 'data:image/svg+xml,<svg/>',
    capturedAt: '2026-12-15T04:01:00Z',
    synthetic: true,
  });
  assert.equal(postCloseLate.accepted, false);
  assert.equal(postCloseLate.reason, 'SESSION_NOT_LIVE');
});

test('M18: viewing previous look version (lv-1) result marks old-version badge without regenerating', () => {
  const ctrl = createIkawnTryOnController({
    subject: SUBJECT,
    activeWorkspaceLookVersionId: 'lv-2',
    initialCandidates: [OAT_COAT, NAVY_COAT],
    initialSavedResults: [
      {
        resultId: 'res-lv1-oat',
        lookVersionId: 'lv-1',
        lookRevision: 1,
        itemId: OAT_COAT.itemId,
        skuId: OAT_COAT.skuId,
        itemName: OAT_COAT.name,
        provider: 'ikawn_mirror',
        mode: 'realtime_mirror',
        previewUrl: 'data:image/svg+xml,<svg/>',
        createdAt: '2026-12-15T03:30:00Z',
        retainedByUser: false,
        priceMinor: 28900,
      },
    ],
  });

  const res = ctrl.viewSavedResult('res-lv1-oat');
  assert.equal(res.ok, true);
  assert.equal(res.isOldVersion, true);
  assert.equal(ctrl.getState().phase, 'viewing_saved_result');
  assert.equal(ctrl.getState().viewingResultId, 'res-lv1-oat');
  assert.equal(ctrl.getState().generationCount, 0);
  assert.equal(ctrl.getState().realtimeSessionCount, 0);
  assert.match(ctrl.getState().statusMessage ?? '', /旧版本.*lv-1.*未重新生成/);

  // Only explicitly retained results become retainedByUser: true
  assert.equal(ctrl.getState().savedResults[0].retainedByUser, false);
  ctrl.retainSavedResult('res-lv1-oat');
  assert.equal(ctrl.getState().savedResults[0].retainedByUser, true);
});

test('S16: voice quick-swap, offline drop resource teardown, and Virtual Shortlist add/remove/prioritize without creating orders', async () => {
  const mockCamera = createMockCameraStream('cam-s16');
  const ctrl = createIkawnTryOnController({
    subject: SUBJECT,
    activeWorkspaceLookVersionId: 'lv-2',
    initialCandidates: [OAT_COAT, NAVY_COAT],
    captureCamera: async () => mockCamera,
    mockOptions: { swapDelayMs: 0 },
  });

  // Voice parsing offline check
  const parsedNavy = parseVoiceSwapCommand('换成藏蓝', [OAT_COAT, NAVY_COAT]);
  assert.equal(parsedNavy.kind, 'swap_garment');
  assert.equal(parsedNavy.candidate.skuId, NAVY_COAT.skuId);

  // Start session explicitly
  ctrl.requestStartRealtime(OAT_COAT);
  ctrl.setConsentChecked(true);
  await ctrl.confirmConsentAndStart();

  // Voice quick-swap inside live session
  await ctrl.executeVoiceCommand('换成藏蓝');
  assert.equal(ctrl.getState().acceptedSku?.skuId, NAVY_COAT.skuId);

  // Add both items to Virtual Shortlist (decoupled from acceptedSku!)
  await ctrl.executeVoiceCommand('加入虚拟购物车');
  ctrl.addToShortlist(OAT_COAT, { priorityTier: 'high' });
  assert.equal(ctrl.getState().shortlistItems.length, 2);
  assert.equal(ctrl.getState().shortlistItems[0].skuId, NAVY_COAT.skuId);
  assert.equal(ctrl.getState().shortlistItems[0].priorityRank, 1);
  assert.equal(ctrl.getState().shortlistItems[1].skuId, OAT_COAT.skuId);
  assert.equal(ctrl.getState().shortlistItems[1].priorityRank, 2);

  // Reorder priority: move OAT_COAT up to #1
  ctrl.moveShortlistItem(OAT_COAT.itemId, 'up');
  assert.equal(ctrl.getState().shortlistItems[0].skuId, OAT_COAT.skuId);
  assert.equal(ctrl.getState().shortlistItems[0].priorityRank, 1);
  assert.equal(ctrl.getState().shortlistItems[1].skuId, NAVY_COAT.skuId);
  assert.equal(ctrl.getState().shortlistItems[1].priorityRank, 2);

  // Accepted SKU stays NAVY_COAT while shortlist top is OAT_COAT (explicit separation!)
  assert.equal(ctrl.getState().acceptedSku?.skuId, NAVY_COAT.skuId);

  // Remove item from shortlist
  ctrl.removeFromShortlist(OAT_COAT.itemId);
  assert.equal(ctrl.getState().shortlistItems.length, 1);
  assert.equal(ctrl.getState().shortlistItems[0].priorityRank, 1);

  // NEVER creates real orders
  assert.equal(ctrl.getState().realOrderCount, 0);

  // Network offline immediately releases camera tracks and closes remote session
  const mockSess = ctrl.getActiveMockSession();
  await ctrl.handleNetworkOffline();
  assert.equal(ctrl.getState().phase, 'disconnected');
  assert.equal(ctrl.getState().disconnectReason, 'network_offline');
  assert.equal(mockCamera.tracks[0].stopped, true);
  assert.equal(mockSess?.disconnected, true);
});
