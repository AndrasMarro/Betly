<script lang="ts">
  import RarityMark from '../components/RarityMark.svelte';
  import { onDestroy } from 'svelte';
  import { settings } from '../lib/state.svelte';
  import { account } from '../lib/account.svelte';
  import { CARD_SET_1, CARD_ACH, ALL_CARDS, CARD_GROUPS, type CardGroup, type SetCardDef } from '../lib/cardSet1';
  import { collection, loadCollection, toCard, disenchant, disenchantDupes, craft, DUST } from '../lib/cards.svelte';
  import { trades, loadTrades } from '../lib/trades.svelte';
  import BetlyCard from '../components/BetlyCard.svelte';
  import CardIcon from '../components/CardIcon.svelte';

  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  let alive = true;
  onDestroy(() => (alive = false));
  let innerWidth = $state(400), innerHeight = $state(700);

  const groups = Object.keys(CARD_GROUPS) as CardGroup[];
  const main = CARD_SET_1.filter((d) => d.rarity !== 'gold');
  const own = (id: string) => collection.qty[id] ?? 0;
  const have = (list: readonly SetCardDef[]) => list.filter((d) => own(d.id) > 0).length;
  const secrets = $derived(CARD_SET_1.filter((d) => d.rarity === 'gold' && own(d.id) > 0));

  let grp = $state<CardGroup>('tank');
  let open = $state<SetCardDef | null>(null);
  let busy = $state(false);
  // secrets (081-086) only show once found; they live in their own group page
  const page = $derived(ALL_CARDS.filter((d) => d.group === grp && (d.rarity !== 'gold' || own(d.id) > 0)));
  const dupes = $derived(ALL_CARDS.reduce((n, d) => n + Math.max(0, own(d.id) - 1), 0));
  const RN: Record<string, [string, string]> = { common: ['Common', 'Common'], uncommon: ['Uncommon', 'Uncommon'], holo: ['Holo', 'Holo'], ultra: ['Full-Art', 'Full Art'], gold: ['Gold / Secret', 'Gold / Secret'] };
  // gold/secret and exclusive duplicates are only disenchanted after a separate question
  const rareDupe = (d: SetCardDef) => d.rarity === 'gold' || d.series === 2;
  function dupeAll() {
    const extra = (d: SetCardDef) => Math.max(0, own(d.id) - 1);
    const by = (f: (d: SetCardDef) => boolean) => ALL_CARDS.filter(f).reduce((n, d) => n + extra(d), 0);
    const plain = (['common', 'uncommon', 'holo', 'ultra'] as const).map((r) => [r, by((d) => !rareDupe(d) && d.rarity === r)] as const).filter(([, n]) => n > 0);
    const rare = ALL_CARDS.filter((d) => rareDupe(d) && extra(d) > 0);
    const list = plain.map(([r, n]) => `${n}× ${L(RN[r][0], RN[r][1])}`).join(', ');
    if (plain.length && !sure(`Diese Dubletten zerlegen? ${list}. Von jeder Karte bleibt eine.`, `Disenchant these duplicates? ${list}. One copy of each card stays.`)) return;
    let alsoRare = false;
    if (rare.length) {
      const names = rare.map((d) => `${extra(d)}× ${L(d.name[0], d.name[1])} (${d.series === 2 ? L('Exklusiv', 'Exclusive') : 'Gold'})`).join(', ');
      alsoRare = sure(`Achtung, seltene Dubletten: ${names}. Auch diese zerlegen? «Abbrechen» behält sie.`, `Careful, rare duplicates: ${names}. Disenchant these too? "Cancel" keeps them.`);
      if (!alsoRare && !plain.length) return;
    }
    run(() => disenchantDupes(1, alsoRare));
  }
  const cw = $derived(Math.max(96, Math.min(160, Math.floor((innerWidth - 110) / 2))));
  const dupeDust = $derived(ALL_CARDS.filter((d) => !rareDupe(d)).reduce((n, d) => n + Math.max(0, own(d.id) - 1) * DUST[d.rarity][0], 0));
  const pct = $derived(Math.round((have(main) / main.length) * 100));
  const tabs = $derived(groups.filter((g) => g === 'ach' || main.some((d) => d.group === g) || secrets.some((d) => d.group === g)).map((g) => {
    const l = g === 'ach' ? CARD_ACH : main.filter((d) => d.group === g);
    return { id: g, label: L(CARD_GROUPS[g][0], CARD_GROUPS[g][1]), h: have(l), n: l.length };
  }));

  $effect(() => { if (account.user) { loadCollection(); loadTrades(); } });

  async function run(f: () => Promise<unknown>) {
    if (busy) return;
    busy = true;
    try { await f(); } catch { /* message already shown */ }
    if (alive) busy = false;
  }
  const sure = (de: string, en: string) => confirm(L(de, en));
</script>

<svelte:window bind:innerWidth bind:innerHeight onkeydown={(e) => e.key === 'Escape' && (open = null)} />

<section class="pg">
  {#if !account.user}
    <div class="cpanel empty"><CardIcon name="lock" size={28} /><p>{L('Melde dich an, um dein Album zu sehen.', 'Sign in to see your album.')}</p></div>
  {:else}
    <div class="cpanel head rise">
      <div class="prog">
        <div class="big-n mono"><b>{have(main)}</b><span>/ {main.length}</span></div>
        <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax={main.length} aria-valuenow={have(main)}><i style:transform="scaleX({have(main) / main.length})"></i></div>
        <p class="meta">{pct}% {L('gesammelt', 'collected')}<span class="sec"><CardIcon name="spark" size={14} /> {secrets.length} Secret</span></p>
      </div>
      <div class="side">
        <span class="cprice dust" title={L('Splitter', 'Shards')}><CardIcon name="shard" size={18} /> {collection.dust}</span>
        <button class="btn" disabled={busy || dupes === 0} onclick={dupeAll}>
          <CardIcon name="shard" size={16} />
          <span>{L(`Alle Dubletten zerlegen (${dupes})`, `Disenchant all duplicates (${dupes})`)}</span>
          {#if dupes > 0}<span class="cprice dust">+{dupeDust}</span>{/if}
        </button>
      </div>
    </div>

    <div class="groups" role="tablist">
      {#each tabs as t (t.id)}
        <button role="tab" aria-selected={grp === t.id} class="g" class:on={grp === t.id} class:full={t.h === t.n} onclick={() => (grp = t.id)}>
          <span class="gn">{t.label} <small class="mono">{t.h}/{t.n}</small></span>
          <span class="gb"><i style:transform="scaleX({t.n ? t.h / t.n : 0})"></i></span>
        </button>
      {/each}
    </div>

    {#key grp}
      <div class="grid" style:--cw="{cw}px">
        {#each page as d, i (d.id)}
          <div class="rise" style:--i={Math.min(i, 8)}><button class="cell" onclick={() => (open = d)} aria-label={own(d.id) > 0 ? L(d.name[0], d.name[1]) : L('Fehlende Karte', 'Missing card')}>
            {#if own(d.id) > 0}
              <BetlyCard card={toCard(d)} width={cw} strength={8} />
              {#if own(d.id) > 1}<span class="qty">×{own(d.id)}</span>{/if}
            {:else}
              <span class="sil" style:width="{cw}px" style:height="{cw * 7 / 5}px">
                <span class="no">{String(d.no).padStart(3, '0')}</span>
                <span class="rar"><RarityMark rarity={d.rarity} size={14} /></span>
                <CardIcon name="lock" size={22} />
              </span>
            {/if}
          </button></div>
        {/each}
      </div>
    {/key}
  {/if}
</section>

{#if open}
  {@const d = open}
  {@const n = own(d.id)}
  {@const [gain, cost] = DUST[d.rarity]}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="veil" onclick={() => (open = null)}>
    <div class="big" onclick={(e) => e.stopPropagation()}>
      {#if n > 0}
        <BetlyCard card={toCard(d)} strength={22} width={Math.min(360, innerWidth - 40, (innerHeight - 250) * 5 / 7)} />
      {:else}
        <p class="miss"><CardIcon name="lock" size={22} /> {L(`Karte ${String(d.no).padStart(3, '0')} fehlt noch.`, `Card ${String(d.no).padStart(3, '0')} is still missing.`)}</p>
      {/if}
    </div>
    <div class="act cpanel" onclick={(e) => e.stopPropagation()}>
      <span class="mono have">×{n}</span>
      {#if n > 0}
        <button class="btn" disabled={busy || n < 1} onclick={() => run(() => disenchant(d.id, 1))}>{L('Zerlegen', 'Disenchant')} <span class="cprice dust">+{gain} <CardIcon name="shard" size={15} /></span></button>
      {/if}
      {#if d.series === 2}<span class="only">{L('Nur über Erfolge', 'Achievements only')}</span>
      {:else}<button class="btn primary" disabled={busy || collection.dust < cost} onclick={() => run(() => craft(d.id))}>{L('Herstellen', 'Craft')} <span class="cprice">{cost} <CardIcon name="shard" size={15} /></span></button>{/if}
      <button class="btn ghost" onclick={() => (open = null)}>{L('Schliessen', 'Close')}</button>
    </div>
  </div>
{/if}

<style>
  .pg { padding: 6px 0 0; --c-d: #a78bfa; }
  :global([data-theme='ivory']) .pg { --c-d: #6d4fd1; }
  .empty { margin-top: 18px; display: grid; justify-items: center; gap: 8px; color: var(--muted); text-align: center; }
  .head { margin-top: 18px; display: flex; gap: 20px; align-items: center; justify-content: space-between; flex-wrap: wrap; }
  .prog { flex: 1 1 260px; min-width: 0; }
  .big-n { display: flex; align-items: baseline; gap: 8px; }
  .big-n b { font-size: clamp(2.2rem, 7vw, 3rem); line-height: 1; letter-spacing: -.03em; }
  .big-n span { color: var(--muted); font-size: 1.1rem; }
  .bar, .gb { display: block; height: 8px; border-radius: 999px; background: var(--bg-2); border: 1px solid var(--line); overflow: hidden; margin-top: 10px; }
  .bar i, .gb i { display: block; height: 100%; width: 100%; background: var(--accent); transform-origin: 0 50%; transition: transform .6s var(--spring-smooth); }
  .meta { margin: 8px 0 0; font-size: .8rem; color: var(--muted); display: flex; gap: 14px; align-items: center; flex-wrap: wrap; }
  .sec { display: inline-flex; align-items: center; gap: 4px; color: var(--accent); }
  .side { display: grid; gap: 10px; justify-items: end; }
  .btn { display: inline-flex; align-items: center; gap: 8px; }
  .dust { color: var(--c-d); }
  .only { color: var(--muted); font-size: .85rem; }
  .groups { display: flex; gap: 8px; margin: 16px 0 0; overflow-x: auto; scrollbar-width: none; padding: 2px; }
  .groups::-webkit-scrollbar { display: none; }
  .g { flex: none; min-width: 96px; text-align: left; padding: 9px 12px 10px; border-radius: 14px; border: 1px solid var(--line); background: var(--bg-2); color: var(--muted); font: inherit; cursor: pointer; transition: transform .2s var(--ease-snap), opacity .2s var(--ease-snap); }
  .g.on { color: var(--text); border-color: var(--accent); background: var(--surface-2); }
  .g:active { transform: scale(.97); }
  .gn { font-size: .82rem; font-weight: 600; white-space: nowrap; }
  .gn small { opacity: .7; font-size: .7rem; margin-left: 4px; }
  .gb { height: 4px; margin-top: 7px; }
  .g.full .gb i { background: var(--c-d); }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(var(--cw), 1fr)); gap: 20px 14px; justify-items: center; margin: 22px 0 8px; }
  .cell { position: relative; background: none; border: 0; padding: 0; color: inherit; cursor: pointer; transition: transform .25s var(--spring-snappy); }
  .cell:active { transform: scale(.97); }
  .sil { display: grid; grid-template-rows: auto auto 1fr; justify-items: center; align-content: center; gap: 8px; border-radius: 12px; background: var(--bg-2); border: 1px solid var(--line); color: var(--muted); opacity: .62; padding: 12px 0; }
  .sil :global(svg) { align-self: end; opacity: .7; }
  .no { font-family: 'Geist Mono Variable', ui-monospace, monospace; font-size: 1.3rem; }
  .rar { font-size: .9rem; opacity: .8; }
  .qty { position: absolute; top: -6px; right: -6px; background: var(--accent); color: var(--accent-ink); font-size: .78rem; font-weight: 700; padding: 3px 9px; border-radius: 999px; }
  @media (hover: hover) { .cell:hover { transform: translateY(-5px); } .cell:hover:active { transform: scale(.97); } .g:not(.on):hover { opacity: .85; } }
  .veil { position: fixed; inset: 0; z-index: 200; background: rgba(0, 0, 0, .86); backdrop-filter: blur(8px); display: grid; place-items: center; align-content: center; gap: 14px; padding: 10px; }
  .miss { display: flex; align-items: center; gap: 8px; color: #fff; }
  .act { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; align-items: center; padding: 12px 14px; border-radius: 16px; }
  .act .btn { gap: 10px; }
  .have { font-size: 1.1rem; font-weight: 700; padding: 0 6px; }
  @media (max-width: 560px) {
    .grid { gap: 16px 10px; }
    .side { justify-items: stretch; width: 100%; }
    .side .btn { justify-content: center; }
    .act .btn { flex: 1 1 40%; justify-content: center; }
  }
  @media (prefers-reduced-motion: reduce) { .cell, .g { transition: none; } .bar i, .gb i { transition: none; } }
</style>
