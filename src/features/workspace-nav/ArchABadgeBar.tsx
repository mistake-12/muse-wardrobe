import { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Lock,
  Server,
  ShieldCheck,
} from 'lucide-react';
import {
  redactDiagnosticBag,
  sanitizeArchBadge,
  type ArchBadgeState,
  type WorkspaceTab,
} from './workspaceStore.ts';

export interface ArchABadgeBarProps {
  badge?: Partial<ArchBadgeState>;
  activeTab?: WorkspaceTab;
  origin?: WorkspaceTab;
  activeLookVersionId?: string | null;
  writeCount?: number;
  /** Optional safe diagnostic metadata; secrets/tokens are automatically stripped. */
  extraDiagnostics?: Record<string, unknown>;
  compact?: boolean;
}

/**
 * Non-intrusive dev/preview environment indicator for MUSE Architecture A (A00 / S14).
 * Displays architecture identity (`ARCH A`), build ID, and verified API endpoint host/path
 * while strictly scrubbing any credentials, query tokens, or secret-like fields.
 */
export function ArchABadgeBar({
  badge,
  activeTab,
  origin,
  activeLookVersionId,
  writeCount,
  extraDiagnostics,
  compact = false,
}: ArchABadgeBarProps) {
  const [expanded, setExpanded] = useState(false);
  const safeBadge = sanitizeArchBadge(badge);
  const safeExtras = extraDiagnostics ? redactDiagnosticBag(extraDiagnostics) : {};
  const extraEntries = Object.entries(safeExtras);

  return (
    <aside
      className={`wn-arch-bar${safeBadge.warning ? ' wn-arch-bar--warn' : ''}${compact ? ' wn-arch-bar--compact' : ''}`}
      aria-label="架构 A 隔离环境校验栏"
      data-arch={safeBadge.arch}
      data-build-id={safeBadge.buildId}
    >
      <div className="wn-arch-bar__row">
        <div className="wn-arch-bar__identity">
          <span className="wn-arch-pill">
            <span className="wn-arch-pill__code">ARCH A</span>
            <span className="wn-arch-pill__label">{safeBadge.archLabel}</span>
          </span>

          <span className="wn-arch-meta" title="当前构建标识">
            构建 <code>{safeBadge.buildId}</code>
          </span>

          <span className="wn-arch-meta" title="已核验 API 端点（仅显示非敏感地址）">
            <Server size={12} aria-hidden="true" />
            <code>{safeBadge.apiEndpoint}</code>
          </span>
        </div>

        <div className="wn-arch-bar__right">
          <span
            className={`wn-badge ${safeBadge.verified ? 'wn-badge--owned' : 'wn-badge--warn'}`}
            role="status"
          >
            {safeBadge.verified ? (
              <ShieldCheck size={12} aria-hidden="true" />
            ) : (
              <AlertTriangle size={12} aria-hidden="true" />
            )}
            {safeBadge.verified ? 'A 隔离已校验' : '待核验隔离'}
          </span>

          <button
            type="button"
            className="wn-arch-toggle"
            aria-expanded={expanded}
            aria-controls="wn-arch-diagnostics"
            onClick={() => setExpanded((prev) => !prev)}
          >
            <span>诊断</span>
            {expanded ? (
              <ChevronUp size={14} aria-hidden="true" />
            ) : (
              <ChevronDown size={14} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {safeBadge.warning && (
        <div className="wn-arch-warning" role="alert">
          <AlertTriangle size={14} aria-hidden="true" />
          <span>{safeBadge.warning}</span>
        </div>
      )}

      {expanded && (
        <div id="wn-arch-diagnostics" className="wn-arch-panel">
          <dl className="wn-arch-grid">
            <div>
              <dt>前端来源</dt>
              <dd>
                <code>{safeBadge.appOrigin}</code>
              </dd>
            </div>
            <div>
              <dt>API 端点</dt>
              <dd>
                <code>{safeBadge.apiEndpoint}</code>
              </dd>
            </div>
            <div>
              <dt>隔离数据库标识</dt>
              <dd>
                <code>{safeBadge.dbTarget}</code>
              </dd>
            </div>
            {activeTab && (
              <div>
                <dt>跨页上下文</dt>
                <dd>
                  <code>
                    tab={activeTab} · origin={origin ?? activeTab}
                    {activeLookVersionId ? ` · lv=${activeLookVersionId}` : ''}
                  </code>
                </dd>
              </div>
            )}
            {typeof writeCount === 'number' && (
              <div>
                <dt>显式确认写入计数</dt>
                <dd>
                  <code>{writeCount} 次</code>
                </dd>
              </div>
            )}
            {extraEntries.map(([key, value]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>
                  <code>{value}</code>
                </dd>
              </div>
            ))}
          </dl>
          <p className="wn-arch-privacy-note">
            <Lock size={12} aria-hidden="true" />
            安全约束：本栏仅展示公开隔离标识与非敏感路由，永不读取或输出任何密钥、Token 或 Cookie。
          </p>
        </div>
      )}
    </aside>
  );
}
