<script lang="ts">
  import { settings } from '../lib/state.svelte';
  import { trades } from '../lib/trades.svelte';
  import { slider } from '../lib/slider';
  import CardIcon from './CardIcon.svelte';

  let { current }: { current: string } = $props();
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  const TABS = [
    ['packs', 'packs', 'Packs', 'Packs', 'Packs', 'Packs'],
    ['album', 'album', 'Album', 'Album', 'Album', 'Album'],
    ['trades', 'trade', 'Tausch', 'Trade', 'Tausch', 'Trade'],
    ['market', 'market', 'Schwarzmarkt', 'Black market', 'Markt', 'Market'],
    ['lucky', 'lucky', 'Glücksgriff', 'Lucky pick', 'Glück', 'Lucky'],
    ['armory', 'weapon', 'Waffenkammer', 'Armory', 'Waffen', 'Arms'],
    ['shop', 'gift', 'Laden', 'Shop', 'Laden', 'Shop'],
    ['cards-guide', 'guide', 'Anleitung', 'Guide', 'Hilfe', 'Guide'],
  ] as const;
  const ICON = { packs: 'pack', album: 'album', trades: 'trade', market: 'market', lucky: 'lucky', armory: 'weapon', shop: 'gift', 'cards-guide': 'guide' } as const;
  const inbox = $derived(trades.list.filter((t) => t.dir === 'in' && t.status === 'open').length);
</script>

<nav class="cn" aria-label={L('Karten', 'Cards')}>
  <div class="tabs" use:slider={current + inbox + settings.lang}>
    <i class="ind" aria-hidden="true"></i>
    {#each TABS as [id, , de, en, sde, sen]}
      <a href="#/{id}" class:on={current === id} aria-current={current === id ? 'page' : undefined}>
        <CardIcon name={ICON[id]} size={18} />
        <span class="full">{L(de, en)}</span><span class="short">{L(sde, sen)}</span>
        {#if id === 'trades' && inbox}<span class="mk">{inbox}</span>{/if}
      </a>
    {/each}
  </div>
</nav>

<style>
  .cn { position: sticky; top: var(--nav-h, 68px); z-index: 20; background: var(--surface); border-bottom: 1px solid var(--line); margin-inline: -4px; padding-inline: 4px; }
  .tabs { position: relative; display: flex; gap: 2px; overflow-x: auto; overflow-y: hidden; scrollbar-width: none; }
  .tabs::-webkit-scrollbar { display: none; }
  .tabs a { display: inline-flex; align-items: center; gap: 8px; color: var(--muted); font-weight: 600; padding: 11px 14px 13px; white-space: nowrap; text-decoration: none; border-radius: 10px 10px 0 0; transition: color .2s var(--ease-snap), transform .2s var(--ease-snap); }
  .tabs a.on { color: var(--text); }
  .tabs a:active { transform: scale(.97); }
  .ind { position: absolute; left: 0; bottom: 0; width: 1px; height: 3px; border-radius: 3px 3px 0 0; background: var(--accent); transform-origin: 0 0; transform: translateX(var(--x, 0px)) scaleX(var(--w, 0)); pointer-events: none; }
  .tabs:global([data-ready]) .ind { transition: transform .5s var(--spring-smooth); }
  .short { display: none; }
  .mk { background: var(--accent); color: var(--accent-ink); font-size: .72rem; font-weight: 700; padding: 1px 7px; border-radius: 999px; }
  @media (hover: hover) { .tabs a:not(.on):hover { color: var(--text); } }
  @media (max-width: 760px) { .tabs a { padding: 10px 11px 12px; gap: 6px; } }
  @media (max-width: 520px) { .full { display: none; } .short { display: inline; font-size: .85rem; } .tabs a { padding: 9px 10px 11px; } }
  @media (prefers-reduced-motion: reduce) { .tabs:global([data-ready]) .ind { transition: none; } .tabs a:active { transform: none; } }
</style>
