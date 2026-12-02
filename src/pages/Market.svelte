<script lang="ts">
  import { onDestroy } from 'svelte';
  import { settings, wallet, fmt } from '../lib/state.svelte';
  import { account } from '../lib/account.svelte';
  import { CARD_SET_1 } from '../lib/cardSet1';
  import { collection, loadCollection, toCard } from '../lib/cards.svelte';
  import { market, loadMarket, marketBuy, marketSwap, type Ware } from '../lib/market.svelte';
  import { myFree } from '../lib/trades.svelte';
  import CardIcon from '../components/CardIcon.svelte';
  import BetlyCard from '../components/BetlyCard.svelte';

  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  const DEF = Object.fromEntries(CARD_SET_1.map((d) => [d.id, d]));
  const RN = ['Common', 'Uncommon', 'Holo-Rare', 'Full-Art', 'Gold / Secret'];
  const SYM = ['●', '◆', '★', '★★', '♛'];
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

<svelte:window bind:innerWidth onkeydown={(e) => e.key === 'Escape' && ((got = null), (swapSlot = null))} />

<section class="pg">

  <div class="yard">
    <div class="sign" aria-hidden="true"><span>{L('Schwarzmarkt', 'Black market')}</span></div>
    <p class="open"><span class="pill"><CardIcon name="clock" size={15} />{L('Neue Ware in', 'New stock in')} <b class="mono">{clock}</b></span></p>

    {#if !account.user}
      <p class="msg">{L('Melde dich an, um zu kaufen.', 'Sign in to shop.')}</p>
    {:else if !market.loaded}
      <p class="msg">…</p>
    {:else}
      <div class="stalls" style="--cw:{cw}px">
        {#each market.list as w, n (w.slot)}
          {@const hidden = w.kind !== 'swap' && w.slot === 4 && w.rarity === 4}
          <div class="stall rise" class:sold={w.bought} class:drawer={hidden} class:swapst={w.kind === 'swap'} style="--i:{n}">
            <span class="lbl">{w.kind === 'swap' ? L('Tauschhandel', 'Swap deal') : hidden ? L('Geheimfach', 'Hidden drawer') : `${L('Ware', 'Stock')} ${w.slot}`}</span>
            <div class="cardbox">
              {#if secret(w)}
                <div class="mystery" style:width="{cw}px"><span>???</span></div>
              {:else}
                <BetlyCard card={toCard(DEF[w.card_id])} width={cw} strength={6} />
              {/if}
              {#if w.bought}<span class="stamp"><CardIcon name="check" size={16} />{L('Gekauft', 'Bought')}</span>{/if}
            </div>
            <b class="rar r{w.rarity}">{RN[w.rarity]}</b>
            {#if w.bought}
              <div class="tag sold-tag">{L('Gekauft', 'Bought')}</div>
            {:else if w.kind === 'swap'}
              <div class="eq mono" aria-hidden="true">{w.swap_n}× {SYM[w.swap_rarity ?? 2]} → {SYM[w.rarity]}</div>
              <div class="tag">{L(`gegen ${w.swap_n} Dubletten (${RN[w.swap_rarity ?? 2]})`, `for ${w.swap_n} duplicates (${RN[w.swap_rarity ?? 2]})`)}</div>
              <button class="btn buy" disabled={busy} onclick={() => openSwap(w)}><CardIcon name="trade" size={16} />{L('Tauschen', 'Swap')}</button>
            {:else}
              {@const noC = wallet.balance < w.credits}
              {@const noD = collection.dust < w.dust}
              <div class="tag">
                <span class="cprice"><CardIcon name="credits" size={15} />{fmt(w.credits)}</span>
                <span class="or">{L('oder', 'or')}</span>
                <span class="cprice dust"><CardIcon name="shard" size={15} />{fmt(w.dust)}</span>
              </div>
              <div class="pay">
                  <button class="btn buy" class:dim={noC} disabled={busy || noC} title={noC ? L('Nicht genug Credits', 'Not enough credits') : ''} onclick={() => buy(w, 'credits')}><CardIcon name="credits" size={16} />{L('Mit Credits', 'Use credits')}</button>
                  <button class="btn buy dust" class:dim={noD} disabled={busy || noD} title={noD ? L('Nicht genug Splitter', 'Not enough shards') : ''} onclick={() => buy(w, 'dust')}><CardIcon name="shard" size={16} />{L('Mit Splittern', 'Use shards')}</button>
              </div>
            {/if}
          </div>
        {/each}
      </div>
      <p class="msg small">{L('Jede Ware kannst du einmal pro Tag kaufen. Das Angebot ist für alle gleich.', 'You can buy each item once per day. Everyone sees the same stock.')}</p>
    {/if}
  </div>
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
        <button class="btn primary" disabled={busy || pick.length !== w.swap_n} onclick={() => run(() => marketSwap(w.slot, pick))}>{L('Tauschen', 'Swap')}</button>
        <button class="btn" onclick={() => (swapSlot = null)}>{L('Abbrechen', 'Cancel')}</button>
      </div>
    </div>
  </div>
{/if}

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
  .pg { padding: 6px 0 0; }
  .hint { color: var(--muted); margin: 10px 0; }
  /* back alley: corrugated sheet metal wall, neon sign, chalk price tags */
  .yard { margin-top: 16px; padding: 18px 14px 22px; border-radius: 16px; color: #e8e4da;
    background:
      linear-gradient(#0009, #000b),
      repeating-linear-gradient(90deg, #4a4f55 0 9px, #2e3237 9px 18px, #5b6168 18px 20px, #2e3237 20px 28px); border: 1px solid #000a; }
  .sign { text-align: center; margin: 6px 0 4px; }
  .sign span { display: inline-block; font: 800 clamp(1.5rem, 6vw, 2.4rem)/1.1 'Courier New', monospace; letter-spacing: .12em; text-transform: uppercase; color: #ffd6ee; padding: 6px 18px; border: 3px solid #ff3da6; border-radius: 12px;
    text-shadow: 0 0 6px #ff3da6, 0 0 18px #ff3da6, 0 0 36px #ff3da6; box-shadow: 0 0 14px #ff3da6, inset 0 0 14px #ff3da666; animation: flick 5s infinite; }
  @keyframes flick { 0%, 18%, 22%, 62%, 64%, 100% { opacity: 1 } 20%, 63% { opacity: .55 } }
  .open { text-align: center; margin: 10px 0 18px; }
  .pill { display: inline-flex; align-items: center; gap: 7px; padding: 6px 14px; border-radius: 999px; background: #0008; border: 1px solid #19c7ff66; color: #9fe8ff; font-size: .85rem; text-shadow: 0 0 8px #19c7ff88; }
  .msg { text-align: center; color: #cfcabd; }
  .msg.small { font-size: .82rem; margin: 18px 0 0; }
  .stalls { display: flex; flex-wrap: wrap; gap: 18px 16px; justify-content: center; align-items: stretch; }
  .stall { position: relative; display: grid; grid-template-rows: auto auto auto 1fr; align-content: start; justify-items: center; gap: 8px; width: calc(var(--cw) + 16px); padding: 10px 8px 12px; background: #0006; border: 1px solid #fff2; border-radius: 12px; }
  .stall.sold :global(.card) { filter: grayscale(1) brightness(.5); }
  .cardbox { position: relative; }
  .stamp { position: absolute; left: 50%; top: 50%; display: inline-flex; align-items: center; gap: 5px; padding: 5px 12px; border: 2px solid #7be0a0; border-radius: 8px; color: #7be0a0; background: #000a; font: 800 .85rem 'Courier New', monospace; letter-spacing: .1em; text-transform: uppercase; transform: translate(-50%, -50%) rotate(-12deg); }
  .stall.drawer { border-color: #ffc93399; background: linear-gradient(#ffc93318, #0006); box-shadow: 0 0 14px #ffc93344; }
  .stall.drawer.rise { animation: rise .5s var(--spring-snappy) both, glim 3.2s ease-in-out 1s infinite; animation-delay: calc(var(--i, 0) * 70ms), 1s; }
  @keyframes glim { 0%, 100% { opacity: 1 } 50% { opacity: .8 } }
  .eq { font-weight: 800; font-size: 1rem; color: #ffc933; letter-spacing: .06em; padding: 3px 10px; border-radius: 8px; background: #0007; border: 1px solid #ffc93355; }
  .tag { display: grid; gap: 4px; justify-items: center; }
  .or { font-size: .72rem; color: #cfcabd; }
  .cprice.dust { color: #cdb5ff; }
  .buy { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 40px; padding: 8px 12px; font-weight: 700; background: #ffd24a; color: #1a1405; border: 1px solid #ffd24a; border-radius: 10px; transition: transform .2s var(--ease-snap), opacity .2s var(--ease-snap); }
  .buy.dust { background: #b794ff; border-color: #b794ff; color: #170b33; }
  .buy:active:not(:disabled) { transform: scale(.97); }
  .buy.dim, .buy:disabled { opacity: .45; cursor: not-allowed; filter: saturate(.5); }
  @media (hover: hover) { .buy:hover:not(:disabled) { transform: translateY(-2px); } }
  .lbl { font-size: .7rem; letter-spacing: .1em; text-transform: uppercase; color: #ffb3dd; text-align: center; }
  .rar { font-size: .72rem; letter-spacing: .04em; }
  .rar.r2 { color: #bcd7ff; } .rar.r3 { color: #fff; } .rar.r4 { color: #ffc933; }
  .mystery { aspect-ratio: 5/7; display: grid; place-items: center; border: 2px dashed #ffc93388; border-radius: 12px; background: repeating-linear-gradient(-45deg, #0000 0 8px, #ffffff0c 8px 16px); color: #ffc933; font: 800 1.6rem 'Courier New', monospace; text-shadow: 0 0 12px #ffc933; }
  .tag { background: #23282b; border: 2px dashed #e9e6dcaa; border-radius: 6px; padding: 6px 10px; text-align: center; font: 600 .85rem/1.35 'Courier New', monospace; color: #f4f1e6; transform: rotate(-1.5deg); }
  .sold-tag { color: #ff8a8a; text-transform: uppercase; letter-spacing: .1em; }
  .pay { display: grid; gap: 6px; width: 100%; align-self: end; }
  .lb { position: fixed; inset: 0; z-index: 200; background: #000c; display: grid; place-items: center; padding: 20px; overflow-y: auto; }
  .dlg { background: var(--surface); border: 1px solid var(--line-2); border-radius: 16px; padding: 18px; max-width: 640px; width: 100%; display: grid; gap: 10px; justify-items: start; }
  .dlg h2 { margin: 0; font-size: 1.05rem; }
  .dlg.got { width: auto; justify-items: center; text-align: center; }
  .dlg.got p { margin: 0; font-weight: 600; }
  .chosen, .ctl { display: flex; gap: 8px; flex-wrap: wrap; }
  .dgrid { display: flex; flex-wrap: wrap; gap: 10px; max-height: 50vh; overflow-y: auto; }
  .dc { display: grid; gap: 4px; justify-items: center; background: none; border: 0; padding: 4px; color: inherit; cursor: pointer; border-radius: 10px; }
  .dc:disabled { opacity: .4; cursor: default; }
  @media (prefers-reduced-motion: reduce) { .sign span, .stall.drawer.rise { animation: none; } .buy { transition: none; } }
  @media (max-width: 560px) { .yard { padding: 14px 8px 18px; } .stalls { gap: 14px 8px; } .buy { font-size: .8rem; padding: 8px 6px; } }
</style>
