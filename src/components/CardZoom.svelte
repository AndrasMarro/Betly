<script lang="ts" module>
  import { settings } from '../lib/state.svelte';
  import { byId, gameName } from '../lib/games';
  import { collection } from '../lib/cards.svelte';
  import type { CardData } from './BetlyCard.svelte';

  /** Besitz fuer das Abzeichen: Anzahl, oder undefined solange die Sammlung nicht geladen ist. */
  export const ownedOf = (id?: string): number | undefined => (id && collection.loaded ? (collection.qty[id] ?? 0) : undefined);

  /** Herkunft nach Daten: Serie 2 = Erfolgs-Karte (Karten-ID `ach-<spiel>`), Serie 1 kommt aus Basis- und Sammler-Pack (auch Markt, Wonder Pick). */
  export function originOf(card: CardData): string {
    const de = settings.lang === 'de';
    if (card.series === 2) {
      const g = card.id?.startsWith('ach-') ? byId(card.id.slice(4)) : undefined;
      return (de ? 'Erfolgs-Karte' : 'Achievement card') + (g ? ' · ' + gameName(g) : '');
    }
    return de ? 'Serie 1 · Basis- & Sammler-Pack' : 'Series 1 · Basic & Collector pack';
  }
</script>

<script lang="ts">
  import BetlyCard from './BetlyCard.svelte';

  let { card, onclose }: { card: CardData; onclose: () => void } = $props();
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  const RN: Record<string, [string, string]> = {
    common: ['Gewöhnlich', 'Common'], uncommon: ['Ungewöhnlich', 'Uncommon'], holo: ['Holo', 'Holo'], ultra: ['Ultra', 'Ultra'], gold: ['Gold', 'Gold'], variant: ['Variante', 'Variant'],
  };
  let iw = $state(typeof innerWidth === 'number' ? innerWidth : 400);
  let ih = $state(typeof innerHeight === 'number' ? innerHeight : 700);
  const w = $derived(Math.max(140, Math.min(340, iw * 0.78, (ih - 250) / 1.4)));
  const n = $derived(ownedOf(card.id));
  let dlg = $state<HTMLDialogElement>();
  $effect(() => { if (dlg && !dlg.open) dlg.showModal(); });
  const focus = (el: HTMLElement) => el.focus({ preventScroll: true });
</script>

<svelte:window bind:innerWidth={iw} bind:innerHeight={ih} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog class="zb" bind:this={dlg} aria-label={card.name} onclose={onclose} onclick={(e) => e.target === dlg && dlg.close()}>
  <div class="zc">
    <button class="x" use:focus onclick={() => dlg?.close()} aria-label={L('Schliessen', 'Close')}>×</button>
    <BetlyCard {card} width={w} strength={14} />
    <h2>{card.name}</h2>
    <p class="meta"><b>{L(RN[card.rarity][0], RN[card.rarity][1])}</b> · {originOf(card)}</p>
    {#if n !== undefined}<p class="own" class:no={n < 1}>{n > 0 ? L(`Im Besitz: ${n}×`, `Owned: ${n}×`) : L('Noch nicht im Besitz', 'Not owned yet')}</p>{/if}
  </div>
</dialog>

<style>
  .zb { border: 0; padding: 16px; margin: 0; width: 100vw; max-width: 100vw; height: 100dvh; max-height: 100dvh; display: grid; place-items: center; overflow-y: auto; background: transparent; color: var(--text, #fff); animation: zin .25s var(--ease-snap) both; }
  .zb::backdrop { background: rgb(0 0 0 / .78); backdrop-filter: blur(6px); }
  .zc { position: relative; display: grid; justify-items: center; gap: 8px; text-align: center; color: var(--text, #fff); margin: auto; padding-top: 52px; }
  .x { position: absolute; top: 0; right: 0; width: 40px; height: 40px; border: 1px solid rgb(255 255 255 / .16); border-radius: 50%; background: rgb(255 255 255 / .12); color: #fff; font-size: 1.45rem; line-height: 1; cursor: pointer; z-index: 2; display: grid; place-items: center; transition: transform .2s var(--ease-snap), background-color .2s; }
  .x:active { transform: scale(.92); }
  @media (hover: hover) { .x:hover { background: rgb(255 255 255 / .22); } }
  h2 { margin: 8px 0 0; font-size: 1.3rem; }
  .meta { margin: 0; color: var(--muted, #aab); font-size: .9rem; max-width: 34ch; }
  .meta b { color: var(--text, #fff); }
  .own { margin: 2px 0 0; font-weight: 700; color: #6fd08c; }
  .own.no { color: #ffd24a; }
  @keyframes zin { from { opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .zb { animation: none; } }
</style>
