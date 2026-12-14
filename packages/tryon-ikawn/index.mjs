import { randomUUID } from 'node:crypto';
import { createIkawnClient, check, id, key, digest } from './transport.mjs';
export * from './transport.mjs';

const disclaimer = 'AI 生成，视觉试穿预览不能证明真实合身。';
function bindingOf(p) {
  const mode = p.mode ?? 'realtime';
  check(['single', 'outfit', 'realtime'].includes(mode));
  const live = mode === 'realtime';
  const model = live ? (p.model ?? 'mirror-1') : 'doubao-seedream-5-5-261028';
  if (live)
    check(
      (!p.capability || p.capability === 'tryon') &&
        ['mirror-1', 'mirror-pro-1'].includes(model),
    );
  check(!(p.itemRef && p.itemRefs));
  const refs = p.itemRefs ?? [p.itemRef];
  check(
    Array.isArray(refs) &&
      refs.length > 0 &&
      refs.length <= (mode === 'outfit' ? 5 : 1),
  );
  const itemRefs = refs.map((r) => {
    check(['owned', 'candidate'].includes(r?.sourceKind));
    check(
      !live ||
        (typeof r.referenceImage === 'string' &&
          r.referenceImage.length > 0 &&
          r.referenceImage.length <= 2048),
    );
    const itemId = id(r.itemId ?? r.snapshotId);
    check(r.snapshotId == null || r.snapshotId === itemId);
    return {
      itemId,
      sourceKind: r.sourceKind,
      skuId: r.skuId == null ? null : id(r.skuId),
      ...(live ? { referenceImage: r.referenceImage } : {}),
    };
  });
  check(new Set(itemRefs.map((r) => r.itemId)).size === refs.length);
  return {
    mode,
    model,
    personRef: live ? 'camera' : id(p.personRef),
    lookVersionId: id(p.lookVersionId),
    itemRefs,
  };
}
function passive(p) {
  if (
    p.intent === 'view_only' ||
    /不要生成|不生成|只看.*图|看看链接里的图片/.test(p.text)
  )
    return { status: 'view_only', operations: [], startCamera: false };
  if (p.cameraDenied || ['denied', 'NotAllowedError'].includes(p.cameraError))
    return {
      type: 'TryOnCard',
      mode: 'single',
      provider: 'seedream',
      status: 'needs_photo',
      lookVersionId: p.lookVersionId,
      itemRef: p.itemRef,
      requiresConsent: true,
      startCamera: false,
    };
}
function scopedSession(response) {
  const { data } = response;
  return id(data.session_id ?? data.sessionId ?? data.id ?? data.session?.id);
}
const terminal = (data) =>
  ['ended', 'closed', 'expired', 'failed', 'cancelled', 'completed'].includes(
    data.status,
  );
export function createTryOnService({
  loadLook,
  runPhoto,
  client = createIkawnClient(),
  now = Date.now,
}) {
  const grants = new Map(),
    jobs = new Map(),
    sessions = new Map();
  async function verify(owner, b) {
    const look = await loadLook(id(owner), b.lookVersionId);
    check(
      look?.owner === owner &&
        look.id === b.lookVersionId &&
        b.itemRefs.every((i) =>
          Object.values(look.slots).some(
            (s) =>
              s?.kind === i.sourceKind &&
              (s.kind === 'owned' ? s.garmentId : s.snapshotId) === i.itemId &&
              (!s.skuId || s.skuId === i.skuId),
          ),
        ),
      'NOT_FOUND',
      404,
    );
  }
  function proposal(binding) {
    const live = binding.mode === 'realtime';
    return {
      type: 'TryOnCard',
      status: 'awaiting_confirmation',
      ...binding,
      disclaimer,
      processing: live
        ? '仅实时处理，不保存原视频'
        : '上传原照及衣物图至 Seedream，临时人物照 24 小时，未保存效果 7 天',
      estimatedConsumption: live
        ? client.mock
          ? '离线模拟，0 额度'
          : '1 次连接，按连接时长消耗秒数，排队免费'
        : '1 次 Seedream 图片生成',
    };
  }
  async function request(owner, p) {
    const stop = passive(p);
    if (stop) return stop;
    const binding = bindingOf(p);
    await verify(owner, binding);
    return proposal(binding);
  }
  // Only from the app's authenticated confirmation event, never an Agent tool.
  async function confirm(owner, p, accepted) {
    const card = await request(owner, p);
    if (card.status !== 'awaiting_confirmation') return card;
    check(
      ['person', 'garments', 'processing', 'consumption'].every(
        (k) => accepted?.[k] === true,
      ),
      'CONSENT_REQUIRED',
      403,
    );
    const consentToken = randomUUID(),
      expiresAt = now() + 300000;
    grants.set(consentToken, { owner, expiresAt, scope: digest(card) });
    return { consentToken, expiresAt };
  }
  function session(owner, sessionId) {
    const record = sessions.get(sessionId);
    check(record && record.owner === owner, 'NOT_FOUND', 404);
    return record;
  }
  function track(owner, b, response) {
    const sessionId = scopedSession(response);
    let s = sessions.get(sessionId);
    if (!s) {
      s = { owner, original: b, current: b, sessionId, swapSeq: 1 };
      sessions.set(sessionId, s);
    }
    check(
      owner === s.owner && digest(s.original) === digest(b),
      'SESSION_MISMATCH',
      409,
    );
    if (!s.closing)
      s.state = terminal(response.data)
        ? 'closed'
        : response.data.status === 'queued'
          ? 'queued'
          : response.data.status === 'ending'
            ? 'ending'
            : 'live';
    return response;
  }
  async function start(owner, p, requestKey) {
    const stop = passive(p);
    if (stop) return stop;
    const b = bindingOf(p),
      token = p.consentToken;
    const hash = digest([id(owner), key(requestKey)]);
    await verify(owner, b);
    const grant = grants.get(token);
    check(
      grant &&
        grant.owner === owner &&
        grant.expiresAt > now() &&
        grant.scope === digest(proposal(b)),
      'CONSENT_REQUIRED',
      403,
    );
    const previous = jobs.get(hash);
    check(
      (!grant.used || grant.used === hash) &&
        (!previous || previous.token === token),
      'KEY_CONFLICT',
      409,
    );
    if (previous?.invalid || previous?.expiresAt <= now())
      check(false, 'SOURCE_DELETED', 404);
    if (previous?.pending) return structuredClone(await previous.pending);
    grant.used = hash;
    const job = previous ?? {
      owner,
      b,
      token,
      controller: new AbortController(),
    };
    jobs.set(hash, job);
    if (b.mode === 'realtime') {
      if (job.sessionId) {
        const s = session(owner, job.sessionId);
        check(!s.closing && s.state !== 'closed', 'SESSION_CLOSED', 409);
      }
      // Same provider key on ambiguous retry. Never retain scoped connection credentials.
      job.pending = client
        .create(hash, b.model)
        .then((response) => {
          job.sessionId = scopedSession(response);
          return track(owner, b, response);
        })
        .finally(() => {
          delete job.pending;
        });
    } else {
      check(runPhoto, 'SEEDREAM_UNAVAILABLE', 503);
      job.expiresAt = now() + 7 * 86400000;
      job.pending = Promise.resolve()
        .then(() =>
          runPhoto({
            owner,
            binding: structuredClone(b),
            jobId: hash,
            signal: job.controller.signal,
            expiresAt: job.expiresAt,
          }),
        )
        .then((result) => {
          check(!job.invalid, 'SOURCE_DELETED', 404);
          if (result.status === 'queued' && result.task_id)
            return { status: 202, body: result };
          job.card = {
            type: 'TryOnCard',
            status: 'ready',
            ...b,
            taskRef: hash,
            resultRef: id(result.resultRef),
            promptVersion: result.promptVersion,
            expiresAt: job.expiresAt,
            disclaimer,
          };
          return job.card;
        })
        .catch((error) => {
          if (error.status >= 400 && error.status < 500) throw error;
          check(false, 'PHOTO_UNAVAILABLE', 503);
        });
    }
    return structuredClone(await job.pending);
  }
  function history(
    owner,
    { lookVersionId, currentVersionId, taskRef, itemRef },
  ) {
    id(owner);
    id(lookVersionId);
    const job = [...jobs.values()]
      .reverse()
      .find(
        (j) =>
          j.owner === owner &&
          !j.invalid &&
          j.card &&
          j.expiresAt > now() &&
          j.b.lookVersionId === lookVersionId &&
          (!taskRef || taskRef === j.card.taskRef) &&
          (!itemRef ||
            j.b.itemRefs.some(
              (i) =>
                i.itemId === itemRef.itemId &&
                i.skuId === (itemRef.skuId ?? null),
            )),
      );
    check(job, 'NOT_FOUND', 404);
    return {
      ...structuredClone(job.card),
      badge:
        lookVersionId === currentVersionId
          ? 'current_version'
          : 'historical_version',
    };
  }
  function invalidate(owner, assetRef) {
    for (const j of jobs.values())
      if (
        j.owner === owner &&
        j.b.mode !== 'realtime' &&
        (j.b.personRef === assetRef ||
          j.b.itemRefs.some((i) => i.itemId === assetRef))
      ) {
        j.invalid = true;
        j.controller.abort();
        delete j.card;
        delete j.pending;
      }
  }
  async function operation(owner, sessionId, op) {
    const s = session(owner, sessionId);
    check(['get', 'queue', 'heartbeat', 'connection'].includes(op));
    check(!s.closing && s.state !== 'closed', 'SESSION_CLOSED', 409);
    const response = await client[op](sessionId);
    check(!s.closing, 'SESSION_CLOSED', 409);
    if (terminal(response.data)) s.state = 'closed';
    if (response.data.status === 'ending') s.state = 'ending';
    if (op === 'queue' && response.data.connection) s.state = 'live';
    return response;
  }
  function frame(owner, { sessionId, swapSeq }) {
    const s = session(owner, sessionId);
    return s.state === 'live' && !s.busy && !s.closing && s.swapSeq === swapSeq;
  }
  async function swap(owner, sessionId, p, live) {
    const s = session(owner, sessionId);
    check(
      s.state === 'live' && !s.closing && !s.busy,
      'SWAP_BUSY_OR_CLOSED',
      409,
    );
    const b = bindingOf({ ...p, mode: 'realtime', model: s.original.model });
    s.busy = true;
    const before = s.swapSeq;
    try {
      await verify(owner, b);
      check(!s.closing && s.state === 'live', 'SESSION_CLOSED', 409);
      const swapSeq = ++s.swapSeq;
      await live.set({ referenceImage: b.itemRefs[0].referenceImage });
      check(!s.closing && s.state === 'live', 'SESSION_CLOSED', 409);
      s.current = b;
      return { sessionId, swapSeq, lookVersionId: b.lookVersionId };
    } catch (error) {
      if (!s.closing && s.swapSeq !== before) s.state = 'interrupted';
      throw error;
    } finally {
      s.busy = false;
    }
  }
  async function end(owner, sessionId, { live, tracks = [] } = {}) {
    const s = session(owner, sessionId);
    if (!s.closing) {
      s.closing = true;
      s.swapSeq++;
      if (s.state !== 'closed') s.state = 'ending';
      try {
        Promise.resolve(live?.disconnect()).catch(() => {});
      } catch {}
      for (const t of tracks)
        try {
          t.stop();
        } catch {}
    }
    if (s.state !== 'closed') {
      s.pendingEnd ??= client
        .end(sessionId)
        .then(({ status, data }) => {
          if (status === 200 && data.status !== 'ending') s.state = 'closed';
        })
        .finally(() => {
          delete s.pendingEnd;
        });
      await s.pendingEnd;
    }
    return { status: s.state, restored: structuredClone(s.original) };
  }
  return {
    request,
    confirm,
    start,
    operation,
    history,
    invalidate,
    swap,
    frame,
    end,
  };
}
