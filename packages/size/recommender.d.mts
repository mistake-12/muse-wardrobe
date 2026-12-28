import type { ChartMeasureKey, FitConfidence } from '../../src/types/muse2.ts';

type Dimension = 'chest' | 'length' | 'shoulder' | 'sleeve' | 'waist' | 'hip' | 'inseam' | 'foot_length';
type Feedback = {
  id: string; garment_or_product_id: string; size_label: string | null; tags: string[]; recorded_at: string;
  status?: string; category?: string; fit_preference?: string; updated_at?: string;
  purchased_measurements_cm?: Partial<Record<ChartMeasureKey, number>>;
  base_target_cm?: Partial<Record<ChartMeasureKey, number>>;
  shoe_length_basis?: string;
};
type Comparison = {
  size: string;
  deltas: Array<{ key: Dimension; reference_cm: number | null; candidate_cm: number | null; delta_cm: number | null; label: string }>;
};

export function recommendSize(options: {
  fitProfile?: {
    body_measurements: Record<string, number | null>;
    fit_preference?: string;
    revision?: number;
    reference_garments?: Array<{
      id: string; garment_id?: string | null; category: string; name: string; label_size: string;
      measurements: Partial<Record<Dimension, number | null>>;
      wash_notes?: string | null;
    }>;
    fit_feedback?: Feedback[];
  };
  product?: { title?: string; category?: string; id?: string };
  category?: string;
  shoeLengthBasis?: 'inner_length' | 'recommended_foot';
  sizeChart: { rows: Array<{ size: string; measurements: Record<string, number>; suggestedBody?: { heightCm?: [number, number]; weightKg?: [number, number] } }> };
}): {
  recommended_size: string | null;
  reference_garment: { id: string; name: string; label_size: string | null } | null;
  comparisons: Comparison[];
  base_target_cm?: Partial<Record<ChartMeasureKey, number>>;
  feedback_adjustments_cm?: Partial<Record<ChartMeasureKey, number>>;
  expected_fit_feel: string | null;
  confidence: FitConfidence;
  missing_primary_dimensions?: Dimension[];
  explanation: string;
  basis: 'reference_garment' | 'body_plus_ease' | null;
};

export function completeFeedbackTargets<T extends { fit_feedback?: Feedback[] }>(profile: T): T & { fit_feedback: Feedback[] };
