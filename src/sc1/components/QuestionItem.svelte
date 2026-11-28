<script lang="ts" module>
  export function formatAnswer(n: number): string {
    if (n === 0) return '0';
    const a = Math.abs(n);
    if (a >= 1e-3 && a < 1e5) return String(Number(n.toPrecision(4)));
    return n.toExponential(3).replace(/e([+-]?)(\d+)/, (_, s, d) => ` × 10${toSup((s === '-' ? '-' : '') + d)}`);
  }
  function toSup(s: string) {
    const m: Record<string, string> = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
    return s.split('').map((c) => m[c] ?? c).join('');
  }
</script>

<script lang="ts">
  // One question's input: a list of options, or a number box. Text arrives as
  // pre-rendered HTML (TeX done at build time), so it goes in with {@html}.
  import type { Question } from '../lib/questions';
  import { grade } from '../lib/questions';

  let {
    q,
    value = $bindable(''),
    revealed = false,
    disabled = false,
    name,
  }: { q: Question; value?: string; revealed?: boolean; disabled?: boolean; name: string } = $props();

  const correct = $derived(revealed && grade(q, value));
</script>

<div class="q" class:revealed>
  <div class="prompt">{@html q.prompt}</div>

  {#if q.kind === 'choice'}
    <div class="options" role="radiogroup">
      {#each q.options as opt, i}
        <label
          class="opt"
          class:picked={value === String(i)}
          class:right={revealed && i === q.answer}
          class:wrong={revealed && value === String(i) && i !== q.answer}
        >
          <input type="radio" {name} value={String(i)} bind:group={value} {disabled} />
          <span class="mark" aria-hidden="true"></span>
          <span class="text">{@html opt}</span>
        </label>
      {/each}
    </div>
  {:else}
    <div class="number">
      <input
        type="text"
        inputmode="decimal"
        autocomplete="off"
        spellcheck="false"
        aria-label="Your answer"
        placeholder="Your answer"
        bind:value
        {disabled}
      />
      {#if q.unit}<span class="unit">{@html q.unit}</span>{/if}
    </div>
  {/if}

  {#if revealed}
    <div class="feedback" aria-live="polite">
      <p class="verdict">
        {#if correct}Right.{:else if value === ''}No answer.{:else}Not quite.{/if}
        {#if q.kind === 'number'}
          The answer is <span class="ans">{formatAnswer(q.answer)}</span>{#if q.unit}&nbsp;{@html q.unit}{/if}.
        {/if}
      </p>
      {#if q.explain}<div class="explain">{@html q.explain}</div>{/if}
    </div>
  {/if}
</div>



<style>
  .q { margin: 0; }
  .prompt { color: var(--ink); line-height: 1.65; }
  .prompt :global(p) { margin: 0 0 0.75rem; }
  .options { display: flex; flex-direction: column; gap: 0.4rem; margin-top: 0.75rem; }
  .opt {
    position: relative;
    display: flex;
    align-items: baseline;
    gap: 0.75rem;
    padding: 0.55rem 0.85rem;
    border: 1px solid var(--hairline);
    border-radius: var(--radius-sm);
    corner-shape: var(--corner);
    cursor: pointer;
    color: var(--ink-soft);
    line-height: 1.5;
    transition: border-color 0.15s;
  }
  .opt input { position: absolute; opacity: 0; pointer-events: none; }
  .mark {
    width: 0.7rem;
    height: 0.7rem;
    border-radius: 50%;
    border: 1px solid var(--whisper);
    flex-shrink: 0;
    transform: translateY(0.05rem);
  }
  .opt.picked { border-color: var(--ink); color: var(--ink); }
  .opt.picked .mark { background: var(--ink); border-color: var(--ink); }
  .opt:has(input:focus-visible) { outline: 2px solid var(--ink); outline-offset: 2px; }
  .revealed .opt { cursor: default; }
  .opt.right { border-color: var(--ink); }
  .opt.right::after { content: 'answer'; margin-left: auto; font-size: 0.75rem; color: var(--faint); padding-left: 0.5rem; }
  .opt.wrong { border-style: dashed; border-color: var(--faint); }
  .opt.wrong .text { text-decoration: line-through; text-decoration-color: var(--faint); }

  .number { display: flex; align-items: baseline; gap: 0.6rem; margin-top: 0.75rem; }
  .number input {
    font: inherit;
    font-size: 1rem;
    width: 9rem;
    background: none;
    border: none;
    border-bottom: 1px solid var(--rule);
    border-radius: 0;
    padding: 0.25rem 0;
    color: var(--ink);
    outline: none;
  }
  .number input:focus { border-bottom-color: var(--ink); }
  .unit { color: var(--muted); }

  .feedback { margin-top: 0.85rem; padding-left: 0.9rem; border-left: 2px solid var(--rule); }
  .verdict { margin: 0 0 0.35rem; color: var(--ink); font-size: 0.95rem; }
  .explain { color: var(--ink-soft); font-size: 0.95rem; line-height: 1.6; }
  .explain :global(p) { margin: 0 0 0.5rem; }
  @media (hover: hover) and (pointer: fine) {
    .opt:not(.picked):hover { border-color: var(--rule); }
    .revealed .opt:not(.picked):not(.right):hover { border-color: var(--hairline); }
  }
</style>
