import { WearGallery } from './WearGallery';
import { AnnualStory, Choice } from './AnnualStory';
import { useEffect, useState } from 'react';
import type { Api } from '../api/client';
import { ReplyEnvelopeView } from '../generative/ReplyEnvelopeView';
import { parseLumiReplyEnvelope } from '../generative/utils';

type ReportKind = 'seasonal' | 'style' | 'annual';

export type Report = {
  from: string;
  to: string;
  version: string;
  counts: { saved: number; adopted: number; worn: number };
  findings: Array<{
    key: string;
    type: string;
    label: string;
    count: number;
    evidence_insufficient: boolean;
    profile_statement?: string;
    profile_id?: string;
    evidence: Array<{ ref: string; date: string }>;
  }>;
  gaps: string[];
  notes?: Array<{ finding_key: string; text: string; evidence_refs: string[] }>;
  evidence_insufficient: boolean;
};

const categories: Record<string, string> = {
  top: '上装',
  bottom: '下装',
  shoes: '鞋履',
  garment: '单品',
  color: '色系',
  silhouette: '廓形',
  scene: '场景',
};

export function EvidenceReports({
  api,
  revision,
  onConfirmed,
}: {
  api: Api;
  revision: number;
  onConfirmed: () => void;
}) {
  const [kind, setKind] = useState<ReportKind>('annual');
  const [year, setYear] = useState(new Date().getFullYear());
  const [page, setPage] = useState(0);
  const [report, setReport] = useState<Report | null>(null);
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const path = '/style-profile/evidence-reports/' + kind;

  useEffect(() => {
    let current = true;
    setReport(null);
    api
      .get<Report>(path + '?year=' + year)
      .then((value) => {
        if (current) setReport(value);
      })
      .catch(() => {
        if (current) setNotice('暂时无法读取风格报告。');
      });
    return () => {
      current = false;
    };
  }, [api, path, year, revision, reload]);

  async function confirm(
    finding: Report['findings'][number],
    edit?: string | null,
  ) {
    if (!report || saving) return;
    setSaving(finding.key);
    setNotice('');
    try {
      if (edit !== undefined) {
        if (!finding.profile_id) return;
        const endpoint = '/style-profile/memories/' + finding.profile_id;
        if (edit === null) await api.del(endpoint);
        else await api.patch(endpoint, { statement: edit.trim() });
      } else
        await api.post(path + '/confirm', {
          year,
          version: report.version,
          finding_key: finding.key,
        });
      setNotice(edit === null ? '偏好已移除。' : '已存入个人风格档案。');
      setReload((v) => v + 1);
      onConfirmed();
    } catch {
      setNotice('未保存，请查看最新报告后再确认。');
      setReload((count) => count + 1);
    } finally {
      setSaving(null);
    }
  }

  return (
    <section className="m2-card muse-reports" aria-label="个人风格报告">
      <div className="journal-head">
        <h2>
          {kind === 'annual'
            ? '穿搭年鉴'
            : kind === 'style'
              ? '风格偏好'
              : '季节报告'}
        </h2>
        {kind !== 'style' && (
          <label className="m2-field">
            <select
              className="m2-input"
              aria-label="年份"
              value={year}
              onChange={(event) => {
                setNotice('');
                setPage(0);
                setYear(Number(event.target.value));
              }}
            >
              {Array.from(
                { length: 10 },
                (_, i) => new Date().getFullYear() - i,
              ).map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="journal-switch" role="group" aria-label="报告类型">
        {(['annual', 'style', 'seasonal'] as const).map((k, i) => (
          <button
            type="button"
            key={k}
            disabled={!!saving}
            aria-pressed={kind === k}
            onClick={() => {
              if (kind !== k) {
                setNotice('');
                setPage(0);
                setKind(k);
              }
            }}
          >
            {['年度回顾', '风格偏好', '季节报告'][i]}
          </button>
        ))}
      </div>
      {report && kind === 'style' && (
        <div className="journal-prefs">
          <p>
            从跨季实穿中发现偏好。确认后，Lumi
            会在晨间搭配时优先考虑匹配的衣物。
          </p>
          {['color', 'silhouette', 'garment'].map((type) => {
            const list = report.findings.filter(
              (f) =>
                f.type === type &&
                !f.evidence_insufficient &&
                !report.evidence_insufficient,
            );
            return (
              <section key={type}>
                <h3>{categories[type]}</h3>
                {list.length === 0 && <p>还需要至少两个季节的实穿记录。</p>}
                {list.map((f) => (
                  <Choice
                    key={f.key + ':' + f.profile_statement}
                    f={f}
                    save={confirm}
                    busy={saving !== null}
                  />
                ))}
              </section>
            );
          })}
        </div>
      )}
      {report && kind === 'annual' && (
        <AnnualStory
          page={page}
          set={setPage}
          save={confirm}
          busy={saving !== null}
          key={year}
          report={report}
          year={year}
        />
      )}
      {report && (
        <>
          <h3 className="journal-evidence">记录与依据</h3>
          <p className="m2-subtitle">
            {report.from} 至 {report.to}（结束日不含）
          </p>
          <p>
            收藏 {report.counts.saved} · 采纳 {report.counts.adopted} · 确认实穿{' '}
            {report.counts.worn}
          </p>
          {report.evidence_insufficient && <p>实穿记录较少，证据不足。</p>}
          {report.gaps.length > 0 && (
            <p>
              衣橱缺件 ·{' '}
              {report.gaps.map((gap) => categories[gap] ?? gap).join('、')}
            </p>
          )}
          {report.findings.map((finding) => (
            <details key={finding.key}>
              <summary>
                {categories[finding.type] ?? finding.type} · {finding.label} ·{' '}
                {finding.count} 次
                {finding.evidence_insufficient && ' · 证据不足'}
              </summary>
              <WearGallery events={finding.evidence} />
              {report.notes
                ?.filter((note) => note.finding_key === finding.key)
                .map((note) => (
                  <p key={note.finding_key}>{note.text}</p>
                ))}
              {finding.profile_statement && (
                <p>已存入档案 · {finding.profile_statement}</p>
              )}
              <p className="m2-subtitle">
                报告版本 {report.version.slice(0, 12)}
              </p>
              {kind !== 'style' &&
                !finding.evidence_insufficient &&
                !finding.profile_statement && (
                  <button
                    type="button"
                    className="m2-btn sm wine"
                    disabled={saving !== null}
                    onClick={() => void confirm(finding)}
                  >
                    确认并存入档案
                  </button>
                )}
            </details>
          ))}
        </>
      )}
      {notice && <p role="status">{notice}</p>}
      {!report && !notice && <p role="status">正在读取报告…</p>}
    </section>
  );
}

type Review = {
  status: string;
  history_status: string | null;
  coverage: Array<{ status: string; count: number }>;
};

export function DreamCoverage({ api, busy }: { api: Api; busy: boolean }) {
  const [review, setReview] = useState<Review | null>(null);
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      const current = await api
        .get<Review | null>('/style-profile/history-review')
        .catch(() => null);
      if (!active) return;
      setReview(current);
      if (busy || ['queued', 'running'].includes(current?.status ?? '')) {
        timer = setTimeout(() => void refresh(), 5000);
      }
    }
    void refresh();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [api, busy]);
  if (!review) return null;
  const labels: Record<string, string> = {
    empty: '暂无可读取事件',
    after_cutoff: '事件晚于本次截止时间',
    covered: '已覆盖',
    deleted: '已删除',
    unreadable: '不可读',
    unauthorized: '未授权',
    in_progress: '会话仍在进行',
  };
  const status =
    review.history_status === 'awaiting_isolation'
      ? '本地复盘已完成，Qoder 历史整理待验证'
      : review.status === 'succeeded'
        ? '历史整理已完成'
        : review.status === 'failed' || review.status === 'unconfirmed'
          ? '历史整理未完成'
          : '正在整理历史会话';
  return (
    <section className="m2-card" aria-label="Dream 历史覆盖">
      <h3>历史会话覆盖</h3>
      <p role="status">{status}</p>
      {review.coverage.length > 0 && (
        <ul>
          {review.coverage.map((row) => (
            <li key={row.status}>
              {labels[row.status] ?? row.status} · {row.count}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type Subscription = {
  run_limit?: number;
  id: string;
  kind: string;
  paused: boolean;
  revision: number;
  next_run_at: string | null;
  ends_at: string | null;
  timezone: string;
};

const subscriptions = [
  {
    kind: 'daily_outfit',
    title: '晨间衣橱搭配',
    goal: '用已有衣物搭一套',
    cron: '07:30',
    label: '每天 07:30',
  },
  {
    kind: 'weekly_buyer',
    title: '当季好物',
    goal: '推荐一件至少能搭两件已有衣物的淘宝商品',
    cron: 'SAT 10:00',
    label: '每周六 10:00',
  },
];

export function MemorySubscriptions({
  api,
  timezone,
}: {
  api: Api;
  timezone?: string;
}) {
  const [rows, setRows] = useState<Subscription[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [end, setEnd] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() + 90);
    return new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short' }).format(
      date,
    );
  });
  const [limits, setLimits] = useState<Record<string, string>>({
    daily_outfit: '90',
    weekly_buyer: '13',
  });
  const [budget, setBudget] = useState('500');
  const timeZone = timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const active = (kind: string) =>
    rows.find(
      (row) =>
        row.kind === kind &&
        (!row.ends_at || Date.parse(row.ends_at) > Date.now()),
    );

  useEffect(() => {
    let current = true;
    api
      .get<{ data: Subscription[] }>('/schedules')
      .then((value) => {
        if (current) setRows(value.data);
      })
      .catch(() => {
        if (current) setNotice('暂时无法读取订阅。');
      });
    return () => {
      current = false;
    };
  }, [api]);

  async function change(spec: (typeof subscriptions)[number]) {
    if (busy) return;
    setBusy(true);
    setNotice('');
    try {
      const existing = active(spec.kind);
      const limit = Number(limits[spec.kind]);
      if (!existing && (!Number.isInteger(limit) || limit < 1 || limit > 366))
        throw new Error();
      const fen = Math.round(Number(budget) * 100);
      if (
        !existing &&
        spec.kind === 'weekly_buyer' &&
        (!Number.isSafeInteger(fen) || fen < 0)
      )
        throw new Error('invalid budget');
      const updated = existing
        ? await api.patch<Subscription>('/schedules/' + existing.id, {
            expected_revision: existing.revision,
            paused: !existing.paused,
          })
        : await api.post<Subscription>('/schedules', {
            kind: spec.kind,
            title: spec.title,
            goal: spec.goal,
            cadence_label: spec.label,
            cron_or_rule: spec.cron,
            timezone: timeZone,
            run_limit: limit,
            confirmed_by_user: true,
            ...(end ? { ends_on: end } : {}),
            ...(spec.kind === 'weekly_buyer' ? { budget_cap_fen: fen } : {}),
          });
      setRows((current) => [
        ...current.filter((row) => row.id !== updated.id),
        updated,
      ]);
    } catch {
      setNotice('订阅未更新，请核对次数、预算、到期日或刷新后重试。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="m2-card" aria-label="穿搭和好物订阅">
      <div className="m2-card-head">
        <h2>穿搭与好物订阅</h2>
      </div>
      <p className="m2-subtitle">时区 · {timeZone}</p>
      <label className="m2-field">
        新订阅到期日
        <input
          className="m2-input"
          type="date"
          value={end}
          onChange={(event) => setEnd(event.target.value)}
        />
      </label>
      {!active('weekly_buyer') && (
        <label className="m2-field">
          每周好物预算（元）
          <input
            className="m2-input"
            type="number"
            min="0"
            step="0.01"
            value={budget}
            onChange={(event) => setBudget(event.target.value)}
          />
        </label>
      )}
      {subscriptions.map((spec) => {
        const row = active(spec.kind);
        return (
          <div className="m2-card-head" key={spec.kind}>
            <div>
              <h3>{spec.title}</h3>
              <span>
                {spec.label} · {spec.goal}
              </span>
              {!row ? (
                <label className="m2-field">
                  最多执行次数
                  <input
                    className="m2-input"
                    type="number"
                    min="1"
                    max="366"
                    value={limits[spec.kind]}
                    onChange={(e) =>
                      setLimits({ ...limits, [spec.kind]: e.target.value })
                    }
                  />
                </label>
              ) : row.run_limit ? (
                <p>本期上限 {row.run_limit} 次</p>
              ) : null}
              {row?.next_run_at && (
                <p>
                  下次 ·{' '}
                  {new Date(row.next_run_at).toLocaleString('zh-CN', {
                    timeZone: row.timezone,
                  })}
                </p>
              )}
            </div>
            <button
              type="button"
              className="m2-btn sm wine"
              disabled={busy}
              onClick={() => void change(spec)}
            >
              {row ? (row.paused ? '恢复' : '暂停') : '确认订阅'}
            </button>
          </div>
        );
      })}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}

type Recommendation = {
  id: string;
  kind: string;
  title: string;
  scheduled_for: string;
  is_today: boolean;
  timezone: string;
  reply_envelope: unknown;
};

export function RecommendationInbox({
  api,
  today,
}: {
  api: Api;
  today?: boolean;
}) {
  const [entries, setEntries] = useState<Recommendation[]>([]);
  useEffect(() => {
    let active = true;
    async function refresh() {
      const data = await api
        .get<{ data: Recommendation[] }>('/recommendations/inbox')
        .catch(() => null);
      if (active && data) setEntries(data.data);
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 60000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [api]);
  const visible = today
    ? entries.filter((e) => e.is_today).slice(0, 2)
    : entries;
  if (!visible.length && today) return null;
  return (
    <section
      className="m2-card"
      aria-label={today ? '定时推荐' : 'Lumi 收件箱'}
    >
      <div className="m2-card-head">
        <h2>{today ? '定时推荐' : 'Lumi 收件箱'}</h2>
      </div>
      {!visible.length && <p>暂无定时推荐。</p>}
      {visible.map((row) => {
        const envelope = parseLumiReplyEnvelope(row.reply_envelope);
        return (
          <details key={row.id} open={today}>
            <summary>
              {row.title} ·{' '}
              {new Date(row.scheduled_for).toLocaleString('zh-CN', {
                timeZone: row.timezone,
              })}
            </summary>
            <p className="m2-subtitle">
              {row.kind === 'weekly_buyer'
                ? '每周好物 · 衣橱缺件与淘宝候选'
                : '晨间搭配 · 来自我的衣橱'}
            </p>
            {envelope && <ReplyEnvelopeView envelope={envelope} compact />}
          </details>
        );
      })}
    </section>
  );
}
