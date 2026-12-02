<script lang="ts">
  // #/admin (not linked anywhere): open reports with ban / unban / done. The server decides who may; everyone else sees "no access".
  import { isAdmin, adminReports, ban, unban, closeReport, say, type Report } from '../lib/ranks.svelte';
  import { settings } from '../lib/state.svelte';
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  let ok = $state<boolean | undefined>(undefined);
  let rows = $state<Report[] | null>(null);
  const load = async () => { rows = await adminReports(); };
  isAdmin().then(async (a) => { ok = a; if (a) await load(); });
  async function act(f: () => Promise<string | null>) { const e = await f(); if (e) say(L('Fehler: ', 'Error: ') + e); await load(); }
</script>

<section class="wrap ad">
  <h1>Admin</h1>
  {#if ok === undefined}<p class="muted" role="status">{L('Lädt …', 'Loading …')}</p>
  {:else if !ok}<p class="muted">{L('Kein Zugriff', 'No access')}</p>
  {:else if rows === null}<p class="muted">{L('Nicht erreichbar', 'Unreachable')}</p>
  {:else if !rows.length}<p class="muted">{L('Keine offenen Meldungen', 'No open reports')}</p>
  {:else}
    <ul>
      {#each rows as r (r.id)}
        <li>
          <div><b>{r.target_name}</b>{#if r.target_banned} <em>{L('gesperrt', 'banned')}</em>{/if}<small> · {L('gemeldet von', 'reported by')} {r.reporter_name} · {new Date(r.created_at).toLocaleString(settings.lang)}</small></div>
          <p>{r.reason}</p>
          <div class="row">
            {#if r.target_banned}<button class="btn sm" onclick={() => act(() => unban(r.target))}>{L('Entsperren', 'Unban')}</button>
            {:else}<button class="btn sm" onclick={() => act(() => ban(r.target))}>{L('Sperren', 'Ban')}</button>{/if}
            <button class="btn sm ghost" onclick={() => act(() => closeReport(r.id))}>{L('Erledigt', 'Done')}</button>
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .ad { display: grid; gap: 12px; padding: 40px 0 60px; }
  h1 { margin: 0; letter-spacing: -0.04em; }
  .muted { color: var(--muted); margin: 0; }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  li { display: grid; gap: 8px; padding: 14px; border-radius: 14px; background: var(--surface); border: 1px solid var(--line); }
  li p { margin: 0; overflow-wrap: anywhere; }
  small { color: var(--muted); }
  em { font-style: normal; color: var(--accent); font-size: 0.8rem; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; }
</style>
