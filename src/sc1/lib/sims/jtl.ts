// A Josephson transmission line, solved numerically: a chain of RCSJ junctions
// joined by inductors, each fed the same bias current, with one flux quantum
// pushed in at the left end.
//
// Units are the usual normalized ones (Module 6 derives them). Currents are in
// units of Ic, time in units of 1/ω_c with ω_c = 2π Ic R / Φ0, and the voltage
// across junction k is v_k = dφ_k/dτ in units of Ic R. Each node obeys
//
//   β_c φ_k'' + φ_k' + sin φ_k = i_b + (φ_{k-1} − φ_k)/β_L + (φ_{k+1} − φ_k)/β_L
//
// with β_c = 2π Ic R² C / Φ0 and β_L = 2π L Ic / Φ0. The input is a source
// whose phase steps smoothly up by 2π, coupled into node 0 through the same
// inductor: that delivers one flux quantum, which is what an upstream SFQ gate
// does. Once it has, the coupling fades out, so the input can't act as a DC
// path to ground afterwards (a real upstream gate isn't one, and it would
// otherwise hide latch-up). Both ends are then open. Integration is RK4.

export interface JtlParams {
  /** Bias current per junction, in units of Ic. */
  bias: number;
  /** β_L of each coupling inductor. */
  betaL: number;
  /** Stewart-McCumber parameter of each junction. */
  betaC: number;
  junctions?: number;
  /** Normalized time to simulate. */
  duration?: number;
  dt?: number;
  /** Keep every n-th step in the output. */
  every?: number;
}

/**
 * delivered: every junction slipped exactly once and the line came back to rest.
 * stalled:   the fluxon stopped part way (or never got in).
 * extra:     some junction slipped more than once, so the line put out extra pulses.
 * latched:   a junction is still running at the end: the line is stuck in the voltage state.
 */
export type JtlOutcome = 'delivered' | 'stalled' | 'extra' | 'latched';

export interface JtlResult {
  n: number;
  t: Float64Array;
  /** phase[k][frame] */
  phase: Float64Array[];
  /** voltage[k][frame], normalized (units of Ic R) */
  voltage: Float64Array[];
  /** First time each junction's phase passed π, or null if it never did. */
  switchedAt: (number | null)[];
  /** ∫v dτ / 2π for each junction: flux quanta that crossed it. */
  quanta: number[];
  outcome: JtlOutcome;
  /** outcome === 'delivered' */
  arrived: boolean;
  /** Some junction was still in the voltage state at the end (latched up). */
  running: boolean;
  /** Mean time between neighbouring switches, away from the ends; null if it didn't travel. */
  delayPerStage: number | null;
}

/** Source phase offset: a smooth 0 -> 2π step starting at t0 and lasting `rise`. */
function sourceStep(t: number, t0 = 2, rise = 4): number {
  if (t <= t0) return 0;
  if (t >= t0 + rise) return 2 * Math.PI;
  const x = (t - t0) / rise;
  return 2 * Math.PI * (x - Math.sin(2 * Math.PI * x) / (2 * Math.PI));
}

/** Strength of the input coupling: 1 while injecting, fading to 0 between t1 and t2. */
function coupling(t: number, t1 = 14, t2 = 20): number {
  if (t <= t1) return 1;
  if (t >= t2) return 0;
  return 0.5 * (1 + Math.cos((Math.PI * (t - t1)) / (t2 - t1)));
}

export function simulateJtl(params: JtlParams): JtlResult {
  const { bias, betaL, betaC } = params;
  const n = params.junctions ?? 10;
  const duration = params.duration ?? 160;
  const dt = params.dt ?? 0.02;
  const every = params.every ?? 5;

  // Bias alone tilts every junction to the same static phase, and the source
  // sits at that phase too, so no current flows anywhere until the input step.
  // Above Ic there is no static phase and the line simply runs.
  const rest = Math.asin(Math.min(1, Math.max(-1, bias)));
  const phi = new Float64Array(n).fill(rest);
  const vel = new Float64Array(n);

  const f = new Float64Array(n);
  /** Net current into each node from bias, junction and inductors (not R or C). */
  function force(p: ArrayLike<number>, t: number): Float64Array {
    for (let k = 0; k < n; k++) {
      let c = bias - Math.sin(p[k]);
      if (k > 0) c += (p[k - 1] - p[k]) / betaL;
      else c += (coupling(t) * (rest + sourceStep(t) - p[k])) / betaL;
      if (k < n - 1) c += (p[k + 1] - p[k]) / betaL;
      f[k] = c;
    }
    return f;
  }

  // State derivative: φ' = v, β_c v' = F(φ) − v.
  function deriv(p: Float64Array, v: Float64Array, t: number, dp: Float64Array, dv: Float64Array) {
    force(p, t);
    for (let k = 0; k < n; k++) {
      dp[k] = v[k];
      dv[k] = (f[k] - v[k]) / betaC;
    }
  }

  const steps = Math.ceil(duration / dt);
  const frames = Math.floor(steps / every) + 1;
  const t = new Float64Array(frames);
  const phase = Array.from({ length: n }, () => new Float64Array(frames));
  const voltage = Array.from({ length: n }, () => new Float64Array(frames));
  const switchedAt: (number | null)[] = new Array(n).fill(null);
  const area = new Float64Array(n);

  const k1p = new Float64Array(n), k1v = new Float64Array(n);
  const k2p = new Float64Array(n), k2v = new Float64Array(n);
  const k3p = new Float64Array(n), k3v = new Float64Array(n);
  const k4p = new Float64Array(n), k4v = new Float64Array(n);
  const tp = new Float64Array(n), tv = new Float64Array(n);
  const start = Float64Array.from(phi);

  const record = (frame: number, time: number) => {
    t[frame] = time;
    for (let k = 0; k < n; k++) {
      phase[k][frame] = phi[k];
      voltage[k][frame] = vel[k];
    }
  };
  record(0, 0);

  let time = 0;
  for (let s = 1; s <= steps; s++) {
    deriv(phi, vel, time, k1p, k1v);
    for (let k = 0; k < n; k++) { tp[k] = phi[k] + 0.5 * dt * k1p[k]; tv[k] = vel[k] + 0.5 * dt * k1v[k]; }
    deriv(tp, tv, time + 0.5 * dt, k2p, k2v);
    for (let k = 0; k < n; k++) { tp[k] = phi[k] + 0.5 * dt * k2p[k]; tv[k] = vel[k] + 0.5 * dt * k2v[k]; }
    deriv(tp, tv, time + 0.5 * dt, k3p, k3v);
    for (let k = 0; k < n; k++) { tp[k] = phi[k] + dt * k3p[k]; tv[k] = vel[k] + dt * k3v[k]; }
    deriv(tp, tv, time + dt, k4p, k4v);
    for (let k = 0; k < n; k++) {
      const prev = phi[k];
      phi[k] += (dt / 6) * (k1p[k] + 2 * k2p[k] + 2 * k3p[k] + k4p[k]);
      vel[k] += (dt / 6) * (k1v[k] + 2 * k2v[k] + 2 * k3v[k] + k4v[k]);
      area[k] += phi[k] - prev;
      if (switchedAt[k] === null && phi[k] - start[k] >= Math.PI) switchedAt[k] = time + dt;
    }
    time += dt;
    if (s % every === 0) record(s / every, time);
  }

  // Latched if any junction's phase is still advancing at the end: mean
  // voltage over the last stretch, not mean |v|, so the ringing an underdamped
  // junction does at rest doesn't count as running.
  const tail = Math.max(1, Math.floor(20 / (dt * every)));
  let running = false;
  for (let k = 0; k < n; k++) {
    const dphi = phase[k][frames - 1] - phase[k][frames - 1 - tail];
    if (dphi / (t[frames - 1] - t[frames - 1 - tail]) > 0.02) running = true;
  }

  const quanta = Array.from(area, (a) => a / (2 * Math.PI));
  const whole = quanta.map(Math.round);
  const outcome: JtlOutcome = running
    ? 'latched'
    : whole.every((q) => q === 1)
      ? 'delivered'
      : whole.some((q) => q > 1)
        ? 'extra'
        : 'stalled';
  const arrived = outcome === 'delivered';

  let delayPerStage: number | null = null;
  const lo = Math.min(2, n - 1), hi = Math.max(lo, n - 3);
  if (switchedAt[lo] !== null && switchedAt[hi] !== null && hi > lo) {
    delayPerStage = ((switchedAt[hi] as number) - (switchedAt[lo] as number)) / (hi - lo);
  }

  return { n, t, phase, voltage, switchedAt, quanta, outcome, arrived, running, delayPerStage };
}

/** Φ0 in Wb. */
export const PHI0 = 2.067833848e-15;

/** The real time of one normalized unit, in ps, for a junction with IcR = vc (volts). */
export function tauPs(vc = 0.5e-3): number {
  return (PHI0 / (2 * Math.PI * vc)) * 1e12;
}
