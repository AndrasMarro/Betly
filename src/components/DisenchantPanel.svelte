<script lang="ts">
  import { onDestroy } from 'svelte';
  import { settings } from '../lib/state.svelte';
  import { ALL_CARDS, type SetCardDef } from '../lib/cardSet1';
  import { collection, loadCollection, toCard, disenchant, DUST } from '../lib/cards.svelte';
  import BetlyCard from './BetlyCard.svelte';
  import CardIcon from './CardIcon.svelte';

  let { onclose }: { onclose: () => void } = $props();
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  let alive = true;
  onDestroy(() => (alive = false));
  const portal = (n: HTMLElement) => { document.body.appendChild(n); return { destroy: () => n.remove() }; };

  type R = SetCardDef['rarity'];
  const RARS: R[] = ['common', 'uncommon', 'holo', 'ultra', 'gold'];
  const RN: Record<R, [string, string]> = { common: ['Common', 'Common'], uncommon: ['Uncommon', 'Uncommon'], holo: ['Holo', 'Holo'], ultra: ['Full-Art', 'Full Art'], gold: ['Gold / Secret', 'Gold / Secret'] };
  const SN = (d: SetCardDef) => (d.series === 2 ? L('Erfolgs-Karten', 'Achievements') : L('Serie 1', 'Series 1'));
  // preselected: common to holo of series 1; Full Art, gold and achievement cards stay untouched
  const safe = (d: SetCardDef) => d.series !== 2 && d.rarity !== 'gold' && d.rarity !== 'ultra';

  // snapshot at open, so tiles do not vanish while disenchanting
  const cards = ALL_CARDS.filter((d) => (collection.qty[d.id] ?? 0) > 1);
  const own = (d: SetCardDef) => collection.qty[d.id] ?? 0;
  let sel = $state<Record<string, boolean>>(Object.fromEntries(cards.map((d) => [d.id, safe(d)])));
  let keep = $state<Record<string, number>>(Object.fromEntries(cards.map((d) => [d.id, 1])));

  let fSeries = $state<'all' | '1' | '2'>('all');
  let fRar = $state<R[]>([]); // empty = all
  let fMin = $state(2);
  const shown = $derived(cards.filter((d) => (fSeries === 'all' || String(d.series ?? 1) === fSeries) && (!fRar.length || fRar.includes(d.rarity)) && own(d) >= fMin));
  const take = (d: SetCardDef) => (sel[d.id] ? Math.max(0, own(d) - (keep[d.id] ?? 1)) : 0);
  const sum = $derived(RARS.map((r) => {
    const l = cards.filter((d) => d.rarity === r);
    const n = l.reduce((a, d) => a + take(d), 0);
    return { r, n, dust: n * DUST[r][0] };
  }).filter((x) => x.n > 0));
  const total = $derived(sum.reduce((a, x) => a + x.n, 0));
  const totalDust = $derived(sum.reduce((a, x) => a + x.dust, 0));
  const risky = $derived(cards.some((d) => take(d) > 0 && !safe(d)));

  const pick = (f: (d: SetCardDef) => boolean) => { for (const d of cards) sel[d.id] = f(d); };
  const order: R[] = ['common', 'uncommon', 'holo', 'ultra', 'gold'];
  const toggleR = (r: R) => (fRar = fRar.includes(r) ? fRar.filter((x) => x !== r) : [...fRar, r]);
  const step = (d: SetCardDef, k: number) => (keep[d.id] = Math.max(1, Math.min(own(d), (keep[d.id] ?? 1) + k)));

  let sure = $state(false);
  let busy = $state(false);
  let done = $state(0), todo = $state(0);
  let errs = $state<string[]>([]);
  let finished = $state(false);
  $effect(() => { total; sure = false; }); // changing the selection withdraws the confirmation

  async function go() {
    if (busy || !total) return;
    if (!sure) { sure = true; return; }
    const jobs = cards.map((d) => [d, take(d)] as const).filter(([, n]) => n > 0);
    busy = true; errs = []; done = 0; todo = jobs.length; finished = false;
    for (const [d, n] of jobs) {
      if (!alive) return;
      try { await disenchant(d.id, n); } catch { errs.push(`${L(d.name[0], d.name[1])} (×${n})`); }
      done++;
    }
    if (!alive) return;
    await loadCollection();
    if (!alive) return;
    busy = false; sure = false; finished = true;
    pick(() => false);
  }
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && !busy && onclose()} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="veil" use:portal onclick={() => !busy && onclose()}>
  <div class="panel cpanel" role="dialog" tabindex="-1" aria-modal="true" aria-label={L('Dubletten zerlegen', 'Disenchant duplicates')} onclick={(e) => e.stopPropagation()}>
    <header>
      <h2><CardIcon name="shard" size={18} /> {L('Dubletten zerlegen', 'Disenchant duplicates')}</h2>
      <button class="x" disabled={busy} onclick={onclose} aria-label={L('Schliessen', 'Close')}>×</button>
    </header>

    <div class="bar">
      <div class="row">
        <button class="fc" disabled={busy} onclick={() => pick((d) => !!safe(d) && d.rarity === 'common')}>{L('Alle Common', 'All Common')}</button>
        <button class="fc" disabled={busy} onclick={() => pick((d) => safe(d) && (d.rarity === 'common' || d.rarity === 'uncommon'))}>{L('Alles bis Uncommon', 'Up to Uncommon')}</button>
        <button class="fc" disabled={busy} onclick={() => pick(() => false)}>{L('Nichts', 'None')}</button>
      </div>
      <div class="row">
        <select bind:value={fSeries} disabled={busy} aria-label={L('Serie', 'Series')}>
          <option value="all">{L('Alle Serien', 'All series')}</option>
          <option value="1">{L('Serie 1', 'Series 1')}</option>
          <option value="2">{L('Erfolgs-Karten', 'Achievements')}</option>
        </select>
        <select bind:value={fMin} disabled={busy} aria-label={L('Mindestanzahl', 'Minimum count')}>
          {#each [2, 3, 4, 5, 10] as n}<option value={n}>{L(`ab ×${n}`, `from ×${n}`)}</option>{/each}
        </select>
        {#each order as r}
          <button class="fc" class:on={fRar.includes(r)} disabled={busy} aria-pressed={fRar.includes(r)} onclick={() => toggleR(r)}>{L(RN[r][0], RN[r][1])}</button>
        {/each}
      </div>
    </div>

    <div class="list">
      {#each shown as d (d.id)}
        <div class="tile" class:on={sel[d.id]}>
          <button class="pickb" disabled={busy} onclick={() => (sel[d.id] = !sel[d.id])} aria-pressed={sel[d.id]} aria-label={L(d.name[0], d.name[1])}>
            <BetlyCard card={toCard(d)} width={78} strength={6} />
            <span class="tick">{sel[d.id] ? '✓' : ''}</span>
          </button>
          <b class="nm">{L(d.name[0], d.name[1])}</b>
          <small>{L(RN[d.rarity][0], RN[d.rarity][1])} · {SN(d)}</small>
          <small class="mono">{L('Besitz', 'Owned')} ×{own(d)}</small>
          <span class="keep">
            <button disabled={busy || keep[d.id] <= 1} onclick={() => step(d, -1)} aria-label="-">−</button>
            <span>{L('behalten', 'keep')} {keep[d.id]}</span>
            <button disabled={busy || keep[d.id] >= own(d)} onclick={() => step(d, 1)} aria-label="+">+</button>
          </span>
        </div>
      {:else}
        <p class="none">{cards.length ? L('Keine Karte passt zum Filter.', 'No card matches the filter.') : L('Keine Dubletten.', 'No duplicates.')}</p>
      {/each}
    </div>

    <footer>
      <p class="sum">
        {#if sum.length}
          {#each sum as x}<span>{x.n}× {L(RN[x.r][0], RN[x.r][1])} <em>+{x.dust}</em></span>{/each}
        {:else}{L('Nichts ausgewählt.', 'Nothing selected.')}{/if}
      </p>
      {#if busy}<p class="st">{L('Zerlege', 'Disenchanting')} {done}/{todo} …</p>
      {:else if finished && !errs.length}<p class="st ok">{L('Fertig.', 'Done.')}</p>{/if}
      {#if errs.length}<p class="st err">{L('Fehlgeschlagen:', 'Failed:')} {errs.join(', ')}</p>{/if}
      {#if sure && !busy}<p class="st warn">{risky ? L('Achtung: enthält Full-Art, Gold oder Erfolgs-Karten! ', 'Careful: includes Full Art, gold or achievement cards! ') : ''}{L('Wirklich zerlegen? Das ist endgültig.', 'Really disenchant? This cannot be undone.')}</p>{/if}
      <div class="row end">
        {#if sure && !busy}<button class="btn ghost" onclick={() => (sure = false)}>{L('Zurück', 'Back')}</button>{/if}
        <button class="btn primary" disabled={busy || !total} onclick={go}>
          {#if sure}{L('Ja, zerlegen', 'Yes, disenchant')}{:else}{L(`${total} Karten zerlegen`, `Disenchant ${total} cards`)} <span class="cprice dust">+{totalDust} <CardIcon name="shard" size={15} /></span>{/if}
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
  .tile { display: grid; justify-items: center; gap: 2px; text-align: center; padding: 6px 4px; border-radius: 12px; border: 1px solid transparent; opacity: .6; }
  .tile.on { opacity: 1; border-color: var(--accent); background: var(--surface-2); }
  .pickb { position: relative; background: none; border: 0; padding: 0; cursor: pointer; color: inherit; }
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
