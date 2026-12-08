<script lang="ts">
  // Weekly tournament (migration 033): one board per week, entry fee, top three split the pot. The server does all of it.
  import { account, sb } from '../lib/account.svelte';
  import { settings, syncWallet } from '../lib/state.svelte';
  import { boardName, fmtScore } from '../lib/rankLabels';
  import type { BoardId } from '../games/ranks';
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  const n = (v: number) => Number(v).toLocaleString('de-CH');

  type State = {
    week: string; board: BoardId; fee: number; joined: boolean; entrants: number; pot: number;
    top: { rank: number; name: string; score: number; me: boolean }[];
    last: { week: string; board: BoardId; winners: { name: string; prize: number; me: boolean }[] } | null;
  };
  let t = $state<State | null>(null);
  let busy = $state(false), error = $state('');

  async function load() {
    try { const { data, error: e } = await (await sb()).rpc('tournament_state'); t = e ? null : (data as State); } catch { t = null; }
  }
  $effect(() => { void account.user?.id; load(); });

  async function join() {
    busy = true; error = '';
    try {
      const { error: e } = await (await sb()).rpc('join_tournament');
      if (e) error = /funds/.test(e.message) ? L('Nicht genug Credits.', 'Not enough credits.')
        : /guest|login/.test(e.message) ? L('Nur mit Google-Konto.', 'Google account required.')
        : L('Anmeldung fehlgeschlagen.', 'Sign-up failed.');
      else syncWallet();
      await load();
    } catch { error = L('Server nicht erreichbar.', 'Server unreachable.'); }
    busy = false;
  }
</script>

{#if t}
  <section class="tn" aria-label={L('Wochenturnier', 'Weekly tournament')}>
    <header>
      <div>
        <small>{L('Wochenturnier', 'Weekly tournament')} · {t.week}</small>
        <h2>{boardName(t.board)}</h2>
      </div>
      <b class="mono">{L('Topf', 'Pot')} {n(t.pot)}</b>
    </header>
    <p>{L(`Startgeld ${n(t.fee)}. Die besten drei teilen 70 % der Startgelder (50/30/20). Es zählen geprüfte Läufe nach der Anmeldung. Angemeldet: ${t.entrants}.`,
      `Entry ${n(t.fee)}. The top three split 70 % of all entries (50/30/20). Verified runs after signing up count. Players: ${t.entrants}.`)}</p>
    {#if t.joined}
      <p class="ok">{L('Du bist dabei.', 'You are in.')} <a href="#/{t.board}">{L('Spielen', 'Play')} →</a></p>
    {:else if account.user && !account.user.guest}
      <button class="btn" disabled={busy} onclick={join}>{L(`Für ${n(t.fee)} teilnehmen`, `Join for ${n(t.fee)}`)}</button>
    {:else}
      <p class="muted">{L('Zum Mitmachen mit Google anmelden.', 'Sign in with Google to join.')}</p>
    {/if}
    {#if error}<p class="err" role="alert">{error}</p>{/if}
    {#if t.top.length}
      <ol>{#each t.top as r (r.rank)}<li class:me={r.me}><span>{r.rank}. {r.name}</span><span class="mono">{fmtScore(t.board, r.score)}</span></li>{/each}</ol>
    {/if}
    {#if t.last?.winners.length}
      <p class="muted">{L('Zuletzt', 'Last time')} ({boardName(t.last.board)}): {t.last.winners.map((w) => `${w.name} ${n(w.prize)}`).join(' · ')}</p>
    {/if}
  </section>
{/if}

<style>
  .tn { display: grid; gap: 8px; padding: 16px; border-radius: 18px; background: var(--surface); border: 1px solid var(--line); }
  header { display: flex; justify-content: space-between; align-items: end; gap: 12px; flex-wrap: wrap; }
  small { font-size: 0.7rem; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); }
  h2 { margin: 0; font-size: 1.4rem; }
  header b { color: var(--gold); }
  p { margin: 0; font-size: 0.85rem; }
  .btn { justify-self: start; }
  .muted { color: var(--muted); }
  .err { color: var(--danger, #e5484d); }
  ol { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
  li { display: flex; justify-content: space-between; gap: 12px; font-size: 0.9rem; }
  li.me { color: var(--gold); }
</style>
