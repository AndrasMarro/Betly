<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import { settings, wallet, fmt } from '../lib/state.svelte';
  import { account } from '../lib/account.svelte';
  import { supplies } from '../lib/market.svelte';
  import { collection } from '../lib/cards.svelte';
  import { WEAPONS, WCASES, WODDS, WPITY, RCOLOR, RNAME, wvalue, armory, loadArmory, buyKey, openCase, disenchantWeapon, craftWeapon, type Weapon } from '../lib/weapons.svelte';
  import { sfx, reveal, sampler } from '../lib/sfx';
  import caseUrl from '../assets/case-open.mp3';
  import GeoOdds from '../components/GeoOdds.svelte';
  import CardIcon from '../components/CardIcon.svelte';
  import CrateOpening from '../components/CrateOpening.svelte';
  import WeaponDisenchantPanel from '../components/WeaponDisenchantPanel.svelte';

  let { page = 'armory' }: { page?: string } = $props();
  const slug = (g: Record<string, unknown>) => Object.fromEntries(Object.entries(g).map(([k, v]) => [k.split('/').pop()!.replace('.webp', ''), v as string]));
  const ART = slug(import.meta.glob('../assets/cases/*.webp', { eager: true, import: 'default' }));
  const CRATE = slug(import.meta.glob('../assets/crates/*.webp', { eager: true, import: 'default' }));
  const rec = sampler(caseUrl, 0.9);
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = (ms: number) => new Promise((r) => setTimeout(r, reduce() ? Math.min(ms, 150) : ms));

  let ci = $state(0);
  const box = $derived(WCASES[ci]);
  const pool = $derived(WEAPONS.filter((w) => w.set === box.id));
  const own = (id: string) => armory.qty[id] ?? 0;
  const keys = (id: string) => armory.keys[id] ?? 0;
  const dust = $derived(supplies.v?.dust ?? collection.dust);

  // the server keeps no opening history, so openings and golds are counted here per crate from now on
  const SKEY = 'betly:armory-stats';
  let stats = $state<Record<string, { opened: number; golds: number }>>({});
  try { Object.assign(stats, JSON.parse(localStorage.getItem(SKEY) || '{}')); } catch {}
  $effect(() => { try { localStorage.setItem(SKEY, JSON.stringify(stats)); } catch {} });
  const atLeast = (n: number) => 1 - (1 - WODDS[4]) ** n;
  const st = $derived(stats[box.id] ?? { opened: 0, golds: 0 });

  $effect(() => { if (account.user) loadArmory().catch(() => {}); });
  $effect(() => { if (page === 'armory') rec.preload(); });

  // ---- flow: pick a crate -> buy a key -> unlock (shake, lid, reel, reveal) ----
  let phase = $state<'idle' | 'unlock' | 'spin'>('idle');
  let busy = $state(false);
  const ITEM = 132, GAP = 8, STEP = ITEM + GAP, WIN_AT = 44;
  const roll = (): Weapon => {
    const u = Math.random();
    let acc = 0, t = 0;
    for (; t < 4; t++) if ((acc += WODDS[t]) > u) break;
    const p = pool.filter((w) => w.rarity === t);
    return p[Math.floor(Math.random() * p.length)];
  };
  let reel = $state<Weapon[]>([]);
  let offset = $state(0);
  let quick = $state(false);
  let fast = $state(false);
  let glow = $state('#888');
  let win = $state<{ w: Weapon; isNew: boolean } | null>(null);
  let viewport = $state<HTMLDivElement>();
  let raf = 0, alive = true;
  let flying = $state(false); // key flies into the chosen crate after a purchase
  let flyT: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => { alive = false; cancelAnimationFrame(raf); clearTimeout(flyT); });

  function pick(i: number, el?: HTMLElement) {
    const row = el?.parentElement; // scroll only the shelf, never the bench around it
    if (row && row.scrollWidth > row.clientWidth) row.scrollTo({ left: el!.offsetLeft - (row.clientWidth - el!.offsetWidth) / 2, behavior: reduce() ? 'auto' : 'smooth' });
    if (phase !== 'idle' || ci === i) return;
    ci = i; sfx('click');
  }
  // swiping the phone shelf picks the crate that lands in the middle
  function snapPick(e: Event) {
    const row = e.currentTarget as HTMLElement, mid = row.getBoundingClientRect().left + row.clientWidth / 2;
    const kids = [...row.children] as HTMLElement[];
    const i = kids.reduce((b, k, j) => (Math.abs(k.getBoundingClientRect().left + k.offsetWidth / 2 - mid) < Math.abs(kids[b].getBoundingClientRect().left + kids[b].offsetWidth / 2 - mid) ? j : b), 0);
    if (row.scrollWidth > row.clientWidth + 4) pick(i);
  }
  async function getKey() {
    if (busy || phase !== 'idle') return;
    busy = true;
    try {
      await buyKey(box.id); sfx('chip');
      if (alive && !reduce()) { flying = true; clearTimeout(flyT); flyT = setTimeout(() => (flying = false), 1000); }
    } catch { /* shown */ }
    if (alive) busy = false;
  }
  let seq = 0, lidWait: (() => void) | null = null;
  async function unlock() {
    if (phase !== 'idle' || busy || !keys(box.id)) return;
    win = null; phase = 'unlock';
    rec.play(0.15, 1.35, 0.8);
    const my = ++seq;
    const p = openCase(box.id); // result is fetched right away, the overlay only shows it
    p.catch(() => { if (alive && my === seq) { phase = 'idle'; lidWait?.(); } });
    await new Promise<void>((r) => (lidWait = r)); // until the lid is fully open
    lidWait = null;
    if (!alive || phase !== 'unlock') return;
    const [res] = await Promise.allSettled([p]);
    if (!alive) return;
    if (res.status === 'rejected') { phase = 'idle'; return; }
    const r = res.value;
    await wait(quick ? 100 : 260);
    if (!alive) return;
    const prize = WEAPONS.find((w) => w.id === r.weapon)!;
    const sc = (stats[prize.set] ??= { opened: 0, golds: 0 });
    sc.opened++; if (prize.rarity === 4) sc.golds++;
    reel = Array.from({ length: WIN_AT + 16 }, (_, i) => (i === WIN_AT ? prize : roll()));
    offset = 0; phase = 'spin';
    await tick();
    const center = (viewport?.clientWidth ?? 600) / 2;
    const target = WIN_AT * STEP + ITEM / 2 - center + (Math.random() - 0.5) * ITEM * 0.7;
    const still = reduce();
    const dur = still ? 300 : quick ? 1600 : 6400;
    const acc = still || quick ? 0 : 500; // soft start: ease-in for 0.5 s, then a long run-out
    const over = 0; // no overshoot: the reel runs out and stops on the prize
    const t0 = performance.now();
    let last = -1;
    await new Promise<void>((done) => {
      const frame = (now: number) => {
        const k = Math.min(1, (now - t0) / dur);
        const t = now - t0, n = still ? 3 : 4, T = dur - acc;
        const v = (target + over) / (acc / 2 + T / n); // px/ms at the end of the ease-in
        offset = t < acc ? (v * t * t) / (2 * acc) : (acc ? (v * acc) / 2 : 0) + ((v * T) / n) * (1 - Math.pow(1 - (t - acc) / T, n));
        if (k >= 1) offset = target + over;
        fast = k < 0.2;
        const idx = Math.floor((offset + center) / STEP);
        if (idx !== last) { last = idx; rec.play(6.195, 0.07, 1.3); glow = RCOLOR[reel[Math.min(idx, reel.length - 1)]?.rarity ?? 0]; }
        if (k < 1 && alive) raf = requestAnimationFrame(frame); else done();
      };
      raf = requestAnimationFrame(frame);
    });
    if (!alive) return;
    glow = RCOLOR[prize.rarity];
    await wait(quick ? 100 : 700);
    rec.play(7.58, undefined, prize.rarity >= 2 ? 0.8 : 0.55);
    if (prize.rarity >= 1) reveal(prize.rarity);
    win = { w: prize, isNew: r.isNew };
  }
  function done() { win = null; phase = 'idle'; }
  async function again() {
    done();
    if (!keys(box.id)) await getKey();
    if (keys(box.id)) unlock();
  }
  const gotBox = $derived(pool.filter((w) => own(w.id) > 0).length);
  const ready = $derived(phase === 'idle' && keys(box.id) > 0);
  const step = $derived(phase !== 'idle' ? 3 : keys(box.id) ? 3 : 2);

  // ---- arsenal (collection) ----
  let sel = $state<Weapon | null>(null);
  let panel = $state(false);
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
    if (e.key !== 'Escape') return;
    sel = null;
    if (win) done();
  }
</script>

<svelte:window onkeydown={key} />

{#snippet art(w: Weapon)}<img src={ART[w.id]} alt="" draggable="false" oncontextmenu={(e) => e.preventDefault()} />{/snippet}

<section class="pg">
  {#if !account.user}
    <div class="cpanel empty rise"><CardIcon name="lock" size={28} /><p>{L('Melde dich an, um Waffen-Kisten zu öffnen und zu sammeln.', 'Sign in to open and collect weapon crates.')}</p></div>
  {:else if page === 'armory'}
    <!-- the workbench: three crates, the chosen one in the light -->
    <div class="bench rise" style:--c={box.color} class:busy={phase !== 'idle'}>
      <div class="glow" aria-hidden="true"></div>
      <div class="row" role="radiogroup" aria-label={L('Kiste wählen', 'Choose a crate')} onscrollend={snapPick}>
        {#each WCASES as c, i (c.id)}
          {@const got = WEAPONS.filter((w) => w.set === c.id && own(w.id) > 0).length}
          <button class="crate" class:on={ci === i} class:ready={ci === i && ready} style:--c={c.color} role="radio" aria-checked={ci === i} disabled={phase !== 'idle' && ci !== i} onclick={(e) => pick(i, e.currentTarget)}>
            <span class="img">
              <img class="cl" src={CRATE[c.id + '-closed']} alt="" draggable="false" oncontextmenu={(e) => e.preventDefault()} />
              {#if ci === i && ready}<span class="latch" aria-hidden="true"><CardIcon name="key" size={22} /></span>{/if}
            </span>
            <span class="plate">
              <b>{L(c.name[0], c.name[1])}</b>
              <small class="mono">{got}/12 · <span class="chip" data-v="1000" style="--size:13px"></span>{fmt(c.price)}{#if keys(c.id)} · <CardIcon name="key" size={12} />×{keys(c.id)}{/if}</small>
            </span>
          </button>
        {/each}
      </div>

      {#if flying}<span class="keyfly" aria-hidden="true"><CardIcon name="key" size={44} /></span>{/if}

      <div class="deck">
        <div class="info">
          <div class="collect"><span>{L('Gesammelt', 'Collected')}</span><b class="mono">{gotBox}/{pool.length}</b></div>
          <div class="pbar" role="progressbar" aria-valuemin="0" aria-valuemax={pool.length} aria-valuenow={gotBox}><i style:transform="scaleX({gotBox / pool.length})"></i></div>
          <div class="rstrip" role="img" aria-label={L('Chancen nach Seltenheit', 'Odds by rarity')}>{#each WODDS as p, t}<i style:--c={RCOLOR[t]} style:flex-grow={p} title="{L(...RNAME[t])} {p * 100} %"></i>{/each}</div>
          <div class="rleg">{#each WODDS as p, t}<span style:--c={RCOLOR[t]}><i></i>{L(...RNAME[t])} <b class="mono">{p * 100} %</b></span>{/each}</div>
        </div>
        <ol class="steps" aria-label={L('Ablauf', 'Steps')}>
          <li class="ok"><span>1</span>{L('Kiste', 'Crate')}</li>
          <li class:now={step === 2} class:ok={step > 2}><span>2</span>{L('Schlüssel', 'Key')}</li>
          <li class:now={step === 3}><span>3</span>{L('Öffnen', 'Open')}</li>
        </ol>
        <div class="acts">
          {#if keys(box.id) || phase !== 'idle'}
            <button class="btn primary go big" disabled={phase !== 'idle'} onclick={unlock}><CardIcon name="key" size={20} />{phase === 'idle' ? L('Kiste öffnen', 'Open crate') : L('Öffnet …', 'Opening …')}{#if phase === 'idle'} <span class="kc mono">{L('Schlüssel', 'Keys')} ×{keys(box.id)}</span>{/if}</button>
            <button class="btn more" disabled={busy || phase !== 'idle' || wallet.balance < box.price} onclick={getKey} title={L('Weiteren Schlüssel kaufen', 'Buy another key')}>+<span class="cprice"><CardIcon name="key" size={14} /><span class="chip" data-v="1000" style="--size:16px"></span>{fmt(box.price)}</span></button>
          {:else}
            <button class="btn primary go big buy" disabled={busy || wallet.balance < box.price} onclick={getKey}><CardIcon name="key" size={20} />{L('Schlüssel kaufen', 'Buy key')} · <span class="cprice mono"><span class="chip" data-v="1000" style="--size:16px"></span>{fmt(box.price)}</span></button>
          {/if}
        </div>
        <p class="tip">{#if phase !== 'idle'}{L('Die Kiste wird geöffnet …', 'Opening the crate …')}{:else if keys(box.id)}{L('Der Schlüssel steckt. Öffne die Kiste und finde eine Waffe.', 'The key is in. Open the crate to find a weapon.')}{:else}{L('Schritt 2: Kaufe einen Schlüssel, er passt nur zu dieser Kiste.', 'Step 2: buy a key, it only fits this crate.')}{/if}</p>
        <div class="speed"><span id="spd">{L('Animation', 'Animation')}</span>
          <div class="ui-seg" role="group" aria-labelledby="spd">
            <button class:on={!quick} aria-pressed={!quick} disabled={phase !== 'idle'} onclick={() => (quick = false)}>{L('Normal', 'Normal')}</button>
            <button class:on={quick} aria-pressed={quick} disabled={phase !== 'idle'} onclick={() => (quick = true)}>{L('Schnell', 'Quick')}</button>
          </div>
        </div>
        {#if phase === 'idle' && !keys(box.id) && wallet.balance < box.price}<p class="hint">{L('Nicht genug Credits für einen Schlüssel.', 'Not enough credits for a key.')}</p>{/if}
      </div>
    </div>

    <details class="oddsd">
      <summary><CardIcon name="spark" size={15} />{L('Mögliche Waffen und Chancen', 'Possible weapons and odds')}<span class="chev" aria-hidden="true"></span></summary>
      <div class="odds">
        {#each WODDS as p, t}<span style:--c={RCOLOR[t]}><i></i>{L(...RNAME[t])} <b class="mono">{p * 100} %</b></span>{/each}
        <span class="pity"><CardIcon name="spark" size={14} /> {L(`Spätestens jede ${WPITY + 1}. Kiste derselben Art ist episch oder besser.`, `At least every ${WPITY + 1}th crate of a kind is epic or better.`)}</span>
      </div>
      <div class="grid">
        {#each [...pool].reverse() as w (w.id)}
          <div class="tile" class:miss={!own(w.id)} style:--c={RCOLOR[w.rarity]}>
            <span class="pic">{@render art(w)}</span>
            <span class="iname">{w.name}</span>
            <span class="mono meta">{(WODDS[w.rarity] / pool.filter((x) => x.rarity === w.rarity).length * 100).toFixed(w.rarity >= 3 ? 2 : 1)} % · <CardIcon name="shard" size={11} />{wvalue(w)}</span>
          </div>
        {/each}
      </div>
    </details>

    <GeoOdds p={WODDS[4]} opened={st.opened} hits={st.golds} spent={st.opened * box.price}
      text={L(`Jede Kiste ist ein unabhängiger Versuch. Auch nach 385 Öffnungen hast du nur rund ${(atLeast(385) * 100).toFixed(0)} % Chance auf mindestens eine legendäre Waffe, nicht 100 %.`, `Every crate is an independent trial. Even after 385 openings you only have about a ${(atLeast(385) * 100).toFixed(0)} % chance of at least one legendary weapon, not 100 %.`)} />
  {:else}
    <div class="cpanel head rise">
      <div class="prog">
        <div class="big-n mono"><b>{have}</b><span>/ {WEAPONS.length}</span></div>
        <div class="pbar"><i style:transform="scaleX({have / WEAPONS.length})"></i></div>
      </div>
      <div class="side">
        <span class="cprice dust"><CardIcon name="shard" size={18} /> {dust}</span>
        <button class="btn" disabled={busy || dupes === 0} onclick={() => (panel = true)}>
          <CardIcon name="shard" size={16} /> {L(`Dubletten zerlegen (${dupes})`, `Break down duplicates (${dupes})`)}
          {#if dupes}<span class="cprice dust">+{dupeDust}</span>{/if}
        </button>
      </div>
    </div>
    {#each WCASES as c, s (c.id)}
      {@const list = WEAPONS.filter((w) => w.set === c.id)}
      <h3 class="chead set" style:--c={c.color}><span class="ico"><img src={CRATE[c.id + '-closed']} alt="" draggable="false" /></span>{L(c.name[0], c.name[1])}<span class="sub mono">{list.filter((w) => own(w.id)).length}/{list.length}</span></h3>
      <div class="grid">
        {#each list as w, i (w.id)}
          <button class="tile rise" class:miss={!own(w.id)} style:--i={Math.min(i + s * 2, 10)} style:--c={RCOLOR[w.rarity]} onclick={() => (sel = w)} aria-label={own(w.id) ? w.name : L('Fehlende Waffe', 'Missing weapon')}>
            <span class="pic">{@render art(w)}</span>
            <span class="iname">{own(w.id) ? w.name : '???'}</span>
            {#if own(w.id) > 1}<span class="qty">×{own(w.id)}</span>{/if}
          </button>
        {/each}
      </div>
    {/each}
  {/if}
</section>

{#snippet stage()}
  {#if win}
    {@const w = win.w}
    <div class="show r{w.rarity}" style:--c={RCOLOR[w.rarity]}>
      <div class="rays" aria-hidden="true"></div>
      <div class="hero">{@render art(w)}</div>
      {#if win.isNew}<span class="new">{L('Neu', 'New')}</span>{/if}
      <p class="eyebrow">{L(...RNAME[w.rarity])}</p>
      <h2>{w.name}</h2>
      <p class="mono have">×{own(w.id)} · <CardIcon name="shard" size={13} /> {wvalue(w)}</p>
      <div class="acts">
        <button class="btn primary" disabled={!keys(box.id) && wallet.balance < box.price} onclick={again}>
          {#if keys(box.id)}<CardIcon name="key" size={16} />{L(`Nächste aufschliessen (×${keys(box.id)})`, `Unlock next (×${keys(box.id)})`)}{:else}{L('Schlüssel kaufen und öffnen', 'Buy key and open')} <span class="cprice"><span class="chip" data-v="1000" style="--size:16px"></span>{fmt(box.price)}</span>{/if}
        </button>
        <a class="btn" href="#/arsenal" onclick={done}>{L('Zum Arsenal', 'To arsenal')}</a>
        <button class="btn ghost" onclick={done}>{L('Fertig', 'Done')}</button>
      </div>
    </div>
  {:else if phase === 'spin'}
    <div class="window" bind:this={viewport} style:--g={glow}>
      <div class="spot" aria-hidden="true"></div>
      <div class="strip" class:fast style="transform: translate3d({-offset}px, 0, 0)">
        {#each reel as w}
          <div class="item" style:--c={RCOLOR[w.rarity]}>
            <span class="pic">{@render art(w)}</span>
            <span class="iname">{w.name}</span>
          </div>
        {/each}
      </div>
      <div class="marker" aria-hidden="true"></div>
      <div class="fade l"></div><div class="fade r"></div>
    </div>
  {/if}
{/snippet}

{#if phase !== 'idle'}
  <CrateOpening id={box.id} color={box.color} show={phase === 'unlock'} onopened={() => lidWait?.()}>{@render stage()}</CrateOpening>
{/if}

{#if panel}<WeaponDisenchantPanel art={ART} onclose={() => (panel = false)} />{/if}

{#if sel}
  {@const w = sel}
  {@const n = own(w.id)}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="veil" style:--c={RCOLOR[w.rarity]} onclick={() => (sel = null)}>
    <div class="show" class:miss={!n} onclick={(e) => e.stopPropagation()}>
      <div class="hero">{@render art(w)}</div>
      <p class="eyebrow">{L(...RNAME[w.rarity])}</p>
      <h2>{n ? w.name : L('Noch nicht gefunden', 'Not found yet')}</h2>
      <p class="mono have">×{n}</p>
      <div class="acts">
        {#if n > 1}<button class="btn" disabled={busy} onclick={() => run(() => disenchantWeapon(w.id, 1))}>{L('Zerlegen', 'Break down')} <span class="cprice dust">+{wvalue(w)} <CardIcon name="shard" size={14} /></span></button>{/if}
        <button class="btn primary" disabled={busy || dust < wvalue(w) * 8} onclick={() => run(() => craftWeapon(w.id))}>{L('Herstellen', 'Craft')} <span class="cprice">{wvalue(w) * 8} <CardIcon name="shard" size={14} /></span></button>
        <button class="btn ghost" onclick={() => (sel = null)}>{L('Schliessen', 'Close')}</button>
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
  .hint { margin: 8px 0 0; color: rgba(255,255,255,.6); font-size: .82rem; }

  /* workbench */
  .bench { position: relative; margin-top: 18px; padding: clamp(14px, 2.4vw, 26px); border-radius: 24px; overflow: hidden; color: #f4f2ee;
    background: radial-gradient(ellipse at 50% 38%, color-mix(in srgb, var(--c) 20%, #161924) 0%, #0d0f16 72%); box-shadow: inset 0 0 0 1px rgba(255,255,255,.06), 0 30px 60px -34px rgba(0,0,0,.7); }
  .glow { position: absolute; left: 50%; top: 0; width: 120%; height: 80%; translate: -50% -10%; pointer-events: none; background: radial-gradient(ellipse at 50% 50%, color-mix(in srgb, var(--c) 30%, transparent), transparent 60%); transition: background .6s var(--ease-snap); }
  .row { position: relative; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; align-items: end; }
  .crate { position: relative; display: grid; justify-items: center; gap: 4px; padding: 0; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; opacity: .5; filter: saturate(.55) brightness(.8); transform: scale(.86); transform-origin: 50% 90%; transition: transform .6s var(--spring-snappy), opacity .4s var(--ease-snap), filter .4s var(--ease-snap); }
  .crate.on { opacity: 1; filter: none; transform: scale(1.06); z-index: 1; }
  .crate:disabled { cursor: default; }
  .img { position: relative; width: 100%; aspect-ratio: 3 / 2; }
  .pg img { -webkit-user-drag: none; user-select: none; }
  .img img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; pointer-events: none; transition: opacity .35s var(--ease-snap), transform .5s var(--spring-snappy); }
  .plate { display: grid; justify-items: center; gap: 1px; padding: 5px 12px 6px; border-radius: 10px; background: rgba(10,11,16,.6); border: 1px solid rgba(255,255,255,.08); text-align: center; }
  .crate.on .plate { border-color: color-mix(in srgb, var(--c) 60%, transparent); }
  .plate b { font-size: .92rem; letter-spacing: -.01em; }
  .plate small { display: inline-flex; align-items: center; gap: 3px; font-size: .72rem; opacity: .75; }
  @media (hover: hover) { .crate:not(.on):not(:disabled):hover { opacity: .8; filter: saturate(.85); transform: scale(.9) translateY(-4px); } .crate.on:not(:disabled):hover .cl { transform: translateY(-4px); } }

  .window { position: relative; width: 100%; overflow: hidden; border-radius: 16px; background: #0b0c12; box-shadow: inset 0 0 0 1px rgba(255,255,255,.08); padding: 12px 0; animation: drop .5s var(--spring-snappy) both; }
  @keyframes drop { from { opacity: 0; transform: translateY(-10px) scale(.98); } }
  .strip { display: flex; gap: 8px; will-change: transform; transition: filter .4s var(--ease-snap); }
  .strip.fast { filter: blur(2px); }
  .item { flex: 0 0 132px; height: 132px; border-radius: 12px; display: grid; justify-items: center; align-content: center; gap: 6px; background: linear-gradient(180deg, #1d1f2c, color-mix(in srgb, var(--c) 28%, #1d1f2c)); box-shadow: inset 0 -4px 0 var(--c); }
  .item .pic { width: 100%; padding: 0 6px; aspect-ratio: 8 / 5; }
  .pic img { width: 100%; height: 100%; object-fit: contain; display: block; pointer-events: none; }
  .iname { font-size: .74rem; opacity: .78; text-align: center; }
  .marker { position: absolute; left: 50%; top: 0; bottom: 0; width: 3px; margin-left: -1.5px; background: #f2c046; box-shadow: 0 0 14px #f2c046; }
  .spot { position: absolute; inset: 0; pointer-events: none; background: radial-gradient(ellipse 28% 90% at 50% 50%, color-mix(in srgb, var(--g) 38%, transparent), transparent 75%); transition: background .3s linear; }
  .fade { position: absolute; top: 0; bottom: 0; width: 16%; pointer-events: none; }
  .fade.l { left: 0; background: linear-gradient(90deg, #0b0c12, transparent); }
  .fade.r { right: 0; background: linear-gradient(-90deg, #0b0c12, transparent); }

  .deck { position: relative; margin-top: 16px; display: grid; gap: 12px; }
  .steps { display: flex; justify-content: center; gap: 6px; margin: 0; padding: 0; list-style: none; font-size: .78rem; color: rgba(255,255,255,.5); }
  .steps li { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px 4px 4px; border-radius: 999px; background: rgba(255,255,255,.04); transition: color .3s var(--ease-snap), background-color .3s var(--ease-snap); }
  .steps li + li::before { content: ''; width: 14px; height: 1px; background: currentColor; opacity: .4; margin: 0 4px 0 -2px; order: -1; }
  .steps span { width: 20px; height: 20px; border-radius: 50%; display: grid; place-items: center; font-weight: 700; font-size: .7rem; background: rgba(255,255,255,.08); }
  .steps .ok { color: rgba(255,255,255,.75); }
  .steps .ok span { background: #34c77b; color: #06150d; }
  .steps .now { color: #fff; background: color-mix(in srgb, var(--c) 22%, transparent); }
  .steps .now span { background: var(--c); color: #111; }
  .acts { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
  .go { min-height: 48px; flex: 0 1 auto; justify-content: center; font-size: .98rem; padding-inline: 20px; border-radius: 999px; }
  .buy { gap: 10px; }
  .buy .cprice { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px 3px 6px; border-radius: 999px; background: rgba(0,0,0,.2); font-size: .86rem; }
  .acts { justify-content: center; }
  .kc { padding: 2px 8px; border-radius: 999px; background: rgba(0,0,0,.2); font-size: .8rem; }
  .more { min-height: 48px; border-radius: 999px; }
  .big { min-height: 56px; font-size: 1.1rem; font-weight: 800; padding-inline: 28px; }
  .tip { margin: 0; text-align: center; font-size: .84rem; color: rgba(255,255,255,.7); }
  .speed { display: flex; gap: 10px; align-items: center; justify-content: center; font-size: .82rem; color: rgba(255,255,255,.7); }
  .speed .ui-seg > button { min-height: 30px; padding-inline: 12px; font-size: .8rem; }
  .speed .ui-seg > button:disabled { cursor: default; opacity: .6; }
  .info { display: grid; gap: 6px; max-width: 460px; width: 100%; margin-inline: auto; }
  .collect { display: flex; justify-content: space-between; font-size: .84rem; color: rgba(255,255,255,.75); }
  .collect b { color: #fff; }
  .deck .pbar { margin: 0; background: rgba(255,255,255,.08); border-color: rgba(255,255,255,.1); }
  .deck .pbar i { background: var(--c); }
  .rstrip { display: flex; gap: 2px; height: 8px; border-radius: 99px; overflow: hidden; }
  .rstrip i { flex-basis: 0; min-width: 3px; background: var(--c); }
  .rleg { display: flex; flex-wrap: wrap; gap: 2px 12px; justify-content: center; font-size: .72rem; color: rgba(255,255,255,.65); }
  .rleg span { display: inline-flex; align-items: center; gap: 5px; }
  .rleg i { width: 8px; height: 8px; border-radius: 3px; background: var(--c); }
  .rleg b { color: #fff; font-weight: 600; }
  /* ready crate: key latched, gentle wobble and glow */
  .crate.ready .img { animation: wobble 2.4s var(--ease-snap) infinite; filter: drop-shadow(0 0 18px color-mix(in srgb, var(--c) 70%, transparent)); }
  @keyframes wobble { 0%, 60%, 100% { transform: none; } 66% { transform: rotate(-1.8deg); } 74% { transform: rotate(1.6deg); } 82% { transform: rotate(-1deg); } 90% { transform: rotate(.6deg); } }
  .latch { position: absolute; left: 50%; bottom: 14%; translate: -50% 0; display: grid; place-items: center; width: 38px; height: 38px; border-radius: 50%; background: #f2c046; color: #1a1400; box-shadow: 0 0 16px #f2c046aa; animation: snapin .5s var(--spring-snappy) both; }
  @keyframes snapin { from { opacity: 0; transform: scale(2.2) rotate(-40deg); } }
  .keyfly { position: absolute; left: 50%; top: 40%; z-index: 4; margin: -22px 0 0 -22px; color: #f2c046; pointer-events: none; filter: drop-shadow(0 0 10px #f2c046); animation: fly 1s var(--ease-snap) both; }
  @keyframes fly { 0% { transform: translateY(150px) scale(1.5) rotate(-30deg); opacity: 0; } 15% { opacity: 1; } 75% { transform: translateY(40px) scale(.9) rotate(0deg); opacity: 1; } 100% { transform: translateY(40px) scale(.5) rotate(0deg); opacity: 0; } }

  .oddsd { margin-top: 14px; border: 1px solid var(--line); border-radius: 16px; padding: 0 14px; background: var(--surface); }
  .oddsd summary { display: flex; align-items: center; gap: 8px; cursor: pointer; list-style: none; padding: 13px 2px; font-size: .86rem; font-weight: 600; color: var(--muted); }
  .oddsd summary::-webkit-details-marker { display: none; }
  .chev { margin-left: auto; width: 8px; height: 8px; border-right: 2px solid currentColor; border-bottom: 2px solid currentColor; transform: rotate(45deg); transition: transform .3s var(--spring-snappy); }
  .oddsd[open] .chev { transform: rotate(-135deg); }
  .oddsd[open] > :not(summary) { animation: fadeup .3s var(--ease-snap) both; }
  .oddsd .grid { margin: 14px 0 16px; }
  @keyframes fadeup { from { opacity: 0; transform: translateY(4px); } }
  @media (hover: hover) { .oddsd summary:hover { color: var(--text); } }
  .odds { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: .8rem; color: var(--muted); }
  .odds span { display: inline-flex; align-items: center; gap: 6px; }
  .odds i { width: 9px; height: 9px; border-radius: 3px; background: var(--c); }
  .odds b { color: var(--text); font-weight: 600; }
  .pity { flex-basis: 100%; color: var(--accent); }

  .chead { margin-top: 26px; }
  .chead.set > .ico { overflow: hidden; padding: 2px; }
  .chead.set > .ico img { width: 100%; height: 100%; object-fit: contain; }
  .grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 10px; }
  @media (max-width: 760px) { .grid { grid-template-columns: repeat(4, 1fr); } }
  .tile { position: relative; display: grid; justify-items: center; gap: 4px; padding: 10px 8px; border-radius: 14px; border: 0; color: var(--text); font: inherit; background: var(--bg-2); box-shadow: inset 0 0 0 1px var(--line), inset 0 -3px 0 var(--c); transition: transform .3s var(--spring-snappy); }
  button.tile { cursor: pointer; }
  button.tile:active { transform: scale(.97); }
  .tile .pic { width: 100%; aspect-ratio: 8 / 5; }
  .tile.miss .pic img { filter: brightness(0) contrast(.5); opacity: .28; }
  .tile.miss .iname { opacity: .45; }
  .meta { display: inline-flex; align-items: center; gap: 3px; font-size: .68rem; color: var(--muted); }
  .qty { position: absolute; top: -6px; right: -6px; background: var(--accent); color: var(--accent-ink); font-size: .74rem; font-weight: 700; padding: 2px 8px; border-radius: 999px; }
  @media (hover: hover) { button.tile:hover { transform: translateY(-4px); } }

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
  .show { position: relative; display: grid; justify-items: center; gap: 6px; color: #f4f2ee; text-align: center; width: min(560px, 100%); }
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
  .show .acts { justify-content: center; margin-top: 14px; animation: up .5s .34s var(--spring-snappy) both; }
  .show .acts .btn { text-decoration: none; }

  @media (max-width: 560px) {
    /* phones: a swipeable shelf, the chosen crate large in the middle */
    .row { display: flex; gap: 0; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; margin-inline: -14px; padding-inline: 14%; }
    .row::-webkit-scrollbar { display: none; }
    .crate { flex: 0 0 72%; scroll-snap-align: center; }
    .plate { padding: 4px 6px; }
    .plate b { font-size: .74rem; }
    .plate small { font-size: .64rem; }
    .steps li { padding-right: 6px; font-size: .7rem; }
    .big { width: 100%; padding-inline: 14px; }
    .steps li + li::before { width: 6px; }
    .item { flex-basis: 132px; }
    .grid { grid-template-columns: repeat(3, 1fr); gap: 8px; }
    .side { justify-items: stretch; width: 100%; }
    .show .acts .btn { flex: 1 1 40%; justify-content: center; }
  }
  @media (prefers-reduced-motion: reduce) {
    .crate, .tile, .img img { transition: opacity .2s; }
    .crate.ready .img, .latch, .keyfly { animation: none; }
    .hero, .show .eyebrow, .show h2, .show .have, .new, .show .acts, .window { animation: fade .25s both; }
    .rays { display: none; }
  }
</style>
