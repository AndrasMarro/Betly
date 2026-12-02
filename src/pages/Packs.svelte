<script lang="ts">
  import { onDestroy } from 'svelte';
  import { settings, wallet, fmt } from '../lib/state.svelte';
  import { account } from '../lib/account.svelte';
  import { CARD_SET_1, CARD_GROUPS } from '../lib/cardSet1';
  import { collection, loadCollection, openPack, toCard, PACKS, PITY_AT } from '../lib/cards.svelte';
  import BetlyCard from '../components/BetlyCard.svelte';

  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  const DEF = Object.fromEntries(CARD_SET_1.map((d) => [d.id, d]));
  const RN: Record<string, [string, string]> = {
    common: ['Common', 'Common'], uncommon: ['Uncommon', 'Uncommon'], holo: ['Holo-Rare', 'Holo Rare'], ultra: ['Full-Art', 'Full Art'], gold: ['Gold / Secret', 'Gold / Secret'],
  };
  const pct = (x: number) => `${+(x * 100).toFixed(1)} %`;

  let alive = true;
  onDestroy(() => (alive = false));
  let innerWidth = $state(400);
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  let phase = $state<'shop' | 'rip' | 'reveal'>('shop');
  let busy = $state(false);
  let pack = $state('basis');
  let drawn = $state<{ cards: string[]; isNew: boolean[] } | null>(null);
  let shown = $state(0); // cards already flipped
  let auto = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => clearTimeout(timer));

  $effect(() => { if (account.user && !collection.loaded) loadCollection(); });

  const sel = $derived(PACKS.find((p) => p.id === pack)!);
  const left = $derived(Math.max(0, PITY_AT - collection.pity));
  const cw = $derived(Math.max(96, Math.min(190, Math.floor((innerWidth - 56) / 3))));

  async function buy() {
    if (busy || !account.user) return;
    busy = true;
    try {
      const r = await openPack(pack);
      if (!alive) return;
      drawn = r; shown = 0; phase = 'rip';
      timer = setTimeout(() => { phase = 'reveal'; schedule(); }, still ? 0 : 900);
    } catch { /* message already shown */ }
    busy = false;
  }
  function schedule() {
    clearTimeout(timer);
    if (auto && drawn && shown < drawn.cards.length) timer = setTimeout(flip, still ? 300 : (shown === 3 ? 1100 : 650));
  }
  function flip() {
    if (!drawn || shown >= drawn.cards.length) return;
    shown++;
    schedule();
  }
  const flipAll = () => { auto = false; clearTimeout(timer); shown = drawn?.cards.length ?? 0; };
  const again = () => { phase = 'shop'; drawn = null; auto = false; clearTimeout(timer); };
  const done = $derived(!!drawn && shown >= drawn.cards.length);
</script>

<svelte:window bind:innerWidth />

<section class="wrap pg">
  <div class="top">
    <h1>{L('Kartenpacks', 'Card packs')}</h1>
    <div class="row">
      <span class="dust" title={L('Splitter', 'Shards')}>◈ {collection.dust}</span>
      <a class="btn" href="#/album">{L('Album', 'Album')}</a>
    </div>
  </div>

  {#if phase === 'shop'}
    {#if !account.user}
      <p class="hint">{L('Zum Kaufen und Sammeln musst du angemeldet sein (Konto oben rechts).', 'Sign in to buy and collect (account button, top right).')}</p>
    {/if}
    <div class="packs">
      {#each PACKS as p}
        <button class="pack" class:on={pack === p.id} class:sam={p.id === 'sammler'} onclick={() => (pack = p.id)} aria-pressed={pack === p.id}>
          <span class="foil"><b>{p.id === 'basis' ? L('Basis', 'Basic') : L('Sammler', 'Collector')}</b><i>BTL-01</i></span>
          <span class="price mono">{fmt(p.price)}</span>
        </button>
      {/each}
    </div>

    <table class="odds">
      <caption>{L('Raten pro Platz', 'Odds per slot')}</caption>
      <tbody>
        {#each sel.odds as slot, i}
          <tr>
            <th>{i + 1}{i === 4 ? ' ★' : ''}</th>
            <td>{#each Object.entries(slot) as [r, v], j}{j ? ' · ' : ''}{L(RN[r][0], RN[r][1])} {pct(v)}{/each}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#if account.user}
      <p class="hint">
        {left > 0
          ? L(`Noch ${left} Packs ohne Full-Art oder besser bis eine sicher kommt.`, `${left} more packs without a Full Art or better until one is guaranteed.`)
          : L('Das nächste Pack enthält sicher eine Full-Art oder besser.', 'Your next pack is guaranteed to hold a Full Art or better.')}
      </p>
    {/if}

    <button class="btn primary buy" onclick={buy} disabled={busy || !account.user || wallet.balance < sel.price}>
      {account.user ? L(`Kaufen und öffnen · ${fmt(sel.price)}`, `Buy and open · ${fmt(sel.price)}`) : L('Anmeldung nötig', 'Sign-in needed')}
    </button>
    {#if account.user && wallet.balance < sel.price}<p class="hint">{L('Nicht genug Credits.', 'Not enough credits.')}</p>{/if}
  {:else}
    <div class="stage" class:rip={phase === 'rip'}>
      {#if phase === 'rip'}
        <div class="torn" aria-hidden="true"><span class="half l"></span><span class="half r"></span><span class="glow"></span></div>
      {:else if drawn}
        <div class="cards">
          {#each drawn.cards as id, i}
            {@const up = i < shown}
            {@const hit = i === drawn.cards.length - 1}
            <div class="slot" class:hit class:up class:fx={hit && up && DEF[id].rarity !== 'common' && DEF[id].rarity !== 'uncommon'}>
              <button class="flip" style:width="{cw}px" style:height="{cw * 7 / 5}px" onclick={() => (i === shown ? flip() : null)} disabled={up || i !== shown} aria-label={up ? L(DEF[id].name[0], DEF[id].name[1]) : L('Karte aufdecken', 'Reveal card')}>
                <span class="face back"><BetlyCard card={toCard(DEF[id])} back width={cw} strength={0} /></span>
                <span class="face front"><BetlyCard card={toCard(DEF[id])} width={cw} strength={10} /></span>
              </button>
              {#if up && drawn.isNew[i]}<span class="new">{L('Neu', 'New')}</span>{/if}
              {#if up}<span class="cap">{L(CARD_GROUPS[DEF[id].group][0], CARD_GROUPS[DEF[id].group][1])}</span>{/if}
            </div>
          {/each}
        </div>
        <div class="ctl">
          {#if !done}
            <button class="btn" onclick={flip}>{L('Nächste aufdecken', 'Reveal next')}</button>
            <button class="btn" onclick={() => { auto = true; schedule(); }} disabled={auto}>{L('Automatisch', 'Auto')}</button>
            <button class="btn ghost" onclick={flipAll}>{L('Alle aufdecken', 'Reveal all')}</button>
          {:else}
            <button class="btn primary" onclick={again}>{L('Weiter', 'Continue')}</button>
            <a class="btn" href="#/album">{L('Zum Album', 'To album')}</a>
          {/if}
        </div>
      {/if}
    </div>
  {/if}
</section>

<style>
  .pg { padding: 24px 20px 60px; background: var(--surface); border: 1px solid var(--line); border-radius: 20px; margin-block: 20px 48px; }
  .top { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
  h1 { margin: 0; font-size: 1.5rem; letter-spacing: -0.02em; }
  .row { display: flex; gap: 10px; align-items: center; }
  .dust { font-family: 'Geist Mono Variable', ui-monospace, monospace; padding: 8px 14px; border-radius: 999px; border: 1px solid var(--line-2); background: var(--bg-2); }
  .hint { color: var(--muted); margin: 14px 0 0; max-width: 68ch; }
  .packs { display: flex; gap: 18px; flex-wrap: wrap; margin-top: 22px; }
  .pack { background: none; border: 2px solid var(--line); border-radius: 16px; padding: 12px; color: inherit; cursor: pointer; display: grid; gap: 10px; justify-items: center; font: inherit; }
  .pack.on { border-color: var(--accent); }
  .foil { width: 130px; height: 182px; border-radius: 10px; display: grid; place-content: center; text-align: center; gap: 4px; background: linear-gradient(145deg, #6b7a3a, #2b3320); color: #fff; box-shadow: inset 0 0 0 3px rgba(255,255,255,.18); }
  .sam .foil { background: linear-gradient(145deg, #d8b26a, #6a4a14, #d8b26a); color: #1a1405; }
  .foil b { font-size: 1.2rem; } .foil i { font-style: normal; font-size: .75rem; letter-spacing: .12em; opacity: .8; }
  .price { font-weight: 600; }
  .odds { margin-top: 20px; border-collapse: collapse; font-size: .88rem; }
  .odds caption { text-align: left; color: var(--muted); padding-bottom: 6px; }
  .odds th { text-align: left; padding: 4px 14px 4px 0; color: var(--muted); font-weight: 500; }
  .odds td { padding: 4px 0; }
  .buy { margin-top: 18px; min-height: 48px; }
  .stage { margin-top: 20px; display: grid; justify-items: center; gap: 22px; min-height: 280px; }
  .torn { position: relative; width: 130px; height: 182px; margin-top: 30px; }
  .half { position: absolute; top: 0; width: 50%; height: 100%; background: linear-gradient(145deg, #6b7a3a, #2b3320); animation: shake .45s ease-in-out, split .45s .45s ease-in forwards; }
  .half.l { left: 0; border-radius: 10px 0 0 10px; --d: -60px; --r: -14deg; }
  .half.r { right: 0; border-radius: 0 10px 10px 0; --d: 60px; --r: 14deg; }
  .glow { position: absolute; inset: -20px; border-radius: 50%; background: radial-gradient(var(--accent), transparent 65%); opacity: 0; animation: glow .45s .45s forwards; }
  @keyframes shake { 0%, 100% { transform: translateX(0) } 25% { transform: translateX(-5px) rotate(-2deg) } 75% { transform: translateX(5px) rotate(2deg) } }
  @keyframes split { to { transform: translateX(var(--d)) rotate(var(--r)); opacity: 0 } }
  @keyframes glow { to { opacity: .8; transform: scale(1.4) } }
  .cards { display: flex; flex-wrap: wrap; gap: 14px; justify-content: center; }
  .slot { position: relative; display: grid; justify-items: center; gap: 6px; animation: deal .4s both; }
  .slot:nth-child(2) { animation-delay: .05s } .slot:nth-child(3) { animation-delay: .1s } .slot:nth-child(4) { animation-delay: .15s } .slot:nth-child(5) { animation-delay: .2s }
  @keyframes deal { from { transform: translateY(24px); opacity: 0 } }
  .flip { position: relative; padding: 0; border: 0; background: none; cursor: pointer; perspective: 800px; border-radius: 12px; }
  .flip:disabled { cursor: default; }
  /* backface-visibility alone fails: BetlyCard has its own 3D context, so the hidden side is also switched off halfway through the turn */
  .face { position: absolute; inset: 0; backface-visibility: hidden; transition: transform .6s, visibility 0s .3s; display: block; }
  .face.front { transform: rotateY(180deg); visibility: hidden; }
  .slot.up .back { transform: rotateY(-180deg); visibility: hidden; }
  .slot.up .front { transform: rotateY(0); visibility: visible; }
  .slot:not(.up) .flip:not(:disabled) { animation: nudge 1.4s ease-in-out infinite; }
  @keyframes nudge { 50% { transform: translateY(-5px) } }
  .slot.hit.up .flip { animation: pop .7s; }
  .slot.fx .flip { filter: drop-shadow(0 0 22px var(--gold)); }
  @keyframes pop { 40% { transform: scale(1.12) } }
  .new { position: absolute; top: -6px; right: -6px; z-index: 2; background: var(--accent); color: var(--accent-ink); font-size: .72rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; padding: 3px 9px; border-radius: 999px; animation: pop .5s; }
  .cap { font-size: .72rem; color: var(--muted); text-transform: uppercase; letter-spacing: .05em; }
  .ctl { display: flex; gap: 10px; flex-wrap: wrap; justify-content: center; }
  @media (prefers-reduced-motion: reduce) {
    .face { transition: none; } .slot, .slot .flip, .new, .half, .glow { animation: none !important; } .half { opacity: 0; } .glow { opacity: .8; }
  }
  @media (max-width: 560px) { .pg { padding: 18px 14px 40px; } .cards { gap: 10px; } .buy { width: 100%; } }
</style>
