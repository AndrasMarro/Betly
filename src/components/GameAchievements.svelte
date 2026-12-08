<script lang="ts">
  // Trophy button with "done/total" and a popover (top layer, like PopMenu) listing this game's achievements.
  import { settings, wallet } from '../lib/state.svelte';
  import { account } from '../lib/account.svelte';
  import { rankTick } from '../lib/ranks.svelte';
  import { achievements, loadAchievements } from '../lib/achievements.svelte';
  import AchievementRow from './AchievementRow.svelte';
  import CardIcon from './CardIcon.svelte';

  let { game }: { game: string } = $props();
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  const mine = $derived(achievements.list.filter((a) => a.game === game).sort((x, y) => x.tier - y.tier));
  const done = $derived(mine.filter((a) => a.done).length);
  const open = $derived(mine.some((a) => a.done && !a.claimed));
  let btn = $state<HTMLButtonElement>(), pop = $state<HTMLElement>();
  const id = 'ga' + Math.random().toString(36).slice(2, 9);
  $effect(() => {
    const uid = account.user?.id;
    if (!uid) return;
    if (!achievements.loaded || achievements.uid !== uid || achievements.failed) loadAchievements();
  });
  let lastTick = rankTick.n, lastRounds = wallet.rounds;
  $effect(() => {
    const t = rankTick.n, r = wallet.rounds;
    if (t === lastTick && r === lastRounds) return;
    lastTick = t; lastRounds = r;
    if (account.user) { const id = setTimeout(() => loadAchievements(true), 600); return () => clearTimeout(id); }
  });
  function place() {
    if (!btn || !pop) return;
    const r = btn.getBoundingClientRect(), h = pop.offsetHeight, w = pop.offsetWidth;
    const below = innerHeight - r.bottom - 12 >= h || r.top < h + 12;
    pop.style.top = Math.max(8, Math.min(innerHeight - h - 8, below ? r.bottom + 6 : r.top - h - 6)) + 'px';
    pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px';
    pop.style.transformOrigin = `${below ? 'top' : 'bottom'} right`;
  }
</script>

{#if account.user && mine.length}
  <button bind:this={btn} class="btn sm ga" class:hot={open} popovertarget={id} aria-label={L('Erfolge', 'Achievements')}>
    <CardIcon name="trophy" size={16} /><span class="mono">{done}/{mine.length}</span>
  </button>
  <div bind:this={pop} {id} popover="auto" ontoggle={(e) => { if ((e as ToggleEvent).newState === 'open') place(); }}>
    <h3>{L('Erfolge', 'Achievements')}</h3>
    <div class="list">{#each mine as a (a.id)}<AchievementRow {a} />{/each}</div>
    <a class="all" href="#/achievements">{L('Alle Erfolge', 'All achievements')}</a>
  </div>
{/if}

<style>
  .ga { gap: 6px; }
  .ga.hot { border-color: var(--accent); color: var(--accent); }
  [popover] { inset: auto; margin: 0; top: 0; left: 0; width: min(480px, calc(100vw - 16px)); max-height: calc(100dvh - 24px); overflow: hidden auto; padding: 12px; border: 1px solid var(--line-2); border-radius: 16px; background: var(--surface); color: var(--text); box-shadow: 0 20px 44px -12px rgba(0, 0, 0, .65); }
  [popover]:popover-open { display: grid; align-content: start; gap: 10px; animation: ga .22s var(--ease-snap) both; }
  @keyframes ga { from { opacity: 0; transform: scale(.96) translateY(-4px); } }
  h3 { margin: 0; font-size: 1rem; }
  .list { display: grid; gap: 8px; }
  .all { justify-self: end; font-size: .85rem; color: var(--muted); }
  @media (hover: hover) { .all:hover { color: var(--text); } }
  @media (prefers-reduced-motion: reduce) { [popover]:popover-open { animation: none; } }
</style>
