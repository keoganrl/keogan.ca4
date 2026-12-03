// Question types, grading and spaced-review selection for SC1.
//
// Question text is authored with $inline$ and $$display$$ TeX and rendered to
// HTML at build time (see tex.ts), so the islands that run quizzes receive
// finished HTML strings and never load KaTeX in the browser.

export interface BaseQuestion {
  id: string;
  prompt: string;
  /** Shown after answering. */
  explain?: string;
  /** Eligible to be pulled into later modules' quizzes as spaced review. */
  spaced?: boolean;
}

export interface ChoiceQuestion extends BaseQuestion {
  kind: 'choice';
  options: string[];
  /** Index into options. */
  answer: number;
}

export interface NumberQuestion extends BaseQuestion {
  kind: 'number';
  answer: number;
  /** Relative tolerance, e.g. 0.03 for 3%. */
  tol: number;
  /** Shown beside the input, e.g. "GHz". TeX allowed. */
  unit?: string;
}

export type Question = ChoiceQuestion | NumberQuestion;

export interface QuestionBank {
  /** Three quick guesses before the notes. Never scored against the learner. */
  pretest: Question[];
  /** Inline check questions inside the notes, by id. */
  checks: Question[];
  /** The closed-book module quiz. Items marked `spaced` feed later modules. */
  quiz: Question[];
}

/** Parses what someone typed into a number box: "4.8e10", "1,234", " 2.07 ", "−3" (U+2212). */
export function parseNumber(raw: string): number | null {
  const s = raw.trim().replace(/[\s,]/g, '').replace(/−/g, '-').replace(/[×x]10\^?/i, 'e');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Is `response` correct? Choice responses are the option index as a string. */
export function grade(q: Question, response: string | undefined | null): boolean {
  if (response == null || response === '') return false;
  if (q.kind === 'choice') return Number(response) === q.answer;
  const n = parseNumber(response);
  if (n === null) return false;
  if (q.answer === 0) return Math.abs(n) <= q.tol;
  return Math.abs(n - q.answer) <= Math.abs(q.answer) * q.tol;
}

export function score(qs: Question[], responses: Record<string, string>): number {
  if (qs.length === 0) return 0;
  return qs.filter((q) => grade(q, responses[q.id])).length / qs.length;
}

/** Small seeded PRNG (mulberry32), so a given attempt's picks are reproducible in tests. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(xs: T[], rand: () => number): T[] {
  const a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Spaced review for one quiz attempt: two questions from one module back and
 * one from three back (Cepeda et al.), drawn from each module's `spaced`
 * items. `pools` is in the order spacedSources() returns: [one back, three back].
 * A pool with fewer items than asked for gives what it has.
 */
export function pickSpaced(pools: Question[][], rand: () => number, counts = [2, 1]): Question[] {
  return pools.flatMap((pool, i) => shuffle(pool.filter((q) => q.spaced), rand).slice(0, counts[i] ?? 0));
}
