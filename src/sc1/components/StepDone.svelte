<script lang="ts">
  // "Mark this step done" for steps nothing else can tick on its own (notes,
  // worked examples, the lab). Advisory only: it changes a tick, never access.
  import { onMount } from 'svelte';
  import { setStep, subscribe } from '../lib/progress';
  import type { ModuleId, StepId } from '../lib/syllabus';

  let { module, step }: { module: ModuleId; step: StepId } = $props();
  let done = $state(false);

  onMount(() => subscribe((p) => (done = Boolean(p.modules[module]?.steps?.[step]))));
</script>

<p class="step-done">
  <button class="sc1-pill" class:is-on={done} aria-pressed={done} onclick={() => setStep(module, step, !done)}>
    {done ? 'Done' : 'Mark this step done'}
  </button>
</p>

<style>
  .step-done { margin: 2rem 0 0; }
</style>
