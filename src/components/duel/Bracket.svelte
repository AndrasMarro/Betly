<script lang="ts">
  // Bracket of eight (four left, four right, the winner in the middle) plus a round list on narrow screens. Used by both tournaments.
  import CardIcon from '../CardIcon.svelte';
  import { L, type Seat } from './rules';

  let { seats, results }: { seats: Seat[]; results: (number | null)[][] } = $props();
  const res = $derived(results);

  type Box = { idx: number | null; out: boolean; win: boolean };
  const team = (i: number | null | undefined) => (i == null ? null : seats[i] ?? null);

  // winners per round: r[0] four quarter finals, r[1] two semi finals, r[2] the final
  const w = (r: number, j: number): number | null => res[r]?.[j] ?? null;
  const col0 = (i: number): Box => ({ idx: i, out: w(0, i >> 1) !== null && w(0, i >> 1) !== i, win: w(0, i >> 1) === i });
  const col1 = (j: number): Box => ({ idx: w(0, j), out: w(0, j) !== null && w(1, j >> 1) !== null && w(1, j >> 1) !== w(0, j), win: w(0, j) !== null && w(1, j >> 1) === w(0, j) });
  const col2 = (s: number): Box => ({ idx: w(1, s), out: w(1, s) !== null && w(2, 0) !== null && w(2, 0) !== w(1, s), win: w(1, s) !== null && w(2, 0) === w(1, s) });
  const champ = $derived<Box>({ idx: w(2, 0), out: false, win: w(2, 0) !== null });

  const left = $derived([[0, 1, 2, 3].map(col0), [0, 1].map(col1), [col2(0)]]);
  const right = $derived([[4, 5, 6, 7].map(col0), [2, 3].map(col1), [col2(1)]]);

  // connector lines in a 700 x 400 box (one column 100 wide, one row 100 high); the right side is mirrored
  type Ln = { d: string; on: boolean };
  const lines = $derived.by(() => {
    const out: Ln[] = [];
    const add = (side: 'l' | 'r', c: number, ys: number[], ym: number, win: boolean[], decided: boolean) => {
      const X = (x: number) => (side === 'l' ? x : 700 - x), x0 = c * 100 + 92;
      ys.forEach((y, i) => out.push({ d: `M${X(x0)} ${y}H${X(x0 + 8)}V${ym}`, on: win[i] }));
      out.push({ d: `M${X(x0 + 8)} ${ym}H${X(x0 + 16)}`, on: decided });
    };
    for (const [side, s] of [['l', left], ['r', right]] as const) {
      s[0].forEach((_, i) => i % 2 === 0 && add(side, 0, [50 + i * 100, 150 + i * 100], 100 + i * 100, [s[0][i].win, s[0][i + 1].win], s[1][i / 2].idx !== null));
      add(side, 1, [100, 300], 200, [s[1][0].win, s[1][1].win], s[2][0].idx !== null);
      add(side, 2, [200], 200, [s[2][0].win], champ.idx !== null);
    }
    return out;
  });

  const ROUND = $derived([L('Viertelfinale', 'Quarter-finals'), L('Halbfinale', 'Semi-finals'), L('Finale', 'Final')]);
  const matches = $derived([
    [0, 1, 2, 3].map((j) => ({ a: 2 * j, b: 2 * j + 1, w: w(0, j) })),
    [0, 1].map((j) => ({ a: w(0, 2 * j), b: w(0, 2 * j + 1), w: w(1, j) })),
    [{ a: w(1, 0), b: w(1, 1), w: w(2, 0) }],
  ]);

</script>

{#snippet tm(b: Box)}
  {@const t = team(b.idx)}
  <div class="tm" class:me={t?.me} class:out={b.out} class:win={b.win} class:empty={!t}>
    <span class="nm">{t ? t.name : '?'}</span>
    {#if t}<span class="ui-badge neutral mono" title={L('Deck-Kosten', 'Deck cost')}>{t.cost}</span>{/if}
  </div>
{/snippet}

<div class="tree" role="group" aria-label={L('Turnierbaum', 'Bracket')}>
  <svg viewBox="0 0 700 400" preserveAspectRatio="none" aria-hidden="true">
    {#each lines as l, i (i)}<path d={l.d} class:on={l.on} />{/each}
  </svg>
  {#each [left, right] as half, h (h)}
    {#each half as col, c (c)}
      {#each col as b, i (i)}
        <div class="cell" style="grid-column:{h === 0 ? c + 1 : 7 - c};grid-row:{c === 0 ? i + 1 : c === 1 ? `${i * 2 + 1} / span 2` : '1 / span 4'}">{@render tm(b)}</div>
      {/each}
    {/each}
  {/each}
  <div class="cell mid" style="grid-column:4;grid-row:1 / span 4">
    <span class="cup" class:on={champ.win}><CardIcon name="trophy" size={30} /></span>
    <small class="muted">{L('Sieger', 'Winner')}</small>
    {@render tm(champ)}
  </div>
</div>

<div class="list">
  {#each matches as round, r (r)}
    <section>
      <h3>{ROUND[r]}</h3>
      {#each round as m, j (j)}
        <div class="match cpanel">
          {#each [m.a, m.b] as p, k (k)}
            <div class="tm" class:me={team(p)?.me} class:win={m.w !== null && m.w === p} class:out={m.w !== null && p !== null && m.w !== p} class:empty={!team(p)}>
              <span class="nm">{team(p)?.name ?? '?'}</span>{#if m.w !== null && m.w === p}<CardIcon name="check" size={14} />{/if}
            </div>
          {/each}
        </div>
      {/each}
    </section>
  {/each}
</div>

<style>
  .tree { position: relative; display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); grid-template-rows: repeat(4, 64px); margin: 0 auto 8px; max-width: 1000px; }
  .tree svg { position: absolute; inset: 0; width: 100%; height: 100%; }
  .tree path { fill: none; stroke: var(--line-2); stroke-width: 2; vector-effect: non-scaling-stroke; stroke-linejoin: round; }
  .tree path.on { stroke: var(--gold); stroke-width: 3; }
  .cell { position: relative; display: grid; align-content: center; padding-inline: 8%; min-width: 0; }
  .cell.mid { justify-items: center; gap: 4px; }
  .cup { color: var(--muted); }
  .cup.on { color: var(--gold); filter: drop-shadow(0 0 10px color-mix(in srgb, var(--gold) 70%, transparent)); }
  .tm { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-width: 0; width: 100%; padding: 6px 8px; border-radius: 10px; background: var(--surface-2); border: 1px solid var(--line-2); font-size: .82rem; font-weight: 600; transition: opacity .3s, border-color .3s; }
  .tm .nm { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tm :global(.ui-badge) { font-size: .65rem; padding: 0 6px; }
  .tm.me { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent); background: color-mix(in srgb, var(--accent) 16%, var(--surface-2)); }
  .tm.win { border-color: var(--gold); }
  .tm.out { opacity: .42; }
  .tm.empty { border-style: dashed; background: none; color: var(--muted); }

  .list { display: none; gap: 14px; }
  .list h3 { margin: 0 0 6px; font-size: .78rem; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); }
  .match { display: grid; gap: 6px; margin-bottom: 8px; padding: 8px; }

  @media (max-width: 760px) {
    .tree { display: none; }
    .list { display: grid; }
    .tm { font-size: .95rem; padding: 10px 12px; }
  }
  @media (prefers-reduced-motion: reduce) { .tm { transition: none; } }
</style>
