<script lang="ts">
  // #/friend/<code>: asks once, adds the friend, then on to the leaderboards.
  import { addFriend, say } from '../lib/ranks.svelte';
  import { settings } from '../lib/state.svelte';
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  let { id }: { id?: string } = $props();
  const code = $derived((id ?? '').slice(0, 40));
  let dlg: HTMLDialogElement;
  let busy = $state(false);
  $effect(() => { if (!dlg.open) dlg.showModal(); });
  const MSG: Record<string, [string, string]> = {
    code: ['Code unbekannt', 'Unknown code'], self: ['Das ist dein eigener Code', 'That is your own code'],
    limit: ['Freundesliste voll', 'Friend list full'], login: ['Bitte zuerst mit Google anmelden', 'Please sign in with Google first'],
  };
  const done = () => { location.hash = '#/ranks'; };
  async function yes() {
    busy = true;
    const r = await addFriend(code);
    if ('ok' in r) say(r.ok === 'sent' ? L('Anfrage gesendet', 'Request sent') : r.ok === 'accepted' ? L('Ihr seid jetzt Freunde', 'You are friends now') : L('Schon in deiner Liste', 'Already in your list'));
    else say(MSG[r.err] ? L(...MSG[r.err]) : L('Nicht erreichbar', 'Unreachable'));
    done();
  }
</script>

<dialog bind:this={dlg} oncancel={done} aria-labelledby="fl-t">
  <div class="dlg">
    <h2 id="fl-t">{L(`${code} als Freund hinzufügen?`, `Add ${code} as a friend?`)}</h2>
    <div class="row">
      <button class="btn primary" disabled={busy || !code} onclick={yes}>{L('Hinzufügen', 'Add')}</button>
      <button class="btn ghost" disabled={busy} onclick={done}>{L('Abbrechen', 'Cancel')}</button>
    </div>
  </div>
</dialog>

<style>
  .dlg { display: grid; gap: 16px; padding: 24px; }
  h2 { margin: 0; font-size: 1.3rem; letter-spacing: -0.03em; overflow-wrap: anywhere; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; }
</style>
