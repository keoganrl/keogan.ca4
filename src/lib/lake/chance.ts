// Random numbers that come out the same on every visit (Park-Miller), so
// everyone sees the water and the wind that were tuned by eye.
export function seeded(seed: number) {
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  /** Around zero, in the shape of a bell curve. */
  const bell = () => Math.sqrt(-2 * Math.log(next() || 1e-9)) * Math.cos(2 * Math.PI * next());
  return { next, bell };
}

export type Chance = ReturnType<typeof seeded>;
