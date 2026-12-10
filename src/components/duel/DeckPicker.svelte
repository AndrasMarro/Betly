<script lang="ts">
  // Deck choice as a modal: a trigger button (current deck) and a sheet with every deck (name, cost x/18, six cards, status) plus the loan deck.
  import { onDestroy } from 'svelte';
  import BetlyCard from '../BetlyCard.svelte';
  import CardIcon from '../CardIcon.svelte';
  import { collection, toCard } from '../../lib/cards.svelte';
  import { BUDGET, DEF, L, deckCost, mmss, type Deck } from './rules';

  /** value = chosen slot (0 = loan deck). `rests`: the deck pause applies (not for friend duels). `lockedSlots`: slots still to unlock, shown greyed. */
  let { decks, value, onpick, loan = null, budget = BUDGET, rests = true, lockedSlots = [], label = '' }: {
    decks: Deck[]; value: number; onpick: (slot: number) => void; loan?: string[] | null; budget?: number; rests?: boolean; lockedSlots?: number[]; label?: string;
  } = $props();

  let open = $state(false);
  let now = $state(Date.now());
  const clock = setInterval(() => (now = Date.now()), 1000);
  onDestroy(() => clearInterval(clock));

  const left = (x: Deck) => (rests && x.rest_until ? Math.max(0, Math.ceil((Date.parse(x.rest_until) - now) / 1000)) : 0);
  const missing = (x: Deck) => collection.loaded && x.cards.some((id) => !(collection.qty[id] > 0));
  /** Why a deck cannot be used (null = fine). */
  const why = (x: Deck): string | null => (left(x) ? `${L('ruht noch', 'rests')} ${mmss(left(x))}` : deckCost(x.cards) > budget ? L('über Budget', 'over budget') : missing(x) ? L('Karte fehlt', 'card missing') : null);
  const cur = $derived(value === 0 ? null : decks.find((x) => x.slot === value) ?? null);
  const shown = $derived(value === 0 && loan ? L('Leihdeck', 'Loan deck') : cur?.name ?? L('Deck wählen', 'Pick a deck'));
  const curCards = $derived(value === 0 && loan ? loan : cur?.cards ?? []);

  function pick(n: number) { onpick(n); open = false; }
  let vw = $state(1000);
  const mw = $derived(vw < 560 ? 40 : 52);
</script>

<svelte:window bind:innerWidth={vw} onkeydown={(e) => { if (open && e.key === 'Escape') open = false; }} />

{#snippet minis(ids: string[], w: number)}<span class="minis">{#each ids as id (id)}<BetlyCard card={toCard(DEF[id])} width={w} strength={0} />{/each}</span>{/snippet}

<button type="button" class="trigger" aria-haspopup="dialog" aria-label={label || L('Deck wählen', 'Pick a deck')} onclick={() => (open = true)}>
  <span class="t-head"><b>{shown}</b>{#if cur}<span class="ui-badge neutral mono">{deckCost(cur.cards)}/{budget}</span>{/if}<span class="chg muted">{L('wechseln', 'switch')}</span></span>
  {#if curCards.length}{@render minis(curCards, 34)}{/if}
</button>

{#if open}
  <div class="back" role="presentation" onclick={() => (open = false)}></div>
  <div class="modal" role="dialog" aria-modal="true" aria-label={L('Deck wählen', 'Pick a deck')}>
    <header>
      <h2>{L('Deck wählen', 'Pick a deck')}</h2>
      <button type="button" class="btn sm x" onclick={() => (open = false)} aria-label={L('Schliessen', 'Close')}>×</button>
    </header>
    <div class="list" role="radiogroup" aria-label={L('Deck wählen', 'Pick a deck')}>
      {#each decks as x, i (x.slot)}
        {@const w = why(x)}
        <button type="button" class="deck" role="radio" aria-checked={value === x.slot} class:sel={value === x.slot} disabled={!!w} onclick={() => pick(x.slot)} style="--i:{i}">
          <span class="dh">
            <b>{x.name}</b>
            <span class="ui-badge mono" class:warn={deckCost(x.cards) > budget} class:neutral={deckCost(x.cards) <= budget}>{deckCost(x.cards)}/{budget}</span>
            {#if w}<span class="ui-badge warn mono">{#if left(x)}<CardIcon name="clock" size={13} />{/if}{w}</span>{/if}
          </span>
          {@render minis(x.cards, mw)}
        </button>
      {/each}
      {#if loan}
        <button type="button" class="deck" role="radio" aria-checked={value === 0} class:sel={value === 0} onclick={() => pick(0)}>
          <span class="dh"><b>{L('Leihdeck', 'Loan deck')}</b><span class="ui-badge">{L('ruht nie', 'never rests')}</span></span>
          {@render minis(loan, mw)}
        </button>
      {/if}
      {#each lockedSlots as n (n)}
        <div class="deck locked"><span class="dh"><CardIcon name="lock" size={16} /><b>{L('Platz', 'Slot')} {n}</b><span class="ui-badge warn">{L('Platz gesperrt', 'Slot locked')}</span></span></div>
      {/each}
      {#if !decks.length && !loan}<p class="muted">{L('Speichere zuerst ein Deck (Reiter Decks).', 'Save a deck first (Decks tab).')}</p>{/if}
    </div>
  </div>
{/if}

<style>
  .trigger { display: grid; gap: 6px; justify-items: start; width: min(340px, 100%); padding: 8px 12px; border-radius: 12px; border: 1px solid var(--line-2); background: var(--bg-2); color: var(--text); font: inherit; text-align: left; cursor: pointer; transition: border-color .2s var(--ease-snap), transform .25s var(--spring-snappy); }
  .trigger:hover { border-color: var(--accent); }
  .t-head { display: flex; align-items: center; gap: 8px; width: 100%; }
  .chg { margin-left: auto; font-size: .8rem; font-weight: 700; color: var(--accent); }
  .minis { display: flex; gap: 3px; pointer-events: none; }
  .back { position: fixed; inset: 0; z-index: 400; background: #000a; animation: fade .25s var(--ease-snap) backwards; }
  .modal { position: fixed; z-index: 401; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(560px, calc(100% - 20px)); max-height: 88dvh; display: grid; grid-template-rows: auto minmax(0, 1fr); gap: 12px; padding: 18px 16px; border-radius: 22px; background: var(--surface); border: 1px solid var(--line-2); box-shadow: 0 30px 80px -20px #000d; animation: pop .45s var(--spring-snappy) backwards; }
  header { display: flex; align-items: center; justify-content: space-between; }
  h2 { margin: 0; font-size: 1.2rem; }
  .x { font-size: 1.2rem; line-height: 1; min-width: 36px; }
  .list { display: grid; gap: 10px; overflow-y: auto; align-content: start; padding: 2px; }
  .deck { display: grid; gap: 8px; justify-items: start; padding: 12px; border-radius: 16px; border: 1px solid var(--line-2); background: var(--surface-2); color: var(--text); font: inherit; text-align: left; cursor: pointer; animation: rise .4s var(--spring-snappy) backwards; animation-delay: calc(var(--i, 0) * 50ms); transition: border-color .2s var(--ease-snap), transform .25s var(--spring-snappy); }
  .deck.sel { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent); }
  .deck:disabled { opacity: .55; cursor: default; }
  .deck.locked { opacity: .6; border-style: dashed; cursor: default; }
  .dh { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  @media (hover: hover) and (pointer: fine) { .deck:hover:not(:disabled):not(.locked) { transform: translateY(-2px); border-color: var(--accent); } }
  @keyframes fade { from { opacity: 0; } }
  @keyframes pop { from { transform: translate(-50%, -46%) scale(.96); opacity: 0; } }
  @keyframes rise { from { transform: translateY(14px); opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .back, .modal, .deck { animation: none; } .trigger, .deck { transition: none; } }
</style>
