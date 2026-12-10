<script lang="ts">
  // Quartett-Duell gegen Freunde mit Einsatz: the server plays it (migration 040), this only shows the state and sends the picks.
  import { onDestroy, onMount, untrack } from 'svelte';
  import BetlyCard from './BetlyCard.svelte';
  import CardIcon from './CardIcon.svelte';
  import { ALL_CARDS, type SetCardDef } from '../lib/cardSet1';
  import { toCard } from '../lib/cards.svelte';
  import { account, sb } from '../lib/account.svelte';
  import { settings, syncWallet, wallet } from '../lib/state.svelte';
  import { say, friendList, loadFriends } from '../lib/ranks.svelte';
  import { sfx } from '../lib/sfx';
  import { total, synergies, DECK, SYNERGY } from '../games/duel';
  import DeckPicker from './duel/DeckPicker.svelte';
  import { BUDGET, cardFinal, deckCost, statLabel } from './duel/rules';

  type Deck = { slot: number; name: string; cards: string[]; cost?: number };
  type Last = { mine: string; theirs: string; value: number; a: number; b: number; won: 'me' | 'opp' | null; double?: boolean };
  type FD = {
    id: string; stake: number; status: 'invited' | 'open' | 'won' | 'lost' | 'draw' | 'off'; invited_by_me: boolean;
    opp: { id: string; name: string }; deck: string[] | null; hand: string[] | null; round: number; attack: 'me' | 'opp';
    turn: 'me' | 'opp' | null; value: number | null; played: string | null; score: [number, number]; margin?: [number, number]; double?: boolean; can_double?: boolean;
    last: Last | null; created_at: string; moved_at: string;
    /** Tournament match (no stake): id of the tournament and seconds of thinking time left [me, opponent]. */
    cup?: string | null; clock?: [number, number] | null;
  };
  let { decks, budget: cap, openId = null, onhome }: { decks: Deck[]; budget?: number; openId?: string | null; onhome?: () => void } = $props();

  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  const DEF: Record<string, SetCardDef> = Object.fromEntries(ALL_CARDS.map((c) => [c.id, c]));
  const nm = (c: SetCardDef) => L(c.name[0], c.name[1]);
  const label = statLabel;
  const fmt = (n: number) => n.toLocaleString('de-CH');
  const DAY = 24 * 3600 * 1000;
  const MAX_STAKE = 1000; // server cap (migration 041)

  const WHY: Record<string, [string, string]> = {
    login: ['Bitte zuerst anmelden.', 'Please sign in first.'],
    self: ['Du kannst dich nicht selbst einladen.', 'You cannot invite yourself.'],
    friend: ['Nur Freunde können eingeladen werden.', 'Only friends can be invited.'],
    stake: ['Ungültiger Einsatz (0 bis 1 000).', 'Invalid stake (0 to 1,000).'],
    prize: ['Der Preis ist schon abgeholt.', 'The prize was already collected.'],
    account: ['Mit Einsatz geht es erst mit einem älteren, angemeldeten Konto (kein Gast).', 'With a stake you need an older, signed-in account (no guest).'],
    deck: ['Dieses Deck geht nicht (6 verschiedene eigene Karten).', 'This deck does not work (6 different cards you own).'],
    funds: ['Zu wenig Credits für den Einsatz.', 'Not enough credits for the stake.'],
    limit: ['Zu viele offene Duelle (höchstens 10).', 'Too many open duels (10 at most).'],
    duel: ['Dieses Duell läuft nicht mehr.', 'This duel is no longer running.'],
    turn: ['Du bist nicht am Zug.', 'It is not your turn.'],
    card: ['Diese Karte ist nicht auf der Hand.', 'That card is not in your hand.'],
    value: ['Ungültiger Wert.', 'Invalid value.'],
    budget: ['Das Deck ist über dem Budget.', 'The deck is over budget.'],
    double: ['Doppeln ist jetzt nicht erlaubt.', 'Doubling is not allowed now.'],
  };
  async function rpc<T>(fn: string, args?: object): Promise<T | undefined> {
    try {
      const { data: r, error } = await (await sb()).rpc(fn, args);
      if (error) throw error;
      return (r ?? null) as T;
    } catch (e) {
      const m = (e as { message?: string })?.message ?? '';
      say(WHY[m] ? L(...WHY[m]) : L('Verbindung zum Server fehlgeschlagen.', 'Could not reach the server.'));
      return undefined;
    }
  }

  let alive = true;
  let list = $state<FD[] | null>(null);
  let curId = $state<string | null>(untrack(() => openId));
  let now = $state(Date.now());
  let listAt = Date.now();
  let busy = $state(false);
  let inviting = $state(false);
  let to = $state('');
  let inSlot = $state(0);
  let stakeIn = $state(0);
  let accSlot = $state<Record<string, number>>({});
  let picked = $state<string | null>(null);
  let dbl = $state(false);
  let reveal = $state<Last | null>(null);
  let width = $state(340);
  onDestroy(() => (alive = false));

  const cur = $derived(list?.find((x) => x.id === curId) ?? null);
  const friends = $derived((friendList.list ?? []).filter((f) => f.state === 'friend'));
  const shown = $derived(list?.filter((x) => !x.cup) ?? []);
  const incoming = $derived(shown.filter((x) => x.status === 'invited' && !x.invited_by_me));
  const outgoing = $derived(shown.filter((x) => x.status === 'invited' && x.invited_by_me));
  const running = $derived(shown.filter((x) => x.status === 'open'));
  const done = $derived(shown.filter((x) => !['invited', 'open'].includes(x.status)));
  const budget = $derived(cap ?? BUDGET);
  const over = (x: Deck) => deckCost(x.cards) > budget;
  /** First deck that fits the budget (0 = none): the default for invitations. */
  const okSlot = $derived(decks.find((x) => !over(x))?.slot ?? 0);
  const maxStake = $derived(Math.min(MAX_STAKE, Math.max(0, Math.floor(wallet.balance))));

  /** Take over a fresh list; a new round while a duel is on the table triggers the reveal of its last result. */
  function take(l: FD[]) {
    const old = cur;
    list = l; listAt = Date.now();
    const n = l.find((x) => x.id === curId);
    if (old && n && n.round > old.round && n.last) { reveal = n.last; picked = null; dbl = false; sfx(n.last.won === 'me' ? 'win' : n.last.won === 'opp' ? 'lose' : 'stop'); }
    if (n && old && old.status === 'open' && n.status !== 'open') syncWallet();
  }
  async function load() {
    const r = await rpc<FD[]>('fd_list');
    if (r && alive) take(r);
  }
  $effect(() => {
    if (!account.user) return;
    load(); loadFriends();
    if (!inSlot) inSlot = okSlot;
  });
  // an opened duel that is not in the list (any more): back to where we came from
  $effect(() => { if (openId && list && !cur) onhome?.(); });
  onMount(() => {
    const tick = setInterval(() => (now = Date.now()), 1000);
    const id = setInterval(() => { if (!document.hidden && account.user && list?.some((x) => x.turn === 'opp' && x.status === 'open')) load(); }, 5000);
    return () => { clearInterval(id); clearInterval(tick); };
  });

  async function act(fn: string, args: object, wallet_ = false) {
    if (busy) return undefined;
    busy = true;
    const r = await rpc<FD>(fn, args);
    busy = false;
    if (!alive) return undefined;
    if (r === undefined) { load(); return undefined; }
    if (wallet_) syncWallet();
    return r;
  }
  async function invite() {
    if (!to) return;
    const r = await act('fd_invite', { p_to: to, p_slot: inSlot, p_stake: Math.max(0, Math.min(MAX_STAKE, Math.floor(stakeIn) || 0)) }, true);
    if (r) { inviting = false; say(L('Einladung gesendet.', 'Invitation sent.')); load(); }
  }
  async function accept(x: FD) {
    const r = await act('fd_accept', { p_id: x.id, p_slot: accSlot[x.id] ?? okSlot }, true);
    if (r) { sfx('shuffle'); await load(); open(x.id); }
  }
  async function decline(x: FD) { if (await act('fd_leave', { p_id: x.id }, true)) load(); }
  const claim = (x: FD) => !x.cup && x.status === 'open' && x.turn === 'opp' && Date.now() - Date.parse(x.moved_at) > DAY;
  async function leave(x: FD) {
    const msg = x.cup
      ? L('Wirklich aufgeben? Du scheidest aus dem Turnier aus.', 'Really give up? You drop out of the tournament.')
      : claim(x)
      ? L('Der Gegner ist seit über 24 Stunden am Zug. Duell für dich beenden und beide Einsätze nehmen?', 'Your opponent has been on the move for over 24 hours. End the duel in your favour and take both stakes?')
      : L(`Wirklich aufgeben? ${x.opp.name} bekommt beide Einsätze (${fmt(2 * x.stake)}).`, `Really give up? ${x.opp.name} gets both stakes (${fmt(2 * x.stake)}).`);
    if (!confirm(msg)) return;
    if (await act('fd_leave', { p_id: x.id }, true)) { curId = null; load(); }
  }
  function open(id: string) { curId = id; picked = null; dbl = false; reveal = null; }
  function home() { if (onhome) { onhome(); return; } curId = null; load(); }
  /** Thinking time left (s) for one side, counted down since the list arrived (only the side on the move runs). */
  const left = (x: FD, i: 0 | 1) => (x.clock ? Math.max(0, Math.floor(x.clock[i] - ((i === 0 ? x.turn === 'me' : x.turn === 'opp') && x.status === 'open' ? (now - listAt) / 1000 : 0))) : null);
  const hms = (s: number) => `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  async function play(card: string, k: number) {
    if (!cur) return;
    const before = cur;
    const r = await act('fd_play', { p_id: before.id, p_card: card, p_value: k, p_double: armed });
    if (!r) return;
    list = list!.map((x) => (x.id === r.id ? r : x));
    picked = null; dbl = false;
    if (r.round > before.round && r.last) {
      reveal = r.last; sfx(r.last.won === 'me' ? 'win' : r.last.won === 'opp' ? 'lose' : 'stop');
      if (r.status !== 'open') syncWallet();
    } else sfx('card');
  }
  function tap(id: string) {
    if (!cur) return;
    if (cur.attack === 'opp') play(id, cur.value!);
    else { picked = picked === id ? null : id; sfx('card'); }
  }
  const deckDefs = $derived(cur?.deck ? cur.deck.map((id) => DEF[id]) : []);
  const syn = $derived(synergies(deckDefs));
  const sum = (id: string, k: number) => total(DEF[id], k, deckDefs, null);
  // I may double as the attacker in round 4 or 5 (the server says so with can_double; until then we guess from the round)
  const canDouble = $derived(!!cur && cur.turn === 'me' && cur.attack === 'me' && (cur.can_double ?? (cur.round === 4 || cur.round === 5)));
  const armed = $derived(dbl && canDouble);
  const age = (x: FD) => { const h = Math.floor((Date.now() - Date.parse(x.moved_at)) / 3600000); return h < 1 ? L('gerade eben', 'just now') : h < 48 ? L(`vor ${h} h`, `${h} h ago`) : L(`vor ${Math.floor(h / 24)} T`, `${Math.floor(h / 24)} d ago`); };

  const cols = $derived(width < 560 ? 3 : 6);
  const cw = $derived(Math.max(80, Math.min(128, Math.floor((width - (cols - 1) * 8) / cols) - 8)));
  const big = $derived(Math.max(100, Math.min(160, Math.floor((width - 90) / 2))));
  const tiny = $derived(Math.max(36, Math.min(52, Math.floor((width - 70) / 6))));
</script>

{#snippet card(id: string, w: number)}<BetlyCard card={toCard(DEF[id])} width={w} strength={0} />{/snippet}
{#snippet mine(id: string, w: number)}<BetlyCard card={cardFinal(id, cur?.deck ?? [], null)} width={w} strength={0} />{/snippet}
{#snippet pot(n: number)}<span class="ui-badge gold"><CardIcon name="credits" size={14} />{n ? fmt(n) : L('ohne Einsatz', 'no stake')}</span>{/snippet}
{#snippet picker(get: () => number, set: (n: number) => void)}
  <DeckPicker {decks} value={get()} onpick={set} {budget} rests={false} />
{/snippet}

<section class="fd" bind:clientWidth={width}>
  {#if !account.user}
    <p class="muted">{L('Melde dich an, um Freunde herauszufordern.', 'Sign in to challenge friends.')}</p>
  {:else if !list}
    <p class="muted">{L('Lädt …', 'Loading …')}</p>

  {:else if !cur}
    {#if !decks.length}<p class="muted center">{L('Speichere zuerst ein Deck in der Kampagne (Meine Decks).', 'Save a deck in the campaign first (My decks).')}</p>{/if}
    {#if inviting}
      <form class="box" onsubmit={(e) => { e.preventDefault(); invite(); }}>
        <label>{L('Freund', 'Friend')}
          <select bind:value={to}>
            <option value="" disabled>{friends.length ? L('Wählen …', 'Pick …') : L('Noch keine Freunde', 'No friends yet')}</option>
            {#each friends as f (f.uid)}<option value={f.uid}>{f.name}</option>{/each}
          </select>
        </label>
        <label>{L('Dein Deck', 'Your deck')}{@render picker(() => inSlot, (n) => (inSlot = n))}</label>
        <label>{L('Einsatz', 'Stake')}
          <input type="number" min="0" max={maxStake} step="10" bind:value={stakeIn} inputmode="numeric" />
        </label>
        <span class="chips">
          {#each [0, 100, 500, 1000] as n (n)}<button type="button" class="ui-badge" disabled={n > maxStake} onclick={() => (stakeIn = n)}>{n ? fmt(n) : '0'}</button>{/each}
          <button type="button" class="ui-badge" disabled={!maxStake} onclick={() => (stakeIn = maxStake)}>Max</button>
        </span>
        <small class="muted">{L('Der Einsatz wird sofort abgebucht. Wer mehr Punkte holt, bekommt beide Einsätze, bei Gleichstand geht jedem seiner zurück.', 'The stake is taken at once. Most points wins both stakes; on a tie everyone gets theirs back.')}</small>
        <span class="chips">
          <button class="btn primary" disabled={busy || !to || !inSlot} type="submit">{L('Einladen', 'Invite')}</button>
          <button class="btn" type="button" onclick={() => (inviting = false)}>{L('Abbrechen', 'Cancel')}</button>
        </span>
      </form>
    {:else}
      <button class="btn primary go" disabled={!decks.length} onclick={() => { inviting = true; to = ''; }}>{L('Freund herausfordern', 'Challenge a friend')}</button>
    {/if}

    {#if incoming.length}
      <h2 class="chead">{L('Einladungen', 'Invitations')}</h2>
      {#each incoming as x (x.id)}
        <div class="row">
          <span class="who"><b>{x.opp.name}</b> {@render pot(x.stake)}</span>
          {#if decks.length}{@render picker(() => accSlot[x.id] ?? okSlot, (n) => (accSlot[x.id] = n))}{/if}
          <span class="chips">
            <button class="btn primary sm" disabled={busy || !okSlot} onclick={() => accept(x)}>{L('Annehmen', 'Accept')}</button>
            <button class="btn sm" disabled={busy} onclick={() => decline(x)}>{L('Ablehnen', 'Decline')}</button>
          </span>
        </div>
      {/each}
    {/if}

    {#if running.length}
      <h2 class="chead">{L('Laufende Duelle', 'Running duels')}</h2>
      {#each running as x (x.id)}
        <button class="row run" class:mine={x.turn === 'me'} onclick={() => open(x.id)}>
          <span class="who"><b>{x.opp.name}</b> {@render pot(x.stake)}</span>
          <span class="mono">{x.score[0]} : {x.score[1]}</span>
          <small class="muted">{L('Runde', 'Round')} {Math.min(x.round, DECK)}/{DECK} · {age(x)}</small>
          {#if x.turn === 'me'}<span class="ui-badge hot">{L('Du bist dran', 'Your turn')}</span>{:else}<span class="ui-badge">{L('Gegner ist dran', 'Their turn')}</span>{/if}
        </button>
      {/each}
    {/if}

    {#if outgoing.length}
      <h2 class="chead">{L('Gesendet', 'Sent')}</h2>
      {#each outgoing as x (x.id)}
        <div class="row">
          <span class="who"><b>{x.opp.name}</b> {@render pot(x.stake)}</span>
          <small class="muted">{L('wartet auf Antwort', 'waiting for reply')} · {age(x)}</small>
          <button class="btn sm" disabled={busy} onclick={() => decline(x)}>{L('Zurückziehen', 'Withdraw')}</button>
        </div>
      {/each}
    {/if}

    {#if done.length}
      <h2 class="chead">{L('Letzte Ergebnisse', 'Recent results')}</h2>
      {#each done as x (x.id)}
        <div class="row">
          <span class="who"><b>{x.opp.name}</b> {@render pot(x.stake)}</span>
          <span class="mono">{x.status === 'off' ? '' : `${x.score[0]} : ${x.score[1]}`}</span>
          <span class="ui-badge" class:gold={x.status === 'won'} class:warn={x.status === 'lost'}>
            {x.status === 'won' ? L('Gewonnen', 'Won') : x.status === 'lost' ? L('Verloren', 'Lost') : x.status === 'draw' ? L('Unentschieden', 'Draw') : L('Abgesagt', 'Called off')}
          </span>
        </div>
      {/each}
    {/if}
    {#if !incoming.length && !running.length && !outgoing.length && !done.length && !inviting}
      <p class="muted center">{L('Noch keine Duelle. Lade einen Freund ein, mit oder ohne Einsatz.', 'No duels yet. Invite a friend, with or without a stake.')}</p>
    {/if}

  {:else}
    {@const d = cur}
    <button class="btn sm back" onclick={home}>← {L('Zurück', 'Back')}</button>
    <div class="score mono" aria-live="polite">
      <span class="me">{L('Du', 'You')} <b>{d.score[0]}</b></span>
      <small class="muted">{L('Runde', 'Round')} {reveal ? d.round - 1 : Math.min(d.round, DECK)}/{DECK}</small>
      <span><b>{d.score[1]}</b> {d.opp.name}</span>
    </div>
    {#if d.cup}
      {#if d.clock}<span class="ui-badge" class:warn={(left(d, 0) ?? 1) < 3600}><CardIcon name="clock" size={13} />{L('Deine Zeit', 'Your time')} {hms(left(d, 0)!)}</span> <span class="ui-badge neutral"><CardIcon name="clock" size={13} />{d.opp.name} {hms(left(d, 1)!)}</span>{/if}
    {:else}{@render pot(d.stake)}{/if}

    {#if reveal}
      {@const r = reveal}
      <div class="table" aria-live="polite">
        <small class="muted">{label(DEF[r.mine], r.value)}{label(DEF[r.mine], r.value) !== label(DEF[r.theirs], r.value) ? ` / ${label(DEF[r.theirs], r.value)}` : ''}</small>
        <div class="versus">
          <figure class:win={r.won === 'me'} class:lose={r.won === 'opp'}>{@render mine(r.mine, big)}<figcaption class="mono">{r.a}</figcaption></figure>
          <figure class="flip" class:win={r.won === 'opp'} class:lose={r.won === 'me'}>{@render card(r.theirs, big)}<figcaption class="mono">{r.b}</figcaption></figure>
        </div>
        <strong>{r.double ? '×2 · ' : ''}{r.won === 'me' ? L('Punkt für dich', 'Your point') : r.won === 'opp' ? L(`Punkt für ${d.opp.name}`, `${d.opp.name} scores`) : L('Gleichstand', 'Tie')}</strong>
        <button class="btn primary go" onclick={() => (reveal = null)}>{d.status === 'open' ? L('Weiter', 'Next') : L('Ergebnis', 'Result')}</button>
      </div>
    {:else if d.status !== 'open'}
      <div class="table result">
        <h2>{d.status === 'won' ? L('Gewonnen!', 'You win!') : d.status === 'lost' ? L('Nicht gewonnen', 'Not this time') : d.status === 'draw' ? L('Unentschieden', 'Draw') : L('Abgesagt', 'Called off')}</h2>
        {#if d.cup && d.score[0] === d.score[1] && d.status !== 'off'}<small class="muted">{L('Unentschieden: das günstigere Deck kommt weiter, sonst entscheidet das Los.', 'Draw: the cheaper deck advances, otherwise lots decide.')}</small>
        {:else if d.score[0] === d.score[1] && d.margin && d.status !== 'off'}<small class="muted">{d.margin[0] === d.margin[1] ? L('Gleichstand auch im Vorsprung: Einsätze zurück.', 'Level on lead too: stakes back.') : L(`Punkte gleich, entschieden nach Vorsprung ${d.margin[0]}:${d.margin[1]}.`, `Points level, decided by lead ${d.margin[0]}:${d.margin[1]}.`)}</small>{/if}
        <small class="muted">{d.cup ? (d.status === 'won' ? L('Du bist eine Runde weiter.', 'You advance.') : d.status === 'lost' ? L('Du bist ausgeschieden.', 'You are out.') : '') : d.status === 'won' ? L(`Du bekommst ${fmt(2 * d.stake)} Credits.`, `You get ${fmt(2 * d.stake)} credits.`) : d.status === 'draw' ? L('Jeder bekommt seinen Einsatz zurück.', 'Everyone gets their stake back.') : d.status === 'lost' ? L(`${d.opp.name} bekommt beide Einsätze.`, `${d.opp.name} takes both stakes.`) : ''}</small>
        <button class="btn" onclick={home}>{onhome ? L('Zum Turnier', 'To tournament') : L('Zur Übersicht', 'To overview')}</button>
      </div>
    {:else}
      <div class="table">
        {#if d.turn === 'opp'}
          {#if d.attack === 'me' && d.played}
            <small class="muted">{L('Dein Angriff liegt verdeckt:', 'Your attack is down:')}</small>
            {@render mine(d.played, tiny + 24)}
            <strong class="call">{label(DEF[d.played], d.value!)}</strong>
          {:else}
            <BetlyCard card={toCard(DEF[d.hand?.[0] ?? deckDefs[0].id])} back width={72} strength={0} />
          {/if}
          <small class="muted">{L(`${d.opp.name} ist am Zug …`, `Waiting for ${d.opp.name} …`)}</small>
        {:else if d.attack === 'opp'}
          <small class="muted">{L(`${d.opp.name} greift an mit`, `${d.opp.name} attacks with`)}</small>
          <strong class="call">{[...new Set((d.hand ?? []).map((id) => label(DEF[id], d.value!)))].join(' / ')}</strong>
          <small class="muted">{L('Wähle deine Karte.', 'Pick your card.')}</small>
        {:else if picked}
          <small class="muted">{nm(DEF[picked])}: {L('Wähle den Wert.', 'Pick the value.')}</small>
          <div class="vals">
            {#each [0, 1, 2] as k (k)}
              <button class="val" disabled={busy} onclick={() => play(picked!, k)}><small>{label(DEF[picked], k)}</small><b class="mono">{sum(picked, k)}</b></button>
            {/each}
          </div>
        {:else}
          <BetlyCard card={toCard(deckDefs[0])} back width={72} strength={0} />
          <small class="muted">{L('Du greifst an: Karte antippen.', 'Your attack: tap a card.')}</small>
        {/if}
      </div>
      <div class="chips">
        <button class="ui-badge trump" class:sel={armed} aria-pressed={armed} disabled={!canDouble} onclick={() => (dbl = !dbl)} title={L('Nur in Runde 4 und 5, wenn du angreifst, einmal pro Duell', 'Only in round 4 and 5 when you attack, once per duel')}><CardIcon name="spark" size={14} />{armed ? L('Doppel ×2 gesetzt', 'Double ×2 set') : canDouble ? L('Doppel ×2', 'Double ×2') : L('Doppel nicht jetzt', 'Double not now')}</button>
        {#if d.double}<span class="ui-badge warn">×2 {L('diese Runde', 'this round')}</span>{/if}
        {#if d.margin}<span class="ui-badge neutral mono">{L('Vorsprung', 'Lead')} {d.margin[0]}:{d.margin[1]}</span>{/if}
      </div>
      <div class="grid hand" style="--cols:{cols}">
        {#each d.hand ?? [] as id (id)}
          <button class="pick" class:sel={picked === id} disabled={busy || d.turn !== 'me'} aria-label={nm(DEF[id])} onclick={() => tap(id)}>
            {@render mine(id, cw)}
            <span class="nums mono">{#each [0, 1, 2] as k (k)}<span class:hl={d.attack === 'opp' && d.value === k}>{sum(id, k)}</span>{/each}</span>
            {#if syn.includes(DEF[id].group)}<i class="ui-badge gold">{L('Gruppe', 'Group')} +{SYNERGY}</i>{/if}
          </button>
        {/each}
      </div>
      <button class="btn sm ghost" disabled={busy} onclick={() => leave(d)}>
        {d.cup ? L('Aufgeben (du scheidest aus dem Turnier aus)', 'Give up (you drop out of the tournament)') : claim(d) ? L('Gegner ist 24 h nicht am Zug: Sieg beanspruchen', 'Opponent idle for 24 h: claim the win') : L('Aufgeben (Gegner bekommt beide Einsätze)', 'Give up (opponent gets both stakes)')}
      </button>
    {/if}
  {/if}
</section>

<style>
  .fd { display: flex; flex-direction: column; align-items: center; gap: 12px; }
  .chead { align-self: stretch; margin: 6px 0 0; }
  h2 { margin: 0; font-size: 1.05rem; font-weight: 650; letter-spacing: -0.01em; }
  .back { align-self: flex-start; }
  .center { text-align: center; }
  .go { min-height: 48px; padding-inline: 28px; }
  .chips { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 6px; }

  .box { align-self: stretch; display: grid; gap: 10px; padding: 12px; border-radius: 14px; border: 1px solid var(--line-2); background: var(--surface-2); justify-items: stretch; }
  .box label { display: grid; gap: 4px; font-size: .85rem; color: var(--muted); }
  .nums { display: flex; gap: 8px; font-size: .9rem; }
  .nums .hl { color: var(--accent); font-weight: 800; }
  .pick .ui-badge { font-size: .62rem; padding: 0 6px; font-style: normal; }
  select, input { min-height: 40px; padding: 0 12px; border-radius: 10px; border: 1px solid var(--line-2); background: var(--bg-2); color: var(--text); font: inherit; font-size: 16px; min-width: 0; }
  .box .chips { justify-content: flex-start; }
  .row { align-self: stretch; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; padding: 10px 12px; border-radius: 14px; border: 1px solid var(--line-2); background: var(--surface-2); color: var(--text); font: inherit; text-align: left; }
  button.row { cursor: pointer; }
  .row.mine { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent); }
  .who { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; }

  .grid { align-self: stretch; display: grid; grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); gap: 8px; }
  .pick { position: relative; display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 3px 0; border: 2px solid transparent; border-radius: 12px; background: none; color: var(--text); font: inherit; cursor: pointer; transition: transform .2s var(--ease-snap); }
  .pick.sel { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 16%, transparent); }
  .pick:disabled { opacity: .6; cursor: default; }
  .pick :global(.card) { pointer-events: none; }

  .score { display: flex; align-items: baseline; gap: 20px; font-size: 1.05rem; }
  .score b { font-size: 1.7rem; }
  .score .me { color: var(--gold); }
  .table { align-self: stretch; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; min-height: 148px; }
  .call { font-size: 2.2rem; letter-spacing: -.03em; color: var(--gold); line-height: 1.1; }
  .vals { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; width: min(460px, 100%); }
  .val { display: grid; justify-items: center; gap: 2px; padding: 12px 4px; border-radius: 16px; border: 1px solid var(--line-2); background: var(--surface-2); color: var(--text); font: inherit; cursor: pointer; transition: transform .2s var(--ease-snap); }
  .val small { font-size: .72rem; color: var(--muted); }
  .val b { font-size: 1.6rem; }
  @media (hover: hover) and (pointer: fine) { .val:hover, .pick:hover:not(:disabled) { transform: translateY(-3px); } }

  .versus { display: flex; gap: clamp(14px, 6vw, 60px); }
  figure { margin: 0; display: grid; justify-items: center; gap: 6px; animation: deal .45s var(--spring-snappy) backwards; }
  figure.flip { animation: flip .6s var(--ease-snap) .25s backwards; }
  figure.win { filter: drop-shadow(0 0 18px color-mix(in srgb, var(--gold) 70%, transparent)); }
  figure.lose { opacity: .55; }
  figcaption { font-size: 1.6rem; font-weight: 800; }
  .result { min-height: 240px; gap: 16px; }
  @keyframes deal { from { opacity: 0; transform: translateY(40px); } }
  @keyframes flip { from { opacity: 0; transform: rotateY(90deg) scale(.9); } }
  @media (prefers-reduced-motion: reduce) { figure, figure.flip { animation: none; } .pick, .val { transition: none; } }
</style>
