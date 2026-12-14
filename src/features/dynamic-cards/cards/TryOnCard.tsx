import { useState } from 'react';
import { CameraOff, History, Lock, RefreshCw, ShieldAlert, Sparkles } from 'lucide-react';
import { sanitizePlainText } from '../actionRegistry.ts';
import type {
  CardActionDescriptor,
  CardDensity,
  CardLifecycleStatus,
  DispatchedCardActionEvent,
  EntrySurface,
  TryOnCardEntity,
  WorkspaceAnchorContext,
} from '../types.ts';
import { CardShell, SafeGarmentMedia } from './CardShell.tsx';

const PHASE_LABELS: Record<TryOnCardEntity['sessionPhase'], string> = {
  awaiting_confirmation: '待用户确认授权（未启动会话 · 0 扣费）',
  connecting: '正在建立沙盒试衣通道',
  streaming: 'iKawn Mirror 同会话实时预览中',
  switching_garment: 'liveSession.set() 切款锁定中…',
  completed: '静态/快照预览已生成',
  camera_denied: '相机权限未开启 · 已切回零扣费静态入口',
  expired: '预览结果已过有效期',
  closed: '会话已关闭 · 相机与流资源已释放',
};

export interface TryOnCardProps {
  cardId: string;
  rev: number;
  status: CardLifecycleStatus;
  entity: TryOnCardEntity;
  surface?: EntrySurface;
  density?: CardDensity;
  workspaceContext?: WorkspaceAnchorContext;
  actions?: CardActionDescriptor[];
  onAction?: (event: DispatchedCardActionEvent) => void;
}

/**
 * Virtual Try-On Card (iKawn Mirror `mirror-1` / `mirror.js` + Seedream static fallback).
 *
 * Hard compliance guarantees:
 * - ZERO automatic session start on mount (`M15`, `M16`).
 * - ZERO live network calls to `api.ikawn.com` (`entity.liveCallsEnabled === false`).
 * - Explicit pre-start confirmation showing subject, garment, data handling & quota guard.
 * - Busy-lock while `liveSession.set({ referenceImage })` swaps garments so rapid taps never race.
 * - Late/stale frame interception notice (`M17`) & historical lookVersion warning (`M18`).
 * - Camera-denied graceful fallback to Seedream static photo mode (`M16`).
 */
export function TryOnCard({
  cardId,
  rev,
  status,
  entity,
  surface,
  density,
  workspaceContext,
  actions,
  onAction,
}: TryOnCardProps) {
  const [consentChecked, setConsentChecked] = useState(
    Boolean(entity.subjectRef.consentGranted),
  );
  const [localBusyItemId, setLocalBusyItemId] = useState<string | null>(null);

  const isOldLookVersion =
    entity.lookVersionId !== entity.activeWorkspaceLookVersionId;
  const isBusySwitching =
    Boolean(entity.busyLock) ||
    entity.sessionPhase === 'switching_garment' ||
    localBusyItemId !== null;
  const isCameraDenied =
    status === 'denied' || entity.sessionPhase === 'camera_denied';

  const providerLabel =
    entity.provider === 'ikawn_mirror'
      ? `iKawn Mirror (${entity.mirrorModel ?? 'mirror-1'} · ${entity.sdkChannel ?? 'mirror.js'})`
      : 'Seedream 静态照片试衣';

  return (
    <CardShell
      cardId={cardId}
      cardType="TryOnCard"
      rev={rev}
      status={status}
      meta={entity}
      surface={surface}
      density={density}
      workspaceContext={workspaceContext}
      actions={actions}
      onAction={onAction}
      headerBadge={
        <span className="dc-badge dc-badge--neutral">{providerLabel}</span>
      }
    >
      {isOldLookVersion && (
        <div
          className="dc-banner dc-banner--warn"
          role="status"
          data-old-version-indicator="true"
        >
          <History size={15} aria-hidden="true" />
          <span>
            <strong>旧版试穿快照提示：</strong>此结果绑定历史方案{' '}
            <strong>
              {entity.lookVersionId} (v{entity.lookRevision})
            </strong>
            ，当前工作区已演进至{' '}
            <strong>{entity.activeWorkspaceLookVersionId}</strong>。回看旧版不会重新触发扣费生成。
          </span>
        </div>
      )}

      <div
        className="dc-banner dc-banner--owned"
        data-ikawn-live-calls-enabled="false"
      >
        <ShieldAlert size={15} aria-hidden="true" />
        <span>
          <strong>免费额度硬件门禁：</strong>
          {sanitizePlainText(entity.quotaGuardNotice, 220)}（
          <code>IKAWN_LIVE_CALLS_ENABLED=false</code> · 零自动请求{' '}
          <code>api.ikawn.com</code>）
        </span>
      </div>

      <div
        style={{
          padding: '10px 12px',
          borderRadius: 10,
          background: 'var(--dc-mat)',
          border: '1px solid var(--dc-line)',
          display: 'grid',
          gap: 6,
          fontSize: 12,
        }}
      >
        <div>
          <strong>当前会话阶段：</strong>
          {PHASE_LABELS[entity.sessionPhase]}
        </div>
        <div>
          <strong>试穿人物引用：</strong>
          {sanitizePlainText(entity.subjectRef.label, 64)}（ID:{' '}
          {entity.subjectRef.personRefId} ·{' '}
          {entity.subjectRef.safetyVerified ? '安全核验通过' : '待核验'}）
        </div>
        <div>
          <strong>目标衣物与版本：</strong>
          {sanitizePlainText(entity.garmentRef.name, 72)}
          {entity.garmentRef.skuLabel
            ? `（${sanitizePlainText(entity.garmentRef.skuLabel, 36)}）`
            : ''}{' '}
          · {entity.lookVersionId} (v{entity.lookRevision}) ·{' '}
          {entity.garmentRef.sourceKind === 'owned' ? '已有衣橱' : '待购候选'}
        </div>
        <div>
          <strong>预计消耗：</strong>
          {sanitizePlainText(entity.estimatedCostLabel, 100)}
        </div>
        <div style={{ color: 'var(--dc-muted)' }}>
          <strong>数据处理承诺：</strong>
          {sanitizePlainText(entity.dataHandlingNotice, 200)}
        </div>
      </div>

      {isCameraDenied && (
        <div
          className="dc-banner dc-banner--danger"
          role="alert"
          data-camera-denied-fallback="true"
        >
          <CameraOff size={16} aria-hidden="true" />
          <div style={{ display: 'grid', gap: 8 }}>
            <span>
              <strong>相机权限未授予（零扣费）：</strong>
              未启动 iKawn Mirror 实时视频流，未消耗任何试衣额度。你可以直接改用个人照片进行 Seedream 静态试穿预览。
            </span>
            <div>
              <button
                type="button"
                className="dc-btn dc-btn--primary"
                onClick={() =>
                  onAction?.({
                    actionId: 'switch_tryon_photo_mode',
                    cardId,
                    cardType: 'TryOnCard',
                    targetRef: entity.lookVersionId,
                    versionRev: rev,
                    workspaceContext,
                    payload: { fallbackProvider: 'seedream_static' },
                  })
                }
              >
                <span>改用 Seedream 静态照片试穿（无需相机）</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {entity.sessionPhase === 'awaiting_confirmation' && !isCameraDenied && (
        <div
          style={{
            padding: '11px 12px',
            borderRadius: 10,
            border: '1.5px dashed var(--dc-accent-border)',
            background: 'var(--dc-accent-soft)',
            display: 'grid',
            gap: 9,
          }}
          data-prestart-gate="true"
        >
          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 8,
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={consentChecked}
              onChange={(event) => setConsentChecked(event.target.checked)}
              style={{ marginTop: 3 }}
            />
            <span>
              我已确认试穿人物、当前衣物（{sanitizePlainText(entity.garmentRef.name, 40)}
              ）及预计消耗说明，授权在本地沙盒启动试穿预览（挂载时不自动执行）。
            </span>
          </label>
          <div>
            <button
              type="button"
              className="dc-btn dc-btn--accent"
              disabled={!consentChecked}
              onClick={() =>
                onAction?.({
                  actionId: 'confirm_tryon_consent',
                  cardId,
                  cardType: 'TryOnCard',
                  targetRef: entity.lookVersionId,
                  versionRev: rev,
                  workspaceContext,
                  payload: {
                    personRefId: entity.subjectRef.personRefId,
                    itemId: entity.garmentRef.itemId,
                    liveCallsEnabled: false,
                  },
                })
              }
            >
              <Sparkles size={14} aria-hidden="true" />
              <span>确认授权并开启沙盒试衣预览</span>
            </button>
          </div>
        </div>
      )}

      {(entity.sessionPhase === 'streaming' ||
        entity.sessionPhase === 'switching_garment' ||
        entity.sessionPhase === 'completed') && (
        <div style={{ display: 'grid', gap: 9 }}>
          <SafeGarmentMedia
            src={entity.previewImageUrl}
            alt={`试衣生成预览：${entity.garmentRef.name}`}
            fallbackText="沙盒试衣画布就绪（离线替身，未请求远端流）"
            aspectRatio="3 / 4"
          />
          <div className="dc-badge dc-badge--neutral">
            <Sparkles size={11} aria-hidden="true" />
            <span>{sanitizePlainText(entity.generatedDisclosure, 120)}</span>
          </div>
        </div>
      )}

      {entity.switchableGarments && entity.switchableGarments.length > 0 && (
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 10,
            border: '1px solid var(--dc-line)',
            background: '#faf9f9',
            display: 'grid',
            gap: 8,
          }}
          aria-busy={isBusySwitching}
          data-busy-lock={String(isBusySwitching)}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: 12,
            }}
          >
            <strong>
              同会话切款（<code>liveSession.set(&#123; referenceImage &#125;)</code>）
            </strong>
            {isBusySwitching && (
              <span className="dc-badge dc-badge--candidate">
                <Lock size={10} aria-hidden="true" />
                <span>切款忙碌锁定中 · 防连点竞态</span>
              </span>
            )}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {entity.switchableGarments.map((opt) => {
              const isCurrent = opt.itemId === entity.garmentRef.itemId;
              return (
                <button
                  key={opt.itemId}
                  type="button"
                  className={`dc-btn ${isCurrent ? 'dc-btn--primary' : ''}`}
                  disabled={isBusySwitching || isCurrent}
                  onClick={() => {
                    if (isBusySwitching || isCurrent) return;
                    setLocalBusyItemId(opt.itemId);
                    onAction?.({
                      actionId: 'switch_tryon_garment',
                      cardId,
                      cardType: 'TryOnCard',
                      targetRef: opt.itemId,
                      versionRev: opt.lookRevision,
                      workspaceContext,
                      payload: {
                        lookVersionId: opt.lookVersionId,
                        sdkMethod: 'liveSession.set',
                      },
                    });
                  }}
                >
                  {localBusyItemId === opt.itemId && (
                    <RefreshCw size={12} className="dc-spin" aria-hidden="true" />
                  )}
                  <span>
                    {isCurrent ? '当前：' : '切换：'}
                    {sanitizePlainText(opt.name, 32)} ({opt.priceLabel})
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {(typeof entity.frameSequenceId === 'number' ||
        (typeof entity.lateFramesDropped === 'number' &&
          entity.lateFramesDropped > 0)) && (
        <div
          className="dc-banner dc-banner--neutral"
          data-stale-frame-guard="true"
        >
          <span>
            帧代数核验：Seq #{entity.frameSequenceId ?? 0}
            {typeof entity.lateFramesDropped === 'number' &&
            entity.lateFramesDropped > 0
              ? ` · 已拦截并丢弃 ${entity.lateFramesDropped} 帧上一款式的延迟旧帧，确保旧流不覆盖当前版本（M17）。`
              : ' · 离开或关闭试衣间立即释放相机与远端会话。'}
          </span>
        </div>
      )}
    </CardShell>
  );
}
