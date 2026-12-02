<script lang="ts">
  import { onDestroy } from 'svelte';
  import { settings } from '../lib/state.svelte';
  import { account } from '../lib/account.svelte';
  import { CARD_SET_1 } from '../lib/cardSet1';
  import { toCard } from '../lib/cards.svelte';
  import { supplies, lucky, loadSupplies, loadLucky, luckyPick } from '../lib/market.svelte';
  import CardNav from '../components/CardNav.svelte';
  import BetlyCard from '../components/BetlyCard.svelte';

  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  const DEF = Object.fromEntries(CARD_SET_1.map((d) => [d.id, d]));
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let alive = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => { alive = false; clearTimeout(timer); });
  const wait = (ms: number) => new Promise<void>((r) => { timer = setTimeout(r, still ? 0 : ms); });

  let innerWidth = $state(400);
  const cw = $derived(Math.max(84, Math.min(150, Math.floor((innerWidth - 56 - 4 * 10) / 5))));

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
  function again() { phase = 'show'; won = null; chosen = -1; up = up.map(() => true); }
</script>

<svelte:window bind:innerWidth />

<section class="wrap pg">
  <div class="top"><h1>{L('Glücksgriff', 'Lucky pick')}</h1></div>
  <CardNav current="lucky" />

  {#if !account.user}
    <p class="hint">{L('Melde dich an, um zu greifen.', 'Sign in to play.')}</p>
  {:else}
    <p class="hint">
      {L('Fünf Karten liegen offen. Der Griff kostet 1 Energie. Die Karten werden gemischt, du tippst eine an.', 'Five cards lie face up. A pick costs 1 energy. They get shuffled, then you tap one.')}
    </p>
    <p class="en mono">
      ⚡ {energy}/3{#if supplies.v && energy < 3} · {L('nächste Energie in', 'next energy in')} {nextIn}{/if}
    </p>

    <div class="felt">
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
      <p class="sum">{L(DEF[won.card].name[0], DEF[won.card].name[1])}{won.isNew ? ' · ' + L('Neu im Album', 'New in your album') : ''}</p>
    {/if}
    <div class="ctl">
      {#if phase === 'show'}
        <button class="btn primary" onclick={mix} disabled={busy || energy < 1 || !lucky.v}>{L('Mischen · 1 ⚡', 'Shuffle · 1 ⚡')}</button>
        {#if energy < 1}<span class="hint">{L('Keine Energie. Hol dir welche über die Tagesaufgaben (Reiter Packs).', 'No energy. Earn some with the daily quests (Packs tab).')}</span>{/if}
      {:else if phase === 'choose'}
        <span class="hint">{L('Tippe eine Karte an.', 'Tap a card.')}</span>
      {:else if phase === 'reveal'}
        <button class="btn primary" onclick={again} disabled={busy}>{L('Neues Angebot', 'New offer')}</button>
      {/if}
    </div>
  {/if}
</section>

<style>
  .pg { padding: 24px 20px 60px; background: var(--surface); border: 1px solid var(--line); border-radius: 20px; margin-block: 20px 48px; }
  h1 { margin: 0; font-size: 1.5rem; letter-spacing: -0.02em; }
  .hint { color: var(--muted); margin: 14px 0 0; max-width: 68ch; }
  .en { margin: 10px 0 0; font-size: .9rem; }
  .felt { margin-top: 18px; padding: 26px 12px; border-radius: 18px; background: radial-gradient(ellipse at 50% 30%, #1d5a45, #0f3527 75%); border: 1px solid #0007; box-shadow: inset 0 0 40px #0008; overflow: hidden; }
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
  .flip.go:not(:disabled):hover { transform: translateY(-6px); }
  .flip { transition: transform .15s; }
  /* same flip trick as the pack opening: visibility is switched halfway through the turn */
  .face { position: absolute; inset: 0; backface-visibility: hidden; transition: transform .6s, visibility 0s .3s; display: block; }
  .face.front { transform: rotateY(180deg); visibility: hidden; }
  .face.back.hide { transform: rotateY(-180deg); visibility: hidden; }
  .face.front.show { transform: rotateY(0); visibility: visible; }
  .sum { margin: 16px 0 0; font-weight: 600; text-align: center; }
  .ctl { display: flex; gap: 12px; flex-wrap: wrap; justify-content: center; align-items: center; margin-top: 16px; }
  .ctl .hint { margin: 0; }
  @media (prefers-reduced-motion: reduce) {
    .face, .slot, .flip { transition: none; }
    .mixing .slot { animation: none; }
  }
  @media (max-width: 560px) { .pg { padding: 18px 12px 40px; } .row { gap: 6px; } .felt { padding: 18px 6px; } }
</style>
