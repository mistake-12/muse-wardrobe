import type { GenerativeCard, GenerativeCardAction, MuseProduct, MuseGarment, ProductSizeChart, ProductSizeRow } from '../types/muse2.ts';

export type SizeConsultantOpenOptions = { feedback?: boolean; suggestedSize?: string | null; ownedChart?: ProductSizeChart };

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

export function ownedFeedbackChart(garment: MuseGarment): ProductSizeChart {
  const row: ProductSizeRow = {sizeLabel: garment.labelSize || ''};
  const keys = {chest:'chestCm',waist:'waistCm',hip:'hipCm',shoulder:'shoulderCm',length:'lengthCm',sleeve:'sleeveCm',foot_length:'footLengthCm'} as const;
  for (const [dimension, key] of Object.entries(keys)) {
    const measurement = garment.measurements?.[dimension];
    if (!measurement || measurement.value == null || !Number.isFinite(measurement.value) || measurement.value <= 0 || measurement.measurementType === 'body_circumference') continue;
    row[key] = Math.round(measurement.value * (measurement.unit === 'inch' ? 2.54 : 1) * (measurement.measurementType === 'garment_half_width' ? 2 : 1) * 10) / 10;
  }
  return {productId:garment.id,chartRev:garment.revision,unit:'cm',measurementMethod:'garment_circumference',source:'user_upload',rows:[row],parsedAt:garment.updatedAt ?? new Date().toISOString()};
}
