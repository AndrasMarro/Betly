<script lang="ts">
  // Top 10 of one board for the week / all time (and today for daily boards), my own row highlighted, as 11th row when I am further down.
  import { topScores, myRank, rankTick, periods, report, say, type ScoreRow, type Period } from '../lib/ranks.svelte';
  import { boardName, fmtScore, isDaily } from '../lib/rankLabels';
  import { settings } from '../lib/state.svelte';
  import { itemName } from '../lib/shop.svelte';
  import type { BoardId } from '../games/ranks';
  let { board, open = $bindable(false), showArchive = false }: { board: BoardId; open: boolean; showArchive?: boolean } = $props();
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  let dlg: HTMLDialogElement;
  let period = $state<Period>('week');
  let scope = $state<'all' | 'friends'>('all');
  let weeks = $state<string[]>([]);
  let wk = $state(''); // '' = current week, else a key from the archive
  const kw = (k: string) => { const [y, w] = k.split('-W'); return `KW ${Number(w)} · ${y}`; };
  let rows = $state<ScoreRow[] | null | undefined>(undefined); // undefined = loading, null = unreachable
  let mine = $state<{ rank: number; score: number } | null>(null);
  const tabs = $derived<[Period, string][]>([['week', L('Woche', 'Week')], ['all', L('Gesamt', 'All time')], ...(isDaily(board) ? [['day', L('Heute', 'Today')] as [Period, string]] : [])]);

  $effect(() => { if (open && !dlg.open) dlg.showModal(); else if (!open && dlg.open) dlg.close(); });
  $effect(() => {
    if (!open) return;
    void rankTick.n;
    const p = period === 'week' && wk ? wk : period, b = board, sc = scope;
    rows = undefined; mine = null;
    Promise.all([topScores(b, p, 10, sc), myRank(b, p)]).then(([t, m]) => {
      if (p !== (period === 'week' && wk ? wk : period) || b !== board || sc !== scope) return;
      rows = t; mine = m;
    });
  });
  $effect(() => { if (open && showArchive) { const b = board; periods(b).then((w) => { if (b === board) weeks = w ?? []; }); } });
  $effect(() => { void board; wk = ''; });
  const outside = $derived(!!rows && !!mine && !rows.some((r) => r.me) && scope === 'all');

  // report a player: short reason, then a toast
  let rep = $state<ScoreRow | null>(null), reason = $state(''), repDlg: HTMLDialogElement;
  $effect(() => { if (rep && !repDlg.open) repDlg.showModal(); else if (!rep && repDlg.open) repDlg.close(); });
  const ERR: Record<string, [string, string]> = { self: ['Du kannst dich nicht selbst melden', 'You cannot report yourself'], target: ['Spieler nicht gefunden', 'Player not found'], limit: ['Zu viele Meldungen', 'Too many reports'], login: ['Bitte zuerst anmelden', 'Please sign in first'] };
  async function send() {
    if (!rep || !reason.trim()) return;
    const e = await report(rep.uid, reason);
    say(e ? (ERR[e] ? L(...ERR[e]) : L('Nicht erreichbar', 'Unreachable')) : L('Danke, Meldung gesendet', 'Thanks, report sent'));
    if (!e) { rep = null; reason = ''; }
  }
</script>

<dialog bind:this={dlg} onclose={() => (open = false)} onclick={(e) => e.target === dlg && (open = false)} aria-labelledby="rp-t">
  <div class="dlg">
    <header><h2 id="rp-t">{boardName(board)}</h2><button class="btn icon ghost" onclick={() => (open = false)} aria-label={L('Schliessen', 'Close')}>✕</button></header>
    <div class="seg" role="tablist" aria-label={L('Wer', 'Who')}>
      <button role="tab" aria-selected={scope === 'all'} class:on={scope === 'all'} onclick={() => (scope = 'all')}>{L('Alle', 'Everyone')}</button>
      <button role="tab" aria-selected={scope === 'friends'} class:on={scope === 'friends'} onclick={() => (scope = 'friends')}>{L('Freunde', 'Friends')}</button>
    </div>
    <div class="seg" role="tablist">
      {#each tabs as [p, lb]}<button role="tab" aria-selected={period === p} class:on={period === p} onclick={() => (period = p)}>{lb}</button>{/each}
    </div>
    {#if showArchive && period === 'week' && weeks.length}
      <label class="wk">{L('Woche', 'Week')}
        <select bind:value={wk}>
          <option value="">{L('Diese Woche', 'This week')}</option>
          {#each weeks as w}<option value={w}>{kw(w)}</option>{/each}
        </select>
      </label>
    {/if}
    {#if rows === undefined}
      <p class="muted" role="status">{L('Lädt …', 'Loading …')}</p>
    {:else if rows === null}
      <p class="muted" role="status">{L('Rangliste nicht erreichbar', 'Leaderboard unreachable')}</p>
    {:else if !rows.length}
      <p class="muted">{L('Noch keine Einträge. Sei die Erste oder der Erste!', 'No entries yet. Be the first!')}</p>
    {:else}
      <ol>
        {#each rows as r (r.rank + r.name)}
          <li class:me={r.me} class:win={wk && period === 'week' && r.rank === 1}><b class="mono">{r.rank}</b><span class="nm"><i class="pfp av {r.frame?.startsWith('frame-') ? r.frame : ''}">{(r.name.trim()[0] ?? '?').toUpperCase()}</i>{r.name}{#if r.guest}<i title={L('Gast', 'Guest')} aria-label={L('Gast', 'Guest')}>👤</i>{/if}{#if r.title}<em>{itemName(r.title)}</em>{/if}</span><span class="mono sc">{fmtScore(board, r.score)}{#if !r.me}<button class="flag" title={L('Melden', 'Report')} aria-label={L('Melden', 'Report')} onclick={() => { rep = r; reason = ''; }}>⚑</button>{/if}</span></li>
        {/each}
        {#if outside && mine}
          <li class="me gap"><b class="mono">{mine.rank}</b><span class="nm">{settings.name}</span><span class="mono sc">{fmtScore(board, mine.score)}</span></li>
        {/if}
      </ol>
    {/if}
  </div>
</dialog>

<dialog bind:this={repDlg} onclose={() => (rep = null)} onclick={(e) => e.target === repDlg && (rep = null)} aria-labelledby="rp-r">
  <form class="dlg" onsubmit={(e) => { e.preventDefault(); send(); }}>
    <h2 id="rp-r">{L('Melden', 'Report')}: {rep?.name}</h2>
    <label class="field">{L('Grund', 'Reason')}<input bind:value={reason} maxlength="200" placeholder={L('z. B. beleidigender Name', 'e.g. offensive name')} /></label>
    <div class="row"><button class="btn primary" disabled={!reason.trim()}>{L('Senden', 'Send')}</button><button type="button" class="btn ghost" onclick={() => (rep = null)}>{L('Abbrechen', 'Cancel')}</button></div>
  </form>
</dialog>

<style>
  .wk { display: flex; align-items: center; gap: 10px; color: var(--muted); font-size: 0.85rem; }
  .wk select { flex: 1; min-height: 40px; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; }
  li.win { box-shadow: inset 0 0 0 1px var(--gold); }
  .flag { border: 0; background: none; color: var(--muted); min-width: 32px; min-height: 32px; margin-left: 4px; opacity: 0.6; }
  .flag:hover { opacity: 1; color: var(--accent); }
  .dlg { display: grid; gap: 14px; padding: 22px; }
  header { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
  h2 { margin: 0; font-size: 1.3rem; letter-spacing: -0.03em; }
  .muted { color: var(--muted); margin: 0; }
  .seg { display: flex; border: 1px solid var(--line-2); border-radius: 999px; padding: 3px; gap: 3px; }
  .seg button { flex: 1; border: 0; background: none; min-height: 36px; border-radius: 999px; color: var(--muted); }
  .seg button.on { background: var(--text); color: var(--bg); }
  ol { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
  li { display: grid; grid-template-columns: 2rem 1fr auto; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 12px; background: var(--bg-2); font-size: 0.9rem; }
  li.me { box-shadow: inset 0 0 0 1px var(--gold); background: color-mix(in srgb, var(--gold) 12%, var(--bg-2)); }
  li.gap { margin-top: 6px; }
  b { color: var(--muted); }
  .nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .nm i.av { display: inline-grid; place-items: center; width: 22px; height: 22px; margin: 0 8px 0 3px; vertical-align: middle; font-size: 0.7rem; font-weight: 600; opacity: 1; background: var(--text); color: var(--bg); }
  .nm i { font-style: normal; margin-left: 6px; font-size: 0.75rem; opacity: 0.7; }
  .nm em { font-style: normal; margin-left: 8px; font-size: 0.7rem; color: var(--gold); }
  .sc { font-weight: 600; }
</style>
