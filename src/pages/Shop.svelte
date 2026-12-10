<script lang="ts">
  import { onDestroy } from 'svelte';
  import { settings } from '../lib/state.svelte';
  import { account, sb } from '../lib/account.svelte';
  import { shop, loadShop, buyItem, setCosmetic, owns, itemName, ITEM_NAMES, UNLOCK_TITLES, type ItemKind } from '../lib/shop.svelte';
  import { byId, gameName } from '../lib/games';
  import { CARD_SET_1 } from '../lib/cardSet1';
  import { toCard } from '../lib/cards.svelte';
  import CardIcon from '../components/CardIcon.svelte';
  import BetlyCard from '../components/BetlyCard.svelte';
  import SegTabs from '../components/SegTabs.svelte';

  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  let alive = true;
  onDestroy(() => { alive = false; });

  const KINDS: ItemKind[] = ['theme', 'cardback', 'title', 'frame'];
  const KIND_DE: Record<ItemKind, [string, string]> = { theme: ['Themes', 'Themes'], cardback: ['Kartenrücken', 'Card backs'], title: ['Titel', 'Titles'], frame: ['Rahmen', 'Frames'] };
  // offline catalog (not signed in): same ids and prices as the server
  const PRICE: Record<string, number> = { 'theme-ember': 20000, 'theme-jade': 20000, 'back-copper': 8000, 'back-night': 12000, 'back-silver': 20000, 'back-obsidian': 35000, 'back-rose': 50000, 'back-gold': 80000, 'title-collector': 10000, 'title-highroller': 10000, 'title-lucky': 10000, 'title-dealer': 10000, 'frame-silver': 15000, 'frame-gold': 15000, 'frame-neon': 15000 };
  const kindOf = (id: string): ItemKind => (id.startsWith('theme') ? 'theme' : id.startsWith('back') ? 'cardback' : id.startsWith('title') ? 'title' : 'frame');
  const unlockSet = new Set(UNLOCK_TITLES.map((u) => u.id));
  const catalog = $derived(shop.loaded ? shop.list : Object.keys(ITEM_NAMES).filter((id) => !unlockSet.has(id)).map((id) => ({ id, kind: kindOf(id), price: PRICE[id], owned: false })));

  let kind = $state<ItemKind>('theme');
  const items = $derived(catalog.filter((i) => i.kind === kind));
  const real = $derived(!!account.user && !account.user.guest);
  const chipOf = (n: number) => [5000, 1000, 500, 100, 25, 5, 1].find((v) => n >= v) ?? 1;
  const fmt = (n: number) => n.toLocaleString(settings.lang === 'de' ? 'de-CH' : 'en-US');

  let confirm = $state<string | null>(null);
  let busy = $state(false);
  let cur = $state<{ title: string | null; frame: string | null }>({ title: null, frame: null });

  async function loadCur() {
    if (!account.user) return;
    const { data } = await (await sb()).from('profiles').select('title, frame').eq('id', account.user.id).single();
    if (alive && data) cur = { title: data.title ?? null, frame: data.frame ?? null };
  }
  $effect(() => { if (account.user) { loadShop().catch(() => {}); loadCur(); } });

  async function buy(id: string) {
    if (busy) return;
    busy = true;
    try { await buyItem(id); } finally { busy = false; if (alive) confirm = null; }
  }
  async function setTC(k: 'title' | 'frame', id: string | null) {
    if (busy) return;
    busy = true;
    try { if (await setCosmetic(k, id) && alive) cur[k] = id; } finally { busy = false; }
  }

  const SKIN = { 'back-copper': 'copper', 'back-night': 'night', 'back-silver': 'silver', 'back-obsidian': 'obsidian', 'back-rose': 'rose', 'back-gold': 'gold' } as const;
  const BACK_STD = 'tin' as const;
  const sample = toCard(CARD_SET_1[0]);
  const initial = $derived((settings.name[0] ?? '?').toUpperCase());
  const themeOf = (id: string) => id.slice(6);
  const STD_THEMES = ['noir', 'midnight', 'ivory'] as const;
  const STD_NAME: Record<string, [string, string]> = { noir: ['Noir', 'Noir'], midnight: ['Mitternacht', 'Midnight'], ivory: ['Elfenbein', 'Ivory'] };
</script>

{#snippet preview(k: ItemKind, id: string)}
  {#if k === 'theme'}
    <div class="sw" data-theme={themeOf(id)}><i style="background:var(--bg)"></i><i style="background:var(--surface)"></i><i style="background:var(--accent)"></i><i style="background:var(--gold)"></i></div>
  {:else if k === 'cardback'}
    <BetlyCard card={sample} back skin={SKIN[id as keyof typeof SKIN]} width={84} strength={0} />
  {:else if k === 'title'}
    <div class="tag"><b>{settings.name}</b><em>{itemName(id)}</em></div>
  {:else}
    <i class="pfp av {id}">{initial}</i>
  {/if}
{/snippet}

<section class="pg">
  {#if !real}
    <div class="cpanel note rise"><CardIcon name="lock" size={26} /><p>{L('Der Laden braucht ein Google-Konto. Den Katalog siehst du trotzdem.', 'The shop needs a Google account. You can still browse the catalog.')}</p></div>
  {/if}

  <SegTabs items={KINDS.map((k) => ({ id: k, label: L(...KIND_DE[k]) }))} value={kind} onpick={(k) => { kind = k as ItemKind; confirm = null; }} />

  <div class="ui-grid grid">
    {#key kind}
      {#if kind === 'theme'}
        {#each STD_THEMES as t, i (t)}
          <div class="cpanel it rise" style="--i:{i}">
            <div class="pv"><div class="sw" data-theme={t}><i style="background:var(--bg)"></i><i style="background:var(--surface)"></i><i style="background:var(--accent)"></i><i style="background:var(--gold)"></i></div></div>
            <h3 class="chead">{L(...STD_NAME[t])}</h3>
            <div class="row"><span class="cprice">{L('Standard', 'Default')}</span>
              {#if settings.theme === t}<span class="ui-badge ok"><CardIcon name="check" size={14} /> {L('Angelegt', 'Equipped')}</span>
              {:else}<button class="btn sm primary" onclick={() => (settings.theme = t)}>{L('Anlegen', 'Equip')}</button>{/if}
            </div>
          </div>
        {/each}
      {:else if kind === 'cardback'}
        <div class="cpanel it rise" style="--i:0">
          <div class="pv"><BetlyCard card={sample} back skin="tin" width={84} strength={0} /></div>
          <h3 class="chead">{L('Blech', 'Tin')}</h3>
          <div class="row"><span class="cprice">{L('Standard', 'Default')}</span>
            {#if settings.cardback === BACK_STD}<span class="ui-badge ok"><CardIcon name="check" size={14} /> {L('Angelegt', 'Equipped')}</span>
            {:else}<button class="btn sm primary" onclick={() => (settings.cardback = BACK_STD)}>{L('Anlegen', 'Equip')}</button>{/if}
          </div>
        </div>
      {/if}
      {#each items as it, i (it.id)}
        {@const eq = it.kind === 'theme' ? settings.theme === themeOf(it.id) : it.kind === 'cardback' ? settings.cardback === SKIN[it.id as keyof typeof SKIN] : cur[it.kind] === it.id}
        <div class="cpanel it rise" style="--i:{i + (kind === 'theme' ? 3 : kind === 'cardback' ? 1 : 0)}">
          <div class="pv">{@render preview(it.kind, it.id)}</div>
          <h3 class="chead">{itemName(it.id)}</h3>
          <div class="row">
            {#if !owns(it.id)}
              <span class="cprice"><i class="chip" data-v={chipOf(it.price)} style="--size:20px"></i>{fmt(it.price)}</span>
              {#if confirm === it.id}
                <span class="acts"><button class="btn sm primary" disabled={busy} onclick={() => buy(it.id)}>{L('Ja', 'Yes')}</button><button class="btn sm ghost" disabled={busy} aria-label={L('Abbrechen', 'Cancel')} onclick={() => (confirm = null)}>✕</button></span>
              {:else if real}<button class="btn sm primary" disabled={busy} onclick={() => (confirm = it.id)}>{L('Kaufen', 'Buy')}</button>{/if}
            {:else}
              <span class="ui-badge ok"><CardIcon name="check" size={14} /> {eq ? L('Angelegt', 'Equipped') : L('Besitz', 'Owned')}</span>
              {#if !eq}
                <button class="btn sm primary" disabled={busy} onclick={() => {
                  if (it.kind === 'theme') settings.theme = themeOf(it.id) as typeof settings.theme;
                  else if (it.kind === 'cardback') settings.cardback = SKIN[it.id as keyof typeof SKIN];
                  else setTC(it.kind, it.id);
                }}>{L('Anlegen', 'Equip')}</button>
              {:else if it.kind === 'title' || it.kind === 'frame'}
                <button class="btn sm ghost" disabled={busy} onclick={() => setTC(it.kind as 'title' | 'frame', null)}>{L('Ablegen', 'Remove')}</button>
              {/if}
            {/if}
          </div>
        </div>
      {/each}
    {/key}
  </div>

  {#if kind === 'title'}
    <div class="ui-head sect"><h2>{L('Freischaltbare Titel (Erfolge)', 'Unlockable titles (Achievements)')}</h2><span class="ui-sub">{L('Diese Nametags können nicht gekauft werden — du schaltest sie über spezielle Erfolge frei.', 'These nametags cannot be bought — unlock them through special achievements.')}</span></div>
    <div class="grid ugrid">
      {#each UNLOCK_TITLES.filter((u) => !u.pending || owns(u.id)) as u, i (u.id)}
        {@const eq = cur.title === u.id}
        {@const have = owns(u.id)}
        {@const g = byId(u.game)}
        {@const cupT = u.game === 'duel-cup'}
        <div class="cpanel it rise" class:locked={!have} style="--i:{Math.min(i, 8)}">
          <div class="pv">{@render preview('title', u.id)}</div>
          <h3 class="chead">{itemName(u.id)}</h3>
          <div class="row">
            {#if !have}
              <span class="cprice mut">{cupT ? L('Duell-Turnier', 'Duel tournament') : g ? gameName(g) : u.game}</span>
              <a class="ui-pill ach" href={cupT ? '#/duel?t=cup' : '#/achievements'} title={cupT ? L('Zum Turnier', 'Go to tournament') : L('Zum Erfolg', 'Go to achievement')} aria-label={cupT ? L('Zum Turnier', 'Go to tournament') : L('Zum Erfolg', 'Go to achievement')}><CardIcon name="trophy" size={16} /></a>
            {:else}
              <span class="ui-badge ok"><CardIcon name="check" size={14} /> {eq ? L('Angelegt', 'Equipped') : L('Freigeschaltet', 'Unlocked')}</span>
              {#if !eq}
                <button class="btn sm primary" disabled={busy} onclick={() => setTC('title', u.id)}>{L('Anlegen', 'Equip')}</button>
              {:else}
                <button class="btn sm ghost" disabled={busy} onclick={() => setTC('title', null)}>{L('Ablegen', 'Remove')}</button>
              {/if}
            {/if}
          </div>
        </div>
      {/each}
    </div>
  {/if}
</section>

<style>
  .note { margin-top: 14px; display: flex; align-items: center; gap: 12px; color: var(--muted); }
  .note p { margin: 0; }
  .grid { --min: 190px; margin-top: 16px; }
  .it { display: flex; flex-direction: column; gap: 10px; padding: 14px; }
  .pv { min-height: 120px; display: grid; place-items: center; border-radius: 12px; background: var(--bg-2); padding: 12px; }
  .row { margin-top: auto; display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 36px; }
  .acts { display: flex; gap: 6px; }
  .cprice { display: inline-flex; align-items: center; gap: 7px; font-weight: 650; font-size: .85rem; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .sect { margin-top: 26px; }
  .it.locked { opacity: .72; }
  .cprice.mut { color: var(--muted); font-size: .78rem; font-family: inherit; min-width: 0; white-space: normal; overflow-wrap: anywhere; }
  .it { min-width: 0; }
  .chead { overflow-wrap: anywhere; }
  .ugrid { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, 200px); justify-content: start; }
  .ugrid .row { flex-wrap: wrap; }
  .ach { flex: none; width: 34px; height: 34px; padding: 0; border-radius: 50%; display: inline-grid; place-items: center; border: 1px solid var(--line-2); background: var(--surface); color: var(--gold); }
  @media (hover: hover) { .ach:hover { border-color: var(--gold); } }
  .sw { display: flex; width: 100%; height: 64px; border-radius: 10px; overflow: hidden; border: 1px solid var(--line-2); }
  .sw i { flex: 1; }
  .tag { display: grid; gap: 2px; padding: 8px 14px; border-radius: 12px; background: var(--surface); border: 1px solid var(--line-2); }
  .tag em { font-style: normal; font-size: .7rem; color: var(--gold); }
  .av { --pfp-bg: var(--surface-2); --s: 64px; width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center; font-style: normal; font-weight: 700; font-size: 1.5rem; background: var(--surface-2); color: var(--text); }
  @media (max-width: 560px) { .ugrid { grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 10px; } .row { gap: 4px; } .grid { --min: 130px; gap: 10px; } .it { padding: 10px; } .pv { padding: 8px; } }
</style>
