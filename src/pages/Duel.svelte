<script lang="ts">
  // Quartett-Duell 2.0: the server plays it (migrations 045/046), this page shows the state and sends the picks.
  // Tabs: Decks, Campaign, Friends, Tournament (the tab runs along as #/duel?t=campaign).
  import { onDestroy, untrack } from 'svelte';
  import CardIcon from '../components/CardIcon.svelte';
  import FriendDuel from '../components/FriendDuel.svelte';
  import CampaignPath from '../components/duel/CampaignPath.svelte';
  import CupBracket from '../components/duel/CupBracket.svelte';
  import PlayerCup from '../components/duel/PlayerCup.svelte';
  import DeckSlots from '../components/duel/DeckSlots.svelte';
  import DuelTable from '../components/duel/DuelTable.svelte';
  import { DECK } from '../games/duel';
  import { account } from '../lib/account.svelte';
  import { loadCollection } from '../lib/cards.svelte';
  import { loadSupplies } from '../lib/market.svelte';
  import { loadShop } from '../lib/shop.svelte';
  import { say } from '../lib/ranks.svelte';
  import { sfx } from '../lib/sfx';
  import { syncWallet, wallet } from '../lib/state.svelte';
  import { L, fmt, isMock, rpc, SLOTS_DEFAULT, type Cup, type Duel, type PCState, type Last, type State } from '../components/duel/rules';

  const TABS = ['decks', 'campaign', 'friends', 'cup'] as const;
  type Tab = (typeof TABS)[number];
  const param = () => new URLSearchParams(location.hash.split('?')[1] ?? '');
  const fromHash = (): Tab => { const t = param().get('t'); return (TABS as readonly string[]).includes(t ?? '') ? (t as Tab) : 'campaign'; };

  type Seg = 'daily' | 'players';
  const segFromHash = (): Seg => (param().get('c') === 'players' ? 'players' : 'daily');
  let alive = true;
  let seg = $state<Seg>(segFromHash());
  let pc = $state<PCState | null>(null);
  let fdId = $state<string | null>(null);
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
    if (t === 'cup' && seg === 'players') p.set('c', 'players'); else p.delete('c');
    history.replaceState(history.state, '', '#/duel?' + p.toString());
    if (t === 'cup') loadCups();
  }
  function setSeg(x: Seg) {
    seg = x; fdId = null;
    const p = param(); if (x === 'players') p.set('c', 'players'); else p.delete('c');
    history.replaceState(history.state, '', '#/duel?' + p.toString());
    loadCups();
  }

  async function refresh(resume = false) {
    const r = await rpc<State>('duel_state');
    if (!r || !alive) return;
    data = r;
    if (resume && r.duel?.status === 'open') begin(r.duel);
  }
  async function loadCup() { const r = await rpc<Cup>('cup_state'); if (r && alive) cup = r; }
  async function loadPc() { const r = await rpc<PCState>('pc_state'); if (r && alive) pc = r; }
  const loadCups = () => (seg === 'players' ? loadPc() : loadCup());
  $effect(() => {
    if (!authed) return;
    refresh(true);
    if (!isMock()) loadCollection();
    untrack(() => { if (tab === 'cup') loadCups(); });
  });

  /** Segment the running duel belongs to (so Back goes home to the right one). */
  let duelSeg = $state<Seg | null>(null);
  function begin(x: Duel) { d = x; rounds = Array(DECK).fill(null); reveal = null; scrollTo(0, 0); }
  /** Back from a duel to its tab; with a stage number the campaign opens that stage's sheet. */
  function home(stage?: number) {
    const kind = d?.kind;
    if (kind === 'cup' && duelSeg) seg = duelSeg;
    d = null; reveal = null; duelSeg = null;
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
  /** Next cup match. cup_next and pc_next answer with the whole duel state, the running duel sits inside it. */
  async function nextMatch(x: Seg) {
    if (busy) return;
    busy = true;
    const r = await rpc<State>(x === 'players' ? 'pc_next' : 'cup_next');
    busy = false;
    if (!alive) return;
    if (!r?.duel) { if (x === 'players') loadPc(); else loadCup(); return; }
    duelSeg = x; sfx('shuffle'); begin(r.duel);
  }
  async function pcAct(fn: string, args?: object, after = false) {
    if (busy) return;
    busy = true;
    const r = await rpc<PCState>(fn, args);
    busy = false;
    if (!alive) return;
    syncWallet();
    if (r) { pc = r; sfx(fn === 'pc_collect' ? 'cash' : 'chip'); } else loadPc();
    if (after && r) { loadSupplies(); loadCollection(); loadShop(); }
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
    if (r !== undefined) { await refresh(); loadCup(); loadPc(); }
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
      if (r.kind === 'cup') { loadCup(); loadPc(); if (r.status === 'won') loadShop(); }
    }
  }

  const title = $derived.by(() => {
    if (!d) return '';
    if (d.kind === 'cup') return duelSeg === 'players' ? L('Spieler-Turnier', 'Player tournament') : L('Tagesturnier', 'Daily tournament');
    const s = data?.stages.find((x) => x.n === d!.stage);
    return s ? `${L('Stufe', 'Stage')} ${s.n} · ${L(s.name_de, s.name_en)}` : '';
  });
  const nextStage = $derived(d && d.status === 'won' && d.kind !== 'cup' && data?.stages.some((s) => s.n === d!.stage + 1) ? d.stage + 1 : null);
</script>

<svelte:window onhashchange={() => { if (!d) { tab = fromHash(); seg = segFromHash(); if (tab === 'cup') loadCups(); } }} />

<div class="duel">
  {#if !authed}
    <p class="muted">{L('Melde dich an, um dich zu duellieren.', 'Sign in to duel.')}</p>
  {:else if d}
    <DuelTable {d} {rounds} {reveal} {revealIdx} {busy} {title} onplay={play} onnext={() => (reveal = null)} onleave={leave}>
      {#snippet actions()}
        {#if d?.kind === 'cup'}
          {#if d.status === 'won' && duelSeg !== 'players' && cup?.entry?.status === 'playing'}<button class="btn primary" onclick={() => nextMatch('daily')}>{L('Nächste Partie', 'Next match')}</button>{/if}
          <button class="btn" class:primary={d.status === 'lost' || duelSeg === 'players' || cup?.entry?.status !== 'playing'} onclick={() => home()}>{L('Zum Turnier', 'To tournament')}</button>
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
        <div class="ui-seg segs" role="tablist" aria-label={L('Turnier-Art', 'Tournament type')}>
          <button role="tab" aria-selected={seg === 'daily'} class:on={seg === 'daily'} onclick={() => setSeg('daily')}>{L('Tagesturnier', 'Daily tournament')}</button>
          <button role="tab" aria-selected={seg === 'players'} class:on={seg === 'players'} onclick={() => setSeg('players')}>{L('Spieler-Turnier', 'Player tournament')}</button>
        </div>
        {#if seg === 'daily'}
          <CupBracket {cup} {data} {now} balance={wallet.balance} {busy} onenter={enterCup} onnext={() => nextMatch('daily')} />
        {:else if fdId}
          <FriendDuel decks={data.decks} budget={data.budget} openId={fdId} onhome={() => { fdId = null; loadPc(); }} />
        {:else}
          <PlayerCup {pc} {data} {now} balance={wallet.balance} {busy} onrefresh={loadPc} onnext={() => nextMatch('players')} onopen={(id) => (fdId = id)}
            onjoin={(slot) => pcAct('pc_join', { p_slot: slot })} onleave={() => pcAct('pc_leave')} oncollect={() => pcAct('pc_collect', undefined, true)} />
        {/if}
      {/if}
    </div>
    <a class="lnk muted" href="#/cards-guide/duel"><CardIcon name="guide" size={15} /> {L('So funktioniert das Duell', 'How the duel works')}</a>
  {/if}
</div>

<style>
  .duel { display: grid; gap: 14px; }
  .pane { min-width: 0; }
  .resume { justify-self: center; }
  .segs { display: flex; width: fit-content; margin: 0 auto 14px; }
  .lnk { justify-self: center; display: inline-flex; align-items: center; gap: 6px; font-size: .85rem; text-decoration: none; }
</style>
