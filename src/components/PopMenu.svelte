<script lang="ts">
  // ⋯ menu in the top layer (native popover): not clipped by dialogs or scroll areas, placed under the button or above it when there is no room.
  // Closes on outside click and Escape (popover=auto) and on scroll.
  import type { Snippet } from 'svelte';
  let { label, children, size = 'sm' }: { label: string; children: Snippet<[() => void]>; size?: string } = $props();
  let btn: HTMLButtonElement, pop: HTMLElement, open = $state(false);
  const id = 'pm' + Math.random().toString(36).slice(2, 9);
  function place() {
    const r = btn.getBoundingClientRect(), h = pop.offsetHeight, w = pop.offsetWidth;
    const below = innerHeight - r.bottom - 12 >= h || r.top < h + 12;
    pop.style.top = (below ? r.bottom + 6 : r.top - h - 6) + 'px';
    pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px';
    pop.style.transformOrigin = `${below ? 'top' : 'bottom'} right`;
  }
  const close = () => pop?.matches(':popover-open') && pop.hidePopover();
</script>

<svelte:window onscrollcapture={(e) => { if (open && !pop.contains(e.target as Node)) close(); }} onresize={close} />

<button bind:this={btn} class="btn icon {size} ghost" popovertarget={id} aria-label={label} aria-expanded={open} aria-haspopup="menu">
  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
</button>
<div bind:this={pop} {id} popover="auto" role="menu" ontoggle={(e) => { open = (e as ToggleEvent).newState === 'open'; if (open) place(); }}>
  {@render children(close)}
</div>

<style>
  div { inset: auto; margin: 0; top: 0; left: 0; width: max-content; min-width: 190px; max-width: calc(100vw - 16px); padding: 6px; border: 1px solid var(--line-2); border-radius: 16px; background: var(--surface); color: var(--text); box-shadow: 0 20px 44px -12px rgba(0, 0, 0, 0.65); overflow: visible; }
  div:popover-open { display: grid; animation: dd 0.22s var(--ease-snap) both; }
  @keyframes dd { from { opacity: 0; transform: scale(0.96) translateY(-4px); } }
  @media (prefers-reduced-motion: reduce) { div:popover-open { animation: none; } }
</style>
