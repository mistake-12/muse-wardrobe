import type { MuseOutfit } from '../types/muse2';

// A single turn can propose a look and then revise it. Keep the first tab
// position, but always use that look's newest garment references.
export function collectLatestOutfit(looks: Map<string, MuseOutfit>, look: MuseOutfit) {
  const key = look.id || `${look.tier}:${look.title}`;
  const previous = looks.get(key);
  if (!previous || (look.revision ?? 0) > (previous.revision ?? 0)) {
    looks.set(key, look);
  }
}
