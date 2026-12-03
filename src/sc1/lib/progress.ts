// SC1 progress, kept in the learner's own browser. No accounts, no server.
//
// Everything is a suggestion: nothing in the course reads this to hide or lock
// a module. It only drives the ticks, the quiz scores and "suggested next".
//
// One localStorage key holds the whole course as JSON. Every read and write is
// wrapped, because storage can be missing or throw (private windows, blocked
// site data), and the course must still work as plain pages when it does.
// Islands on the same page stay in step through a window event; other tabs
// through the browser's own `storage` event.

import { SYLLABUS, STEPS, SUGGESTED_PASS, type ModuleId, type StepId } from './syllabus';

export const STORAGE_KEY = 'sc1:progress:v1';
const EVENT = 'sc1:progress';

export type SelfMark = 'got' | 'partly' | 'missed';

export interface QuizRecord {
  /** Fractions from 0 to 1. */
  best: number;
  last: number;
  attempts: number;
  at: string;
}

export interface ModuleProgress {
  steps?: Partial<Record<StepId, boolean>>;
  /** Pre-test, check-question and faded-step answers, by question id. */
  answers?: Record<string, string>;
  quiz?: QuizRecord;
  problems?: Record<string, SelfMark>;
  /** Free-text responses (the summary, the expectations note), by prompt id. */
  notes?: Record<string, string>;
}

export interface Progress {
  v: 1;
  modules: Partial<Record<ModuleId, ModuleProgress>>;
}

export const empty = (): Progress => ({ v: 1, modules: {} });

/** Accepts anything and returns a valid Progress; unknown shapes start fresh. */
export function parse(raw: string | null | undefined): Progress {
  if (!raw) return empty();
  try {
    const data = JSON.parse(raw);
    if (data && data.v === 1 && data.modules && typeof data.modules === 'object') return data as Progress;
  } catch {
    /* fall through */
  }
  return empty();
}

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function load(): Progress {
  try {
    return parse(storage()?.getItem(STORAGE_KEY));
  } catch {
    return empty();
  }
}

function save(p: Progress) {
  try {
    storage()?.setItem(STORAGE_KEY, JSON.stringify(p));
  } catch {
    /* Storage full or blocked: the page keeps working, it just forgets. */
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(EVENT));
}

/** Read-modify-write one module's record. Always re-reads, so two islands can't clobber each other. */
export function update(id: ModuleId, fn: (m: ModuleProgress) => void): Progress {
  const p = load();
  const m = (p.modules[id] ??= {});
  fn(m);
  save(p);
  return p;
}

/** Calls `fn` now and whenever progress changes, here or in another tab. Returns an unsubscribe. */
export function subscribe(fn: (p: Progress) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const run = () => fn(load());
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY || e.key === null) run();
  };
  window.addEventListener(EVENT, run);
  window.addEventListener('storage', onStorage);
  run();
  return () => {
    window.removeEventListener(EVENT, run);
    window.removeEventListener('storage', onStorage);
  };
}

export function setStep(id: ModuleId, step: StepId, done: boolean) {
  update(id, (m) => {
    (m.steps ??= {})[step] = done;
  });
}

export function recordAnswer(id: ModuleId, key: string, value: string) {
  update(id, (m) => {
    (m.answers ??= {})[key] = value;
  });
}

export function recordQuiz(id: ModuleId, score: number, now = new Date()) {
  update(id, (m) => {
    const prev = m.quiz;
    m.quiz = {
      best: Math.max(prev?.best ?? 0, score),
      last: score,
      attempts: (prev?.attempts ?? 0) + 1,
      at: now.toISOString(),
    };
    (m.steps ??= {}).quiz = true;
  });
}

export function recordProblem(id: ModuleId, problem: string, mark: SelfMark) {
  update(id, (m) => {
    (m.problems ??= {})[problem] = mark;
  });
}

export function recordNote(id: ModuleId, key: string, text: string) {
  update(id, (m) => {
    (m.notes ??= {})[key] = text;
  });
}

export interface ModuleStatus {
  stepsDone: number;
  stepsTotal: number;
  quizBest: number | null;
  /** 'met' means the quiz best is at or above the suggested 80%. */
  state: 'new' | 'started' | 'met';
}

export function status(m: ModuleProgress | undefined): ModuleStatus {
  const stepsDone = STEPS.filter((s) => m?.steps?.[s.id]).length;
  const quizBest = m?.quiz ? m.quiz.best : null;
  const met = quizBest !== null && quizBest >= SUGGESTED_PASS - 1e-9;
  return {
    stepsDone,
    stepsTotal: STEPS.length,
    quizBest,
    state: met ? 'met' : stepsDone > 0 || m?.quiz ? 'started' : 'new',
  };
}

/**
 * The module the course would suggest next: the first written one, in course
 * order, whose quiz hasn't reached the suggested score. Null when every
 * written module has. Purely advisory.
 */
export function suggestedNext(p: Progress, written: ModuleId[]): ModuleId | null {
  const set = new Set(written);
  for (const m of SYLLABUS) {
    if (!set.has(m.id)) continue;
    if (status(p.modules[m.id]).state !== 'met') return m.id;
  }
  return null;
}

/** Wipes the whole course's progress. */
export function reset() {
  try {
    storage()?.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(EVENT));
}
