import type { ApiGarment } from '../api/client';

export type WearChange =
  | { care_wear_threshold: number | null }
  | { lifecycle_state: 'active'; increment_wear_count: true };

export function thresholdValue(input: string): number | undefined {
  const n = Number(input);
  return /^\d+$/.test(input) && n >= 1 && n <= 100 ? n : undefined;
}

// The server owns the current cycle. A season's wear count is not a substitute.
export function wearCycle(item: ApiGarment) {
  const { wear_since_care: count, care_wear_threshold: limit } = item;
  if (count == null || limit === undefined || item.lifecycle_state === 'archived') return null;
  const paused = item.lifecycle_state === 'care';
  return {
    count,
    limit,
    due: !paused && Boolean(limit && item.care_due),
    paused,
    progress: limit ? Math.min(100, (count / limit) * 100) : 0,
  };
}
