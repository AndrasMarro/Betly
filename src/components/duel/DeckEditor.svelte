<script lang="ts">
  // Deck editor as a full-screen view: six big slots, budget bar, filter + sort, random fill, and a large card preview.
  // A card may sit in one deck only: cards in another slot are greyed ("in Deck X").
  import { onMount, untrack } from 'svelte';
  import BetlyCard from '../BetlyCard.svelte';
  import RarityMark from '../RarityMark.svelte';
  import FieldIcon from './FieldIcon.svelte';
  import { ALL_CARDS, CARD_GROUPS, type CardGroup, type SetCardDef } from '../../lib/cardSet1';
  import { collection, toCard } from '../../lib/cards.svelte';
  import { say } from '../../lib/ranks.svelte';
  import { total as base, synergies, values, DECK, SYNERGY } from '../../games/duel';
  import { BUDGET, DEF, L, cost, deckCost, statLabel, type State } from './rules';

  let { data, slot, busy, onsave, onclose }: {
    data: State; slot: number; busy: boolean; onsave: (slot: number, name: string, cards: string[]) => Promise<boolean>; onclose: () => void;
  } = $props();

  const budget = $derived(data.budget ?? BUDGET);
  const x = untrack(() => data.decks.find((k) => k.slot === slot));
  let name = $state(x?.name ?? `Deck ${untrack(() => slot)}`);
  let cards = $state<string[]>(x?.cards.filter((id) => !collection.loaded || collection.qty[id] > 0) ?? []);
  let rar = $state<string | null>(null);
  let grp = $state<CardGroup | null>(null);
  type Sort = 'power' | 'best' | 'cost' | 'name';
  let sort = $state<Sort>('power');
  let desc = $state(true);
  let q = $state('');
  let free = $state(false);
  let menu = $state(false);
  const SORTS: [Sort, string, string][] = [['power', 'Kraft', 'Power'], ['best', 'Bester Wert', 'Best value'], ['cost', 'Kosten', 'Cost'], ['name', 'Name', 'Name']];
  function pickSort(k: Sort) { if (k === sort) desc = !desc; else { sort = k; desc = k === 'power' || k === 'best'; } menu = false; }
  let prev = $state<string | null>(null);
  let w = $state(1000);

  const nm = (id: string) => L(DEF[id].name[0], DEF[id].name[1]);
  const group = (g: CardGroup) => L(...CARD_GROUPS[g]);
  const label = statLabel;
  const RAR: [string, string, string][] = [['common', 'Common', 'Common'], ['uncommon', 'Uncommon', 'Uncommon'], ['holo', 'Holo', 'Holo'], ['ultra', 'Full-Art', 'Full-art'], ['gold', 'Gold', 'Gold']];
  const owned = $derived(ALL_CARDS.filter((c) => (collection.qty[c.id] ?? 0) > 0));
  /** Slot of another deck that holds this card (0 = free). */
  const usedIn = (id: string) => data.decks.find((d) => d.slot !== slot && d.cards.includes(id))?.slot ?? 0;
  const total = $derived(deckCost(cards));
  const over = $derived(total > budget);
  const conflict = $derived(cards.some((id) => usedIn(id)));
  const synergy = $derived(synergies(cards.map((id) => DEF[id])));

  const list = $derived.by(() => {
    const v = (c: SetCardDef) => (sort === 'power' ? c.power : sort === 'best' ? Math.max(...values(c)) : cost(c));
    const n = (c: SetCardDef) => L(c.name[0], c.name[1]);
    const needle = q.trim().toLowerCase();
    return owned.filter((c) => (!rar || c.rarity === rar) && (!grp || c.group === grp) && (!free || !usedIn(c.id)) && (!needle || c.name.some((t) => t.toLowerCase().includes(needle))))
      .sort((a, b) => (sort === 'name' ? n(a).localeCompare(n(b)) * (desc ? -1 : 1) : (v(a) - v(b)) * (desc ? -1 : 1)) || n(a).localeCompare(n(b)));
  });
  const groups = $derived([...new Set(owned.map((c) => c.group))]);

  const add = (id: string) => { if (cards.length < DECK && !cards.includes(id) && !usedIn(id)) cards = [...cards, id]; };
  const drop = (id: string) => (cards = cards.filter((c) => c !== id));

  /** Random fill: keep what is there, add cards so that six fit into the budget (each pick keeps the cheapest completion affordable). */
  function randomFill() {
    const pool = owned.filter((c) => !usedIn(c.id)).map((c) => c.id);
    const run = (keep: string[]) => {
      const out = [...keep];
      while (out.length < DECK) {
        const rest = pool.filter((id) => !out.includes(id)), left = budget - deckCost(out), need = DECK - out.length - 1;
        const ok = rest.filter((id) => {
          const cheap = rest.filter((o) => o !== id).map((o) => cost(DEF[o])).sort((a, b) => a - b).slice(0, need);
          return cheap.length === need && cost(DEF[id]) + cheap.reduce((s, v) => s + v, 0) <= left;
        });
        if (!ok.length) return null;
        out.push(ok[Math.floor(Math.random() * ok.length)]);
      }
      return out;
    };
    const keep = cards.length < DECK && !over && !conflict ? cards : [];
    const r = run(keep) ?? run([]);
    if (r) cards = r; else say(L('Mit deinen freien Karten geht kein gültiges Deck.', 'Your free cards cannot make a valid deck.'));
  }

  const onDoc = (e: Event) => { if (menu && !(e.target as Element).closest('.sortw')) menu = false; };

  async function save(c: string[]) { if (!busy && (await onsave(slot, name, c))) onclose(); }

  onMount(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prevOverflow; };
  });
  const sw = $derived(w < 560 ? 52 : w < 900 ? 84 : 112);
  const gw = $derived(w < 560 ? 104 : 140);
  const pw = $derived(Math.min(280, Math.floor(w * 0.62)));
  const pc = $derived(prev ? DEF[prev] : null);
  const inDeck = $derived(prev ? cards.includes(prev) : false);
  const pvals = $derived(prev ? ([0, 1, 2] as const).map((k) => base(DEF[prev!], k, (inDeck ? cards : [...cards, prev!]).map((i) => DEF[i]), null)) : []);
  const pbonus = $derived(prev ? synergies((inDeck ? cards : [...cards, prev]).map((i) => DEF[i])).includes(DEF[prev].group) : false);
</script>

<svelte:window bind:innerWidth={w} onclick={onDoc} onkeydown={(e) => { if (e.key === 'Escape') { if (menu) menu = false; else if (prev) prev = null; else onclose(); } }} />

{#snippet thumb(id: string, ww: number, fade = false)}
  <span class="th" class:fade><BetlyCard card={toCard(DEF[id])} width={ww} strength={0} /><b class="cost mono" class:hi={cost(DEF[id]) >= 4} title={L('Deck-Kosten', 'Deck cost')}>{cost(DEF[id])}</b></span>
{/snippet}

<div class="ed" role="dialog" aria-modal="true" aria-label={L('Deck bauen', 'Build a deck')}>
  <header class="bar">
    <button class="btn sm" onclick={onclose}>← {L('Zurück', 'Back')}</button>
    <input maxlength="20" bind:value={name} aria-label={L('Deckname', 'Deck name')} />
    <button class="btn sm" onclick={randomFill} title={L('Füllt das Deck mit Zufallskarten innerhalb des Budgets', 'Fills the deck with random cards within budget')}>{L('Zufall', 'Random')}</button>
    {#if x}<button class="btn sm" disabled={busy} onclick={() => save([])}>{L('Löschen', 'Delete')}</button>{/if}
    <button class="btn primary sm" disabled={busy || cards.length !== DECK || over || conflict} onclick={() => save($state.snapshot(cards))}>{L('Speichern', 'Save')}</button>
  </header>

  <div class="scroll">
    <div class="deck">
      <div class="budget" class:over role="meter" aria-valuemin="0" aria-valuemax={budget} aria-valuenow={total} aria-label={L('Budget', 'Budget')}>
        <span class="fill" style="width:{Math.min(100, (total / budget) * 100)}%"></span>
        <b class="mono">{total}/{budget}</b>
      </div>
      <p class="note" class:over={over || conflict} aria-live="polite">
        {#if conflict}{L('Eine Karte steckt schon in einem anderen Deck: entfernen.', 'A card is already in another deck: remove it.')}
        {:else if over}{L(`${total - budget} Kosten zu viel: Tausche eine Karte gegen eine günstigere.`, `${total - budget} cost too many: swap a card for a cheaper one.`)}
        {:else}{L(`${cards.length}/${DECK} Karten. Common 1, Uncommon 2, Holo 3, Full-Art 4, Gold und Exklusiv 5.`, `${cards.length}/${DECK} cards. Common 1, uncommon 2, holo 3, full-art 4, gold and exclusive 5.`)}{/if}
      </p>
      <div class="slots">
        {#each Array(DECK) as _, i (i)}
          {@const id = cards[i]}
          {#if id}<button class="bare" onclick={() => (prev = id)} aria-label={nm(id)}>{@render thumb(id, sw)}</button>
          {:else}<span class="hole" style="width:{sw}px"></span>{/if}
        {/each}
      </div>
      <span class="chips">
        {#each synergy as g (g)}<span class="ui-badge gold">{group(g)} +{SYNERGY}</span>
        {:else}<span class="muted small">{L(`3 Karten einer Gruppe: +${SYNERGY}`, `3 cards of one group: +${SYNERGY}`)}</span>{/each}
      </span>
    </div>

    <div class="tools">
      <div class="row">
        <label class="search"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2" /><path d="m16 16 4.5 4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
          <input type="search" bind:value={q} placeholder={L('Karte suchen', 'Search cards')} aria-label={L('Karte suchen', 'Search cards')} /></label>
        <div class="ui-seg rar" role="group" aria-label={L('Seltenheit', 'Rarity')}>
          <button class:on={!rar} aria-pressed={!rar} onclick={() => (rar = null)}>{L('Alle', 'All')}</button>
          {#each RAR as [r, de, en] (r)}<button class:on={rar === r} aria-pressed={rar === r} aria-label={L(de, en)} title={L(de, en)} onclick={() => (rar = rar === r ? null : r)}><RarityMark rarity={r} size={15} /></button>{/each}
        </div>
      </div>
      <div class="row">
        <div class="grp" role="group" aria-label={L('Gruppe', 'Group')}>
          <button class="gc" class:sel={!grp} aria-pressed={!grp} onclick={() => (grp = null)}>{L('Alle', 'All')}</button>
          {#each groups as g (g)}<button class="gc" class:sel={grp === g} aria-pressed={grp === g} aria-label={group(g)} title={group(g)} onclick={() => (grp = grp === g ? null : g)}><FieldIcon name={g} size={18} /><span class="gl">{group(g)}</span></button>{/each}
        </div>
      </div>
      <div class="row end">
        <span class="sortw">
          <span class="ui-seg">
            <button class="on" aria-haspopup="menu" aria-expanded={menu} onclick={() => (menu = !menu)}><span class="sl">{L('Sortieren', 'Sort')}: </span>{L(...SORTS.find((x) => x[0] === sort)!.slice(1) as [string, string])} <i class="car">▾</i></button>
            <button class="dir" aria-label={desc ? L('Absteigend, umkehren', 'Descending, reverse') : L('Aufsteigend, umkehren', 'Ascending, reverse')} onclick={() => (desc = !desc)}><i class="arr" class:up={!desc}>↓</i></button>
          </span>
          {#if menu}
            <div class="menu" role="menu">
              {#each SORTS as [k, de, en] (k)}<button role="menuitemradio" aria-checked={sort === k} class:on={sort === k} onclick={() => pickSort(k)}>{L(de, en)}{#if sort === k}<i>{desc ? '↓' : '↑'}</i>{/if}</button>{/each}
            </div>
          {/if}
        </span>
        <button class="ui-badge" class:sel={free} aria-pressed={free} onclick={() => (free = !free)} title={L('Blendet Karten aus, die in einem anderen Deck stecken', 'Hides cards that sit in another deck')}>{L('nur verfügbar', 'available only')}</button>
        <span class="count mono" aria-live="polite">{list.length} / {owned.length}</span>
      </div>
    </div>

    <div class="grid" style="--w:{gw}px">
      {#each list as c (c.id)}
        {@const on = cards.includes(c.id)}
        {@const u = usedIn(c.id)}
        <button class="pick" class:sel={on} class:used={!!u} aria-label="{nm(c.id)}, {L('Kosten', 'cost')} {cost(c)}{u ? `, ${L('in Deck', 'in deck')} ${u}` : ''}" onclick={() => (prev = c.id)}>
          {@render thumb(c.id, gw, !!u)}
          {#if u}<span class="ui-badge warn tag">{L('in Deck', 'in deck')} {u}</span>{:else if on}<span class="ui-badge ok tag">{L('im Deck', 'in deck')}</span>{/if}
        </button>
      {:else}
        <p class="muted">{collection.loaded ? (owned.length ? L('Keine Karte passt zum Filter.', 'No card matches the filter.') : L('Noch keine Karten. Öffne ein Pack.', 'No cards yet. Open a pack.')) : L('Lädt …', 'Loading …')}</p>
      {/each}
    </div>
  </div>

  {#if prev && pc}
    {@const u = usedIn(prev)}
    <div class="back" role="presentation" onclick={() => (prev = null)}></div>
    <div class="pv" role="dialog" aria-modal="true" aria-label={nm(prev)}>
      <button class="btn sm x" onclick={() => (prev = null)} aria-label={L('Schliessen', 'Close')}>×</button>
      <div class="pcard">{#key prev}<BetlyCard card={toCard(pc)} width={pw} strength={10} />{/key}</div>
      <div class="info">
        <h3>{nm(prev)}</h3>
        <span class="chips">
          <span class="ui-badge" class:gold={cost(pc) >= 4}>{L('Kosten', 'Cost')} {cost(pc)}</span>
          <span class="ui-badge neutral">{group(pc.group)}</span>
          {#each RAR.filter((r) => r[0] === pc.rarity) as r (r[0])}<span class="ui-badge neutral">{L(r[1], r[2])}</span>{/each}
        </span>
        <div class="vals">
          {#each pvals as v, k (k)}<span><small>{label(pc, k)}</small><b class="mono">{v}</b></span>{/each}
        </div>
        {#if pbonus}<small class="muted">{L(`Inklusive Gruppen-Bonus +${SYNERGY} in diesem Deck.`, `Includes the group bonus +${SYNERGY} in this deck.`)}</small>{/if}
        {#if u}<span class="ui-badge warn">{L('in Deck', 'in deck')} {u}: {L('jede Karte nur in einem Deck', 'each card in one deck only')}</span>{/if}
        {#if inDeck}<button class="btn primary" onclick={() => { drop(prev!); prev = null; }}>{L('Entfernen', 'Remove')}</button>
        {:else}<button class="btn primary" disabled={!!u || cards.length >= DECK} onclick={() => { add(prev!); prev = null; }}>{cards.length >= DECK ? L('Deck ist voll', 'Deck is full') : L('Ins Deck', 'Add to deck')}</button>{/if}
      </div>
    </div>
  {/if}
</div>

<style>
  .ed { position: fixed; inset: 0; z-index: 250; display: grid; grid-template-rows: auto minmax(0, 1fr); background: var(--bg); animation: fade .25s var(--ease-snap) backwards; }
  .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px clamp(10px, 3vw, 24px); background: var(--surface); border-bottom: 1px solid var(--line); }
  .bar input { flex: 1 1 140px; max-width: 260px; }
  .scroll { overflow-y: auto; display: grid; gap: 14px; align-content: start; padding: 0 clamp(10px, 3vw, 24px) 40px; max-width: 1300px; width: 100%; justify-self: center; box-sizing: border-box; }
  .deck { margin-top: 14px; display: grid; gap: 10px; justify-items: center; padding: 14px; border-radius: 18px; background: var(--surface); border: 1px solid var(--line); }
  input { min-height: 38px; padding: 0 12px; border-radius: 10px; border: 1px solid var(--line-2); background: var(--bg-2); color: var(--text); font: inherit; font-size: 16px; }
  .budget { position: relative; width: min(560px, 100%); height: 30px; border-radius: 999px; background: var(--bg-2); box-shadow: inset 0 0 0 1px var(--line-2); overflow: hidden; display: grid; place-items: center; }
  .fill { position: absolute; inset: 0 auto 0 0; background: linear-gradient(90deg, color-mix(in srgb, var(--accent) 70%, transparent), var(--accent)); border-radius: inherit; transition: width .45s var(--spring-smooth), background .2s; }
  .budget.over .fill { background: linear-gradient(90deg, #c4452f, #ff5b4a); }
  .budget b { position: relative; font-size: .9rem; text-shadow: 0 1px 2px #000a; }
  .note { margin: 0; font-size: .85rem; color: var(--muted); text-align: center; }
  .note.over { color: #ff7a6b; font-weight: 700; }
  .slots { display: flex; justify-content: center; gap: clamp(4px, 1.2vw, 12px); }
  .hole { aspect-ratio: 5 / 7; border: 2px dashed var(--line-2); border-radius: 8px; }
  .bare { padding: 0; border: 0; background: none; cursor: pointer; line-height: 0; transition: transform .25s var(--spring-snappy); }
  .bare :global(.card), .pick :global(.card) { pointer-events: none; }
  .chips { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; }
  .small { font-size: .8rem; }
  .tools { position: sticky; top: 0; z-index: 5; display: grid; gap: 8px; margin: 0 calc(-1 * clamp(10px, 3vw, 24px)); padding: 8px clamp(10px, 3vw, 24px); background: var(--bg); border-bottom: 1px solid var(--line); }
  .row { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .row.end { justify-content: flex-end; flex-wrap: wrap; }
  .search { flex: 1 1 180px; min-width: 0; display: flex; align-items: center; gap: 8px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--line-2); background: var(--bg-2); color: var(--muted); }
  .search input { flex: 1; min-width: 0; min-height: 36px; padding: 0; border: 0; background: none; border-radius: 0; }
  .search input:focus { outline: none; }
  .search:focus-within { border-color: var(--accent); }
  .rar button { padding: 0 11px; min-width: 40px; }
  .grp { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; padding: 2px; max-width: 100%; }
  .grp::-webkit-scrollbar { display: none; }
  .gc { flex: none; display: inline-flex; align-items: center; gap: 6px; min-height: 36px; min-width: 40px; justify-content: center; padding: 0 10px; border-radius: 999px; border: 1px solid var(--line-2); background: var(--surface); color: var(--text); font: inherit; font-size: .8rem; font-weight: 600; cursor: pointer; white-space: nowrap; transition: transform .25s var(--spring-snappy), background .2s; }
  .gc.sel { background: var(--accent); color: var(--accent-ink); border-color: transparent; }
  .gc:active { transform: scale(.94); }
  .sortw { position: relative; }
  .sortw .car { font-style: normal; opacity: .7; }
  .sortw .dir { flex: none; min-width: 34px; padding: 0 10px; background: var(--surface-2); color: var(--text); }
  .arr { display: inline-block; font-style: normal; transition: transform .3s var(--spring-snappy); }
  .arr.up { transform: rotate(180deg); }
  .menu { position: absolute; right: 0; top: calc(100% + 6px); z-index: 6; min-width: 190px; display: grid; gap: 2px; padding: 6px; border-radius: 14px; background: var(--surface); border: 1px solid var(--line-2); box-shadow: 0 18px 40px -12px #000d; animation: pop2 .25s var(--spring-snappy) backwards; }
  .menu button { display: flex; justify-content: space-between; align-items: center; min-height: 38px; padding: 0 12px; border: 0; border-radius: 10px; background: none; color: var(--text); font: inherit; font-size: .9rem; cursor: pointer; text-align: left; }
  .menu button.on { background: color-mix(in srgb, var(--accent) 16%, transparent); font-weight: 700; }
  .menu i { font-style: normal; color: var(--accent); }
  .count { font-size: .8rem; color: var(--muted); min-width: 52px; text-align: right; }
  @media (max-width: 560px) { .gl { display: none; } .row:first-child { flex-wrap: wrap; } .rar { flex: 1 1 auto; } .rar button { flex: 1; } .row.end { justify-content: space-between; flex-wrap: nowrap; } .sl { display: none; } .count { min-width: 0; } }
  @media (min-width: 900px) { .tools { grid-template-columns: minmax(0, 1fr) auto; align-items: center; } .row:first-child { grid-column: 1 / -1; } }
  @keyframes pop2 { from { transform: translateY(-4px) scale(.97); opacity: 0; } }

  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(var(--w), 1fr)); gap: 12px; justify-items: center; }
  .pick { position: relative; display: grid; justify-items: center; gap: 4px; padding: 4px; border: 2px solid transparent; border-radius: 14px; background: none; color: var(--text); font: inherit; cursor: pointer; transition: transform .25s var(--spring-snappy), border-color .2s; }
  .pick.sel { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 16%, transparent); }
  .tag { padding: 0 8px; font-size: .68rem; }
  .th { position: relative; display: inline-block; line-height: 0; }
  .th.fade { opacity: .35; filter: grayscale(1); }
  .cost { position: absolute; left: 4px; top: 4px; display: grid; place-items: center; min-width: 22px; height: 22px; padding: 0 4px; border-radius: 999px; background: #0c0d12e8; color: #fff; border: 1px solid #fff5; font-size: .78rem; line-height: 1; }
  .cost.hi { background: var(--gold); color: #1d1505; border-color: #fff8; }

  .back { position: fixed; inset: 0; z-index: 20; background: #000b; animation: fade .25s var(--ease-snap) backwards; }
  .pv { position: fixed; z-index: 21; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(720px, calc(100% - 20px)); max-height: calc(100dvh - 20px); overflow-y: auto; display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 18px 28px; padding: 22px 18px; border-radius: 22px; background: var(--surface); border: 1px solid var(--line-2); box-shadow: 0 30px 80px -20px #000d; animation: pop .45s var(--spring-snappy) backwards; }
  .pv .x { position: absolute; right: 10px; top: 10px; min-width: 36px; font-size: 1.2rem; line-height: 1; z-index: 1; }
  .info { display: grid; gap: 12px; justify-items: start; min-width: min(240px, 100%); }
  .info h3 { margin: 0; font-size: 1.4rem; }
  .vals { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; width: 100%; }
  .vals span { display: grid; justify-items: center; padding: 8px 6px; border-radius: 12px; background: var(--bg-2); box-shadow: inset 0 0 0 1px var(--line-2); }
  .vals small { font-size: .72rem; color: var(--muted); }
  .vals b { font-size: 1.7rem; }
  @media (max-width: 560px) { .pv { flex-direction: column; } .info { justify-items: center; text-align: center; } }
  @keyframes fade { from { opacity: 0; } }
  @keyframes pop { from { transform: translate(-50%, -46%) scale(.96); opacity: 0; } }
  @media (hover: hover) and (pointer: fine) { .pick:hover, .bare:hover { transform: translateY(-3px); } }
  @media (prefers-reduced-motion: reduce) { .ed, .back, .pv, .menu { animation: none; } .pick, .bare, .fill, .gc, .arr { transition: none; } }
</style>
