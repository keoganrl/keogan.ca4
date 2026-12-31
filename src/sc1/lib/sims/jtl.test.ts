import { describe, expect, it } from 'vitest';
import { simulateJtl, tauPs } from './jtl';

describe('simulateJtl', () => {
  it('carries exactly one flux quantum down a well-biased line', () => {
    const r = simulateJtl({ bias: 0.7, betaL: 1, betaC: 1 });
    expect(r.outcome).toBe('delivered');
    expect(r.running).toBe(false);
    for (const q of r.quanta) expect(q).toBeCloseTo(1, 2);
    // Each junction switches after the one before it.
    for (let k = 1; k < r.n; k++) expect(r.switchedAt[k]!).toBeGreaterThan(r.switchedAt[k - 1]!);
    expect(r.delayPerStage).toBeGreaterThan(0);
  });

  it('is faster at higher bias', () => {
    const slow = simulateJtl({ bias: 0.5, betaL: 1, betaC: 1 }).delayPerStage!;
    const fast = simulateJtl({ bias: 0.85, betaL: 1, betaC: 1 }).delayPerStage!;
    expect(fast).toBeLessThan(slow);
  });

  it('stalls with no bias', () => {
    const r = simulateJtl({ bias: 0, betaL: 1, betaC: 1 });
    expect(r.outcome).toBe('stalled');
    expect(r.switchedAt[r.n - 1]).toBeNull();
  });

  it('misbehaves when the junctions are underdamped', () => {
    const r = simulateJtl({ bias: 0.7, betaL: 1, betaC: 8 });
    expect(['extra', 'latched']).toContain(r.outcome);
    expect(r.arrived).toBe(false);
  });

  it('stalls when the coupling inductors are too large for the bias', () => {
    expect(simulateJtl({ bias: 0.3, betaL: 4, betaC: 1 }).outcome).toBe('stalled');
  });

  it('runs on its own above the critical current', () => {
    expect(simulateJtl({ bias: 1.05, betaL: 1, betaC: 1 }).running).toBe(true);
  });

  it('converts time units for a 0.5 mV junction', () => {
    expect(tauPs()).toBeCloseTo(0.658, 3);
  });
});
