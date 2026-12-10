<script lang="ts">
  // Daily bot tournament: eight in a bracket (four left, four right, the winner in the middle), entry, next match, status.
  import CardIcon from '../CardIcon.svelte';
  import DeckPicker from './DeckPicker.svelte';
  import Bracket from './Bracket.svelte';
  import FirstPrize from './FirstPrize.svelte';
  import { collection } from '../../lib/cards.svelte';
  import { BUDGET, L, deckCost, fmt, mmss, type Cup, type State } from './rules';

  let { cup, data, now, balance, busy, onenter, onnext }: {
    cup: Cup | null; data: State; now: number; balance: number; busy: boolean; onenter: (slot: number) => void; onnext: () => void;
  } = $props();

  const entry = $derived(cup?.entry ?? null);

  const ROUND = $derived([L('Viertelfinale', 'Quarter-finals'), L('Halbfinale', 'Semi-finals'), L('Finale', 'Final')]);
  const budget = $derived(data.budget ?? BUDGET);
  const resting = (x: { rest_until?: string | null }) => (x.rest_until ? Math.max(0, Math.ceil((Date.parse(x.rest_until) - now) / 1000)) : 0);
  const usable = (x: State['decks'][number]) => !resting(x) && deckCost(x.cards) <= budget && !(collection.loaded && x.cards.some((id) => !(collection.qty[id] > 0)));
  let chosen = $state<number | null>(null);
  const slot = $derived(chosen ?? data.decks.find(usable)?.slot ?? 0);
  const canEnter = $derived(!!cup && balance >= cup.fee && slot > 0 && !busy);
</script>

<div class="ui-head"><h2>{L('Tagesturnier', 'Daily tournament')}</h2><span class="ui-sub muted">{L('gegen 7 Bots, ein Turnier pro Tag', 'against 7 bots, one per day')}</span></div>

{#if !cup}
  <p class="muted">{L('Lädt …', 'Loading …')}</p>
{:else}
  <div class="info cpanel">
    <span class="chips">
      <span class="ui-badge"><CardIcon name="credits" size={14} />{L('Startgeld', 'Entry')} {fmt(cup.fee)}</span>
      <span class="ui-badge gold"><CardIcon name="trophy" size={14} />{L('Sieger', 'Winner')} {fmt(cup.prizes.win)}</span>
      <span class="ui-badge">{L('Finalist', 'Runner-up')} {fmt(cup.prizes.final)}</span>
      <span class="ui-badge">{L('Halbfinale', 'Semi-final')} {fmt(cup.prizes.semi)}</span>
    </span>

    {#if !entry}
      <div class="enter">
        {#if data.decks.length}
          <div class="pk"><small class="muted">{L('Dein Deck', 'Your deck')}</small><DeckPicker decks={data.decks} value={slot} onpick={(n) => (chosen = n)} {budget} /></div>
        {:else}<small class="muted">{L('Speichere zuerst ein Deck (Reiter Decks).', 'Save a deck first (Decks tab).')}</small>{/if}
        <button class="btn primary go" disabled={!canEnter} onclick={() => onenter(slot)}>{L('Antreten', 'Enter')} · {fmt(cup.fee)}</button>
        {#if balance < cup.fee}<small class="muted">{L('Zu wenig Credits für das Startgeld.', 'Not enough credits for the entry fee.')}</small>{/if}
      </div>
    {:else if entry.status === 'playing'}
      <div class="enter">
        <span class="ui-badge accent"><CardIcon name="clock" size={13} />{L('Läuft', 'Running')}: {ROUND[Math.min(entry.round, 3) - 1]}</span>
        <button class="btn primary go" disabled={busy} onclick={onnext}>{L('Nächste Partie', 'Next match')}</button>
      </div>
    {:else if entry.status === 'won'}
      <div class="enter"><span class="ui-badge gold"><CardIcon name="trophy" size={14} />{L('Turniersieg!', 'Tournament win!')}{entry.prize ? ` +${fmt(entry.prize)}` : ''}</span><small class="muted">{L('Morgen gibt es ein neues Turnier. Dein Deck ruht kurz.', 'A new tournament starts tomorrow. Your deck rests briefly.')}</small></div>
    {:else}
      <div class="enter"><span class="ui-badge warn">{L('Ausgeschieden', 'Knocked out')}{entry.prize ? ` · +${fmt(entry.prize)}` : ''}</span><small class="muted">{L('Morgen gibt es ein neues Turnier. Dein Deck ruht kurz.', 'A new tournament starts tomorrow. Your deck rests briefly.')}</small></div>
    {/if}
  </div>

  {#if entry?.first_win}<FirstPrize won={entry.first_win} />{:else if cup.first && !cup.first.got}<FirstPrize first={cup.first} />{/if}
  {#if entry}<Bracket seats={entry.bracket} results={entry.results} />{/if}
{/if}

<style>
  .info { display: grid; gap: 12px; justify-items: center; margin-bottom: 14px; }
  .chips { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; }
  .enter { display: grid; gap: 8px; justify-items: center; text-align: center; }
  .pk { display: grid; gap: 4px; justify-items: center; }
  .go { min-height: 48px; padding-inline: 28px; }

</style>
