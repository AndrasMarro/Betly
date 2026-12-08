<script lang="ts">
  import { settings, fmt } from '../lib/state.svelte';
  import { achievements, claimAchievement, goalText, fill, progressText, type Achievement } from '../lib/achievements.svelte';
  import { itemName } from '../lib/shop.svelte';
  import { say } from '../lib/ranks.svelte';
  import CardIcon from './CardIcon.svelte';
  import { supplies, loadSupplies } from '../lib/market.svelte';
  import { take } from '../lib/overflow';
  import { askExchange } from '../lib/exchange.svelte';
  import PackOpening from './PackOpening.svelte';

  let { a }: { a: Achievement } = $props();
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  let busy = $state(false);
  let drawn = $state<{ cards: string[]; isNew: boolean[] } | null>(null);
  const frac = $derived(fill(a));
  // the popover sits in the top layer and has a transform: close it and render the pack on <body>, else the fixed stage is anchored to / clipped by it
  const portal = (n: HTMLElement) => { document.body.appendChild(n); return { destroy: () => n.remove() }; };
  async function claim(e: MouseEvent) {
    (e.currentTarget as HTMLElement).closest<HTMLElement>('[popover]')?.hidePopover();
    busy = true;
    await loadSupplies();
    const over = supplies.v ? take({ ...supplies.v }, a) : { energy: 0, tokens: 0 };
    if ((over.energy || over.tokens) && !(await askExchange(over))) { busy = false; return; }
    const had = a.hidden_card;
    const err = await claimAchievement(a.id);
    busy = false;
    if (err) return say(err);
    const id = had ? achievements.list.find((x) => x.id === a.id)?.card_id : null;
    if (id) drawn = { cards: [id], isNew: [true] };
  }
</script>

<div class="row t{a.tier}" class:done={a.done} class:got={a.claimed}>
  <svg class="medal" viewBox="0 0 24 24" width="34" height="34" aria-label={[L('Bronze', 'Bronze'), L('Silber', 'Silver'), L('Gold', 'Gold')][a.tier - 1]} role="img">
    <path d="M7 2h4l1 6H8L7 2Zm6 0h4l-1 6h-4l1-6Z" fill="currentColor" fill-opacity=".45" />
    <circle cx="12" cy="15" r="7" fill="currentColor" fill-opacity=".25" stroke="currentColor" stroke-width="1.6" />
    <circle cx="12" cy="15" r="4" fill="none" stroke="currentColor" stroke-width="1.2" stroke-opacity=".7" />
    <text x="12" y="17.4" text-anchor="middle" font-size="6.5" font-weight="700" fill="currentColor">{a.tier}</text>
  </svg>
  <div class="mid">
    <b>{settings.lang === 'de' ? a.name_de : a.name_en}</b>
    <small>{goalText(a)}</small>
    {#if a.title_id}<span class="nt" title={L('Nametag', 'Nametag')}>🏷️ {itemName(a.title_id)}</span>{/if}
    <div class="bar" aria-hidden="true"><i style:transform="scaleX({frac})"></i></div>
  </div>
  <span class="num mono">{progressText(a)}</span>
  {#snippet prize(kind: Achievement['reward_kind'], n: number)}
    <span class="pz k-{kind}">{#if kind === 'credits'}<span class="chip" data-v="1000" style="--size:15px"></span>{:else}<CardIcon name={kind === 'shards' ? 'shard' : kind === 'tokens' ? 'token' : 'energy'} size={15} />{/if}<b class="mono" title={kind === 'credits' ? fmt(n) : undefined}>{kind === 'credits' && n >= 1000 ? `${+(n / 1000).toFixed(1)}k` : n}</b></span>
  {/snippet}
  <span class="rw" title={L('Belohnung', 'Reward')}>
    {@render prize(a.reward_kind, a.reward)}
    {#if a.extra_kind && a.extra}{@render prize(a.extra_kind, a.extra)}{/if}
    {#if a.hidden_card}<i class="hc" class:got={a.claimed} title={a.claimed ? L('Karte erhalten', 'Card received') : L('Versteckte Karte', 'Hidden card')}>{a.claimed ? '✓' : '?'}</i>{/if}
  </span>
  <span class="act">
    {#if a.claimed}<span class="ok" aria-label={L('Abgeholt', 'Claimed')}><CardIcon name="check" size={18} /></span>
    {:else if a.done}<button class="btn sm primary" disabled={busy} onclick={claim}>{L('Abholen', 'Claim')}</button>
    {:else}<span class="slot" aria-hidden="true"></span>{/if}
  </span>
</div>
{#if drawn}<div use:portal style="display:contents"><PackOpening {drawn} variant="ach" onclose={() => (drawn = null)} /></div>{/if}

<style>
  .row { --m: #c0814a; display: grid; grid-template-columns: 34px minmax(0, 1fr) 64px 128px 76px; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 14px; background: var(--surface-2); border: 1px solid var(--line); }
  .t2 { --m: #b8c2cc; } .t3 { --m: #e4ae39; }
  .row.done:not(.got) { border-color: color-mix(in srgb, var(--m) 55%, var(--line)); }
  .medal { color: var(--m); filter: grayscale(.85) opacity(.6); }
  .row.done .medal { filter: none; }
  .mid { display: grid; gap: 2px; min-width: 0; }
  .mid b { font-size: .95rem; }
  .nt { display: inline-flex; width: fit-content; align-items: center; gap: 4px; margin-top: 2px; padding: 1px 7px; border-radius: 999px; font-size: .68rem; font-weight: 700; color: var(--gold, #f2c046); background: color-mix(in srgb, var(--gold, #f2c046) 14%, transparent); border: 1px solid color-mix(in srgb, var(--gold, #f2c046) 35%, transparent); }
  small { color: var(--muted); font-size: .78rem; }
  .bar { height: 5px; border-radius: 3px; background: var(--line); overflow: hidden; margin-top: 3px; }
  .bar i { display: block; height: 100%; width: 100%; background: var(--m); transform-origin: 0 0; transition: transform .5s var(--ease-snap); }
  .num { font-size: .78rem; color: var(--muted); text-align: right; white-space: nowrap; }
  .rw { display: flex; align-items: center; justify-content: flex-end; gap: 8px; white-space: nowrap; }
  .pz { display: inline-flex; align-items: center; gap: 4px; color: #a78bfa; }
  .pz.k-energy { color: #ffd24a; } .pz.k-tokens { color: #2fd3a6; }
  .hc { display: inline-grid; place-items: center; width: 18px; height: 24px; margin-left: 4px; border-radius: 4px; font: 800 .75rem/1 system-ui, sans-serif; font-style: normal; color: #ffc933; border: 1px dashed #ffc93399; background: repeating-linear-gradient(-45deg, #0000 0 4px, #ffffff10 4px 8px); }
  .hc.got { border-style: solid; color: var(--accent); border-color: var(--accent); }
  .pz b { color: var(--text); font-size: .9rem; }
  .act { display: flex; justify-content: center; }
  .slot { width: 18px; height: 18px; border-radius: 50%; border: 1.5px dashed var(--line-2); } /* placeholder where the check / claim button goes */
  .ok { color: var(--accent); display: grid; }
  @media (max-width: 560px) {
    .row { grid-template-columns: 30px minmax(0, 1fr) 112px; gap: 8px 10px; }
    .rw { flex-wrap: wrap; row-gap: 2px; }
    .num { display: none; }
    .act { grid-column: 2 / 4; justify-content: flex-start; }
    .act:has(.slot) { display: none; }
    .rw { grid-column: 3; grid-row: 1; }
  }
  @media (prefers-reduced-motion: reduce) { .bar i { transition: none; } }
</style>
