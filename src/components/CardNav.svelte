<script lang="ts" module>
  // Two sides of the vault; shop and guide belong to both.
  export const SIDES = {
    cards: ['packs', 'album', 'trades', 'lucky', 'market', 'duel'],
    cases: ['armory', 'arsenal'],
  } as const;
  export type Side = keyof typeof SIDES;
  export const sideOf = (r: string): Side | null => ((SIDES.cases as readonly string[]).includes(r) ? 'cases' : (SIDES.cards as readonly string[]).includes(r) ? 'cards' : null);
  // last page per side, so switching back lands where you were
  const last: Record<Side, string> = { cards: 'packs', cases: 'armory' };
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
    return s ?? lastSide;
  });
  const inbox = $derived(trades.list.filter((t) => t.dir === 'in' && t.status === 'open').length);
  const SPLIT: [Side, IconName, string, string, string, string][] = [
    ['cards', 'pack', 'Karten', 'Cards', 'Packs, Album, Tausch', 'Packs, album, trades'],
    ['cases', 'weapon', 'Kisten', 'Crates', 'Waffen-Kisten, Arsenal', 'Weapon crates, arsenal'],
  ];
</script>

{#if current !== 'shop'}
<div class="split" role="tablist" aria-label={L('Bereich', 'Section')}>
  {#each SPLIT as [id, ico, de, en, sde, sen]}
    <a href="#/{last[id]}" role="tab" aria-selected={side === id} class="half {id}" class:on={side === id}>
      <span class="hi"><CardIcon name={ico} size={22} /></span>
      <span class="ht"><b>{L(de, en)}</b><small>{L(sde, sen)}</small></span>
    </a>
  {/each}
</div>
{/if}

<nav class="cn" aria-label={L('Tresor', 'Vault')}>
  <div class="tabs" use:slider={current + side + inbox + settings.lang}>
    <i class="ind" aria-hidden="true"></i>
    {#each [...SIDES[side], 'showroom', 'achievements', 'shop', 'cards-guide'] as id (id)}
      {@const [ico, de, en, sde, sen] = T[id]}
      <a href="#/{id}" class:on={current === id} class:aux={id === 'achievements'} aria-current={current === id ? 'page' : undefined}>
        <CardIcon name={ico} size={18} />
        <span class="full">{L(de, en)}</span><span class="short">{L(sde, sen)}</span>
        {#if id === 'trades' && inbox}<span class="mk">{inbox}</span>{/if}
        {#if id === 'achievements' && claimable()}<span class="dot" aria-label={L('Abholbar', 'Claimable')}></span>{/if}
      </a>
    {/each}
  </div>
</nav>

<style>
  .split { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 6px 0 12px; padding: 4px; border-radius: 18px; background: var(--bg-2); border: 1px solid var(--line); }
  .half { --hc: var(--accent); display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 14px; text-decoration: none; color: var(--muted); border: 1px solid transparent; transition: background-color .25s var(--ease-snap), color .2s var(--ease-snap), transform .2s var(--ease-snap), border-color .25s var(--ease-snap); }
  .half.cases { --hc: #e4ae39; }
  .half.on { color: var(--text); background: var(--surface-2); border-color: color-mix(in srgb, var(--hc) 45%, var(--line-2)); box-shadow: 0 8px 24px -14px color-mix(in srgb, var(--hc) 70%, transparent); }
  .half:active { transform: scale(.98); }
  .hi { width: 40px; height: 40px; flex: none; border-radius: 12px; display: grid; place-items: center; background: var(--surface); border: 1px solid var(--line-2); transition: color .2s var(--ease-snap), transform .4s var(--spring-snappy); }
  .half.on .hi { color: var(--hc); transform: rotate(-6deg) scale(1.05); }
  .ht { display: grid; gap: 1px; min-width: 0; }
  .ht b { font-size: 1.02rem; letter-spacing: -.01em; }
  .ht small { font-size: .76rem; opacity: .8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  @media (hover: hover) { .half:not(.on):hover { color: var(--text); background: color-mix(in srgb, var(--surface-2) 50%, transparent); } }

  .cn { position: sticky; top: var(--nav-h, 68px); z-index: 20; background: var(--surface); border-bottom: 1px solid var(--line); margin-inline: -4px; padding-inline: 4px; }
  .tabs { position: relative; display: flex; gap: 2px; overflow-x: auto; overflow-y: hidden; scrollbar-width: none; }
  .tabs::-webkit-scrollbar { display: none; }
  .tabs a { display: inline-flex; align-items: center; gap: 8px; color: var(--muted); font-weight: 600; padding: 11px 14px 13px; position: relative; white-space: nowrap; text-decoration: none; border-radius: 10px 10px 0 0; transition: color .2s var(--ease-snap), transform .2s var(--ease-snap); animation: tin .35s var(--spring-snappy) backwards; }
  @keyframes tin { from { opacity: 0; transform: translateY(4px); } }
  .tabs a.aux { margin-left: auto; }
  .tabs a.on { color: var(--text); }
  .tabs a:active { transform: scale(.97); }
  .ind { position: absolute; left: 0; bottom: 0; width: 1px; height: 3px; border-radius: 3px 3px 0 0; background: var(--accent); transform-origin: 0 0; transform: translateX(var(--x, 0px)) scaleX(var(--w, 0)); pointer-events: none; }
  .tabs:global([data-ready]) .ind { transition: transform .5s var(--spring-smooth); }
  .short { display: none; }
  .dot { position: absolute; top: 7px; left: 26px; width: 8px; height: 8px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 0 2px var(--surface); pointer-events: none; }
  .mk { background: var(--accent); color: var(--accent-ink); font-size: .72rem; font-weight: 700; padding: 1px 7px; border-radius: 999px; }
  @media (hover: hover) { .tabs a:not(.on):hover { color: var(--text); } }
  @media (max-width: 760px) { .tabs a { padding: 10px 11px 12px; gap: 6px; } }
  @media (max-width: 520px) {
    .full { display: none; } .short { display: inline; font-size: .85rem; } .tabs a { padding: 9px 10px 11px; }
    .half { padding: 9px 10px; gap: 9px; } .hi { width: 34px; height: 34px; } .ht small { display: none; }
  }
  @media (prefers-reduced-motion: reduce) { .tabs:global([data-ready]) .ind { transition: none; } .tabs a, .half, .hi { transition: none; animation: none; } .half.on .hi { transform: none; } }
</style>
