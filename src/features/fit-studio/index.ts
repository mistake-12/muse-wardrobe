export {
  CIRCUMFERENTIAL_PARTS,
  KEY_PARTS_BY_CATEGORY,
  METHOD_LABELS,
  PART_LABELS,
  compareGarmentPart,
  computeBodyNetEaseGuidance,
  evaluateFitRecommendation,
  formatSignedDeltaCm,
  isCircumferentialPart,
  looksLikePossibleHalfFlat,
  normalizeToCm,
  round1,
  scopeFitFeedbackToSku,
  validateChartSkuBinding,
  type AdjacentSizeDiffItem,
  type BodyEaseNote,
  type BodyNetProfile,
  type ChartBindingValidation,
  type EvaluateFitOptions,
  type FabricStretchLevel,
  type FitFeedbackRecord,
  type FitPreference,
  type FitRecommendationResult,
  type FitSkuRef,
  type GarmentCategory,
  type MeasurementField,
  type MeasurementMethodKind,
  type MeasurementPartKey,
  type MeasurementUnit,
  type MerchantSizeChart,
  type MerchantSizeRow,
  type PartComparisonResult,
  type PartComparisonStatus,
  type ReferenceGarment,
  type ScopedFitFeedbackSummary,
  type SizeRowEvaluation,
} from './fitMath.ts';

export {
  default as SizeProfileEditor,
  type SizeProfileEditorProps,
} from './SizeProfileEditor.tsx';

export {
  default as SizeChartUploadPanel,
  type SizeChartUploadPanelProps,
} from './SizeChartUploadPanel.tsx';

export {
  default as FitComparisonTable,
  type FitComparisonTableProps,
} from './FitComparisonTable.tsx';
