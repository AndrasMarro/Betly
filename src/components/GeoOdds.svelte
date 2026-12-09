<script lang="ts">
  // quiet, read-only maths: P(>=1 hit in n tries) = 1 - (1 - p)^n, shared by Cases and the weapon crates
  import { fmt } from '../lib/state.svelte';
  import { t } from '../lib/i18n';
  let { p, opened, hits, spent, back, text, ev }: { p: number; opened: number; hits: number; spent: number; back?: number; text: string; ev?: string } = $props();
  const prob = (n: number) => 1 - (1 - p) ** n;
  const curve = $derived(Array.from({ length: 61 }, (_, i) => [i * 25, prob(i * 25)] as const));
  const nMark = 385; // marker like Cases
</script>

<details class="geo">
  <summary aria-label={t('cs.geoTitle')}><span class="mono">∑</span></summary>
  <div class="geo-body">
    <div class="geo-text">
      <h4 class="eyebrow">{t('cs.geoTitle')}</h4>
      <p class="formula mono">P(≥1) = 1 − (1 − {p})<sup>n</sup></p>
      <div class="table mono">
        {#each [100, 385, 1000] as n}<span>n = {n}</span><strong>{(prob(n) * 100).toFixed(1)} %</strong>{/each}
      </div>
      <p class="small">{text}</p>
      {#if ev}<p class="small">{ev}</p>{/if}
      <div class="mine">
        <span>{t('cs.opened')} <strong class="mono">{opened}</strong></span>
        <span>Gold <strong class="mono">{hits}</strong></span>
        <span>{t('cs.chanceSoFar')} <strong class="mono">{(prob(opened) * 100).toFixed(1)} %</strong></span>
        <span>{t('cs.spent')} <strong class="mono">{fmt(spent)}</strong></span>
        {#if back !== undefined}<span>{t('cs.back')} <strong class="mono" class:neg={back < spent}>{fmt(Math.round(back * 100) / 100)}</strong></span>{/if}
      </div>
    </div>
    <svg class="plot" viewBox="0 0 300 140" aria-label="P(n)">
      <path d="M20 120 H290 M20 120 V10" class="axis" />
      <path class="line" d={'M' + curve.map(([x, y]) => `${20 + (x / 1500) * 270} ${120 - y * 110}`).join(' L')} />
      <line x1={20 + (nMark / 1500) * 270} x2={20 + (nMark / 1500) * 270} y1="10" y2="120" class="mark" />
      <circle cx={20 + (Math.min(1500, opened) / 1500) * 270} cy={120 - prob(opened) * 110} r="4" class="me" />
      <text x="20" y="136">0</text><text x="150" y="136">750</text><text x="270" y="136">1500</text>
      <text x="2" y="14">100%</text>
    </svg>
  </div>
</details>

<style>
  .small { font-size: 0.78rem; color: var(--muted); margin: 4px 0 0; }
  .geo { justify-self: end; }
  .geo summary { list-style: none; width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; cursor: pointer; color: rgba(255,255,255,.28); font-size: 0.85rem; transition: color 0.2s, background-color 0.2s; }
  .geo summary::-webkit-details-marker { display: none; }
  .geo summary:hover, .geo[open] summary { color: #e4ae39; background: #161824; }
  .geo[open] { justify-self: stretch; }
  .geo:not([open]) .geo-body { display: none; }
  .geo[open] summary { margin-left: auto; }
  .geo-body { display: grid; grid-template-columns: 1fr minmax(220px, 300px); gap: 18px; align-items: center; padding: 16px; margin-top: 8px; border-radius: 16px; background: #161824; color: #f4f2ee; }
  .table { display: grid; grid-template-columns: auto auto; justify-content: start; gap: 4px 18px; font-size: 0.85rem; margin-bottom: 6px; }
  .table strong { color: #e4ae39; }
  .geo h4 { margin: 0 0 8px; color: rgba(255,255,255,.55); }
  .formula { margin: 0 0 10px; font-size: 0.95rem; }
  .mine { display: flex; flex-wrap: wrap; gap: 6px 14px; margin-top: 10px; font-size: 0.8rem; color: rgba(255,255,255,.65); }
  .mine strong { color: #fff; }
  .mine .neg { color: #ff9a9d; }
  .plot { width: 100%; height: auto; }
  .plot .axis { stroke: rgba(255,255,255,.25); fill: none; }
  .plot .line { stroke: #e4ae39; stroke-width: 2.5; fill: none; }
  .plot .mark { stroke: rgba(255,255,255,.35); stroke-dasharray: 3 4; }
  .plot .me { fill: #2fbf71; }
  .plot text { fill: rgba(255,255,255,.45); font: 9px 'Geist Mono Variable', monospace; }
  @media (max-width: 640px) { .geo-body { grid-template-columns: 1fr; } }
</style>
