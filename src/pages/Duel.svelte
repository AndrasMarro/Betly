<script lang="ts">
  // Quartett-Duell 2.0: the server plays it (migrations 045/046), this page shows the state and sends the picks.
  // Tabs: Decks, Campaign, Friends, Tournament (the tab runs along as #/duel?t=campaign).
  import { onDestroy, untrack } from 'svelte';
  import CardIcon from '../components/CardIcon.svelte';
  import FriendDuel from '../components/FriendDuel.svelte';
  import CampaignPath from '../components/duel/CampaignPath.svelte';
  import CupBracket from '../components/duel/CupBracket.svelte';
  import DeckSlots from '../components/duel/DeckSlots.svelte';
  import DuelTable from '../components/duel/DuelTable.svelte';
  import { DECK } from '../games/duel';
  import { account } from '../lib/account.svelte';
  import { loadCollection } from '../lib/cards.svelte';
  import { loadSupplies } from '../lib/market.svelte';
  import { say } from '../lib/ranks.svelte';
  import { sfx } from '../lib/sfx';
  import { syncWallet, wallet } from '../lib/state.svelte';
  import { L, fmt, isMock, rpc, SLOTS_DEFAULT, type Cup, type Duel, type Last, type State } from '../components/duel/rules';

  const TABS = ['decks', 'campaign', 'friends', 'cup'] as const;
  type Tab = (typeof TABS)[number];
  const param = () => new URLSearchParams(location.hash.split('?')[1] ?? '');
  const fromHash = (): Tab => { const t = param().get('t'); return (TABS as readonly string[]).includes(t ?? '') ? (t as Tab) : 'campaign'; };

  let alive = true;
  let tab = $state<Tab>(fromHash());
  let data = $state<State | null>(null);
  let cup = $state<Cup | null>(null);
  let d = $state<Duel | null>(null);
  let rounds = $state<(Last | null)[]>(Array(DECK).fill(null));
  let reveal = $state<Last | null>(null);
  let revealIdx = $state(0);
  let busy = $state(false);
  let openStage = $state<number | null>(null);
  let now = $state(Date.now());
  const clock = setInterval(() => (now = Date.now()), 1000);
  onDestroy(() => { alive = false; clearInterval(clock); });

  const authed = $derived(!!account.user || isMock());
  const labels = $derived<Record<Tab, string>>({ decks: L('Decks', 'Decks'), campaign: L('Kampagne', 'Campaign'), friends: L('Freunde', 'Friends'), cup: L('Turnier', 'Tournament') });

  function setTab(t: Tab) {
    tab = t;
    const p = param(); p.set('t', t);
    history.replaceState(history.state, '', '#/duel?' + p.toString());
    if (t === 'cup') loadCup();
  }

  async function refresh(resume = false) {
    const r = await rpc<State>('duel_state');
    if (!r || !alive) return;
    data = r;
    if (resume && r.duel?.status === 'open') begin(r.duel);
  }
  async function loadCup() { const r = await rpc<Cup>('cup_state'); if (r && alive) cup = r; }
  $effect(() => {
    if (!authed) return;
    refresh(true);
    if (!isMock()) loadCollection();
    untrack(() => { if (tab === 'cup') loadCup(); });
  });

  function begin(x: Duel) { d = x; rounds = Array(DECK).fill(null); reveal = null; scrollTo(0, 0); }
  /** Back from a duel to its tab; with a stage number the campaign opens that stage's sheet. */
  function home(stage?: number) {
    const kind = d?.kind;
    d = null; reveal = null;
    setTab(kind === 'cup' ? 'cup' : 'campaign');
    openStage = stage ?? null;
    refresh();
  }

  async function start(stage: number, slot: number) {
    if (busy) return;
    busy = true;
    const r = await rpc<Duel>('duel_start', { p_stage: stage, p_slot: slot });
    busy = false;
    if (!alive) return;
    if (!r) { refresh(); return; }
    sfx('shuffle'); begin(r);
  }
  async function nextCup() {
    if (busy) return;
    busy = true;
    const r = await rpc<Duel>('cup_next');
    busy = false;
    if (!alive) return;
    if (!r) { loadCup(); return; }
    sfx('shuffle'); begin(r);
  }
  async function enterCup(slot: number) {
    if (busy) return;
    busy = true;
    const r = await rpc<Cup>('cup_enter', { p_slot: slot });
    busy = false;
    if (!alive) return;
    syncWallet();
    if (r) { cup = r; sfx('chip'); } else loadCup();
  }
  async function saveDeck(slot: number, name: string, cards: string[]) {
    if (busy) return false;
    busy = true;
    const r = await rpc('duel_save_deck', { p_slot: slot, p_name: name, p_cards: cards });
    busy = false;
    if (r !== undefined && alive) { await refresh(); return true; }
    return false;
  }
  async function buySlot() {
    if (busy) return;
    const price = data?.slots?.price ?? SLOTS_DEFAULT.price;
    if (!confirm(L(`Deck-Platz 5 für ${fmt(price)} Credits kaufen?`, `Buy deck slot 5 for ${fmt(price)} credits?`))) return;
    busy = true;
    const r = await rpc('duel_buy_slot');
    busy = false;
    if (!alive) return;
    syncWallet();
    if (r !== undefined) { say(L('Deck-Platz 5 ist offen.', 'Deck slot 5 is open.')); sfx('cash'); }
    refresh();
  }

  /** Give up the running duel: it counts as lost (the server rests the deck, or drops you from the tournament). */
  async function leave() {
    if (busy) return;
    busy = true;
    const r = await rpc<unknown>('duel_leave');
    busy = false;
    if (!alive) return;
    if (r !== undefined) { await refresh(); loadCup(); }
    home();
  }

  async function play(card: string, value: number, double: boolean) {
    if (!d || busy) return;
    const played = d.round;
    busy = true;
    const r = await rpc<Duel>('duel_play', { p_card: card, p_value: value, p_double: double });
    busy = false;
    if (!alive) return;
    if (!r) { home(); return; }
    d = r; reveal = r.last; revealIdx = played - 1;
    if (r.last) rounds = rounds.map((x, i) => (i === played - 1 ? r.last : x));
    if (r.status !== 'open') {
      if (r.reward || r.kind === 'cup') { syncWallet(); loadSupplies(); loadCollection(); }
      refresh();
      if (r.kind === 'cup') loadCup();
    }
  }

  const title = $derived.by(() => {
    if (!d) return '';
    if (d.kind === 'cup') return L('Tagesturnier', 'Daily tournament');
    const s = data?.stages.find((x) => x.n === d!.stage);
    return s ? `${L('Stufe', 'Stage')} ${s.n} · ${L(s.name_de, s.name_en)}` : '';
  });
  const nextStage = $derived(d && d.status === 'won' && d.kind !== 'cup' && data?.stages.some((s) => s.n === d!.stage + 1) ? d.stage + 1 : null);
</script>

<svelte:window onhashchange={() => { if (!d) { tab = fromHash(); if (tab === 'cup') loadCup(); } }} />

<div class="duel">
  {#if !authed}
    <p class="muted">{L('Melde dich an, um dich zu duellieren.', 'Sign in to duel.')}</p>
  {:else if d}
    <DuelTable {d} {rounds} {reveal} {revealIdx} {busy} {title} onplay={play} onnext={() => (reveal = null)} onleave={leave}>
      {#snippet actions()}
        {#if d?.kind === 'cup'}
          {#if d.status === 'won' && cup?.entry?.status === 'playing'}<button class="btn primary" onclick={nextCup}>{L('Nächste Partie', 'Next match')}</button>{/if}
          <button class="btn" class:primary={d.status === 'lost' || cup?.entry?.status !== 'playing'} onclick={() => home()}>{L('Zum Turnier', 'To tournament')}</button>
        {:else}
          {#if nextStage}<button class="btn primary" onclick={() => home(nextStage)}>{L('Nächste Stufe', 'Next stage')}</button>{/if}
          <button class="btn" class:primary={d?.status === 'lost'} onclick={() => home(d?.stage)}>{L('Nochmal', 'Again')}</button>
          <button class="btn" onclick={() => home()}>{L('Zur Kampagne', 'To campaign')}</button>
        {/if}
      {/snippet}
    </DuelTable>
  {:else}
    <div class="ui-tabs" role="tablist" aria-label={L('Duell', 'Duel')}>
      {#each TABS as t (t)}
        <button role="tab" aria-selected={tab === t} class:on={tab === t} onclick={() => setTab(t)}>{labels[t]}</button>
      {/each}
    </div>

    {#if data?.duel?.status === 'open'}
      <button class="btn primary resume" onclick={() => begin(data!.duel!)}>{L('Duell fortsetzen', 'Resume duel')}</button>
    {/if}

    <div class="pane" role="tabpanel">
      {#if tab === 'friends'}
        {#if data}<FriendDuel decks={data.decks} budget={data.budget} />{:else}<p class="muted">{L('Lädt …', 'Loading …')}</p>{/if}
      {:else if !data}
        <p class="muted">{L('Lädt …', 'Loading …')}</p>
      {:else if tab === 'decks'}
        <DeckSlots {data} now={now} {busy} onsave={saveDeck} onbuy={buySlot} />
      {:else if tab === 'campaign'}
        <CampaignPath {data} {now} {busy} onstart={start} bind:sel={openStage} />
      {:else}
        <CupBracket {cup} {data} {now} balance={wallet.balance} {busy} onenter={enterCup} onnext={nextCup} />
      {/if}
    </div>
    <a class="lnk muted" href="#/cards-guide/duel"><CardIcon name="guide" size={15} /> {L('So funktioniert das Duell', 'How the duel works')}</a>
  {/if}
</div>

<style>
  .duel { display: grid; gap: 14px; }
  .pane { min-width: 0; }
  .resume { justify-self: center; }
  .lnk { justify-self: center; display: inline-flex; align-items: center; gap: 6px; font-size: .85rem; text-decoration: none; }
</style>
