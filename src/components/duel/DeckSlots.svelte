<script lang="ts">
  // Decks tab: five slots (locked ones show how to open them) and the deck editor with the budget bar.
  import BetlyCard from '../BetlyCard.svelte';
  import CardIcon from '../CardIcon.svelte';
  import { ALL_CARDS, CARD_GROUPS, type CardGroup } from '../../lib/cardSet1';
  import { collection, toCard } from '../../lib/cards.svelte';
  import { synergies, DECK, SYNERGY } from '../../games/duel';
  import { BUDGET, DEF, L, cost, deckCost, fmt, mmss, SLOTS_DEFAULT, type State } from './rules';

  let { data, now, busy, onsave, onbuy }: {
    data: State; now: number; busy: boolean;
    onsave: (slot: number, name: string, cards: string[]) => Promise<boolean>; onbuy: () => void;
  } = $props();

  const slots = $derived(data.slots ?? SLOTS_DEFAULT);
  const budget = $derived(data.budget ?? BUDGET);
  const nm = (id: string) => L(DEF[id].name[0], DEF[id].name[1]);
  const group = (g: CardGroup) => L(...CARD_GROUPS[g]);
  const owned = $derived(ALL_CARDS.filter((c) => (collection.qty[c.id] ?? 0) > 0));
  const missing = (ids: string[]) => collection.loaded && ids.some((id) => !(collection.qty[id] > 0));
  const left = (d: { rest_until?: string | null }) => (d.rest_until ? Math.max(0, Math.ceil((Date.parse(d.rest_until) - now) / 1000)) : 0);

  /** Slot n is open: 1-2 always, 3 and 4 after their stage, 5 once bought. */
  const isOpen = (n: number) => n <= 2 || (n === 5 ? slots.bought : data.cleared.includes(slots.unlock[String(n)] ?? 99));

  let edit = $state<{ slot: number; name: string; cards: string[] } | null>(null);
  let filter = $state<CardGroup | null>(null);
  let width = $state(340);
  const total = $derived(edit ? deckCost(edit.cards) : 0);
  const over = $derived(total > budget);
  const synergy = $derived(edit ? synergies(edit.cards.map((id) => DEF[id])) : []);
  const tiny = $derived(Math.max(40, Math.min(58, Math.floor((width - 70) / 6))));
  const cw = $derived(Math.max(84, Math.min(124, Math.floor((width - 5 * 8) / Math.max(3, Math.floor(width / 136))) - 6)));

  function open(n: number) {
    const x = data.decks.find((k) => k.slot === n);
    edit = { slot: n, name: x?.name ?? `Deck ${n}`, cards: x?.cards.filter((id) => !missing([id])) ?? [] };
    filter = null;
  }
  function toggle(id: string) {
    if (!edit) return;
    if (edit.cards.includes(id)) edit.cards = edit.cards.filter((x) => x !== id);
    else if (edit.cards.length < DECK) edit.cards = [...edit.cards, id];
  }
  async function save(cards: string[]) {
    if (!edit || busy) return;
    if (await onsave(edit.slot, edit.name, cards)) edit = null;
  }
</script>

{#snippet thumb(id: string, w: number)}
  <span class="th"><BetlyCard card={toCard(DEF[id])} width={w} strength={0} /><b class="cost mono" class:hi={cost(DEF[id]) >= 4} title={L('Deck-Kosten', 'Deck cost')}>{cost(DEF[id])}</b></span>
{/snippet}

{#if !edit}
  <div class="ui-head"><h2>{L('Meine Decks', 'My decks')}</h2><span class="ui-sub muted">{L(`6 Karten, höchstens ${budget} Kosten`, `6 cards, ${budget} cost at most`)}</span></div>
  <div class="slots">
    {#each [1, 2, 3, 4, 5] as n (n)}
      {@const x = data.decks.find((k) => k.slot === n)}
      {#if isOpen(n)}
        <button class="slot cpanel" class:empty={!x} onclick={() => open(n)}>
          <span class="top">
            <b>{x ? x.name : `${L('Platz', 'Slot')} ${n}`}</b>
            {#if x}
              <span class="ui-badge" class:warn={deckCost(x.cards) > budget}>{deckCost(x.cards)}/{budget}</span>
              {#if left(x)}<span class="ui-badge warn mono"><CardIcon name="clock" size={13} />{L('ruht noch', 'rests')} {mmss(left(x))}</span>{/if}
              {#if missing(x.cards)}<span class="ui-badge warn">{L('Karte fehlt', 'Card missing')}</span>{/if}
            {/if}
          </span>
          {#if x}<span class="row">{#each x.cards as id (id)}{@render thumb(id, tiny)}{/each}</span>
          {:else}<span class="muted add">+ {L('Deck bauen', 'Build a deck')}</span>{/if}
        </button>
      {:else}
        <div class="slot cpanel locked">
          <span class="lock"><CardIcon name="lock" size={22} /></span>
          <span class="why">
            <b>{L('Platz', 'Slot')} {n}</b>
            {#if n === 5}
              <span class="muted">{L('Gegen Credits freischalten', 'Unlock with credits')}</span>
              <button class="btn sm primary" disabled={busy} onclick={onbuy}><CardIcon name="credits" size={14} />{fmt(slots.price)} {L('Credits kaufen', 'credits: buy')}</button>
            {:else}
              <span class="ui-badge gold"><CardIcon name="trophy" size={13} />{L(`Stufe ${slots.unlock[String(n)] ?? (n === 3 ? 4 : 8)} gewinnen`, `Beat stage ${slots.unlock[String(n)] ?? (n === 3 ? 4 : 8)}`)}</span>
            {/if}
          </span>
        </div>
      {/if}
    {/each}
  </div>
{:else}
  <div class="edit" bind:clientWidth={width}>
    <div class="bar">
      <button class="btn sm" onclick={() => (edit = null)}>← {L('Zurück', 'Back')}</button>
      <input maxlength="20" bind:value={edit.name} aria-label={L('Deckname', 'Deck name')} />
      <button class="btn primary sm" disabled={busy || edit.cards.length !== DECK || over} onclick={() => save(edit!.cards)}>{L('Speichern', 'Save')}</button>
      {#if data.decks.some((x) => x.slot === edit!.slot)}<button class="btn sm" disabled={busy} onclick={() => save([])}>{L('Löschen', 'Delete')}</button>{/if}
    </div>
    <div class="budget" class:over role="meter" aria-valuemin="0" aria-valuemax={budget} aria-valuenow={total} aria-label={L('Budget', 'Budget')}>
      <span class="fill" style="width:{Math.min(100, (total / budget) * 100)}%"></span>
      <b class="mono">{total}/{budget}</b>
    </div>
    <p class="note" class:over aria-live="polite">
      {#if over}{L(`${total - budget} Kosten zu viel: Tausche eine Karte gegen eine günstigere.`, `${total - budget} cost too many: swap a card for a cheaper one.`)}
      {:else}{L(`${edit.cards.length}/${DECK} Karten. Common 1, Uncommon 2, Holo 3, Full-Art 4, Gold und Exklusiv 5.`, `${edit.cards.length}/${DECK} cards. Common 1, uncommon 2, holo 3, full-art 4, gold and exclusive 5.`)}{/if}
    </p>
    <div class="row sel">
      {#each Array(DECK) as _, i (i)}
        {@const id = edit.cards[i]}
        {#if id}<button class="bare" onclick={() => toggle(id)} aria-label={L(`${nm(id)} entfernen`, `Remove ${nm(id)}`)}>{@render thumb(id, tiny)}</button>
        {:else}<span class="hole" style="width:{tiny}px"></span>{/if}
      {/each}
    </div>
    <span class="chips">
      {#each synergy as g (g)}<span class="ui-badge gold">{group(g)} +{SYNERGY}</span>
      {:else}<span class="muted small">{L(`3 Karten einer Gruppe: +${SYNERGY}`, `3 cards of one group: +${SYNERGY}`)}</span>{/each}
    </span>
    <div class="chips filters">
      <button class="ui-badge" class:sel={!filter} aria-pressed={!filter} onclick={() => (filter = null)}>{L('Alle', 'All')}</button>
      {#each [...new Set(owned.map((c) => c.group))] as g (g)}
        <button class="ui-badge" class:sel={filter === g} aria-pressed={filter === g} onclick={() => (filter = g)}>{group(g)}</button>
      {/each}
    </div>
    <div class="grid" style="--cols:{Math.max(3, Math.floor(width / 136))}">
      {#each owned.filter((c) => !filter || c.group === filter) as c (c.id)}
        {@const on = edit.cards.includes(c.id)}
        <button class="pick" class:sel={on} aria-pressed={on} aria-label="{nm(c.id)}, {L('Kosten', 'cost')} {cost(c)}" disabled={!on && edit.cards.length >= DECK} onclick={() => toggle(c.id)}>
          {@render thumb(c.id, cw)}
        </button>
      {:else}
        <p class="muted">{collection.loaded ? L('Noch keine Karten. Öffne ein Pack.', 'No cards yet. Open a pack.') : L('Lädt …', 'Loading …')}</p>
      {/each}
    </div>
  </div>
{/if}

<style>
    .slots { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(340px, 100%), 1fr)); gap: 10px; }
  .slot { display: grid; gap: 10px; justify-items: center; align-content: center; min-height: 92px; min-width: 0; padding: 12px 8px; color: var(--text); font: inherit; cursor: pointer; text-align: center; transition: transform .25s var(--spring-snappy), border-color .2s var(--ease-snap); }
  button.slot:hover { border-color: var(--accent); }
  .slot.empty { border-style: dashed; background: none; }
  .add { font-weight: 600; }
  .top { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 6px 8px; }
  .row { display: flex; justify-content: center; gap: 4px; }
  .locked { grid-auto-flow: column; justify-content: start; justify-items: start; align-items: center; gap: 14px; padding-inline: 16px; cursor: default; opacity: .8; border-style: dashed; text-align: left; }
  .lock { display: grid; place-items: center; width: 46px; height: 46px; border-radius: 50%; background: var(--bg-2); border: 1px solid var(--line-2); color: var(--muted); }
  .why { display: grid; gap: 6px; justify-items: start; }

  .th { position: relative; display: inline-block; line-height: 0; }
  .cost { position: absolute; left: 3px; top: 3px; display: grid; place-items: center; min-width: 20px; height: 20px; padding: 0 3px; border-radius: 999px; background: #0c0d12e8; color: #fff; border: 1px solid #fff5; font-size: .72rem; line-height: 1; }
  .cost.hi { background: var(--gold); color: #1d1505; border-color: #fff8; }

  .edit { display: grid; gap: 10px; justify-items: center; }
  .bar { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; position: sticky; top: 64px; z-index: 6; padding: 6px 0; background: var(--surface); justify-self: stretch; }
  input { width: 150px; min-height: 36px; padding: 0 12px; border-radius: 10px; border: 1px solid var(--line-2); background: var(--bg-2); color: var(--text); font: inherit; font-size: 16px; }
  .budget { position: relative; width: min(520px, 100%); height: 28px; border-radius: 999px; background: var(--bg-2); box-shadow: inset 0 0 0 1px var(--line-2); overflow: hidden; display: grid; place-items: center; }
  .fill { position: absolute; inset: 0 auto 0 0; background: linear-gradient(90deg, color-mix(in srgb, var(--accent) 70%, transparent), var(--accent)); border-radius: inherit; transition: width .45s var(--spring-smooth), background .2s; }
  .budget.over .fill { background: linear-gradient(90deg, #c4452f, #ff5b4a); }
  .budget b { position: relative; font-size: .85rem; text-shadow: 0 1px 2px #000a; }
  .note { margin: 0; font-size: .82rem; color: var(--muted); text-align: center; }
  .note.over { color: #ff7a6b; font-weight: 700; }
  .sel { justify-content: center; }
  .bare { padding: 0; border: 0; background: none; cursor: pointer; line-height: 0; }
  .bare :global(.card), .pick :global(.card) { pointer-events: none; }
  .hole { aspect-ratio: 5 / 7; border: 2px dashed var(--line-2); border-radius: 6px; }
  .small { font-size: .8rem; }
  .chips { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; }
  .grid { justify-self: stretch; display: grid; grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); gap: 8px; justify-items: center; }
  .pick { padding: 3px; border: 2px solid transparent; border-radius: 12px; background: none; cursor: pointer; transition: transform .25s var(--spring-snappy); }
  .pick.sel { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 16%, transparent); }
  .pick:disabled { opacity: .45; cursor: default; }
  @media (max-width: 760px) { .bar { top: 124px; } }
  @media (hover: hover) and (pointer: fine) { .pick:hover:not(:disabled), button.slot:hover { transform: translateY(-3px); } }
  @media (prefers-reduced-motion: reduce) { .slot, .pick, .fill { transition: none; } }
</style>
