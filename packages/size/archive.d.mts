export interface DerivedFeedbackReference {
  id: string;
  name: string;
  category: 'coat' | 'top' | 'bottom';
  label_size: string;
  measurements_cm: Record<string, number>;
  wear_impression: string;
  measured_at: string;
  measurement_review: { sourceKind: 'merchant'; girthMethod: 'full'; shoulderMethod: 'total' };
}
export function isFeedbackReference(reference?: { id?: string } | null): reference is DerivedFeedbackReference;
export function syncFeedbackReferences<T extends { reference_garments?: Array<{ id: string }>; fit_feedback?: unknown[] }>(profile: T): Omit<T, 'reference_garments'> & {
  reference_garments: Array<NonNullable<T['reference_garments']>[number] | DerivedFeedbackReference>;
};
