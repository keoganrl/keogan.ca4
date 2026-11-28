import { describe, expect, it } from 'vitest';
import { grade, parseNumber, pickSpaced, rng, score, type Question } from './questions';
import { parse, status, suggestedNext, empty, type Progress } from './progress';
import { SYLLABUS, spacedSources } from './syllabus';
import { tex, renderQuestion } from './tex';
import { BANKS } from '../questions';

describe('parseNumber', () => {
  it.each([
    ['2.07', 2.07], [' 483.6 ', 483.6], ['1,234', 1234], ['4.8e10', 4.8e10], ['−3', -3], ['3.3x10^-12', 3.3e-12], ['.5', 0.5],
  ])('%s', (raw, n) => expect(parseNumber(raw)).toBeCloseTo(n as number, 12));
  it.each(['', 'abc', '1.2.3', '2 pH'])('rejects %s', (raw) => expect(parseNumber(raw)).toBeNull());
});

describe('grade and score', () => {
  const num: Question = { id: 'n', kind: 'number', prompt: '', answer: 2.068, tol: 0.02 };
  const mc: Question = { id: 'c', kind: 'choice', prompt: '', options: ['a', 'b'], answer: 1 };
  it('applies relative tolerance', () => {
    expect(grade(num, '2.07')).toBe(true);
    expect(grade(num, '2.2')).toBe(false);
    expect(grade(num, '')).toBe(false);
  });
  it('grades choices by index', () => {
    expect(grade(mc, '1')).toBe(true);
    expect(grade(mc, '0')).toBe(false);
    expect(grade(mc, undefined)).toBe(false);
  });
  it('scores as a fraction', () => expect(score([num, mc], { n: '2.07', c: '0' })).toBe(0.5));
});

describe('spaced review', () => {
  it('draws from one and three teaching modules back, skipping checkpoints', () => {
    expect(spacedSources('tour')).toEqual([]);
    expect(spacedSources('prereq')).toEqual(['tour']);
    // josephson (5) comes after checkpoint A; one back is 4, three back is 2.
    expect(spacedSources('josephson')).toEqual(['electrodynamics', 'london']);
  });
  it('takes two from one back and one from three back, only spaced items', () => {
    const mk = (p: string, k: number, spaced = true): Question[] =>
      Array.from({ length: k }, (_, i) => ({ id: `${p}${i}`, kind: 'choice', prompt: '', options: ['x'], answer: 0, spaced }));
    const picks = pickSpaced([[...mk('a', 5), ...mk('na', 5, false)], mk('b', 5)], rng(1));
    expect(picks.filter((q) => q.id.startsWith('a'))).toHaveLength(2);
    expect(picks.filter((q) => q.id.startsWith('b'))).toHaveLength(1);
    expect(picks.some((q) => q.id.startsWith('na'))).toBe(false);
    expect(pickSpaced([mk('a', 1)], rng(2))).toHaveLength(1);
  });
});

describe('progress', () => {
  it('survives junk in storage', () => {
    expect(parse('not json')).toEqual(empty());
    expect(parse('{"v":2}')).toEqual(empty());
    expect(parse(null)).toEqual(empty());
  });
  it('treats the 80% mark as advisory status only', () => {
    expect(status(undefined).state).toBe('new');
    expect(status({ steps: { notes: true } }).state).toBe('started');
    expect(status({ quiz: { best: 0.8, last: 0.8, attempts: 1, at: '' } }).state).toBe('met');
    expect(status({ quiz: { best: 0.79, last: 0.79, attempts: 1, at: '' } }).state).toBe('started');
  });
  it('suggests the first written module below the mark', () => {
    const p: Progress = { v: 1, modules: { tour: { quiz: { best: 0.9, last: 0.9, attempts: 1, at: '' } } } };
    expect(suggestedNext(p, ['tour', 'london'])).toBe('london');
    expect(suggestedNext(p, ['tour'])).toBeNull();
    expect(suggestedNext(empty(), ['london', 'tour'])).toBe('tour');
  });
});

describe('question banks', () => {
  it('belong to real modules and have unique ids', () => {
    for (const [id, bank] of Object.entries(BANKS)) {
      expect(SYLLABUS.some((m) => m.id === id)).toBe(true);
      const ids = [...bank!.pretest, ...bank!.checks, ...bank!.quiz].map((q) => q.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
  it('have valid answers and render their TeX', () => {
    for (const bank of Object.values(BANKS)) {
      for (const q of [...bank!.pretest, ...bank!.checks, ...bank!.quiz]) {
        if (q.kind === 'choice') expect(q.answer).toBeLessThan(q.options.length);
        else expect(q.tol).toBeGreaterThan(0);
        expect(() => renderQuestion(q)).not.toThrow();
      }
    }
  });
  it('tex renders inline and display math and keeps escaped dollars', () => {
    expect(tex('a $x$ b')).toContain('katex');
    expect(tex('$$x$$')).toContain('katex-display');
    expect(tex('costs \\$5')).toBe('costs $5');
  });
});
