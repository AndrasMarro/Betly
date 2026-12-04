<script lang="ts">
  // Player name with visual depth, equipped nametag pill, and hover-to-reveal #Code (click copies).
  import { settings } from '../lib/state.svelte';
  import { itemName } from '../lib/shop.svelte';

  let { name, code = null, title = null, guest = false, size = 'md', onopen }: {
    name: string; code?: string | null; title?: string | null; guest?: boolean;
    size?: 'sm' | 'md' | 'lg'; onopen?: () => void;
  } = $props();

  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  let copied = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function copyCode(e: MouseEvent) {
    e.stopPropagation();
    e.preventDefault();
    if (!code) return;
    const tag = `${name}#${code}`;
    try { await navigator.clipboard.writeText(tag); } catch { /* fallback ignored */ }
    copied = true;
    clearTimeout(timer);
    timer = setTimeout(() => (copied = false), 1500);
  }
</script>

<span class="ptag s-{size}" class:link={!!onopen}>
  {#if onopen}
    <button type="button" class="nm-btn" onclick={onopen}>
      <span class="nm">{name}{#if guest} <span class="gst" title={L('Gast', 'Guest')}>👤</span>{/if}</span>
    </button>
  {:else}
    <span class="nm">{name}{#if guest} <span class="gst" title={L('Gast', 'Guest')}>👤</span>{/if}</span>
  {/if}
  {#if title}
    <span class="ttl">{itemName(title)}</span>
  {/if}
  {#if code}
    <button type="button" class="cd" class:ok={copied} onclick={copyCode} title={L('Tag kopieren', 'Copy tag')} aria-label={L(`Tag ${name}#${code} kopieren`, `Copy tag ${name}#${code}`)}>
      {#if copied}✓ {L('Kopiert', 'Copied')}{:else}<span class="mono">#{code}</span>{/if}
    </button>
  {/if}
</span>

<style>
  .ptag { display: inline-flex; align-items: center; flex-wrap: wrap; gap: 4px 6px; min-width: 0; max-width: 100%; }
  .nm-btn { border: 0; background: none; padding: 0; color: inherit; font: inherit; text-align: left; cursor: pointer; min-width: 0; max-width: 100%; display: inline-flex; align-items: center; }
  .nm-btn:hover .nm { color: var(--accent); }
  .nm {
    font-weight: 700; letter-spacing: -.015em; color: var(--text);
    text-shadow: 0 1px 2px rgba(0, 0, 0, .35);
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%;
    transition: color .18s var(--ease-snap);
  }
  .s-sm .nm { font-size: .88rem; }
  .s-md .nm { font-size: .98rem; }
  .s-lg .nm { font-size: 1.32rem; letter-spacing: -.025em; }
  .gst { font-size: .78em; opacity: .75; }
  .ttl {
    display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 999px;
    font-size: .68rem; font-weight: 700; letter-spacing: .03em; white-space: nowrap;
    color: var(--gold, #f2c046);
    background: linear-gradient(180deg, color-mix(in srgb, var(--gold, #f2c046) 18%, var(--surface-2)), color-mix(in srgb, var(--gold, #f2c046) 8%, var(--bg-2)));
    border: 1px solid color-mix(in srgb, var(--gold, #f2c046) 40%, transparent);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, .1), 0 1px 4px rgba(0, 0, 0, .25);
  }
  .s-lg .ttl { font-size: .76rem; padding: 3px 10px; }
  .cd {
    display: inline-flex; align-items: center; gap: 3px;
    padding: 2px 7px; border-radius: 999px; border: 1px solid var(--line-2);
    background: var(--surface-2); color: var(--muted);
    font-size: .72rem; font-weight: 600; line-height: 1.2; cursor: pointer; white-space: nowrap;
    box-shadow: 0 2px 6px rgba(0, 0, 0, .25);
    opacity: 0; max-width: 0; padding-inline: 0; border-width: 0; overflow: hidden; pointer-events: none;
    transition: opacity .18s var(--ease-snap), max-width .22s var(--ease-snap), padding .22s var(--ease-snap), color .15s, border-color .15s, transform .15s;
  }
  .cd.ok { opacity: 1; max-width: 120px; padding-inline: 8px; border-width: 1px; pointer-events: auto; color: #34d17b; border-color: rgba(52, 209, 123, .45); }
  .ptag:hover .cd, .ptag:focus-within .cd, :global(.ptag-host:hover) .cd, :global(.ptag-host:focus-within) .cd {
    opacity: 1; max-width: 120px; padding-inline: 7px; border-width: 1px; pointer-events: auto;
  }
  @media (hover: hover) {
    .cd:hover { color: var(--text); border-color: var(--accent); }
    .cd:active { transform: scale(.94); }
  }
  @media (hover: none) {
    .s-lg .cd { opacity: .85; max-width: 120px; padding-inline: 7px; border-width: 1px; pointer-events: auto; }
  }
</style>
