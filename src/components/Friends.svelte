<script lang="ts">
  // Friends tab of the account dialog: add by code, requests, list with a profile view and a menu per friend.
  import { addFriend, acceptFriend, removeFriend, loadFriends, friendList, type Friend } from '../lib/ranks.svelte';
  import { settings, ui } from '../lib/state.svelte';
  import { itemName } from '../lib/shop.svelte';
  import Avatar from './Avatar.svelte';
  import PlayerTag from './PlayerTag.svelte';
  import CardIcon from './CardIcon.svelte';
  import FriendProfile from './FriendProfile.svelte';
  import PopMenu from './PopMenu.svelte';
  import { tick, onMount } from 'svelte';
  let status = $state('');
  let tm: ReturnType<typeof setTimeout>;
  const flash = (m: string) => { status = m; clearTimeout(tm); tm = setTimeout(() => (status = ''), 4000); };
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  let open = $state(false), field = $state<HTMLInputElement>();
  const openAdd = async () => { open = true; await tick(); field?.focus(); };
  const closeAdd = () => { open = false; input = ''; };
  let input = $state(''), busy = $state(false), view = $state<Friend | null>(null);
  const list = $derived(friendList.list);
  loadFriends();
  onMount(() => { const id = setInterval(() => !document.hidden && loadFriends(), 60_000); return () => clearInterval(id); }); // the online dots
  $effect(() => {
    const uid = ui.friendUid;
    if (!uid || !list) return;
    const hit = list.find((f) => f.uid === uid && f.state === 'friend');
    if (hit) { view = hit; ui.friendUid = null; }
  });
  const MSG: Record<string, [string, string]> = {
    code: ['Code unbekannt', 'Unknown code'], self: ['Das ist dein eigener Code', 'That is your own code'],
    limit: ['Freundesliste voll', 'Friend list full'], login: ['Bitte zuerst anmelden', 'Please sign in first'],
  };
  async function add() {
    if (!input.trim() || busy) return;
    busy = true;
    const r = await addFriend(input.includes('#') ? input.slice(input.lastIndexOf('#') + 1) : input);
    busy = false;
    if ('ok' in r) { flash(r.ok === 'sent' ? L('Anfrage gesendet', 'Request sent') : r.ok === 'accepted' ? L('Ihr seid jetzt Freunde', 'You are friends now') : L('Schon in deiner Liste', 'Already in your list')); closeAdd(); loadFriends(); }
    else flash(MSG[r.err] ? L(...MSG[r.err]) : L('Nicht erreichbar', 'Unreachable'));
  }
  async function act(f: () => Promise<string | null>) { const e = await f(); if (e) flash(L('Nicht erreichbar', 'Unreachable')); loadFriends(); }
  const tag = (f: Friend) => (f.code ? `${f.name}#${f.code}` : f.name);
  const part = (s: Friend['state']) => (list?.filter((f) => f.state === s) ?? []).sort((a, b) => Number(!!b.online) - Number(!!a.online)); // online first (stable)
  async function copy(f: Friend) { try { await navigator.clipboard.writeText(tag(f)); flash(L('Kopiert', 'Copied')); } catch { flash(tag(f)); } }
  function remove(f: Friend) { if (confirm(L(`${f.name} als Freund entfernen?`, `Remove ${f.name} as a friend?`))) { if (view?.id === f.id) view = null; act(() => removeFriend(f.id)); } }
  const goTrade = (uid: string) => { ui.tradeTo = uid; ui.account = false; };
</script>

{#if view}
  <FriendProfile friend={view} onback={() => (view = null)} />
{:else}
<div class="fr">
  {#if open}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <form class="fld" onsubmit={(e) => { e.preventDefault(); add(); }} onkeydown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); closeAdd(); } }}>
      <span class="ic" aria-hidden="true">#</span>
      <input bind:this={field} bind:value={input} placeholder={L('Name#CODE oder CODE', 'Name#CODE or CODE')} maxlength="60" aria-label={L('Freund hinzufügen', 'Add friend')} autocapitalize="off" autocomplete="off" />
      <button type="button" class="x" onclick={closeAdd} aria-label={L('Abbrechen', 'Cancel')} title={L('Abbrechen', 'Cancel')}>×</button>
      <button class="go" disabled={busy || !input.trim()} aria-label={L('Senden', 'Send')} title={L('Senden', 'Send')}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
      </button>
    </form>
  {:else}
    <button class="btn add" onclick={openAdd}>+ {L('Freund hinzufügen', 'Add friend')}</button>
  {/if}
  {#if status}<p class="small stat" role="status">{status}</p>{/if}
  {#if list}
    {#snippet row(f: Friend)}
      <li class="ptag-host" class:dim={f.state === 'outgoing'} class:req={f.state === 'incoming'}>
        {#snippet body()}
          <Avatar avatar={f.avatar} upload={f.upload} google={f.photo} name={f.name} frame={f.frame} size={40} online={f.state === 'friend' ? !!f.online : null} />
          <span class="nm">
            <PlayerTag name={f.name} code={f.code} guest={f.guest} size="sm" />
            <small>{#if f.state === 'incoming'}{L('möchte dein Freund sein', 'wants to be friends')}{:else if f.state === 'outgoing'}{L('Anfrage gesendet', 'Request sent')}{:else}<span class:on={f.online}>{f.online ? 'Online' : 'Offline'}</span>{#if f.title} · {itemName(f.title)}{/if}{/if}</small></span>
        {/snippet}
        {#if f.state === 'friend'}
          <button class="who" onclick={() => (view = f)} aria-label={L('Profil ansehen', 'View profile')}>{@render body()}</button>
        {:else}<span class="who">{@render body()}</span>{/if}
        {#if f.state === 'incoming'}
          <button class="btn icon sm primary" onclick={() => act(() => acceptFriend(f.id))} aria-label={L('Annehmen', 'Accept')} title={L('Annehmen', 'Accept')}>✓</button>
          <button class="btn icon sm ghost" onclick={() => act(() => removeFriend(f.id))} aria-label={L('Ablehnen', 'Decline')} title={L('Ablehnen', 'Decline')}>×</button>
        {:else if f.state === 'friend'}
          <a class="btn icon sm" href="#/trades?to={f.uid}" onclick={() => goTrade(f.uid)} aria-label={L('Tauschen', 'Trade')} title={L('Tauschen', 'Trade')}><CardIcon name="trade" size={18} /></a>
          <PopMenu label={L('Mehr', 'More')}>
            {#snippet children(close)}
              <button role="menuitem" onclick={() => { close(); view = f; }}>{L('Profil ansehen', 'View profile')}</button>
              <button role="menuitem" onclick={() => { close(); copy(f); }}>{L('Tag kopieren', 'Copy tag')}</button>
              <a role="menuitem" href="#/trades?to={f.uid}" onclick={() => { close(); goTrade(f.uid); }}>{L('Tauschen', 'Trade')}</a>
              <hr />
              <button role="menuitem" class="danger" onclick={() => { close(); remove(f); }}>{L('Freund entfernen', 'Remove friend')}</button>
            {/snippet}
          </PopMenu>
        {:else}
          <button class="btn icon sm ghost" onclick={() => act(() => removeFriend(f.id))} aria-label={L('Zurücknehmen', 'Withdraw')} title={L('Zurücknehmen', 'Withdraw')}>×</button>
        {/if}
      </li>
    {/snippet}
    {#if list.length}
      <ul>
        {#each part('incoming') as f (f.id)}{@render row(f)}{/each}
        {#each part('friend') as f (f.id)}{@render row(f)}{/each}
        {#each part('outgoing') as f (f.id)}{@render row(f)}{/each}
      </ul>
    {:else}
      <div class="empty"><span aria-hidden="true">🤝</span><b>{L('Noch keine Freunde', 'No friends yet')}</b>
        <small>{L('Teile deinen Tag oder füge einen Freund über seinen Code hinzu, dann könnt ihr Karten tauschen.', 'Share your tag or add a friend by code, then you can trade cards.')}</small></div>
    {/if}
  {/if}
</div>
{/if}

<style>
  .fr { display: grid; gap: 10px; }
  .add { width: 100%; }
  .small { font-size: 0.82rem; margin: 0; }
  .stat { color: var(--muted); }
  .fld { display: flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 4px 0 14px; border: 1px solid var(--line-2); border-radius: 999px; background: var(--bg-2); transition: border-color 0.2s, box-shadow 0.2s; animation: pop 0.3s var(--spring-snappy) both; }
  .fld:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 28%, transparent); }
  .fld .ic { color: var(--muted); font-weight: 600; }
  .fld input { flex: 1; min-width: 0; min-height: 40px; padding: 0; border: 0; background: none; outline: 0; }
  .x { width: 28px; height: 28px; flex: none; border: 0; border-radius: 50%; background: none; color: var(--muted); font-size: 1.1rem; line-height: 1; }
  .go { width: 36px; height: 36px; flex: none; border: 0; border-radius: 50%; display: grid; place-items: center; background: var(--accent); color: var(--accent-ink); transition: transform 0.25s var(--spring-snappy), opacity 0.2s; }
  .go:active:not(:disabled) { transform: scale(0.92); }
  .go:disabled { opacity: 0.35; }
  @keyframes pop { from { opacity: 0; transform: translateY(-6px); } }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
  li { position: relative; display: flex; align-items: center; gap: 8px; padding: 8px 8px 8px 10px; border-radius: 16px; background: var(--bg-2); border: 1px solid transparent; font-size: 0.9rem; }
  li.req { border-color: var(--accent); }
  li.dim { opacity: 0.6; }
  .who { flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; border: 0; background: none; padding: 0; text-align: left; color: inherit; transition: transform 0.25s var(--spring-snappy); }
  button.who:active { transform: scale(0.98); }
  .nm { flex: 1; min-width: 0; display: grid; line-height: 1.25; }
  .nm small { color: var(--muted); font-size: 0.74rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  li.req .nm small { color: var(--accent); }
  .nm .on { color: #34d17b; }
  [role=menuitem] { text-align: left; border: 0; background: none; color: var(--text); padding: 0 12px; min-height: 40px; display: flex; align-items: center; border-radius: 10px; font: inherit; font-size: 0.88rem; }
  hr { border: 0; border-top: 1px solid var(--line-2); margin: 4px 2px; }
  .danger { color: var(--accent); }
  @media (hover: hover) { [role=menuitem]:hover { background: var(--bg-2); } }
  .empty { display: grid; justify-items: center; gap: 4px; text-align: center; padding: 18px 12px; border: 1px dashed var(--line-2); border-radius: 14px; }
  .empty span { font-size: 1.6rem; }
  .empty small { color: var(--muted); max-width: 30ch; }
  @media (prefers-reduced-motion: reduce) { .fld { animation: none; } .go, .who { transition: none; } }
</style>
