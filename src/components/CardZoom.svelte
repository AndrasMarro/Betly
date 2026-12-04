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
  const w = $derived(Math.max(140, Math.min(340, iw * 0.78, (ih - 230) / 1.4)));
  const n = $derived(ownedOf(card.id));
  const portal = (el: HTMLElement) => { document.body.appendChild(el); return { destroy: () => el.remove() }; };
  const focus = (el: HTMLElement) => el.focus({ preventScroll: true });
</script>

<svelte:window bind:innerWidth={iw} bind:innerHeight={ih} onkeydown={(e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onclose(); } }} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<div class="zb" use:portal role="dialog" aria-modal="true" aria-label={card.name} tabindex="-1" onclick={(e) => e.target === e.currentTarget && onclose()}>
  <div class="zc">
    <button class="x" use:focus onclick={onclose} aria-label={L('Schliessen', 'Close')}>×</button>
    <BetlyCard {card} width={w} strength={14} />
    <h2>{card.name}</h2>
    <p class="meta"><b>{L(RN[card.rarity][0], RN[card.rarity][1])}</b> · {originOf(card)}</p>
    {#if n !== undefined}<p class="own" class:no={n < 1}>{n > 0 ? L(`Im Besitz: ${n}×`, `Owned: ${n}×`) : L('Noch nicht im Besitz', 'Not owned yet')}</p>{/if}
  </div>
</div>

<style>
  .zb { position: fixed; inset: 0; z-index: 500; display: grid; place-items: center; padding: 16px; overflow-y: auto; background: rgb(0 0 0 / .78); backdrop-filter: blur(6px); animation: zin .25s var(--ease-snap) both; }
  .zc { position: relative; display: grid; justify-items: center; gap: 8px; text-align: center; color: var(--text, #fff); margin: auto; padding-top: 28px; }
  .x { position: absolute; top: -4px; right: -4px; width: 44px; height: 44px; border: 0; border-radius: 50%; background: rgb(255 255 255 / .14); color: #fff; font-size: 1.6rem; line-height: 1; cursor: pointer; z-index: 2; }
  .x:active { transform: scale(.92); }
  h2 { margin: 8px 0 0; font-size: 1.3rem; }
  .meta { margin: 0; color: var(--muted, #aab); font-size: .9rem; max-width: 34ch; }
  .meta b { color: var(--text, #fff); }
  .own { margin: 2px 0 0; font-weight: 700; color: #6fd08c; }
  .own.no { color: #ffd24a; }
  @keyframes zin { from { opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .zb { animation: none; } }
</style>
