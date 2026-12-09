<script lang="ts">
  // Decks tab: five slots (locked ones show how to open them) and the deck editor with the budget bar.
  import BetlyCard from '../BetlyCard.svelte';
  import CardIcon from '../CardIcon.svelte';
  import DeckEditor from './DeckEditor.svelte';
  import { collection, toCard } from '../../lib/cards.svelte';
  import { BUDGET, DEF, L, cost, deckCost, fmt, mmss, SLOTS_DEFAULT, type State } from './rules';

  let { data, now, busy, onsave, onbuy }: {
    data: State; now: number; busy: boolean;
    onsave: (slot: number, name: string, cards: string[]) => Promise<boolean>; onbuy: () => void;
  } = $props();

  const slots = $derived(data.slots ?? SLOTS_DEFAULT);
  const budget = $derived(data.budget ?? BUDGET);
  const missing = (ids: string[]) => collection.loaded && ids.some((id) => !(collection.qty[id] > 0));
  const left = (d: { rest_until?: string | null }) => (d.rest_until ? Math.max(0, Math.ceil((Date.parse(d.rest_until) - now) / 1000)) : 0);

  /** Slot n is open: 1-2 always, 3 and 4 after their stage, 5 once bought. */
  const isOpen = (n: number) => n <= 2 || (n === 5 ? slots.bought : data.cleared.includes(slots.unlock[String(n)] ?? 99));

  let edit = $state<number | null>(null);
  const tiny = 52;
</script>

{#snippet thumb(id: string, w: number)}
  <span class="th"><BetlyCard card={toCard(DEF[id])} width={w} strength={0} /><b class="cost mono" class:hi={cost(DEF[id]) >= 4} title={L('Deck-Kosten', 'Deck cost')}>{cost(DEF[id])}</b></span>
{/snippet}

{#if !edit}
  <div class="ui-head"><h2>{L('Meine Decks', 'My decks')}</h2><span class="ui-sub muted">{L(`6 Karten, höchstens ${budget} Kosten`, `6 cards, ${budget} cost at most`)}</span></div>
  <div class="slots">
    {#each [1, 2, 3, 4, 5] as n (n)}
      {@const x = data.decks.find((k) => k.slot === n)}
      {#if isOpen(n)}
        <button class="slot cpanel" class:empty={!x} onclick={() => (edit = n)}>
          <span class="top">
            <b>{x ? x.name : `${L('Platz', 'Slot')} ${n}`}</b>
            {#if x}
              <span class="ui-badge" class:warn={deckCost(x.cards) > budget}>{deckCost(x.cards)}/{budget}</span>
              {#if left(x)}<span class="ui-badge warn mono"><CardIcon name="clock" size={13} />{L('ruht noch', 'rests')} {mmss(left(x))}</span>{/if}
              {#if missing(x.cards)}<span class="ui-badge warn">{L('Karte fehlt', 'Card missing')}</span>{/if}
            {/if}
          </span>
          {#if x}<span class="row">{#each x.cards as id (id)}{@render thumb(id, tiny)}{/each}</span>
          {:else}<span class="muted add">+ {L('Deck bauen', 'Build a deck')}</span>{/if}
        </button>
      {:else}
        <div class="slot cpanel locked">
          <span class="lock"><CardIcon name="lock" size={22} /></span>
          <span class="why">
            <b>{L('Platz', 'Slot')} {n}</b>
            {#if n === 5}
              <span class="muted">{L('Gegen Credits freischalten', 'Unlock with credits')}</span>
              {#if isOpen(4)}
                <button class="btn sm primary" disabled={busy} onclick={onbuy}><CardIcon name="credits" size={14} />{fmt(slots.price)} {L('Credits kaufen', 'credits: buy')}</button>
              {:else}
                <button class="btn sm primary" disabled><CardIcon name="credits" size={14} />{fmt(slots.price)} {L('Credits kaufen', 'credits: buy')}</button>
                <span class="ui-badge warn">{L('erst Platz 4 freischalten', 'unlock slot 4 first')}</span>
              {/if}
            {:else}
              <span class="ui-badge gold"><CardIcon name="trophy" size={13} />{L(`Stufe ${slots.unlock[String(n)] ?? (n === 3 ? 4 : 8)} gewinnen`, `Beat stage ${slots.unlock[String(n)] ?? (n === 3 ? 4 : 8)}`)}</span>
            {/if}
          </span>
        </div>
      {/if}
    {/each}
  </div>
{:else}
  <DeckEditor {data} slot={edit} {busy} {onsave} onclose={() => (edit = null)} />
{/if}

<style>
    .slots { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(340px, 100%), 1fr)); gap: 10px; }
  .slot { display: grid; gap: 10px; justify-items: center; align-content: center; min-height: 92px; min-width: 0; padding: 12px 8px; color: var(--text); font: inherit; cursor: pointer; text-align: center; transition: transform .25s var(--spring-snappy), border-color .2s var(--ease-snap); }
  button.slot:hover { border-color: var(--accent); }
  .slot.empty { border-style: dashed; background: none; }
  .add { font-weight: 600; }
  .top { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 6px 8px; }
  .row { display: flex; justify-content: center; gap: 4px; }
  .locked { grid-auto-flow: column; justify-content: start; justify-items: start; align-items: center; gap: 14px; padding-inline: 16px; cursor: default; opacity: .8; border-style: dashed; text-align: left; }
  .lock { display: grid; place-items: center; width: 46px; height: 46px; border-radius: 50%; background: var(--bg-2); border: 1px solid var(--line-2); color: var(--muted); }
  .why { display: grid; gap: 6px; justify-items: start; }

  .th { position: relative; display: inline-block; line-height: 0; }
  .cost { position: absolute; left: 3px; top: 3px; display: grid; place-items: center; min-width: 20px; height: 20px; padding: 0 3px; border-radius: 999px; background: #0c0d12e8; color: #fff; border: 1px solid #fff5; font-size: .72rem; line-height: 1; }
  .cost.hi { background: var(--gold); color: #1d1505; border-color: #fff8; }

  @media (hover: hover) and (pointer: fine) { button.slot:hover { transform: translateY(-3px); } }
  @media (prefers-reduced-motion: reduce) { .slot { transition: none; } }
</style>
