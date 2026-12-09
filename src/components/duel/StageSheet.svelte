<script lang="ts">
  // Sheet for one campaign stage: opponent, field, bot deck, reward, deck choice and the start button.
  import BetlyCard from '../BetlyCard.svelte';
  import CardIcon from '../CardIcon.svelte';
  import FieldIcon from './FieldIcon.svelte';
  import { CARD_GROUPS } from '../../lib/cardSet1';
  import { collection, toCard, PACKS } from '../../lib/cards.svelte';
  import { FIELD } from '../../games/duel';
  import { BUDGET, DEF, L, deckCost, fmt, mmss, type Stage, type State } from './rules';

  let { stage, data, now, busy, done, onclose, onstart }: {
    stage: Stage; data: State; now: number; busy: boolean; done: boolean; onclose: () => void; onstart: (slot: number) => void;
  } = $props();

  const budget = $derived(data.budget ?? BUDGET);
  const left = (d: { rest_until?: string | null }) => (d.rest_until ? Math.max(0, Math.ceil((Date.parse(d.rest_until) - now) / 1000)) : 0);
  const missing = (ids: string[]) => collection.loaded && ids.some((id) => !(collection.qty[id] > 0));
  const usable = (x: State['decks'][number]) => !left(x) && !missing(x.cards) && deckCost(x.cards) <= budget;
  const first = $derived(data.decks.find(usable)?.slot ?? 0);
  let chosen = $state<number | null>(null);
  const slot = $derived(chosen ?? first);
  const ok = $derived(slot === 0 || (data.decks.find((x) => x.slot === slot) ? usable(data.decks.find((x) => x.slot === slot)!) : false));
  const packName = (id: string) => { const p = PACKS.find((x) => x.id === id); return p ? L(p.name[0], p.name[1]) + '-Pack' : id; };
  const boss = $derived(stage.n % 4 === 0);
  const sizes = 44;

  let go: HTMLButtonElement | undefined;
  $effect(() => { go?.focus(); });
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape') onclose(); }} />

{#snippet thumbs(ids: string[])}<span class="thumbs">{#each ids as id (id)}<BetlyCard card={toCard(DEF[id])} width={sizes} strength={0} />{/each}</span>{/snippet}

<div class="back" role="presentation" onclick={onclose}></div>
<div class="sheet" role="dialog" aria-modal="true" aria-label={L(stage.name_de, stage.name_en)}>
  <header>
    <span class="ico" class:boss><FieldIcon name={boss ? 'crown' : stage.field} size={28} /></span>
    <div>
      <small class="muted">{L('Stufe', 'Stage')} {stage.n}{boss ? ' · Boss' : ''}</small>
      <h2>{L(stage.name_de, stage.name_en)}</h2>
    </div>
    <button class="btn sm x" onclick={onclose} aria-label={L('Schliessen', 'Close')}>×</button>
  </header>

  <div class="chips">
    <span class="ui-badge">{#if stage.field}<FieldIcon name={stage.field} size={14} />{L(...CARD_GROUPS[stage.field])} +{FIELD}{:else}{L('Neutrales Feld', 'Neutral field')}{/if}</span>
    {#if stage.edge}<span class="ui-badge warn">{L('Heimvorteil Gegner', 'Opponent edge')} +{stage.edge}</span>{/if}
  </div>

  <section>
    <h3>{L('Belohnung', 'Reward')}</h3>
    {#if done}<span class="muted small">{L('Schon geschafft, keine Belohnung mehr.', 'Already beaten, no more reward.')}</span>
    {:else}
      <span class="chips">
        {#if stage.credits}<span class="ui-badge"><CardIcon name="credits" size={14} />{fmt(stage.credits)}</span>{/if}
        {#if stage.shards}<span class="ui-badge"><CardIcon name="shard" size={14} />{stage.shards}</span>{/if}
        {#if stage.pack}<span class="ui-badge gold"><CardIcon name="pack" size={14} />{packName(stage.pack)}</span>{/if}
      </span>
    {/if}
  </section>

  {#if stage.bot?.length}
    <section>
      <h3>{L('Bot-Deck', 'Bot deck')} <span class="ui-badge neutral mono">{deckCost(stage.bot)}/{budget}</span></h3>
      {@render thumbs(stage.bot)}
    </section>
  {/if}

  <section>
    <h3>{L('Dein Deck', 'Your deck')}</h3>
    <div class="decks" role="radiogroup" aria-label={L('Deck wählen', 'Pick a deck')}>
      {#each data.decks as x (x.slot)}
        <button class="deck" role="radio" aria-checked={slot === x.slot} class:sel={slot === x.slot} disabled={!usable(x)} onclick={() => (chosen = x.slot)}>
          <span class="dh"><b>{x.name}</b>
            {#if left(x)}<span class="ui-badge warn mono"><CardIcon name="clock" size={13} />{L('ruht noch', 'rests')} {mmss(left(x))}</span>
            {:else if missing(x.cards)}<span class="ui-badge warn">{L('Karte fehlt', 'Card missing')}</span>
            {:else if deckCost(x.cards) > budget}<span class="ui-badge warn">{L('Über Budget', 'Over budget')}</span>
            {:else}<span class="ui-badge neutral mono">{deckCost(x.cards)}/{budget}</span>{/if}
          </span>
          {@render thumbs(x.cards)}
        </button>
      {/each}
      <button class="deck" role="radio" aria-checked={slot === 0} class:sel={slot === 0} onclick={() => (chosen = 0)}>
        <span class="dh"><b>{L('Leihdeck', 'Loan deck')}</b><span class="ui-badge">{L('ruht nie', 'never rests')}</span></span>
        {@render thumbs(data.loan)}
      </button>
    </div>
  </section>

  <button class="btn primary go" bind:this={go} disabled={busy || !ok} onclick={() => onstart(slot)}>{L('Duell starten', 'Start duel')}</button>
</div>

<style>
  .back { position: fixed; inset: 0; z-index: 90; background: #0009; animation: fade .25s var(--ease-snap) backwards; }
  .sheet { position: fixed; z-index: 91; left: 50%; bottom: 0; transform: translateX(-50%); width: min(560px, 100%); max-height: 88dvh; overflow-y: auto; display: grid; gap: 14px; padding: 18px 16px calc(18px + env(safe-area-inset-bottom)); border-radius: 22px 22px 0 0; background: var(--surface); border: 1px solid var(--line-2); border-bottom: 0; box-shadow: 0 -20px 50px -20px #000c; animation: up .45s var(--spring-snappy) backwards; }
  @media (min-width: 700px) { .sheet { bottom: auto; top: 50%; transform: translate(-50%, -50%); border-radius: 22px; border-bottom: 1px solid var(--line-2); animation-name: pop; } }
  header { display: flex; align-items: center; gap: 12px; }
  header > div { flex: 1; min-width: 0; }
  h2 { margin: 0; font-size: 1.2rem; letter-spacing: -.01em; }
  h3 { margin: 0 0 8px; display: flex; align-items: center; gap: 8px; font-size: .78rem; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); }
  .ico { display: grid; place-items: center; width: 52px; height: 52px; border-radius: 50%; border: 2px solid var(--accent); color: var(--accent); background: color-mix(in srgb, var(--accent) 12%, transparent); flex: none; }
  .ico.boss { border-color: var(--gold); color: var(--gold); background: color-mix(in srgb, var(--gold) 14%, transparent); }
  .x { margin-left: auto; font-size: 1.2rem; line-height: 1; min-width: 36px; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .small { font-size: .85rem; }
  .thumbs { display: flex; flex-wrap: wrap; gap: 4px; pointer-events: none; }
  .decks { display: grid; gap: 8px; }
  .deck { display: grid; gap: 8px; justify-items: start; padding: 10px 12px; border-radius: 14px; border: 1px solid var(--line-2); background: var(--surface-2); color: var(--text); font: inherit; text-align: left; cursor: pointer; transition: border-color .2s var(--ease-snap), transform .25s var(--spring-snappy); }
  .deck.sel { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent); }
  .deck:disabled { opacity: .55; cursor: default; }
  .dh { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .go { min-height: 50px; }
  @keyframes fade { from { opacity: 0; } }
  @keyframes up { from { transform: translate(-50%, 40%); opacity: 0; } }
  @keyframes pop { from { transform: translate(-50%, -45%) scale(.96); opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .back, .sheet { animation: none; } .deck { transition: none; } }
</style>
