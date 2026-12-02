<script lang="ts" module>
  export type Rarity = 'common' | 'uncommon' | 'holo' | 'ultra' | 'gold' | 'variant';
  export type CardArt = 'tank' | 'chick' | 'clover' | 'horse' | 'lobby' | 'boss';
  export type CardType = 'tank' | 'arcade' | 'slot' | 'derby' | 'cards' | 'doodle' | 'place';
  export interface CardData {
    name: string; power: number; type: CardType; art: CardArt; rarity: Rarity;
    stats: [string, string, number, number][]; // [de, en, value 1-10, unused]
    flavor: [string, string]; no: number;
  }
</script>

<script lang="ts">
  import { settings } from '../lib/state.svelte';
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  let { card, back = false, strength = 12, width = 300 }: { card: CardData; back?: boolean; strength?: number; width?: number } = $props();

  const TYPES: Record<CardType, [string, string, string]> = {
    tank: ['Panzer', 'Tank', '#6b7a3a'], arcade: ['Arcade', 'Arcade', '#19c7c0'], slot: ['Slot', 'Slot', '#b8302a'],
    derby: ['Derby', 'Derby', '#3f8f3a'], cards: ['Karten', 'Cards', '#7a1f3a'], doodle: ['Kritzel', 'Doodle', '#2b4a9a'], place: ['Ort', 'Place', '#777'],
  };
  const SYM: Record<Rarity, string> = { common: '●', uncommon: '◆', holo: '★', ultra: '★★', gold: '♛', variant: '★★' };
  const full = $derived(card.rarity === 'ultra' || card.rarity === 'variant');
  const holo = $derived(card.rarity === 'holo' || full);
  const no = $derived(String(card.no).padStart(3, '0'));

  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let rx = $state(0), ry = $state(0), mx = $state(50), my = $state(50), on = $state(false);
  function move(e: PointerEvent) {
    if (still) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    ry = (x - 0.5) * 2 * strength; rx = -(y - 0.5) * 2 * strength;
    mx = x * 100; my = y * 100; on = true;
  }
  function leave() { rx = ry = 0; mx = my = 50; on = false; }
</script>

{#snippet art()}
  <svg viewBox="0 0 200 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    {#if card.art === 'tank'}
      <rect width="200" height="140" fill="#cfd8a6"/><rect y="104" width="200" height="36" fill="#8a7a4e"/>
      <rect x="40" y="86" width="120" height="22" rx="11" fill="#3b3f2a"/><circle cx="56" cy="97" r="7" fill="#6b7a3a"/><circle cx="100" cy="97" r="7" fill="#6b7a3a"/><circle cx="144" cy="97" r="7" fill="#6b7a3a"/>
      <rect x="52" y="64" width="96" height="26" rx="6" fill="#6b7a3a"/><rect x="78" y="46" width="48" height="22" rx="6" fill="#7d8e45"/>
      <rect x="120" y="52" width="60" height="8" fill="#3b3f2a"/><circle cx="96" cy="57" r="5" fill="#e8e0b0"/>
    {:else if card.art === 'chick'}
      <rect width="200" height="140" fill="#9ad3f0"/><rect y="100" width="200" height="40" fill="#6fb04a"/><rect y="112" width="200" height="10" fill="#555"/>
      <ellipse cx="100" cy="82" rx="38" ry="34" fill="#fff" stroke="#222" stroke-width="4"/>
      <path d="M92 50 q8 -18 16 0 q8 -14 12 4 q-14 -4 -28 -4z" fill="#e2392b" stroke="#222" stroke-width="3"/>
      <circle cx="86" cy="72" r="6" fill="#222"/><circle cx="114" cy="72" r="6" fill="#222"/><circle cx="88" cy="70" r="2" fill="#fff"/><circle cx="116" cy="70" r="2" fill="#fff"/>
      <path d="M92 82 l8 12 l8 -12z" fill="#f5a623" stroke="#222" stroke-width="3" stroke-linejoin="round"/>
      <path d="M90 114 v14 M110 114 v14" stroke="#f5a623" stroke-width="5" stroke-linecap="round"/>
    {:else if card.art === 'clover'}
      <rect width="200" height="140" fill="#7a1418"/><circle cx="100" cy="70" r="56" fill="#a3201f" stroke="#e7b94a" stroke-width="4"/>
      {#each [[100,40],[70,70],[130,70],[100,100]] as [x,y]}<circle cx={x} cy={y} r="22" fill="#2e9a46" stroke="#14501f" stroke-width="3"/>{/each}
      <path d="M100 100 q-6 22 -20 30" stroke="#14501f" stroke-width="6" fill="none" stroke-linecap="round"/><circle cx="100" cy="70" r="6" fill="#e7b94a"/>
    {:else if card.art === 'horse'}
      <rect width="200" height="140" fill="#bfe3a0"/><rect y="108" width="200" height="32" fill="#3f8f3a"/><path d="M0 108h200" stroke="#fff" stroke-width="4" stroke-dasharray="14 10"/>
      <path d="M50 100 q-6 -40 30 -52 l20 -22 l6 20 q30 8 38 40 l-6 14 h-12 l-4 -16 h-30 l-4 16 h-12 l-4 -14 z" fill="#8a5a2b" stroke="#3b230f" stroke-width="3" stroke-linejoin="round"/>
      <path d="M100 26 q-22 6 -30 30" stroke="#3b230f" stroke-width="6" fill="none" stroke-linecap="round"/><circle cx="120" cy="40" r="3" fill="#222"/>
      <path d="M20 80h22 M10 94h26" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".8"/>
    {:else if card.art === 'lobby'}
      <rect width="200" height="140" fill="#101428"/><circle cx="160" cy="28" r="14" fill="#f4eecb"/>
      {#each [[10,60,30],[48,40,36],[92,52,28],[126,34,34],[166,58,28]] as [x,y,w]}<rect x={x} y={y} width={w} height={140-y} fill="#1d2444"/>{/each}
      {#each [[18,72],[26,88],[58,56],[70,72],[100,68],[134,50],[146,70],[174,76]] as [x,y]}<rect {x} {y} width="6" height="8" fill="#ffd24a"/>{/each}
      <rect x="60" y="100" width="80" height="40" fill="#2a1030"/><rect x="66" y="94" width="68" height="12" rx="3" fill="#ff3d7f"/><text x="100" y="103" font-size="9" font-weight="900" text-anchor="middle" fill="#fff" font-family="sans-serif">BETLY</text>
    {:else}
      <rect width="200" height="140" fill="#2a1a05"/><circle cx="100" cy="70" r="64" fill="#e7b94a" opacity=".25"/>
      <rect x="30" y="92" width="140" height="26" rx="13" fill="#2c2a22"/>{#each [48,80,112,144] as x}<circle cx={x} cy="105" r="9" fill="#e7b94a"/>{/each}
      <rect x="44" y="66" width="112" height="30" rx="8" fill="#5a4a1c"/><rect x="72" y="42" width="56" height="28" rx="8" fill="#7a6325"/>
      <rect x="124" y="50" width="56" height="10" fill="#2c2a22"/><path d="M82 42 l6 -14 l12 10 l12 -10 l6 14z" fill="#ffd24a" stroke="#2c2a22" stroke-width="2"/>
      <circle cx="100" cy="58" r="5" fill="#ff3d3d"/>
    {/if}
  </svg>
{/snippet}

<div class="card r-{card.rarity}" class:full class:holo class:on style="--w:{width}px;--rx:{rx}deg;--ry:{ry}deg;--mx:{mx}%;--my:{my}%;--tc:{TYPES[card.type][2]}"
  role="img" aria-label={card.name} onpointermove={move} onpointerdown={move} onpointerleave={leave} onpointercancel={leave} onpointerup={(e) => e.pointerType === 'touch' && leave()}>
  <div class="inner">
    {#if back}
      <div class="back"><div class="flute"></div><div class="plate"><span class="mark"></span><b>Betly</b></div></div>
    {:else}
      <div class="frame">
        {#if full}<div class="img full">{@render art()}</div>{/if}
        <div class="head">
          <b class="name">{card.name}</b>
          <span class="pow"><small>{L('Stärke', 'Power')}</small> {card.power}</span>
          <span class="type">{L(TYPES[card.type][0], TYPES[card.type][1])}</span>
        </div>
        {#if !full}<div class="img win"><i class="tape a"></i><i class="tape b"></i>{@render art()}</div>{:else}<div class="spacer"></div>{/if}
        <div class="low">
          <div class="stats">
            {#each card.stats as [de, en, v]}
              <div class="stat"><span>{L(de, en)}</span><span class="bar"><i style="width:{v * 10}%"></i></span><b>{v}</b></div>
            {/each}
          </div>
          <p class="flavor">{L(card.flavor[0], card.flavor[1])}</p>
          <div class="foot"><span>{no}/080</span><span>BTL-01</span><span class="sym" title={card.rarity}>{SYM[card.rarity]}</span></div>
        </div>
      </div>
      {#if holo}<div class="foil"></div>{/if}
      {#if card.rarity === 'ultra' || card.rarity === 'variant'}<div class="relief"></div>{/if}
      {#if card.rarity === 'gold'}<div class="sweep"></div>{/if}
      <div class="glare"></div>
    {/if}
  </div>
</div>

<style>
  .card { width: var(--w); aspect-ratio: 5/7; perspective: 800px; touch-action: pan-y; container-type: inline-size; user-select: none; }
  .inner { position: relative; width: 100%; height: 100%; border-radius: 4.5cqw; overflow: hidden; transform-style: preserve-3d;
    transform: rotateX(var(--rx)) rotateY(var(--ry)); transition: transform .15s ease-out, box-shadow .2s; box-shadow: 0 1.5cqw 5cqw #0009; font-family: 'Trebuchet MS', system-ui, sans-serif; color: #2a1f14; }
  .card.on .inner { transition: transform 40ms linear; box-shadow: 0 3cqw 8cqw #000b; }
  @media (prefers-reduced-motion: reduce) { .inner { transition: none; transform: none !important; } .sweep { animation: none !important; } }

  .frame { position: absolute; inset: 0; padding: 3.5cqw; display: flex; flex-direction: column; gap: 2cqw; background: var(--bg); border: 2.5cqw solid var(--bd); border-radius: 4.5cqw; box-sizing: border-box; }
  .r-common { --bg: #e9d9b8; --bd: #b98d55; }
  .r-common .frame { background-image: repeating-linear-gradient(90deg, #0000 0 2cqw, #0001 2cqw 3cqw); border-image: none; border-style: solid; }
  .r-uncommon { --bg: #d9b98a; --bd: #8b6a3e; }
  .r-uncommon .frame { outline: 1cqw dashed #7a1f1f88; outline-offset: -2.2cqw; background-image: radial-gradient(#0001 1px, #0000 1px); background-size: 4px 4px; }
  .r-holo, .r-variant { --bg: #dfe3e8; --bd: #98a1ad; }
  .r-holo .frame { background-image: linear-gradient(135deg, #fff8, #0000 40%, #0002); border-color: #aeb6c2; }
  .r-ultra, .r-variant { --bg: #222; --bd: #5b6573; }
  .r-gold { --bg: #f0d58a; --bd: #d4a72c; }
  .r-gold .frame { background-image: linear-gradient(135deg, #fff6 0, #0000 45%, #8a5a0033); box-shadow: inset 0 0 0 1cqw #fff7, inset 0 0 6cqw #a8750033; }

  .head { display: flex; align-items: center; flex-wrap: wrap; gap: 1cqw 2cqw; position: relative; z-index: 2; }
  .name { font-size: 6.4cqw; font-weight: 900; letter-spacing: .02em; flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .pow { font-weight: 900; font-size: 6.4cqw; color: #8a1d1d; border: .8cqw solid #8a1d1d; border-radius: 1.2cqw; padding: .2cqw 1.6cqw; transform: rotate(-3deg); opacity: .9; font-family: 'Courier New', monospace; }
  .pow small { font-size: 2.6cqw; letter-spacing: .08em; text-transform: uppercase; margin-right: .6cqw; }
  .type { flex-basis: 100%; width: fit-content; background: var(--tc); color: #fff; font-size: 2.8cqw; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; padding: .5cqw 2.4cqw; border-radius: 1cqw; transform: rotate(-1deg); }
  .full .head, .full .low { color: #fff; }
  .full .head { background: #000a; margin: -1cqw -1cqw 0; padding: 1.6cqw 2cqw; border-radius: 2cqw; }
  .full .pow { color: #ffb4a8; border-color: #ffb4a8; }

  .img { position: relative; }
  .win { flex: 0 0 auto; height: 42%; border: 1.4cqw solid #5a4128; border-radius: 1.5cqw; background: #5a4128; overflow: visible; box-shadow: inset 0 0 0 .6cqw #0004; }
  .win :global(svg), .img.full :global(svg) { width: 100%; height: 100%; display: block; }
  .win :global(svg) { border-radius: .6cqw; overflow: hidden; }
  .tape { position: absolute; width: 11cqw; height: 4cqw; background: #f0e2a8cc; border: .3cqw solid #0001; z-index: 3; }
  .tape.a { top: -2cqw; left: -3cqw; transform: rotate(-38deg); } .tape.b { bottom: -2cqw; right: -3cqw; transform: rotate(-38deg); }
  .img.full { position: absolute; inset: 0; z-index: 0; border-radius: 2cqw; overflow: hidden; }
  .spacer { flex: 1; }
  .full .head, .full .low { position: relative; z-index: 2; }

  .low { display: flex; flex-direction: column; gap: 1.6cqw; flex: 1; min-height: 0; }
  .full .low { flex: 0 0 auto; background: #000a; padding: 2cqw; margin: 0 -1cqw -1cqw; border-radius: 2cqw; }
  .stats { display: grid; gap: 1cqw; }
  .stat { display: grid; grid-template-columns: 17cqw 1fr 5cqw; gap: 2cqw; align-items: center; font-size: 3.4cqw; font-weight: 700; }
  .stat b { text-align: right; font-family: 'Courier New', monospace; }
  .bar { height: 2.4cqw; background: #0003; border-radius: 1.2cqw; overflow: hidden; }
  .bar i { display: block; height: 100%; background: var(--tc); }
  .flavor { margin: 0; font-size: 3.3cqw; font-style: italic; line-height: 1.3; flex: 1; border-top: .4cqw solid #0003; padding-top: 1.4cqw; }
  .foot { display: flex; justify-content: space-between; font-size: 2.8cqw; font-weight: 800; letter-spacing: .08em; font-family: 'Courier New', monospace; }
  .sym { font-size: 3.6cqw; }

  /* effects */
  .foil, .glare, .relief, .sweep { position: absolute; inset: 0; pointer-events: none; border-radius: inherit; }
  .glare { background: radial-gradient(circle at var(--mx) var(--my), #fff6, #0000 45%); mix-blend-mode: soft-light; opacity: 0; transition: opacity .2s; }
  .card.on .glare { opacity: 1; }
  .r-common .glare { display: none; }
  .r-uncommon .glare { opacity: .5; }
  .foil { background: linear-gradient(115deg, #ff2d95, #ffd400, #2dff8a, #19c7ff, #8a4dff, #ff2d95); background-size: 250% 250%; background-position: var(--mx) var(--my); mix-blend-mode: color-dodge; opacity: .22; transition: opacity .2s; }
  .card.on .foil { opacity: .5; }
  .r-holo .foil { inset: 25% 3.5cqw auto; height: 42%; top: 17%; mix-blend-mode: color-dodge; }
  .r-ultra .foil, .r-variant .foil { opacity: .4; mix-blend-mode: color-dodge; }
  .r-ultra.on .foil, .r-variant.on .foil { opacity: .8; }
  .r-variant .foil { filter: hue-rotate(120deg) saturate(1.4); }
  .relief { background: repeating-linear-gradient(45deg, #fff2 0 1px, #0000 1px 6px), repeating-linear-gradient(-45deg, #0003 0 1px, #0000 1px 6px); mix-blend-mode: overlay; background-position: calc(var(--mx) * .3) calc(var(--my) * .3); }
  .sweep { background: linear-gradient(105deg, #0000 35%, #fff9 50%, #0000 65%); background-size: 300% 100%; mix-blend-mode: overlay; animation: sweep 3.2s linear infinite; }
  @keyframes sweep { from { background-position: 150% 0; } to { background-position: -50% 0; } }

  /* back */
  .back { position: absolute; inset: 0; display: grid; place-items: center; background: #b98d55; }
  .flute { position: absolute; inset: 0; background: repeating-linear-gradient(90deg, #d2a96b 0 3cqw, #a37a45 3cqw 4.5cqw); }
  .plate { position: relative; display: grid; place-items: center; gap: 2cqw; width: 66%; aspect-ratio: 1; background: #1f2630; border: 2cqw solid #98a1ad; border-radius: 50%; color: #f4eecb; font-size: 11cqw; font-weight: 900; letter-spacing: .1em; text-transform: uppercase; align-content: center; box-shadow: inset 0 0 0 1cqw #0006; }
  .mark { width: 22cqw; height: 22cqw; border-radius: 50%; background: conic-gradient(#e7b94a, #b8302a, #e7b94a); border: 1.6cqw solid #f4eecb; }
</style>
