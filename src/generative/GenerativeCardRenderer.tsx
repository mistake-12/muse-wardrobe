import type { GenerativeCard, GenerativeCardAction } from '../types/muse2';
import { CardChrome } from './CardChrome';
import { OutfitCard } from './cards/OutfitCard';
import { ProductCard } from './cards/ProductCard';
import { InspirationCard } from './cards/InspirationCard';
import { ComparisonCard } from './cards/ComparisonCard';
import { TryOnCard } from './cards/TryOnCard';
import { SizeCard } from './cards/SizeCard';
import { WeatherCard } from './cards/WeatherCard';
import { CalendarCard } from './cards/CalendarCard';
import { ReportCard } from './cards/ReportCard';
import { MemoryCard } from './cards/MemoryCard';
import { TaskCard } from './cards/TaskCard';
import {
  isGenerativeCardType,
  sanitizePlainText,
  type UnknownGenerativeCard,
} from './utils';

export type GenerativeCardRendererProps = {
  card: GenerativeCard | UnknownGenerativeCard;
  onAction?: (action: GenerativeCardAction, card?: GenerativeCard) => void;
  onPreviewImage?: (url: string, alt: string) => void;
  onRetry?: () => void;
  compact?: boolean;
};

/**
 * Unified discriminated-union renderer for all 11 MUSE 2.0 Generative UI cards,
 * plus safe summary fallback for unknown future card types.
 */
export function GenerativeCardRenderer({
  card,
  onAction,
  onPreviewImage,
  onRetry,
  compact = false,
}: GenerativeCardRendererProps) {
  if (!card || typeof card !== 'object') return null;

  if (card.kind === 'unknown_card' || !isGenerativeCardType((card as GenerativeCard).type)) {
    const unknown = card as UnknownGenerativeCard;
    return (
      <CardChrome
        cardType={sanitizePlainText(unknown.rawType, 40) || 'UnknownCard'}
        kicker="SAFE SUMMARY · 新版卡片摘要"
        title={sanitizePlainText(unknown.title, 100) || '暂未适配的卡片类型'}
        compact={compact}
        status="partial"
        statusMessage={
          sanitizePlainText(unknown.summary, 180) ||
          '当前版本暂不支持该卡片的完整交互，已为你保留安全文本摘要。'
        }
      />
    );
  }

  switch (card.type) {
    case 'OutfitCard':
      return (
        <OutfitCard
          card={card}
          onAction={onAction}
          onPreviewImage={onPreviewImage}
          onRetry={onRetry}
          compact={compact}
        />
      );
    case 'ProductCard':
      return (
        <ProductCard
          card={card}
          onAction={onAction}
          onPreviewImage={onPreviewImage}
          onRetry={onRetry}
          compact={compact}
        />
      );
    case 'InspirationCard':
      return (
        <InspirationCard
          card={card}
          onAction={onAction}
          onPreviewImage={onPreviewImage}
          onRetry={onRetry}
          compact={compact}
        />
      );
    case 'ComparisonCard':
      return (
        <ComparisonCard
          card={card}
          onAction={onAction}
          onPreviewImage={onPreviewImage}
          onRetry={onRetry}
          compact={compact}
        />
      );
    case 'TryOnCard':
      return (
        <TryOnCard
          card={card}
          onAction={onAction}
          onPreviewImage={onPreviewImage}
          onRetry={onRetry}
          compact={compact}
        />
      );
    case 'SizeCard':
      return (
        <SizeCard
          card={card}
          onAction={onAction}
          onRetry={onRetry}
          compact={compact}
        />
      );
    case 'WeatherCard':
      return (
        <WeatherCard
          card={card}
          onAction={onAction}
          onPreviewImage={onPreviewImage}
          onRetry={onRetry}
          compact={compact}
        />
      );
    case 'CalendarCard':
      return (
        <CalendarCard
          card={card}
          onAction={onAction}
          onRetry={onRetry}
          compact={compact}
        />
      );
    case 'ReportCard':
      return (
        <ReportCard
          card={card}
          onAction={onAction}
          onRetry={onRetry}
          compact={compact}
        />
      );
    case 'MemoryCard':
      return (
        <MemoryCard
          card={card}
          onAction={onAction}
          onRetry={onRetry}
          compact={compact}
        />
      );
    case 'TaskCard':
      return (
        <TaskCard
          card={card}
          onAction={onAction}
          onRetry={onRetry}
          compact={compact}
        />
      );
  }
}

export default GenerativeCardRenderer;
