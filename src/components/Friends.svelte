<script lang="ts">
  // Friends block of the account dialog: my code and link, add by code, requests and list.
  import { myFriendCode, addFriend, myFriends, acceptFriend, removeFriend, say, type Friend } from '../lib/ranks.svelte';
  import { settings } from '../lib/state.svelte';
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  let code = $state(''), input = $state(''), list = $state<Friend[] | null>(null), busy = $state(false);
  const load = async () => { list = await myFriends(); };
  myFriendCode().then((c) => (code = c ?? ''));
  load();
  const MSG: Record<string, [string, string]> = {
    code: ['Code unbekannt', 'Unknown code'], self: ['Das ist dein eigener Code', 'That is your own code'],
    limit: ['Freundesliste voll', 'Friend list full'], login: ['Bitte zuerst anmelden', 'Please sign in first'],
  };
  async function add() {
    if (!input.trim() || busy) return;
    busy = true;
    const r = await addFriend(input);
    busy = false;
    if ('ok' in r) { say(r.ok === 'sent' ? L('Anfrage gesendet', 'Request sent') : r.ok === 'accepted' ? L('Ihr seid jetzt Freunde', 'You are friends now') : L('Schon in deiner Liste', 'Already in your list')); input = ''; load(); }
    else say(MSG[r.err] ? L(...MSG[r.err]) : L('Nicht erreichbar', 'Unreachable'));
  }
  async function act(f: () => Promise<string | null>) { const e = await f(); if (e) say(L('Nicht erreichbar', 'Unreachable')); load(); }
  async function copy() {
    try { await navigator.clipboard.writeText(`${location.origin}${location.pathname}#/friend/${code}`); say(L('Link kopiert', 'Link copied')); } catch { say(code); }
  }
  const part = (s: Friend['state']) => list?.filter((f) => f.state === s) ?? [];
</script>

<div class="fr">
  <h3>{L('Freunde', 'Friends')}</h3>
  {#if code}<div class="mine"><span class="small muted">{L('Dein Code', 'Your code')}</span><b class="mono">{code}</b><button class="btn sm" onclick={copy}>{L('Link kopieren', 'Copy link')}</button></div>{/if}
  <form onsubmit={(e) => { e.preventDefault(); add(); }}>
    <input bind:value={input} placeholder={L('Code eingeben', 'Enter code')} maxlength="40" aria-label={L('Code eingeben', 'Enter code')} autocapitalize="off" autocomplete="off" />
    <button class="btn sm" disabled={busy || !input.trim()}>{L('Hinzufügen', 'Add')}</button>
  </form>
  {#if list}
    <ul>
      {#each part('incoming') as f (f.id)}
        <li><span>{f.name} <small>{L('möchte dein Freund sein', 'wants to be your friend')}</small></span>
          <button class="btn sm" onclick={() => act(() => acceptFriend(f.id))}>{L('Annehmen', 'Accept')}</button>
          <button class="btn sm ghost" onclick={() => act(() => removeFriend(f.id))}>{L('Ablehnen', 'Decline')}</button></li>
      {/each}
      {#each part('friend') as f (f.id)}
        <li><span>{f.name}{#if f.guest} 👤{/if}</span><button class="btn sm ghost" onclick={() => act(() => removeFriend(f.id))}>{L('Entfernen', 'Remove')}</button></li>
      {/each}
      {#each part('outgoing') as f (f.id)}
        <li><span>{f.name} <small>{L('Anfrage offen', 'request pending')}</small></span><button class="btn sm ghost" onclick={() => act(() => removeFriend(f.id))}>{L('Zurücknehmen', 'Withdraw')}</button></li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .fr { display: grid; gap: 10px; }
  h3 { margin: 0; font-size: 1.05rem; }
  .small { font-size: 0.82rem; }
  .muted, small { color: var(--muted); }
  .mine { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  form { display: flex; gap: 8px; }
  form input { flex: 1; min-width: 0; }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
  li { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border-radius: 12px; background: var(--bg-2); font-size: 0.9rem; }
  li span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
</style>
