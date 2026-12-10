<script lang="ts">
  // Sheet for one campaign stage: opponent, field, bot deck, reward, deck choice and the start button.
  import BetlyCard from '../BetlyCard.svelte';
  import CardIcon from '../CardIcon.svelte';
  import DeckPicker from './DeckPicker.svelte';
  import FieldIcon from './FieldIcon.svelte';
  import { CARD_GROUPS } from '../../lib/cardSet1';
  import { collection, PACKS } from '../../lib/cards.svelte';
  import { FIELD } from '../../games/duel';
  import { BUDGET, L, bonusOf, cardFinal, deckCost, fmt, finalOf, statLabel, DEF, type Stage, type State } from './rules';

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
  const mine = $derived(slot === 0 ? data.loan : data.decks.find((x) => x.slot === slot)?.cards ?? []);
  const lockedSlots = $derived([3, 4, 5].filter((n) => n > (data.slots?.open ?? 2) && !data.decks.some((x) => x.slot === n)));

  let vw = $state(1000);
  const cw = $derived(vw < 560 ? 84 : 108);
  let go: HTMLButtonElement | undefined;
  $effect(() => { go?.focus(); });
</script>

<svelte:window bind:innerWidth={vw} onkeydown={(e) => { if (e.key === 'Escape') onclose(); }} />

<!-- every card with the three values it has on this field (group +6 and field +10 included) -->
{#snippet thumbs(ids: string[], foe: boolean)}
  <span class="thumbs">
    {#each ids as id (id)}
      {@const b = bonusOf(id, ids, stage.field)}
      {@const f = finalOf(id, ids, stage.field)}
      <span class="tc" style="--cw:{cw}">
        <span class="cd"><BetlyCard card={cardFinal(id, ids, stage.field)} width={cw} strength={0} />{#if b.field}<i class="ui-badge" title={L('Feld-Bonus', 'Field bonus')}>+{b.field}</i>{/if}</span>
        <span class="nv">{#each f as v, i (i)}<span class:up={b.field + b.group > 0}><small>{statLabel(DEF[id], i)}</small><b class="mono">{v + (foe ? stage.edge : 0)}</b></span>{/each}</span>
      </span>
    {/each}
  </span>
{/snippet}

<div class="back" role="presentation" onclick={onclose}></div>
<div class="sheet" role="dialog" aria-modal="true" aria-label={L(stage.name_de, stage.name_en)}>
  <button class="btn sm x" onclick={onclose} aria-label={L('Schliessen', 'Close')}>×</button>
  <div class="body">
    <header>
      <span class="ico" class:boss><FieldIcon name={boss ? 'crown' : stage.field} size={44} /></span>
      <small class="muted">{L('Stufe', 'Stage')} {stage.n}{boss ? ' · Boss' : ''}</small>
      <h2>{L(stage.name_de, stage.name_en)}</h2>
      <div class="chips">
        <span class="ui-badge">{#if stage.field}<FieldIcon name={stage.field} size={14} />{L(...CARD_GROUPS[stage.field])} +{FIELD}{:else}{L('Neutrales Feld', 'Neutral field')}{/if}</span>
        {#if stage.edge}<span class="ui-badge warn">{L('Heimvorteil Gegner', 'Opponent edge')} +{stage.edge}</span>{/if}
        {#if done}<span class="ui-badge neutral">{L('Schon geschafft, keine Belohnung mehr', 'Already beaten, no more reward')}</span>
        {:else}
          {#if stage.credits}<span class="ui-badge gold"><CardIcon name="credits" size={14} />{fmt(stage.credits)}</span>{/if}
          {#if stage.shards}<span class="ui-badge gold"><CardIcon name="shard" size={14} />{stage.shards}</span>{/if}
          {#if stage.pack}<span class="ui-badge gold"><CardIcon name="pack" size={14} />{packName(stage.pack)}</span>{/if}
        {/if}
      </div>
      {#if stage.field}<p class="hint"><b>+{FIELD}</b> {L(`auf alle drei Werte jeder Karte der Gruppe ${L(...CARD_GROUPS[stage.field])}`, `on all three values of every ${L(...CARD_GROUPS[stage.field])} card`)}</p>{/if}
    </header>

    {#if stage.bot?.length}
      <section>
        <h3>{L('Gegner', 'Opponent')} <span class="ui-badge neutral mono">{deckCost(stage.bot)}/{budget}</span></h3>
        {@render thumbs(stage.bot, true)}
      </section>
    {/if}

    <section>
      <h3>{L('Dein Deck', 'Your deck')}</h3>
      <div class="pick"><DeckPicker decks={data.decks} value={slot} onpick={(n) => (chosen = n)} loan={data.loan} {budget} {lockedSlots} /></div>
      {#if mine.length}<div class="mine">{@render thumbs(mine, false)}</div>{/if}
    </section>
  </div>

  <footer><button class="btn primary go" bind:this={go} disabled={busy || !ok} onclick={() => onstart(slot)}>{L('Duell starten', 'Start duel')}</button></footer>
</div>

<style>
  .back { position: fixed; inset: 0; z-index: 300; background: #0009; animation: fade .25s var(--ease-snap) backwards; }
  .sheet { position: fixed; z-index: 301; left: 50%; bottom: 0; transform: translateX(-50%); width: min(800px, 100%); max-height: 92dvh; display: flex; flex-direction: column; border-radius: 22px 22px 0 0; background: var(--surface); border: 1px solid var(--line-2); border-bottom: 0; box-shadow: 0 -20px 50px -20px #000c; animation: up .45s var(--spring-snappy) backwards; }
  @media (min-width: 700px) { .sheet { bottom: auto; top: 50%; transform: translate(-50%, -50%); max-height: 90dvh; border-radius: 22px; border-bottom: 1px solid var(--line-2); animation-name: pop; } }
  .body { overflow-y: auto; display: grid; gap: 20px; padding: 22px 16px 8px; text-align: center; }
  footer { padding: 10px 16px calc(14px + env(safe-area-inset-bottom)); border-top: 1px solid var(--line); }
  .x { position: absolute; right: 10px; top: 10px; z-index: 1; font-size: 1.2rem; line-height: 1; min-width: 36px; }
  header { display: grid; justify-items: center; gap: 6px; }
  h2 { margin: 0; font-size: 1.5rem; letter-spacing: -.01em; }
  h3 { margin: 0 0 10px; display: flex; align-items: center; justify-content: center; gap: 8px; font-size: .78rem; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); }
  .ico { display: grid; place-items: center; width: 76px; height: 76px; border-radius: 50%; border: 2px solid var(--accent); color: var(--accent); background: color-mix(in srgb, var(--accent) 12%, transparent); }
  .ico.boss { border-color: var(--gold); color: var(--gold); background: color-mix(in srgb, var(--gold) 14%, transparent); }
  .chips { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; }
  .hint { margin: 2px 0 0; padding: 4px 12px; border-radius: 999px; background: color-mix(in srgb, var(--gold) 14%, transparent); border: 1px solid color-mix(in srgb, var(--gold) 45%, transparent); font-size: .85rem; }
  .hint b { color: var(--gold); }
  .pick { display: flex; justify-content: center; margin-bottom: 12px; }
  .pick :global(.trigger) { width: min(420px, 100%); }
  .thumbs { display: flex; flex-wrap: wrap; justify-content: center; gap: 12px 10px; pointer-events: none; }
  .tc { display: grid; justify-items: center; gap: 6px; width: calc(var(--cw) * 1px); }
  .cd { position: relative; line-height: 0; }
  .cd .ui-badge { position: absolute; top: -6px; right: -6px; padding: 0 5px; font-size: .64rem; font-style: normal; background: var(--surface); line-height: 1.5; }
  .nv { display: grid; gap: 3px; width: 100%; }
  .nv span { display: flex; align-items: baseline; justify-content: space-between; gap: 4px; min-width: 0; padding: 1px 6px; border-radius: 8px; background: var(--bg-2); border: 1px solid var(--line); }
  .nv small { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: .62rem; line-height: 1.3; letter-spacing: -.01em; color: var(--muted); line-height: 1.3; }
  .nv b { font-size: .95rem; line-height: 1.1; }
  .nv .up b { color: var(--gold); }
  .go { width: 100%; min-height: 50px; }
  @keyframes fade { from { opacity: 0; } }
  @keyframes up { from { transform: translate(-50%, 40%); opacity: 0; } }
  @keyframes pop { from { transform: translate(-50%, -45%) scale(.96); opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .back, .sheet { animation: none; } }
</style>
