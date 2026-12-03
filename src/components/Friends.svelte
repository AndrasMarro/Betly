<script lang="ts">
  // Friends block of the account dialog: my code and link, add by code, requests and list.
  import { addFriend, myFriends, acceptFriend, removeFriend, type Friend } from '../lib/ranks.svelte';
  import { settings, ui } from '../lib/state.svelte';
  import { itemName } from '../lib/shop.svelte';
  import Avatar from './Avatar.svelte';
  import { tick } from 'svelte';
  let status = $state('');
  let tm: ReturnType<typeof setTimeout>;
  const flash = (m: string) => { status = m; clearTimeout(tm); tm = setTimeout(() => (status = ''), 4000); };
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  let open = $state(false), field = $state<HTMLInputElement>();
  const openAdd = async () => { open = true; await tick(); field?.focus(); };
  const closeAdd = () => { open = false; input = ''; };
  let input = $state('');
  let list = $state<Friend[] | null>(null), busy = $state(false);
  const load = async () => { list = await myFriends(); };
  load();
  const MSG: Record<string, [string, string]> = {
    code: ['Code unbekannt', 'Unknown code'], self: ['Das ist dein eigener Code', 'That is your own code'],
    limit: ['Freundesliste voll', 'Friend list full'], login: ['Bitte zuerst anmelden', 'Please sign in first'],
  };
  async function add() {
    if (!input.trim() || busy) return;
    busy = true;
    const r = await addFriend(input.includes('#') ? input.slice(input.lastIndexOf('#') + 1) : input);
    busy = false;
    if ('ok' in r) { flash(r.ok === 'sent' ? L('Anfrage gesendet', 'Request sent') : r.ok === 'accepted' ? L('Ihr seid jetzt Freunde', 'You are friends now') : L('Schon in deiner Liste', 'Already in your list')); closeAdd(); load(); }
    else flash(MSG[r.err] ? L(...MSG[r.err]) : L('Nicht erreichbar', 'Unreachable'));
  }
  async function act(f: () => Promise<string | null>) { const e = await f(); if (e) flash(L('Nicht erreichbar', 'Unreachable')); load(); }
  const tag = (f: Friend) => (f.code ? `${f.name}#${f.code}` : f.name);
  const part = (s: Friend['state']) => list?.filter((f) => f.state === s) ?? [];
</script>

<div class="fr">
  <div class="head">
    <h3>{L('Freunde', 'Friends')}{#if list?.length}<span class="n">{part('friend').length}</span>{/if}</h3>
    {#if !open}<button class="btn sm" onclick={openAdd}>+ {L('Freund hinzufügen', 'Add friend')}</button>{/if}
  </div>
  {#if open}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <form onsubmit={(e) => { e.preventDefault(); add(); }} onkeydown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); closeAdd(); } }}>
      <input bind:this={field} bind:value={input} placeholder={L('Name#CODE oder CODE', 'Name#CODE or CODE')} maxlength="60" aria-label={L('Freund hinzufügen', 'Add friend')} autocapitalize="off" autocomplete="off" />
      <button class="btn sm primary" disabled={busy || !input.trim()}>{L('Senden', 'Send')}</button>
      <button type="button" class="btn sm ghost" onclick={closeAdd}>{L('Abbrechen', 'Cancel')}</button>
    </form>
  {/if}
  {#if status}<p class="small stat" role="status">{status}</p>{/if}
  {#if list}
    {#snippet row(f: Friend)}
      <li class:dim={f.state === 'outgoing'} class:req={f.state === 'incoming'}>
        <Avatar avatar={f.avatar} name={f.name} frame={f.frame} size={36} />
        <span class="nm"><b>{tag(f)}{#if f.guest} 👤{/if}</b>
          <small>{#if f.state === 'incoming'}{L('möchte dein Freund sein', 'wants to be friends')}{:else if f.state === 'outgoing'}{L('Anfrage gesendet', 'Request sent')}{:else if f.title}{itemName(f.title)}{:else}{L('Freund', 'Friend')}{/if}</small></span>
        {#if f.state === 'incoming'}
          <button class="btn icon sm primary" onclick={() => act(() => acceptFriend(f.id))} aria-label={L('Annehmen', 'Accept')} title={L('Annehmen', 'Accept')}>✓</button>
          <button class="btn icon sm ghost" onclick={() => act(() => removeFriend(f.id))} aria-label={L('Ablehnen', 'Decline')} title={L('Ablehnen', 'Decline')}>×</button>
        {:else if f.state === 'friend'}
          <a class="btn sm" href="#/trades?to={f.uid}" onclick={() => (ui.account = false)}>{L('Tauschen', 'Trade')}</a>
          <button class="btn icon sm ghost" onclick={() => act(() => removeFriend(f.id))} aria-label={L('Entfernen', 'Remove')} title={L('Entfernen', 'Remove')}>×</button>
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

<style>
  .fr { display: grid; gap: 10px; }
  .head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  h3 { margin: 0; font-size: 1.05rem; letter-spacing: -0.01em; display: flex; align-items: center; gap: 8px; }
  .n { font-size: 0.72rem; font-weight: 600; color: var(--muted); background: var(--bg-2); border-radius: 999px; padding: 1px 8px; }
  .small { font-size: 0.82rem; margin: 0; }
  .stat { color: var(--muted); }
  form { display: flex; gap: 6px; animation: pop 0.3s var(--spring-snappy) both; transform-origin: top; }
  @keyframes pop { from { opacity: 0; transform: translateY(-6px); } }
  form input { flex: 1; min-width: 0; }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
  li { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 14px; background: var(--bg-2); border: 1px solid transparent; font-size: 0.9rem; }
  li.req { border-color: var(--accent); }
  li.dim { opacity: 0.6; }
  .nm { flex: 1; min-width: 0; display: grid; line-height: 1.25; }
  .nm b { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .nm small { color: var(--muted); font-size: 0.74rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  li.req .nm small { color: var(--accent); }
  .empty { display: grid; justify-items: center; gap: 4px; text-align: center; padding: 18px 12px; border: 1px dashed var(--line-2); border-radius: 14px; }
  .empty span { font-size: 1.6rem; }
  .empty small { color: var(--muted); max-width: 30ch; }
  @media (prefers-reduced-motion: reduce) { form { animation: none; } }
</style>
