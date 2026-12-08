<script lang="ts">
  // Leaderboard overview: one tile per board with this week's leader; a click opens the full list.
  import RankPanel from '../components/RankPanel.svelte';
  import Tournament from '../components/Tournament.svelte';
  import { topScores, rankTick, type ScoreRow } from '../lib/ranks.svelte';
  import { boardName, fmtScore } from '../lib/rankLabels';
  import { BOARDS, type BoardId } from '../games/ranks';
  import { SIZES } from '../games/memory';
  import { settings } from '../lib/state.svelte';
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);

  const single = Object.keys(BOARDS).filter((b) => !b.startsWith('memory-')) as BoardId[];
  let mSize = $state<number>(16), mDiff = $state<'easy' | 'normal' | 'hard'>('normal');
  const memory = $derived(`memory-${mSize}-${mDiff}` as BoardId);
  const shown = $derived<BoardId[]>([...single, memory]);

  let top = $state<Record<string, ScoreRow | null | undefined>>({});
  $effect(() => {
    void rankTick.n;
    for (const b of shown) topScores(b, 'week', 1).then((r) => (top[b] = r === null ? null : (r[0] ?? undefined)));
  });
  let open = $state(false);
  let sel = $state<BoardId>('tetris');
  const pick = (b: BoardId) => { sel = b; open = true; };
  // #/ranks?b=tetris opens that board (link from the home strip)
  $effect(() => { const b = new URLSearchParams(location.hash.split('?')[1] ?? '').get('b'); if (b && b in BOARDS) pick(b as BoardId); });
  const DIFFS: [string, string][] = [['easy', L('Leicht', 'Easy')], ['normal', 'Normal'], ['hard', L('Schwer', 'Hard')]];
</script>

<section class="wrap rk">
  <p class="eyebrow">{L('Diese Woche', 'This week')}</p>
  <h1>{L('Ranglisten', 'Leaderboards')}</h1>
  <p class="sub">{L('Es zählen nur Runden mit Standard-Einstellungen. Gäste sind mit 👤 markiert.', 'Only rounds with standard settings count. Guests are marked with 👤.')}</p>
  <Tournament />
  <div class="grid">
    {#each shown as b (b)}
      <button class="tile" onclick={() => pick(b)}>
        <small>{boardName(b)}</small>
        {#if top[b]}<b>{top[b]!.name}{#if top[b]!.guest} 👤{/if}</b><em class="mono">{fmtScore(b, top[b]!.score)}</em>
        {:else}<b class="none">{top[b] === undefined ? L('noch niemand', 'nobody yet') : L('nicht erreichbar', 'unreachable')}</b>{/if}
      </button>
    {/each}
  </div>
  <div class="mem" role="group" aria-label={L('Memory-Brett wählen', 'Pick the Memory board')}>
    <span>Memory</span>
    <div class="seg">{#each SIZES as s}<button class:on={mSize === s.n} onclick={() => (mSize = s.n)}>{s.n}</button>{/each}</div>
    <div class="seg">{#each DIFFS as [d, lb]}<button class:on={mDiff === d} onclick={() => (mDiff = d as typeof mDiff)}>{lb}</button>{/each}</div>
  </div>
</section>
<RankPanel board={sel} bind:open showArchive />

<style>
  .rk { display: grid; gap: 12px; padding: 40px 0 60px; }
  h1 { margin: 0; font-size: clamp(2rem, 5vw, 3.4rem); letter-spacing: -0.04em; line-height: 1; }
  .sub { margin: 0; color: var(--muted); }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 10px; margin-top: 8px; }
  .tile { display: grid; gap: 3px; align-content: start; min-height: 96px; padding: 14px; border-radius: 18px; background: var(--surface); border: 1px solid var(--line); color: var(--text); text-align: left; font: inherit; transition: border-color 0.3s var(--ease-snap), transform 0.3s var(--ease-snap); }
  .tile:hover { border-color: var(--gold); transform: translateY(-2px); }
  small { font-size: 0.7rem; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); }
  b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  b.none { color: var(--muted); font-weight: 500; }
  em { font-style: normal; font-size: 0.85rem; color: var(--gold); }
  .mem { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; color: var(--muted); font-size: 0.85rem; }
  .seg { display: flex; border: 1px solid var(--line-2); border-radius: 999px; padding: 3px; gap: 3px; }
  .seg button { border: 0; background: none; min-height: 34px; min-width: 40px; padding: 0 12px; border-radius: 999px; color: var(--muted); }
  .seg button.on { background: var(--text); color: var(--bg); }
  @media (prefers-reduced-motion: reduce) { .tile { transition: none; } .tile:hover { transform: none; } }
</style>
