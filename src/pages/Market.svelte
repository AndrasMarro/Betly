<script lang="ts">
  import RarityMark from '../components/RarityMark.svelte';
  import { onDestroy } from 'svelte';
  import { settings, wallet, fmt } from '../lib/state.svelte';
  import { account } from '../lib/account.svelte';
  import { CARD_SET_1 } from '../lib/cardSet1';
  import { collection, loadCollection, toCard } from '../lib/cards.svelte';
  import { market, loadMarket, marketBuy, marketSwap, type Ware } from '../lib/market.svelte';
  import { myFree } from '../lib/trades.svelte';
  import CardIcon from '../components/CardIcon.svelte';
  import BetlyCard from '../components/BetlyCard.svelte';
  import CardZoom, { ownedOf } from '../components/CardZoom.svelte';

  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  const DEF = Object.fromEntries(CARD_SET_1.map((d) => [d.id, d]));
  const RN = ['Common', 'Uncommon', 'Holo-Rare', 'Full-Art', 'Gold / Secret'];
  const RID = ['common', 'uncommon', 'holo', 'ultra', 'gold'] as const;
  const RARITY = ['common', 'uncommon', 'holo', 'ultra', 'gold'];
  let alive = true;
  onDestroy(() => (alive = false));
  let innerWidth = $state(400);
  const cw = $derived(innerWidth <= 560 ? Math.min(150, Math.floor((innerWidth - 160) / 2)) : 150);

  // countdown to midnight in Zurich
  let now = $state(Date.now());
  const tick = setInterval(() => (now = Date.now()), 1000);
  onDestroy(() => clearInterval(tick));
  const left = $derived.by(() => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Zurich', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(now)).map((x) => [x.type, +x.value]));
    return 86400 - (p.hour * 3600 + p.minute * 60 + p.second);
  });
  const clock = $derived(`${Math.floor(left / 3600)}:${String(Math.floor(left / 60) % 60).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`);
  let lastLeft = 0;
  $effect(() => { if (left > lastLeft + 600 && lastLeft > 0 && account.user) loadMarket(); lastLeft = left; });

  $effect(() => { if (account.user) { loadMarket(); loadCollection(); } });

  let busy = $state(false);
  let got = $state<string | null>(null);
  let swapSlot = $state<Ware | null>(null);
  let free = $state<Record<string, number>>({});
  let pick = $state<string[]>([]);
  let zoom = $state<ReturnType<typeof toCard> | null>(null);
  // server rule 'owned': the swap ware itself must not be in the collection yet
  const hasWare = (w: Ware) => collection.loaded && (collection.qty[w.card_id] ?? 0) > 0;

  async function run(f: () => Promise<string>) {
    if (busy) return;
    busy = true;
    try { const c = await f(); if (alive) { got = c; swapSlot = null; } } catch { /* message already shown */ }
    if (alive) busy = false;
  }
  const buy = (w: Ware, pay: 'credits' | 'dust') => run(() => marketBuy(w.slot, pay));
  async function openSwap(w: Ware) {
    swapSlot = w; pick = [];
    free = await myFree();
  }
  const dupesOf = (w: Ware) => CARD_SET_1.filter((d) => RARITY.indexOf(d.rarity) === w.swap_rarity && (free[d.id] ?? 0) - 1 > 0 && (collection.qty[d.id] ?? 0) > 1);
  const avail = (id: string) => Math.max(0, Math.min(free[id] ?? 0, collection.qty[id] ?? 0) - 1) - pick.filter((x) => x === id).length;
  const add = (id: string, w: Ware) => { if (pick.length < (w.swap_n ?? 0) && avail(id) > 0) pick = [...pick, id]; };
  const drop = (i: number) => (pick = pick.filter((_, k) => k !== i));
  const secret = (w: Ware) => w.rarity === 4 && !collection.qty[w.card_id];
  const name = (id: string) => L(DEF[id].name[0], DEF[id].name[1]);
</script>

<svelte:window bind:innerWidth onkeydown={(e) => e.key === 'Escape' && !zoom && ((got = null), (swapSlot = null))} />

<section class="pg">
  <header class="head">
    <div class="ttl">
      <span class="eyebrow">{L('Hinterzimmer', 'Back room')}</span>
      <h1>{L('Schwarzmarkt', 'Black market')}</h1>
    </div>
    <div class="clk" role="timer" aria-label={L('Neue Ware in', 'New stock in')}>
      <CardIcon name="clock" size={18} />
      <span class="cl-l">{L('Neue Ware in', 'New stock in')}</span>
      <b class="mono">{clock}</b>
    </div>
  </header>

  {#if !account.user}
    <p class="msg">{L('Melde dich an, um zu kaufen.', 'Sign in to shop.')}</p>
  {:else if !market.loaded}
    <p class="msg">…</p>
  {:else}
    {@const buys = market.list.filter((w) => w.kind !== 'swap')}
    {@const top = buys.reduce<Ware | null>((m, w) => (!m || w.rarity > m.rarity ? w : m), null)}
    {@const swaps = market.list.filter((w) => w.kind === 'swap')}
    {#snippet cardOf(w: Ware, width: number)}
      <div class="cardbox">
        {#if secret(w)}
          <div class="mystery" style:width="{width}px"><span>???</span></div>
        {:else}
          <button class="zoomb" onclick={() => (zoom = toCard(DEF[w.card_id]))} aria-label={name(w.card_id)}><BetlyCard card={toCard(DEF[w.card_id])} width={width} strength={6} owned={ownedOf(w.card_id) === 0 ? 0 : undefined} /></button>
        {/if}
        {#if w.bought}<span class="stamp">{L('Verkauft', 'Sold')}</span>{/if}
      </div>
    {/snippet}
    {#snippet prices(w: Ware)}
      {@const noC = wallet.balance < w.credits}
      {@const noD = collection.dust < w.dust}
      {#if w.bought}
        <div class="soldbar">{L('Verkauft', 'Sold')}</div>
      {:else}
        <div class="pay">
          <button class="btn buy" disabled={busy || noC} title={noC ? L('Nicht genug Credits', 'Not enough credits') : `${fmt(w.credits)} Credits`} aria-label={`${fmt(w.credits)} Credits`} onclick={() => buy(w, 'credits')}>
            <span class="chip" data-v="1000" style="--size:16px"></span><span class="amt mono">{fmt(w.credits)}</span>
          </button>
          <button class="btn buy dust" disabled={busy || noD} title={noD ? L('Nicht genug Splitter', 'Not enough shards') : `${fmt(w.dust)} ${L('Splitter', 'Shards')}`} aria-label={`${fmt(w.dust)} ${L('Splitter', 'Shards')}`} onclick={() => buy(w, 'dust')}>
            <CardIcon name="shard" size={16} /><span class="amt mono">{fmt(w.dust)}</span>
          </button>
        </div>
      {/if}
    {/snippet}

    {#if top}
      <article class="hero rise r{top.rarity}" class:sold={top.bought}>
        <div class="hero-c">{@render cardOf(top, Math.min(220, innerWidth - 90))}</div>
        <div class="hero-i">
          <span class="lbl">{top.slot === 4 && top.rarity === 4 ? L('Geheimfach', 'Hidden drawer') : L('Hauptangebot', 'Top offer')}</span>
          <b class="rar r{top.rarity}"><RarityMark rarity={RID[top.rarity]} size={14} /> {RN[top.rarity]}</b>
          <p class="who">{secret(top) ? '???' : name(top.card_id)}</p>
          {@render prices(top)}
        </div>
      </article>
    {/if}

    <div class="grid" style="--cw:{cw}px">
      {#each buys.filter((w) => w !== top) as w, n (w.slot)}
        <div class="stall rise" class:sold={w.bought} style="--i:{n + 1}">
          <span class="lbl">{L('Ware', 'Stock')} {w.slot}</span>
          {@render cardOf(w, cw)}
          <b class="rar r{w.rarity}"><RarityMark rarity={RID[w.rarity]} size={14} /> {RN[w.rarity]}</b>
          {@render prices(w)}
        </div>
      {/each}
    </div>

    {#each swaps as w (w.slot)}
      <article class="swap rise" class:sold={w.bought} style="--i:6">
        <span class="lbl">{L('Tauschhandel', 'Swap deal')}</span>
        <div class="deal">
          <div class="give" aria-hidden="true">
            <span class="stack"><i></i><i></i><i></i></span>
            <b class="mono">{w.swap_n}× <RarityMark rarity={RID[w.swap_rarity ?? 2]} size={14} /></b>
          </div>
          <span class="arr" aria-hidden="true">→</span>
          <div class="get">{@render cardOf(w, Math.min(120, cw))}<b class="mono">1× <RarityMark rarity={RID[w.rarity]} size={14} /></b></div>
        </div>
        <p class="sub">{L(`${w.swap_n} Dubletten (${RN[w.swap_rarity ?? 2]}) gegen 1 × ${RN[w.rarity]}`, `${w.swap_n} duplicates (${RN[w.swap_rarity ?? 2]}) for 1 × ${RN[w.rarity]}`)}</p>
        {#if w.bought}
          <div class="soldbar">{L('Verkauft', 'Sold')}</div>
        {:else}
          <button class="btn primary" disabled={busy || hasWare(w)} onclick={() => openSwap(w)}><CardIcon name="trade" size={16} />{L('Tauschen', 'Swap')}</button>
          {#if hasWare(w)}<p class="why" role="status">{L('Hast du schon – Tausch nicht möglich', 'You already have it – swap not possible')}</p>{/if}
        {/if}
      </article>
    {/each}
    <p class="msg small">{L('Jede Ware kannst du einmal pro Tag kaufen. Das Angebot ist für alle gleich.', 'You can buy each item once per day. Everyone sees the same stock.')}</p>
  {/if}
</section>

{#if swapSlot}
  {@const w = swapSlot}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="lb" role="dialog" aria-modal="true" aria-label={L('Tauschhandel', 'Swap deal')} tabindex="-1" onclick={() => (swapSlot = null)}>
    <div class="dlg" onclick={(e) => e.stopPropagation()}>
      <h2>{L(`Wähle ${w.swap_n} Dubletten`, `Choose ${w.swap_n} duplicates`)} ({pick.length}/{w.swap_n})</h2>
      <p class="hint">{L('Nur Dubletten, von jeder Karte bleibt mindestens eine bei dir. Tippe eine Karte an, um sie zu wählen.', 'Duplicates only, at least one copy of each stays with you. Tap a card to select it.')}</p>
      {#if pick.length}
        <div class="chosen">{#each pick as id, i}<button class="btn" onclick={() => drop(i)}>{name(id)} ✕</button>{/each}</div>
      {/if}
      {#if dupesOf(w).length === 0}
        <p class="hint">{L('Du hast keine passenden Dubletten.', 'You have no matching duplicates.')}</p>
      {:else}
        <div class="dgrid">
          {#each dupesOf(w) as d (d.id)}
            <button class="dc" onclick={() => add(d.id, w)} disabled={avail(d.id) < 1 || pick.length >= (w.swap_n ?? 0)} aria-label={name(d.id)}>
              <BetlyCard card={toCard(d)} width={86} strength={0} />
              <span class="mono">×{avail(d.id)}</span>
            </button>
          {/each}
        </div>
      {/if}
      <div class="ctl">
        <button class="btn primary" disabled={busy || hasWare(w) || pick.length !== w.swap_n} onclick={() => run(() => marketSwap(w.slot, pick))}>{L('Tauschen', 'Swap')}</button>
        {#if hasWare(w)}<p class="why" role="status">{L('Hast du schon – Tausch nicht möglich', 'You already have it – swap not possible')}</p>{/if}
        <button class="btn" onclick={() => (swapSlot = null)}>{L('Abbrechen', 'Cancel')}</button>
      </div>
    </div>
  </div>
{/if}

{#if zoom}<CardZoom card={zoom} onclose={() => (zoom = null)} />{/if}

{#if got}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <div class="lb" role="dialog" aria-modal="true" aria-label={name(got)} tabindex="-1" onclick={() => (got = null)}>
    <div class="dlg got">
      <BetlyCard card={toCard(DEF[got])} width={Math.min(300, innerWidth - 60)} strength={12} />
      <p>{name(got)}</p>
      <button class="btn primary" onclick={() => (got = null)}>{L('Weiter', 'Continue')}</button>
    </div>
  </div>
{/if}

<style>
  .pg { margin-top: 6px; padding: 16px; display: grid; gap: 16px; border-radius: 22px; border: 1px solid #ffffff12;
    background: radial-gradient(ellipse 70% 40% at 50% 0%, #ff4d4d1f, transparent 70%), radial-gradient(ellipse 50% 35% at 100% 100%, #ffc9331a, transparent 70%),
      repeating-linear-gradient(90deg, #ffffff06 0 1px, transparent 1px 56px), linear-gradient(180deg, #121014, #09080b); }
  .pg :is(.hero, .stall, .head) { background-color: #16131a; }
  .hint { color: var(--muted); margin: 10px 0; }
  .head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding: 16px 18px; border: 1px solid var(--line); border-radius: 16px;
    background: linear-gradient(135deg, #ff4d4d24, #16131a 60%); border-color: #ff4d4d33; }
  .eyebrow { font-size: .7rem; letter-spacing: .16em; text-transform: uppercase; color: var(--muted); }
  h1 { margin: 2px 0 0; font-size: clamp(1.4rem, 5vw, 2rem); line-height: 1.1; }
  .clk { display: inline-flex; align-items: center; gap: 8px; padding: 8px 14px; border-radius: 12px; background: var(--surface-2); border: 1px solid var(--accent); }
  .cl-l { font-size: .78rem; color: var(--muted); }
  .clk b { font-size: 1.35rem; color: var(--accent); font-variant-numeric: tabular-nums; }
  .msg { text-align: center; color: var(--muted); }
  .msg.small { font-size: .82rem; margin: 4px 0 0; }
  .lbl { font-size: .7rem; letter-spacing: .1em; text-transform: uppercase; color: var(--muted); }
  .rar { font-size: .78rem; letter-spacing: .04em; }
  .rar.r2 { color: #8fbaff; } .rar.r3 { color: var(--text); } .rar.r4 { color: #ffc933; }

  .hero { position: relative; display: grid; grid-template-columns: auto 1fr; align-items: center; gap: 22px; padding: 20px; border-radius: 18px; border: 1px solid var(--line); background: var(--surface); }
  .hero.r4 { border-color: #ffc93399; background: linear-gradient(135deg, #ffc93320, var(--surface) 55%); box-shadow: 0 0 22px #ffc93338; }
  .hero-i { display: grid; gap: 10px; justify-items: start; min-width: 0; }
  .who { margin: 0; font-size: 1.25rem; font-weight: 700; }
  .hero .pay { width: 100%; max-width: 340px; }
  .grid { display: flex; flex-wrap: wrap; justify-content: center; gap: 14px; }
  .grid .stall { width: calc(var(--cw) + 40px); box-sizing: border-box; }
  .stall { display: grid; grid-template-rows: auto auto auto 1fr; justify-items: center; gap: 10px; padding: 14px 12px; background: var(--surface); border: 1px solid var(--line); border-radius: 16px; }
  .stall .lbl { padding: 3px 12px; border-radius: 999px; border: 1px solid #ffffff1f; background: #0006; color: var(--text); font-weight: 700; }
  .stall .pay { align-self: end; }
  .sold :global(.card) { filter: grayscale(1) brightness(.45); }
  .sold .lbl, .sold .rar { opacity: .6; }
  .cardbox { position: relative; }
  .zoomb { display: block; padding: 0; border: 0; background: none; color: inherit; cursor: zoom-in; border-radius: 12px; }
  .why { margin: 0; color: #ffb4a8; font-size: .85rem; font-weight: 600; }
  .stamp { position: absolute; left: 50%; top: 50%; padding: 6px 16px; border: 3px solid #ff6b6b; border-radius: 8px; color: #ff6b6b; background: #000b; font: 800 1rem 'Courier New', monospace; letter-spacing: .14em; text-transform: uppercase; transform: translate(-50%, -50%) rotate(-12deg); }
  .soldbar { width: 100%; padding: 10px; text-align: center; border-radius: 10px; border: 1px dashed #ff6b6b88; color: #ff8a8a; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; font-size: .8rem; }
  .pay { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; width: 100%; }
  .buy { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 42px; padding: 8px 8px; font-weight: 700; background: #ffd24a; color: #1a1405; border: 1px solid #ffd24a; border-radius: 10px; transition: transform .2s var(--ease-snap), opacity .2s var(--ease-snap); }
  .buy.dust { background: #b794ff; border-color: #b794ff; color: #170b33; }
  .amt { font-size: .9rem; }
  .buy:active:not(:disabled) { transform: scale(.97); }
  .buy:disabled { opacity: .4; cursor: not-allowed; filter: saturate(.5); }
  @media (hover: hover) { .buy:hover:not(:disabled) { transform: translateY(-2px); } }
  .mystery { aspect-ratio: 5/7; display: grid; place-items: center; border: 2px dashed #ffc93388; border-radius: 12px; background: repeating-linear-gradient(-45deg, #0000 0 8px, #ffffff0c 8px 16px); color: #ffc933; font: 800 1.6rem 'Courier New', monospace; text-shadow: 0 0 12px #ffc933; }

  .swap { display: grid; justify-items: center; gap: 12px; padding: 18px; border-radius: 16px; border: 2px dashed var(--accent); background: var(--surface-2); text-align: center; }
  .deal { display: flex; align-items: center; justify-content: center; gap: 18px; }
  .give, .get { display: grid; justify-items: center; gap: 8px; }
  .give b, .get b { color: #ffc933; letter-spacing: .06em; }
  .stack { position: relative; width: 70px; height: 98px; }
  .stack i { position: absolute; inset: 0; border-radius: 8px; border: 1px solid var(--line); background: var(--surface); }
  .stack i:nth-child(1) { transform: translate(-8px, 6px) rotate(-6deg); }
  .stack i:nth-child(3) { transform: translate(8px, -6px) rotate(6deg); background: var(--accent); opacity: .35; }
  .arr { font-size: 2rem; color: var(--accent); font-weight: 800; }
  .sub { margin: 0; color: var(--muted); font-size: .85rem; }
  .swap.sold { opacity: .7; }
  .swap .btn { min-width: 160px; }

  .rise { animation: rise .45s var(--spring-snappy) both; animation-delay: calc(var(--i, 0) * 60ms); }
  @keyframes rise { from { opacity: 0; transform: translateY(12px); } }
  .lb { position: fixed; inset: 0; z-index: 200; background: #000c; display: grid; place-items: center; padding: 20px; overflow-y: auto; }
  .dlg { background: var(--surface); border: 1px solid var(--line-2); border-radius: 16px; padding: 18px; max-width: 640px; width: 100%; display: grid; gap: 10px; justify-items: start; }
  .dlg h2 { margin: 0; font-size: 1.05rem; }
  .dlg.got { width: auto; justify-items: center; text-align: center; }
  .dlg.got p { margin: 0; font-weight: 600; }
  .chosen, .ctl { display: flex; gap: 8px; flex-wrap: wrap; }
  .dgrid { display: flex; flex-wrap: wrap; gap: 10px; max-height: 50vh; overflow-y: auto; }
  .dc { display: grid; gap: 4px; justify-items: center; background: none; border: 0; padding: 4px; color: inherit; cursor: pointer; border-radius: 10px; }
  .dc:disabled { opacity: .4; cursor: default; }
  @media (prefers-reduced-motion: reduce) { .rise { animation: none; } .buy { transition: none; } }
  @media (max-width: 560px) {
    .head { padding: 12px; } .clk { width: 100%; justify-content: space-between; }
    .hero { grid-template-columns: 1fr; justify-items: center; padding: 14px; gap: 14px; } .hero-i { justify-items: center; text-align: center; width: 100%; } .hero .pay { max-width: none; }
    .grid { gap: 10px; } .buy { padding: 8px 4px; } .deal { gap: 10px; }
  }
</style>
