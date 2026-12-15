import type {
  FitFeedbackTag,
  GenerativeCard,
  GenerativeCardAction,
  MuseOutfit,
} from '../types/muse2.ts';

export function resolveOutfitFromAction(
  card: GenerativeCard | undefined,
  action: GenerativeCardAction,
): MuseOutfit | undefined {
  if (!card) return undefined;
  if (card.type === 'WeatherCard') return card.data.recommendedOutfit;
  if (card.type !== 'OutfitCard') return undefined;
  const outfits = card.data.outfits || [];
  if (!outfits.length) return undefined;

  const outfitId =
    (typeof action.payload?.outfitId === 'string' && action.payload.outfitId) ||
    action.targetRef;
  if (outfitId) {
    const byId = outfits.find((o) => o.id === outfitId);
    if (byId) return byId;
  }

  const tier =
    (typeof action.payload?.tier === 'string' && action.payload.tier) ||
    card.data.activeTier;
  if (tier) {
    const byTier = outfits.find((o) => o.tier === tier);
    if (byTier) return byTier;
  }

  return outfits[0];
}

export function extractCorrectedMemoryStatement(
  action: GenerativeCardAction,
): string {
  const corrected = action.payload?.correctedStatement;
  if (typeof corrected === 'string' && corrected.trim()) return corrected.trim();
  const statement = action.payload?.statement;
  if (typeof statement === 'string' && statement.trim()) return statement.trim();
  return '已按用户最新要求纠正此偏好';
}

export function extractFitFeedbackTags(
  action: GenerativeCardAction,
): FitFeedbackTag[] {
  const rawTags = action.payload?.tags;
  if (Array.isArray(rawTags)) {
    const filtered = rawTags.filter(
      (tag): tag is FitFeedbackTag => typeof tag === 'string' && tag.length > 0,
    );
    if (filtered.length) return filtered;
  }
  const single = action.payload?.tag;
  if (typeof single === 'string' && single.length > 0) {
    return [single as FitFeedbackTag];
  }
  return ['just_right'];
}
