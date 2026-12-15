import type { GenerativeCard, GenerativeCardAction, LumiReplyEnvelope } from '../types/muse2';
import { GenerativeCardRenderer } from './GenerativeCardRenderer';
import {
  parseLumiReplyEnvelope,
  type SafeReplyEnvelope,
} from './utils';

export type ReplyEnvelopeViewProps = {
  envelope: LumiReplyEnvelope | SafeReplyEnvelope;
  onAction?: (action: GenerativeCardAction, card?: GenerativeCard) => void;
  onPreviewImage?: (url: string, alt: string) => void;
  onRetry?: () => void;
  compact?: boolean;
};

/**
 * Renders an ordered LumiReplyEnvelope (mixed editorial prose blocks and all 11
 * Generative UI Dynamic Cards) safely inside Lumi's conversation stream.
 */
export function ReplyEnvelopeView({
  envelope,
  onAction,
  onPreviewImage,
  onRetry,
  compact = false,
}: ReplyEnvelopeViewProps) {
  const safe = parseLumiReplyEnvelope(envelope);
  if (!safe || safe.blocks.length === 0) return null;

  return (
    <div
      className="ai-envelope-block"
      data-reply-id={safe.replyId}
      data-reply-state={safe.state}
    >
      {safe.blocks.map((block, index) => {
        if (block.kind === 'text') {
          return (
            <div key={block.id || `text-${index}`} className="ai-envelope-text">
              {block.text}
            </div>
          );
        }
        return (
          <GenerativeCardRenderer
            key={block.id}
            card={block}
            onAction={onAction}
            onPreviewImage={onPreviewImage}
            onRetry={onRetry}
            compact={compact}
          />
        );
      })}

      {safe.state === 'partial' && (
        <p className="ai-envelope-state-note">
          本次回复仅返回了部分已验证信息，未完成的模块不会自动补全猜测。
        </p>
      )}
      {safe.state === 'failed' && (
        <p className="ai-envelope-state-note" role="alert">
          本次整理未能完整结束，以上为已保留的可靠部分。
        </p>
      )}
    </div>
  );
}

export default ReplyEnvelopeView;
