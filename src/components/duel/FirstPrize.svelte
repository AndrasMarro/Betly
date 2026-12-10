<script lang="ts">
  // Special prize for the first tournament win: shown as a teaser before it is won (`first`), and as the haul afterwards (`won`).
  import BetlyCard from '../BetlyCard.svelte';
  import BoosterPack from '../BoosterPack.svelte';
  import CardIcon from '../CardIcon.svelte';
  import { toCard } from '../../lib/cards.svelte';
  import { itemName } from '../../lib/shop.svelte';
  import { settings } from '../../lib/state.svelte';
  import { DEF, L, fmt, type CupFirst, type FirstWin } from './rules';

  let { first = null, won = null }: { first?: CupFirst | null; won?: FirstWin | null } = $props();
  const x = $derived(won ?? first);
</script>

{#if x}
  <section class="fp" class:won aria-label={L('Erster Turniersieg', 'First tournament win')}>
    <h3><CardIcon name="trophy" size={18} />{won ? L('Dein Preis für den ersten Turniersieg', 'Your prize for the first tournament win') : L('Besonderer Preis: dein erster Turniersieg', 'Special prize: your first tournament win')}</h3>
    <div class="items">
      <div class="it"><span class="ui-badge gold big"><CardIcon name="credits" size={16} />{fmt(x.credits)}</span><small class="muted">{L('Credits', 'Credits')}</small></div>
      <div class="it"><BoosterPack variant="sammler" width={64} /><small class="muted">{L('Sammler-Pack', 'Collector pack')}</small></div>
      <div class="it"><div class="tag"><b>{settings.name}</b><em>{itemName(x.title || 'title-cup-champion')}</em></div><small class="muted">{L('Nametag', 'Nametag')}</small></div>
    </div>
    {#if won?.cards?.length}
      <div class="cards">{#each won.cards as id (id)}{#if DEF[id]}<BetlyCard card={toCard(DEF[id])} width={52} strength={0} />{/if}{/each}</div>
    {/if}
    {#if won}<small class="muted">{L('Den Nametag legst du im Laden an (Titel).', 'Equip the nametag in the shop (Titles).')} <a href="#/shop">{L('Zum Laden', 'To the shop')}</a></small>{/if}
  </section>
{/if}

<style>
  .fp { display: grid; gap: 12px; justify-items: center; text-align: center; padding: 14px; margin-bottom: 14px; border-radius: 18px; border: 1px solid var(--gold); background: radial-gradient(120% 140% at 50% 0%, color-mix(in srgb, var(--gold) 20%, transparent), var(--surface-2)); box-shadow: 0 0 24px -8px color-mix(in srgb, var(--gold) 60%, transparent); animation: rise .5s var(--spring-snappy) backwards; }
  h3 { display: flex; align-items: center; justify-content: center; gap: 8px; margin: 0; font-size: .95rem; color: var(--gold); }
  .items { display: flex; flex-wrap: wrap; justify-content: center; align-items: flex-end; gap: 14px 22px; }
  .it { display: grid; justify-items: center; align-content: end; gap: 6px; }
  .big { font-size: 1.05rem; padding: 4px 12px; }
  .tag { display: grid; gap: 2px; padding: 8px 14px; border-radius: 12px; background: var(--surface); border: 1px solid var(--line-2); }
  .tag em { font-style: normal; font-size: .7rem; color: var(--gold); }
  .cards { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px; }
  a { color: var(--accent); }
  @keyframes rise { from { transform: translateY(12px); opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .fp { animation: none; } }
</style>
