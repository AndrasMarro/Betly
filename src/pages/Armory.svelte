<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import { settings, wallet, fmt } from '../lib/state.svelte';
  import { account } from '../lib/account.svelte';
  import { supplies } from '../lib/market.svelte';
  import { collection } from '../lib/cards.svelte';
  import { WEAPONS, WCASES, WODDS, WPITY, RCOLOR, RNAME, wvalue, armory, loadArmory, openCase, disenchantWeapon, disenchantWeaponDupes, craftWeapon, type Weapon } from '../lib/weapons.svelte';
  import { sfx, reveal, sampler } from '../lib/sfx';
  import caseUrl from '../assets/case-open.mp3';
  import SegTabs from '../components/SegTabs.svelte';
  import CardIcon from '../components/CardIcon.svelte';

  const ART = Object.fromEntries(Object.entries(import.meta.glob('../assets/cases/*.webp', { eager: true, import: 'default' })).map(([k, v]) => [k.split('/').pop()!.replace('.webp', ''), v as string]));
  const rec = sampler(caseUrl, 0.9);
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  let tab = $state<'crates' | 'coll'>('crates');
  let ci = $state(0);
  const box = $derived(WCASES[ci]);
  const pool = $derived(WEAPONS.filter((w) => w.set === box.id));
  const own = (id: string) => armory.qty[id] ?? 0;
  const dust = $derived(supplies.v?.dust ?? collection.dust);

  $effect(() => { if (account.user) loadArmory().catch(() => {}); });
  $effect(() => { if (tab === 'crates') rec.preload(); });

  // ---- reel: the server picks, the strip only lands on it ----
  const ITEM = 132, GAP = 8, STEP = ITEM + GAP, WIN_AT = 44;
  const roll = (): Weapon => {
    let u = Math.random(), acc = 0, t = 0;
    for (; t < 4; t++) if ((acc += WODDS[t]) > u) break;
    const p = pool.filter((w) => w.rarity === t);
    return p[Math.floor(Math.random() * p.length)];
  };
  let reel = $state<Weapon[]>([]);
  let offset = $state(0);
  let spinning = $state(false);
  let quick = $state(false);
  let fast = $state(false);
  let win = $state<{ w: Weapon; isNew: boolean } | null>(null);
  let viewport = $state<HTMLDivElement>();
  let raf = 0, alive = true;
  onDestroy(() => { alive = false; cancelAnimationFrame(raf); });
  $effect(() => { box; if (!spinning) { reel = Array.from({ length: 10 }, roll); offset = 0; } });

  async function open() {
    if (spinning || !account.user || wallet.balance < box.price) return;
    spinning = true; win = null;
    let r;
    try { r = await openCase(box.id); } catch { spinning = false; return; }
    const prize = WEAPONS.find((w) => w.id === r.weapon)!;
    reel = Array.from({ length: WIN_AT + 6 }, (_, i) => (i === WIN_AT ? prize : roll()));
    offset = 0;
    await tick();
    const center = (viewport?.clientWidth ?? 600) / 2;
    const target = WIN_AT * STEP + ITEM / 2 - center + (Math.random() - 0.5) * ITEM * 0.7;
    const dur = reduce() ? 300 : quick ? 1800 : 5200;
    const t0 = performance.now();
    let last = -1;
    rec.play(0.15, 1.35, 0.8);
    await new Promise<void>((done) => {
      const frame = (now: number) => {
        const k = Math.min(1, (now - t0) / dur);
        offset = target * (1 - Math.pow(1 - k, 3.2));
        fast = k < 0.2;
        const idx = Math.floor((offset + center) / STEP);
        if (idx !== last) { last = idx; rec.play(6.195, 0.07, 1.3); }
        if (k < 1 && alive) raf = requestAnimationFrame(frame); else done();
      };
      raf = requestAnimationFrame(frame);
    });
    if (!alive) return;
    await new Promise((res) => setTimeout(res, quick ? 100 : 320));
    rec.play(7.58, undefined, prize.rarity >= 2 ? 0.8 : 0.55);
    if (prize.rarity >= 1) reveal(prize.rarity);
    win = { w: prize, isNew: r.isNew };
    spinning = false;
  }
  const again = () => { win = null; open(); };

  // ---- collection ----
  let pick = $state<Weapon | null>(null);
  let busy = $state(false);
  const dupes = $derived(WEAPONS.reduce((n, w) => n + Math.max(0, own(w.id) - 1), 0));
  const dupeDust = $derived(WEAPONS.reduce((n, w) => n + Math.max(0, own(w.id) - 1) * wvalue(w), 0));
  const have = $derived(WEAPONS.filter((w) => own(w.id) > 0).length);
  async function run(f: () => Promise<unknown>) {
    if (busy) return;
    busy = true;
    try { await f(); } catch { /* shown */ }
    if (alive) busy = false;
  }
  function key(e: KeyboardEvent) {
    if (e.key === 'Escape') { pick = null; if (!spinning) win = null; }
  }
</script>

<svelte:window onkeydown={key} />

{#snippet art(w: Weapon)}<img src={ART[w.id]} alt="" draggable="false" />{/snippet}

<section class="pg">
  <SegTabs items={[{ id: 'crates', label: L('Kisten', 'Crates') }, { id: 'coll', label: L('Sammlung', 'Collection'), badge: account.user ? `${have}/${WEAPONS.length}` : '' }]} value={tab} onpick={(id) => (tab = id as 'crates' | 'coll')} />

  {#if !account.user}
    <div class="cpanel empty rise"><CardIcon name="lock" size={28} /><p>{L('Melde dich an, um Waffen-Kisten zu öffnen und zu sammeln.', 'Sign in to open and collect weapon crates.')}</p></div>
  {:else if tab === 'crates'}
    <div class="crates">
      {#each WCASES as c, i (c.id)}
        {@const top = WEAPONS.find((w) => w.set === c.id && w.rarity === 4)!}
        {@const got = WEAPONS.filter((w) => w.set === c.id && own(w.id) > 0).length}
        <button class="crate rise" style:--i={i} style:--c={c.color} class:on={ci === i} disabled={spinning} onclick={() => { ci = i; sfx('click'); }}>
          <span class="thumb">{@render art(top)}</span>
          <span class="cn">{L(c.name[0], c.name[1])}<small class="mono">{got}/12</small></span>
          <span class="cprice"><CardIcon name="credits" size={15} /> {fmt(c.price)}</span>
        </button>
      {/each}
    </div>

    <div class="stage rise" style:--i={3}>
      <div class="window" bind:this={viewport}>
        <div class="strip" class:fast style="transform: translate3d({-offset}px, 0, 0)">
          {#each reel as w, i}
            <div class="item" class:won={win && i === WIN_AT} style:--c={RCOLOR[w.rarity]}>
              <span class="pic">{@render art(w)}</span>
              <span class="iname">{w.name}</span>
            </div>
          {/each}
        </div>
        <div class="marker" aria-hidden="true"></div>
        <div class="fade l"></div><div class="fade r"></div>
      </div>
      <div class="bar">
        <button class="btn primary go" disabled={spinning || wallet.balance < box.price} onclick={open}>
          {spinning ? L('Öffnet …', 'Opening …') : L('Kiste öffnen', 'Open crate')} <span class="cprice"><CardIcon name="credits" size={15} /> {fmt(box.price)}</span>
        </button>
        <label class="switch"><span>{L('Schnell', 'Quick')}</span><input type="checkbox" bind:checked={quick} disabled={spinning} /></label>
      </div>
      <div class="odds">
        {#each WODDS as p, t}
          <span style:--c={RCOLOR[t]}><i></i>{L(...RNAME[t])} <b class="mono">{p * 100} %</b></span>
        {/each}
        <span class="pity"><CardIcon name="spark" size={14} /> {L(`Spätestens jede ${WPITY + 1}. Kiste ist episch oder besser.`, `At least every ${WPITY + 1}th crate is epic or better.`)}</span>
      </div>
    </div>

    <h3 class="chead"><span class="ico"><CardIcon name="weapon" size={18} /></span>{L('Inhalt', 'Contents')}<span class="sub">{L('Zerlegen bringt', 'Breaks down for')} <CardIcon name="shard" size={13} /></span></h3>
    <div class="grid">
      {#each [...pool].reverse() as w, i (w.id)}
        <div class="tile rise" class:miss={!own(w.id)} style:--i={Math.min(i, 8)} style:--c={RCOLOR[w.rarity]}>
          <span class="pic">{@render art(w)}</span>
          <span class="iname">{w.name}</span>
          <span class="mono meta">{(WODDS[w.rarity] / pool.filter((x) => x.rarity === w.rarity).length * 100).toFixed(w.rarity >= 3 ? 2 : 1)} % · {wvalue(w)}</span>
        </div>
      {/each}
    </div>
  {:else}
    <div class="cpanel head rise">
      <div class="prog">
        <div class="big-n mono"><b>{have}</b><span>/ {WEAPONS.length}</span></div>
        <div class="pbar"><i style:transform="scaleX({have / WEAPONS.length})"></i></div>
      </div>
      <div class="side">
        <span class="cprice dust"><CardIcon name="shard" size={18} /> {dust}</span>
        <button class="btn" disabled={busy || dupes === 0} onclick={() => confirm(L('Alle Waffen-Dubletten zerlegen? Von jeder bleibt eine.', 'Break down all weapon duplicates? One of each stays.')) && run(disenchantWeaponDupes)}>
          <CardIcon name="shard" size={16} /> {L(`Dubletten zerlegen (${dupes})`, `Break down duplicates (${dupes})`)}
          {#if dupes}<span class="cprice dust">+{dupeDust}</span>{/if}
        </button>
      </div>
    </div>
    {#each WCASES as c, s (c.id)}
      {@const list = WEAPONS.filter((w) => w.set === c.id)}
      <h3 class="chead set" style:--c={c.color}><span class="ico"><CardIcon name="weapon" size={18} /></span>{L(c.name[0], c.name[1])}<span class="sub mono">{list.filter((w) => own(w.id)).length}/{list.length}</span></h3>
      <div class="grid">
        {#each list as w, i (w.id)}
          <button class="tile rise" class:miss={!own(w.id)} style:--i={Math.min(i + s * 2, 10)} style:--c={RCOLOR[w.rarity]} onclick={() => (pick = w)} aria-label={own(w.id) ? w.name : L('Fehlende Waffe', 'Missing weapon')}>
            <span class="pic">{@render art(w)}</span>
            <span class="iname">{own(w.id) ? w.name : '???'}</span>
            {#if own(w.id) > 1}<span class="qty">×{own(w.id)}</span>{/if}
          </button>
        {/each}
      </div>
    {/each}
  {/if}
</section>

{#if win}
  {@const w = win.w}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="veil" style:--c={RCOLOR[w.rarity]} onclick={() => (win = null)}>
    <div class="show r{w.rarity}" onclick={(e) => e.stopPropagation()}>
      <div class="rays" aria-hidden="true"></div>
      <div class="hero">{@render art(w)}</div>
      {#if win.isNew}<span class="new">{L('Neu', 'New')}</span>{/if}
      <p class="eyebrow">{L(...RNAME[w.rarity])}</p>
      <h2>{w.name}</h2>
      <p class="mono have">×{own(w.id)} · <CardIcon name="shard" size={13} /> {wvalue(w)}</p>
      <div class="acts">
        <button class="btn primary" disabled={wallet.balance < box.price} onclick={again}>{L('Noch eine', 'One more')} <span class="cprice">{fmt(box.price)}</span></button>
        <button class="btn" onclick={() => { win = null; tab = 'coll'; }}>{L('Zur Sammlung', 'To collection')}</button>
        <button class="btn ghost" onclick={() => (win = null)}>{L('Fertig', 'Done')}</button>
      </div>
    </div>
  </div>
{/if}

{#if pick}
  {@const w = pick}
  {@const n = own(w.id)}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="veil" style:--c={RCOLOR[w.rarity]} onclick={() => (pick = null)}>
    <div class="show" class:miss={!n} onclick={(e) => e.stopPropagation()}>
      <div class="hero">{@render art(w)}</div>
      <p class="eyebrow">{L(...RNAME[w.rarity])}</p>
      <h2>{n ? w.name : L('Noch nicht gefunden', 'Not found yet')}</h2>
      <p class="mono have">×{n}</p>
      <div class="acts">
        {#if n > 1}<button class="btn" disabled={busy} onclick={() => run(() => disenchantWeapon(w.id, 1))}>{L('Zerlegen', 'Break down')} <span class="cprice dust">+{wvalue(w)} <CardIcon name="shard" size={14} /></span></button>{/if}
        <button class="btn primary" disabled={busy || dust < wvalue(w) * 8} onclick={() => run(() => craftWeapon(w.id))}>{L('Herstellen', 'Craft')} <span class="cprice">{wvalue(w) * 8} <CardIcon name="shard" size={14} /></span></button>
        <button class="btn ghost" onclick={() => (pick = null)}>{L('Schliessen', 'Close')}</button>
      </div>
    </div>
  </div>
{/if}

<style>
  .pg { padding: 6px 0 0; --c-d: #a78bfa; }
  :global([data-theme='ivory']) .pg { --c-d: #6d4fd1; }
  .empty { margin-top: 18px; display: grid; justify-items: center; gap: 8px; color: var(--muted); text-align: center; }
  .btn { display: inline-flex; align-items: center; gap: 8px; }
  .dust { color: var(--c-d); }

  .crates { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 18px; }
  .crate { display: grid; gap: 6px; justify-items: start; padding: 10px 12px 12px; border-radius: 16px; border: 1px solid var(--line-2); background: var(--bg-2); color: var(--text); font: inherit; text-align: left; cursor: pointer; transition: transform .3s var(--spring-snappy), border-color .2s var(--ease-snap), background-color .2s var(--ease-snap); }
  .crate.on { border-color: var(--c); background: color-mix(in srgb, var(--c) 14%, var(--bg-2)); }
  .crate:active:not(:disabled) { transform: scale(.97); }
  .crate:disabled:not(.on) { opacity: .5; }
  .thumb { width: 100%; aspect-ratio: 8 / 3; border-radius: 10px; display: grid; place-items: center; background: linear-gradient(180deg, #1d1f2c, color-mix(in srgb, var(--c) 35%, #1d1f2c)); box-shadow: inset 0 -2px 0 var(--c); overflow: hidden; }
  .thumb img { width: 92%; height: 92%; object-fit: contain; transition: transform .5s var(--spring-snappy); }
  .cn { font-weight: 650; font-size: .9rem; display: flex; gap: 8px; align-items: baseline; }
  .cn small { color: var(--muted); font-size: .72rem; }
  @media (hover: hover) { .crate:hover:not(:disabled) { transform: translateY(-3px); } .crate:hover .thumb img { transform: scale(1.06) rotate(-2deg); } .tile:hover { transform: translateY(-4px); } }

  .stage { display: grid; gap: 14px; margin-top: 14px; padding: clamp(14px, 2.4vw, 24px); border-radius: 22px; background: radial-gradient(ellipse at 50% 0%, #22243a, #0e0f18 75%); color: #f4f2ee; }
  .window { position: relative; overflow: hidden; border-radius: 16px; background: #0b0c12; box-shadow: inset 0 0 0 1px rgba(255,255,255,.08); padding: 12px 0; }
  .strip { display: flex; gap: 8px; will-change: transform; transition: filter .4s var(--ease-snap); }
  .strip.fast { filter: blur(2px); }
  .item { flex: 0 0 132px; height: 132px; border-radius: 12px; display: grid; justify-items: center; align-content: center; gap: 6px; background: linear-gradient(180deg, #1d1f2c, color-mix(in srgb, var(--c) 28%, #1d1f2c)); box-shadow: inset 0 -4px 0 var(--c); }
  .item .pic { width: 100%; padding: 0 6px; aspect-ratio: 8 / 5; }
  .pic img { width: 100%; height: 100%; object-fit: contain; display: block; pointer-events: none; }
  .iname { font-size: .74rem; color: inherit; opacity: .78; text-align: center; }
  .item.won { animation: glow 1.2s var(--ease-snap) both; }
  @keyframes glow { 40% { box-shadow: inset 0 -132px 0 color-mix(in srgb, var(--c) 30%, transparent), 0 0 40px 6px var(--c); } 100% { box-shadow: inset 0 -4px 0 var(--c), 0 0 24px 2px var(--c); } }
  .marker { position: absolute; left: 50%; top: 0; bottom: 0; width: 3px; margin-left: -1.5px; background: #f2c046; box-shadow: 0 0 14px #f2c046; }
  .fade { position: absolute; top: 0; bottom: 0; width: 16%; pointer-events: none; }
  .fade.l { left: 0; background: linear-gradient(90deg, #0b0c12, transparent); }
  .fade.r { right: 0; background: linear-gradient(-90deg, #0b0c12, transparent); }
  .bar { display: flex; gap: 14px; align-items: center; flex-wrap: wrap; }
  .go { min-height: 52px; flex: 1 1 260px; justify-content: center; font-size: 1rem; }
  .switch { display: inline-flex; gap: 8px; align-items: center; font-size: .85rem; opacity: .8; }
  .odds { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: .78rem; color: rgba(255,255,255,.7); }
  .odds span { display: inline-flex; align-items: center; gap: 6px; }
  .odds i { width: 9px; height: 9px; border-radius: 3px; background: var(--c); }
  .odds b { color: #fff; font-weight: 600; }
  .pity { flex-basis: 100%; color: #f2c046; }

  .chead { margin-top: 26px; }
  .chead.set > .ico { color: var(--c); }
  .chead .sub { display: inline-flex; align-items: center; gap: 4px; }
  .grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 10px; }
  @media (max-width: 760px) { .grid { grid-template-columns: repeat(4, 1fr); } }
  .tile { position: relative; display: grid; justify-items: center; gap: 4px; padding: 10px 8px; border-radius: 14px; border: 0; color: var(--text); font: inherit; background: var(--bg-2); box-shadow: inset 0 0 0 1px var(--line), inset 0 -3px 0 var(--c); transition: transform .3s var(--spring-snappy); }
  button.tile { cursor: pointer; }
  button.tile:active { transform: scale(.97); }
  .tile .pic { width: 100%; aspect-ratio: 8 / 5; }
  .tile.miss .pic img { filter: brightness(0) contrast(.5); opacity: .28; }
  .tile.miss .iname { opacity: .45; }
  .meta { font-size: .68rem; color: var(--muted); }
  .qty { position: absolute; top: -6px; right: -6px; background: var(--accent); color: var(--accent-ink); font-size: .74rem; font-weight: 700; padding: 2px 8px; border-radius: 999px; }

  .head { margin-top: 18px; display: flex; gap: 20px; align-items: center; justify-content: space-between; flex-wrap: wrap; }
  .prog { flex: 1 1 240px; }
  .big-n { display: flex; align-items: baseline; gap: 8px; }
  .big-n b { font-size: clamp(2rem, 6vw, 2.7rem); line-height: 1; letter-spacing: -.03em; }
  .big-n span { color: var(--muted); }
  .pbar { height: 8px; border-radius: 999px; background: var(--bg-2); border: 1px solid var(--line); overflow: hidden; margin-top: 10px; }
  .pbar i { display: block; height: 100%; background: var(--accent); transform-origin: 0 50%; transition: transform .6s var(--spring-smooth); }
  .side { display: grid; gap: 10px; justify-items: end; }

  .veil { position: fixed; inset: 0; z-index: 200; display: grid; place-items: center; padding: 16px; background: radial-gradient(circle at 50% 42%, color-mix(in srgb, var(--c) 26%, rgba(6,7,12,.9)), rgba(6,7,12,.94) 60%); backdrop-filter: blur(8px); animation: fade .25s var(--ease-snap) both; }
  @keyframes fade { from { opacity: 0; } }
  .show { position: relative; display: grid; justify-items: center; gap: 6px; color: #f4f2ee; text-align: center; width: min(520px, 100%); }
  .hero { position: relative; width: min(420px, 86vw); aspect-ratio: 8 / 5; animation: land .7s var(--spring-snappy) both; filter: drop-shadow(0 18px 40px color-mix(in srgb, var(--c) 60%, transparent)); }
  .hero img { width: 100%; height: 100%; object-fit: contain; }
  .show.miss .hero img { filter: brightness(0); opacity: .35; }
  @keyframes land { from { opacity: 0; transform: scale(.55) rotate(-8deg); } }
  .rays { position: absolute; left: 50%; top: 30%; width: 640px; height: 640px; margin: -320px 0 0 -320px; border-radius: 50%; pointer-events: none; opacity: 0; background: repeating-conic-gradient(from 0deg, color-mix(in srgb, var(--c) 40%, transparent) 0 6deg, transparent 6deg 22deg); mask: radial-gradient(circle, #000 10%, transparent 65%); animation: spin 14s linear infinite, fade .8s .2s var(--ease-snap) reverse forwards; }
  .show.r0 .rays, .show.r1 .rays { display: none; }
  .show.r4 .rays { background: repeating-conic-gradient(from 0deg, color-mix(in srgb, var(--c) 60%, transparent) 0 5deg, transparent 5deg 15deg); }
  @keyframes spin { to { rotate: 360deg; } }
  .show .eyebrow { margin: 6px 0 0; color: var(--c); font-weight: 700; letter-spacing: .12em; text-transform: uppercase; font-size: .78rem; animation: up .5s .15s var(--spring-snappy) both; }
  .show h2 { margin: 0; font-size: clamp(1.6rem, 5vw, 2.3rem); letter-spacing: -.02em; animation: up .5s .22s var(--spring-snappy) both; }
  .show .have { margin: 0; opacity: .7; display: inline-flex; align-items: center; gap: 6px; animation: up .5s .28s var(--spring-snappy) both; }
  @keyframes up { from { opacity: 0; transform: translateY(10px); } }
  .new { position: absolute; top: 4px; right: 8%; padding: 4px 12px; border-radius: 999px; background: #f2c046; color: #1a1400; font-weight: 800; font-size: .8rem; letter-spacing: .06em; text-transform: uppercase; animation: pop .5s .35s var(--spring-snappy) both; }
  @keyframes pop { from { opacity: 0; transform: scale(.4); } }
  .acts { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; margin-top: 14px; animation: up .5s .34s var(--spring-snappy) both; }

  @media (max-width: 560px) {
    .crates { gap: 6px; }
    .crate { padding: 7px; }
    .cn { font-size: .76rem; flex-direction: column; gap: 0; }
    .crate .cprice { font-size: .76rem; }
    .item { flex-basis: 132px; }
    .grid { grid-template-columns: repeat(3, 1fr); gap: 8px; }
    .side { justify-items: stretch; width: 100%; }
    .acts .btn { flex: 1 1 40%; justify-content: center; }
  }
  @media (prefers-reduced-motion: reduce) {
    .crate, .tile, .thumb img { transition: none; }
    .hero, .show .eyebrow, .show h2, .show .have, .new, .acts { animation: fade .25s both; }
    .rays { display: none; }
  }
</style>
