<script lang="ts">
  import { settings } from '../lib/state.svelte';
  import BetlyCard, { type CardData } from '../components/BetlyCard.svelte';
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);

  const S = (a: [string, string, number], b: [string, string, number]): CardData['stats'] => [[a[0], a[1], a[2], 0], [b[0], b[1], b[2], 0]];
  const cards: { c: CardData; label: [string, string] }[] = [
    { label: ['Common', 'Common'], c: { name: 'Jäger', power: 120, type: 'tank', art: 'tank', rarity: 'common', no: 14, stats: S(['Tempo', 'Speed', 5], ['Panzerung', 'Armor', 6]), flavor: ['Aus Pappe gefaltet, aus Blech gedacht.', 'Folded from cardboard, thinks it is tin.'] } },
    { label: ['Uncommon', 'Uncommon'], c: { name: 'Hüpfer', power: 60, type: 'arcade', art: 'chick', rarity: 'uncommon', no: 27, stats: S(['Tempo', 'Speed', 8], ['Glück', 'Luck', 4]), flavor: ['Die Strasse ist nur ein sehr langer Zebrastreifen.', 'The road is just one very long crosswalk.'] } },
    { label: ['Holo-Rare', 'Holo Rare'], c: { name: 'Glücksklee', power: 77, type: 'slot', art: 'clover', rarity: 'holo', no: 42, stats: S(['Glück', 'Luck', 9], ['Köpfchen', 'Brains', 2]), flavor: ['Vier Blätter, drei Walzen, eine Hoffnung.', 'Four leaves, three reels, one hope.'] } },
    { label: ['Full-Art / Ultra-Rare', 'Full Art / Ultra Rare'], c: { name: 'Lobby bei Nacht', power: 95, type: 'place', art: 'lobby', rarity: 'ultra', no: 58, stats: S(['Glück', 'Luck', 7], ['Köpfchen', 'Brains', 5]), flavor: ['Hier fängt jede Serie an.', 'Every streak starts here.'] } },
    { label: ['Gold / Secret Rare', 'Gold / Secret Rare'], c: { name: 'Kommandant', power: 200, type: 'tank', art: 'boss', rarity: 'gold', no: 81, stats: S(['Panzerung', 'Armor', 10], ['Köpfchen', 'Brains', 8]), flavor: ['Hat die Runde schon gewonnen, bevor sie beginnt.', 'Has won the round before it starts.'] } },
    { label: ['Variante: Full-Art-Holo', 'Variant: Full-Art Holo'], c: { name: 'Glücksklee', power: 77, type: 'slot', art: 'clover', rarity: 'variant', no: 42, stats: S(['Glück', 'Luck', 9], ['Köpfchen', 'Brains', 2]), flavor: ['Vier Blätter, drei Walzen, eine Hoffnung.', 'Four leaves, three reels, one hope.'] } },
  ];

  let back = $state(false);
  let open = $state<CardData | null>(null);
  let innerWidth = $state(400), innerHeight = $state(700);
</script>

<svelte:window bind:innerWidth bind:innerHeight onkeydown={(e) => e.key === 'Escape' && (open = null)} />

<section class="wrap pg">
  <h1>{L('Sammelkarten – Vorschau', 'Collectible cards – preview')}</h1>
  <p class="hint">{L('Die Motive sind Platzhalter und werden später durch fertige Illustrationen ersetzt. Karte antippen für die Grossansicht.', 'The artwork is placeholder and will be replaced by finished illustrations later. Tap a card for the large view.')}</p>
  <button class="btn" onclick={() => (back = !back)} aria-pressed={back}>{back ? L('Vorderseite zeigen', 'Show front') : L('Rückseite zeigen', 'Show back')}</button>
  <div class="grid">
    {#each cards as { c, label }}
      <button class="cell" onclick={() => (open = c)} aria-label={c.name}>
        <BetlyCard card={c} {back} width={240} />
        <span>{L(label[0], label[1])}</span>
      </button>
    {/each}
  </div>
</section>

{#if open}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="veil" onclick={() => (open = null)}>
    <div class="big" onclick={(e) => e.stopPropagation()}>
      <BetlyCard card={open} {back} strength={22} width={Math.min(380, innerWidth - 40, (innerHeight - 40) * 5 / 7)} />
    </div>
    <button class="btn close" onclick={() => (open = null)}>{L('Schliessen', 'Close')}</button>
  </div>
{/if}

<style>
  .pg { padding: 24px 16px 60px; background: #0d0f14; color: #eee; border-radius: 12px; }
  h1 { margin: 0 0 6px; font-size: 1.5rem; }
  .hint { opacity: .7; margin: 0 0 14px; max-width: 60ch; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 28px 18px; justify-items: center; margin-top: 22px; }
  .cell { background: none; border: 0; color: inherit; cursor: pointer; display: grid; gap: 8px; justify-items: center; padding: 0; font: inherit; }
  .cell span { font-size: .85rem; letter-spacing: .06em; text-transform: uppercase; opacity: .75; }
  .veil { position: fixed; inset: 0; z-index: 200; background: #000d; display: grid; place-items: center; align-content: center; gap: 14px; }
  @media (max-width: 560px) { .grid { grid-template-columns: 1fr; } }
</style>
