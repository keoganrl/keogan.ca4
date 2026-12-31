<script lang="ts">
  // Simulator: one flux quantum down a Josephson transmission line.
  // The physics is in ../lib/sims/jtl.ts; this file only draws it.
  import { onMount } from 'svelte';
  import { simulateJtl, tauPs, type JtlResult } from '../lib/sims/jtl';

  const N = 10;
  const PLAY_MS = 3200;

  let bias = $state(0.7);
  let betaL = $state(1);
  let betaC = $state(1);

  let result = $state.raw<JtlResult | null>(null);
  let frame = $state(0);
  let playing = $state(false);
  let reduceMotion = false;
  let raf = 0;

  // ---- geometry ----------------------------------------------------------
  const W = 400;
  const x0 = 62;
  const dx = 34;
  const xs = Array.from({ length: N }, (_, k) => x0 + k * dx);
  const railY = 34;
  const dialY = 110;
  const dialR = 11;

  function coil(xa: number, xb: number, y: number) {
    const span = xb - xa - 10;
    const w = span / 3;
    const r = w / 2;
    return `M ${xa} ${y} H ${xa + 5} a ${r} ${r} 0 0 1 ${w} 0 a ${r} ${r} 0 0 1 ${w} 0 a ${r} ${r} 0 0 1 ${w} 0 H ${xb}`;
  }

  // ---- traces ------------------------------------------------------------
  const TH = 212;
  const top = 8;
  const rowH = 18;
  const tx0 = 30;
  const tx1 = 394;

  const rest = $derived(Math.asin(Math.min(1, bias)));

  /** Last frame worth showing: a little after everything settles, or the whole run. */
  const lastFrame = $derived.by(() => {
    const r = result;
    if (!r) return 0;
    if (r.outcome === 'delivered') {
      const tEnd = Math.min(r.t[r.t.length - 1], (r.switchedAt[N - 1] ?? 0) + 25);
      let i = r.t.findIndex((t) => t >= tEnd);
      return i < 0 ? r.t.length - 1 : i;
    }
    return r.t.length - 1;
  });

  const tMax = $derived(result ? result.t[lastFrame] : 1);
  const gain = $derived.by(() => {
    if (!result) return 10;
    let m = 0;
    for (const v of result.voltage) for (let i = 0; i <= lastFrame; i++) m = Math.max(m, v[i]);
    return 15 / Math.max(1.2, m);
  });

  const paths = $derived.by(() => {
    const r = result;
    if (!r) return [] as string[];
    const step = Math.max(1, Math.floor(lastFrame / 500));
    return r.voltage.map((v, k) => {
      const base = top + (k + 1) * rowH;
      let d = '';
      for (let i = 0; i <= lastFrame; i += step) {
        const x = tx0 + ((tx1 - tx0) * r.t[i]) / tMax;
        const y = base - Math.max(-4, v[i] * gain);
        d += (i === 0 ? 'M' : 'L') + x.toFixed(1) + ' ' + y.toFixed(1);
      }
      return d;
    });
  });

  const playX = $derived(result ? tx0 + ((tx1 - tx0) * result.t[frame]) / tMax : tx0);

  // ---- per-junction state at the playhead ---------------------------------
  const phases = $derived(result ? result.phase.map((p) => p[frame]) : Array(N).fill(rest));
  const volts = $derived(result ? result.voltage.map((v) => v[frame]) : Array(N).fill(0));
  const slips = $derived(phases.map((p) => Math.floor((p - rest + Math.PI) / (2 * Math.PI))));

  // ---- readout -----------------------------------------------------------
  const done = $derived(Boolean(result) && frame >= lastFrame);
  const readout = $derived.by(() => {
    const r = result;
    if (!r) return '';
    const mid = Math.floor(N / 2);
    switch (r.outcome) {
      case 'delivered':
        return `Delivered. Every junction slipped by exactly 2π, so one flux quantum passed each one (∫V dt at junction ${mid + 1} = ${r.quanta[mid].toFixed(2)} Φ₀). That took about ${(r.delayPerStage! * tauPs()).toFixed(1)} ps per junction.`;
      case 'stalled': {
        const last = r.quanta.reduce((acc, q, k) => (q > 0.5 ? k + 1 : acc), 0);
        return last === 0
          ? 'Stalled. The flux quantum never got into the line: the first junction didn’t switch.'
          : `Stalled after junction ${last}. The next junction never got enough current to switch, so the flux quantum is stuck in the line.`;
      }
      case 'extra':
        return 'Extra pulses. Some junctions slipped more than once, so one flux quantum in became several out. That’s a logic error.';
      case 'latched':
        return 'Latched. The junctions never came back to rest: they keep slipping, so the line is stuck in the voltage state.';
    }
  });

  function run(animate = true) {
    cancelAnimationFrame(raf);
    result = simulateJtl({ bias, betaL, betaC, junctions: N });
    if (!animate || reduceMotion) {
      frame = lastFrame;
      playing = false;
      return;
    }
    frame = 0;
    playing = true;
    const start = performance.now();
    const tick = (now: number) => {
      // rAF's timestamp is the frame's start, which can be a little before
      // `start`; clamp so the first frame can't index at -1.
      const p = Math.max(0, Math.min(1, (now - start) / PLAY_MS));
      frame = Math.round(p * lastFrame);
      if (p < 1) raf = requestAnimationFrame(tick);
      else playing = false;
    };
    raf = requestAnimationFrame(tick);
  }

  function resetDefaults() {
    bias = 0.7;
    betaL = 1;
    betaC = 1;
    run();
  }

  onMount(() => {
    reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    return () => cancelAnimationFrame(raf);
  });

  const fmt = (x: number, d = 2) => x.toFixed(d);
</script>

<figure class="sim sc1-box" aria-label="Josephson transmission line simulator">
  <svg class="schematic" viewBox={`0 0 ${W} 140`} role="img" aria-label="A row of ten junctions joined by inductors, each with a dial showing its phase">
    <!-- input -->
    <text x="6" y={railY + 4} class="lbl">in</text>
    <path d={coil(20, xs[0], railY)} class="wire" />
    <!-- rail, inductors, output -->
    {#each xs.slice(0, -1) as x, k}
      <path d={coil(x, xs[k + 1], railY)} class="wire" />
    {/each}
    <path d={`M ${xs[N - 1]} ${railY} H ${W - 22}`} class="wire" />
    <text x={W - 18} y={railY + 4} class="lbl">out</text>

    {#each xs as x, k}
      <!-- bias feed -->
      <path d={`M ${x} 8 V ${railY - 6}`} class="bias" />
      <path d={`M ${x - 3} ${railY - 10} L ${x} ${railY - 5} L ${x + 3} ${railY - 10}`} class="bias" />
      <circle cx={x} cy={railY} r="1.6" class="dot" />
      <!-- junction to ground -->
      <path d={`M ${x} ${railY} V 50 M ${x} 64 V 72 M ${x - 6} 72 H ${x + 6} M ${x - 4} 75 H ${x + 4} M ${x - 2} 78 H ${x + 2}`} class="wire" />
      <rect x={x - 7} y="50" width="14" height="14" class="jj" style={`fill-opacity: ${Math.min(1, Math.abs(volts[k]) / 1.1) * 0.9}`} />
      <path d={`M ${x - 7} 50 L ${x + 7} 64 M ${x + 7} 50 L ${x - 7} 64`} class="wire" />
      <!-- phase dial: hangs straight down at φ = 0, one full turn per flux quantum -->
      <circle cx={x} cy={dialY} r={dialR} class="dial" />
      <line x1={x} y1={dialY} x2={x + dialR * Math.sin(phases[k])} y2={dialY + dialR * Math.cos(phases[k])} class="hand" />
      <circle cx={x + dialR * Math.sin(phases[k])} cy={dialY + dialR * Math.cos(phases[k])} r="2" class="bob" />
      <text x={x} y="138" class="count">{slips[k]}</text>
    {/each}
    <text x="6" y="22" class="lbl small">I<tspan class="sub" dy="2">b</tspan></text>
    <text x="6" y={dialY + 4} class="lbl small">φ</text>
    <text x="6" y="138" class="lbl small">Φ₀</text>
  </svg>

  <svg class="traces" viewBox={`0 0 ${W} ${TH}`} role="img" aria-label="Voltage across each junction over time">
    {#each xs as _, k}
      <line x1={tx0} x2={tx1} y1={top + (k + 1) * rowH} y2={top + (k + 1) * rowH} class="base" />
      <text x="2" y={top + (k + 1) * rowH - 2} class="lbl small">J{k + 1}</text>
    {/each}
    {#if result}
      <defs>
        <clipPath id="jtl-reveal"><rect x="0" y="0" width={playX} height={TH} /></clipPath>
      </defs>
      <g clip-path="url(#jtl-reveal)">
        {#each paths as d}<path {d} class="trace" />{/each}
      </g>
      <line x1={playX} x2={playX} y1={top} y2={top + N * rowH + 2} class="playhead" />
      <text x={tx1} y={TH - 2} class="lbl small end">{(tMax * tauPs()).toFixed(0)} ps</text>
      <text x={tx0} y={TH - 2} class="lbl small">0</text>
    {:else}
      <text x={(tx0 + tx1) / 2} y={top + 5.5 * rowH} class="hint">Press Send to push one flux quantum in from the left.</text>
    {/if}
    <text x={(tx0 + tx1) / 2} y={TH - 2} class="lbl small mid">time · voltage across each junction</text>
  </svg>

  <p class="readout" aria-live="polite">{done ? readout : result ? 'Running…' : ' '}</p>

  <div class="controls">
    <label for="jtl-bias">Bias current, <i>I</i><sub>b</sub> / <i>I</i><sub>c</sub></label>
    <input id="jtl-bias" type="range" min="0" max="1.05" step="0.01" bind:value={bias} onchange={() => run()} />
    <output for="jtl-bias">{fmt(bias)}</output>

    <label for="jtl-bl">Coupling inductance, <i>β</i><sub>L</sub></label>
    <input id="jtl-bl" type="range" min="0.5" max="6" step="0.1" bind:value={betaL} onchange={() => run()} />
    <output for="jtl-bl">{fmt(betaL, 1)}</output>

    <label for="jtl-bc">Junction capacitance, <i>β</i><sub>c</sub></label>
    <input id="jtl-bc" type="range" min="0.3" max="8" step="0.1" bind:value={betaC} onchange={() => run()} />
    <output for="jtl-bc">{fmt(betaC, 1)}</output>
  </div>

  <div class="buttons">
    <button class="sc1-pill is-on" onclick={() => run()} disabled={playing}>Send a flux quantum</button>
    <button class="sc1-pill quiet" onclick={resetDefaults}>Reset values</button>
  </div>
  <figcaption>
    Each dial is one junction's phase φ: it hangs straight down at rest and turns once for every flux quantum that passes.
    The number under it counts those turns. Times assume a typical shunted niobium junction, <i>I</i><sub>c</sub><i>R</i> = 0.5 mV.
  </figcaption>
</figure>

<style>
  .sim { margin: 2rem 0; }
  svg { display: block; width: 100%; height: auto; overflow: visible; }
  .schematic { margin-bottom: 0.5rem; }
  .wire { fill: none; stroke: var(--ink); stroke-width: 1.2; stroke-linecap: round; stroke-linejoin: round; }
  .bias { fill: none; stroke: var(--whisper); stroke-width: 1; stroke-linecap: round; stroke-linejoin: round; }
  .dot { fill: var(--ink); }
  .jj { fill: var(--ink); stroke: var(--ink); stroke-width: 1.2; }
  .dial { fill: none; stroke: var(--rule); stroke-width: 1; }
  .hand { stroke: var(--ink); stroke-width: 1.4; stroke-linecap: round; }
  .bob { fill: var(--ink); }
  .count { font-size: 10px; fill: var(--faint); text-anchor: middle; font-family: inherit; }
  .lbl { font-size: 11px; fill: var(--faint); font-family: inherit; }
  .lbl.small { font-size: 9.5px; }
  .lbl.end { text-anchor: end; }
  .lbl.mid { text-anchor: middle; }
  .sub { font-size: 7px; }
  .base { stroke: var(--hairline); stroke-width: 1; }
  .trace { fill: none; stroke: var(--ink); stroke-width: 1.2; stroke-linejoin: round; }
  .playhead { stroke: var(--whisper); stroke-width: 1; stroke-dasharray: 2 3; }
  .hint { font-size: 11px; fill: var(--faint); text-anchor: middle; font-family: inherit; }

  .readout { min-height: 3.2em; margin: 0.75rem 0 1rem; font-size: 0.95rem; line-height: 1.6; color: var(--ink); }

  .controls {
    display: grid;
    grid-template-columns: 1fr auto;
    column-gap: 1rem;
    row-gap: 0.2rem;
    align-items: center;
  }
  .controls label { grid-column: 1 / -1; font-size: 0.85rem; color: var(--muted); margin-top: 0.6rem; }
  .controls input { grid-column: 1; width: 100%; margin: 0; }
  .controls output { grid-column: 2; font-variant-numeric: tabular-nums; font-size: 0.95rem; color: var(--ink); min-width: 2.5rem; text-align: right; }

  .buttons { display: flex; flex-wrap: wrap; gap: 0.5rem; margin: 1.25rem 0 1rem; }
  figcaption { font-size: 0.85rem; line-height: 1.55; color: var(--faint); }

  @media (min-width: 768px) {
    .controls { grid-template-columns: 15rem 1fr 3rem; row-gap: 0.6rem; }
    .controls label { grid-column: 1; margin-top: 0; }
    .controls input { grid-column: 2; }
    .controls output { grid-column: 3; }
  }
</style>
