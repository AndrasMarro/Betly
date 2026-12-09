<script lang="ts">
  // Campaign: a winding path from top to bottom, round stage nodes (bosses 4/8/12 bigger, with a crown).
  import CardIcon from '../CardIcon.svelte';
  import FieldIcon from './FieldIcon.svelte';
  import StageSheet from './StageSheet.svelte';
  import { PACKS } from '../../lib/cards.svelte';
  import { L, fmt, SLOTS_DEFAULT, type State } from './rules';

  let { data, now, busy, onstart, sel = $bindable(null) }: { data: State; now: number; busy: boolean; onstart: (stage: number, slot: number) => void; sel?: number | null } = $props();

  const ROW = 118;
  const stages = $derived(data.stages);
  const unlock = $derived(Object.entries((data.slots ?? SLOTS_DEFAULT).unlock).map(([slot, n]) => [n, slot] as const));
  // centred on the bosses (4, 8, 12): right, middle, left, middle, ...
  const xs = $derived(stages.map((_, i) => 50 + 27 * Math.sin((i + 1) * Math.PI / 2)));
  const y = (i: number) => i * ROW + ROW / 2;
  const cleared = (n: number) => data.cleared.includes(n);
  const open = (n: number) => n === 1 || cleared(n - 1) || cleared(n);
  const seg = (i: number) => `M${xs[i]} ${y(i)}C${xs[i]} ${y(i) + ROW * 0.55} ${xs[i + 1]} ${y(i + 1) - ROW * 0.55} ${xs[i + 1]} ${y(i + 1)}`;
  const packName = (id: string) => { const p = PACKS.find((x) => x.id === id); return p ? L(p.name[0], p.name[1]) + '-Pack' : id; };
  // the label sits beside the node, on the side with more room (a middle node: away from the next bend)
  const right = (i: number) => (xs[i] < 45 ? true : xs[i] > 55 ? false : (xs[i + 1] ?? 0) > xs[i] ? false : true);

  const stage = $derived(stages.find((s) => s.n === sel));
</script>

<div class="ui-head"><h2>{L('Kampagne', 'Campaign')}</h2><span class="ui-sub muted mono">{data.cleared.length}/{stages.length}</span></div>

<div class="path" style="height:{stages.length * ROW}px">
  <svg viewBox="0 0 100 {stages.length * ROW}" preserveAspectRatio="none" aria-hidden="true">
    {#each stages.slice(0, -1) as s, i (s.n)}
      <path d={seg(i)} class="rail" />
      {#if cleared(s.n)}<path d={seg(i)} class="rail on" />{/if}
    {/each}
  </svg>
  {#each stages as s, i (s.n)}
    {@const done = cleared(s.n)}
    {@const can = open(s.n)}
    {@const boss = s.n % 4 === 0}
    {@const slotAt = unlock.find(([n]) => n === s.n)}
    <div class="st" class:flip={!right(i)} style="left:{xs[i]}%;top:{y(i)}px">
      <button class="node" class:done class:next={can && !done} class:boss class:locked={!can} disabled={!can} onclick={() => (sel = s.n)}
        aria-label="{L('Stufe', 'Stage')} {s.n}: {L(s.name_de, s.name_en)}{done ? ', ' + L('geschafft', 'done') : !can ? ', ' + L('gesperrt', 'locked') : ''}">
        {#if boss}<span class="crown"><FieldIcon name="crown" size={26} /></span>{/if}
        <FieldIcon name={s.field} size={boss ? 36 : 28} />
        <b class="num mono">{s.n}</b>
        {#if done}<span class="badge ok"><CardIcon name="check" size={13} /></span>{:else if !can}<span class="badge"><CardIcon name="lock" size={12} /></span>{/if}
      </button>
      <div class="lab">
        <b>{L(s.name_de, s.name_en)}</b>
        {#if done}<small class="muted">{L('geschafft', 'done')}</small>
        {:else}
          <span class="chips">
            {#if s.credits}<span class="ui-badge"><CardIcon name="credits" size={12} />{fmt(s.credits)}</span>{/if}
            {#if s.shards}<span class="ui-badge"><CardIcon name="shard" size={12} />{s.shards}</span>{/if}
            {#if s.pack}<span class="ui-badge gold"><CardIcon name="pack" size={12} />{packName(s.pack)}</span>{/if}
          </span>
        {/if}
        {#if slotAt}<span class="ui-badge accent"><CardIcon name="key" size={12} />{L(`schaltet Deck-Platz ${slotAt[1]} frei`, `unlocks deck slot ${slotAt[1]}`)}</span>{/if}
      </div>
    </div>
  {/each}
</div>

{#if stage}
  <StageSheet {stage} {data} {now} {busy} done={cleared(stage.n)} onclose={() => (sel = null)} onstart={(slot) => { const n = stage.n; sel = null; onstart(n, slot); }} />
{/if}

<style>
  .path { position: relative; width: min(400px, 100%); margin: 6px auto 0; }
  svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
  .rail { fill: none; stroke: var(--line-2); stroke-width: 6; stroke-linecap: round; stroke-dasharray: 1 11; vector-effect: non-scaling-stroke; }
  .rail.on { stroke: var(--gold); stroke-dasharray: none; stroke-width: 5; opacity: .9; }
  .st { position: absolute; width: 0; height: 0; }
  .node { position: absolute; left: -32px; top: -32px; z-index: 2; display: grid; place-items: center; width: 64px; height: 64px; border-radius: 50%; border: 3px solid var(--accent); background: radial-gradient(circle at 35% 28%, color-mix(in srgb, var(--accent) 34%, var(--surface-2)), var(--surface-2) 70%); color: var(--accent); font: inherit; cursor: pointer; box-shadow: 0 6px 0 -1px color-mix(in srgb, var(--accent) 45%, #000), 0 10px 18px -8px #000b; transition: transform .3s var(--spring-snappy), box-shadow .2s var(--ease-snap); }
  .node.boss { left: -43px; top: -43px; width: 86px; height: 86px; border-color: var(--gold); color: var(--gold); background: radial-gradient(circle at 35% 28%, color-mix(in srgb, var(--gold) 38%, var(--surface-2)), var(--surface-2) 70%); box-shadow: 0 7px 0 -1px color-mix(in srgb, var(--gold) 45%, #000), 0 12px 22px -8px #000b; }
  .node.done { background: linear-gradient(160deg, color-mix(in srgb, var(--gold) 90%, #fff), var(--gold)); border-color: color-mix(in srgb, var(--gold) 80%, #fff); color: #2a1d02; box-shadow: 0 6px 0 -1px color-mix(in srgb, var(--gold) 55%, #000), 0 10px 18px -8px #000b; }
  .node.locked { border-color: var(--line-2); color: var(--muted); background: var(--bg-2); box-shadow: 0 5px 0 -1px var(--line-2); opacity: .75; cursor: default; }
  .node.next { animation: pulse 2.2s var(--ease-snap) infinite; }
  .node:active:not(:disabled) { transform: translateY(3px); }
  .node:focus-visible { outline: 3px solid var(--text); outline-offset: 3px; }
  .crown { position: absolute; top: -22px; left: 50%; transform: translateX(-50%); color: var(--gold); filter: drop-shadow(0 2px 2px #000a); }
  .node.done .crown { color: #fff2b8; }
  .num { position: absolute; left: -4px; top: -4px; display: grid; place-items: center; min-width: 22px; height: 22px; border-radius: 999px; background: var(--surface); color: var(--text); border: 2px solid currentColor; font-size: .72rem; }
  .badge { position: absolute; right: -4px; bottom: -4px; display: grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; background: var(--surface); color: var(--muted); border: 2px solid var(--line-2); }
  .badge.ok { background: var(--c-t, #3fb871); color: #fff; border-color: var(--surface); }
  .lab { position: absolute; left: 48px; top: 0; transform: translateY(-50%); width: clamp(120px, 38vw, 170px); display: grid; gap: 4px; justify-items: start; }
  .flip .lab { left: auto; right: 48px; justify-items: end; text-align: right; }
  .node.boss ~ .lab { left: 58px; }
  .flip .node.boss ~ .lab { right: 58px; left: auto; }
  .lab b { font-size: .95rem; line-height: 1.2; }
  .chips { display: flex; flex-wrap: wrap; gap: 4px; }
  .flip .chips { justify-content: flex-end; }
  .lab :global(.ui-badge) { font-size: .68rem; padding: 2px 8px; white-space: normal; }
  .lab small { font-size: .75rem; }
  @keyframes pulse { 0%, 100% { box-shadow: 0 6px 0 -1px color-mix(in srgb, var(--accent) 45%, #000), 0 10px 18px -8px #000b, 0 0 0 0 color-mix(in srgb, var(--accent) 55%, transparent); } 50% { box-shadow: 0 6px 0 -1px color-mix(in srgb, var(--accent) 45%, #000), 0 10px 18px -8px #000b, 0 0 0 10px transparent; } }
  @media (hover: hover) and (pointer: fine) { .node:hover:not(:disabled) { transform: translateY(-3px) scale(1.04); } }
  @media (prefers-reduced-motion: reduce) { .node { transition: none; animation: none !important; } }
</style>
