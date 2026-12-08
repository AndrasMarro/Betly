<script lang="ts" module>
  import { SvelteMap } from 'svelte/reactivity';
  const loaders: Record<string, () => Promise<{ default: any }>> = {
    packs: () => import('./Packs.svelte'),
    album: () => import('./Album.svelte'),
    trades: () => import('./Trades.svelte'),
    market: () => import('./Market.svelte'),
    lucky: () => import('./Lucky.svelte'),
    duel: () => import('./Duel.svelte'),
    armory: () => import('./Armory.svelte'),
    arsenal: () => import('./Armory.svelte'),
    showroom: () => import('./Showroom.svelte'),
    achievements: () => import('./Achievements.svelte'),
    shop: () => import('./Shop.svelte'),
    'cards-guide': () => import('./CardGuide.svelte'),
  };
  // loaded modules stay here for the whole session: switching back never waits or flickers
  const mods = new SvelteMap<string, any>();
  const load = (p: string) => { if (loaders[p] && !mods.has(p)) loaders[p]().then((m) => mods.set(p, m.default)); };
  export const CARD_ROUTES = Object.keys(loaders);

  // the outgoing pane leaves instantly out of the flow (no layout jump), only fades 120ms
  function leave(node: HTMLElement) {
    node.style.cssText += ';position:absolute;left:0;right:0;top:0;pointer-events:none';
    return { duration: 120, css: (t: number) => `opacity:${t}` };
  }
</script>

<script lang="ts">
  import { settings } from '../lib/state.svelte';
  import { account } from '../lib/account.svelte';
  import { loadSupplies } from '../lib/market.svelte';
  import { loadAchievements } from '../lib/achievements.svelte';
  import { loadTrades } from '../lib/trades.svelte';
  import CardNav from '../components/CardNav.svelte';
  import SupplyBar from '../components/SupplyBar.svelte';
  import QuestPanel from '../components/QuestPanel.svelte';

  let { id, page = 'packs' }: { id?: string; page?: string } = $props();
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);

  $effect(() => { load(page); });
  // warm the other tabs while idle
  $effect(() => { const t = setTimeout(() => CARD_ROUTES.forEach(load), 800); return () => clearTimeout(t); });
  $effect(() => { if (account.user) { loadSupplies(); loadTrades(); loadAchievements(); } });
  const C = $derived(mods.get(page));

  const SUB: Record<string, [string, string]> = {
    packs: ['Packs öffnen', 'Open packs'],
    album: ['Sammeln, zerlegen, herstellen', 'Collect, break down, craft'],
    trades: ['Karten mit Freunden tauschen', 'Trade cards with friends'],
    market: ['Täglich neue seltene Waren', 'New rare goods every day'],
    lucky: ['Jeden Tag vier Angebote, je eine von fünf Karten ziehen', 'Four offers a day, pick one of five cards each'],
    armory: ['Kiste wählen, Schlüssel kaufen, aufschliessen', 'Pick a crate, buy a key, unlock it'],
    arsenal: ['Deine Waffen, zerlegen und herstellen', 'Your weapons, break down and craft'],
    showroom: ['Deine Stücke gross ansehen', 'View your pieces up close'],
    achievements: ['Erfolge in allen Spielen sammeln', 'Collect achievements in every game'],
    shop: ['Themes, Kartenrücken, Titel, Rahmen', 'Themes, card backs, titles, frames'],
    'cards-guide': ['So funktionieren Karten', 'How cards work'],
  };
  let headEl: HTMLElement | undefined;
  // on tab change: if scrolled far down (header out of view), glide back so the tab bar sits at the top
  let first = true;
  $effect(() => {
    page;
    if (first) { first = false; return; }
    if (!headEl) return;
    const navH = document.querySelector('nav.nav, .nav')?.getBoundingClientRect().height ?? 68;
    const d = headEl.getBoundingClientRect().bottom + 8 - navH;
    if (d < -2) scrollBy({ top: d, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
</script>

<section class="wrap shell">
  <header class="head" bind:this={headEl}>
    <div class="ttl">
      <h1>{L('Tresor', 'Vault')}<span class="beta">Beta</span></h1>
      {#key page + settings.lang}<p class="sub">{L(SUB[page]?.[0] ?? '', SUB[page]?.[1] ?? '')}</p>{/key}
    </div>
    <div class="tools"><SupplyBar />{#if account.user}<QuestPanel />{/if}</div>
  </header>
  <CardNav current={page} />
  <div class="stage">
    {#key page}
      {#if C}
        <div class="pane" out:leave|global><C {id} {page} /></div>
      {/if}
    {/key}
  </div>
</section>

<style>
  .shell { padding: 22px 20px 60px; background: var(--surface); border: 1px solid var(--line); border-radius: 20px; margin-block: 20px 48px; }
  .head { display: flex; justify-content: space-between; align-items: center; gap: 12px 16px; flex-wrap: wrap; margin-bottom: 8px; }
  .ttl { min-width: 0; }
  .sub { margin: 4px 0 0; color: var(--muted); font-size: .88rem; min-height: 1.3em; animation: subin .35s var(--ease-snap) backwards; }
  @keyframes subin { from { opacity: 0; transform: translateY(4px); } }
  h1 { margin: 0; font-size: 1.5rem; letter-spacing: -0.02em; display: flex; align-items: center; gap: 10px; }
  .beta { padding: 2px 8px; border-radius: 999px; border: 1px solid var(--line-2); font-size: .62rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
  .tools { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .stage { position: relative; min-width: 0; margin-top: 12px; }
  .pane { animation: in .35s var(--spring-snappy) backwards; }
  @keyframes in { from { opacity: 0; transform: translateY(8px); } }
  @media (max-width: 560px) { .shell { padding: 16px 12px 40px; } }
  @media (prefers-reduced-motion: reduce) { .sub { animation-name: fade; } .pane { animation: fade .25s var(--ease-snap) backwards; } @keyframes fade { from { opacity: 0; } } }
</style>
