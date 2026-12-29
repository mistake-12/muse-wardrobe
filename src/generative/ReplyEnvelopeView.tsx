import { useMemo, useState } from 'react';
import { collectLatestOutfit } from './outfitRevisions';
import ReactMarkdown from 'react-markdown';
import { displayAgentText } from '../conversation.ts';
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
  ProductCard,
  ProductShelfCard,
  isClothingProductTitle,
} from './cards/ProductCard';
import {
  mergeReplyProducts,
  splitProductText,
  type ProductSection,
  type ReplyProduct,
} from './productReply';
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
  | ProductSection
  | { kind: 'card'; key: string; card: GenerativeCard | UnknownGenerativeCard }
  | { kind: 'product_shelf'; key: string; cards: ReplyProduct[]; secondary?: boolean }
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
  const collectedOutfits = new Map<string, MuseOutfit>();

  let firstProductGroupIdx = -1;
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
      for (const o of outfits) collectLatestOutfit(collectedOutfits, o);
      if (firstOutfitGroupIdx === -1) {
        firstOutfitGroupIdx = groups.length;
        outfitBase = block;
        groups.push({ kind: 'card', key: block.id || `outfit-${index}`, card: block });
      }
      return;
    }

    if (block.kind === 'card' && block.type === 'ProductCard' && block.data?.product) {
      collectedProducts.push(block);
      if (firstProductGroupIdx === -1) {
        firstProductGroupIdx = groups.length;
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

  if (firstOutfitGroupIdx !== -1 && outfitBase && collectedOutfits.size > 0) {
    const base = outfitBase as OutfitCardType;
    groups[firstOutfitGroupIdx] = {
      kind: 'card',
      key: base.id,
      card: {
        ...base,
        data: {
          ...base.data,
          outfits: Array.from(collectedOutfits.values()),
        },
      },
    };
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

  if (firstProductGroupIdx === -1) return groups;
  const merged = [...mergeReplyProducts(collectedProducts)];
  const clothing = merged.filter(([, c]) => isClothingProductTitle(c.data.product.title));
  const products = (clothing.length ? clothing : merged).slice(0, 10);
  const remaining = new Map(products);
  const arranged = groups.flatMap<RenderGroup>((group) =>
    group.kind === 'text' ? splitProductText(group.text, group.key, remaining) : [group],
  );
  if (!remaining.size) return arranged;
  const secondary = remaining.size < products.length;
  // Plain shopping replies have no anchors. Keep the gallery visible above long
  // prose, without reordering the main outfit, inspiration or comparison cards.
  const shopping = groups.every((g) => g.kind === 'text' ||
    (g.kind === 'card' && g.card.kind === 'card' && g.card.type === 'ReportCard'));
  const index = secondary ? arranged.length : shopping ? 0 : firstProductGroupIdx;
  arranged.splice(index, 0, {
    kind: 'product_shelf', key: 'products-' + products[0][0],
    cards: [...remaining.values()], secondary,
  });
  return arranged;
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
  const safe = useMemo(() => {
    const reply = parseLumiReplyEnvelope(envelope);
    if (!reply) return null;
    const blocks = reply.blocks
      .map(block => block.kind === 'text' ? { ...block, text: displayAgentText(block.text) } : block)
      .filter(block => block.kind !== 'text' || block.text.trim());
    return { ...reply, blocks };
  }, [envelope]);
  const renderGroups = useMemo(() => safe ? buildConsolidatedGroups(safe.blocks) : [], [safe]);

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
        if (group.kind === 'inline_product') {
          return (
            <ProductCard
              key={group.key}
              card={group.card}
              heading={group.heading}
              onAction={onAction}
              onPreviewImage={onPreviewImage}
            />
          );
        }
        if (group.kind === 'product_shelf') {
          const content = group.cards.length === 1 && !group.secondary ? (
            <ProductCard
              key={group.key}
              card={group.cards[0]}
              onAction={onAction}
              onPreviewImage={onPreviewImage}
            />
          ) : (
            <ProductShelfCard
              key={group.key}
              cards={group.cards}
              secondary={group.secondary}
              onAction={onAction}
              onPreviewImage={onPreviewImage}
            />
          );
          return group.secondary ? (
            <details className="gen-more-products" key={group.key}>
              <summary>其他搜索结果 · {group.cards.length} 件</summary>
              {content}
            </details>
          ) : content;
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
