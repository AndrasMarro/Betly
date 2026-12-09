<script lang="ts">
  // Quartett-Duell: the server plays it (migration 039), this page only shows the state and sends the picks.
  import { onDestroy } from 'svelte';
  import BetlyCard from '../components/BetlyCard.svelte';
  import CardIcon from '../components/CardIcon.svelte';
  import FriendDuel from '../components/FriendDuel.svelte';
  import { ALL_CARDS, CARD_GROUPS, STAT_LABELS, type CardGroup, type SetCardDef } from '../lib/cardSet1';
  import { collection, loadCollection, toCard, PACKS } from '../lib/cards.svelte';
  import { account, sb } from '../lib/account.svelte';
  import { settings, syncWallet } from '../lib/state.svelte';
  import { loadSupplies } from '../lib/market.svelte';
  import { say } from '../lib/ranks.svelte';
  import { sfx } from '../lib/sfx';
  import { synergies, total, DECK, SYNERGY, FIELD, TRUMP } from '../games/duel';

  type Stage = { n: number; name_de: string; name_en: string; field: CardGroup | null; edge: number; credits: number; shards: number; pack: string | null };
  type Deck = { slot: number; name: string; cards: string[] };
  type Last = { mine: string; bot: string; value: number; a: number; b: number; won: 'me' | 'bot' | null };
  type Duel = {
    stage: number; field: CardGroup | null; edge: number; loan: boolean; deck: string[]; hand: string[];
    round: number; attack: 'me' | 'bot'; value: number | null; score: [number, number]; boost: boolean;
    status: 'open' | 'won' | 'lost'; last: Last | null;
    reward: { credits: number; shards: number; pack: string | null; cards: string[] | null } | null;
  };
  type State = { decks: Deck[]; tired: Record<string, string>; cleared: number[]; stages: Stage[]; loan: string[]; duel: Duel | null };

  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  const DEF: Record<string, SetCardDef> = Object.fromEntries(ALL_CARDS.map((c) => [c.id, c]));
  const defs = (ids: string[]) => ids.map((id) => DEF[id]);
  const nm = (c: SetCardDef) => L(c.name[0], c.name[1]);
  const group = (g: CardGroup) => L(...CARD_GROUPS[g]);
  const label = (c: SetCardDef, k: number) => (k === 0 ? L('Kraft', 'Power') : STAT_LABELS[c.group] ? L(...STAT_LABELS[c.group]![k - 1]) : L(`Wert ${k}`, `Value ${k}`));
  const stageName = (s: Stage) => L(s.name_de, s.name_en);
  const packName = (id: string) => { const p = PACKS.find((x) => x.id === id); return p ? L(p.name[0], p.name[1]) + '-Pack' : id; };

  let mode = $state<'camp' | 'friends'>('camp');
  let view = $state<'map' | 'prep' | 'edit' | 'fight'>('map');
  let data = $state<State | null>(null);
  let d = $state<Duel | null>(null);
  let busy = $state(false);
  let stageN = $state(1);
  let slot = $state(0); // deck choice in the preparation, 0 = loan deck
  let edit = $state({ slot: 1, name: '', cards: [] as string[] });
  let filter = $state<CardGroup | null>(null);
  let picked = $state<string | null>(null); // attacking: card chosen, value still open
  let trump = $state(false);
  let reveal = $state<Last | null>(null);
  let width = $state(340);
  let root = $state<HTMLElement>();
  let now = $state(Date.now());
  const clock = setInterval(() => (now = Date.now()), 1000);
  onDestroy(() => clearInterval(clock));

  const WHY: Record<string, [string, string]> = {
    login: ['Bitte zuerst anmelden.', 'Please sign in first.'],
    deck: ['Dieses Deck geht nicht (6 verschiedene eigene Karten).', 'This deck does not work (6 different cards you own).'],
    tired: ['Eine Karte in diesem Deck ist noch erschöpft.', 'A card in this deck is still tired.'],
    locked: ['Zuerst die Stufe davor schaffen.', 'Beat the previous stage first.'],
    stage: ['Diese Stufe gibt es nicht.', 'That stage does not exist.'],
    duel: ['Dieses Duell läuft nicht mehr.', 'This duel is no longer running.'],
    card: ['Diese Karte ist nicht auf der Hand.', 'That card is not in your hand.'],
    value: ['Ungültiger Wert.', 'Invalid value.'],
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
  async function refresh(resume = false) {
    const r = await rpc<State>('duel_state');
    if (!r) return;
    data = r;
    if (resume && r.duel?.status === 'open') { d = r.duel; view = 'fight'; }
  }
  $effect(() => { if (account.user) { refresh(true); loadCollection(); } });

  function go(v: typeof view) {
    view = v; picked = null; trump = false; reveal = null;
    if (root && root.getBoundingClientRect().top < 0) root.scrollIntoView();
  }
  function home() { go('map'); refresh(); }

  const stage = $derived(data?.stages.find((s) => s.n === stageN));
  const open = (n: number) => !!data && (n === 1 || data.cleared.includes(n - 1));
  const owned = $derived(ALL_CARDS.filter((c) => (collection.qty[c.id] ?? 0) > 0));
  const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  /** Seconds until all of these cards are rested. */
  const rest = (ids: string[]) => Math.max(0, ...ids.map((id) => (data?.tired[id] ? Math.ceil((Date.parse(data.tired[id]) - now) / 1000) : 0)));
  const missing = (ids: string[]) => collection.loaded && ids.some((id) => !(collection.qty[id] > 0));
  const usable = (n: number) => n === 0 || !!data?.decks.some((x) => x.slot === n && !rest(x.cards) && !missing(x.cards));

  function prepare(n: number) {
    stageN = n;
    slot = data?.decks.find((x) => usable(x.slot))?.slot ?? 0;
    go('prep');
  }
  async function start() {
    if (busy) return;
    busy = true;
    const r = await rpc<Duel>('duel_start', { p_stage: stageN, p_slot: slot });
    busy = false;
    if (!r) { refresh(); return; }
    d = r; sfx('shuffle'); go('fight');
  }

  function editDeck(n: number) {
    const x = data?.decks.find((k) => k.slot === n);
    edit = { slot: n, name: x?.name ?? `Deck ${n}`, cards: x?.cards.filter((id) => !missing([id])) ?? [] };
    filter = null;
    go('edit');
  }
  function toggle(id: string) {
    if (edit.cards.includes(id)) edit.cards = edit.cards.filter((x) => x !== id);
    else if (edit.cards.length < DECK) edit.cards = [...edit.cards, id];
    else return;
    sfx('card');
  }
  async function save(cards: string[]) {
    if (busy) return;
    busy = true;
    const r = await rpc('duel_save_deck', { p_slot: edit.slot, p_name: edit.name, p_cards: cards });
    busy = false;
    if (r !== undefined) home();
  }

  const deckDefs = $derived(d ? defs(d.deck) : []);
  const sum = (id: string, k: number) => total(DEF[id], k, deckDefs, d!.field) + (trump ? TRUMP : 0);
  const fightStage = $derived(data?.stages.find((s) => s.n === d?.stage));

  async function play(card: string, k: number) {
    if (!d || busy) return;
    busy = true;
    const r = await rpc<Duel>('duel_play', { p_card: card, p_value: k, p_boost: trump });
    busy = false;
    if (!r) { home(); return; }
    d = r; reveal = r.last; picked = null; trump = false;
    sfx(r.last?.won === 'me' ? 'win' : r.last?.won === 'bot' ? 'lose' : 'stop');
    if (r.status !== 'open') {
      if (r.reward) { syncWallet(); loadSupplies(); loadCollection(); }
      refresh();
    } else if (!r.loan && r.last?.won === 'bot') refresh();
  }
  function tap(id: string) {
    if (!d) return;
    if (d.attack === 'bot') play(id, d.value!);
    else { picked = picked === id ? null : id; sfx('card'); }
  }

  const cols = $derived(width < 560 ? 3 : 6);
  const cw = $derived(Math.max(80, Math.min(128, Math.floor((width - (cols - 1) * 8) / cols) - 8)));
  const big = $derived(Math.max(100, Math.min(160, Math.floor((width - 90) / 2))));
  const tiny = $derived(Math.max(36, Math.min(52, Math.floor((width - 70) / 6))));
</script>

{#snippet card(id: string, w: number)}<BetlyCard card={toCard(DEF[id])} width={w} strength={0} />{/snippet}

{#snippet thumbs(ids: string[])}
  <span class="thumbs">{#each ids as id (id)}{@render card(id, tiny)}{/each}</span>
{/snippet}

{#snippet chips(credits: number, shards: number, pack: string | null)}
  <span class="chips">
    {#if credits}<span class="tag"><CardIcon name="credits" size={14} />{credits.toLocaleString('de-CH')}</span>{/if}
    {#if shards}<span class="tag"><CardIcon name="shard" size={14} />{shards}</span>{/if}
    {#if pack}<span class="tag gold"><CardIcon name="pack" size={14} />{packName(pack)}</span>{/if}
  </span>
{/snippet}

{#snippet timer(s: number)}<span class="tag warn mono"><CardIcon name="clock" size={13} />{mmss(s)}</span>{/snippet}

{#snippet back(fn: () => void)}<button class="btn sm back" onclick={fn}>← {L('Zurück', 'Back')}</button>{/snippet}

<div class="modes" role="group" aria-label={L('Spielart', 'Mode')}>
  <button class="btn sm" class:primary={mode === 'camp'} aria-pressed={mode === 'camp'} onclick={() => (mode = 'camp')}>{L('Kampagne', 'Campaign')}</button>
  <button class="btn sm" class:primary={mode === 'friends'} aria-pressed={mode === 'friends'} onclick={() => (mode = 'friends')}>{L('Freunde', 'Friends')}</button>
</div>
{#if mode === 'friends'}
  {#if data}<FriendDuel decks={data.decks} />{:else if account.user}<p class="muted">{L('Lädt …', 'Loading …')}</p>{:else}<p class="muted">{L('Melde dich an, um dich zu duellieren.', 'Sign in to duel.')}</p>{/if}
{:else}
<section class="duel" bind:this={root} bind:clientWidth={width}>
  {#if !account.user}
    <p class="muted">{L('Melde dich an, um dich zu duellieren.', 'Sign in to duel.')}</p>
  {:else if !data}
    <p class="muted">{L('Lädt …', 'Loading …')}</p>

  {:else if view === 'map'}
    {#if data.duel?.status === 'open'}
      <button class="btn primary" onclick={() => { d = data!.duel; go('fight'); }}>{L('Duell fortsetzen', 'Resume duel')}</button>
    {/if}
    <h2 class="chead"><span class="ico"><CardIcon name="duel" /></span>{L('Kampagne', 'Campaign')}<span class="sub mono">{data.cleared.length}/{data.stages.length}</span></h2>
    <ol class="path">
      {#each data.stages as s (s.n)}
        {@const done = data.cleared.includes(s.n)}
        <li class:done>
          <button class="node" class:done class:next={!done && open(s.n)} class:boss={s.n % 4 === 0} disabled={!open(s.n)} onclick={() => prepare(s.n)}>
            <span class="num mono">{#if done}<CardIcon name="check" />{:else if !open(s.n)}<CardIcon name="lock" size={15} />{:else}{s.n}{/if}</span>
            <b>{stageName(s)}</b>
            {#if !done}{@render chips(s.credits, s.shards, s.pack)}{/if}
          </button>
        </li>
      {/each}
    </ol>

    <h2 class="chead"><span class="ico"><CardIcon name="album" /></span>{L('Meine Decks', 'My decks')}</h2>
    <div class="decks">
      {#each [1, 2, 3, 4, 5] as n (n)}
        {@const x = data.decks.find((k) => k.slot === n)}
        <button class="deck" class:empty={!x} onclick={() => editDeck(n)}>
          {#if x}
            <span class="dh"><b>{x.name}</b>{#if rest(x.cards)}{@render timer(rest(x.cards))}{/if}</span>
            {@render thumbs(x.cards)}
          {:else}+ Deck {n}{/if}
        </button>
      {/each}
    </div>

  {:else if view === 'prep' && stage}
    {@render back(home)}
    <header class="center">
      <small class="muted">{L('Stufe', 'Stage')} {stage.n}{stage.n % 4 === 0 ? ' · Boss' : ''}</small>
      <h2>{stageName(stage)}</h2>
      <span class="chips">
        <span class="tag">{stage.field ? `${L('Feld', 'Field')}: ${group(stage.field)} +${FIELD}` : L('Neutrales Feld', 'Neutral field')}</span>
        {#if stage.edge}<span class="tag warn">{L('Heimvorteil Gegner', 'Opponent home edge')} +{stage.edge}</span>{/if}
      </span>
      {#if data.cleared.includes(stage.n)}<small class="muted">{L('Schon geschafft, keine Belohnung mehr.', 'Already beaten, no more reward.')}</small>
      {:else}{@render chips(stage.credits, stage.shards, stage.pack)}{/if}
    </header>
    <div class="decks">
      {#each data.decks as x (x.slot)}
        <button class="deck" class:sel={slot === x.slot} aria-pressed={slot === x.slot} disabled={!usable(x.slot)} onclick={() => (slot = x.slot)}>
          <span class="dh"><b>{x.name}</b>{#if rest(x.cards)}{@render timer(rest(x.cards))}{:else if missing(x.cards)}<span class="tag warn">{L('Karte fehlt', 'Card missing')}</span>{/if}</span>
          {@render thumbs(x.cards)}
        </button>
      {/each}
      <button class="deck" class:sel={slot === 0} aria-pressed={slot === 0} onclick={() => (slot = 0)}>
        <span class="dh"><b>{L('Leihdeck', 'Loan deck')}</b><span class="tag">{L('wird nie müde', 'never tires')}</span></span>
        {@render thumbs(data.loan)}
      </button>
    </div>
    <button class="btn primary go" disabled={busy || !usable(slot)} onclick={start}>{L('Duell starten', 'Start duel')}</button>

  {:else if view === 'edit'}
    {@render back(home)}
    <div class="slots">
      <div class="bar">
        <input maxlength="20" bind:value={edit.name} aria-label={L('Deckname', 'Deck name')} />
        <button class="btn primary sm" disabled={busy || edit.cards.length !== DECK} onclick={() => save(edit.cards)}>{L('Speichern', 'Save')} {edit.cards.length}/{DECK}</button>
        {#if data.decks.some((x) => x.slot === edit.slot)}<button class="btn sm" disabled={busy} onclick={() => save([])}>{L('Löschen', 'Delete')}</button>{/if}
      </div>
      <div class="thumbs">
        {#each Array(DECK) as _, i (i)}
          {@const id = edit.cards[i]}
          {#if id}<button class="bare" onclick={() => toggle(id)} aria-label={L(`${nm(DEF[id])} entfernen`, `Remove ${nm(DEF[id])}`)}>{@render card(id, tiny)}</button>
          {:else}<span class="hole" style="width:{tiny}px"></span>{/if}
        {/each}
      </div>
      <span class="chips">
        {#each synergies(defs(edit.cards)) as g (g)}<span class="tag gold">{group(g)} +{SYNERGY}</span>
        {:else}<span class="muted small">{L(`3 Karten einer Gruppe: +${SYNERGY}`, `3 cards of one group: +${SYNERGY}`)}</span>{/each}
      </span>
    </div>
    <div class="chips filters">
      <button class="tag" class:sel={!filter} aria-pressed={!filter} onclick={() => (filter = null)}>{L('Alle', 'All')}</button>
      {#each [...new Set(owned.map((c) => c.group))] as g (g)}
        <button class="tag" class:sel={filter === g} aria-pressed={filter === g} onclick={() => (filter = g)}>{group(g)}</button>
      {/each}
    </div>
    <div class="grid" style="--cols:{Math.max(3, Math.floor(width / 136))}">
      {#each owned.filter((c) => !filter || c.group === filter) as c (c.id)}
        {@const on = edit.cards.includes(c.id)}
        <button class="pick" class:sel={on} aria-pressed={on} aria-label={nm(c)} disabled={!on && edit.cards.length >= DECK} onclick={() => toggle(c.id)}>
          {@render card(c.id, cw)}
          {#if rest([c.id])}{@render timer(rest([c.id]))}{/if}
        </button>
      {:else}
        <p class="muted">{collection.loaded ? L('Noch keine Karten. Öffne ein Pack.', 'No cards yet. Open a pack.') : L('Lädt …', 'Loading …')}</p>
      {/each}
    </div>

  {:else if view === 'fight' && d}
    <div class="score mono" aria-live="polite">
      <span class="me">{L('Du', 'You')} <b>{d.score[0]}</b></span>
      <small class="muted">{L('Runde', 'Round')} {reveal ? d.round - 1 : Math.min(d.round, DECK)}/{DECK}</small>
      <span><b>{d.score[1]}</b> {L('Gegner', 'Foe')}</span>
    </div>

    {#if reveal}
      {@const r = reveal}
      <div class="table" aria-live="polite">
        <small class="muted">{label(DEF[r.mine], r.value)}{label(DEF[r.mine], r.value) !== label(DEF[r.bot], r.value) ? ` / ${label(DEF[r.bot], r.value)}` : ''}</small>
        <div class="versus">
          <figure class:win={r.won === 'me'} class:lose={r.won === 'bot'}>{@render card(r.mine, big)}<figcaption class="mono">{r.a}</figcaption></figure>
          <figure class="flip" class:win={r.won === 'bot'} class:lose={r.won === 'me'}>{@render card(r.bot, big)}<figcaption class="mono">{r.b}</figcaption></figure>
        </div>
        <strong>{r.won === 'me' ? L('Punkt für dich', 'Your point') : r.won === 'bot' ? L('Punkt für den Gegner', 'Opponent scores') : L('Gleichstand', 'Tie')}</strong>
        {#if r.won === 'bot' && !d.loan}<small class="muted">{L(`${nm(DEF[r.mine])} ist 30 Minuten erschöpft.`, `${nm(DEF[r.mine])} is tired for 30 minutes.`)}</small>{/if}
        <button class="btn primary go" onclick={() => (reveal = null)}>{d.status === 'open' ? L('Weiter', 'Next') : L('Ergebnis', 'Result')}</button>
      </div>
    {:else if d.status !== 'open'}
      <div class="table result">
        <h2>{d.status === 'won' ? L('Gewonnen!', 'You win!') : L('Nicht gewonnen', 'Not this time')}</h2>
        {#if d.reward}
          {@render chips(d.reward.credits, d.reward.shards, d.reward.pack)}
          {#if d.reward.cards?.length}<div class="loot">{#each d.reward.cards as id, i (i)}<span style="--i:{i}">{@render card(id, Math.min(cw, 110))}</span>{/each}</div>{/if}
        {:else if d.status === 'won'}<small class="muted">{L('Schon geschafft, keine neue Belohnung.', 'Already beaten, no new reward.')}</small>{/if}
        <div class="chips">
          {#if d.status === 'won' && data.stages.some((s) => s.n === d!.stage + 1)}<button class="btn primary" onclick={() => prepare(d!.stage + 1)}>{L('Nächste Stufe', 'Next stage')}</button>{/if}
          <button class="btn" class:primary={d.status === 'lost'} onclick={() => prepare(d!.stage)}>{L('Nochmal', 'Again')}</button>
          <button class="btn" onclick={home}>{L('Zur Kampagne', 'To campaign')}</button>
        </div>
      </div>
    {:else}
      <div class="table">
        {#if d.attack === 'bot'}
          <small class="muted">{L('Gegner greift an mit', 'Opponent attacks with')}</small>
          <strong class="call">{d.value === 0 ? L('Kraft', 'Power') : L(`${d.value}. Wert`, `Value ${d.value}`)}</strong>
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
        <button class="tag trump" class:sel={trump} aria-pressed={trump} disabled={!d.boost} onclick={() => (trump = !trump)}><CardIcon name="spark" size={14} />{d.boost ? `${L('Trumpf', 'Trump')} +${TRUMP}` : L('Trumpf verbraucht', 'Trump used')}</button>
        {#if d.field}<span class="tag">{group(d.field)} +{FIELD}</span>{/if}
        {#if d.edge}<span class="tag warn">{L('Gegner', 'Foe')} +{d.edge}</span>{/if}
      </div>
      <div class="grid hand" style="--cols:{cols}">
        {#each d.hand as id (id)}
          <button class="pick" class:sel={picked === id} disabled={busy} aria-label={nm(DEF[id])} onclick={() => tap(id)}>
            {@render card(id, cw)}
            {#if d.attack === 'bot'}<span class="num2"><small>{label(DEF[id], d.value!)}</small><b class="mono">{sum(id, d.value!)}</b></span>{/if}
          </button>
        {/each}
      </div>
      <button class="btn sm ghost" onclick={home}>{fightStage ? stageName(fightStage) : ''} · {L('unterbrechen', 'pause')}</button>
    {/if}
  {/if}
</section>
{/if}

<style>
  .modes { display: flex; justify-content: center; gap: 8px; margin-bottom: 14px; }
  .duel { display: flex; flex-direction: column; align-items: center; gap: 14px; scroll-margin-top: 80px; }
  .chead { align-self: stretch; margin: 6px 0 0; }
  h2 { margin: 0; }
  .back { align-self: flex-start; }
  .center { display: grid; justify-items: center; gap: 8px; text-align: center; }
  .small { font-size: .8rem; }
  .go { min-height: 48px; padding-inline: 28px; }

  .chips { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 6px; }
  .tag { display: inline-flex; align-items: center; gap: 5px; padding: 3px 10px; border-radius: 999px; border: 1px solid var(--line-2); background: var(--surface-2); color: var(--text); font: inherit; font-size: .78rem; font-weight: 700; }
  button.tag { min-height: 36px; padding-inline: 14px; cursor: pointer; }
  button.tag:disabled { opacity: .45; cursor: default; }
  button.tag.sel { background: var(--accent); color: var(--accent-ink); border-color: transparent; }
  .tag.gold { color: var(--gold); border-color: var(--gold); }
  .tag.warn { color: #ff9d6b; border-color: #ff9d6b66; }

  /* campaign path: four per row, every row ends with its boss */
  .path { list-style: none; margin: 0; padding: 0; align-self: stretch; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
  .path li { position: relative; display: grid; }
  .path li:not(:nth-child(4n))::after { content: ''; position: absolute; left: 100%; top: 50%; width: 16px; height: 3px; background: var(--line-2); }
  .path li.done::after { background: var(--gold) !important; }
  .node { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 12px 8px; border-radius: 16px; border: 1px solid var(--line-2); background: var(--surface-2); color: var(--text); font: inherit; cursor: pointer; text-align: center; transition: transform .2s var(--ease-snap); }
  .node.boss { border-width: 2px; border-color: var(--accent); background: color-mix(in srgb, var(--accent) 14%, var(--surface-2)); }
  .node.done { border-color: var(--gold); }
  .node.next { box-shadow: 0 0 0 3px var(--accent); }
  .node:disabled { opacity: .5; cursor: default; }
  .num { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; border: 2px solid var(--line-2); font-weight: 800; }
  .done .num { border-color: var(--gold); color: var(--gold); }

  .decks { align-self: stretch; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(340px, 100%), 1fr)); gap: 10px; }
  .deck { display: grid; align-content: center; justify-items: center; gap: 8px; min-height: 64px; min-width: 0; padding: 10px 6px; border-radius: 14px; border: 1px solid var(--line-2); background: var(--surface-2); color: var(--text); font: inherit; cursor: pointer; }
  .deck.empty { border-style: dashed; color: var(--muted); background: none; }
  .deck.sel { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent); }
  .deck:disabled { opacity: .5; cursor: default; }
  .dh { display: flex; align-items: center; gap: 8px; }
  .thumbs { display: flex; justify-content: center; gap: 4px; pointer-events: none; }
  .slots .thumbs { pointer-events: auto; }

  .slots { position: sticky; top: 64px; z-index: 5; align-self: stretch; display: grid; justify-items: center; gap: 8px; padding: 8px 0; background: var(--surface); }
  .bar { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
  input { width: 150px; min-height: 36px; padding: 0 12px; border-radius: 10px; border: 1px solid var(--line-2); background: var(--bg-2); color: var(--text); font: inherit; font-size: 16px; }
  .bare { padding: 0; border: 0; background: none; cursor: pointer; line-height: 0; }
  .bare :global(.card), .pick :global(.card) { pointer-events: none; }
  .hole { aspect-ratio: 5 / 7; border: 2px dashed var(--line-2); border-radius: 6px; }

  .grid { align-self: stretch; display: grid; grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); gap: 8px; }
  .pick { position: relative; display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 3px 0; border: 2px solid transparent; border-radius: 12px; background: none; color: var(--text); font: inherit; cursor: pointer; transition: transform .2s var(--ease-snap); }
  .pick.sel { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 16%, transparent); }
  .pick:disabled { opacity: .45; cursor: default; }
  .pick > .tag { position: absolute; top: 40%; background: var(--bg-2); }
  .num2 { display: grid; justify-items: center; line-height: 1.15; }
  .num2 small { font-size: .7rem; color: var(--muted); }
  .num2 b { font-size: 1.25rem; }

  .score { display: flex; align-items: baseline; gap: 20px; font-size: 1.05rem; }
  .score b { font-size: 1.7rem; }
  .score .me { color: var(--gold); }
  .table { align-self: stretch; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; min-height: 148px; }
  .call { font-size: 2.4rem; letter-spacing: -.03em; color: var(--gold); line-height: 1.1; }
  .vals { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; width: min(460px, 100%); }
  .val { display: grid; justify-items: center; gap: 2px; padding: 12px 4px; border-radius: 16px; border: 1px solid var(--line-2); background: var(--surface-2); color: var(--text); font: inherit; cursor: pointer; transition: transform .2s var(--ease-snap); }
  .val small { font-size: .72rem; color: var(--muted); }
  .val b { font-size: 1.6rem; }
  @media (hover: hover) and (pointer: fine) { .val:hover, .pick:hover:not(:disabled), .node:hover:not(:disabled) { transform: translateY(-3px); } }

  .versus { display: flex; gap: clamp(14px, 6vw, 60px); }
  figure { margin: 0; display: grid; justify-items: center; gap: 6px; animation: deal .45s var(--spring-snappy) backwards; }
  figure.flip { animation: flip .6s var(--ease-snap) .25s backwards; }
  figure.win { filter: drop-shadow(0 0 18px color-mix(in srgb, var(--gold) 70%, transparent)); }
  figure.lose { opacity: .55; }
  figcaption { font-size: 1.6rem; font-weight: 800; }
  .result { min-height: 300px; gap: 16px; }
  .loot { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
  .loot span { animation: flip .5s var(--ease-snap) backwards; animation-delay: calc(var(--i) * 150ms); }
  @keyframes deal { from { opacity: 0; transform: translateY(40px); } }
  @keyframes flip { from { opacity: 0; transform: rotateY(90deg) scale(.9); } }

  @media (max-width: 560px) {
    .path { grid-template-columns: 1fr; gap: 12px; }
    .path li:not(:nth-child(4n))::after, .path li:nth-child(4n)::after { left: 27px; top: 100%; width: 3px; height: 12px; content: ''; position: absolute; background: var(--line-2); }
    .path li:last-child::after { display: none; }
    .node { flex-direction: row; flex-wrap: wrap; text-align: left; padding: 10px 12px; }
    .node .chips { margin-left: auto; }
  }
  @media (prefers-reduced-motion: reduce) { figure, figure.flip, .loot span { animation: none; } .node, .pick, .val { transition: none; } }
</style>
