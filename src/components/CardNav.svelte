<script lang="ts" module>
  // Two sides of the vault; the icons on the right belong to both. Trading is one tab with three pages.
  export const SIDES = {
    cards: ['packs', 'album', 'duel', 'trades', 'lucky', 'market'],
    cases: ['armory', 'arsenal'],
  } as const;
  const TRADE = ['trades', 'lucky', 'market'];
  export type Side = keyof typeof SIDES;
  export const sideOf = (r: string): Side | null => ((SIDES.cases as readonly string[]).includes(r) ? 'cases' : (SIDES.cards as readonly string[]).includes(r) ? 'cards' : null);
  // last page per side, so switching back lands where you were
  const last: Record<Side | 'trade', string> = { cards: 'packs', cases: 'armory', trade: 'trades' };
  let lastSide: Side = 'cards';
</script>

<script lang="ts">
  import { settings } from '../lib/state.svelte';
  import { trades } from '../lib/trades.svelte';
  import { claimable } from '../lib/achievements.svelte';
  import { slider } from '../lib/slider';
  import CardIcon, { type IconName } from './CardIcon.svelte';

  let { current }: { current: string } = $props();
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  const T: Record<string, [IconName, string, string, string, string]> = {
    packs: ['pack', 'Packs', 'Packs', 'Packs', 'Packs'],
    album: ['album', 'Album', 'Album', 'Album', 'Album'],
    trades: ['trade', 'Tausch', 'Trade', 'Tausch', 'Trade'],
    market: ['market', 'Schwarzmarkt', 'Black market', 'Markt', 'Market'],
    lucky: ['lucky', 'Wonder Pick', 'Wonder Pick', 'Wonder', 'Wonder'],
    duel: ['duel', 'Duell', 'Duel', 'Duell', 'Duel'],
    handel: ['trade', 'Handel', 'Trading', 'Handel', 'Trade'],
    armory: ['weapon', 'Kisten öffnen', 'Open crates', 'Kisten', 'Crates'],
    arsenal: ['album', 'Arsenal', 'Arsenal', 'Arsenal', 'Arsenal'],
    showroom: ['showroom', 'Showroom', 'Showroom', 'Show', 'Show'],
    achievements: ['trophy', 'Erfolge', 'Achievements', 'Erfolge', 'Awards'],
    shop: ['gift', 'Laden', 'Shop', 'Laden', 'Shop'],
    'cards-guide': ['guide', 'Anleitung', 'Guide', 'Hilfe', 'Guide'],
  };
  const side = $derived.by(() => {
    const s = sideOf(current);
    if (s) { last[s] = current; lastSide = s; }
    if (TRADE.includes(current)) last.trade = current;
    return s ?? lastSide;
  });
  const inbox = $derived(trades.list.filter((t) => t.dir === 'in' && t.status === 'open').length);
  const trading = $derived(TRADE.includes(current));
  const MAIN: Record<Side, string[]> = { cards: ['packs', 'album', 'duel', 'handel'], cases: ['armory', 'arsenal'] };
  const AUX = ['showroom', 'achievements', 'shop'];
  const SWITCH: [Side, string, string][] = [['cards', 'Karten', 'Cards'], ['cases', 'Kisten', 'Crates']];
</script>

<nav class="cn" aria-label={L('Tresor', 'Vault')}>
  <div class="seg" role="group" aria-label={L('Bereich', 'Section')}>
    {#each SWITCH as [id, de, en]}
      <a href="#/{last[id]}" class:on={side === id} aria-current={side === id ? 'true' : undefined}>{L(de, en)}</a>
    {/each}
  </div>
  <div class="tabs" use:slider={current + side + inbox + settings.lang}>
    <i class="ind" aria-hidden="true"></i>
    {#each MAIN[side] as id (id)}
      {@const [ico, de, en, sde, sen] = T[id]}
      {@const on = id === 'handel' ? trading : current === id}
      <a href="#/{id === 'handel' ? last.trade : id}" class:on aria-current={on ? 'page' : undefined}>
        <CardIcon name={ico} size={18} />
        <span class="full">{L(de, en)}</span><span class="short">{L(sde, sen)}</span>
        {#if id === 'handel' && inbox}<span class="mk">{inbox}</span>{/if}
      </a>
    {/each}
  </div>
  <div class="aux">
    {#each AUX as id (id)}
      {@const [ico, de, en, sde, sen] = T[id]}
      <a href="#/{id}" class:on={current === id} aria-current={current === id ? 'page' : undefined} title={L(de, en)}>
        <CardIcon name={ico} size={16} /><span class="full">{L(de, en)}</span><span class="short">{L(sde, sen)}</span>
        {#if id === 'achievements' && claimable()}<span class="dot" aria-label={L('Abholbar', 'Claimable')}></span>{/if}
      </a>
    {/each}
  </div>
  {#if trading}
    <div class="sub">
      {#each TRADE as id}
        {@const [, de, en] = T[id]}
        <a href="#/{id}" class:on={current === id} aria-current={current === id ? 'page' : undefined}>{L(de, en)}{#if id === 'trades' && inbox}<span class="mk">{inbox}</span>{/if}</a>
      {/each}
    </div>
  {/if}
</nav>

<style>
  .cn { position: sticky; top: var(--nav-h, 68px); z-index: 20; display: flex; flex-wrap: wrap; align-items: center; gap: 0 12px; background: var(--surface); border-bottom: 1px solid var(--line); margin-inline: -4px; padding-inline: 4px; }
  .seg { display: flex; gap: 2px; padding: 3px; border-radius: 999px; background: var(--bg-2); border: 1px solid var(--line); }
  .seg a { padding: 5px 13px; border-radius: 999px; font-size: .85rem; font-weight: 700; color: var(--muted); text-decoration: none; transition: background-color .2s var(--ease-snap), color .2s var(--ease-snap); }
  .seg a.on { background: var(--surface-2); color: var(--text); }
  .tabs { position: relative; flex: 1; min-width: 0; display: flex; gap: 2px; overflow-x: auto; overflow-y: hidden; scrollbar-width: none; }
  .tabs::-webkit-scrollbar { display: none; }
  .tabs a { display: inline-flex; align-items: center; gap: 8px; color: var(--muted); font-weight: 600; padding: 11px 14px 13px; position: relative; white-space: nowrap; text-decoration: none; border-radius: 10px 10px 0 0; transition: color .2s var(--ease-snap), transform .2s var(--ease-snap); }
  .tabs a.on, .sub a.on { color: var(--text); }
  .aux { display: flex; flex-wrap: wrap; gap: 6px; margin-left: auto; padding-block: 5px; }
  .aux a { position: relative; display: inline-flex; align-items: center; gap: 7px; padding: 7px 12px; border: 1px solid var(--line-2); border-radius: 999px; background: var(--bg-2); color: var(--text); font-size: .84rem; font-weight: 600; text-decoration: none; white-space: nowrap; }
  .aux a.on { background: var(--surface-2); color: var(--accent); }
  .tabs a:active { transform: scale(.97); }
  .ind { position: absolute; left: 0; bottom: 0; width: 1px; height: 3px; border-radius: 3px 3px 0 0; background: var(--accent); transform-origin: 0 0; transform: translateX(var(--x, 0px)) scaleX(var(--w, 0)); pointer-events: none; }
  .tabs:global([data-ready]) .ind { transition: transform .5s var(--spring-smooth); }
  .sub { display: flex; gap: 6px; width: 100%; padding: 8px 0; border-top: 1px solid var(--line); overflow-x: auto; scrollbar-width: none; }
  .sub a { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; padding: 4px 12px; border-radius: 999px; font-size: .84rem; font-weight: 600; color: var(--muted); text-decoration: none; border: 1px solid var(--line); }
  .sub a.on { background: var(--surface-2); border-color: var(--line-2); }
  .short { display: none; }
  .dot { position: absolute; top: -2px; right: -2px; width: 8px; height: 8px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 0 2px var(--surface); pointer-events: none; }
  .mk { background: var(--accent); color: var(--accent-ink); font-size: .72rem; font-weight: 700; padding: 1px 7px; border-radius: 999px; }
  @media (hover: hover) { .tabs a:not(.on):hover, .seg a:not(.on):hover, .sub a:not(.on):hover { color: var(--text); } }
  @media (max-width: 760px) { .tabs a { padding: 10px 11px 12px; gap: 6px; } .seg, .aux { margin-top: 6px; } .tabs { order: 1; flex-basis: 100%; } .sub { order: 2; } }
  @media (max-width: 520px) {
    .full { display: none; } .short { display: inline; font-size: .85rem; } .tabs a { padding: 9px 10px 11px; } .tabs a :global(svg) { display: none; } .aux { gap: 4px; } .aux a { padding: 6px 9px; gap: 5px; font-size: .8rem; } .aux a :global(svg) { display: inline; }
  }
  @media (prefers-reduced-motion: reduce) { .tabs:global([data-ready]) .ind { transition: none; } .tabs a, .seg a { transition: none; } }
</style>
