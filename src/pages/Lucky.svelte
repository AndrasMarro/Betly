<script lang="ts">
  import { onDestroy } from 'svelte';
  import { settings } from '../lib/state.svelte';
  import { account } from '../lib/account.svelte';
  import { CARD_SET_1 } from '../lib/cardSet1';
  import { toCard } from '../lib/cards.svelte';
  import { supplies, lucky, loadSupplies, loadLucky, luckyPick, type Lucky } from '../lib/market.svelte';
  import CardIcon from '../components/CardIcon.svelte';
  import BetlyCard from '../components/BetlyCard.svelte';
  import CardZoom, { ownedOf } from '../components/CardZoom.svelte';

  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  const DEF = Object.fromEntries(CARD_SET_1.map((d) => [d.id, d]));
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let alive = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => { alive = false; clearTimeout(timer); });
  const wait = (ms: number) => new Promise<void>((r) => { timer = setTimeout(r, still ? 0 : ms); });

  const RC = ['#9aa3ad', '#6fd08c', '#6fb4ff', '#c58bff', '#ffc933'];
  const RN = ['Common', 'Uncommon', 'Holo-Rare', 'Full-Art', 'Gold / Secret'];
  const RK = ['common', 'uncommon', 'holo', 'ultra', 'gold'];
  let innerWidth = $state(400);
  let ow = $state(0); // width of the offer grid: 5 small cards must fit inside one tile
  const cols = $derived(ow > 1000 ? 3 : ow > 640 ? 2 : 1);
  const mw = $derived(Math.max(44, Math.min(104, Math.floor(((ow - (cols - 1) * 12) / cols - 16 - 4 * 6) / 5))));
  const cw = $derived(Math.max(84, Math.min(190, Math.floor((innerWidth - 56 - 4 * 10) / 5))));

  let activeId = $state<string | null>(null);
  const active = $derived(lucky.list.find((o) => o.id === activeId) ?? null);
  let before: string[] = [];
  let phase = $state<'show' | 'shuffle' | 'choose' | 'reveal'>('show');
  let busy = $state(false);
  let up = $state<boolean[]>([true, true, true, true, true]); // face-up per position
  let shown = $state<string[]>([]); // what each position shows after the pick
  let chosen = $state(-1);
  let zoom = $state<ReturnType<typeof toCard> | null>(null);
  // cards are open and not being picked: zoom + owned badge allowed (never while choosing, that would give the pick away)
  const seen = $derived(!busy && (phase === 'show' || (phase === 'reveal' && up.every(Boolean))));
  let won = $state<{ card: string; isNew: boolean } | null>(null);
  let now = $state(Date.now());
  const tick = setInterval(() => (now = Date.now()), 1000);
  onDestroy(() => clearInterval(tick));

  $effect(() => { if (account.user) { loadSupplies(); loadLucky(); } });
  const cards = $derived(phase === 'reveal' ? shown : (active?.cards ?? []));
  const rar = (id: string) => RK.indexOf(DEF[id].rarity);
  /** Energy per pick, same rule as lucky_cost on the server: Holo 1, Full-Art 2, Gold 3, Gold plus a second good card (rarity >= 2) 4. */
  const cost = (cs: string[]) => {
    const m = Math.max(0, ...cs.map(rar));
    return Math.max(1, Math.min(3, m - 1)) + (m === 4 && cs.filter((c) => rar(c) >= 2).length >= 2 ? 1 : 0);
  };
  const srcLabel = (o: Lucky) => o.src_kind === 'friend' ? L(`Wonder Pick von ${o.src_name} (Freund)`, `Wonder Pick from ${o.src_name} (friend)`)
    : o.src_kind === 'player' ? L(`Wonder Pick von ${o.src_name}`, `Wonder Pick from ${o.src_name}`) : L('Zufallsangebot', 'Random offer');
  const offers = $derived([...lucky.list].sort((a, b) => a.n - b.n));
  const energy = $derived(supplies.v?.energy ?? 0);
  const nextIn = $derived.by(() => {
    const t = supplies.v?.next_refill ? new Date(supplies.v.next_refill).getTime() - now : 0;
    const s = Math.max(0, Math.floor(t / 1000));
    return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  });

  const toMidnight = $derived.by(() => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Zurich', hourCycle: 'h23', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(now).map((x) => [x.type, +x.value]));
    const s = Math.max(0, 86400 - (p.hour * 3600 + p.minute * 60 + p.second)); // ponytail: ignores DST-change days
    return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  });

  function open(o: Lucky) {
    if (busy || o.picked || energy < cost(o.cards)) return;
    activeId = o.id; phase = 'show'; won = null; chosen = -1; up = up.map(() => true);
  }
  async function mix() {
    if (busy || !active || active.picked || energy < cost(active.cards)) return;
    busy = true;
    before = [...active.cards];
    up = up.map(() => false);
    await wait(750);
    if (!alive) return;
    phase = 'shuffle';
    await wait(2000);
    if (!alive) return;
    phase = 'choose';
    busy = false;
  }
  async function pick(i: number) {
    if (phase !== 'choose' || busy) return;
    busy = true;
    try {
      const r = await luckyPick(active!.id);
      if (!alive) return;
      const rest = [...before];
      const k = rest.indexOf(r.card);
      if (k >= 0) rest.splice(k, 1);
      shown = [0, 1, 2, 3, 4].map((p) => (p === i ? r.card : (rest.shift() ?? r.card)));
      chosen = i; won = { card: r.card, isNew: r.isNew };
      phase = 'reveal';
      up = up.map(() => false);
      await wait(60);
      up = up.map((_, p) => p === i);
      await wait(1100);
      if (!alive) return;
      up = up.map(() => true);
    } catch {
      if (alive) { phase = 'show'; activeId = null; up = up.map(() => true); loadLucky(); loadSupplies(); }
    }
    if (alive) busy = false;
  }
  function again() { phase = 'show'; won = null; chosen = -1; activeId = null; up = up.map(() => true); }
</script>

<svelte:window bind:innerWidth />

<section class="pg">

  {#if !account.user}
    <p class="hint">{L('Melde dich an, um zu greifen.', 'Sign in to play.')}</p>
  {:else}
    <div class="cpanel head rise">
      <h2 class="chead"><span class="ico"><CardIcon name="lucky" size={18} /></span>Wonder Pick</h2>
      <div class="en">
        <span class="big"><CardIcon name="energy" size={26} /><b class="mono">{energy}</b><span class="of mono">/4</span></span>
        <span class="pips" aria-hidden="true">{#each [0, 1, 2, 3] as k}<i class:on={k < energy}></i>{/each}</span>
        {#if supplies.v && energy < 4}<span class="nxt"><CardIcon name="clock" size={15} />{L('nächste Energie in', 'next energy in')} <b class="mono">{nextIn}</b></span>{/if}
        <span class="nxt"><CardIcon name="clock" size={15} />{L('Neue Angebote in', 'New offers in')} <b class="mono">{toMidnight}</b></span>
      </div>
      <p class="hint">{L('Sechs Angebote am Tag mit je fünf offenen Karten. Nr. 5 ist das Spitzen-Angebot, Nr. 6 der letzte Wonder Pick eines Freundes oder anderen Spielers. Ein Griff kostet 1 Energie, mit einer Full-Art 2, mit einer Gold-Karte 3 und mit Gold plus einer zweiten guten Karte 4. Die Karten werden gemischt, du tippst eine an.', 'Six offers a day with five open cards each. No. 5 is the top offer, no. 6 is the latest Wonder Pick of a friend or another player. A pick costs 1 energy, 2 with a Full-Art, 3 with a Gold card and 4 with Gold plus a second good card. The cards get shuffled, then you tap one.')}</p>
      {#if energy < 1}<p class="hint">{L('Hol dir Energie über die', 'Get energy from the')} <a href="#/packs">{L('Tagesaufgaben', 'daily quests')}</a>.</p>{/if}
    </div>

    {#if !active}
      <div class="offers" class:one={cols === 1} class:three={cols === 3} bind:clientWidth={ow}>
        {#each offers as o, k (o.id)}
          <div class="offer rise" class:done={!!o.picked} class:friend={o.n === 6 && !!o.src_name} class:top={o.n === 5} style="--i:{k + 1}">
            <div class="oh"><b>{L('Angebot', 'Offer')} {o.n}</b>
              {#if o.n === 5}<span class="ui-badge gold"><CardIcon name="spark" size={13} />{L('Spitzen-Angebot', 'Top offer')}</span>{/if}
              {#if o.n === 6}<span class="ui-badge" style="--c:{o.src_kind ? '#6fb4ff' : 'var(--muted)'}"><CardIcon name={o.src_kind ? 'gift' : 'lucky'} size={13} />{srcLabel(o)}</span>{/if}
              {#if o.picked}<span class="ui-badge" style="--c:{RC[rar(o.picked)]}">{L('Gezogen', 'Drawn')}: {L(DEF[o.picked].name[0], DEF[o.picked].name[1])}</span>{/if}
            </div>
            <div class="mini">
              {#each o.cards as id, i (i)}
                <span class="mc" class:good={rar(id) >= 2} class:win={o.picked && i === (o.slot ?? 0) - 1} class:dim={o.picked && i !== (o.slot ?? 0) - 1}>
                  <button class="zoomb" onclick={() => (zoom = toCard(DEF[id]))} aria-label={L(DEF[id].name[0], DEF[id].name[1])}><BetlyCard card={toCard(DEF[id])} width={mw} strength={4} owned={o.picked ? undefined : ownedOf(id)} /></button>
                </span>
              {/each}
            </div>
            {#if !o.picked}
              {@const k = cost(o.cards)}
              <button class="grab" style="--rc:{RC[Math.max(...o.cards.map(rar))]}" onclick={() => open(o)} disabled={busy || energy < k} aria-label={L(`Greifen, ${k} Energie`, `Pick, ${k} energy`)}>
                <span>{energy < k ? L('Zu wenig Energie', 'Not enough energy') : L('Greifen', 'Pick')}</span>
                <span class="cost" aria-hidden="true">{#each Array(k) as _, j (j)}<CardIcon name="energy" size={15} />{/each}</span>
              </button>
            {/if}
          </div>
        {/each}
        {#if lucky.loaded && !offers.length}<p class="hint">{L('Keine Angebote.', 'No offers.')}</p>{/if}
      </div>
    {:else}
    <div class="felt rise" style="--i:1">
      <div class="row" style="--cw:{cw}px" class:mixing={phase === 'shuffle'}>
        {#each cards as id, i (i)}
          <div class="slot" class:win={phase === 'reveal' && i === chosen && up[i]} class:dim={phase === 'reveal' && i !== chosen} style="--dx:{(2 - i) * (cw + 10)}px;--n:{i}">
            <button class="flip" class:go={phase === 'choose'} style:width="{cw}px" style:height="{cw * 7 / 5}px" disabled={phase !== 'choose' || busy} onclick={() => pick(i)}
              aria-label={phase === 'choose' ? L(`Karte ${i + 1} wählen`, `Choose card ${i + 1}`) : L(DEF[id].name[0], DEF[id].name[1])}>
              <span class="face back" class:hide={up[i]}><BetlyCard card={toCard(DEF[id])} back width={cw} strength={0} /></span>
              <span class="face front" class:show={up[i]}><BetlyCard card={toCard(DEF[id])} width={cw} strength={8} owned={phase === 'show' ? ownedOf(id) : undefined} /></span>
            </button>
            {#if seen}<button class="zhit" onclick={() => (zoom = toCard(DEF[id]))} aria-label={L(DEF[id].name[0], DEF[id].name[1])}></button>{/if}
          </div>
        {/each}
      </div>
    </div>

    {#if phase === 'reveal' && won && up.every(Boolean)}
      {@const rr = rar(won.card)}
      <p class="sum"><span class="ui-badge" style="--c:{RC[rr]}">{RN[rr]}</span><b>{L(DEF[won.card].name[0], DEF[won.card].name[1])}</b>{#if won.isNew}<span class="ui-badge" style="--c:#ffd24a"><CardIcon name="spark" size={14} />{L('Neu im Album', 'New in your album')}</span>{/if}</p>
    {/if}
    <div class="ctl">
      {#if phase === 'show'}
        <button class="btn primary mixbtn" onclick={mix} disabled={busy || energy < cost(active.cards) || !!active.picked}><CardIcon name="energy" size={20} />{L('Mischen', 'Shuffle')} · {cost(active.cards)}</button>
        <button class="btn" onclick={again} disabled={busy}>{L('Zurück', 'Back')}</button>
      {:else if phase === 'choose'}
        <span class="hint">{L('Tippe eine Karte an.', 'Tap a card.')}</span>
      {:else if phase === 'reveal'}
        <button class="btn primary" onclick={again} disabled={busy}>{L('Zu den Angeboten', 'Back to offers')}</button>
      {/if}
    </div>
    {/if}
  {/if}
</section>

{#if zoom}<CardZoom card={zoom} onclose={() => (zoom = null)} />{/if}

<style>
  .pg { padding: 6px 0 0; }
  .offers { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-top: 14px; }
  .offers.one { grid-template-columns: 1fr; }
  .offers.three { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .offer { display: flex; flex-direction: column; gap: 10px; align-items: center; padding: 12px 8px; border-radius: 14px; background: radial-gradient(ellipse at 50% 0%, color-mix(in srgb, #c58bff 10%, var(--surface-2)), var(--bg-2) 80%); border: 1px solid var(--line); }
  .offer.done { border-style: dashed; }
  .offer.friend { border-color: color-mix(in srgb, #6fb4ff 60%, var(--line)); background: radial-gradient(ellipse at 50% 0%, color-mix(in srgb, #6fb4ff 14%, var(--surface-2)), var(--bg-2) 80%); }
  .offer.top { border-color: color-mix(in srgb, var(--gold, #ffc933) 70%, var(--line)); background: radial-gradient(ellipse at 50% 0%, color-mix(in srgb, #ffc933 16%, var(--surface-2)), var(--bg-2) 80%); box-shadow: 0 0 18px -8px #ffc933; }
  .oh { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; justify-content: center; }
  .mini { display: flex; gap: 6px; justify-content: center; }
  .zoomb { display: block; padding: 0; border: 0; background: none; color: inherit; cursor: zoom-in; line-height: 0; border-radius: 8px; }
  .slot { position: relative; }
  .zhit { position: absolute; inset: 0; z-index: 3; padding: 0; border: 0; background: none; cursor: zoom-in; border-radius: 10px; }
  .mc { display: block; border-radius: 8px; transition: opacity .3s var(--ease-snap); }
  .mc.good { filter: drop-shadow(0 0 6px #c58bff88); }
  .mc.win { filter: drop-shadow(0 0 14px #ffd24a); }
  .mc.dim { opacity: .4; }
  .hint { color: var(--muted); margin: 10px 0 0; max-width: 68ch; }
  .hint a { color: var(--accent); font-weight: 700; }
  .head { margin-bottom: 0; }
  .head .chead { margin-bottom: 10px; }
  .en { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 16px; }
  .big { display: inline-flex; align-items: center; gap: 8px; color: #ffd24a; font-size: 2rem; line-height: 1; }
  .big b { font-weight: 700; } .of { font-size: 1rem; color: var(--muted); }
  .pips { display: inline-flex; gap: 6px; }
  .pips i { width: 12px; height: 12px; border-radius: 50%; border: 2px solid #ffd24a88; transition: opacity .2s var(--ease-snap); }
  .pips i.on { background: #ffd24a; border-color: #ffd24a; box-shadow: 0 0 8px #ffd24a88; }
  .nxt { display: inline-flex; align-items: center; gap: 6px; color: var(--muted); font-size: .85rem; }
  .mixbtn { display: inline-flex; align-items: center; gap: 8px; min-height: 52px; padding: 12px 28px; font-size: 1.1rem; font-weight: 800; transition: transform .2s var(--ease-snap), opacity .2s var(--ease-snap); }
  .mixbtn:active:not(:disabled) { transform: scale(.97); }
  .grab { display: inline-flex; align-items: center; gap: 12px; min-height: 44px; padding: 5px 6px 5px 20px; border-radius: 999px; font: inherit; font-weight: 700; font-size: .95rem; color: var(--text); cursor: pointer;
    border: 1px solid color-mix(in srgb, var(--rc) 55%, var(--line-2)); background: linear-gradient(180deg, color-mix(in srgb, var(--rc) 16%, var(--surface-2)), var(--surface)); box-shadow: 0 6px 16px -8px color-mix(in srgb, var(--rc) 70%, transparent);
    transition: transform .3s var(--spring-snappy), box-shadow .2s var(--ease-snap); }
  .grab .cost { display: inline-flex; align-items: center; gap: 1px; padding: 6px 10px; border-radius: 999px; background: #0007; color: #ffd24a; }
  .grab:active:not(:disabled) { transform: scale(.96); }
  .grab:disabled { cursor: not-allowed; color: var(--muted); border-color: var(--line); background: var(--surface); box-shadow: none; }
  .grab:disabled .cost { color: #ffd24a77; }
  @media (hover: hover) { .grab:hover:not(:disabled) { transform: translateY(-2px); box-shadow: 0 10px 22px -8px color-mix(in srgb, var(--rc) 80%, transparent); } }
  .mixbtn :global(svg) { color: #ffd24a; }
  .felt { margin-top: 14px; padding: 26px 12px; border-radius: 18px; background: radial-gradient(ellipse at 50% 20%, color-mix(in srgb, #c58bff 12%, var(--surface-2)), var(--bg-2) 80%); border: 1px solid var(--line); box-shadow: inset 0 0 40px #0006; overflow: hidden; }
  .row { display: flex; gap: 10px; justify-content: center; }
  .slot { transition: opacity .4s, filter .4s; }
  .slot.dim { opacity: .55; filter: saturate(.7); }
  .slot.win { filter: drop-shadow(0 0 18px #ffd24a); }
  .mixing .slot { animation: mix 2s ease-in-out both; animation-delay: calc(var(--n) * 40ms); }
  @keyframes mix {
    0% { transform: none } 25% { transform: translateX(var(--dx)) rotate(calc(var(--n) * 6deg - 12deg)) }
    50% { transform: translateX(calc(var(--dx) * -.6)) translateY(-14px) rotate(8deg) }
    75% { transform: translateX(calc(var(--dx) * .3)) rotate(-6deg) } 100% { transform: none }
  }
  .flip { position: relative; padding: 0; border: 0; background: none; perspective: 800px; border-radius: 10px; cursor: default; display: block; }
  .flip.go:not(:disabled) { cursor: pointer; }
  .flip:active:not(:disabled) { transform: scale(.97); }
  @media (hover: hover) { .flip.go:not(:disabled):hover { transform: translateY(-6px); } }
  .flip { transition: transform .15s; }
  /* same flip trick as the pack opening: visibility is switched halfway through the turn */
  .face { position: absolute; inset: 0; backface-visibility: hidden; transition: transform .6s, visibility 0s .3s; display: block; }
  .face.front { transform: rotateY(180deg); visibility: hidden; }
  .face.back.hide { transform: rotateY(-180deg); visibility: hidden; }
  .face.front.show { transform: rotateY(0); visibility: visible; }
  .sum { margin: 16px 0 0; display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; align-items: center; }
  .ctl { display: flex; gap: 12px; flex-wrap: wrap; justify-content: center; align-items: center; margin-top: 16px; }
  .ctl .hint { margin: 0; }
  @media (prefers-reduced-motion: reduce) {
    .mixbtn, .grab, .pips i { transition: none; }
    .face, .slot, .flip, .mc { transition: none; }
    .mixing .slot { animation: none; }
  }
  @media (max-width: 560px) { .row { gap: 6px; } .felt { padding: 18px 6px; } }
</style>
