<script lang="ts">
  // Home: who leads this week on a few boards.
  import { topScores, rankTick, type ScoreRow } from '../lib/ranks.svelte';
  import { boardName, fmtScore } from '../lib/rankLabels';
  import { settings } from '../lib/state.svelte';
  import type { BoardId } from '../games/ranks';
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  const SHOW: BoardId[] = ['tetris', 'g2048', 'snake', 'crossy'];
  let top = $state<Record<string, ScoreRow | null | undefined>>({});
  $effect(() => {
    void rankTick.n;
    for (const b of SHOW) topScores(b, 'week', 1).then((r) => (top[b] = r?.[0] ?? null));
  });
  const any = $derived(SHOW.some((b) => top[b]));
</script>

<section class="rs" aria-label={L('Diese Woche vorne', 'Leading this week')}>
  <header><h2>{L('Diese Woche vorne', 'Leading this week')}</h2><a href="#/ranks">{L('Alle Ranglisten', 'All leaderboards')} →</a></header>
  <div class="row">
    {#each SHOW as b (b)}
      <a class="tile" href="#/ranks?b={b}">
        <small>{boardName(b)}</small>
        {#if top[b]}<b>{top[b]!.name}</b><em class="mono">{fmtScore(b, top[b]!.score)}</em>
        {:else}<b class="none">{top[b] === undefined ? '…' : any ? L('noch niemand', 'nobody yet') : '–'}</b>{/if}
      </a>
    {/each}
  </div>
</section>

<style>
  .rs { display: grid; gap: 10px; margin-top: 18px; }
  header { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  h2 { margin: 0; font-size: 1.4rem; letter-spacing: -0.03em; }
  header a { color: var(--muted); font-size: 0.85rem; text-decoration: none; }
  header a:hover { color: var(--text); }
  .row { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; }
  .tile { display: grid; gap: 3px; padding: 12px 14px; border-radius: 18px; background: var(--surface); border: 1px solid var(--line); color: var(--text); text-decoration: none; transition: border-color 0.3s var(--ease-snap), transform 0.3s var(--ease-snap); }
  .tile:hover { border-color: var(--line-2); transform: translateY(-2px); }
  small { font-size: 0.7rem; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); }
  b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  b.none { color: var(--muted); font-weight: 500; }
  em { font-style: normal; font-size: 0.8rem; color: var(--gold); }
  @media (prefers-reduced-motion: reduce) { .tile { transition: none; } .tile:hover { transform: none; } }
</style>
