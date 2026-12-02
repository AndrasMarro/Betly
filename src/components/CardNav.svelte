<script lang="ts">
  import { settings } from '../lib/state.svelte';
  import { account } from '../lib/account.svelte';
  import { supplies, loadSupplies } from '../lib/market.svelte';
  import { trades } from '../lib/trades.svelte';

  let { current }: { current: 'packs' | 'album' | 'trades' | 'market' | 'lucky' } = $props();
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  const TABS = [['packs', 'Packs', 'Packs'], ['album', 'Album', 'Album'], ['trades', 'Tausch', 'Trade'], ['market', 'Schwarzmarkt', 'Black market'], ['lucky', 'Glücksgriff', 'Lucky pick']] as const;
  $effect(() => { if (account.user) loadSupplies(); });
  const inbox = $derived(trades.list.filter((t) => t.dir === 'in' && t.status === 'open').length);
</script>

<nav class="cn" aria-label={L('Karten', 'Cards')}>
  <div class="tabs">
    {#each TABS as [id, de, en]}
      <a href="#/{id}" class:on={current === id} aria-current={current === id ? 'page' : undefined}>{L(de, en)}{#if id === 'trades' && inbox}<span class="mk">{inbox}</span>{/if}</a>
    {/each}
  </div>
  {#if account.user && supplies.v}
    <div class="sup mono">
      <span title={L('Energie (Glücksgriff)', 'Energy (lucky pick)')}>⚡ {supplies.v.energy}/3</span>
      <span title={L('Tauschmarken', 'Trade tokens')}>⇄ {supplies.v.tokens}/3</span>
      <span title={L('Splitter', 'Shards')}>◈ {supplies.v.dust}</span>
    </div>
  {/if}
</nav>

<style>
  .cn { display: flex; justify-content: space-between; align-items: center; gap: 8px 16px; flex-wrap: wrap; border-bottom: 1px solid var(--line); margin-bottom: 4px; }
  .tabs { display: flex; gap: 2px; overflow-x: auto; overflow-y: hidden; max-width: 100%; }
  .tabs a { color: var(--muted); font-weight: 600; padding: 10px 14px; border-bottom: 2px solid transparent; margin-bottom: -1px; white-space: nowrap; text-decoration: none; }
  .tabs a.on { color: var(--text); border-bottom-color: var(--accent); }
  .mk { margin-left: 6px; background: var(--accent); color: var(--accent-ink); font-size: .72rem; font-weight: 700; padding: 1px 7px; border-radius: 999px; }
  .sup { display: flex; gap: 12px; font-size: .8rem; color: var(--muted); padding-bottom: 6px; }
  @media (max-width: 560px) { .tabs a { padding: 9px 11px; } }
</style>
