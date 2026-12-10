<script lang="ts" module>
  export type Rarity = 'common' | 'uncommon' | 'holo' | 'ultra' | 'gold' | 'variant';
  export type CardArt = 'tank' | 'chick' | 'clover' | 'horse' | 'lobby' | 'boss';
  export type CardType = 'tank' | 'arcade' | 'slot' | 'derby' | 'cards' | 'doodle' | 'place';
  export interface CardData {
    id?: string; img?: string; art?: CardArt;
    name: string; power: number; type: CardType; rarity: Rarity;
    stats: [string, string, number][]; // [de, en, value 1-99]; leer = nur Text
    flavor: [string, string]; no: number; series?: number;
  }
</script>

<script lang="ts">
  import { CARD_ACH } from '../lib/cardSet1';
  import { settings, type CardBack } from '../lib/state.svelte';
  import { owns } from '../lib/shop.svelte';
  import RarityMark from './RarityMark.svelte';
  import { byId, gameName } from '../lib/games';
  const ART = Object.fromEntries(
    Object.entries(import.meta.glob('../assets/cards/*.webp', { eager: true, import: 'default' }))
      .map(([k, v]) => [k.split('/').pop()!.replace('.webp', ''), v as string])
  );
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  // `back` shows the back side; `skin` picks the material (default: the owned choice from the settings, else tin)
  // `owned`: optional badge (count in the collection, 0 = new); left out = no badge
  let { card, back = false, skin, strength = 12, width = 300, owned }: { card: CardData; back?: boolean; skin?: CardBack; strength?: number; width?: number; owned?: number } = $props();
  // series 2 = achievement card (id `ach-<game>`): show the game on the card foot
  const src = $derived.by(() => { if (card.series !== 2) return 'S1'; const g = card.id?.startsWith('ach-') ? byId(card.id.slice(4)) : undefined; return g ? 'EX · ' + gameName(g) : 'EX'; });
  const sk = $derived<CardBack>(skin ?? (settings.cardback !== 'tin' && owns('back-' + settings.cardback) ? settings.cardback : 'tin'));
  // [flute a, flute b, plate light, mid, dark, edge, medal light, medal dark, rivet light, rivet mid, rivet dark, ring, disc, label]
  const PAL: Record<CardBack, string[]> = {
    tin: ['#c79a5c', '#a67a44', '#aab3bd', '#6f7a86', '#4a535e', '#2b3139', '#2d3640', '#10151b', '#f1f3f5', '#8a949f', '#3d454e', '#d9dee3', '#b8302a', '#1a2028'],
    copper: ['#7a4a2a', '#5c3519', '#e0a070', '#b0653a', '#6e3a20', '#3a1d0e', '#4a5e50', '#1c2a24', '#ffd9b8', '#c0764a', '#6a3a22', '#5fb89a', '#3f8f78', '#2a140a'],
    night: ['#1a2442', '#101a33', '#34508c', '#1c2d5c', '#0d1733', '#050a1a', '#1a2750', '#070c1f', '#e8eeff', '#8fa6e0', '#34457a', '#aebbe8', '#3a2f7a', '#aebbe8'],
    silver: ['#6e7680', '#4f5660', '#f2f5f8', '#b9c1ca', '#6c7480', '#2f353d', '#58606b', '#1c2128', '#ffffff', '#c8d0d8', '#6c7480', '#ffffff', '#3a6fb8', '#1c2128'],
    obsidian: ['#1b1b22', '#101015', '#4b3f66', '#2a2338', '#14101c', '#07060b', '#241c34', '#07060b', '#efe6ff', '#9a88c4', '#3c3256', '#b79cf0', '#7a3fd0', '#d9ccff'],
    rose: ['#9a5a54', '#7a423d', '#ffd9cc', '#e3a190', '#a8645a', '#5a2e2a', '#7a4640', '#2e1513', '#fff0ea', '#efb8a8', '#a8645a', '#ffe3d8', '#2f8f7e', '#2e1513'],
    gold: ['#8a6a1c', '#6b4f10', '#fbe7a1', '#d9a937', '#8c6414', '#4a3208', '#6a4a10', '#2a1c04', '#fffbe0', '#e8c25a', '#8a6414', '#fff0b0', '#b8302a', '#3a2606'],
  };
  const pal = $derived(PAL[sk]);

  const TYPES: Record<CardType, [string, string, string]> = {
    tank: ['Panzer', 'Tank', '#6b7a3a'], arcade: ['Arcade', 'Arcade', '#19c7c0'], slot: ['Slot', 'Slot', '#b8302a'],
    derby: ['Derby', 'Derby', '#3f8f3a'], cards: ['Karten', 'Cards', '#7a1f3a'], doodle: ['Kritzel', 'Doodle', '#2b4a9a'], place: ['Ort', 'Place', '#777'],
  };
  const full = $derived(card.rarity === 'ultra' || card.rarity === 'variant' || card.rarity === 'gold');
  const holo = $derived(card.rarity === 'holo' || card.rarity === 'ultra' || card.rarity === 'variant');
  const imgUrl = $derived(card.img ?? (card.id ? ART[card.id] : undefined));
  // fade the picture in once loaded (also when already cached)
  function fade(n: HTMLImageElement) {
    const f = () => n.classList.add('ld');
    if (n.complete && n.naturalWidth) f(); else n.addEventListener('load', f, { once: true });
  }
  const no = $derived(String(card.no).padStart(3, '0'));
  const EXN = String(CARD_ACH.length).padStart(3, '0');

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
  {#if imgUrl}
    <img src={imgUrl} alt={card.name} loading="lazy" draggable="false" use:fade />
  {:else if card.art}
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
  {:else}
    <div class="miss" aria-hidden="true"><span>?</span><small>{no}/{card.series === 2 ? EXN : '080'}</small></div>
  {/if}
{/snippet}

<div class="card r-{card.rarity}" class:full class:holo class:on style="--w:{width}px;--rx:{rx}deg;--ry:{ry}deg;--mx:{mx}%;--my:{my}%;--tc:{TYPES[card.type][2]}"
  role="img" aria-label={card.name} oncontextmenu={(e) => e.preventDefault()} onpointermove={move} onpointerdown={move} onpointerleave={leave} onpointercancel={leave} onpointerup={(e) => e.pointerType === 'touch' && leave()}>
  <div class="inner">
    {#if back}
      <div class="back">
        <svg viewBox="0 0 100 140" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="bk-{sk}-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color={pal[6]}/><stop offset="1" stop-color={pal[7]}/></linearGradient>
            <radialGradient id="bk-{sk}-chip" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color={pal[12]}/><stop offset="1" stop-color={pal[12]} stop-opacity=".55"/></radialGradient>
            <radialGradient id="bk-{sk}-glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color={pal[12]} stop-opacity=".35"/><stop offset="1" stop-color={pal[12]} stop-opacity="0"/></radialGradient>
          </defs>
          <rect width="100" height="140" fill="url(#bk-{sk}-bg)"/>
          <rect x="4" y="4" width="92" height="132" rx="5" fill="none" stroke={pal[11]} stroke-width=".8"/>
          <rect x="7" y="7" width="86" height="126" rx="3" fill="none" stroke={pal[11]} stroke-opacity=".4" stroke-width=".35"/>
          <circle cx="50" cy="70" r="40" fill="url(#bk-{sk}-glow)"/>
          <g transform="translate(50 70)" fill="none" stroke={pal[11]} stroke-opacity=".28" stroke-width=".3">
            {#if sk === 'obsidian'}
              {#each Array(7) as _, i}<path d="M{-42 + i * 14} -60L{-42 + i * 14 + 60} 0L{-42 + i * 14} 60M{-42 + i * 14} -60L{-42 + i * 14 - 60} 0L{-42 + i * 14} 60"/>{/each}
              <circle r="38"/>
            {:else if sk === 'rose'}
              {#each [38, 34, 30, 26, 22] as r}<circle {r} stroke-dasharray={r > 30 ? '2 1.4' : 'none'}/>{/each}
              {#each Array(24) as _, i}<path d="M0 -38V-31" transform="rotate({i * 15})"/>{/each}
            {:else if sk === 'silver'}
              {#each Array(18) as _, i}<path d="M0 0V-38" transform="rotate({i * 20})"/>{/each}
              <circle r="38"/><circle r="31"/>
            {:else}
              {#each Array(12) as _, i}<ellipse rx="38" ry="13" transform="rotate({i * 15})"/>{/each}
              <circle r="38"/><circle r="31"/>
            {/if}
          </g>
          <g transform="translate(50 70)">
            <circle r="25" fill="url(#bk-{sk}-chip)" stroke="#0006" stroke-width=".5"/>
            {#each Array(8) as _, i}<rect x="-2.6" y="-25" width="5.2" height="6" rx=".6" fill="#f4eecb" transform="rotate({i * 45})"/>{/each}
            <circle r="17.5" fill="none" stroke="#f4eecb" stroke-width=".6" stroke-dasharray="1.6 1.2"/>
            <circle r="14.5" fill={pal[12]} stroke="#0004" stroke-width=".5"/><circle r="14.5" fill="#0003"/>
            <path transform="translate(-50 -70)" fill="#f4eecb" fill-rule="evenodd" d="M43.4 62H50.6C54 62 55.8 63.7 55.8 66.2C55.8 68 55 69.2 53.4 69.8C55.5 70.4 56.6 71.9 56.6 74C56.6 76.6 54.5 78 51 78H43.4ZM47.4 65.2V68.6H50C51.5 68.6 52.2 68 52.2 66.9C52.2 65.8 51.5 65.2 50 65.2ZM47.4 71.4V74.8H50.4C52 74.8 52.8 74.2 52.8 73.1C52.8 72 52 71.4 50.4 71.4Z"/>
          </g>
          <path d="M30 124H70" stroke={pal[12]} stroke-width=".6"/>
          <text x="50" y="130" font-size="4.4" font-weight="800" letter-spacing=".9" fill={pal[11]} fill-opacity=".85" text-anchor="middle" style="font-variant:small-caps" font-family="Trebuchet MS, sans-serif">{L('Eröffnungsnacht', 'Opening Night')}</text>
        </svg>
        <div class="shine"></div>
      </div>
    {:else}
      <div class="frame">
        {#if full}<div class="img full">{@render art()}</div>{/if}
        <div class="head">
          <b class="name">{card.name}</b>
          <span class="pow"><small>{L('Stärke', 'Power')}</small> {card.power}</span>
          <span class="type">{L(TYPES[card.type][0], TYPES[card.type][1])}</span>
        </div>
        {#if !full}<div class="img win"><i class="tape a"></i><i class="tape b"></i>{@render art()}{#if card.rarity === 'holo'}<div class="foil win-foil"></div>{/if}</div>{:else}<div class="spacer"></div>{/if}
        <div class="low">
          {#if card.stats.length}
            <div class="stats">
              {#each card.stats as [de, en, v], i}
                <div class="stat" class:alt={i === 1}><small>{L(de, en)}</small><b>{v}</b></div>
              {/each}
            </div>
          {/if}
          <p class="flavor" class:solo={!card.stats.length}>{L(card.flavor[0], card.flavor[1])}</p>
          <div class="foot"><span>{no}/{card.series === 2 ? EXN : '080'}</span><span class="src">{src}</span><span class="sym" title={card.rarity}><RarityMark rarity={card.rarity} size="7cqw"/></span></div>
        </div>
      </div>
      {#if card.rarity === 'ultra' || card.rarity === 'variant'}<div class="foil"></div><div class="relief"></div>{/if}
      {#if card.rarity === 'gold'}<div class="gold-foil"></div><div class="sweep"></div>{/if}
      <div class="glare"></div>
    {/if}
  </div>
  {#if owned !== undefined && !back}<span class="own" class:fresh={owned < 1}>{owned > 0 ? '✓ ' + owned : L('Neu', 'New')}</span>{/if}
</div>

<style>
  .card { width: var(--w); aspect-ratio: 5/7; perspective: 800px; touch-action: pan-y; container-type: inline-size; user-select: none; -webkit-user-select: none; -webkit-user-drag: none; -webkit-touch-callout: none; position: relative; }
  .card :global(img) { -webkit-user-drag: none; user-select: none; }
  .own { position: absolute; top: -5px; right: -4px; z-index: 6; pointer-events: none; padding: 2px 7px; border-radius: 999px; font: 700 10px/1.2 system-ui, sans-serif; letter-spacing: .04em; background: rgba(13, 16, 22, .9); color: #6fd08c; border: 1px solid rgba(111, 208, 140, .48); box-shadow: 0 2px 6px rgba(0, 0, 0, .45); }
  .own.fresh { color: #1a1405; background: #ffd24a; border-color: #ffd24a; text-transform: uppercase; }
  .inner { position: relative; width: 100%; height: 100%; border-radius: 4.5cqw; overflow: hidden; transform-style: preserve-3d;
    transform: rotateX(var(--rx)) rotateY(var(--ry)); transition: transform .15s ease-out, box-shadow .2s; box-shadow: 0 1.5cqw 5cqw #0009; font-family: 'Trebuchet MS', system-ui, sans-serif; color: #2a1f14; }
  .card.on .inner { transition: transform 40ms linear; box-shadow: 0 3cqw 8cqw #000b; }
  @media (prefers-reduced-motion: reduce) { .win img, .img.full img { transition: none; } .inner { transition: none; transform: none !important; } .sweep { animation: none !important; } }

  .frame { position: absolute; inset: 0; padding: 3.5cqw; display: flex; flex-direction: column; gap: 2cqw; background: var(--bg); border: 2.5cqw solid var(--bd); border-radius: 4.5cqw; box-sizing: border-box; }
  .r-common { --bg: #e9d9b8; --bd: #b98d55; }
  .r-common .frame { background-image: repeating-linear-gradient(90deg, #0000 0 2cqw, #0001 2cqw 3cqw); border-image: none; border-style: solid; }
  .r-uncommon { --bg: #d9b98a; --bd: #8b6a3e; }
  .r-uncommon .frame { outline: 1cqw dashed #7a1f1f88; outline-offset: -2.2cqw; background-image: radial-gradient(#0001 1px, #0000 1px); background-size: 4px 4px; }
  .r-holo, .r-variant { --bg: #dfe3e8; --bd: #98a1ad; }
  .r-holo .frame { background-image: linear-gradient(135deg, #fff8, #0000 40%, #0002); border-color: #aeb6c2; }
  .r-ultra, .r-variant { --bg: #222; --bd: #5b6573; }
  .r-gold { --bg: #241a04; --bd: #deb13b; }
  .r-gold .frame { box-shadow: inset 0 0 0 .9cqw #fff2aa99, inset 0 0 5cqw #d4a72c55; }
  .r-gold.full .head, .r-gold.full .low { color: #fff6dc; background: #160f02bf; }
  .r-gold.full .pow { color: #ffd970; border-color: #ffd970; }
  .r-gold.full .flavor { border-top-color: #ffd97044; }
  .r-gold.full .stat { color: #ffd970; border-color: #ffd970; background: #0004; }

  .head { display: flex; align-items: center; flex-wrap: wrap; gap: 1cqw 2cqw; position: relative; z-index: 2; }
  .name { font-size: 6.2cqw; font-weight: 900; letter-spacing: .02em; flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.1; }
  .pow { font-weight: 900; font-size: 6cqw; color: #8a1d1d; border: .8cqw solid #8a1d1d; border-radius: 1.2cqw; padding: .2cqw 1.5cqw; transform: rotate(-3deg); opacity: .92; font-family: 'Courier New', monospace; line-height: 1.05; }
  .pow small { font-size: 2.4cqw; letter-spacing: .08em; text-transform: uppercase; margin-right: .5cqw; }
  .type { flex-basis: 100%; width: fit-content; background: var(--tc); color: #fff; font-size: 2.7cqw; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; padding: .45cqw 2.2cqw; border-radius: 1cqw; transform: rotate(-1deg); }
  .full .head, .full .low { color: #fff; }
  .full .head { background: #000a; margin: -1cqw -1cqw 0; padding: 1.6cqw 2cqw; border-radius: 2cqw; backdrop-filter: blur(4px); }
  .full .pow { color: #ffb4a8; border-color: #ffb4a8; }

  .img { position: relative; }
  .img { background: linear-gradient(160deg, color-mix(in srgb, var(--bd) 50%, #000), #0b0d11); }
  .win { flex: 1; min-height: 0; border: 1.4cqw solid #5a4128; border-radius: 1.5cqw; overflow: visible; box-shadow: inset 0 0 0 .6cqw #0004; }
  .r-holo .win { border-color: #6b7480; }
  .win :global(svg), .img.full :global(svg), .win img, .img.full img { width: 100%; height: 100%; display: block; object-fit: cover; object-position: center; }
  .win img, .img.full img { opacity: 0; transition: opacity .3s ease-out; }
  .win img:global(.ld), .img.full img:global(.ld) { opacity: 1; }
  .win :global(svg), .win img { border-radius: .6cqw; overflow: hidden; }
  .miss { width: 100%; height: 100%; display: grid; place-content: center; justify-items: center; gap: 1cqw; border-radius: .6cqw;
    background: repeating-linear-gradient(-45deg, #0002 0 2cqw, #0000 2cqw 4cqw), radial-gradient(circle at 50% 45%, #fff1, #0004);
    color: #fff6; font-family: 'Courier New', monospace; text-align: center; }
  .miss span { font-size: 16cqw; font-weight: 900; line-height: 1; opacity: .5; }
  .miss small { font-size: 3.4cqw; letter-spacing: .12em; opacity: .7; }
  .tape { position: absolute; width: 11cqw; height: 4cqw; background: #f0e2a8cc; border: .3cqw solid #0001; z-index: 3; pointer-events: none; }
  .tape.a { top: -2cqw; left: -3cqw; transform: rotate(-38deg); } .tape.b { bottom: -2cqw; right: -3cqw; transform: rotate(-38deg); }
  .img.full { position: absolute; inset: 0; z-index: 0; border-radius: 2cqw; overflow: hidden; }
  .spacer { flex: 1; }
  .full .head, .full .low { position: relative; z-index: 2; }

  .low { display: flex; flex-direction: column; gap: 1.2cqw; flex: 0 0 auto; }
  .full .low { background: #000000b8; padding: 1.8cqw 2cqw; margin: 0 -1cqw -1cqw; border-radius: 2cqw; backdrop-filter: blur(4px); }
  .stats { display: flex; gap: 3cqw; justify-content: center; }
  .stat { flex: 1; display: grid; justify-items: center; gap: .3cqw; padding: .8cqw 1cqw 0; border: .7cqw solid var(--tc); border-radius: 1.2cqw; color: var(--tc); transform: rotate(-1.6deg); background: #fff3; }
  .stat.alt { transform: rotate(1.4deg); }
  .stat small { font-size: 2.8cqw; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; line-height: 1.1; white-space: nowrap; }
  .stat b { font-family: 'Courier New', monospace; font-size: 8cqw; line-height: 1; font-weight: 900; }
  .full .stat { color: #fff; border-color: #fffc; background: #0004; }
  .flavor { margin: 0; font-size: 4cqw; font-style: italic; line-height: 1.25; border-top: .4cqw solid #0003; padding-top: 1cqw; }
  .flavor.solo { font-size: 4.4cqw; line-height: 1.3; border-top: 0; padding-top: 0; }
  .full .flavor { border-top-color: #fff3; }
  .foot { display: flex; justify-content: space-between; align-items: center; font-size: 2.7cqw; font-weight: 800; letter-spacing: .08em; font-family: 'Courier New', monospace; }
  .src { flex: 1; min-width: 0; padding: 0 2cqw; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; opacity: .75; }
  .sym { display: inline-flex; filter: drop-shadow(0 .3cqw .4cqw #0006); }

  /* effects */
  .foil, .gold-foil, .glare, .relief, .sweep { position: absolute; inset: 0; pointer-events: none; border-radius: inherit; }
  .glare { background: radial-gradient(circle at var(--mx) var(--my), #fff6, #0000 45%); mix-blend-mode: soft-light; opacity: 0; transition: opacity .2s; z-index: 4; }
  .card.on .glare { opacity: 1; }
  .r-common .glare { display: none; }
  .r-uncommon .glare { opacity: .5; }
  .r-gold .glare { background: radial-gradient(circle at var(--mx) var(--my), #fff2b24d, #ffd24a1a 28%, #0000 56%); mix-blend-mode: screen; opacity: 0; }
  .r-gold.on .glare { opacity: 1; }
  .foil { background: linear-gradient(115deg, #ff2d95, #ffd400, #2dff8a, #19c7ff, #8a4dff, #ff2d95); background-size: 250% 250%; background-position: var(--mx) var(--my); mix-blend-mode: soft-light; opacity: 0; transition: opacity .2s; z-index: 2; }
  .card.on .foil { opacity: .5; }
  .win-foil { border-radius: .6cqw; }
  .r-ultra .foil, .r-variant .foil { z-index: 3; }
  .r-ultra.on .foil, .r-variant.on .foil { opacity: .6; }
  .r-variant .foil { filter: hue-rotate(120deg) saturate(1.4); }
  .gold-foil { background: linear-gradient(125deg, #0000 16%, #e5b33438 35%, #fff0a06e 48%, #c98c1e38 62%, #0000 84%); background-size: 240% 240%; background-position: var(--mx) var(--my); mix-blend-mode: screen; opacity: 0; transition: opacity .2s; z-index: 3; }
  .r-gold.on .gold-foil { opacity: .55; }
  .relief { background: repeating-linear-gradient(45deg, #fff2 0 1px, #0000 1px 6px), repeating-linear-gradient(-45deg, #0003 0 1px, #0000 1px 6px); mix-blend-mode: overlay; background-position: calc(var(--mx) * .3) calc(var(--my) * .3); z-index: 3; }
  .sweep { background: linear-gradient(108deg, #0000 37%, #ffd24a14 45%, #fff6c844 50%, #ffd24a14 55%, #0000 63%); background-size: 280% 100%; mix-blend-mode: screen; opacity: .6; animation: sweep 4s linear infinite; z-index: 4; }
  @keyframes sweep { from { background-position: 150% 0; } to { background-position: -50% 0; } }

  /* back */
  .back { position: absolute; inset: 0; background: linear-gradient(135deg, #2d3640, #10151b); }
  .back svg { width: 100%; height: 100%; display: block; }
  .shine { position: absolute; inset: 0; background: linear-gradient(115deg, #0000 30%, #fff3 45%, #0000 60%); pointer-events: none; }
</style>
