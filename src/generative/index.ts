/**
 * MUSE 2.0 Generative UI Public Exports (`src/generative/index.ts`).
 * Consumed by `@ui-surfaces` across Lumi Agent, Today, Discover, Wardrobe, Profile,
 * and Global Overlays (Fitting Room & Size Consultant).
 */

import './generative.css';

// All 11 Generative UI Dynamic Cards
export { OutfitCard, type OutfitCardProps } from './cards/OutfitCard';
export { ProductCard, type ProductCardProps } from './cards/ProductCard';
export { InspirationCard, type InspirationCardProps } from './cards/InspirationCard';
export { ComparisonCard, type ComparisonCardProps } from './cards/ComparisonCard';
export { TryOnCard, type TryOnCardProps } from './cards/TryOnCard';
export { SizeCard, type SizeCardProps } from './cards/SizeCard';
export { WeatherCard, type WeatherCardProps } from './cards/WeatherCard';
export { CalendarCard, type CalendarCardProps } from './cards/CalendarCard';
export { ReportCard, type ReportCardProps } from './cards/ReportCard';
export { MemoryCard, type MemoryCardProps } from './cards/MemoryCard';
export { TaskCard, type TaskCardProps } from './cards/TaskCard';

// Unified Card & Reply Envelope Renderers + Editorial Chrome
export {
  GenerativeCardRenderer,
  type GenerativeCardRendererProps,
} from './GenerativeCardRenderer';
export {
  ReplyEnvelopeView,
  type ReplyEnvelopeViewProps,
} from './ReplyEnvelopeView';
export {
  CardChrome,
  SafeCardImage,
  type CardChromeProps,
  type GenerativeCardStatus,
} from './CardChrome';

// Multimodal & Share-to-MUSE Composer + Deep Research & 9-Stage Reasoning Banner
export {
  MultimodalComposer,
  MULTIMODAL_INTENT_SPECS,
  DEFAULT_SCENARIO_CHIPS,
  type MultimodalComposerProps,
  type MultimodalSubmission,
  type ComposerAttachmentItem,
  type MultimodalIntentSpec,
} from './MultimodalComposer';
export {
  DeepResearchBanner,
  DEFAULT_STYLIST_9_STAGES,
  DEFAULT_DEEP_RESEARCH_STAGES,
  type DeepResearchBannerProps,
} from './DeepResearchBanner';

// Pure formatting, security sanitization, share link parsing & envelope parsing
export {
  ALLOWED_ACTION_IDS,
  ALLOWED_CARD_TYPES,
  PRICE_BASIS_LABELS,
  SLOT_LABELS,
  deepCamelCase,
  formatBudgetSummary,
  formatCents,
  formatDeltaCm,
  formatMeasureCm,
  formatShortTimestamp,
  formatActionFollowUp,
  isGenerativeCardType,
  normalizeCardData,
  parseLumiReplyEnvelope,
  parseSharedInput,
  safeCardImageUrl,
  buildXhsSearchUrl,
  safeExternalUrl,
  sanitizeGenerativeAction,
  sanitizePlainText,
  snakeToCamelKey,
  type ParsedShareLink,
  type SafeReplyBlock,
  type SafeReplyEnvelope,
  type UnknownGenerativeCard,
} from './utils';

// Deterministic normal + degraded fixtures for all 11 cards & scenario routing
export {
  NORMAL_CARD_FIXTURES,
  DEGRADED_CARD_FIXTURES,
  SAMPLE_CANDIDATE_NAVY_COAT,
  SAMPLE_SAFE_OUTFIT,
  SAMPLE_BREAKTHROUGH_OUTFIT,
  SAMPLE_ADVANCED_OUTFIT,
  createDemoLumiReplyEnvelope,
} from './fixtures';
