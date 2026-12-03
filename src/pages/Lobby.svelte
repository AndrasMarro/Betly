<script lang="ts">
  import { untrack } from 'svelte';
  import GameSection from '../components/GameSection.svelte';
  import { t, type Key } from '../lib/i18n';
  import { GAMES, type Cat, type Game } from '../lib/games';
  import { settings } from '../lib/state.svelte';
  let { page }: { page: Cat } = $props();
  // Arcade has a sub-filter: the party games (everything you can play together, from both categories)
  let party = $state(untrack(() => page === 'arcade') && /[?&]party/.test(location.hash)); // the page is re-created per route
  let q = $state('');
  function setParty(on: boolean) {
    party = on;
    history.replaceState(history.state, '', '#/' + page + (on ? '?party' : ''));
  }
  const partyCount = GAMES.filter((g) => g.party && g.live).length;
  // filter by group (classic: cards/table, arcade: instant/skill & party)
  let only = $state<Game['group'] | null>(null);
  const GROUPS = $derived(page === 'classic' ? (['cards', 'table'] as const) : (['luck', 'play'] as const));
  const count = (k: string) => GAMES.filter((g) => g.cat === page && g.live && g.group === k).length;
</script>

<div class="wrap lobby">
  <p class="eyebrow">{party ? t('party.eyebrow') : t(('cat.' + page + '.eyebrow') as Key)}</p>
  <h1>{party ? t('party.title') : t(('cat.' + page) as Key)}</h1>
  <p class="sub">{party ? t('party.text') : t(('cat.' + page + '.text') as Key)}</p>
  <div class="bar">
    <div class="chips" role="tablist">
      <button role="tab" aria-selected={!party && !only} class:on={!party && !only} onclick={() => { only = null; if (party) setParty(false); }}>{t('party.all')}</button>
      {#each GROUPS as k}
        <button role="tab" aria-selected={!party && only === k} class:on={!party && only === k} onclick={() => { only = k; if (party) setParty(false); }}>{t(('group.' + k) as Key)} <span class="mono">{count(k)}</span></button>
      {/each}
      {#if page === 'arcade'}
        <button role="tab" aria-selected={party} class:on={party} onclick={() => { only = null; setParty(true); }}>👥 {t('party.title')} <span class="mono">{partyCount}</span></button>
      {/if}
    </div>
    <span class="tools">
      <button class="sort" onclick={() => (settings.gameSort = settings.gameSort === 'az' ? 'za' : 'az')} aria-label={settings.lang === 'de' ? 'Sortierung umkehren' : 'Reverse order'}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4" /></svg>
        <span class="mono">{settings.gameSort === 'az' ? 'A–Z' : 'Z–A'}</span>
      </button>
    <label class="search">
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2" /><path d="M16.5 16.5L21 21" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
      <input type="search" bind:value={q} placeholder={t('home.search')} aria-label={t('home.search')} />
    </label>
    </span>
  </div>
  {#key party}
    <GameSection cat={page} title={false} {q} {party} {only} />
  {/key}
</div>

<style>
  .lobby { padding: 40px 0 100px; }
  h1 { margin: 8px 0 10px; font-size: clamp(2.6rem, 7vw, 5.5rem); letter-spacing: -0.05em; line-height: 0.92; }
  .sub { margin: 0 0 20px; color: var(--muted); max-width: 52ch; }
  .bar { display: flex; flex-wrap: wrap; gap: 10px 14px; align-items: center; justify-content: space-between; margin-bottom: 18px; }
  .chips { display: flex; gap: 4px; padding: 4px; max-width: 100%; overflow-x: auto; scrollbar-width: none; border-radius: 999px; border: 1px solid var(--line-2); background: var(--surface); }
  .chips button { flex: none; white-space: nowrap; border: 0; background: none; color: var(--muted); min-height: 38px; padding: 0 16px; border-radius: 999px; font-weight: 600; font-size: 0.88rem; transition: background 0.3s var(--ease-snap), color 0.3s var(--ease-snap); }
  .chips button:active { transform: scale(0.97); }
  .chips button.on { background: var(--text); color: var(--bg); }
  .chips .mono { opacity: 0.6; font-size: 0.75rem; margin-left: 4px; }
  .tools { display: flex; gap: 8px; align-items: center; flex: 1 1 320px; justify-content: flex-end; max-width: 460px; }
  .tools .search { flex: 1; }
  .sort { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--line-2); background: var(--surface); color: var(--text); font: inherit; font-size: .85rem; font-weight: 600; cursor: pointer; transition: transform .2s var(--ease-snap); }
  .sort:active { transform: scale(.96); }
  @media (hover: hover) { .sort:hover { border-color: var(--text); } }
  .search { display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--line-2); background: var(--surface); color: var(--muted); min-width: 0; }
  .search:focus-within { border-color: var(--accent); }
  .search input { flex: 1; min-width: 0; border: 0; background: none; color: var(--text); font: inherit; outline: none; }
</style>
