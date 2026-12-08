<script lang="ts">
  import { onDestroy } from 'svelte';
  import { settings } from '../lib/state.svelte';
  import { account } from '../lib/account.svelte';
  import { achievements, claimable, claimAchievement, loadAchievements } from '../lib/achievements.svelte';
  import { say } from '../lib/ranks.svelte';
  import { byId, gameName } from '../lib/games';
  import AchievementRow from '../components/AchievementRow.svelte';
  import PackOpening from '../components/PackOpening.svelte';
  import TankIcon from '../components/TankIcon.svelte';
  import { supplies, loadSupplies } from '../lib/market.svelte';
  import { take } from '../lib/overflow';
  import { askExchange } from '../lib/exchange.svelte';

  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  let filter = $state<'all' | 'claim' | 'open'>('all');
  $effect(() => {
    const uid = account.user?.id;
    if (uid && (!achievements.loaded || achievements.uid !== uid || achievements.failed)) loadAchievements();
  });

  // claim all: one after another; cards queue up for the pack modal
  let claiming = $state(false), alive = true, packs = $state<string[]>([]), fails = $state<string[]>([]);
  onDestroy(() => (alive = false));
  async function claimAll() {
    if (claiming) return;
    claiming = true; fails = [];
    let list = achievements.list.filter((x) => x.done && !x.claimed);
    await loadSupplies();
    if (supplies.v) {
      const stock = { ...supplies.v }, all = { energy: 0, tokens: 0 };
      const fits = list.filter((a) => { const o = take(stock, a); all.energy += o.energy; all.tokens += o.tokens; return !o.energy && !o.tokens; });
      if ((all.energy || all.tokens) && !(await askExchange(all, L('Nur abholen, was passt', 'Only claim what fits')))) list = fits;
    }
    for (const a of list) {
      if (!alive) break;
      const err = await claimAchievement(a.id);
      if (!alive) break;
      if (err) { fails.push(`${settings.lang === 'de' ? a.name_de : a.name_en}: ${err}`); continue; }
      const id = a.hidden_card ? achievements.list.find((x) => x.id === a.id)?.card_id : null;
      if (id) packs.push(id);
    }
    claiming = false;
    if (fails.length) say(fails[0] + (fails.length > 1 ? ` (+${fails.length - 1})` : ''));
  }

  const total = $derived(achievements.list.length);
  const done = $derived(achievements.list.filter((a) => a.done).length);
  const groups = $derived.by(() => {
    const m = new Map<string, typeof achievements.list>();
    for (const a of achievements.list) (m.get(a.game) ?? m.set(a.game, []).get(a.game)!).push(a);
    return [...m].map(([id, all]) => ({
      id, all, fresh: all.every((a) => a.progress === 0),
      shown: all.filter((a) => filter === 'all' || (filter === 'claim' ? a.done && !a.claimed : !a.claimed)).sort((x, y) => x.tier - y.tier),
      doneN: all.filter((a) => a.done).length, hot: all.some((a) => a.done && !a.claimed),
    })).filter((g) => g.shown.length);
  });
  const sections = $derived((['classic', 'arcade'] as const).map((cat) => ({ cat, items: groups.filter((g) => (byId(g.id)?.cat ?? 'arcade') === cat) })).filter((s) => s.items.length));
</script>

{#if !account.user}
  <p class="empty">{L('Melde dich an, um Erfolge zu sammeln.', 'Sign in to collect achievements.')}</p>
{:else if achievements.failed && !total}
  <p class="empty">{L('Erfolge sind gerade nicht erreichbar.', 'Achievements are not available right now.')} <button class="btn sm" onclick={() => loadAchievements(true)}>{L('Nochmal', 'Retry')}</button></p>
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
    {#if filter === 'claim' && claimable()}<button class="btn primary" disabled={claiming} onclick={claimAll}>{claiming ? L('Hole ab …', 'Claiming …') : L(`Alle abholen (${claimable()})`, `Claim all (${claimable()})`)}</button>{/if}
    <div class="seg" role="group" aria-label={L('Filter', 'Filter')}>
      {#each [['all', 'Alle', 'All'], ['claim', 'Abholbar', 'Claimable'], ['open', 'Offen', 'Open']] as [id, de, en]}
        <button class:on={filter === id} aria-pressed={filter === id} onclick={() => (filter = id as typeof filter)}>{L(de, en)}{#if id === 'claim' && claimable()}<span class="mk">{claimable()}</span>{/if}</button>
      {/each}
    </div>
  </div>
  {#if fails.length}<ul class="fails">{#each fails as f}<li>{f}</li>{/each}</ul>{/if}
  {#each sections as sec (sec.cat)}
    <h2 class="cat">{sec.cat === 'classic' ? 'Classic' : 'Arcade'}</h2>
    {#each sec.items as g (g.id)}
      {@const game = byId(g.id)}
      <section class="grp">
        <header>
          <h3>{game ? gameName(game) : g.id}</h3>
          <span class="new" class:hot={g.hot}>{L(`${g.doneN}/${g.all.length} geschafft`, `${g.doneN}/${g.all.length} done`)}</span>
          {#if game?.live}<a class="go" href="#/{g.id}" title={L('Spielen', 'Play')} aria-label={L('Spielen', 'Play')}><span>{L('Spielen', 'Play')}</span><TankIcon name="arrow-right" size={16} /></a>{/if}
        </header>
        <div class="list">{#each g.shown as a (a.id)}<AchievementRow {a} />{/each}</div>
      </section>
    {/each}
  {:else}
    <p class="empty">{L('Hier ist nichts.', 'Nothing here.')}</p>
  {/each}
  {#if packs.length}{#key packs[0]}<PackOpening drawn={{ cards: [packs[0]], isNew: [true] }} variant="ach" onclose={() => packs.shift()} />{/key}{/if}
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
  .mk { margin-left: 6px; display: inline-block; vertical-align: middle; line-height: 1.4; background: var(--accent); color: var(--accent-ink); font-size: .72rem; font-weight: 700; padding: 1px 7px; border-radius: 999px; }
  .grp { margin-bottom: 22px; }
  .grp header { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-bottom: 8px; }
  .cat { margin: 22px 0 10px; font-size: 1.4rem; }
  .fails { margin: 0 0 12px; padding-left: 18px; color: var(--danger, #ff6b6b); font-size: .85rem; }
  .grp h3 { margin: 0; font-size: 1.15rem; margin-right: auto; }
  .new.hot { background: color-mix(in srgb, var(--accent) 30%, transparent); border-color: var(--accent); font-weight: 600; }
  .go { display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 12px 0 14px; border-radius: 999px; font-size: .85rem; font-weight: 600; text-decoration: none; border: 1px solid var(--line-2); background: var(--surface-2); color: var(--text); transition: transform .3s var(--spring-snappy), border-color .2s var(--ease-snap); }
  .go:active { transform: scale(.92); }
  @media (hover: hover) { .go:hover { border-color: var(--accent); color: var(--accent); } }
  .new { font-size: .8rem; padding: 3px 10px; border-radius: 999px; color: var(--text); background: color-mix(in srgb, var(--accent) 16%, transparent); border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--line)); }
  .list { display: grid; gap: 8px; }
  @media (max-width: 560px) { .grp h3 { flex: 1 1 100%; } .seg { width: 100%; } .seg button { flex: 1; padding-inline: 6px; } }
  @media (prefers-reduced-motion: reduce) { .bar i, .seg button { transition: none; } }
</style>
