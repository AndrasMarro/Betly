<script lang="ts">
  import { settings } from '../lib/state.svelte';
  import { account } from '../lib/account.svelte';
  import { achievements, claimable, loadAchievements } from '../lib/achievements.svelte';
  import { byId, gameName } from '../lib/games';
  import AchievementRow from '../components/AchievementRow.svelte';

  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  let filter = $state<'all' | 'claim' | 'open'>('all');
  $effect(() => { if (account.user) loadAchievements(); });

  const total = $derived(achievements.list.length);
  const done = $derived(achievements.list.filter((a) => a.done).length);
  const groups = $derived.by(() => {
    const m = new Map<string, typeof achievements.list>();
    for (const a of achievements.list) (m.get(a.game) ?? m.set(a.game, []).get(a.game)!).push(a);
    return [...m].map(([id, all]) => ({
      id, all, fresh: all.every((a) => a.progress === 0),
      shown: all.filter((a) => filter === 'all' || (filter === 'claim' ? a.done && !a.claimed : !a.claimed)).sort((x, y) => x.tier - y.tier),
    })).filter((g) => g.shown.length);
  });
</script>

{#if !account.user}
  <p class="empty">{L('Melde dich an, um Erfolge zu sammeln.', 'Sign in to collect achievements.')}</p>
{:else if achievements.failed && !total}
  <p class="empty">{L('Erfolge sind gerade nicht erreichbar.', 'Achievements are not available right now.')} <button class="btn sm" onclick={loadAchievements}>{L('Nochmal', 'Retry')}</button></p>
{:else if !achievements.loaded}
  <p class="empty">{L('Lädt …', 'Loading …')}</p>
{:else if !total}
  <p class="empty">{L('Noch keine Erfolge vorhanden.', 'No achievements yet.')}</p>
{:else}
  <div class="top">
    <div class="sum">
      <b class="mono">{done} / {total}</b><small>{L('erledigt', 'done')}</small>
      <div class="bar" aria-hidden="true"><i style:transform="scaleX({done / total})"></i></div>
    </div>
    <div class="seg" role="group" aria-label={L('Filter', 'Filter')}>
      {#each [['all', 'Alle', 'All'], ['claim', 'Abholbar', 'Claimable'], ['open', 'Offen', 'Open']] as [id, de, en]}
        <button class:on={filter === id} aria-pressed={filter === id} onclick={() => (filter = id as typeof filter)}>{L(de, en)}{#if id === 'claim' && claimable()} <span class="mk">{claimable()}</span>{/if}</button>
      {/each}
    </div>
  </div>
  {#each groups as g (g.id)}
    {@const game = byId(g.id)}
    <section class="grp">
      <header>
        <h2>{game ? gameName(game) : g.id}</h2>
        {#if g.fresh}<span class="new">{L('Noch nicht gespielt – probier es aus', 'Not played yet – give it a try')}</span>{/if}
        {#if game?.live}<a class="btn sm" href="#/{g.id}">{L('Spielen', 'Play')}</a>{/if}
      </header>
      <div class="list">{#each g.shown as a (a.id)}<AchievementRow {a} />{/each}</div>
    </section>
  {:else}
    <p class="empty">{L('Hier ist nichts.', 'Nothing here.')}</p>
  {/each}
{/if}

<style>
  .empty { color: var(--muted); text-align: center; padding: 40px 0; }
  .top { display: flex; flex-wrap: wrap; gap: 14px 24px; align-items: center; justify-content: space-between; margin-bottom: 16px; }
  .sum { display: grid; grid-template-columns: auto 1fr; align-items: baseline; gap: 2px 8px; min-width: 220px; flex: 1 1 260px; max-width: 420px; }
  .sum b { font-size: 1.3rem; }
  small { color: var(--muted); }
  .bar { grid-column: 1 / -1; height: 7px; border-radius: 4px; background: var(--line); overflow: hidden; }
  .bar i { display: block; height: 100%; width: 100%; background: var(--accent); transform-origin: 0 0; transition: transform .6s var(--ease-snap); }
  .seg { display: inline-flex; gap: 2px; padding: 3px; border-radius: 999px; background: var(--bg-2); border: 1px solid var(--line); }
  .seg button { padding: 6px 14px; border-radius: 999px; border: 0; background: none; color: var(--muted); font-weight: 600; cursor: pointer; transition: color .2s var(--ease-snap), background-color .2s var(--ease-snap), transform .3s var(--spring-snappy); }
  .seg button.on { background: var(--surface-2); color: var(--text); }
  .seg button:active { transform: scale(.96); }
  @media (hover: hover) { .seg button:not(.on):hover { color: var(--text); } }
  .mk { background: var(--accent); color: var(--accent-ink); font-size: .72rem; font-weight: 700; padding: 1px 7px; border-radius: 999px; }
  .grp { margin-bottom: 22px; }
  .grp header { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-bottom: 8px; }
  .grp h2 { margin: 0; font-size: 1.15rem; margin-right: auto; }
  .new { font-size: .8rem; padding: 3px 10px; border-radius: 999px; color: var(--text); background: color-mix(in srgb, var(--accent) 16%, transparent); border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--line)); }
  .list { display: grid; gap: 8px; }
  @media (max-width: 560px) { .grp h2 { flex: 1 1 100%; } .seg { width: 100%; } .seg button { flex: 1; padding-inline: 6px; } }
  @media (prefers-reduced-motion: reduce) { .bar i, .seg button { transition: none; } }
</style>
