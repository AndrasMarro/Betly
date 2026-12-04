<script lang="ts">
  import { untrack } from 'svelte';
  import { settings } from '../lib/state.svelte';
  import { account, saveShowcase } from '../lib/account.svelte';
  import { ALL_CARDS, CARD_GROUPS } from '../lib/cardSet1';
  import { collection, loadCollection, toCard } from '../lib/cards.svelte';
  import { armory, loadArmory, WEAPONS, RCOLOR, RNAME, WCASES } from '../lib/weapons.svelte';
  import BetlyCard from '../components/BetlyCard.svelte';
  import RarityMark from '../components/RarityMark.svelte';
  import SegTabs from '../components/SegTabs.svelte';
  import CardIcon from '../components/CardIcon.svelte';
  import CardZoom, { originOf } from '../components/CardZoom.svelte';

  let { id }: { id?: string } = $props();
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  const ART = Object.fromEntries(Object.entries(import.meta.glob('../assets/cases/*.webp', { eager: true, import: 'default' })).map(([k, v]) => [k.split('/').pop()!.replace('.webp', ''), v as string]));

  const CARDS = Object.fromEntries(Object.entries(import.meta.glob('../assets/cards/*.webp', { eager: true, import: 'default' })).map(([k, v]) => [k.split('/').pop()!.replace('.webp', ''), v as string]));

  type Item = { id: string; rank: number; qty: number; name: string; sub: string; rar: string; no: number };
  const CRANK: Record<string, number> = { common: 0, uncommon: 1, holo: 2, ultra: 3, gold: 4 };
  const CNAME: [string, string][] = [['Gewöhnlich', 'Common'], ['Ungewöhnlich', 'Uncommon'], ['Holo', 'Holo'], ['Ultra', 'Ultra'], ['Gold', 'Gold']];
  const CCOLOR = ['#aab3bd', '#27bf94', '#5b7cf0', '#c04cf0', '#e4ae39'];

  const id0 = untrack(() => id);
  let kind = $state<'cards' | 'weapons' | 'show'>(id0 && WEAPONS.some((w) => w.id === id0) ? 'weapons' : 'cards');
  let rf = $state<number | null>(null);
  let sel = $state<string | undefined>(id0);
  let innerWidth = $state(400);
  let strip = $state<HTMLElement>();
  let zoom = $state<ReturnType<typeof toCard> | null>(null);
  const noMenu = (e: Event) => e.preventDefault();

  $effect(() => { if (account.user) { loadCollection(); loadArmory(); } });

  const items = $derived.by<Item[]>(() => {
    const l: Item[] = kind !== 'weapons'
      ? ALL_CARDS.filter((d) => (collection.qty[d.id] ?? 0) > 0).map((d) => ({ id: d.id, rank: CRANK[d.rarity], qty: collection.qty[d.id], name: L(d.name[0], d.name[1]), sub: L(CARD_GROUPS[d.group][0], CARD_GROUPS[d.group][1]), rar: d.rarity, no: d.no }))
      : WEAPONS.filter((w) => (armory.qty[w.id] ?? 0) > 0).map((w, i) => ({ id: w.id, rank: w.rarity, qty: armory.qty[w.id], name: w.name, sub: WCASES.find((c) => c.id === w.set)?.name?.[settings.lang === 'de' ? 0 : 1] ?? w.set, rar: '', no: i }));
    return l.sort((a, b) => b.rank - a.rank || a.no - b.no);
  });
  const shown = $derived(rf === null ? items : items.filter((i) => i.rank === rf));
  const cur = $derived(shown.find((i) => i.id === sel) ?? shown[0]);
  const idx = $derived(cur ? shown.indexOf(cur) : -1);
  const names = $derived(kind !== 'weapons' ? CNAME : RNAME);
  const colors = $derived(kind !== 'weapons' ? CCOLOR : RCOLOR);
  const counts = $derived(names.map((_, r) => items.filter((i) => i.rank === r).length));
  const cardDef = $derived(kind === 'cards' && cur ? ALL_CARDS.find((d) => d.id === cur.id) : undefined);
  const cw = $derived(Math.round(Math.min(340, innerWidth * 0.7)));
  const ww = $derived(Math.round(Math.min(360, innerWidth * 0.66))); // smaller than the 768 px source: stays sharp

  const go = (d: number) => { if (shown.length) sel = shown[(idx + d + shown.length) % shown.length].id; };
  function key(e: KeyboardEvent) {
    if ((e.target as HTMLElement)?.closest('input,textarea,select')) return;
    if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'ArrowRight') go(1);
  }
  $effect(() => {
    const c = cur?.id; if (!c || !strip) return;
    const el = strip.querySelector<HTMLElement>(`[data-id="${c}"]`);
    if (!el) return;
    // horizontal only: scrollIntoView would also scroll the page when the strip is below the fold
    const s = strip.getBoundingClientRect(), r = el.getBoundingClientRect();
    strip.scrollTo({ left: strip.scrollLeft + r.left - s.left - (s.width - r.width) / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  const pickKind = (k: string) => { kind = k as typeof kind; rf = null; sel = undefined; };

  // ---- showcase editor: click order = display order, Google accounts only ----
  const canShow = $derived(!!account.user && !account.user.guest);
  let sc = $state<string[]>([]), sw = $state<string[]>([]), sk = $state<'cards' | 'weapons'>('cards'), sq = $state(''), smsg = $state(''), sbusy = $state(false), saved = $state(''), okMsg = $state(false);
  const skey = (a: string[], b: string[]) => a.join() + '|' + b.join();
  // take the saved showcase over once the profile is loaded, and again after each save
  $effect(() => { const u = account.user; if (u?.picReady) { const k = skey(u.showCards ?? [], u.showWeapons ?? []); if (k !== untrack(() => saved)) { sc = [...(u.showCards ?? [])]; sw = [...(u.showWeapons ?? [])]; saved = k; } } });
  const dirty = $derived(skey(sc, sw) !== saved);
  const find = (name: string, s: string) => !s.trim() || name.toLowerCase().includes(s.trim().toLowerCase());
  const myCards = $derived(ALL_CARDS.filter((c) => (collection.qty[c.id] ?? 0) > 0).sort((a, b) => CRANK[b.rarity] - CRANK[a.rarity] || a.no - b.no).filter((c) => find(c.name.join(' '), sq)));
  const myWeapons = $derived(WEAPONS.filter((w) => (armory.qty[w.id] ?? 0) > 0).sort((a, b) => b.rarity - a.rarity).filter((w) => find(w.name, sq)));
  function toggle(list: string[], id: string, max: number) { const i = list.indexOf(id); if (i >= 0) list.splice(i, 1); else if (list.length < max) list.push(id); }
  async function saveSc() {
    sbusy = true; smsg = ''; okMsg = false;
    const e = await saveShowcase(sc, sw);
    sbusy = false;
    if (e) smsg = e; else okMsg = true;
  }
  const cname = (id: string) => ALL_CARDS.find((c) => c.id === id)?.name[settings.lang === 'de' ? 0 : 1] ?? id;
  const wname = (id: string) => WEAPONS.find((w) => w.id === id)?.name ?? id;
</script>

<svelte:window bind:innerWidth onkeydown={key} />

<section class="pg">
  {#if !account.user}
    <div class="cpanel empty"><CardIcon name="lock" size={28} /><p>{L('Melde dich an, um deinen Showroom zu sehen.', 'Sign in to see your showroom.')}</p></div>
  {:else}
    <SegTabs items={[{ id: 'cards', label: L('Karten', 'Cards') }, { id: 'weapons', label: L('Waffen', 'Weapons') }, { id: 'show', label: 'Showcase' }]} value={kind} onpick={pickKind} />

    {#if kind === 'show'}
      {#if !canShow}
        <div class="cpanel empty"><CardIcon name="lock" size={28} /><p>{L('Der Showcase ist nur mit Google-Konto verfügbar.', 'The showcase needs a Google account.')}</p></div>
      {:else}
        <div class="sc">
          <p class="small">{L('Bis zu 4 Karten und 3 Waffen, die deine Freunde zuerst sehen. Reihenfolge = Klickreihenfolge, Platz anklicken entfernt.', 'Up to 4 cards and 3 weapons your friends see first. Order = click order, click a slot to remove.')}</p>
          <div class="slots">
            {#each [0, 1, 2, 3] as i}
              {@const id = sc[i]}
              <button class="slot card" class:filled={!!id} disabled={!id} onclick={() => sc.splice(i, 1)} aria-label={id ? L('Entfernen', 'Remove') + ': ' + cname(id) : L('Freier Platz', 'Empty slot')}>
                {#if id}<img src={CARDS[id]} alt="" draggable="false" oncontextmenu={noMenu} /><span class="x" aria-hidden="true">×</span>{/if}
              </button>
            {/each}
          </div>
          <div class="slots w">
            {#each [0, 1, 2] as i}
              {@const id = sw[i]}
              {@const wp = id ? WEAPONS.find((w) => w.id === id) : undefined}
              <button class="slot" class:filled={!!id} disabled={!id} style:--rc={wp ? RCOLOR[wp.rarity] : 'var(--line-2)'} onclick={() => sw.splice(i, 1)} aria-label={id ? L('Entfernen', 'Remove') + ': ' + wname(id) : L('Freier Platz', 'Empty slot')}>
                {#if id}<img src={ART[id]} alt="" draggable="false" oncontextmenu={noMenu} /><span class="x" aria-hidden="true">×</span>{/if}
              </button>
            {/each}
          </div>
          <div class="kinds">
            <button class:on={sk === 'cards'} onclick={() => { sk = 'cards'; sq = ''; }}>{L('Karten', 'Cards')} <small>{sc.length}/4</small></button>
            <button class:on={sk === 'weapons'} onclick={() => { sk = 'weapons'; sq = ''; }}>{L('Waffen', 'Weapons')} <small>{sw.length}/3</small></button>
          </div>
          <input class="sq" bind:value={sq} placeholder={sk === 'cards' ? L('Karte suchen', 'Search cards') : L('Waffe suchen', 'Search weapons')} aria-label={sk === 'cards' ? L('Karte suchen', 'Search cards') : L('Waffe suchen', 'Search weapons')} />
          {#if sk === 'cards'}
            {#if !collection.loaded}<p class="small muted">…</p>
            {:else if !myCards.length}<p class="small muted">{L('Keine Karten gefunden.', 'No cards found.')}</p>
            {:else}<div class="pgrid">
              {#each myCards as c (c.id)}
                {@const on = sc.includes(c.id)}
                <button class="pc" class:on disabled={!on && sc.length >= 4} onclick={() => toggle(sc, c.id, 4)} aria-pressed={on} aria-label={c.name[settings.lang === 'de' ? 0 : 1]} title={c.name[settings.lang === 'de' ? 0 : 1]}>
                  <img src={CARDS[c.id]} alt="" loading="lazy" draggable="false" oncontextmenu={noMenu} />{#if on}<b>{sc.indexOf(c.id) + 1}</b>{/if}
                </button>
              {/each}</div>{/if}
          {:else}
            {#if !armory.loaded}<p class="small muted">…</p>
            {:else if !myWeapons.length}<p class="small muted">{L('Keine Waffen gefunden.', 'No weapons found.')}</p>
            {:else}<div class="pgrid wg">
              {#each myWeapons as w (w.id)}
                {@const on = sw.includes(w.id)}
                <button class="pc wp" class:on disabled={!on && sw.length >= 3} style:--rc={RCOLOR[w.rarity]} onclick={() => toggle(sw, w.id, 3)} aria-pressed={on} aria-label={w.name} title={w.name}>
                  <img src={ART[w.id]} alt="" loading="lazy" draggable="false" oncontextmenu={noMenu} />{#if on}<b>{sw.indexOf(w.id) + 1}</b>{/if}
                </button>
              {/each}</div>{/if}
          {/if}
          {#if smsg}<p class="small accent" role="alert">{smsg}</p>{:else if okMsg && !dirty}<p class="small muted" role="status">{L('Showcase gespeichert', 'Showcase saved')}</p>{/if}
          <button class="btn primary" disabled={!dirty || sbusy} onclick={saveSc}>{L('Showcase speichern', 'Save showcase')}</button>
        </div>
      {/if}
    {:else if !items.length}
      <div class="cpanel empty"><CardIcon name="showroom" size={28} />
        <p>{kind === 'cards' ? L('Noch keine Karten im Showroom.', 'No cards in the showroom yet.') : L('Noch keine Waffen im Showroom.', 'No weapons in the showroom yet.')}</p>
        <a class="btn" href={kind === 'cards' ? '#/packs' : '#/armory'}>{kind === 'cards' ? L('Packs öffnen', 'Open packs') : L('Kisten öffnen', 'Open crates')}</a>
      </div>
    {:else}
      <div class="chips" role="group" aria-label={L('Seltenheit', 'Rarity')}>
        <button class="fchip" class:on={rf === null} onclick={() => (rf = null)}>{L('Alle', 'All')} <small>{items.length}</small></button>
        {#each names as n, r}{#if counts[r]}
          <button class="fchip" class:on={rf === r} style:--c={colors[r]} onclick={() => (rf = r)}><i></i>{L(n[0], n[1])} <small>{counts[r]}</small></button>
        {/if}{/each}
      </div>

      {#if cur}
        <div class="room" style:--c={colors[cur.rank]} style:--ref="{Math.round((cardDef ? cw * 1.4 : ww * 0.625) * 0.5)}px">
          <div class="spot" aria-hidden="true"></div>
          <button class="arr l" onclick={() => go(-1)} aria-label={L('Vorheriges', 'Previous')}>‹</button>
          <button class="arr r" onclick={() => go(1)} aria-label={L('Nächstes', 'Next')}>›</button>
          {#key cur.id}
            <div class="piece">
                            <div class="obj" class:float={!cardDef}>{#if cardDef}<button class="zoomb" onclick={() => (zoom = toCard(cardDef))} aria-label={cur.name}><BetlyCard card={toCard(cardDef)} width={cw} strength={16} owned={cur.qty} /></button>
                {:else}<img class="wimg" src={ART[cur.id]} alt="" style:width="{ww}px" draggable="false" oncontextmenu={noMenu} />{/if}</div>
            </div>
          {/key}
          <div class="plinth" aria-hidden="true"></div>
        </div>
        {#key cur.id}
          <div class="info">
            <h2>{cur.name}</h2>
            <p>{cur.sub} · <span class="rn" style:color={colors[cur.rank]}>{L(names[cur.rank][0], names[cur.rank][1])}</span>
              {#if cur.rar}<RarityMark rarity={cur.rar} size={14} />{/if}
              <span class="qty mono">×{cur.qty}</span></p>
            {#if cardDef}<p class="orig">{originOf(toCard(cardDef))}</p>{/if}
          </div>
        {/key}
      {/if}

      <div class="strip" bind:this={strip}>
        {#each shown as it (it.id)}
          <button class="th" class:on={cur?.id === it.id} style:--c={colors[it.rank]} data-id={it.id} onclick={() => (sel = it.id)} aria-label={it.name} aria-current={cur?.id === it.id}>
            {#if kind === 'cards'}<BetlyCard card={toCard(ALL_CARDS.find((d) => d.id === it.id)!)} width={64} strength={0} />
            {:else}<img src={ART[it.id]} alt="" loading="lazy" draggable="false" oncontextmenu={noMenu} />{/if}
          </button>
        {/each}
      </div>
    {/if}
  {/if}
</section>

{#if zoom}<CardZoom card={zoom} onclose={() => (zoom = null)} />{/if}

<style>
  .pg { display: grid; gap: 14px; justify-items: center; }
  .pg > :global(.seg) { margin-top: 4px; }
  .empty { display: grid; justify-items: center; gap: 10px; padding: 40px 16px; text-align: center; color: var(--muted); }
  .chips { display: flex; gap: 6px; flex-wrap: wrap; justify-content: center; }
  .fchip { --c: var(--accent); display: inline-flex; align-items: center; gap: 6px; padding: 5px 11px; border-radius: 999px; border: 1px solid var(--line-2); background: var(--bg-2); color: var(--muted); font: inherit; font-size: .8rem; font-weight: 600; cursor: pointer; transition: color .2s var(--ease-snap), border-color .2s var(--ease-snap), transform .2s var(--ease-snap); }
  .fchip i { width: 8px; height: 8px; border-radius: 50%; background: var(--c); }
  .fchip small { opacity: .7; }
  .fchip.on { color: var(--text); border-color: var(--c); background: color-mix(in srgb, var(--c) 14%, var(--bg-2)); }
  .fchip:active { transform: scale(.96); }
  @media (hover: hover) { .fchip:hover { color: var(--text); } }

  .room { --low: 56px; position: relative; width: 100%; height: calc(var(--ref, 60px) * 2 + 112px); box-sizing: border-box; display: grid; place-items: center; padding: 56px 0; border-radius: 20px; overflow: hidden; background: #07080b; isolation: isolate; }
  .spot { position: absolute; inset: 0; z-index: -1; background: radial-gradient(ellipse 55% 60% at 50% 42%, color-mix(in srgb, var(--c) 38%, transparent), transparent 70%), radial-gradient(ellipse 80% 30% at 50% 100%, color-mix(in srgb, var(--c) 18%, transparent), transparent 70%); transition: background .4s var(--ease-snap); }
  .piece { position: relative; display: grid; justify-items: center; animation: pin .5s var(--spring-snappy) backwards; }
  .piece::after { content: ''; position: absolute; left: 8%; right: 8%; bottom: -10px; height: 18px; border-radius: 50%; background: radial-gradient(ellipse, rgba(0, 0, 0, .75), transparent 70%); filter: blur(3px); pointer-events: none; }
  @keyframes pin { from { opacity: 0; transform: translateY(10px) scale(.96); } }
  /* reflection belongs to the tilted element itself and fades out softly (Chromium/Safari; others just get none) */
  .piece { filter: drop-shadow(0 22px 28px color-mix(in srgb, var(--c) 40%, #000)); }
  .obj { -webkit-box-reflect: below 6px linear-gradient(to bottom, transparent 50%, rgba(255, 255, 255, .3)); }
  .zoomb { display: block; padding: 0; border: 0; background: none; color: inherit; cursor: zoom-in; line-height: 0; border-radius: 12px; }
  .info .orig { margin-top: 2px; font-size: .82rem; }
  .pg img { -webkit-user-drag: none; user-select: none; }
  .wimg { display: block; max-width: 100%; height: auto; image-rendering: auto; }
  .float { animation: bob 5s ease-in-out infinite; }
  @keyframes bob { 50% { transform: translateY(-8px); } }
  .plinth { position: absolute; left: 50%; bottom: calc(var(--low) - 16px); width: min(420px, 80%); height: 26px; transform: translateX(-50%); border-radius: 50%; background: radial-gradient(ellipse, color-mix(in srgb, var(--c) 45%, transparent), transparent 70%); pointer-events: none; }
  .arr { position: absolute; top: 50%; z-index: 2; width: 42px; height: 42px; margin-top: -21px; border-radius: 50%; border: 1px solid var(--line-2); background: color-mix(in srgb, var(--bg-2) 80%, transparent); color: var(--text); font-size: 1.5rem; line-height: 1; cursor: pointer; transition: transform .2s var(--ease-snap), background-color .2s var(--ease-snap); }
  .arr.l { left: 10px; } .arr.r { right: 10px; }
  .arr:active { transform: scale(.92); }
  @media (hover: hover) { .arr:hover { background: var(--surface-2); } }

  .info { text-align: center; animation: pin .4s var(--spring-snappy) backwards; }
  .info h2 { margin: 0; font-size: 1.3rem; letter-spacing: -.01em; }
  .info p { margin: 4px 0 0; color: var(--muted); display: flex; gap: 8px; align-items: center; justify-content: center; flex-wrap: wrap; }
  .rn { font-weight: 700; }
  .qty { color: var(--text); }

  .strip { display: flex; gap: 8px; width: 100%; overflow-x: auto; scroll-snap-type: x proximity; padding: 8px 4px 12px; scrollbar-width: thin; }
  .th { --c: var(--accent); flex: none; scroll-snap-align: center; display: grid; place-items: center; min-width: 64px; padding: 4px; border-radius: 10px; border: 2px solid transparent; background: var(--bg-2); cursor: pointer; opacity: .75; transition: transform .25s var(--spring-snappy), opacity .2s var(--ease-snap), border-color .2s var(--ease-snap); }
  .th img { display: block; width: 84px; height: auto; }
  .th.on { opacity: 1; border-color: var(--c); transform: translateY(-3px); }
  .th:active { transform: scale(.96); }
  @media (hover: hover) { .th:not(.on):hover { opacity: 1; transform: translateY(-2px); } }


  .sc { width: 100%; display: grid; gap: 12px; }
  .small { font-size: .85rem; margin: 0; color: var(--muted); } .accent { color: var(--accent); }
  .slots { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; max-width: 520px; width: 100%; margin: 0 auto; }
  .slots.w { grid-template-columns: repeat(3, 1fr); }
  .slot { position: relative; padding: 0; aspect-ratio: 5 / 7; border: 1px dashed var(--line-2); border-radius: 12px; background: none; display: grid; place-items: center; overflow: visible; transition: transform .25s var(--spring-snappy); }
  .slots.w .slot { aspect-ratio: 4 / 3; }
  .slot.filled { border: 1px solid var(--rc, var(--line-2)); background: var(--bg-2); cursor: pointer; }
  .slot img { width: 100%; height: 100%; object-fit: contain; border-radius: 11px; }
  .slot.card img { object-fit: cover; }
  .x { position: absolute; top: -7px; right: -7px; width: 24px; height: 24px; border-radius: 50%; border: 2px solid var(--bg); background: var(--accent); color: #fff; display: grid; place-items: center; font-size: 1rem; line-height: 1; }
  .slot:active:not(:disabled) { transform: scale(.96); }
  .kinds { display: flex; gap: 6px; max-width: 520px; width: 100%; margin: 0 auto; }
  .kinds button { flex: 1; min-height: 40px; border-radius: 999px; border: 1px solid var(--line-2); background: none; color: var(--muted); font: inherit; font-size: .85rem; font-weight: 600; cursor: pointer; transition: transform .2s var(--ease-snap); }
  .kinds button.on { background: var(--text); color: var(--bg); border-color: var(--text); }
  .kinds button:active { transform: scale(.97); }
  .sq { max-width: 520px; width: 100%; margin: 0 auto; min-height: 44px; padding: 0 16px; border: 1px solid var(--line-2); border-radius: 999px; background: var(--bg-2); color: var(--text); font: inherit; box-sizing: border-box; }
  .pgrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); gap: 8px; max-height: 360px; overflow-y: auto; padding: 4px; }
  .pgrid.wg { grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); }
  .pc { position: relative; padding: 0; border: 2px solid transparent; border-radius: 10px; background: var(--bg-2); line-height: 0; overflow: hidden; aspect-ratio: 5 / 7; cursor: pointer; transition: transform .2s var(--ease-snap); }
  .pc.wp { aspect-ratio: 4 / 3; border-color: color-mix(in srgb, var(--rc) 55%, transparent); }
  .pc img { width: 100%; height: 100%; object-fit: cover; } .pc.wp img { object-fit: contain; }
  .pc.on { border-color: var(--accent); }
  .pc:disabled:not(.on) { opacity: .35; cursor: default; }
  .pc b { position: absolute; top: 4px; left: 4px; width: 20px; height: 20px; border-radius: 50%; display: grid; place-items: center; background: var(--accent); color: #fff; font-size: .7rem; line-height: 1; }
  .pc:active:not(:disabled) { transform: scale(.95); }
  @media (hover: hover) { .pc:hover:not(:disabled) { transform: scale(1.04); } }
  .sc > .btn { justify-self: center; }
  @media (max-width: 560px) { .arr { width: 36px; height: 36px; margin-top: -18px; } .arr.l { left: 4px; } .arr.r { right: 4px; } }
  @media (prefers-reduced-motion: reduce) { .piece, .info { animation: fade .25s var(--ease-snap) backwards; } .float { animation: none; } @keyframes fade { from { opacity: 0; } } .th, .fchip, .arr, .slot, .pc, .kinds button { transition: none; } }
</style>
