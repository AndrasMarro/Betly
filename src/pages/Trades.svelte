<script lang="ts">
  import SegTabs from '../components/SegTabs.svelte';
  import CardIcon from '../components/CardIcon.svelte';
  import { supplies } from '../lib/market.svelte';
  import { onDestroy } from 'svelte';
  import { settings, ui } from '../lib/state.svelte';
  import { account, signIn } from '../lib/account.svelte';
  import { myFriends, type Friend } from '../lib/ranks.svelte';
  import { CARD_SET_1, ALL_CARDS, CARD_GROUPS, type CardGroup } from '../lib/cardSet1';
  import { loadCollection, toCard } from '../lib/cards.svelte';
  import { trades, loadTrades, offerTrade, acceptTrade, declineTrade, cancelTrade, friendAlbum, myFree, type Item, type Trade } from '../lib/trades.svelte';
  import Avatar from '../components/Avatar.svelte';
  import PlayerTag from '../components/PlayerTag.svelte';
  import BetlyCard from '../components/BetlyCard.svelte';
  import RarityMark from '../components/RarityMark.svelte';
  import CardZoom from '../components/CardZoom.svelte';

  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  let alive = true;
  onDestroy(() => (alive = false));
  const byId = new Map(ALL_CARDS.map((d) => [d.id, d]));
  const MAX = 5;

  let tab = $state<'in' | 'out' | 'log'>('in');
  let mode = $state<'list' | 'friend' | 'pick'>('list');
  let busy = $state(false);
  let friends = $state<Friend[]>([]);
  let to = $state<Friend | null>(null);
  let mine = $state<Record<string, number>>({}); // my free copies
  let theirs = $state<Record<string, number>>({}); // their free copies
  let give = $state<Record<string, number>>({});
  let want = $state<Record<string, number>>({});
  let zoom = $state<ReturnType<typeof toCard> | null>(null);
  // compact filter for the pickers (shared by both sides)
  let q = $state(''), fr = $state<string | null>(null), fg = $state<CardGroup | null>(null);
  const RARS = ['common', 'uncommon', 'holo', 'ultra', 'gold'];
  const GRPS = [...new Set(CARD_SET_1.map((d) => d.group))];
  const shown = (d: (typeof CARD_SET_1)[number]) => (!q.trim() || d.name.some((n) => n.toLowerCase().includes(q.trim().toLowerCase()))) && (!fr || d.rarity === fr) && (!fg || d.group === fg);
  let hashTo = $state(new URLSearchParams(location.hash.split('?')[1] ?? '').get('to'));

  const list = $derived(
    tab === 'log'
      ? trades.list.filter((t) => t.status !== 'open')
      : trades.list.filter((t) => t.dir === tab && t.status === 'open')
  );
  const inbox = $derived(trades.list.filter((t) => t.dir === 'in' && t.status === 'open').length);
  const outbox = $derived(trades.list.filter((t) => t.dir === 'out' && t.status === 'open').length);
  const st = $derived(trades.status);
  const items = (o: Record<string, number>): Item[] => Object.entries(o).filter(([, n]) => n > 0).map(([card, qty]) => ({ card, qty }));
  const cnt = (o: Record<string, number>) => items(o).length;
  // countdown to the trade start; at zero reload the status so the page opens by itself
  let tick = $state(Date.now());
  $effect(() => {
    if (st?.reason !== 'soon') return;
    const t = setInterval(() => { const now = tick = Date.now(); if (st.ready_at && now >= Date.parse(st.ready_at)) { clearInterval(t); setTimeout(() => loadTrades(), 1500); } }, 1000);
    return () => clearInterval(t);
  });
  const toStart = $derived.by(() => {
    const ms = Math.max(0, Date.parse(st?.ready_at ?? '') - tick) || 0, x = Math.floor(ms / 1000);
    return [Math.floor(x / 3600), Math.floor(x / 60) % 60, x % 60].map((v) => String(v).padStart(2, '0')).join(':');
  });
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
    });
  });

  function syncHash() {
    hashTo = new URLSearchParams(location.hash.split('?')[1] ?? '').get('to');
  }

  $effect(() => {
    const uid = ui.tradeTo || hashTo;
    if (!uid || !friends.length) return;
    const hit = friends.find((x) => x.uid === uid);
    if (hit) {
      ui.tradeTo = null;
      hashTo = null;
      if (location.hash.includes('?to=')) window.history.replaceState(window.history.state, '', '#/trades');
      pickFriend(hit);
    }
  });

  const openMe = () => { ui.friendUid = null; ui.account = true; };
  const openFriend = (uid: string) => { ui.friendUid = uid; ui.account = true; };
  const friendOf = (uid: string) => friends.find((f) => f.uid === uid);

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
    sel[id] = n >= Math.min(max, 10) || sum(sel) >= MAX * 2 ? 0 : n + 1; // server: at most 10 cards per side
  }
  async function send() {
    if (!to) return;
    const f = to, g = items(give), w = items(want);
    await offerTrade(f.uid, g, w);
    if (!alive) return;
    mode = 'list'; tab = 'out';
  }
  const ok = $derived(cnt(give) + cnt(want) > 0);
  const sum = (o: Record<string, number>) => items(o).reduce((n, i) => n + i.qty, 0);
  const tokens = $derived(supplies.v?.tokens);
  const ini = (n: string) => (n.trim()[0] ?? '?').toUpperCase();
  let now = $state(Date.now());
  $effect(() => { const id = setInterval(() => (now = Date.now()), 30000); return () => clearInterval(id); });
  function left(iso: string) {
    const m = Math.max(0, Math.floor((new Date(iso).getTime() - now) / 60000));
    return m >= 1440 ? `${Math.floor(m / 1440)} ${L('T', 'd')}` : m >= 60 ? `${Math.floor(m / 60)} h` : `${m} min`;
  }
</script>

{#snippet cards(its: Item[])}
  <div class="mini">
    {#each its as it}
      {@const d = byId.get(it.card)}
      {#if d}<button type="button" class="m" onclick={() => (zoom = toCard(d))} aria-label={L(d.name[0], d.name[1])}><BetlyCard card={toCard(d)} width={84} strength={0} />{#if it.qty > 1}<b>×{it.qty}</b>{/if}</button>{/if}
    {:else}<span class="none">{L('nichts', 'nothing')}</span>{/each}
  </div>
{/snippet}

{#snippet filterBar()}
  <div class="fbar">
    <input class="fq" type="search" bind:value={q} placeholder={L('Suchen …', 'Search …')} aria-label={L('Kartenname', 'Card name')} />
    <span class="fch">{#each RARS as r}<button type="button" class="fc" class:on={fr === r} aria-pressed={fr === r} aria-label={r} title={r} onclick={() => (fr = fr === r ? null : r)}><RarityMark rarity={r} size={11} /></button>{/each}</span>
    <span class="fch">{#each GRPS as g}<button type="button" class="fc t" class:on={fg === g} aria-pressed={fg === g} onclick={() => (fg = fg === g ? null : g)}>{L(...CARD_GROUPS[g])}</button>{/each}</span>
  </div>
{/snippet}

{#snippet picker(pool: Record<string, number>, sel: Record<string, number>)}
  {@render filterBar()}
  <div class="pool">
    {#each CARD_SET_1.filter((d) => pool[d.id] > 0 && shown(d)) as d (d.id)}
      <button class="cell" class:on={sel[d.id] > 0} onclick={() => bump(sel, d.id, pool[d.id])} aria-label={L(d.name[0], d.name[1])} aria-pressed={sel[d.id] > 0}>
        <BetlyCard card={toCard(d)} width={72} strength={0} />
        <span class="own">{pool[d.id]}</span>
        {#if sel[d.id] > 0}<b class="sel">×{sel[d.id]}</b><span class="tick"><CardIcon name="check" size={14} /></span>{/if}
      </button>
    {:else}<p class="none">{L('Keine freien Karten.', 'No free cards.')}</p>{/each}
  </div>
{/snippet}

{#snippet empty(text: string)}
  <div class="cpanel empty rise">
    <span class="eico"><CardIcon name="trade" size={34} /></span>
    <p>{text}</p>
    <a href="#/cards-guide/trades" class="lnk"><CardIcon name="guide" size={15} /> {L('So funktioniert Tauschen', 'How trading works')}</a>
  </div>
{/snippet}

<svelte:window onhashchange={syncHash} />

<section class="pg">
  {#if !account.user}
    {@render empty(L('Melde dich an, um zu tauschen.', 'Sign in to trade.'))}
  {:else if st && !st.ok}
    <div class="cpanel empty rise">
      <span class="eico"><CardIcon name="lock" size={34} /></span>
      <p>
        {#if st.reason === 'guest'}
          {L('Tauschen geht nur mit einem Google-Konto.', 'Trading needs a Google account.')}
        {:else if st.reason === 'soon'}
          {L('Tauschen startet heute um 16:00.', 'Trading opens today at 16:00.')}
          <b class="cd" aria-live="off">{toStart}</b>
        {:else if st.reason === 'young'}
          {L(`Tauschen ab ${date(st.ready_at)}.`, `Trading unlocks on ${date(st.ready_at)}.`)}
        {:else}
          {L('Tauschen ist für dieses Konto gesperrt.', 'Trading is disabled for this account.')}
        {/if}
      </p>
      {#if st.reason === 'guest'}<button class="btn primary" onclick={() => signIn()}>{L('Mit Google anmelden', 'Sign in with Google')}</button>{/if}
      <a href="#/cards-guide/trades" class="lnk"><CardIcon name="guide" size={15} /> {L('So funktioniert Tauschen', 'How trading works')}</a>
    </div>
    {#if trades.list.length}{@render history()}{/if}
  {:else}
    {#if mode === 'list'}
      <div class="bar">
        <SegTabs items={[{ id: 'in', label: L('Eingang', 'Inbox'), badge: inbox || '' }, { id: 'out', label: L('Ausgang', 'Outbox'), badge: outbox || '' }, { id: 'log', label: L('Verlauf', 'Log') }]} value={tab} onpick={(id) => (tab = id as 'in' | 'out' | 'log')} />
        <div class="rt">
          <span class="tokpill" title={L('Jeder Tausch kostet beide Spieler 1 Tauschmarke. Maximal 3 Marken.', 'Every trade costs both players 1 trade token. Max 3 tokens.')}><CardIcon name="token" size={18} /><b class="mono">{tokens ?? '–'}</b></span>
          <button class="btn primary" onclick={() => (mode = 'friend')}><CardIcon name="token" size={16} /> {L('Neuer Tausch', 'New trade')}</button>
        </div>
      </div>
      {@render history()}
    {:else if mode === 'friend'}
      <div class="bar"><h2>{L('Mit wem?', 'With whom?')}</h2><button class="btn ghost" onclick={() => (mode = 'list')}>{L('Zurück', 'Back')}</button></div>
      <div class="frs">
        {#each friends as f, i (f.id)}
          <div class="fr ptag-host rise" style:--i={Math.min(i, 8)} role="button" tabindex="0" onclick={() => pickFriend(f)} onkeydown={(e) => e.key === 'Enter' && pickFriend(f)}>
            <Avatar avatar={f.avatar} upload={f.upload} google={f.photo} name={f.name} frame={f.frame} size={38} online={!!f.online} />
            <span class="nm"><PlayerTag name={f.name} code={f.code} title={f.title} guest={f.guest} size="sm" /></span>
            <CardIcon name="trade" size={16} />
          </div>
        {:else}
          <div class="cpanel empty rise">
            <span class="eico"><CardIcon name="trade" size={34} /></span>
            <p>{L('Noch keine bestätigten Freunde. Freunde fügst du im Konto-Fenster hinzu (Menü oben rechts).', 'No confirmed friends yet. Add friends in the account dialog (menu, top right).')}</p>
            <a href="#/cards-guide/trades" class="lnk"><CardIcon name="guide" size={15} /> {L('So funktioniert Tauschen', 'How trading works')}</a>
          </div>
        {/each}
      </div>
    {:else if to}
      <div class="bar"><h2>{L('Tausch mit', 'Trade with')} {to.name}</h2><button class="btn ghost" onclick={() => (mode = 'list')}>{L('Abbrechen', 'Cancel')}</button></div>
      <p class="hint">{L('Tippen wählt eine Karte, weiteres Tippen erhöht die Anzahl. Höchstens 5 Arten und 10 Karten je Seite.', 'Tap to pick a card, tap again for more copies. At most 5 kinds and 10 cards per side.')}</p>
      <div class="cols">
        <div class="cpanel"><h3>{L('Ich gebe', 'I give')} <small class="mono">{cnt(give)}/{MAX} {L('Arten', 'kinds')}, {sum(give)}/{MAX * 2} {L('Karten', 'cards')}</small></h3>{@render picker(mine, give)}</div>
        <div class="cpanel"><h3>{L('Ich will', 'I want')} <small class="mono">{cnt(want)}/{MAX} {L('Arten', 'kinds')}, {sum(want)}/{MAX * 2} {L('Karten', 'cards')}</small></h3>{@render picker(theirs, want)}</div>
      </div>
      <button class="btn primary" disabled={busy || !ok} onclick={() => run(send)}><CardIcon name="check" size={16} /> {L('Angebot senden', 'Send offer')}</button>
    {/if}
  {/if}
</section>

{#snippet history()}
  {#each list as t, i (t.id)}
    {@const left_ = t.dir === 'in' ? t.take : t.give}
    {@const right_ = t.dir === 'in' ? t.give : t.take}
    {@const fr = friendOf(t.other)}
    <div class="tr cpanel rise" style:--i={Math.min(i, 8)}>
      <div class="who">
        <div class="p">
          <button type="button" class="avbtn" onclick={openMe} aria-label={L('Mein Profil ansehen', 'View my profile')}>
            <Avatar avatar={account.user?.avatarCard} upload={account.user?.upload} google={account.user?.picReady ? account.user?.avatar : null} name={settings.name || account.user?.name || '?'} frame={account.user?.frame} size={48} />
          </button>
          <PlayerTag name={settings.name || account.user?.name || L('Du', 'You')} title={account.user?.title} size="sm" onopen={openMe} />
        </div>
        <span class="mid"><CardIcon name="trade" size={22} /></span>
        <div class="p">
          <button type="button" class="avbtn" onclick={() => openFriend(t.other)} aria-label={L('Profil ansehen', 'View profile')}>
            <Avatar avatar={t.other_avatar ?? fr?.avatar} upload={t.other_upload ?? fr?.upload} google={t.other_photo ?? fr?.photo} name={t.other_name} frame={t.other_frame ?? fr?.frame} size={48} online={fr ? !!fr.online : null} />
          </button>
          <PlayerTag name={t.other_name} title={t.other_title ?? fr?.title} size="sm" onopen={() => openFriend(t.other)} />
        </div>
        <span class="st">
          <em class="ui-badge" class:accent={t.status === 'open'} class:ok={t.status === 'done'}>{#if t.status === 'done'}<CardIcon name="check" size={12} /> {/if}{L(...STATE[t.status])}</em>
          {#if t.status === 'open'}<span class="tm"><CardIcon name="clock" size={13} /> {left(t.expires_at)}</span>{/if}
        </span>
      </div>
      <div class="sides">
        <div class="gv"><small>{L('Du gibst', 'You give')}</small>{@render cards(left_)}</div>
        <span class="swap" aria-hidden="true"><CardIcon name="trade" size={26} /></span>
        <div class="gv get"><small>{L('Du bekommst', 'You get')}</small>{@render cards(right_)}</div>
      </div>
      {#if t.status === 'open'}
        <div class="row">
          {#if t.dir === 'in'}
            <button class="btn primary" disabled={busy} onclick={() => run(() => acceptTrade(t.id))}><CardIcon name="check" size={16} /> {L('Annehmen', 'Accept')}</button>
            <button class="btn ghost" disabled={busy} onclick={() => run(() => declineTrade(t.id))}>{L('Ablehnen', 'Decline')}</button>
          {:else}
            <button class="btn ghost" disabled={busy} onclick={() => run(() => cancelTrade(t.id))}>{L('Zurückziehen', 'Withdraw')}</button>
          {/if}
        </div>
      {/if}
    </div>
  {:else}
    {#if trades.loaded}
      <div class="cpanel empty rise">
        <span class="eico"><CardIcon name="trade" size={34} /></span>
        <p>{tab === 'in' ? L('Keine offenen Angebote im Eingang.', 'No open offers in your inbox.') : tab === 'out' ? L('Keine offenen Angebote im Ausgang. Starte einen neuen Tausch mit einem Freund.', 'No open outgoing offers. Start a new trade with a friend.') : L('Noch keine abgeschlossenen oder abgelehnten Angebote im Verlauf.', 'No completed or declined trades in your log yet.')}</p>
        <a href="#/cards-guide/trades" class="lnk"><CardIcon name="guide" size={15} /> {L('So funktioniert Tauschen', 'How trading works')}</a>
      </div>
    {:else}<p class="hint">…</p>{/if}
  {/each}
{/snippet}

{#if zoom}<CardZoom card={zoom} onclose={() => (zoom = null)} />{/if}

<style>
  .cd { display: block; margin-top: 8px; font-size: 2rem; font-variant-numeric: tabular-nums; letter-spacing: .04em; color: var(--text); }
  .pg { padding: 6px 0 0; --c-t: #2dd4bf; }
  :global([data-theme='ivory']) .pg { --c-t: #0f8f84; }
  .tokpill { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 999px; color: var(--c-t); font-size: 1.05rem; cursor: help; border: 1px solid color-mix(in srgb, var(--c-t) 35%, var(--line)); background: color-mix(in srgb, var(--c-t) 10%, var(--surface)); }
  .rt { display: flex; align-items: center; gap: 10px; }
  .eico { width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center; color: var(--c-t); background: color-mix(in srgb, var(--c-t) 14%, transparent); border: 1px dashed color-mix(in srgb, var(--c-t) 45%, var(--line)); }
  .bar { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin: 0 0 12px; }
  .bar :global(.seg) { margin-top: 0; }
  .bar .btn { display: inline-flex; align-items: center; gap: 8px; }
  .bar { margin-top: 14px; }
  h2 { margin: 0; font-size: 1.05rem; font-weight: 650; letter-spacing: -0.01em; }
  h3 { margin: 0 0 12px; font-size: 1.02rem; font-weight: 650; letter-spacing: -0.01em; display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; align-items: baseline; }
  h3 small { color: var(--muted); font-weight: 400; font-size: .72rem; }
  .hint { color: var(--muted); margin: 0 0 12px; max-width: 68ch; }
  .row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
  .row .btn { display: inline-flex; align-items: center; gap: 8px; }
  .empty { margin-top: 14px; display: grid; justify-items: center; gap: 10px; text-align: center; color: var(--muted); padding-block: 26px; }
  .empty p { margin: 0; max-width: 44ch; }
  .lnk { display: inline-flex; align-items: center; gap: 6px; color: var(--accent); font-size: .85rem; font-weight: 600; text-decoration: none; }
  .frs { display: grid; gap: 8px; }
  .fr { display: flex; align-items: center; gap: 12px; width: 100%; text-align: left; padding: 10px 14px; border-radius: 14px; border: 1px solid var(--line); background: var(--surface); color: var(--text); cursor: pointer; font: inherit; transition: border-color .2s var(--ease-snap); }
  .fr .nm { flex: 1; font-weight: 600; }
  .fr:active { transform: scale(.97); }
  .tr { margin-top: 12px; display: grid; gap: 14px; }
  .who { display: grid; grid-template-columns: 1fr auto 1fr; align-items: start; gap: 8px; }
  .p { display: grid; justify-items: center; gap: 6px; min-width: 0; text-align: center; }
  .p :global(.ptag) { justify-content: center; }
  .mid { padding-top: 14px; }
  .avbtn { border: 0; background: none; padding: 0; cursor: pointer; border-radius: 50%; line-height: 0; transition: box-shadow .2s var(--ease-snap), transform .2s var(--spring-snappy); }
  @media (hover: hover) { .avbtn:hover { box-shadow: 0 0 0 2px var(--accent), 0 0 14px color-mix(in srgb, var(--accent) 45%, transparent); } }
  .avbtn:active { transform: scale(.94); }
  .mid { color: var(--muted); display: grid; place-items: center; }
  .st { grid-column: 1 / -1; display: flex; justify-content: center; align-items: center; gap: 8px; }
  .tm { display: inline-flex; align-items: center; gap: 4px; font-size: .75rem; color: var(--muted); }
  .sides { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 10px; }
  .gv { padding: 12px; min-height: 150px; border-radius: 14px; background: var(--bg-2); border: 1px solid var(--line); display: flex; flex-direction: column; align-items: center; }
  .gv.get { border-color: color-mix(in srgb, var(--c-t) 40%, var(--line)); background: color-mix(in srgb, var(--c-t) 6%, var(--bg-2)); }
  .swap { color: var(--c-t); display: grid; place-items: center; }
  small { color: var(--muted); }
  .mini { display: flex; flex-wrap: wrap; justify-content: center; align-content: center; flex: 1; gap: 10px; margin-top: 8px; }
  .m { position: relative; border: 0; background: none; padding: 0; line-height: 0; cursor: zoom-in; border-radius: 8px; transition: transform .2s var(--spring-snappy); }
  @media (hover: hover) { .m:hover { transform: translateY(-2px); } }
  .m b, .sel { position: absolute; top: -5px; right: -5px; background: var(--accent); color: var(--accent-ink); font-size: .7rem; padding: 1px 6px; border-radius: 999px; }
  .none { color: var(--muted); font-size: .85rem; margin: 8px 0 0; }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 16px; }
  .fbar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 8px; }
  .fq { flex: 1 1 110px; min-width: 0; max-width: 170px; height: 26px; padding: 0 9px; font-size: .78rem; border-radius: 999px; border: 1px solid var(--line); background: var(--bg-2); color: var(--text); }
  .fch { display: inline-flex; flex-wrap: wrap; gap: 4px; }
  .fc { display: inline-grid; place-items: center; min-width: 24px; height: 24px; padding: 0 7px; border-radius: 999px; border: 1px solid var(--line); background: var(--surface); color: var(--muted); font: inherit; font-size: .68rem; cursor: pointer; }
  .fc.on { border-color: var(--accent); color: var(--text); background: color-mix(in srgb, var(--accent) 16%, var(--surface)); }
  .pool { display: grid; grid-template-columns: repeat(auto-fill, minmax(80px, 1fr)); gap: 10px; max-height: 60vh; overflow-y: auto; padding: 6px; justify-items: center; }
  .cell { position: relative; background: none; border: 2px solid transparent; border-radius: 12px; padding: 2px; color: inherit; cursor: pointer; transition: border-color .2s var(--ease-snap), transform .2s var(--ease-snap); }
  .cell.on { border-color: var(--accent); }
  .cell:active { transform: scale(.97); }
  .own { position: absolute; bottom: 4px; left: 4px; background: rgba(0, 0, 0, .7); color: #fff; font-size: .68rem; padding: 0 6px; border-radius: 999px; }
  .tick { position: absolute; bottom: 4px; right: 4px; width: 20px; height: 20px; border-radius: 50%; display: grid; place-items: center; background: var(--accent); color: var(--accent-ink); }
  @media (hover: hover) { .cell:not(.on):hover { transform: translateY(-3px); } .fr:hover { border-color: var(--accent); } }
  @media (max-width: 560px) {
    .cols, .sides { grid-template-columns: 1fr; }
    .swap { transform: rotate(90deg); }
    .gv { min-height: 0; }
    .rt { width: 100%; }
    .rt .btn { flex: 1; }
    .bar :global(.seg) { max-width: 100%; }
    .bar .btn { justify-content: center; }
    .row .btn { flex: 1; justify-content: center; }
  }
  @media (prefers-reduced-motion: reduce) { .cell, .fr { transition: none; } }
</style>
