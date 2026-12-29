import { ManagedQoder, collectPages } from './client.mjs';
import { digest } from '../db/index.mjs';

const cloud = 'https://api.qoder.com.cn/api/v1/cloud/';
const forward = 'https://api.qoder.com.cn/api/v1/forward/';

export function forwardTransport(fetchImpl = globalThis.fetch) {
  return async (url, init) => {
    if (!url.startsWith(cloud)) throw new TypeError('Unexpected Qoder origin');
    let path = url.slice(cloud.length);
    if (path.endsWith('/cancel') && init.method === 'POST') {
      path = path.slice(0, -7) + '/events';
      init = {
        ...init,
        headers: { ...init.headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ events: [{ type: 'user.interrupt' }] }),
      };
    }
    if (init.method === 'POST' && typeof init.body === 'string') {
      const body = JSON.parse(init.body);
      if (['identities', 'sessions', 'schedules', 'templates', 'environments'].includes(path))
        init.headers['Idempotency-Key'] = digest([path, body]);
    }
    const response = await fetchImpl(forward + path, init);
    if (!response.ok && response.status !== 404) {
      const data = await response
        .clone()
        .json()
        .catch(() => null);
      const code = data?.error?.code ?? data?.error?.type;
      console.warn(
        'Qoder Forward',
        path.split('/')[0],
        response.status,
        /^[\w.-]{1,80}$/.test(code ?? '') ? code : 'request_failed',
        response.headers.get('x-request-id'),
      );
    }
    return response;
  };
}

export function checkedId(value, prefix) {
  if (typeof value !== 'string' || !value.startsWith(prefix) || !/^[a-zA-Z0-9_-]+$/.test(value))
    throw new TypeError('Invalid Qoder Forward ' + prefix + ' identifier');
  return value;
}

export class ForwardQoder extends ManagedQoder {
  constructor({ accessToken, templateId, fetchImpl }) {
    super({ accessToken, fetchImpl: forwardTransport(fetchImpl) });
    this.templateId = checkedId(templateId, 'tmpl_');
  }
  async createIdentity(externalId) {
    const result = await this.request('/identities', {
      method: 'POST',
      body: {
        external_id: externalId,
        name: 'MUSE ' + externalId.slice(-12),
        auto_memory_store: true,
      },
    });
    if (result.external_id !== externalId || !result.enabled)
      throw new Error('Invalid Identity receipt');
    return checkedId(result.id, 'idn_');
  }
  async defaultStore(identityId) {
    const path =
      '/identities/' +
      checkedId(identityId, 'idn_') +
      '/templates/' +
      this.templateId +
      '/memory_stores';
    const { data, has_more } = await this.request(path);
    if (!data.length) return null;
    const store = data[0];
    if (
      has_more ||
      data.length !== 1 ||
      !store.system_managed ||
      store.identity_id !== identityId ||
      store.template_id !== this.templateId ||
      store.status !== 'active'
    )
      throw new Error('Unexpected Forward memory mount');
    return checkedId(store.memory_store_id, 'memstore_');
  }
  async createSession({ identityId, taskId, maxCreditCost }) {
    if (!/^\d+(\.\d{1,2})?$/.test(String(maxCreditCost)) || Number(maxCreditCost) <= 0)
      throw new TypeError('Missing Forward session budget');
    const session = await this.request('/sessions', {
      method: 'POST',
      body: {
        identity_id: checkedId(identityId, 'idn_'),
        template_id: this.templateId,
        title: 'MUSE · Lumi',
        metadata: { muse_task_id: taskId },
        budget: { type: 'limit', max_credit_cost: String(maxCreditCost) },
      },
    });
    return this.verifySession(session, identityId);
  }
  verifySession(session, identityId) {
    checkedId(session.id, 'sess_');
    if (session.identity_id !== identityId || session.template?.id !== this.templateId)
      throw new Error('Forward session identity mismatch');
    return session;
  }
  async findSession(identityId, taskId) {
    const rows = await collectPages((page) =>
      this.request(
        '/sessions?limit=100&identity_ids=' +
          checkedId(identityId, 'idn_') +
          (page ? '&after_id=' + encodeURIComponent(page.afterId) : ''),
      ),
    );
    const matches = rows.filter(
      (row) => row.metadata?.muse_task_id === taskId && row.template?.id === this.templateId,
    );
    return matches.length === 1 ? this.verifySession(matches[0], identityId) : null;
  }
  async findDream(jobId) {
    const marker = '[MUSE:' + jobId + ']';
    const rows = await collectPages((page) =>
      this.request(
        '/dreams?limit=100' + (page ? '&after_id=' + encodeURIComponent(page.afterId) : ''),
      ),
    );
    const matches = rows.filter((row) => row.instructions?.startsWith(marker));
    if (matches.length > 1) throw new Error('Ambiguous Forward Dream receipt');
    return matches[0] ?? null;
  }
  async dream(identityId, sessionIds, expectedStore, jobId) {
    if (
      !Array.isArray(sessionIds) ||
      !sessionIds.length ||
      sessionIds.length > 100 ||
      new Set(sessionIds).size !== sessionIds.length
    )
      throw new TypeError('Expected 1–100 distinct Forward sessions');
    if ((await this.defaultStore(identityId)) !== checkedId(expectedStore, 'memstore_'))
      throw new Error('Forward default memory changed before Dream');
    return this.request('/dreams', {
      method: 'POST',
      body: {
        inputs: [
          {
            type: 'identity_template',
            identity_id: checkedId(identityId, 'idn_'),
            template_id: this.templateId,
          },
          { type: 'sessions', session_ids: sessionIds.map((value) => checkedId(value, 'sess_')) },
        ],
        instructions:
          (jobId ? '[MUSE:' + jobId + '] ' : '') +
          '请使用 memory 工具汇总 wear-feedback 下所有实穿反馈和指定会话。必须实际写入 MEMORY.md（若不存在就创建），保留用户确认的搭配编号和各项配色、版型、场景与禁忌偏好，注明依据，不记录敏感信息或推测。不要删除原始记录。',
      },
    });
  }
}
