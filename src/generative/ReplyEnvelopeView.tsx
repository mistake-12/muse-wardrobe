import { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { Check, Copy, ThumbsDown, ThumbsUp } from 'lucide-react';
import type {
  GenerativeCard,
  GenerativeCardAction,
  InspirationCard as InspirationCardType,
  LumiReplyEnvelope,
  MuseOutfit,
  OutfitCard as OutfitCardType,
  ProductCard as ProductCardType,
} from '../types/muse2';
import { GenerativeCardRenderer } from './GenerativeCardRenderer';
import {
  ProductShelfCard,
  isClothingProductTitle,
} from './cards/ProductCard';
import { InspirationStripCard } from './cards/InspirationCard';
import {
  parseLumiReplyEnvelope,
  type SafeReplyEnvelope,
  type UnknownGenerativeCard,
} from './utils';

export type ReplyEnvelopeViewProps = {
  envelope: LumiReplyEnvelope | SafeReplyEnvelope;
  onAction?: (action: GenerativeCardAction, card?: GenerativeCard) => void;
  onPreviewImage?: (url: string, alt: string) => void;
  onRetry?: () => void;
  compact?: boolean;
};

type RenderGroup =
  | { kind: 'text'; key: string; text: string }
  | { kind: 'card'; key: string; card: GenerativeCard | UnknownGenerativeCard }
  | { kind: 'product_shelf'; key: string; cards: ProductCardType[] }
  | { kind: 'inspiration_strip'; key: string; cards: InspirationCardType[] };

/**
 * Consolidates repeated cards within a single Lumi reply into unified visual
 * surfaces (switchable OutfitCard, horizontal ProductShelfCard, horizontal
 * InspirationStripCard) so mobile users never face a vertical wall of cards.
 */
function buildConsolidatedGroups(blocks: SafeReplyEnvelope['blocks']): RenderGroup[] {
  const groups: RenderGroup[] = [];

  let firstOutfitGroupIdx = -1;
  let outfitBase: OutfitCardType | null = null;
  const seenOutfitKeys = new Set<string>();
  const collectedOutfits: MuseOutfit[] = [];

  let firstProductGroupIdx = -1;
  const seenProductIds = new Set<string>();
  const collectedProducts: ProductCardType[] = [];

  let firstInspoGroupIdx = -1;
  const seenInspoIds = new Set<string>();
  const collectedInspos: InspirationCardType[] = [];

  blocks.forEach((block, index) => {
    if (block.kind === 'text') {
      groups.push({
        kind: 'text',
        key: block.id || `text-${index}`,
        text: block.text,
      });
      return;
    }

    if (block.kind === 'card' && block.type === 'OutfitCard') {
      const outfits = Array.isArray(block.data?.outfits) ? block.data.outfits : [];
      for (const o of outfits) {
        const key = o.id || `${o.tier}:${o.title}`;
        if (!seenOutfitKeys.has(key)) {
          seenOutfitKeys.add(key);
          collectedOutfits.push(o);
        }
      }
      if (firstOutfitGroupIdx === -1) {
        firstOutfitGroupIdx = groups.length;
        outfitBase = block;
        groups.push({ kind: 'card', key: block.id || `outfit-${index}`, card: block });
      }
      return;
    }

    if (block.kind === 'card' && block.type === 'ProductCard' && block.data?.product) {
      const pid = block.data.product.id || block.id;
      if (!seenProductIds.has(pid)) {
        seenProductIds.add(pid);
        collectedProducts.push(block);
      }
      if (firstProductGroupIdx === -1) {
        firstProductGroupIdx = groups.length;
        groups.push({ kind: 'product_shelf', key: `products-${block.id}`, cards: [] });
      }
      return;
    }

    if (block.kind === 'card' && block.type === 'InspirationCard' && block.data) {
      const nid = block.data.noteId || block.id;
      if (!seenInspoIds.has(nid)) {
        seenInspoIds.add(nid);
        collectedInspos.push(block);
      }
      if (firstInspoGroupIdx === -1) {
        firstInspoGroupIdx = groups.length;
        groups.push({ kind: 'inspiration_strip', key: `inspos-${block.id}`, cards: [] });
      }
      return;
    }

    groups.push({
      kind: 'card',
      key: block.id || `card-${index}`,
      card: block,
    });
  });

  if (firstOutfitGroupIdx !== -1 && outfitBase && collectedOutfits.length > 0) {
    const base = outfitBase as OutfitCardType;
    groups[firstOutfitGroupIdx] = {
      kind: 'card',
      key: base.id,
      card: {
        ...base,
        data: {
          ...base.data,
          outfits: collectedOutfits,
        },
      },
    };
  }

  if (firstProductGroupIdx !== -1) {
    const filtered = collectedProducts.filter((c) =>
      isClothingProductTitle(c.data?.product?.title),
    );
    const finalProducts = (filtered.length > 0 ? filtered : collectedProducts).slice(0, 10);
    if (finalProducts.length === 1) {
      groups[firstProductGroupIdx] = {
        kind: 'card',
        key: finalProducts[0].id,
        card: finalProducts[0],
      };
    } else if (finalProducts.length > 1) {
      groups[firstProductGroupIdx] = {
        kind: 'product_shelf',
        key: `product-shelf-${finalProducts[0].id}`,
        cards: finalProducts,
      };
    } else {
      groups.splice(firstProductGroupIdx, 1);
    }
  }

  if (firstInspoGroupIdx !== -1) {
    const idx = groups.findIndex((g) => g.kind === 'inspiration_strip');
    if (idx !== -1) {
      const finalInspos = collectedInspos.slice(0, 8);
      if (finalInspos.length === 1) {
        groups[idx] = {
          kind: 'card',
          key: finalInspos[0].id,
          card: finalInspos[0],
        };
      } else if (finalInspos.length > 1) {
        groups[idx] = {
          kind: 'inspiration_strip',
          key: `inspo-strip-${finalInspos[0].id}`,
          cards: finalInspos,
        };
      } else {
        groups.splice(idx, 1);
      }
    }
  }

  return groups;
}

/**
 * Renders an ordered LumiReplyEnvelope (borderless ChatGPT/Gemini-style editorial
 * prose blocks + consolidated Generative UI cards + quiet feedback action row).
 */
export function ReplyEnvelopeView({
  envelope,
  onAction,
  onPreviewImage,
  onRetry,
  compact = false,
}: ReplyEnvelopeViewProps) {
  const [copied, setCopied] = useState(false);
  const [reaction, setReaction] = useState<'up' | 'down' | null>(null);
  const safe = parseLumiReplyEnvelope(envelope);

  const renderGroups = useMemo(
    () => (safe ? buildConsolidatedGroups(safe.blocks) : []),
    [safe],
  );

  if (!safe || safe.blocks.length === 0) return null;

  const plainText = safe.blocks
    .filter((b): b is Extract<(typeof safe.blocks)[number], { kind: 'text' }> => b.kind === 'text')
    .map((b) => b.text)
    .join('\n\n');

  const handleCopy = async () => {
    if (!plainText) return;
    try {
      await navigator.clipboard.writeText(plainText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore clipboard denial */
    }
  };

  return (
    <div
      className="ai-envelope-block"
      data-reply-id={safe.replyId}
      data-reply-state={safe.state}
    >
      {renderGroups.map((group) => {
        if (group.kind === 'text') {
          return (
            <div key={group.key} className="ai-envelope-text">
              <ReactMarkdown>{group.text}</ReactMarkdown>
            </div>
          );
        }
        if (group.kind === 'product_shelf') {
          return (
            <ProductShelfCard
              key={group.key}
              cards={group.cards}
              onAction={onAction}
              onPreviewImage={onPreviewImage}
            />
          );
        }
        if (group.kind === 'inspiration_strip') {
          return (
            <InspirationStripCard
              key={group.key}
              cards={group.cards}
              onAction={onAction}
              onPreviewImage={onPreviewImage}
            />
          );
        }
        return (
          <GenerativeCardRenderer
            key={group.key}
            card={group.card}
            onAction={onAction}
            onPreviewImage={onPreviewImage}
            onRetry={onRetry}
            compact={compact}
          />
        );
      })}

      {safe.state === 'complete' && plainText && (
        <div className="ai-reply-actions" aria-label="回复操作">
          <button
            type="button"
            className="ai-reply-action-btn"
            aria-label={copied ? '已复制' : '复制回复'}
            onClick={() => void handleCopy()}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
          </button>
          <button
            type="button"
            className={`ai-reply-action-btn${reaction === 'up' ? ' active' : ''}`}
            aria-label="赞同建议"
            aria-pressed={reaction === 'up'}
            onClick={() => setReaction((prev) => (prev === 'up' ? null : 'up'))}
          >
            <ThumbsUp size={14} />
          </button>
          <button
            type="button"
            className={`ai-reply-action-btn${reaction === 'down' ? ' active' : ''}`}
            aria-label="不太合适"
            aria-pressed={reaction === 'down'}
            onClick={() => setReaction((prev) => (prev === 'down' ? null : 'down'))}
          >
            <ThumbsDown size={14} />
          </button>
        </div>
      )}

      {safe.state === 'partial' && (
        <p className="ai-envelope-state-note">
          本次仅整理了部分内容，其余部分可继续追问。
        </p>
      )}
      {safe.state === 'failed' && (
        <p className="ai-envelope-state-note" role="alert">
          本次整理未能完整结束，请稍后再试。
        </p>
      )}
    </div>
  );
}

export default ReplyEnvelopeView;
