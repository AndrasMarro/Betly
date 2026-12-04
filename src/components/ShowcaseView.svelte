<script lang="ts">
  // Showcase display: cards fanned like a hand, weapons on lit pedestals, click opens a lightbox.
  import { settings } from '../lib/state.svelte';
  import { toCard } from '../lib/cards.svelte';
  import { ALL_CARDS } from '../lib/cardSet1';
  import { WEAPONS, RCOLOR, RNAME } from '../lib/weapons.svelte';
  import BetlyCard from './BetlyCard.svelte';
  import CardZoom from './CardZoom.svelte';

  let { cards, weapons }: { cards: string[]; weapons: string[] } = $props();
  const SHOT = Object.fromEntries(Object.entries(import.meta.glob('../assets/cases/*.webp', { eager: true, import: 'default' })).map(([k, v]) => [k.split('/').pop()!.replace('.webp', ''), v as string]));
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  const CCOL: Record<string, string> = { common: '#aab3bd', uncommon: '#27bf94', holo: '#5b7cf0', ultra: '#c04cf0', gold: '#e4ae39', variant: '#c04cf0' };

  const cs = $derived(cards.map((id) => ALL_CARDS.find((c) => c.id === id)).filter((c) => !!c));
  const ws = $derived(weapons.map((id) => WEAPONS.find((w) => w.id === id)).filter((w) => !!w));
  // cards open the card zoom; the lightbox is for weapons
  const total = $derived(ws.length);
  let zoom = $state<ReturnType<typeof toCard> | null>(null);
  const noMenu = (e: Event) => e.preventDefault();

  let dlg = $state<HTMLDialogElement>(), idx = $state<number | null>(null);
  $effect(() => { if (!dlg) return; if (idx !== null && !dlg.open) dlg.showModal(); else if (idx === null && dlg.open) dlg.close(); });
  const step = (d: number) => { if (idx !== null && total) idx = (idx + d + total) % total; };
  const cur = $derived(idx === null ? null : (ws[idx] ?? null));
  function key(e: KeyboardEvent) {
    if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); } else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
  }
</script>

<div class="sv">
  {#if cs.length}
    <div class="fan">
      {#each cs as c, i (c.id)}
        <button class="fc" style:--r="{(i - (cs.length - 1) / 2) * 7}deg" style:--y="{Math.abs(i - (cs.length - 1) / 2) * 5}px" style:--z={i} style:--rc={CCOL[c.rarity]} onclick={() => (zoom = toCard(c))} aria-label={c.name[settings.lang === 'de' ? 0 : 1]}>
          <BetlyCard card={toCard(c)} width={96} strength={0} />
        </button>
      {/each}
    </div>
  {/if}
  {#if ws.length}
    <div class="wp">
      {#each ws as w, i (w.id)}
        <button class="ped" style:--rc={RCOLOR[w.rarity]} onclick={() => (idx = i)} aria-label={w.name}>
          <span class="glow" aria-hidden="true"></span>
          <img src={SHOT[w.id]} alt="" draggable="false" oncontextmenu={noMenu} />
          <span class="base" aria-hidden="true"></span>
          <b>{w.name}</b>
        </button>
      {/each}
    </div>
  {/if}
</div>

<dialog class="lb" bind:this={dlg} onclose={() => (idx = null)} onkeydown={key} onclick={(e) => e.target === dlg && (idx = null)}>
  {#if cur}
    <div class="stage" onclick={(e) => e.target === e.currentTarget && (idx = null)} role="presentation">
      {#if total > 1}<button class="nav l" onclick={() => step(-1)} aria-label={L('Zurück', 'Previous')}><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7" /></svg></button>{/if}
      {#key idx}
        <div class="big">
          <div class="wbig" style:--rc={RCOLOR[cur.rarity]}>
            <span class="glow" aria-hidden="true"></span>
            <img src={SHOT[cur.id]} alt={cur.name} draggable="false" oncontextmenu={noMenu} />
            <b>{cur.name}</b><small>{RNAME[cur.rarity][settings.lang === 'de' ? 0 : 1]}</small>
          </div>
        </div>
      {/key}
      {#if total > 1}<button class="nav r" onclick={() => step(1)} aria-label={L('Weiter', 'Next')}><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7" /></svg></button>{/if}
      <button class="x" onclick={() => (idx = null)} aria-label={L('Schliessen', 'Close')}>×</button>
    </div>
  {/if}
</dialog>

{#if zoom}<CardZoom card={zoom} onclose={() => (zoom = null)} />{/if}

<style>
  .sv { display: grid; gap: 18px; justify-items: center; padding: 8px 0 2px; }
  .fan { display: flex; justify-content: center; padding: 14px 8px 6px; max-width: 100%; }
  .fc { position: relative; z-index: var(--z); margin: 0 -14px; padding: 0; border: 0; background: none; line-height: 0; border-radius: 10px; cursor: pointer; transform: translateY(var(--y)) rotate(var(--r)); transform-origin: 50% 120%; transition: transform .35s var(--spring-snappy); filter: drop-shadow(0 8px 10px rgb(0 0 0 / .35)) drop-shadow(0 0 8px color-mix(in srgb, var(--rc) 45%, transparent)); }
  .fc:active { transform: translateY(calc(var(--y) - 4px)) rotate(var(--r)) scale(.97); }
  .wp { display: flex; justify-content: center; gap: 14px; flex-wrap: wrap; }
  .ped { position: relative; display: grid; justify-items: center; gap: 2px; width: 104px; padding: 10px 0 0; border: 0; background: none; color: var(--text); font: inherit; cursor: pointer; transition: transform .3s var(--spring-snappy); }
  .ped:active { transform: scale(.96); }
  .glow { position: absolute; left: 50%; top: -6px; width: 110px; height: 76px; margin-left: -55px; border-radius: 50%; background: radial-gradient(closest-side, color-mix(in srgb, var(--rc) 55%, transparent), transparent); pointer-events: none; }
  .ped img, .wbig img { -webkit-user-drag: none; user-select: none; }
  .ped img { position: relative; width: 92px; height: 58px; object-fit: contain; filter: drop-shadow(0 6px 6px rgb(0 0 0 / .4)); }
  .base { width: 80px; height: 12px; margin-top: -4px; border-radius: 50%; background: radial-gradient(ellipse at 50% 30%, color-mix(in srgb, var(--rc) 80%, #fff 10%), color-mix(in srgb, var(--rc) 25%, #000) 70%); box-shadow: 0 0 14px color-mix(in srgb, var(--rc) 60%, transparent); }
  .ped b { font-size: .74rem; font-weight: 600; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 4px; }
  @media (hover: hover) {
    .fc:hover { z-index: 20; transform: translateY(-16px) rotate(0deg) scale(1.1); }
    .ped:hover { transform: translateY(-6px); }
  }
  dialog.lb { border: 0; padding: 0; background: transparent; width: 100vw; max-width: 100vw; height: 100dvh; max-height: 100dvh; color: var(--text); overflow: hidden; }
  dialog.lb::backdrop { background: rgb(0 0 0 / .72); backdrop-filter: blur(8px); }
  .stage { position: relative; width: 100%; height: 100%; display: grid; place-items: center; }
  .big { animation: pop .4s var(--spring-snappy) both; line-height: 0; }
  @keyframes pop { from { opacity: 0; transform: scale(.92); } }
  .wbig { position: relative; display: grid; justify-items: center; gap: 6px; line-height: 1.2; }
  .wbig .glow { top: -50px; width: 360px; height: calc(min(260px, 64vw) * .625 + 100px); margin-left: -180px; max-width: 90vw; filter: blur(6px); }
  .wbig img { position: relative; width: min(260px, 64vw); aspect-ratio: 16 / 10; object-fit: contain; filter: drop-shadow(0 12px 14px rgb(0 0 0 / .5)); }
  .wbig b { position: relative; font-size: 1.3rem; }
  .wbig small { position: relative; color: var(--rc); font-weight: 600; }
  .nav, .x { position: absolute; width: 48px; height: 48px; display: grid; place-items: center; border: 0; border-radius: 50%; background: rgb(255 255 255 / .12); color: #fff; font-size: 1.6rem; line-height: 1; cursor: pointer; transition: transform .2s var(--ease-snap); }
  .nav { top: 50%; margin-top: -24px; }
  .nav.l { left: 10px; } .nav.r { right: 10px; }
  .x { top: 12px; right: 12px; }
  .nav:active, .x:active { transform: scale(.92); }
  @media (hover: hover) { .nav:hover, .x:hover { background: rgb(255 255 255 / .22); } }
  @media (prefers-reduced-motion: reduce) { .fc, .ped, .nav, .x { transition: none; } .big { animation: none; } }
</style>
