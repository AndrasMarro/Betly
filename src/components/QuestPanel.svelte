<script lang="ts">
  import CardIcon from './CardIcon.svelte';
  import { onDestroy } from 'svelte';
  import { settings } from '../lib/state.svelte';
  import { account } from '../lib/account.svelte';
  import { quests, loadQuests, claimQuest } from '../lib/market.svelte';

  // wide: side panel; otherwise a collapsible bar
  let { wide = false }: { wide?: boolean } = $props();
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  let alive = true;
  onDestroy(() => (alive = false));

  $effect(() => { if (account.user) loadQuests(); });
  const QT: Record<string, [string, string]> = {
    pack: ['1 Pack öffnen', 'Open 1 pack'], games3: ['In 3 verschiedenen Spielen setzen', 'Bet in 3 different games'],
    stake5k: ['5 000 Credits einsetzen', 'Bet 5,000 credits'], win2k: ['2 000 Credits gewinnen', 'Win 2,000 credits'],
    bonus3: ['3× Bonus abholen', 'Claim the bonus 3×'], run: ['Einen Ranglisten-Lauf beenden', 'Finish a leaderboard run'], pick: ['1 Wonder Pick machen', 'Make 1 Wonder Pick'],
  };
  const QI: Record<string, 'pack' | 'spark' | 'credits' | 'gift' | 'quest' | 'lucky'> = { pack: 'pack', games3: 'spark', stake5k: 'credits', win2k: 'credits', bonus3: 'gift', run: 'quest', pick: 'lucky' };
  // time until midnight Zurich (quests reset then)
  const ZH = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Zurich', hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const untilReset = () => {
    const p = Object.fromEntries(ZH.formatToParts(Date.now()).map((x) => [x.type, +x.value]));
    const m = Math.ceil((86400 - (p.hour * 3600 + p.minute * 60 + p.second)) / 60);
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  };
  let reset = $state(untilReset());
  $effect(() => { const t = setInterval(() => (reset = untilReset()), 30000); return () => clearInterval(t); });
  let qbusy = $state(false);
  async function claim(id: string) {
    if (qbusy) return;
    qbusy = true;
    try { await claimQuest(id); } catch { /* message already shown */ }
    if (alive) qbusy = false;
  }
  const done = $derived(quests.list.filter((q) => q.claimed).length);
  const anyReady = $derived(quests.list.some((q) => !q.claimed && q.progress >= q.goal));
</script>

{#snippet list()}
  <div class="ql">
    {#each quests.list as q, i}
      {@const pr = Math.min(q.progress, q.goal)}
      {@const ready = !q.claimed && q.progress >= q.goal}
      <div class="q" class:fin={q.claimed} class:ready>
        <span class="qi"><CardIcon name={q.claimed ? 'check' : (QI[q.quest] ?? 'quest')} size={18} /></span>
        <div class="qt">
          <span class="qn">{QT[q.quest] ? L(QT[q.quest][0], QT[q.quest][1]) : q.quest}</span>
          <span class="qb"><span class="bar" role="progressbar" aria-valuemin="0" aria-valuemax={q.goal} aria-valuenow={pr}><i style:width="{pr / q.goal * 100}%"></i></span><small class="mono">{pr}/{q.goal}</small></span>
        </div>
        <span class="rw {q.reward === 'energy' ? 're' : 'rt'}"><CardIcon name={q.reward === 'energy' ? 'energy' : 'token'} size={14} />+1</span>
        <button class="btn" onclick={() => claim(q.quest)} disabled={qbusy || q.claimed || q.progress < q.goal}>{q.claimed ? L('Abgeholt', 'Claimed') : L('Abholen', 'Claim')}</button>
      </div>
    {/each}
  </div>
  <a class="guide" href="#/cards-guide"><CardIcon name="guide" size={14} />{L('Wofür sind Energie und Marken?', 'What are energy and tokens for?')}</a>
{/snippet}

{#if account.user && quests.list.length}
  {#if wide}
    <aside class="cpanel qp side">
      <h2 class="chead"><span class="ico"><CardIcon name="quest" size={18} /></span>{L('Tagesaufgaben', 'Daily quests')}</h2>
      <p class="rs">{L('neu in', 'new in')} {reset}</p>
      {@render list()}
    </aside>
  {:else}
    <details class="qp bar-d">
      <summary>
        <CardIcon name="quest" size={16} />{L('Aufgaben', 'Quests')} {done}/{quests.list.length}
        {#if anyReady}<i class="dot" aria-label={L('Etwas ist abholbar', 'Something to claim')}></i>{/if}
        <span class="chev" aria-hidden="true"></span>
      </summary>
      <p class="rs">{L('neu in', 'new in')} {reset}</p>
      {@render list()}
    </details>
  {/if}
{/if}

<style>
  .qp { --c-e: #f5c542; --c-t: #2dd4bf; }
  :global([data-theme='ivory']) .qp { --c-e: #b7791f; --c-t: #0f8f84; }
  .side { position: sticky; top: calc(var(--nav-h, 68px) + 64px); padding: 14px; }
  .side .chead { margin-bottom: 4px; font-size: .95rem; }
  .rs { margin: 0 0 10px; color: var(--muted); font-size: .76rem; }
  .bar-d { margin-top: 10px; border: 1px solid var(--line-2); border-radius: 12px; background: var(--bg-2); padding: 0 12px; }
  .bar-d[open] { padding-bottom: 12px; }
  summary { display: flex; align-items: center; gap: 8px; cursor: pointer; list-style: none; padding: 11px 0; font-size: .88rem; font-weight: 600; }
  summary::-webkit-details-marker { display: none; }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: #34c77b; }
  .chev { margin-left: auto; width: 8px; height: 8px; border-right: 2px solid currentColor; border-bottom: 2px solid currentColor; transform: rotate(45deg); transition: transform .3s var(--spring-snappy); color: var(--muted); }
  .bar-d[open] .chev { transform: rotate(-135deg); }
  .bar-d[open] .ql { animation: fadeup .3s var(--ease-snap) both; }
  @keyframes fadeup { from { opacity: 0; transform: translateY(4px); } }

  .ql { display: grid; gap: 8px; }
  .q { display: grid; grid-template-columns: 32px minmax(0, 1fr) auto auto; gap: 6px 12px; align-items: center; padding: 10px 12px; border: 1px solid var(--line-2); border-radius: 12px; background: var(--bg-2); }
  .side .q { grid-template-columns: 28px minmax(0, 1fr) auto; padding: 9px 10px; }
  .side .q .btn { grid-column: 2 / -1; justify-self: stretch; }
  .q.ready { border-color: color-mix(in srgb, #34c77b 55%, var(--line-2)); }
  .q.fin { opacity: .6; }
  .qi { width: 32px; height: 32px; border-radius: 10px; display: grid; place-items: center; background: var(--surface-2); color: var(--accent); }
  .side .qi { width: 28px; height: 28px; }
  .q.ready .qi, .q.fin .qi { color: #34c77b; }
  .qt { display: grid; gap: 5px; min-width: 0; }
  .qn { font-size: .86rem; line-height: 1.25; }
  .qb { display: flex; align-items: center; gap: 8px; }
  .qb small { color: var(--muted); font-size: .72rem; }
  .bar { display: block; height: 6px; border-radius: 99px; background: var(--line); overflow: hidden; flex: 1; }
  .bar i { display: block; height: 100%; background: var(--accent); border-radius: inherit; }
  .q.ready .bar i, .q.fin .bar i { background: #34c77b; }
  .rw { display: inline-flex; align-items: center; gap: 3px; padding: 3px 8px; border-radius: 999px; font: 700 .76rem/1 'Geist Mono Variable', monospace; color: var(--c); background: color-mix(in srgb, var(--c) 16%, transparent); border: 1px solid color-mix(in srgb, var(--c) 35%, transparent); }
  .re { --c: var(--c-e); } .rt { --c: var(--c-t); }
  .q .btn { padding: 6px 12px; font-size: .82rem; }
  .guide { display: inline-flex; align-items: center; gap: 6px; margin-top: 12px; font-size: .8rem; color: var(--muted); text-decoration: none; }
  @media (hover: hover) { .guide:hover { color: var(--text); } summary:hover { color: var(--accent); } }
  @media (max-width: 560px) {
    .q { grid-template-columns: 28px minmax(0, 1fr) auto; padding: 9px 10px; }
    .q .btn { grid-column: 2 / -1; justify-self: stretch; }
    .qi { width: 28px; height: 28px; }
  }
  @media (prefers-reduced-motion: reduce) { .chev { transition: none; } .bar-d[open] .ql { animation: none; } }
</style>
