<script lang="ts">
  import { slider } from '../lib/slider';
  // Small segment control with a gliding indicator (sub-tabs inside the card pages).
  let { items, value, onpick }: { items: { id: string; label: string; badge?: string | number }[]; value: string; onpick: (id: string) => void } = $props();
</script>

<div class="ui-seg segt" role="tablist" use:slider={value + items.map((i) => i.label + i.badge).join()}>
  <i class="ind" aria-hidden="true"></i>
  {#each items as it (it.id)}
    <button role="tab" aria-selected={value === it.id} class:on={value === it.id} onclick={() => onpick(it.id)}>{it.label}{#if it.badge !== undefined && it.badge !== ''} <small>{it.badge}</small>{/if}</button>
  {/each}
</div>

<style>
  .segt { position: relative; margin-top: 18px; }
  .ind { position: absolute; left: 0; top: 3px; bottom: 3px; width: 1px; border-radius: 999px; background: var(--surface-2); box-shadow: 0 0 0 1px var(--line-2) inset, 0 2px 8px -4px #000a; transform-origin: 0 0; transform: translateX(var(--x, 0px)) scaleX(var(--w, 0)); pointer-events: none; }
  .segt:global([data-ready]) .ind { transition: transform .5s var(--spring-smooth); }
  button { position: relative; z-index: 1; }
  button.on { background: none; box-shadow: none; color: var(--text); }
  small { opacity: .7; margin-left: 3px; font-size: .72rem; }
  @media (prefers-reduced-motion: reduce) { .segt:global([data-ready]) .ind { transition: none; } }
</style>
