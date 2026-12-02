<script lang="ts">
  import { onDestroy } from 'svelte';
  import { settings } from '../lib/state.svelte';
  import { account, signIn } from '../lib/account.svelte';
  import { myFriends, type Friend } from '../lib/ranks.svelte';
  import { CARD_SET_1 } from '../lib/cardSet1';
  import { loadCollection, toCard } from '../lib/cards.svelte';
  import { trades, loadTrades, offerTrade, acceptTrade, declineTrade, cancelTrade, friendAlbum, myFree, type Item, type Trade } from '../lib/trades.svelte';
  import BetlyCard from '../components/BetlyCard.svelte';

  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  let alive = true;
  onDestroy(() => (alive = false));
  const byId = new Map(CARD_SET_1.map((d) => [d.id, d]));
  const MAX = 5;

  let tab = $state<'in' | 'out'>('in');
  let mode = $state<'list' | 'friend' | 'pick'>('list');
  let busy = $state(false);
  let friends = $state<Friend[]>([]);
  let to = $state<Friend | null>(null);
  let mine = $state<Record<string, number>>({}); // my free copies
  let theirs = $state<Record<string, number>>({}); // their free copies
  let give = $state<Record<string, number>>({});
  let want = $state<Record<string, number>>({});
  const q = new URLSearchParams(location.hash.split('?')[1] ?? '');

  const list = $derived(trades.list.filter((t) => t.dir === tab));
  const inbox = $derived(trades.list.filter((t) => t.dir === 'in' && t.status === 'open').length);
  const st = $derived(trades.status);
  const items = (o: Record<string, number>): Item[] => Object.entries(o).filter(([, n]) => n > 0).map(([card, qty]) => ({ card, qty }));
  const cnt = (o: Record<string, number>) => items(o).length;
  const date = (s: string | null) => (s ? new Date(s).toLocaleDateString(settings.lang === 'de' ? 'de-CH' : 'en-GB') : '');
  const STATE: Record<Trade['status'], [string, string]> = {
    open: ['offen', 'open'], done: ['abgeschlossen', 'done'], declined: ['abgelehnt', 'declined'], cancelled: ['zurückgezogen', 'withdrawn'], expired: ['abgelaufen', 'expired'],
  };

  $effect(() => {
    if (!account.user) return;
    loadTrades();
    loadCollection();
    myFriends().then((f) => {
      if (!alive) return;
      friends = (f ?? []).filter((x) => x.state === 'friend');
      const uid = q.get('to');
      const hit = uid && friends.find((x) => x.uid === uid);
      if (hit && mode === 'list') pickFriend(hit);
    });
  });

  async function run(f: () => Promise<unknown>) {
    if (busy) return;
    busy = true;
    try { await f(); } catch { /* message already shown */ }
    if (alive) busy = false;
  }
  async function pickFriend(f: Friend) {
    to = f; give = {}; want = {}; mode = 'pick';
    const [m, a] = await Promise.all([myFree(), friendAlbum(f.uid).catch(() => [])]);
    if (!alive) return;
    mine = Object.fromEntries(Object.entries(m).filter(([, n]) => n > 0));
    theirs = Object.fromEntries(a.filter((r) => r.free > 0).map((r) => [r.card_id, r.free]));
  }
  // tap: 0 -> 1 -> ... -> max -> 0; at most MAX different cards
  function bump(sel: Record<string, number>, id: string, max: number) {
    const n = sel[id] ?? 0;
    if (n === 0 && cnt(sel) >= MAX) return;
    sel[id] = n >= Math.min(max, 10) ? 0 : n + 1;
  }
  async function send() {
    if (!to) return;
    const f = to, g = items(give), w = items(want);
    await offerTrade(f.uid, g, w);
    if (!alive) return;
    mode = 'list'; tab = 'out';
  }
  const ok = $derived(cnt(give) + cnt(want) > 0);
</script>

{#snippet cards(its: Item[])}
  <div class="mini">
    {#each its as it}
      {@const d = byId.get(it.card)}
      {#if d}<span class="m"><BetlyCard card={toCard(d)} width={64} strength={0} />{#if it.qty > 1}<b>×{it.qty}</b>{/if}</span>{/if}
    {:else}<span class="none">{L('nichts', 'nothing')}</span>{/each}
  </div>
{/snippet}

{#snippet picker(pool: Record<string, number>, sel: Record<string, number>)}
  <div class="pool">
    {#each CARD_SET_1.filter((d) => pool[d.id] > 0) as d (d.id)}
      <button class="cell" class:on={sel[d.id] > 0} onclick={() => bump(sel, d.id, pool[d.id])} aria-label={L(d.name[0], d.name[1])} aria-pressed={sel[d.id] > 0}>
        <BetlyCard card={toCard(d)} width={72} strength={0} />
        <span class="own">{pool[d.id]}</span>
        {#if sel[d.id] > 0}<b class="sel">×{sel[d.id]}</b>{/if}
      </button>
    {:else}<p class="hint">{L('Keine freien Karten.', 'No free cards.')}</p>{/each}
  </div>
{/snippet}

<section class="wrap pg">
  <div class="top">
    <h1>{L('Tausch', 'Trade')}</h1>
    <div class="row">
      <a class="btn" href="#/album">{L('Album', 'Album')}</a>
      <a class="btn" href="#/packs">{L('Packs', 'Packs')}</a>
    </div>
  </div>

  {#if !account.user}
    <p class="hint">{L('Melde dich an, um zu tauschen.', 'Sign in to trade.')}</p>
  {:else if st && !st.ok}
    <p class="hint">
      {#if st.reason === 'guest'}
        {L('Tauschen geht nur mit einem Google-Konto.', 'Trading needs a Google account.')}
        <button class="btn" onclick={() => signIn()}>{L('Mit Google anmelden', 'Sign in with Google')}</button>
      {:else if st.reason === 'young'}
        {L(`Tauschen ab ${date(st.ready_at)}.`, `Trading unlocks on ${date(st.ready_at)}.`)}
      {:else}
        {L('Tauschen ist für dieses Konto gesperrt.', 'Trading is disabled for this account.')}
      {/if}
    </p>
    {#if trades.list.length}{@render history()}{/if}
  {:else if mode === 'list'}
    <div class="bar">
      <div class="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'in'} class:on={tab === 'in'} onclick={() => (tab = 'in')}>{L('Eingang', 'Inbox')}{#if inbox} <span class="mark">{inbox}</span>{/if}</button>
        <button role="tab" aria-selected={tab === 'out'} class:on={tab === 'out'} onclick={() => (tab = 'out')}>{L('Ausgang', 'Outbox')}</button>
      </div>
      <button class="btn primary" onclick={() => (mode = 'friend')}>{L('Neuer Tausch', 'New trade')}</button>
    </div>
    {@render history()}
  {:else if mode === 'friend'}
    <div class="bar"><h2>{L('Mit wem?', 'With whom?')}</h2><button class="btn ghost" onclick={() => (mode = 'list')}>{L('Zurück', 'Back')}</button></div>
    {#each friends as f (f.id)}
      <button class="fr" onclick={() => pickFriend(f)}>{f.name}{f.code ? `#${f.code}` : ''}{#if f.guest} 👤{/if}</button>
    {:else}<p class="hint">{L('Noch keine bestätigten Freunde. Freunde fügst du im Konto-Fenster hinzu.', 'No confirmed friends yet. Add friends in the account dialog.')}</p>{/each}
  {:else if to}
    <div class="bar"><h2>{L('Tausch mit', 'Trade with')} {to.name}</h2><button class="btn ghost" onclick={() => (mode = 'list')}>{L('Abbrechen', 'Cancel')}</button></div>
    <p class="hint">{L('Tippen wählt eine Karte, weiteres Tippen erhöht die Anzahl. Höchstens 5 Karten je Seite.', 'Tap to pick a card, tap again for more copies. At most 5 cards per side.')}</p>
    <div class="cols">
      <div><h3>{L('Ich gebe', 'I give')} <small>{cnt(give)}/{MAX}</small></h3>{@render picker(mine, give)}</div>
      <div><h3>{L('Ich will', 'I want')} <small>{cnt(want)}/{MAX}</small></h3>{@render picker(theirs, want)}</div>
    </div>
    <button class="btn primary" disabled={busy || !ok} onclick={() => run(send)}>{L('Angebot senden', 'Send offer')}</button>
  {/if}
</section>

{#snippet history()}
  {#each list as t (t.id)}
    <div class="tr">
      <div class="who"><b>{t.other_name}{t.other_code ? `#${t.other_code}` : ''}</b> <em class="badge" class:live={t.status === 'open'}>{L(...STATE[t.status])}</em></div>
      <div class="sides">
        <div><small>{t.dir === 'in' ? L('Du bekommst', 'You get') : L('Du gibst', 'You give')}</small>{@render cards(t.give)}</div>
        <div><small>{t.dir === 'in' ? L('Du gibst', 'You give') : L('Du bekommst', 'You get')}</small>{@render cards(t.take)}</div>
      </div>
      {#if t.status === 'open'}
        <div class="row">
          {#if t.dir === 'in'}
            <button class="btn primary" disabled={busy} onclick={() => run(() => acceptTrade(t.id))}>{L('Annehmen', 'Accept')}</button>
            <button class="btn ghost" disabled={busy} onclick={() => run(() => declineTrade(t.id))}>{L('Ablehnen', 'Decline')}</button>
          {:else}
            <button class="btn ghost" disabled={busy} onclick={() => run(() => cancelTrade(t.id))}>{L('Zurückziehen', 'Withdraw')}</button>
          {/if}
        </div>
      {/if}
    </div>
  {:else}<p class="hint">{trades.loaded ? L('Keine Angebote.', 'No offers.') : '…'}</p>{/each}
{/snippet}

<style>
  .pg { padding: 24px 20px 60px; background: var(--surface); border: 1px solid var(--line); border-radius: 20px; margin-block: 20px 48px; }
  .top, .bar { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
  .bar { margin: 18px 0 12px; }
  h1 { margin: 0; font-size: 1.5rem; letter-spacing: -0.02em; }
  h2 { margin: 0; font-size: 1.1rem; }
  h3 { margin: 0 0 8px; font-size: .95rem; }
  h3 small { color: var(--muted); font-weight: 400; }
  .hint { color: var(--muted); margin: 14px 0 0; max-width: 68ch; display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
  .row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
  .tabs { display: flex; gap: 4px; padding: 3px; border-radius: 16px; border: 1px solid var(--line); background: var(--bg-2); }
  .tabs button { border: 0; background: transparent; color: var(--muted); padding: 8px 14px; border-radius: 12px; font-size: .85rem; font-weight: 500; }
  .tabs button.on { background: var(--surface-2); color: var(--text); }
  .mark { background: var(--accent); color: var(--accent-ink); font-size: .72rem; font-weight: 700; padding: 1px 7px; border-radius: 999px; }
  .fr { display: block; width: 100%; text-align: left; margin-bottom: 6px; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--line-2); background: var(--bg-2); color: var(--text); }
  .tr { margin-top: 12px; padding: 12px; border: 1px solid var(--line-2); border-radius: 14px; background: var(--bg-2); display: grid; gap: 10px; }
  .badge { font-style: normal; font-size: .7rem; padding: 2px 8px; border-radius: 999px; border: 1px solid var(--line-2); color: var(--muted); }
  .badge.live { color: var(--accent); border-color: var(--accent); }
  .sides { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  small { color: var(--muted); }
  .mini { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
  .m { position: relative; }
  .m b, .sel { position: absolute; top: -5px; right: -5px; background: var(--accent); color: var(--accent-ink); font-size: .7rem; padding: 1px 6px; border-radius: 999px; }
  .none { color: var(--muted); font-size: .85rem; }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 16px; }
  .pool { display: flex; flex-wrap: wrap; gap: 10px; max-height: 60vh; overflow-y: auto; padding: 6px; }
  .cell { position: relative; background: none; border: 2px solid transparent; border-radius: 12px; padding: 2px; color: inherit; cursor: pointer; }
  .cell.on { border-color: var(--accent); }
  .own { position: absolute; bottom: 4px; left: 4px; background: rgba(0, 0, 0, .7); color: #fff; font-size: .68rem; padding: 0 6px; border-radius: 999px; }
  @media (max-width: 560px) {
    .pg { padding: 18px 14px 40px; }
    .cols, .sides { grid-template-columns: 1fr; }
  }
</style>
