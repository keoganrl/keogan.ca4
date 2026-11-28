<script lang="ts">
  // Self-marking for an open-book problem, after reading the solution.
  import { onMount } from 'svelte';
  import { recordProblem, subscribe, type SelfMark } from '../lib/progress';
  import type { ModuleId } from '../lib/syllabus';

  let { module, id }: { module: ModuleId; id: string } = $props();
  let mark = $state<SelfMark | null>(null);
  const options: { v: SelfMark; label: string }[] = [
    { v: 'got', label: 'Got it' },
    { v: 'partly', label: 'Partly' },
    { v: 'missed', label: 'Missed it' },
  ];
  onMount(() => subscribe((p) => (mark = p.modules[module]?.problems?.[id] ?? null)));
</script>

<div class="selfmark" role="group" aria-label="How did it go?">
  <span class="label">How did it go?</span>
  {#each options as o (o.v)}
    <button class="sc1-pill" class:is-on={mark === o.v} aria-pressed={mark === o.v} onclick={() => recordProblem(module, id, o.v)}>
      {o.label}
    </button>
  {/each}
</div>

<style>
  .selfmark { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; margin-top: 1rem; }
  .label { font-size: 0.85rem; color: var(--faint); margin-right: 0.25rem; }
</style>
