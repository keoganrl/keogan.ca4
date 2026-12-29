// The ripples: 128 small waves, the way a light wind raises them, running
// towards the camera. ripples.frag adds them up on a square tile of lake that
// repeats, and lake.frag lays that tile over the water in perspective.
import type { Chance } from './chance';
import { LOOP } from './loop';

const TAU = Math.PI * 2;
const TILE = 2.4; // metres of lake across one tile
const SLOW = 0.052; // their pace against real water: at a glance the photo looks still
export const RIPPLES = 128;

// The further off, the longer and flatter the ripples a lens can still tell
// apart, so there are four mixes, near to far. Fitted to the streaks on the scan.
// Lengths in metres. `any` is how much runs every which way, `narrow` how closely
// the rest keeps to `heading`, `across` how much ripples lying along the line of
// sight count, `blur` how much depth has run together, `lean` which way the
// strength leans between short and long.
const MIXES = [
  { shortest: 0.06, longest: 0.135, fadeShort: 0.25, fadeLong: 0.3, any: 0.03, narrow: 14, heading: 0.03, across: 0.2, blur: 0, lean: -0.5 },
  { shortest: 0.1, longest: 0.34, fadeShort: 0.3, fadeLong: 0.5, any: 0.03, narrow: 14, heading: 0.08, across: 0.18, blur: 0.02, lean: -0.2 },
  { shortest: 0.11, longest: 0.55, fadeShort: 0.33, fadeLong: 0.5, any: 0.04, narrow: 12, heading: 0.18, across: 0.22, blur: 0.05, lean: -0.3 },
  { shortest: 0.05, longest: 0.6, fadeShort: 0.2, fadeLong: 0.6, any: 0.2, narrow: 8.3, heading: 0, across: 0.27, blur: 0.07, lean: -0.4 },
];

/** How strongly a wave lying this way belongs in a mix. */
function strength(mix: (typeof MIXES)[number], kx: number, kz: number) {
  const k = Math.hypot(kx, kz), length = TAU / k;
  const tooShort = Math.max(0, Math.log(mix.shortest / length)) / mix.fadeShort;
  const tooLong = Math.max(0, Math.log(length / mix.longest)) / mix.fadeLong;
  const size = Math.exp(-0.5 * tooShort ** 2 - 0.5 * tooLong ** 2 - (kz * mix.blur) ** 2) * length ** mix.lean;
  const along = Math.max(0, Math.cos((Math.atan2(kx, -kz) - mix.heading) / 2)) ** mix.narrow;
  const way = (mix.any + (1 - mix.any) * along) * (1 - mix.across) + 0.4 * mix.across;
  return (size * way * ((1 - mix.across) * Math.abs(kz) / k + mix.across) ** 2) / (k * k);
}

/**
 * One column per ripple. First row: how it lies on the tile (x, z), turns per
 * loop, starting turn. Second row: its strength in each of the four mixes.
 */
export function rippleTable(chance: Chance) {
  const all: { i: number; j: number; turns: number; mix: number[]; odds: number; draw: number }[] = [];
  const total = [0, 0, 0, 0];
  for (let i = -72; i <= 72; i++) {
    for (let j = -72; j <= 72; j++) {
      const kx = (TAU * i) / TILE, kz = (TAU * j) / TILE, k = Math.hypot(kx, kz);
      if (!k || TAU / k < 0.034) continue;
      const mix = MIXES.map((m) => strength(m, kx, kz));
      mix.forEach((v, n) => { total[n] += v; });
      // Gravity and surface tension set the pace, rounded to whole turns per loop.
      const pace = Math.sqrt(9.81 * k + 7.28e-5 * k ** 3) * SLOW * (0.58 + 0.84 * chance.next());
      all.push({ i, j, mix, turns: Math.max(1, Math.round((pace * LOOP) / TAU)), odds: 0, draw: 0 });
    }
  }
  // Draw 128 of them, the strong ones likelier, and scale each to make up for the odds it had.
  for (const w of all) {
    w.odds = w.mix.reduce((sum, v, n) => sum + v / total[n], 0);
    w.draw = -Math.log(chance.next() || 1e-9) / w.odds;
  }
  const picked = all.sort((a, b) => a.draw - b.draw).slice(0, RIPPLES);
  const power = [0, 0, 0, 0];
  const heights = picked.map((w) => w.mix.map((v, n) => Math.sqrt(v / total[n] / w.odds)));
  for (const h of heights) h.forEach((v, n) => { power[n] += (v * v) / 2; });

  const table = new Float32Array(RIPPLES * 8);
  picked.forEach((w, n) => {
    table.set([w.i, w.j, w.turns, chance.next()], n * 4);
    table.set(heights[n].map((v, m) => v / Math.sqrt(power[m])), (RIPPLES + n) * 4);
  });
  return table;
}
