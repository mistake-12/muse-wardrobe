import { collectPages } from './client.mjs';
import { one } from '../db/index.mjs';
import { datedStyleReport } from './style-reports.mjs';

const kinds = ['seasonal', 'style','annual'];

function validNotes(text, reports) {
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    return null;
  }
  return Object.fromEntries(
    kinds.map((kind) => {
      const { findings, version } = reports[kind];
      const byKey = new Map(findings.map((row) => [row.key, row]));
      const notes = [];
      const seen = new Set();
      for (const note of Array.isArray(payload?.[kind])
        ? payload[kind].slice(0, 12)
        : []) {
        const row = byKey.get(note?.finding_key);
        if (
          !row ||
          row.evidence_insufficient ||
          seen.has(row.key) ||
          typeof note.text !== 'string' ||
          !note.text.trim() ||
          note.text.length > 200 ||
          !Array.isArray(note.evidence_refs) ||
          !note.evidence_refs.length ||
          !note.evidence_refs.every((ref) =>
            row.evidence.some((item) => item.ref === ref),
          )
        )
          continue;
        seen.add(row.key);
        notes.push({
          finding_key: row.key,
          text: note.text,
          evidence_refs: note.evidence_refs,
        });
      }
      return [kind, { version, notes }];
    }),
  );
}

export async function advanceReportSession({
  db,
  client,
  review,
  state,
  config,
}) {
  const prior = state.report;
  if (
    [
      'completed',
      'failed',
      'unconfirmed',
      'unconfigured',
      'no_evidence',
    ].includes(prior?.status)
  )
    return prior;
  async function save(report) {
    await db.query(
      'UPDATE dream_reviews SET history_state=$2,updated_at=now() WHERE id=$1',
      [review.id, { ...state, report }],
    );
    return report;
  }
  if (!config.reportAgentId || !config.reportEnvironmentId)
    return save({ status: 'unconfigured' });
  if (prior?.status === 'creating' || prior?.status === 'sending')
    return save({ status: 'unconfirmed', sessionId: prior.sessionId });
  if (prior?.status === 'running') {
    if (Date.now() - prior.started > 10 * 60000)
      return save({ status: 'failed' });
    const remote = await client.getSession(prior.sessionId);
    if (['failed', 'cancelled', 'archived'].includes(remote.status))
      return save({ status: 'failed' });
    if (remote.status !== 'idle') return prior;
    const events = await collectPages((page) =>
      client.listEvents(
        prior.sessionId,
        typeof page === 'string' ? { page } : { afterId: page?.afterId },
      ),
    );
    const last = events.at(-1);
    if (last?.type !== 'session.status_idle') return prior;
    if (last.stop_reason === 'requires_action')
      return save({ status: 'failed' });
    const message = events.findLast((event) => event.type === 'agent.message');
    const text =
      message?.content
        ?.filter((block) => block.type === 'text')
        .map((block) => block.text)
        .join('') ?? '';
    const reports = validNotes(text, prior.evidence);
    return save(
      reports
        ? { status: 'completed', sessionId: prior.sessionId, reports }
        : { status: 'failed' },
    );
  }

  const owner = await one(
    db,
    'SELECT timezone,deleting FROM users WHERE id=$1',
    [review.owner_id],
  );
  const binding = await one(
    db,
    'SELECT active_store_id FROM memory_bindings WHERE owner_id=$1',
    [review.owner_id],
  );
  if (!binding || !owner || owner.deleting) return save({ status: 'failed' });
  const evidence = {};
  for (const kind of kinds) {
    const report = await datedStyleReport(
      db,
      review.owner_id,
      owner.timezone,
      kind,
    );
    evidence[kind] = {
      version: report.version,
      findings: report.findings
        .filter((row) => !row.evidence_insufficient)
        .map((row) => ({ ...row, evidence: row.evidence.slice(0, 6) })),
    };
  }
  if (kinds.every((kind) => !evidence[kind].findings.length))
    return save({ status: 'no_evidence' });
  await save({ status: 'creating' });
  let session;
  try {
    session = await client.createSession({
      agentId: config.reportAgentId,
      agentVersion: config.reportAgentVersion,
      environmentId: config.reportEnvironmentId,
      memoryStoreId: binding.active_store_id,
      taskId: review.task_id,
      maxCreditCost: config.maxCreditCost,
      reportOnly: true,
    });
    await save({ status: 'sending', sessionId: session.id });
    await client.sendMessage(
      session.id,
      [
        '只读风格报告。根据下面的业务证据生成季节、跨季和年度风格解读。允许读取授权 Store 作为背景。',
        '只返回 JSON 对象，键 seasonal、style 和 annual 各对应数组。每项含 finding_key、text、evidence_refs。',
        '每条引用仅可来自该 finding 的 evidence.ref。只写有证据的简短解读，不新增计数、商品或身份信息。',
        JSON.stringify(evidence),
      ].join('\n'),
    );
  } catch (error) {
    return save({
      status: error.uncertain ? 'unconfirmed' : 'failed',
      sessionId: session?.id,
    });
  }
  return save({
    status: 'running',
    sessionId: session.id,
    started: Date.now(),
    evidence,
  });
}
