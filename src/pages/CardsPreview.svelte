<script lang="ts">
  import { settings } from '../lib/state.svelte';
  import BetlyCard, { type CardData, type Rarity } from '../components/BetlyCard.svelte';
  import { CARD_SET_1, CARD_GROUPS, STAT_LABELS, type CardGroup, type SetCardDef } from '../lib/cardSet1';

  const ART = Object.fromEntries(
    Object.entries(import.meta.glob('../assets/cards/*.webp', { eager: true, import: 'default' }))
      .map(([k, v]) => [k.split('/').pop()!.replace('.webp', ''), v as string])
  );

  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);

  const RARITY_LABELS: Record<Exclude<Rarity, 'variant'>, [string, string]> = {
    common: ['Common', 'Common'],
    uncommon: ['Uncommon', 'Uncommon'],
    holo: ['Holo-Rare', 'Holo Rare'],
    ultra: ['Full-Art', 'Full Art'],
    gold: ['Gold / Secret', 'Gold / Secret'],
  };

  const toCard = (d: SetCardDef): CardData => ({
    id: d.id,
    img: ART[d.id],
    name: L(d.name[0], d.name[1]),
    power: d.power,
    type: d.type,
    rarity: d.rarity,
    no: d.no,
    stats: d.stats && STAT_LABELS[d.group]
      ? STAT_LABELS[d.group]!.map((l, i) => [l[0], l[1], d.stats![i]] as [string, string, number])
      : [],
    flavor: d.flavor,
  });

  const readyCount = CARD_SET_1.filter((d) => !!ART[d.id]).length;
  let artFilter = $state<'all' | 'ready' | 'missing'>('all');
  let rarityFilter = $state<'all' | Exclude<Rarity, 'variant'>>('all');
  let groupFilter = $state<'all' | CardGroup>('all');
  let back = $state(false);
  let open = $state<SetCardDef | null>(null);
  let innerWidth = $state(400), innerHeight = $state(700);

  const visible = $derived(
    CARD_SET_1.filter((d) => {
      if (artFilter === 'ready' && !ART[d.id]) return false;
      if (artFilter === 'missing' && ART[d.id]) return false;
      if (rarityFilter !== 'all' && d.rarity !== rarityFilter) return false;
      if (groupFilter !== 'all' && d.group !== groupFilter) return false;
      return true;
    })
  );
</script>

<svelte:window bind:innerWidth bind:innerHeight onkeydown={(e) => e.key === 'Escape' && (open = null)} />

<section class="wrap pg">
  <div class="top">
    <div>
      <h1>{L('Sammelkarten – Serie 1 «Eröffnung» (BTL-01)', 'Collectible cards – Series 1 "Opening" (BTL-01)')}</h1>
      <p class="hint">
        {L(
          `${readyCount} von ${CARD_SET_1.length} Motiven liegen als 600×840 WebP in src/assets/cards/. Karte antippen für die Grossansicht.`,
          `${readyCount} of ${CARD_SET_1.length} motifs are ready as 600×840 WebP in src/assets/cards/. Tap a card for the large view.`
        )}
      </p>
    </div>
    <button class="btn" onclick={() => (back = !back)} aria-pressed={back}>
      {back ? L('Vorderseite zeigen', 'Show front') : L('Rückseite zeigen', 'Show back')}
    </button>
  </div>

  <div class="filters">
    <div class="seg" role="group" aria-label={L('Bildstatus', 'Artwork status')}>
      <button class:on={artFilter === 'all'} onclick={() => (artFilter = 'all')}>{L('Alle', 'All')} ({CARD_SET_1.length})</button>
      <button class:on={artFilter === 'ready'} onclick={() => (artFilter = 'ready')}>{L('Mit Bild', 'Ready')} ({readyCount})</button>
      <button class:on={artFilter === 'missing'} onclick={() => (artFilter = 'missing')}>{L('Ohne Bild', 'Pending')} ({CARD_SET_1.length - readyCount})</button>
    </div>

    <div class="seg" role="group" aria-label={L('Seltenheit', 'Rarity')}>
      <button class:on={rarityFilter === 'all'} onclick={() => (rarityFilter = 'all')}>{L('Alle Stufen', 'All rarities')}</button>
      {#each Object.entries(RARITY_LABELS) as [key, label]}
        <button class:on={rarityFilter === key} onclick={() => (rarityFilter = key as typeof rarityFilter)}>{L(label[0], label[1])}</button>
      {/each}
    </div>

    <select class="grp" bind:value={groupFilter} aria-label={L('Gruppe', 'Group')}>
      <option value="all">{L('Alle Gruppen', 'All groups')}</option>
      {#each Object.entries(CARD_GROUPS).filter(([k]) => k !== 'ach') as [key, label]}
        <option value={key}>{L(label[0], label[1])}</option>
      {/each}
    </select>
  </div>

  <div class="grid">
    {#each visible as d (d.id)}
      <button class="cell" onclick={() => (open = d)} aria-label={L(d.name[0], d.name[1])}>
        <BetlyCard card={toCard(d)} {back} width={232} />
        <span class="lbl">
          <b>{String(d.no).padStart(3, '0')}/080</b> · {L(RARITY_LABELS[d.rarity][0], RARITY_LABELS[d.rarity][1])}
        </span>
      </button>
    {/each}
  </div>
</section>

{#if open}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="veil" onclick={() => (open = null)}>
    <div class="big" onclick={(e) => e.stopPropagation()}>
      <BetlyCard card={toCard(open)} {back} strength={22} width={Math.min(380, innerWidth - 40, (innerHeight - 100) * 5 / 7)} />
    </div>
    <button class="btn close" onclick={() => (open = null)}>{L('Schliessen', 'Close')}</button>
  </div>
{/if}

<style>
  .pg { padding: 24px 20px 60px; background: var(--surface); border: 1px solid var(--line); border-radius: 20px; margin-block: 20px 48px; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; }
  h1 { margin: 0 0 6px; font-size: 1.5rem; letter-spacing: -0.02em; }
  .hint { color: var(--muted); margin: 0; max-width: 68ch; }
  .filters { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-top: 18px; }
  .seg { display: inline-flex; flex-wrap: wrap; gap: 3px; padding: 3px; border-radius: 999px; border: 1px solid var(--line); background: var(--bg-2); }
  .seg button { border: 0; background: transparent; color: var(--muted); padding: 6px 12px; border-radius: 999px; font-size: 0.8rem; font-weight: 500; transition: color .15s, background .15s; }
  .seg button:hover { color: var(--text); }
  .seg button.on { background: var(--surface-2); color: var(--text); }
  .grp { min-height: 36px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--line-2); background: var(--bg-2); color: var(--text); font-size: 0.82rem; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(232px, 1fr)); gap: 26px 18px; justify-items: center; margin-top: 24px; }
  .cell { background: none; border: 0; color: inherit; cursor: pointer; display: grid; gap: 8px; justify-items: center; padding: 0; font: inherit; }
  .lbl { font-size: 0.78rem; letter-spacing: 0.05em; text-transform: uppercase; color: var(--muted); }
  .lbl b { color: var(--text); font-family: 'Geist Mono Variable', ui-monospace, monospace; }
  .veil { position: fixed; inset: 0; z-index: 200; background: rgba(0, 0, 0, 0.86); backdrop-filter: blur(8px); display: grid; place-items: center; align-content: center; gap: 14px; }
  @media (max-width: 560px) { .grid { grid-template-columns: 1fr; } .pg { padding: 18px 14px 40px; } }
</style>
