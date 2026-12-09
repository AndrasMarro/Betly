<script lang="ts">
  // Campaign: a winding path from top to bottom, round stage nodes (bosses 4/8/12 bigger, with a crown).
  import CardIcon from '../CardIcon.svelte';
  import FieldIcon from './FieldIcon.svelte';
  import StageSheet from './StageSheet.svelte';
  import { CARD_GROUPS } from '../../lib/cardSet1';
  import { PACKS } from '../../lib/cards.svelte';
  import { L, fmt, SLOTS_DEFAULT, type State } from './rules';

  let { data, now, busy, onstart, sel = $bindable(null) }: { data: State; now: number; busy: boolean; onstart: (stage: number, slot: number) => void; sel?: number | null } = $props();

  const ROW = 134;
  let pw = $state(390);
  const stages = $derived(data.stages);
  const unlock = $derived(Object.entries((data.slots ?? SLOTS_DEFAULT).unlock).map(([slot, n]) => [n, slot] as const));
  // centred on the bosses (4, 8, 12): right, middle, left, middle, ...
  const xs = $derived(stages.map((_, i) => 50 + (pw < 560 ? 27 : pw < 900 ? 31 : 34) * Math.sin((i + 1) * Math.PI / 2)));
  const y = (i: number) => i * ROW + ROW / 2;
  const cleared = (n: number) => data.cleared.includes(n);
  const open = (n: number) => n === 1 || cleared(n - 1) || cleared(n);
  const seg = (i: number) => `M${xs[i]} ${y(i)}C${xs[i]} ${y(i) + ROW * 0.55} ${xs[i + 1]} ${y(i + 1) - ROW * 0.55} ${xs[i + 1]} ${y(i + 1)}`;
  const packName = (id: string) => { const p = PACKS.find((x) => x.id === id); return p ? L(p.name[0], p.name[1]) + '-Pack' : id; };
  // the label sits beside the node, on the side with more room (a middle node: away from the next bend)
  const right = (i: number) => (xs[i] < 45 ? true : xs[i] > 55 ? false : (xs[i + 1] ?? 0) > xs[i] ? false : true);

  // the first stage not beaten yet (and open): it gets the info card instead of the small label
  const cur = $derived(stages.find((s) => !cleared(s.n) && open(s.n))?.n ?? 0);
  // zones: runs of stages with the same field group, each with its own landscape
  const zones = $derived.by(() => {
    const out: { field: string; from: number; to: number }[] = [];
    stages.forEach((s, i) => {
      const f = s.field ?? 'place', z = out[out.length - 1];
      if (z && z.field === f) z.to = i; else out.push({ field: f, from: i, to: i });
    });
    return out;
  });
  const fieldName = (f: string | null) => (f && f in CARD_GROUPS ? L(...CARD_GROUPS[f as keyof typeof CARD_GROUPS]) : '');

  // side and width of a label: the current stage takes the side with more room; no label may run past the edge
  const toRight = (i: number) => (stages[i].n === cur && Math.abs(xs[i] - 50) > 1 ? xs[i] < 50 : right(i));
  const labW = (i: number, boss: boolean) => Math.max(100, Math.min(pw < 700 ? 190 : 210, (pw * (toRight(i) ? 100 - xs[i] : xs[i])) / 100 - (boss ? 66 : 52) - 6));

  const stage = $derived(stages.find((s) => s.n === sel));
</script>

<div class="ui-head"><h2>{L('Kampagne', 'Campaign')}</h2><span class="ui-sub muted mono">{data.cleared.length}/{stages.length}</span></div>

<div class="path" style="height:{stages.length * ROW}px" bind:clientWidth={pw}>
  {#each zones as z (z.from)}
    <div class="zone z-{z.field}" style="top:{z.from * ROW}px;height:{(z.to - z.from + 1) * ROW}px" aria-hidden="true">
      {#each stages.slice(z.from, z.to + 1) as s, j (s.n)}
        {@const i = z.from + j}
        <span class="deco" class:l={xs[i] >= 50} style="top:{(j + 0.5) * ROW}px;--r:{(i % 3 - 1) * 9}deg"><FieldIcon name={z.field} size={pw < 560 ? 62 : 92} /></span>
      {/each}
    </div>
  {/each}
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
    <div class="st" class:flip={!toRight(i)} style="left:{xs[i]}%;top:{y(i)}px">
      <button class="node" class:done class:next={can && !done} class:boss class:locked={!can} disabled={!can} onclick={() => (sel = s.n)}
        aria-label="{L('Stufe', 'Stage')} {s.n}: {L(s.name_de, s.name_en)}{done ? ', ' + L('geschafft', 'done') : !can ? ', ' + L('gesperrt', 'locked') : ''}">
        {#if boss}<span class="crown"><FieldIcon name="crown" size={30} /></span>{/if}
        <FieldIcon name={s.field} size={boss ? 44 : 32} />
        <b class="num mono">{s.n}</b>
        {#if done}<span class="badge ok"><CardIcon name="check" size={13} /></span>{:else if !can}<span class="badge"><CardIcon name="lock" size={12} /></span>{/if}
      </button>
      <div class="lab" class:cur={s.n === cur} style="width:{labW(i, boss)}px">
        <b>{L(s.name_de, s.name_en)}</b>
        {#if s.n === cur}
          <span class="chips">
            <span class="ui-badge neutral"><FieldIcon name={s.field} size={12} />{fieldName(s.field)}</span>
            {#if s.edge}<span class="ui-badge warn" title={L('Gegner startet mit Vorsprung', 'The opponent starts ahead')}>{L('Gegner', 'Foe')} +{s.edge}</span>{/if}
          </span>
        {/if}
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
  .path { position: relative; isolation: isolate; width: 100%; max-width: 1100px; margin: 6px auto 0; border-radius: 20px; overflow: hidden; }
  svg { position: absolute; inset: 0; z-index: 1; width: 100%; height: 100%; overflow: visible; }
  .rail { fill: none; stroke: color-mix(in srgb, var(--text) 30%, transparent); stroke-width: 8; stroke-linecap: round; stroke-dasharray: 1 14; vector-effect: non-scaling-stroke; }
  .rail.on { stroke: var(--gold); stroke-dasharray: none; stroke-width: 8; opacity: .95; filter: drop-shadow(0 0 5px color-mix(in srgb, var(--gold) 60%, transparent)); }

  /* landscape zones: soft tinted band with its own pattern per field group */
  .zone { --t: #8a8f9a; position: absolute; left: 0; right: 0; z-index: 0; overflow: hidden; pointer-events: none;
    background: linear-gradient(180deg, transparent, color-mix(in srgb, var(--t) 20%, transparent) 14%, color-mix(in srgb, var(--t) 20%, transparent) 86%, transparent); }
  .zone::before { content: ''; position: absolute; inset: 0; opacity: .5; -webkit-mask-image: linear-gradient(180deg, transparent, #000 14%, #000 86%, transparent); mask-image: linear-gradient(180deg, transparent, #000 14%, #000 86%, transparent); }
  .z-tank { --t: #c9a25c; } .z-tank::before { background: radial-gradient(circle, color-mix(in srgb, var(--t) 70%, transparent) 1.5px, transparent 2px) 0 0 / 22px 22px, radial-gradient(circle, color-mix(in srgb, var(--t) 45%, transparent) 3px, transparent 3.5px) 11px 11px / 44px 44px; }
  .z-arcade { --t: #b45cff; } .z-arcade::before { background: linear-gradient(color-mix(in srgb, var(--t) 45%, transparent) 1px, transparent 1px) 0 0 / 28px 28px, linear-gradient(90deg, color-mix(in srgb, #19e6ff 40%, transparent) 1px, transparent 1px) 0 0 / 28px 28px; }
  .z-slot { --t: #e8b73a; } .z-slot::before { background: repeating-linear-gradient(135deg, color-mix(in srgb, var(--t) 40%, transparent) 0 6px, transparent 6px 26px); }
  .z-derby { --t: #4fae5b; } .z-derby::before { background: repeating-linear-gradient(90deg, color-mix(in srgb, var(--t) 38%, transparent) 0 30px, transparent 30px 60px); }
  .z-cards { --t: #2f8f66; } .z-cards::before { background: linear-gradient(45deg, color-mix(in srgb, var(--t) 40%, transparent) 25%, transparent 25% 75%, color-mix(in srgb, var(--t) 40%, transparent) 75%) 0 0 / 30px 30px, linear-gradient(45deg, color-mix(in srgb, var(--t) 40%, transparent) 25%, transparent 25% 75%, color-mix(in srgb, var(--t) 40%, transparent) 75%) 15px 15px / 30px 30px; opacity: .3; }
  .z-doodle { --t: #d8c7a0; } .z-doodle::before { background: repeating-linear-gradient(180deg, transparent 0 25px, color-mix(in srgb, #5b8fd8 50%, transparent) 25px 26px); }
  .deco { position: absolute; right: 2.5%; color: var(--t); opacity: .3; transform: translateY(-50%) rotate(var(--r)); filter: drop-shadow(0 0 12px color-mix(in srgb, var(--t) 50%, transparent)); }
  .deco.l { right: auto; left: 2.5%; }

  .st { position: absolute; width: 0; height: 0; z-index: 2; }
  .node { position: absolute; left: -36px; top: -36px; z-index: 2; display: grid; place-items: center; width: 72px; height: 72px; border-radius: 50%; border: 3px solid var(--accent); background: radial-gradient(circle at 35% 28%, color-mix(in srgb, var(--accent) 34%, var(--surface-2)), var(--surface-2) 70%); color: var(--accent); font: inherit; cursor: pointer; box-shadow: 0 6px 0 -1px color-mix(in srgb, var(--accent) 45%, #000), 0 12px 20px -8px #000b; transition: transform .3s var(--spring-snappy), box-shadow .2s var(--ease-snap); }
  .node::after { content: ''; position: absolute; left: 14%; top: 8%; width: 46%; height: 30%; border-radius: 50%; background: linear-gradient(180deg, #fff6, transparent); transform: rotate(-24deg); pointer-events: none; }
  .node.boss { left: -50px; top: -50px; width: 100px; height: 100px; border-width: 4px; border-color: var(--gold); color: var(--gold); background: radial-gradient(circle at 35% 28%, color-mix(in srgb, var(--gold) 42%, var(--surface-2)), var(--surface-2) 70%); box-shadow: 0 8px 0 -1px color-mix(in srgb, var(--gold) 45%, #000), 0 0 0 6px color-mix(in srgb, var(--gold) 18%, transparent), 0 0 26px color-mix(in srgb, var(--gold) 45%, transparent), 0 14px 24px -8px #000b; }
  .node.done { background: linear-gradient(160deg, color-mix(in srgb, var(--gold) 90%, #fff), var(--gold)); border-color: color-mix(in srgb, var(--gold) 80%, #fff); color: #2a1d02; box-shadow: 0 6px 0 -1px color-mix(in srgb, var(--gold) 55%, #000), 0 12px 20px -8px #000b; }
  .node.boss.done { box-shadow: 0 8px 0 -1px color-mix(in srgb, var(--gold) 55%, #000), 0 0 0 6px color-mix(in srgb, var(--gold) 25%, transparent), 0 14px 24px -8px #000b; }
  .node.locked { border-color: var(--line-2); color: var(--muted); background: var(--bg-2); box-shadow: 0 5px 0 -1px var(--line-2); opacity: .8; cursor: default; }
  .node.locked::after { display: none; }
  .node.next { animation: pulse 2.2s var(--ease-snap) infinite; }
  .node:active:not(:disabled) { transform: translateY(3px); }
  .node:focus-visible { outline: 3px solid var(--text); outline-offset: 3px; }
  .crown { position: absolute; top: -28px; left: 50%; transform: translateX(-50%); color: var(--gold); filter: drop-shadow(0 2px 2px #000a) drop-shadow(0 0 8px color-mix(in srgb, var(--gold) 60%, transparent)); }
  .node.done .crown { color: #fff2b8; }
  .num { position: absolute; left: -4px; top: -4px; display: grid; place-items: center; min-width: 24px; height: 24px; border-radius: 999px; background: var(--surface); color: var(--text); border: 2px solid currentColor; font-size: .76rem; }
  .badge { position: absolute; right: -4px; bottom: -4px; display: grid; place-items: center; width: 26px; height: 26px; border-radius: 50%; background: var(--surface); color: var(--muted); border: 2px solid var(--line-2); }
  .badge.ok { background: var(--c-t, #3fb871); color: #fff; border-color: var(--surface); }
  .lab { position: absolute; left: 52px; top: 0; transform: translateY(-50%); display: grid; gap: 4px; justify-items: start; }
  .flip .lab { left: auto; right: 52px; justify-items: end; text-align: right; }
  .node.boss ~ .lab { left: 66px; }
  .flip .node.boss ~ .lab { right: 66px; left: auto; }
  .lab.cur { padding: 10px 12px; border-radius: 16px; background: color-mix(in srgb, var(--surface) 92%, transparent); border: 1px solid color-mix(in srgb, var(--accent) 55%, var(--line-2)); box-shadow: 0 10px 24px -12px #000c; backdrop-filter: blur(4px); }
  .lab b { font-size: .95rem; line-height: 1.2; }
  .lab.cur b { font-size: 1.02rem; }
  .chips { display: flex; flex-wrap: wrap; gap: 4px; }
  .flip .chips { justify-content: flex-end; }
  .lab :global(.ui-badge) { font-size: .68rem; padding: 2px 8px; white-space: normal; }
  .lab small { font-size: .75rem; }
  @keyframes pulse { 0%, 100% { box-shadow: 0 6px 0 -1px color-mix(in srgb, var(--accent) 45%, #000), 0 12px 20px -8px #000b, 0 0 0 0 color-mix(in srgb, var(--accent) 55%, transparent); } 50% { box-shadow: 0 6px 0 -1px color-mix(in srgb, var(--accent) 45%, #000), 0 12px 20px -8px #000b, 0 0 0 12px transparent; } }
  @media (min-width: 700px) { .lab b { font-size: 1.05rem; } }
  @media (hover: hover) and (pointer: fine) { .node:hover:not(:disabled) { transform: translateY(-3px) scale(1.04); } }
  @media (prefers-reduced-motion: reduce) { .node { transition: none; animation: none !important; } }
</style>
