export const NUMBERS = [1, 2, 3] as const;
export const SHAPES = ["diamond", "oval", "squiggle"] as const;
export const COLORS = ["red", "green", "purple"] as const;
export const SHADINGS = ["solid", "striped", "open"] as const;

export interface Card {
  number: (typeof NUMBERS)[number];
  shape: (typeof SHAPES)[number];
  color: (typeof COLORS)[number];
  shading: (typeof SHADINGS)[number];
}

/** Indices into the card list, in ascending order. */
export type SetIndices = [number, number, number];

const FEATURES = ["number", "shape", "color", "shading"] as const;

export function isSet(a: Card, b: Card, c: Card): boolean {
  const distinctCounts = FEATURES.map((f) => new Set([a[f], b[f], c[f]]).size);
  // Every card is unique, so three identical cards can only be a detection error.
  if (distinctCounts.every((count) => count === 1)) return false;
  return distinctCounts.every((count) => count !== 2);
}

export function findSets(cards: readonly Card[]): SetIndices[] {
  const sets: SetIndices[] = [];
  cards.forEach((a, i) => {
    cards.slice(i + 1).forEach((b, dj) => {
      const j = i + 1 + dj;
      cards.slice(j + 1).forEach((c, dk) => {
        if (isSet(a, b, c)) sets.push([i, j, j + 1 + dk]);
      });
    });
  });
  return sets;
}
