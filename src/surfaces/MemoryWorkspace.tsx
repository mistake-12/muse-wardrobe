import { useEffect, useState } from 'react';
import type { Api } from '../api/client';
import type { MuseGarment, MuseOutfit } from '../types/muse2';
import { ownedPieces } from '../personalStyling';
import { StylingLook } from './PersonalStyling';
import { ReplyEnvelopeView } from '../generative/ReplyEnvelopeView';
import { parseLumiReplyEnvelope } from '../generative/utils';

type ReportKind = 'seasonal' | 'style' | 'annual';

type Report = {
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

  async function confirm(finding: Report['findings'][number]) {
    if (!report || saving) return;
    setSaving(finding.key);
    setNotice('');
    try {
      await api.post(path + '/confirm', {
        year,
        version: report.version,
        finding_key: finding.key,
      });
      setNotice('已存入个人风格档案。');
      onConfirmed();
    } catch {
      setNotice('未保存，请查看最新报告后再确认。');
      setReload((count) => count + 1);
    } finally {
      setSaving(null);
    }
  }

  return (
    <section className="m2-card" aria-label="个人风格报告">
      <div className="m2-card-head">
        <h2>个人风格报告</h2>
      </div>
      <label className="m2-field">
        报告类型
        <select
          className="m2-input"
          value={kind}
          onChange={(event) => {
            setNotice('');
            setKind(event.target.value as ReportKind);
          }}
        >
          <option value="annual">年终风格报告</option>
          <option value="seasonal">季节报告</option>
          <option value="style">跨季风格报告</option>
        </select>
      </label>
      {kind !== 'style' && (
        <label className="m2-field">
          年份
          <select
            className="m2-input"
            value={year}
            onChange={(event) => {
              setNotice('');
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
      {report && (
        <>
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
              <ul>
                {finding.evidence.map((event) => (
                  <li key={event.ref}>
                    {event.date} · {event.ref}
                  </li>
                ))}
              </ul>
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
              {!finding.evidence_insufficient && !finding.profile_statement && (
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
  capFen,
}: {
  api: Api;
  timezone?: string;
  capFen?: number;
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
  const [budget, setBudget] = useState(String((capFen ?? 50000) / 100));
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
            confirmed_by_user: true,
            ...(end ? { ends_on: end } : {}),
            ...(spec.kind === 'weekly_buyer' ? { budget_cap_fen: fen } : {}),
          });
      setRows((current) => [
        ...current.filter((row) => row.id !== updated.id),
        updated,
      ]);
    } catch {
      setNotice('订阅未更新，请核对预算、到期日或刷新后重试。');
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
      {capFen != null && <p className="m2-subtitle">{capFen === 0
        ? '穿搭模型设为只用衣橱，暂不推荐购买。'
        : '每周好物同时受个人添购上限 ¥' + capFen / 100 + ' 限制。'}</p>}
      {!active('weekly_buyer') && capFen !== 0 && (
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
              disabled={busy || (spec.kind === 'weekly_buyer' && capFen === 0 && (!row || row.paused))}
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
  reply_envelope: unknown;
};

export function RecommendationInbox({
  api,
  today,
  garments,
  onAdopt,
}: {
  api: Api;
  today?: boolean;
  garments: MuseGarment[];
  onAdopt: (look: MuseOutfit) => void;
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
  const visible = today ? entries.slice(0, 2) : entries;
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
        const card = envelope?.blocks.find((b) => b.kind === 'card' && b.type === 'OutfitCard');
        const main = card?.kind === 'card' && card.type === 'OutfitCard' ? card.data.outfits[0] : undefined;
        const pieces = ownedPieces(main, garments);
        return (
          <details key={row.id} open={today}>
            <summary>
              {row.title} ·{' '}
              {new Date(row.scheduled_for).toLocaleString('zh-CN')}
            </summary>
            {row.kind === 'daily_outfit'
              ? main && pieces.length
                ? <StylingLook pieces={pieces} reason={main.rationale} onApply={() => onAdopt(main)} />
                : <p>这套搭配暂无可用单品，请查看衣橱。</p>
              : envelope && <ReplyEnvelopeView envelope={envelope} compact />}
          </details>
        );
      })}
    </section>
  );
}
