// Browser-safe subset shared with the interactive demo.
export function stylingRules(base: Record<string, unknown>): {
  score(item: Record<string, unknown>): number;
  warm: boolean;
  cool: boolean;
  advice: string[];
  sceneLabel?: string;
};
