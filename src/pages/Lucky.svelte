<script lang="ts">
  import { onDestroy } from 'svelte';
  import { settings } from '../lib/state.svelte';
  import { account } from '../lib/account.svelte';
  import { CARD_SET_1 } from '../lib/cardSet1';
  import { toCard } from '../lib/cards.svelte';
  import { supplies, lucky, loadSupplies, loadLucky, luckyPick } from '../lib/market.svelte';
  import CardIcon from '../components/CardIcon.svelte';
  import BetlyCard from '../components/BetlyCard.svelte';

  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  const DEF = Object.fromEntries(CARD_SET_1.map((d) => [d.id, d]));
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let alive = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => { alive = false; clearTimeout(timer); });
  const wait = (ms: number) => new Promise<void>((r) => { timer = setTimeout(r, still ? 0 : ms); });

  let innerWidth = $state(400);
  const cw = $derived(Math.max(84, Math.min(190, Math.floor((innerWidth - 56 - 4 * 10) / 5))));

  let phase = $state<'show' | 'shuffle' | 'choose' | 'reveal'>('show');
  let busy = $state(false);
  let up = $state<boolean[]>([true, true, true, true, true]); // face-up per position
  let shown = $state<string[]>([]); // what each position shows after the pick
  let chosen = $state(-1);
  let won = $state<{ card: string; isNew: boolean } | null>(null);
  let now = $state(Date.now());
  const tick = setInterval(() => (now = Date.now()), 1000);
  onDestroy(() => clearInterval(tick));

  $effect(() => { if (account.user) { loadSupplies(); loadLucky(); } });
  const cards = $derived(phase === 'reveal' ? shown : (lucky.v?.cards ?? []));
  const energy = $derived(supplies.v?.energy ?? 0);
  const nextIn = $derived.by(() => {
    const t = supplies.v?.next_refill ? new Date(supplies.v.next_refill).getTime() - now : 0;
    const s = Math.max(0, Math.floor(t / 1000));
    return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  });

  async function mix() {
    if (busy || !lucky.v || energy < 1) return;
    busy = true;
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
    const before = lucky.v?.cards ?? [];
    try {
      const r = await luckyPick(i);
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
      if (alive) { phase = 'show'; up = up.map(() => true); loadLucky(); loadSupplies(); }
    }
    if (alive) busy = false;
  }
  const RC = ['#9aa3ad', '#6fd08c', '#6fb4ff', '#c58bff', '#ffc933'];
  const RN = ['Common', 'Uncommon', 'Holo-Rare', 'Full-Art', 'Gold / Secret'];
  const RK = ['common', 'uncommon', 'holo', 'ultra', 'gold'];
  function again() { phase = 'show'; won = null; chosen = -1; up = up.map(() => true); }
</script>

<svelte:window bind:innerWidth />

<section class="pg">

  {#if !account.user}
    <p class="hint">{L('Melde dich an, um zu greifen.', 'Sign in to play.')}</p>
  {:else}
    <div class="cpanel head rise">
      <h2 class="chead"><span class="ico"><CardIcon name="lucky" size={18} /></span>{L('Glücksgriff', 'Lucky pick')}</h2>
      <div class="en">
        <span class="big"><CardIcon name="energy" size={26} /><b class="mono">{energy}</b><span class="of mono">/3</span></span>
        <span class="pips" aria-hidden="true">{#each [0, 1, 2] as k}<i class:on={k < energy}></i>{/each}</span>
        {#if supplies.v && energy < 3}<span class="nxt"><CardIcon name="clock" size={15} />{L('nächste Energie in', 'next energy in')} <b class="mono">{nextIn}</b></span>{/if}
      </div>
      <p class="hint">{L('Fünf Karten liegen offen. Der Griff kostet 1 Energie. Die Karten werden gemischt, du tippst eine an.', 'Five cards lie face up. A pick costs 1 energy. They get shuffled, then you tap one.')}</p>
    </div>

    <div class="felt rise" style="--i:1">
      <div class="row" style="--cw:{cw}px" class:mixing={phase === 'shuffle'}>
        {#each cards as id, i (i)}
          <div class="slot" class:win={phase === 'reveal' && i === chosen && up[i]} class:dim={phase === 'reveal' && i !== chosen} style="--dx:{(2 - i) * (cw + 10)}px;--n:{i}">
            <button class="flip" class:go={phase === 'choose'} style:width="{cw}px" style:height="{cw * 7 / 5}px" disabled={phase !== 'choose' || busy} onclick={() => pick(i)}
              aria-label={phase === 'choose' ? L(`Karte ${i + 1} wählen`, `Choose card ${i + 1}`) : L(DEF[id].name[0], DEF[id].name[1])}>
              <span class="face back" class:hide={up[i]}><BetlyCard card={toCard(DEF[id])} back width={cw} strength={0} /></span>
              <span class="face front" class:show={up[i]}><BetlyCard card={toCard(DEF[id])} width={cw} strength={8} /></span>
            </button>
          </div>
        {/each}
      </div>
    </div>

    {#if phase === 'reveal' && won && up.every(Boolean)}
      {@const rr = RK.indexOf(DEF[won.card].rarity)}
      <p class="sum"><span class="rchip" style="--rc:{RC[rr]}">{RN[rr]}</span><b>{L(DEF[won.card].name[0], DEF[won.card].name[1])}</b>{#if won.isNew}<span class="rchip new"><CardIcon name="spark" size={14} />{L('Neu im Album', 'New in your album')}</span>{/if}</p>
    {/if}
    <div class="ctl">
      {#if phase === 'show'}
        <button class="btn primary mixbtn" onclick={mix} disabled={busy || energy < 1 || !lucky.v}><CardIcon name="energy" size={20} />{L('Mischen · 1', 'Shuffle · 1')}</button>
        {#if energy < 1}<span class="hint">{L('Hol dir Energie über die', 'Get energy from the')} <a href="#/packs">{L('Tagesaufgaben', 'daily quests')}</a>.</span>{/if}
      {:else if phase === 'choose'}
        <span class="hint">{L('Tippe eine Karte an.', 'Tap a card.')}</span>
      {:else if phase === 'reveal'}
        <button class="btn primary" onclick={again} disabled={busy}>{L('Neues Angebot', 'New offer')}</button>
      {/if}
    </div>
  {/if}
</section>

<style>
  .pg { padding: 6px 0 0; }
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
  .mixbtn :global(svg) { color: #ffd24a; }
  .rchip { display: inline-flex; align-items: center; gap: 5px; padding: 4px 12px; border-radius: 999px; font-size: .8rem; font-weight: 800; color: var(--rc, var(--text)); border: 1px solid var(--rc, var(--line-2)); background: color-mix(in srgb, var(--rc, #888) 14%, transparent); }
  .rchip.new { --rc: #ffd24a; }
  .felt { margin-top: 14px; padding: 26px 12px; border-radius: 18px; background: radial-gradient(ellipse at 50% 30%, #1d5a45, #0f3527 75%); border: 1px solid #0007; box-shadow: inset 0 0 40px #0008; overflow: hidden; }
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
    .mixbtn, .pips i { transition: none; }
    .face, .slot, .flip { transition: none; }
    .mixing .slot { animation: none; }
  }
  @media (max-width: 560px) { .row { gap: 6px; } .felt { padding: 18px 6px; } }
</style>
