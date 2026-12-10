<script lang="ts">
  // Player tournament: eight seats, a countdown while gathering, bracket + my next match while playing, prize when done.
  import { onMount } from 'svelte';
  import Bracket from './Bracket.svelte';
  import DeckPicker from './DeckPicker.svelte';
  import FirstPrize from './FirstPrize.svelte';
  import CardIcon from '../CardIcon.svelte';
  import { collection } from '../../lib/cards.svelte';
  import { BUDGET, L, deckCost, fmt, type PCState, type State } from './rules';

  let { pc, data, now, balance, busy, onjoin, onleave, onnext, oncollect, onopen, onrefresh }: {
    pc: PCState | null; data: State; now: number; balance: number; busy: boolean;
    onjoin: (slot: number) => void; onleave: () => void; onnext: () => void; oncollect: () => void; onopen: (duel: string) => void; onrefresh: () => void;
  } = $props();

  // refresh every 10 s, only while this view is on screen and a tournament is gathering or playing
  onMount(() => {
    const id = setInterval(() => { if (!document.hidden && (pc?.mine?.status === 'gather' || pc?.mine?.status === 'playing')) onrefresh(); }, 10000);
    return () => clearInterval(id);
  });

  const mine = $derived(pc?.mine ?? null);
  const hms = (s: number) => `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  const secs = (iso: string | null | undefined) => (iso ? Math.max(0, Math.ceil((Date.parse(iso) - now) / 1000)) : 0);
  const ROUND = $derived([L('Viertelfinale', 'Quarter-finals'), L('Halbfinale', 'Semi-finals'), L('Finale', 'Final')]);

  const budget = $derived(data.budget ?? BUDGET);
  const usable = (x: State['decks'][number]) => deckCost(x.cards) <= budget && !(collection.loaded && x.cards.some((id) => !(collection.qty[id] > 0)));
  let chosen = $state<number | null>(null);
  const slot = $derived(chosen ?? data.decks.find(usable)?.slot ?? 0);
  const canJoin = $derived(!!pc && balance >= pc.fee && slot > 0 && !busy);
  const gather = $derived(mine?.status === 'gather');
  const open = $derived(!mine || (mine.status === 'done' && mine.paid));
  const lobby = $derived(pc?.lobby ?? { n: 0, names: [], starts_at: null });
  const startsAt = $derived(mine?.starts_at ?? lobby.starts_at);
  const nPl = $derived(gather ? mine!.n : lobby.n);
  const place = $derived(!mine ? '' : mine.champion ? L('Turniersieger!', 'Tournament winner!') : mine.out ? L(`Ausgeschieden: ${ROUND[mine.out - 1]}`, `Knocked out: ${ROUND[mine.out - 1]}`) : L('Beendet', 'Finished'));
</script>

<div class="ui-head"><h2>{L('Spieler-Turnier', 'Player tournament')}</h2><span class="ui-sub muted">{L('8 Plätze, Bots füllen auf', '8 seats, bots fill up')}</span></div>

{#if !pc}
  <p class="muted">{L('Lädt …', 'Loading …')}</p>
{:else}
  <div class="info cpanel">
    <span class="chips">
      <span class="ui-badge"><CardIcon name="credits" size={14} />{L('Startgeld', 'Entry')} {fmt(pc.fee)}</span>
      {#if mine}<span class="ui-badge gold"><CardIcon name="trophy" size={14} />{L('Topf', 'Pot')} {fmt(mine.pot)}</span>{/if}
    </span>
    <small class="muted rules">{L(`Alle Startgelder sind der Topf (Sieger ${pc.weights.win} Teile, Finalist ${pc.weights.final}, Halbfinale je ${pc.weights.semi}). Pro Partie ${pc.clock_hours} Stunden Bedenkzeit. Dein Deck gilt für das ganze Turnier.`, `All entry fees form the pot (winner ${pc.weights.win} shares, runner-up ${pc.weights.final}, semi-final ${pc.weights.semi} each). ${pc.clock_hours} hours of thinking time per match. Your deck is locked in for the whole tournament.`)}</small>

    {#if gather}
      <div class="seats" role="img" aria-label={L(`${nPl} von 8 Plätzen belegt`, `${nPl} of 8 seats taken`)}>
        {#each Array(8) as _, i (i)}<span class="seat" class:full={i < nPl} title={lobby.names[i] ?? ''}>{i < nPl ? (lobby.names[i] ?? '·') : ''}</span>{/each}
      </div>
      <b>{nPl} / 8 {L('Plätze', 'seats')}</b>
      {#if nPl >= 2 && secs(startsAt) > 0}
        <span class="ui-badge accent"><CardIcon name="clock" size={13} />{L('Start in', 'Starts in')} {hms(secs(startsAt))}</span>
      {:else}
        <span class="ui-badge"><CardIcon name="clock" size={13} />{L('wartet auf einen zweiten Spieler', 'waiting for a second player')}</span>
      {/if}
      <small class="muted">{L('Mit 8 Spielern geht es sofort los. Vorher kannst du zurücktreten (Geld zurück).', 'With 8 players it starts at once. You can withdraw before (fee refunded).')}</small>
      <button class="btn" disabled={busy} onclick={onleave}>{L('Zurücktreten', 'Withdraw')}</button>

    {:else if mine?.status === 'playing'}
      {@const m = mine.match}
      <span class="ui-badge accent"><CardIcon name="clock" size={13} />{L('Läuft', 'Running')}: {ROUND[Math.min(mine.round, 3) - 1]}</span>
      {#if m}
        <div class="next">
          <small class="muted">{L('Deine nächste Partie', 'Your next match')}</small>
          <b>{m.opp}</b>
          {#if m.kind === 'bot'}
            <small class="muted">{L('Bot', 'Bot')}{m.deadline ? ` · ${L('noch', 'left')} ${hms(secs(m.deadline))}` : ''}</small>
            <button class="btn primary go" disabled={busy} onclick={onnext}>{L('Partie starten', 'Start match')}</button>
          {:else}
            <span class="ui-badge" class:hot={m.turn === 'me'}>{m.turn === 'me' ? L('Du bist dran', 'Your turn') : L('Gegner ist dran', 'Their turn')}</span>
            <button class="btn primary go" disabled={busy || !m.duel} onclick={() => m.duel && onopen(m.duel)}>{L('Partie öffnen', 'Open match')}</button>
          {/if}
        </div>
      {:else}
        <small class="muted">{L('Warte auf die anderen Partien dieser Runde.', 'Waiting for the other matches of this round.')}</small>
      {/if}

    {:else if mine?.status === 'done'}
      <span class="ui-badge" class:gold={mine.champion} class:warn={!mine.champion}>{#if mine.champion}<CardIcon name="trophy" size={14} />{/if}{place}</span>
      <b>{mine.prize ? `+${fmt(mine.prize)}` : L('Kein Preis', 'No prize')}</b>
      {#if !mine.paid}
        <button class="btn primary go" disabled={busy} onclick={oncollect}>{L('Abholen', 'Collect')}</button>
      {:else}<small class="muted">{L('Abgeholt.', 'Collected.')}</small>{/if}
    {/if}

    {#if open}
      <div class="enter">
        {#if data.decks.length}
          <div class="pk"><small class="muted">{L('Dein Deck', 'Your deck')}</small><DeckPicker decks={data.decks} value={slot} onpick={(n) => (chosen = n)} {budget} rests={false} /></div>
        {:else}<small class="muted">{L('Speichere zuerst ein Deck (Reiter Decks).', 'Save a deck first (Decks tab).')}</small>{/if}
        <button class="btn primary go" disabled={!canJoin} onclick={() => onjoin(slot)}>{mine ? L('Neu anmelden', 'Sign up again') : L('Anmelden', 'Sign up')} · {fmt(pc.fee)}</button>
        {#if balance < pc.fee}<small class="muted">{L('Zu wenig Credits für das Startgeld.', 'Not enough credits for the entry fee.')}</small>{/if}
      </div>
    {/if}
  </div>

  {#if mine?.first_win}<FirstPrize won={mine.first_win} />{/if}
  {#if mine && mine.status !== 'gather' && mine.seats.length}<Bracket seats={mine.seats} results={mine.results} />{/if}
{/if}

<style>
  .info { display: grid; gap: 12px; justify-items: center; text-align: center; margin-bottom: 14px; }
  .chips { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; }
  .rules { max-width: 52ch; }
  .enter, .next { display: grid; gap: 8px; justify-items: center; text-align: center; }
  .next { padding: 12px 16px; border-radius: 14px; background: var(--surface-2); border: 1px solid var(--accent); min-width: min(300px, 100%); }
  .pk { display: grid; gap: 4px; justify-items: center; }
  .go { min-height: 48px; padding-inline: 28px; }
  .seats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; width: min(440px, 100%); }
  .seat { min-height: 34px; display: grid; place-items: center; padding: 0 6px; border-radius: 10px; border: 1px dashed var(--line-2); font-size: .8rem; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; transition: background .3s, border-color .3s; }
  .seat.full { border-style: solid; border-color: var(--accent); background: color-mix(in srgb, var(--accent) 16%, var(--surface-2)); }
  @media (min-width: 561px) { .seats { grid-template-columns: repeat(8, minmax(0, 1fr)); } }
  @media (prefers-reduced-motion: reduce) { .seat { transition: none; } }
</style>
