<script lang="ts">
  // Small trophy chip next to a record display: "#14 · Week". Click opens the full list.
  import RankPanel from './RankPanel.svelte';
  import { myRank, rankTick } from '../lib/ranks.svelte';
  import { settings } from '../lib/state.svelte';
  import type { BoardId } from '../games/ranks';
  let { board }: { board: BoardId } = $props();
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  let rank = $state<number | null>(null);
  let open = $state(false);
  $effect(() => {
    void rankTick.n;
    const b = board;
    myRank(b, 'week').then((r) => { if (b === board) rank = r?.rank ?? null; });
  });
</script>

<button class="rb" onclick={() => (open = true)} aria-haspopup="dialog" title={L('Rangliste', 'Leaderboard')}>
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4h10v5a5 5 0 0 1-10 0z" /><path d="M7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 14v4M8 21h8M10 18h4" /></svg>
  <span class="mono">{rank ? `#${rank}` : '–'} · {L('Woche', 'Week')}</span>
</button>
<RankPanel {board} bind:open />

<style>
  .rb { display: inline-flex; align-items: center; gap: 6px; min-height: 32px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--line-2); background: var(--surface); color: var(--gold); font-size: 0.78rem; font-weight: 600; transition: border-color 0.25s var(--ease-snap), transform 0.25s var(--ease-snap); }
  .rb:hover { border-color: var(--gold); }
  .rb:active { transform: scale(0.96); }
  @media (prefers-reduced-motion: reduce) { .rb { transition: none; } }
</style>
