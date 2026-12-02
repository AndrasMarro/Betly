<script lang="ts">
  import { slider } from '../lib/slider';
  // Small segment control with a gliding indicator (sub-tabs inside the card pages).
  let { items, value, onpick }: { items: { id: string; label: string; badge?: string | number }[]; value: string; onpick: (id: string) => void } = $props();
</script>

<div class="seg" role="tablist" use:slider={value + items.map((i) => i.label + i.badge).join()}>
  <i class="ind" aria-hidden="true"></i>
  {#each items as it (it.id)}
    <button role="tab" aria-selected={value === it.id} class:on={value === it.id} onclick={() => onpick(it.id)}>{it.label}{#if it.badge !== undefined && it.badge !== ''} <small>{it.badge}</small>{/if}</button>
  {/each}
</div>

<style>
  .seg { position: relative; display: flex; gap: 2px; width: fit-content; max-width: 100%; margin-top: 18px; padding: 3px; border-radius: 14px; border: 1px solid var(--line); background: var(--bg-2); overflow-x: auto; scrollbar-width: none; }
  .seg::-webkit-scrollbar { display: none; }
  .ind { position: absolute; left: 0; top: 3px; bottom: 3px; width: 1px; border-radius: 11px; background: var(--surface-2); box-shadow: 0 0 0 1px var(--line-2) inset; transform-origin: 0 0; transform: translateX(var(--x, 0px)) scaleX(var(--w, 0)); pointer-events: none; }
  .seg:global([data-ready]) .ind { transition: transform .5s var(--spring-smooth); }
  button { position: relative; z-index: 1; border: 0; background: transparent; color: var(--muted); font: inherit; font-size: .82rem; font-weight: 600; padding: 7px 13px; border-radius: 11px; white-space: nowrap; cursor: pointer; transition: color .2s var(--ease-snap), transform .2s var(--ease-snap); }
  button.on { color: var(--text); }
  button:active { transform: scale(.97); }
  small { opacity: .7; margin-left: 3px; font-size: .72rem; }
  @media (hover: hover) { button:not(.on):hover { color: var(--text); } }
  @media (prefers-reduced-motion: reduce) { .seg:global([data-ready]) .ind { transition: none; } button { transition: color .2s var(--ease-snap); } button:active { transform: none; } }
</style>
