<script lang="ts">
  // Deck editor as a full-screen view: six big slots, budget bar, filter + sort, random fill, and a large card preview.
  // A card may sit in one deck only: cards in another slot are greyed ("in Deck X").
  import { onMount, untrack } from 'svelte';
  import BetlyCard from '../BetlyCard.svelte';
  import { ALL_CARDS, CARD_GROUPS, STAT_LABELS, type CardGroup, type SetCardDef } from '../../lib/cardSet1';
  import { collection, toCard } from '../../lib/cards.svelte';
  import { say } from '../../lib/ranks.svelte';
  import { total as base, synergies, values, DECK, SYNERGY } from '../../games/duel';
  import { BUDGET, DEF, L, cost, deckCost, type State } from './rules';

  let { data, slot, busy, onsave, onclose }: {
    data: State; slot: number; busy: boolean; onsave: (slot: number, name: string, cards: string[]) => Promise<boolean>; onclose: () => void;
  } = $props();

  const budget = $derived(data.budget ?? BUDGET);
  const x = untrack(() => data.decks.find((k) => k.slot === slot));
  let name = $state(x?.name ?? `Deck ${untrack(() => slot)}`);
  let cards = $state<string[]>(x?.cards.filter((id) => !collection.loaded || collection.qty[id] > 0) ?? []);
  let rar = $state<string | null>(null);
  let grp = $state<CardGroup | null>(null);
  let sort = $state<'power' | 'best' | 'cost' | 'name'>('power');
  let prev = $state<string | null>(null);
  let w = $state(1000);

  const nm = (id: string) => L(DEF[id].name[0], DEF[id].name[1]);
  const group = (g: CardGroup) => L(...CARD_GROUPS[g]);
  const label = (c: SetCardDef, k: number) => (k === 0 ? L('Kraft', 'Power') : STAT_LABELS[c.group] ? L(...STAT_LABELS[c.group]![k - 1]) : L(`Wert ${k}`, `Value ${k}`));
  const RAR: [string, string, string][] = [['common', 'Common', 'Common'], ['uncommon', 'Uncommon', 'Uncommon'], ['holo', 'Holo', 'Holo'], ['ultra', 'Full-Art', 'Full-art'], ['gold', 'Gold', 'Gold']];
  const owned = $derived(ALL_CARDS.filter((c) => (collection.qty[c.id] ?? 0) > 0));
  /** Slot of another deck that holds this card (0 = free). */
  const usedIn = (id: string) => data.decks.find((d) => d.slot !== slot && d.cards.includes(id))?.slot ?? 0;
  const total = $derived(deckCost(cards));
  const over = $derived(total > budget);
  const conflict = $derived(cards.some((id) => usedIn(id)));
  const synergy = $derived(synergies(cards.map((id) => DEF[id])));

  const list = $derived.by(() => {
    const k = (c: SetCardDef) => (sort === 'power' ? -c.power : sort === 'best' ? -Math.max(...values(c)) : sort === 'cost' ? cost(c) : 0);
    return owned.filter((c) => (!rar || c.rarity === rar) && (!grp || c.group === grp))
      .sort((a, b) => k(a) - k(b) || L(a.name[0], a.name[1]).localeCompare(L(b.name[0], b.name[1])));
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

<svelte:window bind:innerWidth={w} onkeydown={(e) => { if (e.key === 'Escape') { if (prev) prev = null; else onclose(); } }} />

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
      <div class="chips" role="group" aria-label={L('Seltenheit', 'Rarity')}>
        <button class="ui-badge" class:sel={!rar} aria-pressed={!rar} onclick={() => (rar = null)}>{L('Alle', 'All')}</button>
        {#each RAR as [r, de, en] (r)}<button class="ui-badge" class:sel={rar === r} aria-pressed={rar === r} onclick={() => (rar = rar === r ? null : r)}>{L(de, en)}</button>{/each}
      </div>
      <div class="chips" role="group" aria-label={L('Gruppe', 'Group')}>
        <button class="ui-badge" class:sel={!grp} aria-pressed={!grp} onclick={() => (grp = null)}>{L('Alle Gruppen', 'All groups')}</button>
        {#each groups as g (g)}<button class="ui-badge" class:sel={grp === g} aria-pressed={grp === g} onclick={() => (grp = grp === g ? null : g)}>{group(g)}</button>{/each}
      </div>
      <label class="sortl">{L('Sortieren', 'Sort')}
        <select bind:value={sort}>
          <option value="power">{L('Höchste Kraft', 'Highest power')}</option>
          <option value="best">{L('Höchster Wert', 'Highest value')}</option>
          <option value="cost">{L('Kosten', 'Cost')}</option>
          <option value="name">{L('Name', 'Name')}</option>
        </select>
      </label>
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
  .scroll { overflow-y: auto; display: grid; gap: 14px; align-content: start; padding: 14px clamp(10px, 3vw, 24px) 40px; max-width: 1300px; width: 100%; justify-self: center; box-sizing: border-box; }
  .deck { display: grid; gap: 10px; justify-items: center; padding: 14px; border-radius: 18px; background: var(--surface); border: 1px solid var(--line); }
  input, select { min-height: 38px; padding: 0 12px; border-radius: 10px; border: 1px solid var(--line-2); background: var(--bg-2); color: var(--text); font: inherit; font-size: 16px; }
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
  .tools { display: grid; gap: 8px; justify-items: center; }
  .sortl { display: inline-flex; align-items: center; gap: 8px; font-size: .85rem; color: var(--muted); }

  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(var(--w), 1fr)); gap: 12px; justify-items: center; }
  .pick { position: relative; display: grid; justify-items: center; gap: 4px; padding: 4px; border: 2px solid transparent; border-radius: 14px; background: none; color: var(--text); font: inherit; cursor: pointer; transition: transform .25s var(--spring-snappy), border-color .2s; }
  .pick.sel { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 16%, transparent); }
  .tag { padding: 0 8px; font-size: .68rem; }
  .th { position: relative; display: inline-block; line-height: 0; }
  .th.fade { opacity: .35; filter: grayscale(1); }
  .cost { position: absolute; left: 4px; top: 4px; display: grid; place-items: center; min-width: 22px; height: 22px; padding: 0 4px; border-radius: 999px; background: #0c0d12e8; color: #fff; border: 1px solid #fff5; font-size: .78rem; line-height: 1; }
  .cost.hi { background: var(--gold); color: #1d1505; border-color: #fff8; }

  .back { position: fixed; inset: 0; z-index: 1; background: #000b; animation: fade .25s var(--ease-snap) backwards; }
  .pv { position: fixed; z-index: 2; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(720px, calc(100% - 20px)); max-height: calc(100dvh - 20px); overflow-y: auto; display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 18px 28px; padding: 22px 18px; border-radius: 22px; background: var(--surface); border: 1px solid var(--line-2); box-shadow: 0 30px 80px -20px #000d; animation: pop .45s var(--spring-snappy) backwards; }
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
  @media (prefers-reduced-motion: reduce) { .ed, .back, .pv { animation: none; } .pick, .bare, .fill { transition: none; } }
</style>
