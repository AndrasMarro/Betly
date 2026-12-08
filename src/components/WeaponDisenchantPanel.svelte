<script lang="ts">
  import { onDestroy } from 'svelte';
  import { settings } from '../lib/state.svelte';
  import { WEAPONS, WCASES, RCOLOR, RNAME, wvalue, armory, loadArmory, disenchantWeapon, type Weapon } from '../lib/weapons.svelte';
  import CardIcon from './CardIcon.svelte';

  let { art, onclose }: { art: Record<string, string>; onclose: () => void } = $props();
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  let alive = true;
  onDestroy(() => (alive = false));
  const portal = (n: HTMLElement) => { document.body.appendChild(n); return { destroy: () => n.remove() }; };

  const SN = (w: Weapon) => L(...(WCASES.find((c) => c.id === w.set)!.name as readonly [string, string]));
  // preselected: common to rare; epic and legendary stay untouched
  const safe = (w: Weapon) => w.rarity < 3;

  // snapshot at open, so tiles do not vanish while disenchanting
  const weapons = WEAPONS.filter((w) => (armory.qty[w.id] ?? 0) > 1);
  const own = (w: Weapon) => armory.qty[w.id] ?? 0;
  let sel = $state<Record<string, boolean>>(Object.fromEntries(weapons.map((w) => [w.id, safe(w)])));
  let keep = $state<Record<string, number>>(Object.fromEntries(weapons.map((w) => [w.id, 1])));

  let fSet = $state('all');
  let fRar = $state<number[]>([]); // empty = all
  let fMin = $state(2);
  const shown = $derived(weapons.filter((w) => (fSet === 'all' || w.set === fSet) && (!fRar.length || fRar.includes(w.rarity)) && own(w) >= fMin));
  const take = (w: Weapon) => (sel[w.id] ? Math.max(0, own(w) - (keep[w.id] ?? 1)) : 0);
  const sum = $derived(RNAME.map((_, r) => {
    const l = weapons.filter((w) => w.rarity === r);
    return { r, n: l.reduce((a, w) => a + take(w), 0), dust: l.reduce((a, w) => a + take(w) * wvalue(w), 0) };
  }).filter((x) => x.n > 0));
  const total = $derived(sum.reduce((a, x) => a + x.n, 0));
  const totalDust = $derived(sum.reduce((a, x) => a + x.dust, 0));
  const risky = $derived(weapons.some((w) => take(w) > 0 && !safe(w)));

  const pick = (f: (w: Weapon) => boolean) => { for (const w of weapons) sel[w.id] = f(w); };
  const toggleR = (r: number) => (fRar = fRar.includes(r) ? fRar.filter((x) => x !== r) : [...fRar, r]);
  const step = (w: Weapon, k: number) => (keep[w.id] = Math.max(1, Math.min(own(w), (keep[w.id] ?? 1) + k)));

  let sure = $state(false);
  let busy = $state(false);
  let done = $state(0), todo = $state(0);
  let errs = $state<string[]>([]);
  let finished = $state(false);
  $effect(() => { total; sure = false; }); // changing the selection withdraws the confirmation

  async function go() {
    if (busy || !total) return;
    if (!sure) { sure = true; return; }
    const jobs = weapons.map((w) => [w, take(w)] as const).filter(([, n]) => n > 0);
    busy = true; errs = []; done = 0; todo = jobs.length; finished = false;
    for (const [w, n] of jobs) {
      if (!alive) return;
      try { await disenchantWeapon(w.id, n); } catch { errs.push(`${w.name} (×${n})`); }
      done++;
    }
    if (!alive) return;
    await loadArmory().catch(() => {});
    if (!alive) return;
    busy = false; sure = false; finished = true;
    pick(() => false);
  }
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && !busy && onclose()} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="veil" use:portal onclick={() => !busy && onclose()}>
  <div class="panel cpanel" role="dialog" tabindex="-1" aria-modal="true" aria-label={L('Dubletten zerlegen', 'Break down duplicates')} onclick={(e) => e.stopPropagation()}>
    <header>
      <h2><CardIcon name="shard" size={18} /> {L('Dubletten zerlegen', 'Break down duplicates')}</h2>
      <button class="x" disabled={busy} onclick={onclose} aria-label={L('Schliessen', 'Close')}>×</button>
    </header>

    <div class="bar">
      <div class="row">
        <button class="fc" disabled={busy} onclick={() => pick((w) => w.rarity === 0)}>{L('Alle Gewöhnlichen', 'All Common')}</button>
        <button class="fc" disabled={busy} onclick={() => pick((w) => w.rarity <= 1)}>{L('Alles bis Ungewöhnlich', 'Up to Uncommon')}</button>
        <button class="fc" disabled={busy} onclick={() => pick(() => false)}>{L('Nichts', 'None')}</button>
      </div>
      <div class="row">
        <select bind:value={fSet} disabled={busy} aria-label={L('Kiste', 'Crate')}>
          <option value="all">{L('Alle Kisten', 'All crates')}</option>
          {#each WCASES as c (c.id)}<option value={c.id}>{L(c.name[0], c.name[1])}</option>{/each}
        </select>
        <select bind:value={fMin} disabled={busy} aria-label={L('Mindestanzahl', 'Minimum count')}>
          {#each [2, 3, 4, 5, 10] as n}<option value={n}>{L(`ab ×${n}`, `from ×${n}`)}</option>{/each}
        </select>
        {#each RNAME as name, r}
          <button class="fc" class:on={fRar.includes(r)} disabled={busy} aria-pressed={fRar.includes(r)} onclick={() => toggleR(r)}>{L(...name)}</button>
        {/each}
      </div>
    </div>

    <div class="list">
      {#each shown as w (w.id)}
        <div class="tile" class:on={sel[w.id]}>
          <button class="pickb" style:--c={RCOLOR[w.rarity]} disabled={busy} onclick={() => (sel[w.id] = !sel[w.id])} aria-pressed={sel[w.id]} aria-label={w.name}>
            <img src={art[w.id]} alt="" draggable="false" oncontextmenu={(e) => e.preventDefault()} />
            <span class="tick">{sel[w.id] ? '✓' : ''}</span>
          </button>
          <b class="nm">{w.name}</b>
          <small>{L(...RNAME[w.rarity])} · {SN(w)}</small>
          <small class="mono">{L('Besitz', 'Owned')} ×{own(w)}</small>
          <span class="keep">
            <button disabled={busy || keep[w.id] <= 1} onclick={() => step(w, -1)} aria-label="-">−</button>
            <span>{L('behalten', 'keep')} {keep[w.id]}</span>
            <button disabled={busy || keep[w.id] >= own(w)} onclick={() => step(w, 1)} aria-label="+">+</button>
          </span>
        </div>
      {:else}
        <p class="none">{weapons.length ? L('Keine Waffe passt zum Filter.', 'No weapon matches the filter.') : L('Keine Dubletten.', 'No duplicates.')}</p>
      {/each}
    </div>

    <footer>
      <p class="sum">
        {#if sum.length}
          {#each sum as x}<span>{x.n}× {L(...RNAME[x.r])} <em>+{x.dust}</em></span>{/each}
        {:else}{L('Nichts ausgewählt.', 'Nothing selected.')}{/if}
      </p>
      {#if busy}<p class="st">{L('Zerlege', 'Breaking down')} {done}/{todo} …</p>
      {:else if finished && !errs.length}<p class="st ok">{L('Fertig.', 'Done.')}</p>{/if}
      {#if errs.length}<p class="st err">{L('Fehlgeschlagen:', 'Failed:')} {errs.join(', ')}</p>{/if}
      {#if sure && !busy}<p class="st warn">{risky ? L('Achtung: enthält epische oder legendäre Waffen! ', 'Careful: includes epic or legendary weapons! ') : ''}{L('Wirklich zerlegen? Das ist endgültig.', 'Really break down? This cannot be undone.')}</p>{/if}
      <div class="row end">
        {#if sure && !busy}<button class="btn ghost" onclick={() => (sure = false)}>{L('Zurück', 'Back')}</button>{/if}
        <button class="btn primary" disabled={busy || !total} onclick={go}>
          {#if sure}{L('Ja, zerlegen', 'Yes, break down')}{:else}{L(`${total} Waffen zerlegen`, `Break down ${total} weapons`)} <span class="cprice dust">+{totalDust} <CardIcon name="shard" size={15} /></span>{/if}
        </button>
      </div>
    </footer>
  </div>
</div>

<style>
  .veil { position: fixed; inset: 0; z-index: 300; background: rgba(0, 0, 0, .8); backdrop-filter: blur(6px); display: grid; place-items: center; padding: 10px; }
  .panel { width: min(760px, 100%); max-height: calc(100dvh - 20px); display: flex; flex-direction: column; gap: 10px; padding: 14px; border-radius: 18px; overflow: hidden; }
  header { display: flex; align-items: center; justify-content: space-between; }
  h2 { margin: 0; font-size: 1.1rem; display: flex; align-items: center; gap: 8px; }
  .x { background: none; border: 0; color: inherit; font-size: 1.6rem; line-height: 1; cursor: pointer; padding: 0 6px; }
  .bar { display: grid; gap: 8px; }
  .row { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
  .row.end { justify-content: flex-end; }
  .fc, select { font: inherit; font-size: .8rem; padding: 6px 11px; border-radius: 999px; border: 1px solid var(--line); background: var(--bg-2); color: var(--text); cursor: pointer; }
  .fc.on { border-color: var(--accent); background: var(--surface-2); }
  .list { flex: 1 1 auto; min-height: 120px; overflow-y: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 12px 8px; align-content: start; padding: 4px 2px; }
  .tile { display: grid; justify-items: center; align-content: start; gap: 2px; text-align: center; padding: 6px 4px; border-radius: 12px; border: 1px solid transparent; opacity: .6; }
  .tile.on { opacity: 1; border-color: var(--accent); background: var(--surface-2); }
  .pickb { position: relative; width: 100%; aspect-ratio: 8 / 5; background: var(--bg-2); border: 0; border-radius: 10px; box-shadow: inset 0 -3px 0 var(--c); padding: 5px; cursor: pointer; color: inherit; }
  .pickb img { width: 100%; height: 100%; object-fit: contain; display: block; pointer-events: none; }
  .tick { position: absolute; top: -4px; right: -4px; width: 20px; height: 20px; border-radius: 50%; background: var(--accent); color: var(--accent-ink); font-size: .75rem; font-weight: 700; display: grid; place-items: center; }
  .tick:empty { background: var(--bg-2); border: 1px solid var(--line); }
  .nm { font-size: .74rem; line-height: 1.15; overflow-wrap: anywhere; }
  .tile small { font-size: .66rem; color: var(--muted); }
  .keep { display: flex; align-items: center; gap: 4px; font-size: .68rem; margin-top: 3px; }
  .keep button { width: 26px; height: 26px; border-radius: 8px; border: 1px solid var(--line); background: var(--bg-2); color: inherit; cursor: pointer; font-size: 1rem; line-height: 1; }
  .keep button:disabled { opacity: .35; }
  .none { grid-column: 1 / -1; color: var(--muted); text-align: center; }
  footer { display: grid; gap: 6px; border-top: 1px solid var(--line); padding-top: 10px; }
  .sum { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: .82rem; }
  .sum em { font-style: normal; color: #a78bfa; }
  .st { margin: 0; font-size: .8rem; color: var(--muted); }
  .st.err { color: #f87171; }
  .st.warn { color: #fbbf24; }
  .st.ok { color: #4ade80; }
  .btn { display: inline-flex; align-items: center; gap: 8px; justify-content: center; }
  .dust { color: inherit; }
  @media (max-width: 560px) {
    .panel { padding: 10px; border-radius: 14px; }
    .list { grid-template-columns: repeat(auto-fill, minmax(92px, 1fr)); }
    .row.end .btn { flex: 1; }
  }
</style>
