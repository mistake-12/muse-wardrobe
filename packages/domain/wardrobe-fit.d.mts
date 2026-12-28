import type { ApiGarment, ApiSlots, Draft } from '../../src/api/client';
type Body = { waist_cm?: number | null; shoulder_cm?: number | null; hip_cm?: number | null };
export function sampleName(item?: ApiGarment): string;
export function fitLimits(item?: ApiGarment): Partial<Record<keyof Body, number>>;
export function fitsBody(item: ApiGarment, body?: Body): boolean;
export function canSelect(item: ApiGarment | undefined, body?: Body): boolean;
export function planOutfit(
  draft: Pick<Draft, 'slots' | 'preferred_slots'> & Partial<Pick<Draft, 'scene'>>,
  items: ApiGarment[],
  body?: Body,
  model?: { styling?: Record<string, unknown>; preference?: string; rerank?: boolean },
): { slots: ApiSlots };
