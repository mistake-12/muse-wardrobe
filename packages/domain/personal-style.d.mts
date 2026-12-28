// Browser-safe subset shared with the interactive demo.
export function cutScore(item: Record<string, unknown>, preference?: string): number;
export function stylingRules(
  base: Record<string, unknown>,
  scene?: string,
  weather?: Record<string, unknown>,
): {
  score(item: Record<string, unknown>): number;
  warm: boolean;
  cool: boolean;
  advice: string[];
  sceneLabel?: string;
};
