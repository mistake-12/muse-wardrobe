import type { GenerativeCard, GenerativeCardAction, MuseProduct } from '../types/muse2.ts';

export type SizeConsultantOpenOptions = { feedback?: boolean; suggestedSize?: string | null };

export type SizeConsultantState = {
  open: boolean;
  archiveOnly?: boolean;
  product?: MuseProduct | null;
  options?: SizeConsultantOpenOptions;
};

export function openSizeConsultantState(product?: MuseProduct, options?: SizeConsultantOpenOptions): SizeConsultantState {
  return { open: true, product: product ?? null, options: product ? options : undefined };
}

export function canonicalSizeProductId(id: string) {
  return /^\d{5,20}$/.test(id) ? 'taobao:' + id : id;
}

export function sameSizeProduct(a?: string | null, b?: string | null) {
  return Boolean(a && b && canonicalSizeProductId(a) === canonicalSizeProductId(b));
}

export function findSizeProduct(products: MuseProduct[], id?: string) {
  return id ? products.find(product => sameSizeProduct(product.id, id)) ?? products.find(product => sameSizeProduct(product.externalId, id)) : undefined;
}

export function sizeActionOptions(action: GenerativeCardAction, card?: GenerativeCard): SizeConsultantOpenOptions | undefined {
  if (action.id !== 'submit_fit_feedback' && !/实穿反馈/.test(action.label)) return;
  return { feedback: true, suggestedSize: card?.type === 'SizeCard' ? card.data.recommendation?.recommendedSize : undefined };
}
