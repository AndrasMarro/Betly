<script lang="ts">
  import { untrack } from 'svelte';
  import { settings } from '../lib/state.svelte';
  import { account } from '../lib/account.svelte';
  import { supplies } from '../lib/market.svelte';
  import CardIcon from './CardIcon.svelte';

  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  let now = $state(Date.now());
  $effect(() => { const id = setInterval(() => (now = Date.now()), 30000); return () => clearInterval(id); });
  const s = $derived(supplies.v);
  const next = $derived.by(() => {
    if (!s?.next_refill || s.energy >= 4) return '';
    const m = Math.max(0, Math.ceil((new Date(s.next_refill).getTime() - now) / 60000));
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  });

  // number pops when a value changes (not on first load)
  let prev: number[] | null = null;
  let pops = $state([0, 0, 0]);
  $effect(() => {
    if (!s) return;
    const cur = [s.energy, s.tokens, s.dust];
    untrack(() => {
      if (prev) pops = pops.map((p, i) => (cur[i] !== prev![i] ? p + 1 : p));
      prev = cur;
    });
  });
</script>

{#if account.user && s}
  <div class="sup">
    <div class="sc e" title={L('Energie: jeder Wonder Pick kostet 1. Sie füllt sich mit der Zeit bis 4 auf.', 'Energy: each Wonder Pick costs 1. It refills over time up to 4.') + (next ? L(` Nächste Energie in ${next}`, ` Next energy in ${next}`) : '')}>
      <span class="ic"><CardIcon name="energy" size={18} /></span>
      <span class="tx">{#key pops[0]}<b class="mono n" class:pop={pops[0] > 0}>{s.energy}</b>{/key}<small>{L('Energie', 'Energy')}</small></span>
      <span class="pips" aria-hidden="true">{#each [0, 1, 2, 3] as i}<i class:f={i < s.energy}></i>{/each}</span>
      {#if next}<span class="eta mono">{next}</span>{/if}
    </div>
    <div class="sc t" title={L('Tauschmarken: begrenzen, wie viel du direkt tauschen darfst. Maximal 3.', 'Trade tokens: limit how much you can trade directly. Max 3.')}>
      <span class="ic"><CardIcon name="token" size={18} /></span>
      <span class="tx">{#key pops[1]}<b class="mono n" class:pop={pops[1] > 0}>{s.tokens}</b>{/key}<small>{L('Marken', 'Tokens')}</small></span>
      <span class="pips" aria-hidden="true">{#each [0, 1, 2] as i}<i class:f={i < s.tokens}></i>{/each}</span>
    </div>
    <div class="sc d" title={L('Splitter: entstehen beim Zerlegen doppelter Karten, damit stellst du Karten her.', 'Shards: gained by breaking down duplicates, used to craft cards.')}>
      <span class="ic"><CardIcon name="shard" size={18} /></span>
      <span class="tx">{#key pops[2]}<b class="mono n" class:pop={pops[2] > 0}>{s.dust}</b>{/key}<small>{L('Splitter', 'Shards')}</small></span>
    </div>
  </div>
{/if}

<style>
  .sup { --c-e: #f5c542; --c-t: #2dd4bf; --c-d: #a78bfa; display: flex; gap: 8px; flex-wrap: nowrap; max-width: 100%; }
  :global([data-theme='ivory']) .sup { --c-e: #b7791f; --c-t: #0f8f84; --c-d: #6d4fd1; }
  .sc { --c: var(--c-e); flex: none; min-width: 124px; display: flex; align-items: center; gap: 9px; padding: 6px 14px 6px 7px; border-radius: 999px; border: 1px solid color-mix(in srgb, var(--c) 35%, var(--line)); background: color-mix(in srgb, var(--c) 8%, var(--surface-2)); cursor: help; }
  .t { --c: var(--c-t); } .d { --c: var(--c-d); }
  .ic { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; color: var(--c); background: color-mix(in srgb, var(--c) 20%, transparent); flex: none; }
  .tx { display: grid; line-height: 1.1; flex: 1 0 auto; }
  .n { font-size: 1.15rem; font-weight: 700; color: var(--text); display: inline-block; transform-origin: left center; }
  .n.pop { animation: pop .45s var(--spring-snappy); }
  small { font-size: .66rem; color: var(--muted); white-space: nowrap; }
  .eta { flex: none; font-size: .68rem; color: var(--muted); padding: 2px 6px; border-radius: 999px; background: color-mix(in srgb, var(--c) 14%, transparent); white-space: nowrap; }
  .pips { display: flex; gap: 3px; flex: none; }
  .pips i { width: 7px; height: 7px; border-radius: 50%; border: 1.5px solid color-mix(in srgb, var(--c) 55%, transparent); }
  .pips i.f { background: var(--c); border-color: var(--c); }
  @keyframes pop { 0% { transform: scale(1); } 35% { transform: scale(1.15); } 100% { transform: scale(1); } }
  @media (max-width: 640px) {
    .sup { width: 100%; overflow-x: auto; scrollbar-width: none; gap: 6px; }
    .sup::-webkit-scrollbar { display: none; }
    .sc { min-width: 0; padding: 4px 11px 4px 5px; gap: 7px; }
    .ic { width: 26px; height: 26px; }
    small { display: none; }
    .n { font-size: 1rem; }
    .pips i { width: 6px; height: 6px; }
  }
  @media (prefers-reduced-motion: reduce) { .n.pop { animation: fadepop .3s var(--ease-snap); } @keyframes fadepop { from { opacity: .3; } } }
</style>
