import { createTryOnService, check } from './index.mjs';
import { createPhotoRunner } from '../seedream/versioned-photo.mjs';
import { createFitService, recommendSize } from '../fit/index.mjs';
import { createStoreVisits, Shortlist } from '../lifecycle/instore-visit.mjs';
import {
  createCirculation,
  compareGap,
} from '../lifecycle/garment-circulation.mjs';

const headers = { 'Cache-Control': 'no-store' };
function sessionResponse({ status, data }) {
  if (
    data.status === 'active' &&
    data.session_id?.startsWith('mock-') &&
    data.model === 'mirror-1'
  ) {
    return {
      status,
      headers,
      body: {
        sessionId: data.session_id,
        sessionToken: data.session_token,
        provider: 'ikawn',
        mode: 'mock',
        capability: 'tryon',
        model: data.model,
        expiresAt: data.expires_at,
        heartbeatIntervalMs: 10000,
        estimatedQuotaUnits: 0,
      },
    };
  }
  return { status, headers, body: data };
}
// Bind once per process. K supplies authenticated context (never spread body into ctx),
// CSRF, revision/idempotency checks, rate limits, authorized media and persistence ports.
export function createIntegration(ports) {
  const tryon = createTryOnService({
    ...ports,
    runPhoto: ports.photo ? createPhotoRunner(ports.photo) : ports.runPhoto,
  });
  const fit = createFitService(ports);
  const visits = createStoreVisits(),
    shortlist = new Shortlist(),
    circulation = createCirculation(ports);
  const actions = {
    'POST /api/v1/tryon-consents': ({ owner, accepted }, p) =>
      tryon.confirm(owner, p, accepted),
    'POST /api/v1/tryon-tasks': ({ owner, idempotencyKey }, p) => {
      check(['single', 'outfit'].includes(p.mode));
      return tryon.start(owner, p, idempotencyKey);
    },
    'POST /api/v1/realtime-sessions': async ({ owner, idempotencyKey }, p) => {
      const result = await tryon.start(
        owner,
        { ...p, mode: 'realtime' },
        idempotencyKey,
      );
      return result.data ? sessionResponse(result) : result;
    },
    'GET /api/v1/realtime-sessions/:id': ({ owner, id }) =>
      tryon.operation(owner, id, 'get').then(sessionResponse),
    'POST /api/v1/realtime-sessions/:id/queue': ({ owner, id }) =>
      tryon.operation(owner, id, 'queue').then(sessionResponse),
    'POST /api/v1/realtime-sessions/:id/heartbeat': async ({ owner, id }) => {
      await tryon.operation(owner, id, 'heartbeat');
      return { ok: true };
    },
    'POST /api/v1/realtime-sessions/:id/connection': async (
      { owner, id },
      p,
    ) => {
      if (['disconnected', 'failed', 'closed'].includes(p.state)) {
        return close(owner, id);
      }
      if (p.state) {
        await tryon.operation(owner, id, 'get');
        return { ok: true };
      }
      return sessionResponse(await tryon.operation(owner, id, 'connection'));
    },
    'DELETE /api/v1/realtime-sessions/:id': ({ owner, id }) => close(owner, id),
    'PUT /api/v1/fit-profile': ({ owner, confirmed }, p) =>
      fit.saveProfile(owner, { ...p, confirmed }),
    'POST /api/v1/fit-tasks': ({ owner, target }, evidence) =>
      fit.upload(owner, target, evidence),
  };
  async function close(owner, id) {
    const result = await tryon.end(owner, id);
    return result.status === 'closed'
      ? { ok: true }
      : { status: 202, body: result, headers };
  }
  const tools = {
    request_tryon: ({ owner, text }, p) =>
      tryon.request(owner, { ...p, text: text ?? p.text }),
    get_tryon_result: ({ owner, currentVersionId }, p) =>
      tryon.history(owner, { ...p, currentVersionId }),
    get_size_chart: async ({ owner, target, descriptionAuthorized }) => {
      const chart = await fit.getChart(owner, target, descriptionAuthorized);
      return chart.status === 'ok' ? chart : recommendSize(target, chart);
    },
    recommend_size: ({ owner, target, fitAuthorized }, { referenceId }) =>
      fit.recommend(owner, target, referenceId, fitAuthorized),
    compare_fit: ({ owner, target, fitAuthorized }, { referenceIds }) => ({
      type: 'ComparisonCard',
      items: referenceIds.map((r) =>
        fit.recommend(owner, target, r, fitAuthorized),
      ),
    }),
  };
  // Dispatch only from the app. K resolves authorized snapshots, garment IDs
  // and media/loan references before calling these handlers.
  const app = {
    'app:confirm_tryon_session': actions['POST /api/v1/tryon-consents'],
    'app:release_realtime_session':
      actions['DELETE /api/v1/realtime-sessions/:id'],
    'app:ikawn_live_set_reference': ({ owner, id, live }, p) =>
      tryon.swap(owner, id, p, live),
    'app:upload_size_chart_photo': actions['POST /api/v1/fit-tasks'],
    'app:save_fit_feedback': (
      { owner, confirmed, target },
      { revision, record },
    ) => {
      const current = fit.privateProfile(owner, confirmed);
      const feedback = [
        ...(current?.feedback ?? []),
        { ...record, itemId: target.itemId, skuId: target.skuId },
      ];
      return fit.saveProfile(owner, {
        ...current,
        revision,
        confirmed,
        feedback,
      });
    },
    'app:scan_store_tag': ({ owner }, p) => visits.record(owner, p),
    'app:manage_virtual_shortlist': (
      { owner, snapshotId },
      { action, priority },
    ) => shortlist.update(owner, action, snapshotId, priority),
    'app:transition_garment_lifecycle': ({ owner, id, reminderConsent }, p) =>
      circulation.transition(owner, id, { ...p, reminderConsent }),
    'app:confirm_loan_return': ({ owner, loanId, confirmed }) => {
      check(confirmed === true, 'CONSENT_REQUIRED', 403);
      return circulation.confirmReturn(owner, loanId);
    },
  };
  return {
    app,
    actions,
    tools,
    tryon,
    fit,
    visits,
    shortlist,
    circulation,
    compareGap,
  };
}
