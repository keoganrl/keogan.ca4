<script lang="ts">
  // The module quiz, and the pre-test (same machinery, never scored against you).
  //
  // quiz:    this module's questions plus spaced review drawn fresh each attempt
  //          from one and three modules back. Scored; the best score is kept.
  //          80% is shown as a suggestion. Nothing is locked either way.
  // pretest: three guesses before the notes. Answers are shown straight after,
  //          because the point is the retrieval attempt, not the mark.
  import { onMount } from 'svelte';
  import QuestionItem from './QuestionItem.svelte';
  import { load, recordAnswer, recordQuiz, setStep } from '../lib/progress';
  import { pickSpaced, rng, score, grade, type Question } from '../lib/questions';
  import { SUGGESTED_PASS, type ModuleId } from '../lib/syllabus';

  interface SpacedPool { from: string; questions: Question[] }

  let {
    module,
    questions,
    spaced = [],
    mode = 'quiz',
    next = null,
  }: {
    module: ModuleId;
    questions: Question[];
    /** [one back, three back], already rendered. */
    spaced?: SpacedPool[];
    mode?: 'quiz' | 'pretest';
    /** Where to suggest going after a good score: { href, title }. */
    next?: { href: string; label: string } | null;
  } = $props();

  // Spaced picks happen in the browser, so each attempt can draw differently.
  // The server render shows only the module's own questions.
  let review = $state<(Question & { from: string })[]>([]);
  // Every shown question needs a key here before it renders: a bound prop with
  // a fallback can't be bound to undefined (Svelte's props_invalid_value).
  const blank = (qs: Question[]) => Object.fromEntries(qs.map((q) => [q.id, ''])) as Record<string, string>;
  let values = $state<Record<string, string>>(blank(questions));
  let submitted = $state(false);
  let best = $state<number | null>(null);
  let attempt = $state(0);

  const all = $derived([...questions, ...review]);
  const kicker = $derived(
    [
      `Closed book. ${questions.length} questions${review.length ? ` plus ${review.length} review` : ''}`,
      best !== null ? `best so far ${Math.round(best * 100)}%` : '',
    ].filter(Boolean).join(' · '),
  );
  const result = $derived(score(all, values));
  const answered = $derived(all.filter((q) => (values[q.id] ?? '') !== '').length);

  function draw() {
    const rand = rng(Date.now() ^ (attempt * 2654435761));
    const picked = pickSpaced(spaced.map((p) => p.questions), rand);
    const fromOf = new Map(spaced.flatMap((p) => p.questions.map((q) => [q.id, p.from] as const)));
    values = { ...blank(questions), ...blank(picked) };
    review = picked.map((q) => ({ ...q, from: fromOf.get(q.id) ?? '' }));
  }

  onMount(() => {
    const m = load().modules[module];
    if (mode === 'pretest') {
      const saved = m?.answers ?? {};
      const restored = blank(questions);
      for (const q of questions) if (saved[q.id] != null) restored[q.id] = saved[q.id];
      values = restored;
      submitted = questions.every((q) => saved[q.id] != null);
    } else {
      best = m?.quiz?.best ?? null;
      draw();
    }
  });

  function submit() {
    submitted = true;
    if (mode === 'pretest') {
      for (const q of questions) recordAnswer(module, q.id, values[q.id] ?? '');
      setStep(module, 'objectives', true);
    } else {
      recordQuiz(module, result);
      best = Math.max(best ?? 0, result);
    }
    requestAnimationFrame(() => document.getElementById(`${module}-${mode}-result`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  }

  function retry() {
    attempt++;
    values = blank(questions);
    submitted = false;
    if (mode === 'quiz') draw();
  }
</script>

<div class="quiz sc1-box" data-mode={mode}>
  {#if mode === 'quiz'}
    <p class="sc1-kicker">{kicker}</p>
  {:else}
    <p class="sc1-kicker">Guess. It isn't marked.</p>
  {/if}

  <ol class="items">
    {#each all as q, i (q.id + attempt)}
      <li>
        {#if 'from' in q && q.from}<p class="review">Review from {q.from}</p>{/if}
        <QuestionItem {q} bind:value={values[q.id]} revealed={submitted} disabled={submitted} name={`${mode}-${q.id}-${attempt}`} />
      </li>
    {/each}
  </ol>

  <div class="foot" id={`${module}-${mode}-result`}>
    {#if !submitted}
      <button class="sc1-pill" onclick={submit} disabled={answered === 0}>
        {mode === 'pretest' ? 'Show the answers' : 'Mark my quiz'}
      </button>
      {#if mode === 'quiz'}<span class="count">{answered} of {all.length} answered</span>{/if}
    {:else if mode === 'pretest'}
      <p class="result">That's the pre-test. Keep your guesses in mind as you read: the notes come back to all three.</p>
      <button class="sc1-pill quiet" onclick={retry}>Clear my guesses</button>
    {:else}
      <p class="result">
        <strong>{all.filter((q) => grade(q, values[q.id])).length} of {all.length}</strong> ({Math.round(result * 100)}%).
        {#if result >= SUGGESTED_PASS - 1e-9}
          That clears the suggested {Math.round(SUGGESTED_PASS * 100)}%.{#if next} <a href={next.href}>{next.label}</a> is a good next step.{/if}
        {:else}
          The suggestion is {Math.round(SUGGESTED_PASS * 100)}% before moving on, so it's worth going back over the questions you missed. Nothing is locked, though: carry on whenever you like.
        {/if}
      </p>
      <button class="sc1-pill quiet" onclick={retry}>Try a fresh attempt</button>
    {/if}
  </div>
</div>

<style>
  .items { list-style: none; margin: 0; padding: 0; counter-reset: q; }
  .items > li { counter-increment: q; padding: 1.25rem 0; border-top: 1px solid var(--hairline); position: relative; }
  .items > li:first-child { border-top: 0; padding-top: 0.5rem; }
  .review { margin: 0 0 0.4rem; font-size: 0.8rem; color: var(--faint); }
  .foot { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; padding-top: 1.25rem; border-top: 1px solid var(--hairline); }
  .count { font-size: 0.85rem; color: var(--faint); }
  .result { margin: 0; color: var(--ink); line-height: 1.6; flex-basis: 100%; }
  .result a { color: inherit; text-decoration: underline; text-decoration-color: var(--rule); text-underline-offset: 0.24em; }
</style>
