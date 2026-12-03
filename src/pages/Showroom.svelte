<script lang="ts">
  import { untrack } from 'svelte';
  import { settings } from '../lib/state.svelte';
  import { account } from '../lib/account.svelte';
  import { CARD_SET_1, CARD_GROUPS } from '../lib/cardSet1';
  import { collection, loadCollection, toCard } from '../lib/cards.svelte';
  import { armory, loadArmory, WEAPONS, RCOLOR, RNAME, WCASES } from '../lib/weapons.svelte';
  import BetlyCard from '../components/BetlyCard.svelte';
  import RarityMark from '../components/RarityMark.svelte';
  import SegTabs from '../components/SegTabs.svelte';
  import CardIcon from '../components/CardIcon.svelte';

  let { id }: { id?: string } = $props();
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  const ART = Object.fromEntries(Object.entries(import.meta.glob('../assets/cases/*.webp', { eager: true, import: 'default' })).map(([k, v]) => [k.split('/').pop()!.replace('.webp', ''), v as string]));

  type Item = { id: string; rank: number; qty: number; name: string; sub: string; rar: string; no: number };
  const CRANK: Record<string, number> = { common: 0, uncommon: 1, holo: 2, ultra: 3, gold: 4 };
  const CNAME: [string, string][] = [['Gewöhnlich', 'Common'], ['Ungewöhnlich', 'Uncommon'], ['Holo', 'Holo'], ['Ultra', 'Ultra'], ['Gold', 'Gold']];
  const CCOLOR = ['#aab3bd', '#27bf94', '#5b7cf0', '#c04cf0', '#e4ae39'];

  const id0 = untrack(() => id);
  let kind = $state<'cards' | 'weapons'>(id0 && WEAPONS.some((w) => w.id === id0) ? 'weapons' : 'cards');
  let rf = $state<number | null>(null);
  let sel = $state<string | undefined>(id0);
  let innerWidth = $state(400);
  let strip = $state<HTMLElement>();

  $effect(() => { if (account.user) { loadCollection(); loadArmory(); } });

  const items = $derived.by<Item[]>(() => {
    const l: Item[] = kind === 'cards'
      ? CARD_SET_1.filter((d) => (collection.qty[d.id] ?? 0) > 0).map((d) => ({ id: d.id, rank: CRANK[d.rarity], qty: collection.qty[d.id], name: L(d.name[0], d.name[1]), sub: L(CARD_GROUPS[d.group][0], CARD_GROUPS[d.group][1]), rar: d.rarity, no: d.no }))
      : WEAPONS.filter((w) => (armory.qty[w.id] ?? 0) > 0).map((w, i) => ({ id: w.id, rank: w.rarity, qty: armory.qty[w.id], name: w.name, sub: WCASES.find((c) => c.id === w.set)?.name?.[settings.lang === 'de' ? 0 : 1] ?? w.set, rar: '', no: i }));
    return l.sort((a, b) => b.rank - a.rank || a.no - b.no);
  });
  const shown = $derived(rf === null ? items : items.filter((i) => i.rank === rf));
  const cur = $derived(shown.find((i) => i.id === sel) ?? shown[0]);
  const idx = $derived(cur ? shown.indexOf(cur) : -1);
  const names = $derived(kind === 'cards' ? CNAME : RNAME);
  const colors = $derived(kind === 'cards' ? CCOLOR : RCOLOR);
  const counts = $derived(names.map((_, r) => items.filter((i) => i.rank === r).length));
  const cardDef = $derived(kind === 'cards' && cur ? CARD_SET_1.find((d) => d.id === cur.id) : undefined);
  const cw = $derived(Math.round(Math.min(340, innerWidth * 0.7)));
  const ww = $derived(Math.round(Math.min(480, innerWidth * 0.8)));

  const go = (d: number) => { if (shown.length) sel = shown[(idx + d + shown.length) % shown.length].id; };
  function key(e: KeyboardEvent) {
    if ((e.target as HTMLElement)?.closest('input,textarea,select')) return;
    if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'ArrowRight') go(1);
  }
  $effect(() => {
    const c = cur?.id; if (!c || !strip) return;
    const el = strip.querySelector<HTMLElement>(`[data-id="${c}"]`);
    el?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  const pickKind = (k: string) => { kind = k as typeof kind; rf = null; sel = undefined; };
</script>

<svelte:window bind:innerWidth onkeydown={key} />

<section class="pg">
  {#if !account.user}
    <div class="cpanel empty"><CardIcon name="lock" size={28} /><p>{L('Melde dich an, um deinen Showroom zu sehen.', 'Sign in to see your showroom.')}</p></div>
  {:else}
    <SegTabs items={[{ id: 'cards', label: L('Karten', 'Cards') }, { id: 'weapons', label: L('Waffen', 'Weapons') }]} value={kind} onpick={pickKind} />

    {#if !items.length}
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
        <div class="room" style:--c={colors[cur.rank]}>
          <div class="spot" aria-hidden="true"></div>
          <button class="arr l" onclick={() => go(-1)} aria-label={L('Vorheriges', 'Previous')}>‹</button>
          <button class="arr r" onclick={() => go(1)} aria-label={L('Nächstes', 'Next')}>›</button>
          {#key cur.id}
            <div class="piece">
              {#snippet art()}
                {#if cardDef}<BetlyCard card={toCard(cardDef)} width={cw} strength={16} />
                {:else}<img class="wimg" src={ART[cur.id]} alt="" style:width="{ww}px" draggable="false" />{/if}
              {/snippet}
              <div class="obj" class:float={!cardDef}>{@render art()}</div>
              <div class="mir" aria-hidden="true"><div class="obj" class:float={!cardDef}>{@render art()}</div></div>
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
          </div>
        {/key}
      {/if}

      <div class="strip" bind:this={strip}>
        {#each shown as it (it.id)}
          <button class="th" class:on={cur?.id === it.id} style:--c={colors[it.rank]} data-id={it.id} onclick={() => (sel = it.id)} aria-label={it.name} aria-current={cur?.id === it.id}>
            {#if kind === 'cards'}<BetlyCard card={toCard(CARD_SET_1.find((d) => d.id === it.id)!)} width={64} strength={0} />
            {:else}<img src={ART[it.id]} alt="" loading="lazy" draggable="false" />{/if}
          </button>
        {/each}
      </div>
    {/if}
  {/if}
</section>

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

  .room { position: relative; width: 100%; min-height: 520px; display: grid; place-items: center; padding: 28px 0 70px; border-radius: 20px; overflow: hidden; background: #07080b; isolation: isolate; }
  .spot { position: absolute; inset: 0; z-index: -1; background: radial-gradient(ellipse 55% 60% at 50% 42%, color-mix(in srgb, var(--c) 38%, transparent), transparent 70%), radial-gradient(ellipse 80% 30% at 50% 100%, color-mix(in srgb, var(--c) 18%, transparent), transparent 70%); transition: background .4s var(--ease-snap); }
  .piece { display: grid; justify-items: center; animation: pin .5s var(--spring-snappy) backwards; }
  @keyframes pin { from { opacity: 0; transform: translateY(10px) scale(.96); } }
  .obj { filter: drop-shadow(0 18px 30px color-mix(in srgb, var(--c) 35%, #000)); }
  .wimg { display: block; max-width: 100%; height: auto; image-rendering: auto; }
  .float { animation: bob 5s ease-in-out infinite; }
  @keyframes bob { 50% { transform: translateY(-8px); } }
  .mir { margin-top: 6px; height: 90px; overflow: hidden; display: grid; align-items: end; transform: scaleY(-1); opacity: .35; pointer-events: none; -webkit-mask-image: linear-gradient(to top, #000, transparent 85%); mask-image: linear-gradient(to top, #000, transparent 85%); }
  .mir .obj { filter: none; }
  .plinth { position: absolute; left: 50%; bottom: 22px; width: min(420px, 80%); height: 26px; transform: translateX(-50%); border-radius: 50%; background: radial-gradient(ellipse, color-mix(in srgb, var(--c) 45%, transparent), transparent 70%); pointer-events: none; }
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

  @media (max-width: 560px) { .room { min-height: 440px; } .arr { width: 36px; height: 36px; margin-top: -18px; } .arr.l { left: 4px; } .arr.r { right: 4px; } }
  @media (prefers-reduced-motion: reduce) { .piece, .info { animation: fade .25s var(--ease-snap) backwards; } .float { animation: none; } @keyframes fade { from { opacity: 0; } } .th, .fchip, .arr { transition: none; } }
</style>
