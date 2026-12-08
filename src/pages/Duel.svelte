<script lang="ts">
  // Quartett-Duell, first version: against a bot, no stake. Cards come from the own collection, nothing changes hands.
  import { onDestroy, onMount } from 'svelte';
  import BetlyCard from '../components/BetlyCard.svelte';
  import { CARD_SET_1, CARD_ACH, STAT_LABELS, type SetCardDef } from '../lib/cardSet1';
  import { collection, loadCollection, toCard } from '../lib/cards.svelte';
  import { account } from '../lib/account.svelte';
  import { settings } from '../lib/state.svelte';
  import { sfx } from '../lib/sfx';
  import { newDuel, play, over, winner, botPick, values, ROUNDS, type Duel, type Side } from '../games/duel';

  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  const ALL = [...CARD_SET_1, ...CARD_ACH];
  let d = $state<Duel | null>(null);
  let shown = $state<{ me: SetCardDef; bot: SetCardDef; k: number; w: Side | null } | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let wide = $state(innerWidth), high = $state(innerHeight);

  $effect(() => { if (account.user && !collection.loaded) loadCollection(); });
  const owned = $derived(ALL.filter((c) => (collection.qty[c.id] ?? 0) > 0).map((c) => c.id));
  // small enough that the value buttons stay on screen below the cards
  const cardW = $derived(Math.max(140, Math.floor(Math.min(250, (wide - 60) / 2, (high - 580) * (5 / 7)))));

  function start() {
    clearTimeout(timer);
    d = newDuel(ALL, owned);
    shown = null;
    sfx('shuffle');
  }
  function choose(k: number) {
    if (!d || shown || over(d)) return;
    const me = d.me[d.round], bot = d.bot[d.round];
    const w = play(d, k);
    shown = { me, bot, k, w };
    sfx(w === 'me' ? 'win' : w === 'bot' ? 'lose' : 'stop');
  }
  function next() {
    if (!shown || !d) return;
    shown = null;
    sfx('card');
    botTurn();
  }
  function botTurn() {
    clearTimeout(timer);
    if (d && !over(d) && d.turn === 'bot') timer = setTimeout(() => choose(botPick(d!.bot[d!.round])), 1100);
  }
  function key(e: KeyboardEvent) {
    if (e.repeat || (e.target as HTMLElement).closest('input, select, textarea, button, a')) return;
    if (['1', '2', '3'].includes(e.key) && d?.turn === 'me') choose(+e.key - 1);
    else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (shown) next(); else if (!d) start(); }
  }
  onMount(() => scrollTo(0, 0));
  onDestroy(() => clearTimeout(timer));

  // the cards on the table: the pair just played, else the next one (the bot's stays face down)
  const mine = $derived(shown?.me ?? (d && !over(d) ? d.me[d.round] : null));
  const theirs = $derived(shown?.bot ?? (d && !over(d) ? d.bot[d.round] : null));
  const label = (c: SetCardDef, k: number) => (k === 0 ? L('Kraft', 'Power') : STAT_LABELS[c.group] ? L(...STAT_LABELS[c.group]![k - 1]) : L(`Wert ${k}`, `Value ${k}`));
  const end = $derived(d && over(d) && !shown ? winner(d) : undefined);
</script>

<svelte:window onkeydown={key} bind:innerWidth={wide} bind:innerHeight={high} />

<section class="duel">
  <header>
    <h1>{L('Quartett-Duell', 'Card Duel')}</h1>
    {#if d}
      <div class="score mono" aria-live="polite"><span class="me">{L('Du', 'You')} {d.won.me}</span><span class="muted">{Math.min(d.round + (shown ? 0 : 1), ROUNDS)}/{ROUNDS}{#if d.pot} · {L('Topf', 'Pot')} {d.pot}{/if}</span><span class="bot">Bot {d.won.bot}</span></div>
    {/if}
  </header>

  {#if !d}
    <div class="intro panel">
      <p>{L('10 Karten gegen den Bot. Wähle einen Wert, der höhere gewinnt beide Karten. Deine Sammlung bleibt, wie sie ist.', '10 cards against the bot. Pick a value, the higher one takes both cards. Your collection stays as it is.')}</p>
      <button class="btn primary" onclick={start}>{L('Duell starten', 'Start duel')}</button>
      {#if owned.length < ROUNDS}<span class="muted small">{L(`Du hast ${owned.length} verschiedene Karten, der Rest wird geliehen.`, `You own ${owned.length} different cards, the rest is on loan.`)}</span>{/if}
    </div>
  {:else if end !== undefined}
    <div class="intro panel">
      <h2>{end === 'me' ? L('Gewonnen!', 'You win!') : end === 'bot' ? L('Der Bot gewinnt', 'The bot wins') : L('Unentschieden', 'Draw')}</h2>
      <p class="mono">{d.won.me} : {d.won.bot}</p>
      <button class="btn primary" onclick={start}>{L('Noch ein Duell', 'Play again')}</button>
    </div>
  {:else if mine && theirs}
    <div class="table">
      <figure class:win={shown?.w === 'me'} class:lose={shown?.w === 'bot'}>
        {#key mine.id}<BetlyCard card={toCard(mine)} width={cardW} />{/key}
        <figcaption>{L('Deine Karte', 'Your card')}</figcaption>
      </figure>
      <figure class:win={shown?.w === 'bot'} class:lose={shown?.w === 'me'}>
        {#key theirs.id + !!shown}<BetlyCard card={toCard(theirs)} width={cardW} back={!shown} />{/key}
        <figcaption>Bot</figcaption>
      </figure>
    </div>
    <div class="vals">
      {#each values(mine) as v, k}
        <button class="val" class:picked={shown?.k === k} disabled={!!shown || d.turn !== 'me'} onclick={() => choose(k)}>
          <small>{label(mine, k)}</small>
          <b class="mono">{v}{#if shown?.k === k} : {values(theirs)[k]}{/if}</b>
          <kbd>{k + 1}</kbd>
        </button>
      {/each}
    </div>
    <div class="status" aria-live="polite">
      {#if shown}
        <strong>{shown.w === 'me' ? L('Dein Stich', 'You take them') : shown.w === 'bot' ? L('Stich für den Bot', 'The bot takes them') : L('Gleichstand, ab in den Topf', 'Tie, into the pot')}</strong>
        <button class="btn primary sm" onclick={next}>{over(d) ? L('Ergebnis', 'Result') : L('Weiter', 'Next')}</button>
      {:else if d.turn === 'me'}
        <span class="muted">{L('Wähle deinen Wert.', 'Pick your value.')}</span>
      {:else}
        <span class="muted">{L('Der Bot wählt …', 'The bot is choosing …')}</span>
      {/if}
    </div>
  {/if}
</section>

<style>
  .duel { display: grid; justify-items: center; gap: 16px; padding: 18px 0 48px; }
  header { display: grid; justify-items: center; gap: 6px; }
  @media (max-height: 900px) { .duel { gap: 10px; padding-top: 8px; } h1 { font-size: 1.5rem; } }
  h1 { margin: 0; font-size: clamp(1.6rem, 3.4vw, 2.4rem); letter-spacing: -0.04em; }
  .score { display: flex; gap: 18px; align-items: baseline; font-size: 1.05rem; }
  .score .me { color: var(--gold); }
  .intro { display: grid; justify-items: center; gap: 12px; text-align: center; padding: 28px; max-width: 460px; }
  .intro p { margin: 0; color: var(--muted); }
  .table { display: flex; gap: clamp(10px, 4vw, 56px); justify-content: center; }
  figure { margin: 0; display: grid; justify-items: center; gap: 8px; transition: transform 0.4s var(--spring-snappy), opacity 0.3s var(--ease-snap), filter 0.3s var(--ease-snap); }
  figure.win { transform: translateY(-10px) scale(1.03); filter: drop-shadow(0 0 22px color-mix(in srgb, var(--gold) 65%, transparent)); }
  figure.lose { opacity: 0.55; transform: scale(0.96); }
  figcaption { font-size: 0.8rem; color: var(--muted); }
  .vals { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; width: min(520px, 100%); }
  .val { position: relative; display: grid; gap: 2px; justify-items: center; padding: 12px 8px; border-radius: 16px; border: 1px solid var(--line-2); background: var(--surface); color: var(--text); cursor: pointer; transition: transform 0.2s var(--ease-snap), border-color 0.2s var(--ease-snap); }
  .val:disabled { cursor: default; opacity: 0.6; }
  .val.picked { opacity: 1; border-color: var(--gold); }
  .val small { font-size: 0.7rem; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); }
  .val b { font-size: 1.5rem; }
  .val kbd { position: absolute; top: 6px; right: 8px; font-size: 0.65rem; opacity: 0.5; }
  @media (hover: hover) and (pointer: fine) { .val:not(:disabled):hover { transform: translateY(-3px); border-color: var(--gold); } }
  @media (max-width: 600px) { .val kbd { display: none; } }
  .status { display: flex; gap: 12px; align-items: center; min-height: 36px; }
  .small { font-size: 0.8rem; }
  @media (prefers-reduced-motion: reduce) { figure, .val { transition: none; } }
</style>
