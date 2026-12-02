<script lang="ts">
  // Friends block of the account dialog: my code and link, add by code, requests and list.
  import { myFriendCode, addFriend, myFriends, acceptFriend, removeFriend, type Friend } from '../lib/ranks.svelte';
  import { settings, ui } from '../lib/state.svelte';
  let status = $state('');
  let tm: ReturnType<typeof setTimeout>;
  const flash = (m: string) => { status = m; clearTimeout(tm); tm = setTimeout(() => (status = ''), 4000); };
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  let { code = $bindable('') }: { code?: string } = $props();
  let input = $state('');
  let list = $state<Friend[] | null>(null), busy = $state(false);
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
    const r = await addFriend(input.includes('#') ? input.slice(input.lastIndexOf('#') + 1) : input);
    busy = false;
    if ('ok' in r) { flash(r.ok === 'sent' ? L('Anfrage gesendet', 'Request sent') : r.ok === 'accepted' ? L('Ihr seid jetzt Freunde', 'You are friends now') : L('Schon in deiner Liste', 'Already in your list')); input = ''; load(); }
    else flash(MSG[r.err] ? L(...MSG[r.err]) : L('Nicht erreichbar', 'Unreachable'));
  }
  async function act(f: () => Promise<string | null>) { const e = await f(); if (e) flash(L('Nicht erreichbar', 'Unreachable')); load(); }
  async function copyTag() {
    try { await navigator.clipboard.writeText(`${settings.name}#${code}`); flash(L('Tag kopiert', 'Tag copied')); } catch { flash(`${settings.name}#${code}`); }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(`${location.origin}${location.pathname}#/friend/${code}`); flash(L('Link kopiert', 'Link copied')); } catch { flash(code); }
  }
  const ini = (n: string) => (n.trim()[0] ?? '?').toUpperCase();
  const tag = (f: Friend) => (f.code ? `${f.name}#${f.code}` : f.name);
  const fr = (f: Friend) => (f.frame?.startsWith('frame-') ? f.frame : '');
  const part = (s: Friend['state']) => list?.filter((f) => f.state === s) ?? [];
</script>

<div class="fr">
  <h3>{L('Freunde', 'Friends')}</h3>
  {#if code}
    <div class="mine">
      <span class="chipTag mono" title={L('Dein Tag', 'Your tag')}>{settings.name}#{code}</span>
      <button class="btn icon sm" onclick={copyTag} aria-label={L('Tag kopieren', 'Copy tag')} title={L('Tag kopieren', 'Copy tag')}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h8" /></svg>
      </button>
      <button class="btn sm" onclick={copy}>{L('Link teilen', 'Share link')}</button>
    </div>
  {/if}
  <form onsubmit={(e) => { e.preventDefault(); add(); }}>
    <input bind:value={input} placeholder={L('Name#CODE oder CODE', 'Name#CODE or CODE')} maxlength="60" aria-label={L('Freund hinzufügen', 'Add friend')} autocapitalize="off" autocomplete="off" />
    <button class="btn icon sm primary" disabled={busy || !input.trim()} aria-label={L('Freund hinzufügen', 'Add friend')} title={L('Freund hinzufügen', 'Add friend')}>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg>
    </button>
  </form>
  {#if status}<p class="small stat" role="status">{status}</p>{/if}
  {#if list}
    <ul>
      {#each part('incoming') as f (f.id)}
        <li><i class="av pfp {fr(f)}">{ini(f.name)}</i><span class="nm">{tag(f)}</span><em class="badge req">{L('Anfrage', 'Request')}</em>
          <button class="btn icon sm" onclick={() => act(() => acceptFriend(f.id))} aria-label={L('Annehmen', 'Accept')} title={L('Annehmen', 'Accept')}>✓</button>
          <button class="btn icon sm ghost" onclick={() => act(() => removeFriend(f.id))} aria-label={L('Ablehnen', 'Decline')} title={L('Ablehnen', 'Decline')}>×</button></li>
      {/each}
      {#each part('friend') as f (f.id)}
        <li><i class="av pfp {fr(f)}">{ini(f.name)}</i><span class="nm">{tag(f)}{#if f.guest} 👤{/if}</span><em class="badge ok">{L('Freund', 'Friend')}</em>
          <a class="btn sm" href="#/trades?to={f.uid}" onclick={() => (ui.account = false)}>{L('Tauschen', 'Trade')}</a>
          <button class="btn icon sm ghost" onclick={() => act(() => removeFriend(f.id))} aria-label={L('Entfernen', 'Remove')} title={L('Entfernen', 'Remove')}>×</button></li>
      {/each}
      {#each part('outgoing') as f (f.id)}
        <li><i class="av pfp {fr(f)}">{ini(f.name)}</i><span class="nm">{tag(f)}</span><em class="badge">{L('gesendet', 'sent')}</em>
          <button class="btn icon sm ghost" onclick={() => act(() => removeFriend(f.id))} aria-label={L('Zurücknehmen', 'Withdraw')} title={L('Zurücknehmen', 'Withdraw')}>×</button></li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .fr { display: grid; gap: 10px; }
  h3 { margin: 0; font-size: 1.05rem; }
  .small { font-size: 0.82rem; margin: 0; }
  .stat { color: var(--muted); }
  .mine { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .chipTag { padding: 6px 12px; border-radius: 999px; background: var(--bg-2); border: 1px solid var(--line-2); font-size: 0.85rem; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  form { display: flex; gap: 8px; }
  form input { flex: 1; min-width: 0; }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
  li { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 12px; background: var(--bg-2); font-size: 0.9rem; }
  .av { width: 30px; height: 30px; flex: none; border-radius: 50%; display: grid; place-items: center; font-style: normal; font-weight: 600; background: var(--text); color: var(--bg); }
  .nm { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .badge { font-style: normal; font-size: 0.7rem; padding: 2px 8px; border-radius: 999px; border: 1px solid var(--line-2); color: var(--muted); white-space: nowrap; }
  .badge.ok { color: var(--text); }
  .badge.req { color: var(--accent); border-color: var(--accent); }
</style>
