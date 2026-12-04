<script lang="ts">
  // A friend's profile: avatar with frame, tag, title, friends since, collection and their cards.
  import { friendProfile, type Friend, type FriendProfile } from '../lib/ranks.svelte';
  import { friendAlbum, type AlbumRow } from '../lib/trades.svelte';
  import { toCard } from '../lib/cards.svelte';
  import { CARD_SET_1, ALL_CARDS } from '../lib/cardSet1';
  import { settings, ui } from '../lib/state.svelte';
  import { itemName } from '../lib/shop.svelte';
  import Avatar from './Avatar.svelte';
  import PlayerTag from './PlayerTag.svelte';
  import BetlyCard from './BetlyCard.svelte';
  import CardIcon from './CardIcon.svelte';
  import CardZoom from './CardZoom.svelte';
  import ShowcaseView from './ShowcaseView.svelte';
  let { friend, onback }: { friend: Friend; onback: () => void } = $props();
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  let p = $state<FriendProfile | null>(null), album = $state<AlbumRow[]>([]), err = $state(''), alive = true;
  let zoom = $state<ReturnType<typeof toCard> | null>(null);
  $effect(() => () => { alive = false; });
  (async () => {
    const [r, a] = await Promise.all([friendProfile(friend.uid), friendAlbum(friend.uid)]);
    if (!alive) return;
    if ('p' in r) { p = r.p; album = a; } else err = r.err === 'friend' ? L('Ihr seid nicht (mehr) befreundet.', 'You are not friends (any more).') : L('Nicht erreichbar.', 'Unreachable.');
  })();
  const RANK = { gold: 0, ultra: 1, holo: 2, uncommon: 3, common: 4 };
  const qty = $derived(Object.fromEntries(album.map((r) => [r.card_id, r.qty])));
  const cards = $derived(ALL_CARDS.filter((c) => (qty[c.id] ?? 0) > 0).sort((a, b) => RANK[a.rarity] - RANK[b.rarity] || a.no - b.no));
  const since = $derived(p?.since ? new Date(p.since).toLocaleDateString(settings.lang === 'de' ? 'de-CH' : 'en-GB') : '');
  const shown = $derived(p ?? { name: friend.name, code: friend.code, title: friend.title, frame: friend.frame, avatar: friend.avatar, photo: friend.photo, upload: friend.upload, online: friend.online });
</script>

<div class="fp">
  <button class="back" onclick={onback} aria-label={L('Zurück', 'Back')}>
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6" /></svg>{L('Freunde', 'Friends')}
  </button>
  <div class="head ptag-host">
    <Avatar avatar={shown.avatar} upload={shown.upload} google={shown.photo} name={shown.name} frame={shown.frame} size={88} online={!!shown.online} />
    <PlayerTag name={shown.name} code={shown.code} title={shown.title} size="lg" />
    <small class="onl" class:on={shown.online}>{shown.online ? 'Online' : 'Offline'}</small>
    {#if since}<small>{L('Freunde seit', 'Friends since')} {since}</small>{/if}
  </div>
  {#if err}<p class="small muted">{err}</p>
  {:else if p}
    {#if p.show_cards?.length || p.show_weapons?.length}
      <section class="show" aria-label="Showcase"><ShowcaseView cards={p.show_cards ?? []} weapons={p.show_weapons ?? []} /></section>
    {/if}
    <div class="stat"><b class="mono">{p.kinds} / {CARD_SET_1.length}</b><span>{L('Karten gesammelt', 'cards collected')}</span></div>
    <a class="btn primary" href="#/trades?to={friend.uid}" onclick={() => { ui.tradeTo = friend.uid; ui.account = false; }}><CardIcon name="trade" size={18} />{L('Tauschen', 'Trade')}</a>
    {#if cards.length}
      <div class="grid">
        {#each cards as c (c.id)}
          <button type="button" class="c" onclick={() => (zoom = toCard(c))} aria-label={L(c.name[0], c.name[1])}><BetlyCard card={toCard(c)} width={72} strength={0} />{#if qty[c.id] > 1}<b class="n">×{qty[c.id]}</b>{/if}</button>
        {/each}
      </div>
    {:else}<p class="small muted">{L('Noch keine Karten.', 'No cards yet.')}</p>{/if}
  {:else}<p class="small muted">…</p>{/if}
</div>

{#if zoom}<CardZoom card={zoom} onclose={() => (zoom = null)} />{/if}

<style>
  .fp { display: grid; gap: 14px; animation: in 0.3s var(--ease-snap) both; }
  @keyframes in { from { opacity: 0; transform: translateX(10px); } }
  .back { justify-self: start; display: inline-flex; align-items: center; gap: 4px; min-height: 36px; padding: 0 12px 0 6px; border: 0; border-radius: 999px; background: var(--bg-2); color: var(--text); font: inherit; font-size: 0.85rem; }
  .head { display: grid; justify-items: center; gap: 6px; text-align: center; }
  small { color: var(--muted); }
  .small { font-size: 0.82rem; margin: 0; }
  .muted { color: var(--muted); }
  .onl { font-size: 0.74rem; }
  .onl.on { color: #34d17b; }
  .show { padding: 6px 10px; border-radius: 18px; background: var(--bg-2); }
  .stat { display: flex; align-items: baseline; justify-content: center; gap: 8px; padding: 10px; border-radius: 14px; background: var(--bg-2); }
  .stat b { font-size: 1.2rem; }
  .stat span { color: var(--muted); font-size: 0.82rem; }
  .btn { width: 100%; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(72px, 1fr)); gap: 10px 8px; justify-items: center; max-height: 340px; overflow-y: auto; padding: 4px; }
  .c { position: relative; line-height: 0; border: 0; background: none; padding: 0; cursor: zoom-in; border-radius: 8px; }
  .n { position: absolute; right: -4px; bottom: -4px; line-height: 1; font-size: 0.7rem; padding: 3px 6px; border-radius: 999px; background: var(--text); color: var(--bg); }
  @media (prefers-reduced-motion: reduce) { .fp { animation: none; } }
</style>
