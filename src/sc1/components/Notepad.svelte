<script lang="ts">
  // A free-text box that saves to this browser as you type.
  import { onMount } from 'svelte';
  import { load, recordNote } from '../lib/progress';
  import type { ModuleId } from '../lib/syllabus';

  let { module, id, label, rows = 6, placeholder = '' }:
    { module: ModuleId; id: string; label: string; rows?: number; placeholder?: string } = $props();
  let text = $state('');
  let saved = $state<'idle' | 'saved'>('idle');
  let timer: ReturnType<typeof setTimeout> | undefined;

  onMount(() => {
    text = load().modules[module]?.notes?.[id] ?? '';
  });

  function onInput() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      recordNote(module, id, text);
      saved = 'saved';
    }, 400);
  }
</script>

<div class="notepad">
  <label for={`note-${id}`}>{label}</label>
  <textarea id={`note-${id}`} {rows} {placeholder} bind:value={text} oninput={onInput}></textarea>
  <p class="status" aria-live="polite">{saved === 'saved' ? 'Saved in this browser.' : ' '}</p>
</div>

<style>
  .notepad { display: flex; flex-direction: column; gap: 0.5rem; margin: 1.25rem 0; }
  label { font-size: 0.85rem; color: var(--faint); }
  textarea {
    font: inherit;
    font-size: 1rem;
    line-height: 1.6;
    color: var(--ink);
    background: none;
    border: 1px solid var(--rule);
    border-radius: var(--radius-sm);
    corner-shape: var(--corner);
    padding: 0.75rem 0.85rem;
    resize: vertical;
    outline: none;
    transition: border-color 0.15s;
  }
  textarea:focus { border-color: var(--ink); }
  .status { font-size: 0.8rem; color: var(--faint); margin: 0; min-height: 1.2em; }
</style>
