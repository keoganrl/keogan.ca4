<script lang="ts">
  // The seven steps of a module as a contents list, ticked from progress.
  import { onMount } from 'svelte';
  import { subscribe, status } from '../lib/progress';
  import { STEPS, SUGGESTED_PASS, type ModuleId } from '../lib/syllabus';

  let { module }: { module: ModuleId } = $props();
  let done = $state<Record<string, boolean>>({});
  let quizBest = $state<number | null>(null);

  onMount(() =>
    subscribe((p) => {
      const m = p.modules[module];
      done = { ...(m?.steps ?? {}) };
      quizBest = status(m).quizBest;
    }),
  );
</script>

<nav class="outline" aria-label="Steps in this module">
  <ol>
    {#each STEPS as s, i (s.id)}
      <li class:done={done[s.id]}>
        <a href={`#${s.id}`}>
          <span class="n">{i + 1}</span>
          <span class="t">{s.title}</span>
          {#if s.id === 'quiz' && quizBest !== null}
            <span class="score" class:met={quizBest >= SUGGESTED_PASS}>{Math.round(quizBest * 100)}%</span>
          {/if}
          {#if done[s.id]}<span class="tick" aria-label="done">✓</span>{/if}
        </a>
      </li>
    {/each}
  </ol>
</nav>

<style>
  .outline { margin: 0 0 3.5rem; }
  ol { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--hairline); }
  li { border-bottom: 1px solid var(--hairline); }
  a {
    display: flex;
    align-items: baseline;
    gap: 0.9rem;
    padding: 0.5rem 0;
    color: var(--ink-soft);
    text-decoration: none;
    font-size: 0.98rem;
  }
  .n { width: 1rem; color: var(--faint); font-size: 0.85rem; flex-shrink: 0; }
  .t { flex: 1; }
  .score { font-size: 0.8rem; color: var(--faint); }
  .score.met { color: var(--ink); }
  .tick { color: var(--ink); font-size: 0.9rem; }
  li.done .t { color: var(--muted); }
  @media (hover: hover) and (pointer: fine) {
    .t { transition: transform 1s ease; display: inline-block; }
    a:hover .t { transform: translateX(5px); transition: transform 0.27s ease; }
  }
</style>
