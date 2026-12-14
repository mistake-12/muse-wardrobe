import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  ThumbsUp,
  Users,
} from 'lucide-react';
import {
  adoptSwapSuggestionBySelf,
  analyzeRoomCoordination,
  createInitialStyleRoomState,
  getRoomVisibleLooks,
  leaveStyleRoomAndRevoke,
  type RoomSwapSuggestion,
  type StyleRoomState,
} from './phaseLogic.ts';

export interface StyleRoomViewProps {
  initialRoom?: StyleRoomState;
  onSelfConfirmAdoption?: (suggestion: RoomSwapSuggestion) => void;
  onLeaveAndRevoke?: (revokedGrantIds: string[]) => void;
}

/**
 * A19 / S18: Multi-Person Theme Style Room.
 * - Shares ONLY explicitly approved candidate looks (private wardrobe never exposed)
 * - Friend votes & swap suggestions
 * - Real-time anti-clash & palette coordination indicator
 * - Explicit self-confirm adoption (friends can suggest, only owner can adopt)
 * - Leaving room immediately revokes all shared look access grants
 */
export function StyleRoomView({
  initialRoom,
  onSelfConfirmAdoption,
  onLeaveAndRevoke,
}: StyleRoomViewProps) {
  const [room, setRoom] = useState<StyleRoomState>(
    () => initialRoom ?? createInitialStyleRoomState(),
  );
  const [previewSuggestionId, setPreviewSuggestionId] = useState<string | null>(
    null,
  );
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);

  const visibleLooks = useMemo(() => getRoomVisibleLooks(room), [room]);
  const privateSelfLooks = useMemo(
    () => room.looks.filter((look) => look.isSelf && !look.approvedForRoom),
    [room.looks],
  );
  const coordination = useMemo(() => analyzeRoomCoordination(room), [room]);

  const toggleMyLookApproval = (lookId: string) => {
    if (room.accessRevoked) return;
    setRoom((prev) => ({
      ...prev,
      looks: prev.looks.map((look) =>
        look.id === lookId && look.isSelf
          ? { ...look, approvedForRoom: !look.approvedForRoom }
          : look,
      ),
    }));
  };

  const voteForLook = (lookId: string) => {
    if (room.accessRevoked) return;
    setRoom((prev) => ({
      ...prev,
      looks: prev.looks.map((look) =>
        look.id === lookId ? { ...look, votes: look.votes + 1 } : look,
      ),
    }));
  };

  const handleSelfConfirmAdopt = (suggestion: RoomSwapSuggestion) => {
    setRoom((prev) => adoptSwapSuggestionBySelf(prev, suggestion.id, true));
    setPreviewSuggestionId(null);
    onSelfConfirmAdoption?.({ ...suggestion, status: 'self_confirmed' });
  };

  const handleLeaveAndRevoke = () => {
    const next = leaveStyleRoomAndRevoke(room);
    setRoom(next);
    setConfirmLeaveOpen(false);
    setPreviewSuggestionId(null);
    onLeaveAndRevoke?.(next.revokedGrantIds);
  };

  const handleReopenDemo = () => {
    setRoom(createInitialStyleRoomState());
    setPreviewSuggestionId(null);
    setConfirmLeaveOpen(false);
  };

  return (
    <section
      className="wn-module"
      aria-labelledby="wn-room-heading"
      data-feature="style-room"
    >
      <header className="wn-module__header">
        <div>
          <span className="wn-eyebrow">A19 · S18 · 多人主题房与防撞款协同</span>
          <h2 id="wn-room-heading" className="wn-module__title">
            {room.themeTitle}
          </h2>
          <p className="wn-module__lead">
            {room.eventDateLabel} · 仅共享你手动勾选批准的候选方案；好友可投票或提替换建议，最终采纳必须由你本人确认。
          </p>
        </div>

        <div className="wn-module__header-actions">
          {!room.accessRevoked ? (
            confirmLeaveOpen ? (
              <div className="wn-confirm-inline">
                <button
                  type="button"
                  className="wn-btn wn-btn--danger"
                  onClick={handleLeaveAndRevoke}
                >
                  <LogOut size={14} aria-hidden="true" />
                  <span>确认离开并立即撤销授权</span>
                </button>
                <button
                  type="button"
                  className="wn-btn wn-btn--ghost"
                  onClick={() => setConfirmLeaveOpen(false)}
                >
                  取消
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="wn-btn wn-btn--secondary"
                onClick={() => setConfirmLeaveOpen(true)}
              >
                <LogOut size={14} aria-hidden="true" />
                <span>离开房间并撤权</span>
              </button>
            )
          ) : (
            <button
              type="button"
              className="wn-btn wn-btn--secondary"
              onClick={handleReopenDemo}
            >
              重新进入演示房
            </button>
          )}
        </div>
      </header>

      {/* Anti-Clash & Coordination Banner */}
      <div
        className={`wn-callout ${
          coordination.status === 'harmonious'
            ? 'wn-callout--owned'
            : coordination.status === 'clash_detected'
              ? 'wn-callout--warn'
              : 'wn-callout--danger'
        }`}
        role="status"
      >
        {coordination.status === 'harmonious' ? (
          <ShieldCheck size={18} aria-hidden="true" />
        ) : coordination.status === 'clash_detected' ? (
          <AlertTriangle size={18} aria-hidden="true" />
        ) : (
          <ShieldAlert size={18} aria-hidden="true" />
        )}
        <div className="wn-callout__body">
          <strong>{coordination.headline}</strong>
          {coordination.clashes.map((msg) => (
            <p key={msg}>{msg}</p>
          ))}
          {room.accessRevoked && (
            <p>
              已撤销共享记录：{room.revokedGrantIds.join('、') || '无'} · 你的候选搭配已从房间彻底移除。
            </p>
          )}
          {coordination.sharedPalette.length > 0 && (
            <div className="wn-tag-row">
              <span className="wn-helper-text">当前房间色系：</span>
              {coordination.sharedPalette.map((color) => (
                <span key={color} className="wn-tag">
                  {color}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Room Approved Looks Grid */}
      <section className="wn-card wn-subpanel" aria-labelledby="wn-room-visible-title">
        <div className="wn-subpanel__head">
          <div>
            <h3 id="wn-room-visible-title">
              <Users size={16} aria-hidden="true" />
              <span>房间内获准可见候选（{visibleLooks.length} 套）</span>
            </h3>
            <p className="wn-helper-text">
              未批准的私人草稿与衣橱原件绝不会出现在此列表中。
            </p>
          </div>
        </div>

        <div className="wn-room-grid">
          {visibleLooks.map((look) => (
            <article key={look.id} className="wn-room-look-card">
              <div className="wn-room-look-card__top">
                <span className="wn-badge wn-badge--neutral">
                  {look.isSelf ? '我 · 已获准共享' : `好友 · ${look.ownerName}`}
                </span>
                <span className="wn-tag">{look.dominantColor}</span>
              </div>
              <h4>{look.title}</h4>
              <div className="wn-tag-row">
                {look.palette.map((color) => (
                  <span key={`${look.id}-${color}`} className="wn-tag">
                    {color}
                  </span>
                ))}
              </div>
              <div className="wn-room-look-card__actions">
                <button
                  type="button"
                  className="wn-btn wn-btn--secondary"
                  disabled={room.accessRevoked}
                  onClick={() => voteForLook(look.id)}
                >
                  <ThumbsUp size={13} aria-hidden="true" />
                  <span className="wn-tabular">推荐投票（{look.votes}）</span>
                </button>
                {look.isSelf && !room.accessRevoked && (
                  <button
                    type="button"
                    className="wn-btn wn-btn--ghost"
                    onClick={() => toggleMyLookApproval(look.id)}
                  >
                    <EyeOff size={13} aria-hidden="true" />
                    <span>撤回此套共享</span>
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Friend Swap Suggestions (Requires Explicit Self-Confirm) */}
      {!room.accessRevoked && (
        <section className="wn-card wn-subpanel" aria-labelledby="wn-room-swap-title">
          <div className="wn-subpanel__head">
            <div>
              <h3 id="wn-room-swap-title">
                <Sparkles size={16} aria-hidden="true" />
                <span>好友替换建议（需本人显式确认采纳）</span>
              </h3>
              <p className="wn-helper-text">
                好友无权直接修改你的搭配；你可以先预览效果，再决定是否确认替换。
              </p>
            </div>
          </div>

          <div className="wn-suggestion-list">
            {room.suggestions.map((suggestion) => {
              const isAdopted = suggestion.status === 'self_confirmed';
              const isPreviewing = previewSuggestionId === suggestion.id;
              return (
                <article key={suggestion.id} className="wn-suggestion-card">
                  <div className="wn-suggestion-card__head">
                    <strong>
                      {suggestion.fromMemberName} 建议替换「{suggestion.replaceSlotLabel}」
                    </strong>
                    <span
                      className={`wn-badge ${
                        isAdopted
                          ? 'wn-badge--owned'
                          : isPreviewing
                            ? 'wn-badge--accent'
                            : 'wn-badge--warn'
                      }`}
                    >
                      {isAdopted
                        ? '已由本人确认采纳'
                        : isPreviewing
                          ? '仅预览中（尚未写入）'
                          : '待你本人决定'}
                    </span>
                  </div>
                  <p className="wn-suggestion-card__item">
                    建议改为：<strong>{suggestion.suggestedItemName}</strong>
                  </p>
                  <p className="wn-helper-text">理由：{suggestion.rationale}</p>

                  {!isAdopted && (
                    <div className="wn-suggestion-card__actions">
                      <button
                        type="button"
                        className="wn-btn wn-btn--secondary"
                        onClick={() =>
                          setPreviewSuggestionId(
                            isPreviewing ? null : suggestion.id,
                          )
                        }
                      >
                        <Eye size={14} aria-hidden="true" />
                        <span>{isPreviewing ? '结束预览' : '先预览避撞效果'}</span>
                      </button>
                      <button
                        type="button"
                        className="wn-btn wn-btn--primary"
                        onClick={() => handleSelfConfirmAdopt(suggestion)}
                      >
                        <CheckCircle2 size={14} aria-hidden="true" />
                        <span>由我自己确认采纳</span>
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Private Unshared Self Drafts Drawer */}
      {!room.accessRevoked && privateSelfLooks.length > 0 && (
        <section className="wn-card wn-subpanel wn-subpanel--muted">
          <div className="wn-subpanel__head">
            <div>
              <h3>
                <EyeOff size={15} aria-hidden="true" />
                <span>仅自己可见的未共享草稿（好友不可见）</span>
              </h3>
              <p className="wn-helper-text">
                如需给好友投票，必须由你手动点击批准共享。
              </p>
            </div>
          </div>
          <div className="wn-private-list">
            {privateSelfLooks.map((look) => (
              <div key={look.id} className="wn-private-row">
                <div>
                  <strong>{look.title}</strong>
                  <small>未获准共享 · 房间成员不可见</small>
                </div>
                <button
                  type="button"
                  className="wn-btn wn-btn--secondary"
                  onClick={() => toggleMyLookApproval(look.id)}
                >
                  <Eye size={14} aria-hidden="true" />
                  <span>批准加入房间共享</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </section>
  );
}
