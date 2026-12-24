type Dimension = 'chest' | 'length' | 'shoulder' | 'sleeve' | 'waist' | 'hip' | 'inseam' | 'foot_length';

type Comparison = {
  size: string;
  deltas: Array<{
    key: Dimension;
    reference_cm: number | null;
    candidate_cm: number | null;
    delta_cm: number | null;
    label: string;
  }>;
};

export function recommendSize(options: {
  fitProfile?: {
    body_measurements: Record<string, number | null>;
    fit_preference?: string;
    revision?: number;
  };
  category?: string;
  sizeChart: {
    rows: Array<{ size: string; measurements: Record<string, number> }>;
    measurement_type_by_key?: Record<string, 'garment_half_width'>;
  };
}): {
  recommended_size: string | null;
  comparisons: Comparison[];
  expected_fit_feel: string | null;
  confidence: 'high' | 'medium' | 'low' | 'insufficient_data';
  explanation: string;
};
