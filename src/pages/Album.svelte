<script lang="ts">
  import { onDestroy } from 'svelte';
  import { settings } from '../lib/state.svelte';
  import { account } from '../lib/account.svelte';
  import { CARD_SET_1, CARD_GROUPS, type CardGroup, type SetCardDef } from '../lib/cardSet1';
  import { collection, loadCollection, toCard, disenchant, disenchantDupes, craft, DUST } from '../lib/cards.svelte';
  import { trades, loadTrades } from '../lib/trades.svelte';
  import BetlyCard from '../components/BetlyCard.svelte';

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
  const page = $derived(CARD_SET_1.filter((d) => d.group === grp && (d.rarity !== 'gold' || own(d.id) > 0)));
  const dupes = $derived(CARD_SET_1.reduce((n, d) => n + Math.max(0, own(d.id) - 1), 0));
  const cw = $derived(Math.max(104, Math.min(190, Math.floor((innerWidth - 60) / 2))));

  $effect(() => { if (account.user) { loadCollection(); loadTrades(); } });
  const inbox = $derived(trades.list.filter((t) => t.dir === 'in' && t.status === 'open').length);

  async function run(f: () => Promise<unknown>) {
    if (busy) return;
    busy = true;
    try { await f(); } catch { /* message already shown */ }
    if (alive) busy = false;
  }
  const sure = (de: string, en: string) => confirm(L(de, en));
</script>

<svelte:window bind:innerWidth bind:innerHeight onkeydown={(e) => e.key === 'Escape' && (open = null)} />

<section class="wrap pg">
  <div class="top">
    <div>
      <h1>{L('Album', 'Album')}</h1>
      <p class="hint mono">{have(main)} / {main.length}{secrets.length ? ` + ${secrets.length} Secret` : ''}</p>
    </div>
    <div class="row">
      <span class="dust" title={L('Splitter', 'Shards')}>◈ {collection.dust}</span>
      <a class="btn" href="#/packs">{L('Packs', 'Packs')}</a>
      <a class="btn tr" href="#/trades">{L('Tausch', 'Trade')}{#if inbox}<span class="mark" aria-label={L(`${inbox} offene Angebote`, `${inbox} open offers`)}>{inbox}</span>{/if}</a>
    </div>
  </div>

  {#if !account.user}
    <p class="hint">{L('Melde dich an, um dein Album zu sehen.', 'Sign in to see your album.')}</p>
  {:else}
    <div class="tabs" role="tablist">
      {#each groups as g}
        {@const list = main.filter((d) => d.group === g)}
        {#if list.length || secrets.some((d) => d.group === g)}
          <button role="tab" aria-selected={grp === g} class:on={grp === g} onclick={() => (grp = g)}>
            {L(CARD_GROUPS[g][0], CARD_GROUPS[g][1])} <small>{have(list)}/{list.length}</small>
          </button>
        {/if}
      {/each}
    </div>

    <div class="grid">
      {#each page as d (d.id)}
        {#if own(d.id) > 0}
          <button class="cell" onclick={() => (open = d)} aria-label={L(d.name[0], d.name[1])}>
            <BetlyCard card={toCard(d)} width={cw} strength={8} />
            {#if own(d.id) > 1}<span class="qty">×{own(d.id)}</span>{/if}
          </button>
        {:else}
          <button class="cell ghost" onclick={() => (open = d)} style:width="{cw}px" style:height="{cw * 7 / 5}px" aria-label={L('Fehlende Karte', 'Missing card')}>
            <span class="no">{String(d.no).padStart(3, '0')}</span>
          </button>
        {/if}
      {/each}
    </div>

    <button class="btn" disabled={busy || dupes === 0} onclick={() => sure('Alle Dubletten zerlegen? Von jeder Karte bleibt eine.', 'Disenchant all duplicates? One copy of each card stays.') && run(() => disenchantDupes(1))}>
      {L(`Alle Dubletten zerlegen (${dupes})`, `Disenchant all duplicates (${dupes})`)}
    </button>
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
        <BetlyCard card={toCard(d)} strength={22} width={Math.min(360, innerWidth - 40, (innerHeight - 190) * 5 / 7)} />
      {:else}
        <p class="hint">{L(`Karte ${String(d.no).padStart(3, '0')} fehlt noch.`, `Card ${String(d.no).padStart(3, '0')} is still missing.`)}</p>
      {/if}
    </div>
    <div class="act" onclick={(e) => e.stopPropagation()}>
      <span class="mono">×{n}</span>
      {#if n > 0}
        <button class="btn" disabled={busy || n < 1} onclick={() => run(() => disenchant(d.id, 1))}>{L(`Zerlegen +${gain} ◈`, `Disenchant +${gain} ◈`)}</button>
      {/if}
      <button class="btn" disabled={busy || collection.dust < cost} onclick={() => run(() => craft(d.id))}>{L(`Herstellen ${cost} ◈`, `Craft ${cost} ◈`)}</button>
      <button class="btn ghost" onclick={() => (open = null)}>{L('Schliessen', 'Close')}</button>
    </div>
  </div>
{/if}

<style>
  .pg { padding: 24px 20px 60px; background: var(--surface); border: 1px solid var(--line); border-radius: 20px; margin-block: 20px 48px; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
  h1 { margin: 0; font-size: 1.5rem; letter-spacing: -0.02em; }
  .hint { color: var(--muted); margin: 6px 0 0; }
  .row { display: flex; gap: 10px; align-items: center; }
  .dust { font-family: 'Geist Mono Variable', ui-monospace, monospace; padding: 8px 14px; border-radius: 999px; border: 1px solid var(--line-2); background: var(--bg-2); }
  .tabs { display: flex; gap: 4px; flex-wrap: wrap; margin-top: 18px; padding: 3px; border-radius: 16px; border: 1px solid var(--line); background: var(--bg-2); }
  .tabs button { border: 0; background: transparent; color: var(--muted); padding: 7px 12px; border-radius: 12px; font-size: .8rem; font-weight: 500; }
  .tabs button.on { background: var(--surface-2); color: var(--text); }
  .tabs small { opacity: .7; margin-left: 4px; }
  .grid { display: flex; flex-wrap: wrap; gap: 20px 16px; justify-content: center; margin: 24px 0; }
  .cell { position: relative; background: none; border: 0; padding: 0; color: inherit; cursor: pointer; }
  .cell.ghost { border: 2px dashed var(--line-2); border-radius: 12px; background: var(--bg-2); display: grid; place-items: center; opacity: .6; }
  .no { font-family: 'Geist Mono Variable', ui-monospace, monospace; font-size: 1.4rem; color: var(--muted); }
  .qty { position: absolute; top: -6px; right: -6px; background: var(--accent); color: var(--accent-ink); font-size: .78rem; font-weight: 700; padding: 3px 9px; border-radius: 999px; }
  .tr { position: relative; }
  .mark { margin-left: 6px; background: var(--accent); color: var(--accent-ink); font-size: .72rem; font-weight: 700; padding: 1px 7px; border-radius: 999px; }
  .veil { position: fixed; inset: 0; z-index: 200; background: rgba(0, 0, 0, .86); backdrop-filter: blur(8px); display: grid; place-items: center; align-content: center; gap: 14px; padding: 10px; }
  .act { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; align-items: center; color: #fff; }
  @media (max-width: 560px) { .pg { padding: 18px 14px 40px; } .grid { gap: 16px 10px; } }
</style>
