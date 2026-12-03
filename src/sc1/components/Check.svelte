<script lang="ts">
  // An inline check question inside the notes. Answer, see why, move on.
  import { onMount } from 'svelte';
  import QuestionItem from './QuestionItem.svelte';
  import { load, recordAnswer } from '../lib/progress';
  import type { Question } from '../lib/questions';
  import type { ModuleId } from '../lib/syllabus';

  let { module, q, label = 'Check' }: { module: ModuleId; q: Question; label?: string } = $props();
  let value = $state('');
  let revealed = $state(false);

  onMount(() => {
    const saved = load().modules[module]?.answers?.[q.id];
    if (saved != null) {
      value = saved;
      revealed = true;
    }
  });

  function check() {
    revealed = true;
    recordAnswer(module, q.id, value);
  }
</script>

<aside class="check sc1-box">
  <p class="sc1-kicker">{label}</p>
  <QuestionItem {q} bind:value {revealed} disabled={revealed} name={q.id} />
  <div class="actions">
    {#if !revealed}
      <button class="sc1-pill" onclick={check} disabled={value === ''}>Check</button>
      <button class="sc1-pill quiet" onclick={() => (revealed = true)}>Show answer</button>
    {:else}
      <button class="sc1-pill quiet" onclick={() => { revealed = false; value = ''; }}>Try again</button>
    {/if}
  </div>
</aside>

<style>
  .check { margin: 1.75rem 0; }
  .actions { display: flex; gap: 0.5rem; margin-top: 1rem; }
</style>
