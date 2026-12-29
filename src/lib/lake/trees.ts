// The wind in the trees.
//
// Every tree in the photo was traced once (trees.json): 55 trunks, 110 boughs
// that stand clear, and 1,520 plumes of needles or leaves on the rest. plant()
// runs once and works out, for each spot of a coarse grid over the photo, which
// trunks carry it and which boughs or plumes it belongs to. blow() then says
// where every spot is at a given moment, and the shader bends the photo by it.
//
// Gusts come down the lake towards the viewer and drift to the right, like the
// ripples and the clouds. Trunks bend like a beam held at the foot and ring at
// their own pace (a 22 m pine takes about 6 s); boughs hinge at the trunk.
import type { Chance } from './chance';
import { LOOP } from './loop';
import traced from './trees.json';

// Points run as y, x down a trunk and as x, y out along a bough, in photo pixels.
type Trunk = [line: number[], pixelsPerMetre: number, metresTall: number, kind: 0 | 1 | 2, exposure: number];
type Bough = [tree: number, halfThickness: number, line: number[]];
type Rock = [x: number, y: number, a: number, b: number, degrees: number]; // bare cliff, which stays put
const { trees: TRUNKS, boughs: BOUGHS, still: ROCKS, plumes: PLUMES } = traced as unknown as {
  trees: Trunk[]; boughs: Bough[]; still: Rock[]; plumes: string;
};

/** The grid: 8 photo pixels to a cell, from the photo's top edge to just below the shore. */
export const GRID = { width: 342, height: 162 };
const { width: GW, height: GH } = GRID;

const TAU = Math.PI * 2;
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
const mix = (a: number, b: number, v: number) => a + (b - a) * v;
const span = (x: number, y: number) => Math.sqrt(x * x + y * y);
const ease = (a: number, b: number, v: number) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
/** How far a beam held at one end has bent, at a fraction u of its length. */
const bend = (u: number) => { u = clamp(u, 0, 1.15); return (u * u * (6 - 4 * u + u * u)) / 3; };

// By kind of tree: pine, broadleaf, small.
const DAMPING = [0.085, 0.13, 0.13];
const STIFF = [1, 1.1, 0.9], SLENDER = [0.225, 0.19, 0.27]; // a trunk's own swing, in seconds: stiff + slender * height
const LOOSE = [1, 0.75, 0.8]; // how much its boughs give

type Box = [left: number, top: number, right: number, bottom: number];

interface Tree {
  top: number; foot: number; metre: number; kind: 0 | 1 | 2; exposure: number;
  size: number; // how far the top swings, in photo pixels
  at: (y: number) => number; // where the trunk is, at a height on the photo
  reach: Float32Array; // how far the foliage reaches out from the trunk, at twelve heights
  gust: number; side: number; deep: number; // signals
}

interface Piece { // a bough, a plume or a patch of rock: something that moves as one
  tree: number; // -1 for rock
  box: Box; x: number; y: number;
  outside: (x: number, y: number) => number; // how many pixels a spot lies outside it, less than nothing inside
  bough?: { near: (x: number, y: number) => [distance: number, along: number]; length: number; lean: [number, number] };
  wide: number; hang: number; size: number; lift: number;
  bob: number; shift: number; sheen: number; // signals
}

function plant(chance: Chance) {
  // ---- Signals: everything that swings is a sum of whole turns per loop ----
  // Signal n is the terms from[n] to from[n + 1], each [turns, cosine, sine], scaled to an even strength.
  const terms: number[] = [], from = [0];
  const signal = (parts: [turns: number, strength: number, start: number][]) => {
    const all = Math.sqrt(parts.reduce((sum, [, a]) => sum + (a * a) / 2, 0));
    for (const [turns, a, start] of parts) terms.push(turns, (a / all) * Math.sin(TAU * start), (a / all) * Math.cos(TAU * start));
    from.push(terms.length / 3);
    return from.length - 2;
  };
  const gusty = (turns: number) => (1 + turns / 2.5) ** -0.85; // the wind has less to give, the faster it changes
  /** Something that swings at a pace of its own (in turns per loop) when the wind pushes it. */
  const swing = (own: number, damping: number, wide: number) => {
    const parts: [number, number, number][] = [];
    for (let n = Math.max(1, Math.ceil(own - wide)); n <= own + wide; n++) {
      const r = n / own;
      parts.push([n, (gusty(n) / Math.hypot(1 - r * r, 2 * damping * r)) * (0.6 + 0.8 * chance.next()), chance.next()]);
    }
    return parts;
  };

  // ---- Trunks ----
  // Each length of gust has a speed and heading of its own, so no two trees get quite the same wind.
  const gusts = Array.from({ length: 8 }, (_, i) => ({
    turns: i + 1,
    start: chance.next(),
    heading: 0.55 + 0.3 * chance.bell(),
    speed: 4.6 * Math.exp(0.18 * chance.bell()), // metres a second
  }));
  const trees = TRUNKS.map(([line, metre, tall, kind, exposure]): Tree => {
    const top = line[0], foot = line[line.length - 2];
    const x = (line[1] - 1364) / metre, z = 2270 / metre; // where it stands, in metres
    const own = (LOOP / (STIFF[kind] + SLENDER[kind] * tall)) * (0.93 + 0.14 * chance.next());
    return {
      top, foot, metre, kind, exposure,
      size: 0.215 * metre * (tall / 22) * exposure,
      at: (y) => {
        let i = 2;
        while (i < line.length - 2 && line[i] < y) i += 2;
        return mix(line[i - 1], line[i + 1], clamp((y - line[i - 2]) / (line[i] - line[i - 2]), 0, 1));
      },
      reach: new Float32Array(12),
      gust: signal(gusts.map((g) => [
        g.turns, gusty(g.turns),
        g.start - (g.turns * (x * Math.sin(g.heading) - z * Math.cos(g.heading))) / g.speed / LOOP,
      ])),
      side: signal(swing(own, DAMPING[kind], 4)),
      deep: signal(swing(own * (0.94 + 0.12 * chance.next()), DAMPING[kind], 4)),
    };
  });
  const level = (tree: Tree, y: number) => clamp((tree.foot - y) / (tree.foot - tree.top), 0, 1.1); // 0 at the foot, 1 at the top

  // ---- Boughs, plumes and rock ----
  const pieces: Piece[] = [];
  const add = (tree: number, box: Box, outside: Piece['outside'], more: Pick<Piece, 'x' | 'y' | 'bough'>) =>
    pieces.push({ tree, box, outside, wide: 0, hang: 0, size: 0, lift: 0, bob: 0, shift: 0, sheen: 0, ...more });
  const addOval = (tree: number, x: number, y: number, a: number, b: number, turn: number) => {
    const c = Math.cos(turn), s = Math.sin(turn), r = Math.max(a, b);
    add(tree, [x - r, y - r, x + r, y + r], (px, py) => {
      const u = (px - x) * c + (py - y) * s, v = (py - y) * c - (px - x) * s, d = span(u / a, v / b);
      return d ? span(u, v) * (1 - 1 / d) : -b;
    }, { x, y });
  };

  // A plume is six bytes: x and y (12 bits each, 100 photo pixels of margin), its two radii, its turn and its tree.
  const packed = atob(PLUMES);
  for (let i = 0; i < packed.length; i += 6) {
    const byte = (k: number) => packed.charCodeAt(i + k);
    const x = ((byte(0) << 4) | (byte(1) >> 4)) - 100, y = (((byte(1) & 15) << 7) | (byte(2) >> 1)) - 100;
    const a = ((byte(2) & 1) << 6) | (byte(3) >> 2), b = ((byte(3) & 3) << 4) | (byte(4) >> 4);
    const turn = ((((byte(4) & 15) << 2) | (byte(5) >> 6)) * Math.PI) / 64, tree = byte(5) & 63;
    const T = trees[tree], height = clamp(Math.floor(level(T, y) * 11), 0, 11);
    T.reach[height] = Math.max(T.reach[height], Math.abs(x - T.at(y)) + 0.6 * a);
    addOval(tree, x, y, a, b, turn);
  }

  for (const [tree, thick, line] of BOUGHS) {
    const xs = line.filter((_, i) => i % 2 === 0), ys = line.filter((_, i) => i % 2), last = xs.length - 1;
    const upTo = [0];
    for (let i = 1; i <= last; i++) upTo.push(upTo[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]));
    const near = (px: number, py: number): [number, number] => {
      let best: [number, number] = [1e9, 0];
      for (let i = 1; i <= last; i++) {
        const ax = xs[i - 1], ay = ys[i - 1], dx = xs[i] - ax, dy = ys[i] - ay;
        const v = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy), 0, i === last ? 1.2 : 1);
        const d = span(px - ax - v * dx, py - ay - v * dy);
        if (d < best[0]) best = [d, (upTo[i - 1] + v * (upTo[i] - upTo[i - 1])) / upTo[last]];
      }
      return best;
    };
    const way = Math.sign(xs[last] - xs[0]) || 1, reach = Math.hypot(xs[last] - xs[0], ys[last] - ys[0]);
    add(tree,
      [Math.min(...xs) - thick, Math.min(...ys) - thick, Math.max(...xs) + thick, Math.max(...ys) + thick],
      (px, py) => near(px, py)[0] - thick,
      { x: xs[last], y: ys[last], bough: { near, length: upTo[last], lean: [(-way * (ys[last] - ys[0])) / reach, Math.abs(xs[last] - xs[0]) / reach] } });
  }

  for (const [x, y, a, b, degrees] of ROCKS) addOval(-1, x, y, a, b, (degrees * Math.PI) / 180);

  for (const p of pieces) {
    if (p.tree < 0) continue;
    const T = trees[p.tree], height = level(T, p.y), i = clamp(Math.floor(height * 11), 0, 11), off = p.x - T.at(p.y);
    p.wide = Math.max(T.reach[i], T.reach[Math.max(0, i - 1)] * 0.8, 0.5 * T.metre, Math.abs(off) + 4);
    p.hang = p.bough ? 1 : ease(0.2, 0.7, Math.abs(off) / p.wide); // 0 for foliage right at the trunk, 1 for the tips
    const length = clamp((p.bough?.length || p.wide) / T.metre, 0.6, 5); // metres
    const own = LOOP * clamp(0.38 * Math.sqrt(1.8 / length), 0.24, 0.55) * (0.85 + 0.3 * chance.next());
    p.size = 0.05 * T.metre * Math.sqrt(length / 1.8) * (0.3 + 0.7 * height) * T.exposure * LOOSE[T.kind];
    p.bob = signal(swing(own, 0.13, 6));
    p.shift = signal(swing(own * (0.8 + 0.3 * chance.next()), 0.16, 5));
    p.sheen = signal(swing(own * 0.45, 0.3, 4));
    p.lift = 0.35 * (off > 0 ? 1 : -0.6) + 0.25 * chance.bell();
  }

  // ---- The grid ----
  // For every cell on land: [cell, how many trunks, how many pieces], then per trunk [tree, across, down as it
  // leans, down as it nods, flutter] and per piece [piece, across, down, along, light], all as shares of what
  // that trunk or piece does.
  const cells: number[] = [], trunks: number[] = [], tufts: number[] = [];
  const boxes = new Float32Array(pieces.flatMap((p) => p.box));
  const BIN = 32, FAR = 88; // look pieces up by 32-pixel squares, out to 88 pixels
  const bins = Array.from({ length: 86 * 41 }, () => [] as number[]);
  pieces.forEach((p, k) => {
    const [left, top, right, bottom] = p.box;
    for (let j = Math.max(0, Math.floor((top - FAR) / BIN)); j <= Math.min(40, Math.floor((bottom + FAR) / BIN)); j++) {
      for (let i = Math.max(0, Math.floor((left - FAR) / BIN)); i <= Math.min(85, Math.floor((right + FAR) / BIN)); i++) bins[j * 86 + i].push(k);
    }
  });
  const shore = (x: number) => 1110 + 14 * ((x - 1000) / 1000) ** 2;

  for (let j = 0; j < GH; j++) {
    for (let i = 0; i < GW; i++) {
      const px = i * 8 + 4, py = j * 8 + 4, calm = ease(shore(px) + 4, shore(px) - 40, py);
      if (calm <= 0) continue; // water

      const near: number[] = [], distance: number[] = [];
      let least = FAR;
      for (const k of bins[(py >> 5) * 86 + (px >> 5)]) {
        const b = 4 * k, most = least + 56;
        if (boxes[b] - px > most || px - boxes[b + 2] > most || boxes[b + 1] - py > most || py - boxes[b + 3] > most) continue;
        const d = pieces[k].outside(px, py);
        if (d > most) continue;
        near.push(k); distance.push(d);
        if (d < least) least = d;
      }
      if (least === FAR) continue; // open sky

      // Trunks part ways gradually, the wider they swing here the more so, and boughs and plumes in the gap
      // between them. Out in the open sky it all runs together and dies away.
      const open = Math.max(0, least), fade = ease(FAR, 52, open);
      const metre = trees[Math.max(0, pieces[near[distance.indexOf(least)]].tree)].metre;
      const swings = new Map<number, number>();
      near.forEach((k, n) => {
        const id = pieces[k].tree;
        if (distance[n] - least < 30) swings.set(id, id < 0 ? 0 : (trees[id].size * level(trees[id], py) ** 1.8) ** 2);
      });
      let apart = 0;
      swings.forEach((v) => { apart += v; });
      const seam = Math.max(3.5, 0.13 * metre) + 0.4 * open;
      const slack = Math.max(5, 0.24 * metre, swings.size > 1 ? 1.5 * Math.sqrt(apart) : 0) + 0.6 * open;
      const byTree = new Map<number, number>(), byPiece: [number, number][] = [];
      let allTrees = 0, allPieces = 0;
      near.forEach((k, n) => {
        const d = distance[n] - least, id = pieces[k].tree;
        if (d < 5 * slack) { const w = Math.exp(-d / slack); byTree.set(id, (byTree.get(id) || 0) + w); allTrees += w; }
        if (d < 4 * seam) { const w = Math.exp(-d / seam); byPiece.push([k, w]); allPieces += w; }
      });

      let howManyTrunks = 0, howManyTufts = 0;
      for (const [id, w] of byTree) {
        if (id < 0 || w / allTrees <= 0.02) continue;
        const T = trees[id], up = level(T, py), v = (fade * calm * w) / allTrees, high = T.foot - T.top;
        trunks.push(id, v * up ** 1.8, (v * 1.8 * up ** 0.8 * (px - T.at(py))) / high, v * up ** 1.8 * Math.min(0.6, (up * high) / 2270), v * (0.35 + 0.65 * up));
        howManyTrunks++;
      }
      for (const [k, w] of byPiece) {
        const p = pieces[k], v = (fade * calm * w) / allPieces;
        if (p.tree < 0 || v < 0.03) continue;
        const off = px - trees[p.tree].at(py);
        let bob: number, x = 0, y = 1, along: number;
        if (p.bough) {
          bob = bend(p.bough.near(px, py)[1]);
          [x, y] = p.bough.lean;
          along = 0.3 * bob;
        } else {
          const u = clamp((Math.sign(p.x - trees[p.tree].at(p.y)) * off) / p.wide, 0, 1.15);
          bob = mix(0.75, bend(u), p.hang);
          along = 0.8 * Math.sqrt(1 - Math.min(1, (off / p.wide) ** 2)) * (1 - p.hang) + 0.3 * u * p.hang;
        }
        tufts.push(k, v * bob * x, v * bob * y, v * along, v);
        howManyTufts++;
      }
      cells.push(j * GW + i, howManyTrunks, howManyTufts);
    }
  }

  const live = new Uint8Array(GW * GH);
  for (let c = 0; c < cells.length; c += 3) live[cells[c]] = 1;
  return {
    trees, pieces, live,
    terms: new Float32Array(terms), from: new Int32Array(from),
    cells: new Int32Array(cells), trunks: new Float32Array(trunks), tufts: new Float32Array(tufts),
  };
}

/** Plants the trees and returns what moves them: the field at time t, 0 to 1 and round again. */
export function windInTheTrees(chance: Chance) {
  const { trees, pieces, live, terms, from, cells, trunks, tufts } = plant(chance);
  const signals = from.length - 1;
  const now = new Float32Array(signals), strength = new Float32Array(signals); // each signal at this moment, and how wide it is swinging
  const beat = new Float32Array(256), stem = new Float32Array(trees.length * 3), tuft = new Float32Array(pieces.length * 3);
  const field = new Float32Array(GW * GH * 4), seen = new Uint8Array(GW * GH);
  const MOST = 4.4; // photo pixels two neighbouring spots may be pulled apart

  /** For every spot: across, down, how the light sits on it, how much its needles flutter. */
  return function blow(t: number) {
    // Half a turn and a bit further on, the page opens in a lull with the next gust on its way.
    for (let n = 0; n < 128; n++) {
      const a = TAU * n * (t + 0.57);
      beat[2 * n] = Math.cos(a); beat[2 * n + 1] = Math.sin(a);
    }
    for (let s = 0, i = 0; s < signals; s++) {
      let v = 0, q = 0;
      for (; i < from[s + 1]; i++) {
        const n = 2 * terms[3 * i], a = terms[3 * i + 1], b = terms[3 * i + 2], c = beat[n], d = beat[n + 1];
        v += a * c + b * d; q += a * d - b * c;
      }
      now[s] = v; strength[s] = v * v + q * q;
    }
    // It is how wide a swing goes that has a limit, so the turn at each end stays round.
    const swung = (s: number, wake: number) => (1.25 * wake * now[s]) / Math.sqrt(1 + (wake * wake * strength[s]) / 3.5);
    const wakes = trees.map((T) => Math.exp(0.45 * now[T.gust] - 0.1)); // how lively the wind has it right now

    trees.forEach((T, n) => {
      const g = now[T.gust], push = 0.7 * g + 0.12 * (g * g - 1), wake = wakes[n];
      stem[3 * n] = T.size * (0.5 + 0.54 * push + 0.66 * swung(T.side, wake));
      stem[3 * n + 1] = -0.6 * T.size * (0.5 * push + 0.72 * swung(T.deep, wake));
      stem[3 * n + 2] = 0.011 * T.metre * T.exposure * wake;
    });
    pieces.forEach((p, k) => {
      if (p.tree < 0) return;
      const wake = wakes[p.tree], g = now[trees[p.tree].gust];
      tuft[3 * k] = p.size * (1.08 * swung(p.bob, wake) + p.lift * g);
      tuft[3 * k + 1] = p.size * (0.9 * swung(p.shift, wake) + 0.3 * g);
      tuft[3 * k + 2] = 0.6 * wake * now[p.sheen] + 0.3 * g;
    });

    let steep: number[] = [];
    for (let c = 0, a = 0, b = 0; c < cells.length; c += 3) {
      let x = 0, y = 0, light = 0, flutter = 0;
      for (const end = a + 5 * cells[c + 1]; a < end; a += 5) {
        const n = 3 * trunks[a];
        x += trunks[a + 1] * stem[n];
        y += trunks[a + 2] * stem[n] + trunks[a + 3] * stem[n + 1];
        flutter += trunks[a + 4] * stem[n + 2];
      }
      for (const end = b + 5 * cells[c + 2]; b < end; b += 5) {
        const n = 3 * tufts[b];
        x += tufts[b + 1] * tuft[n] + tufts[b + 3] * tuft[n + 1];
        y += tufts[b + 2] * tuft[n];
        light += tufts[b + 4] * tuft[n + 2];
      }
      const at = cells[c], o = 4 * at, up = o - 4 * GW;
      field[o] = x; field[o + 1] = y; field[o + 2] = light; field[o + 3] = flutter;
      const fromLeft = live[at - 1] && at % GW && (Math.abs(x - field[o - 4]) > MOST || Math.abs(y - field[o - 3]) > MOST);
      const fromAbove = live[at - GW] && (Math.abs(x - field[up]) > MOST || Math.abs(y - field[up + 1]) > MOST);
      if (fromLeft || fromAbove) { seen[at] = 1; steep.push(at); }
    }

    // Crowns that swing against each other give way: no spot is ever pulled so
    // far from the next that the picture would fold over itself.
    for (let pass = 0; pass < 8 && steep.length; pass++) {
      const next: number[] = [];
      const give = (a: number, b: number) => {
        if (!live[a] || !live[b]) return;
        const i = 4 * a, j = 4 * b, dx = field[j] - field[i], dy = field[j + 1] - field[i + 1], d = Math.sqrt(dx * dx + dy * dy);
        if (d <= MOST) return;
        const v = 0.5 - (0.5 * MOST) / d;
        field[i] += v * dx; field[i + 1] += v * dy; field[j] -= v * dx; field[j + 1] -= v * dy;
        if (!seen[a]) { seen[a] = 1; next.push(a); }
        if (!seen[b]) { seen[b] = 1; next.push(b); }
      };
      if (pass % 2) steep.reverse();
      for (const c of steep) seen[c] = 0;
      for (const c of steep) {
        if (c % GW) give(c - 1, c);
        if (c % GW < GW - 1) give(c, c + 1);
        if (c >= GW) give(c - GW, c);
        if (c < GW * (GH - 1)) give(c, c + GW);
      }
      steep = next;
    }
    for (const c of steep) seen[c] = 0;
    return field;
  };
}
