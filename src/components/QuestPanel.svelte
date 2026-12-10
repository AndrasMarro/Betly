<script lang="ts">
  import CardIcon from './CardIcon.svelte';
  import { onDestroy } from 'svelte';
  import { settings } from '../lib/state.svelte';
  import { account } from '../lib/account.svelte';
  import { quests, loadQuests, claimQuest, claimQuestBonus, supplies, loadSupplies } from '../lib/market.svelte';
  import { take } from '../lib/overflow';
  import { askExchange } from '../lib/exchange.svelte';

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
  // all 3 claimed: 1 energy + 1 token, what does not fit turns into credits (asked first)
  async function claimBonus() {
    if (qbusy) return;
    qbusy = true;
    await loadSupplies();
    const over = supplies.v ? take({ ...supplies.v }, { reward_kind: 'energy', reward: 1, extra_kind: 'tokens', extra: 1 }) : { energy: 0, tokens: 0 };
    if ((over.energy || over.tokens) && !(await askExchange(over))) { if (alive) qbusy = false; return; }
    try { await claimQuestBonus(); } catch { /* message already shown */ }
    if (alive) qbusy = false;
  }
  const done = $derived(quests.list.filter((q) => q.claimed).length);
  let open = $state(false);
  let root = $state<HTMLElement>();
  let btn = $state<HTMLButtonElement>();
  const close = (focus = true) => { open = false; if (focus) btn?.focus(); };
  const anyReady = $derived(quests.list.some((q) => !q.claimed && q.progress >= q.goal) || (quests.bonus.ready && !quests.bonus.claimed));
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
        <span class="rws">
          {#if q.credits}<span class="rw rc" title="Credits"><CardIcon name="credits" size={14} />+{q.credits.toLocaleString('de-CH')}</span>{/if}
        </span>
        <button class="btn" onclick={() => claim(q.quest)} disabled={qbusy || q.claimed || q.progress < q.goal}>{q.claimed ? L('Abgeholt', 'Claimed') : L('Abholen', 'Claim')}</button>
      </div>
    {/each}
    <div class="q bonus" class:fin={quests.bonus.claimed} class:ready={quests.bonus.ready && !quests.bonus.claimed}>
      <span class="qi"><CardIcon name={quests.bonus.claimed ? 'check' : 'gift'} size={18} /></span>
      <div class="qt"><span class="qn">{L('Alle 3 geschafft: 1 Energie + 1 Marke', 'All 3 done: 1 energy + 1 token')}</span></div>
      <span class="rws">
        <span class="rw re" title={L('Energie', 'Energy')}><CardIcon name="energy" size={14} />+1</span>
        <span class="rw rt" title={L('Tauschmarke', 'Trade token')}><CardIcon name="token" size={14} />+1</span>
      </span>
      <button class="btn" onclick={claimBonus} disabled={qbusy || quests.bonus.claimed || !quests.bonus.ready}>{quests.bonus.claimed ? L('Abgeholt', 'Claimed') : L('Abholen', 'Claim')}</button>
    </div>
  </div>
  <a class="guide" href="#/cards-guide/quests" onclick={() => close(false)}><CardIcon name="guide" size={14} />{L('Wofür sind Energie und Marken?', 'What are energy and tokens for?')}</a>
{/snippet}

<svelte:window onpointerdown={(e) => { if (open && root && !root.contains(e.target as Node)) close(false); }} onkeydown={(e) => { if (open && e.key === 'Escape') close(); }} />

{#if account.user && quests.list.length}
  <div class="qp" bind:this={root}>
    <button type="button" class="qbtn" bind:this={btn} aria-expanded={open} aria-haspopup="dialog" onclick={() => (open ? close(false) : (open = true))}>
      <CardIcon name="quest" size={16} />{L('Aufgaben', 'Quests')} {done}/{quests.list.length}
      {#if anyReady}<i class="dot" aria-label={L('Etwas ist abholbar', 'Something to claim')}></i>{/if}
    </button>
    {#if open}
      <button type="button" class="scrim" tabindex="-1" aria-hidden="true" onclick={() => close()}></button>
      <div class="pop cpanel" role="dialog" aria-label={L('Tagesaufgaben', 'Daily quests')}>
        <div class="ph">
          <h2 class="chead"><span class="ico"><CardIcon name="quest" size={18} /></span>{L('Tagesaufgaben', 'Daily quests')}</h2>
          <button type="button" class="x" onclick={() => close()} aria-label={L('Schliessen', 'Close')}>×</button>
        </div>
        <p class="rs">{L('neu in', 'new in')} {reset}</p>
        {@render list()}
      </div>
    {/if}
  </div>
{/if}

<style>
  .qp { --c-e: #f5c542; --c-t: #2dd4bf; }
  :global([data-theme='ivory']) .qp { --c-e: #b7791f; --c-t: #0f8f84; }
  .qp { position: relative; }
  .qbtn { display: inline-flex; align-items: center; gap: 7px; padding: 7px 12px; border: 1px solid var(--line-2); border-radius: 999px; background: var(--bg-2); color: var(--text); font: inherit; font-size: .84rem; font-weight: 600; cursor: pointer; transition: transform .2s var(--ease-snap), border-color .2s var(--ease-snap); }
  .qbtn:active { transform: scale(.96); }
  .qbtn:focus-visible, .x:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .dot { position: relative; width: 8px; height: 8px; border-radius: 50%; background: #34c77b; }
  .dot::after { content: ''; position: absolute; inset: 0; border-radius: 50%; background: #34c77b; animation: ping 1.6s var(--ease-snap) infinite; }
  @keyframes ping { from { opacity: .7; transform: scale(1); } to { opacity: 0; transform: scale(2.8); } }
  .scrim { display: none; }
  .pop { position: absolute; right: 0; top: calc(100% + 8px); z-index: 40; width: min(380px, 92vw); max-height: min(70vh, 560px); overflow-y: auto; padding: 14px; box-shadow: 0 16px 40px #0007; transform-origin: top right; animation: popin .25s var(--spring-snappy) backwards; }
  @keyframes popin { from { opacity: 0; transform: translateY(-6px) scale(.97); } }
  .ph { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .ph .chead { margin: 0 0 4px; font-size: .95rem; }
  .x { width: 30px; height: 30px; border: 0; border-radius: 50%; background: var(--surface-2); color: var(--muted); font-size: 1.2rem; line-height: 1; cursor: pointer; }
  .rs { margin: 0 0 10px; color: var(--muted); font-size: .76rem; }

  .ql { display: grid; gap: 8px; }
  .q { display: grid; grid-template-columns: 32px minmax(0, 1fr) auto auto; gap: 6px 12px; align-items: center; padding: 10px 12px; border: 1px solid var(--line-2); border-radius: 12px; background: var(--bg-2); }
  .q.ready { border-color: color-mix(in srgb, #34c77b 55%, var(--line-2)); }
  .q.fin { opacity: .6; }
  .qi { width: 32px; height: 32px; border-radius: 10px; display: grid; place-items: center; background: var(--surface-2); color: var(--accent); }
  .q.ready .qi, .q.fin .qi { color: #34c77b; }
  .qt { display: grid; gap: 5px; min-width: 0; }
  .qn { font-size: .86rem; line-height: 1.25; }
  .qb { display: flex; align-items: center; gap: 8px; }
  .qb small { color: var(--muted); font-size: .72rem; }
  .bar { display: block; height: 6px; border-radius: 99px; background: var(--line); overflow: hidden; flex: 1; }
  .bar i { display: block; height: 100%; background: var(--accent); border-radius: inherit; }
  .q.ready .bar i, .q.fin .bar i { background: #34c77b; }
  .rw { display: inline-flex; align-items: center; gap: 3px; padding: 3px 8px; border-radius: 999px; font: 700 .76rem/1 'Geist Mono Variable', monospace; color: var(--c); background: color-mix(in srgb, var(--c) 16%, transparent); border: 1px solid color-mix(in srgb, var(--c) 35%, transparent); }
  .re { --c: var(--c-e); } .rt { --c: var(--c-t); } .rc { --c: var(--text); }
  .rws { display: grid; gap: 4px; justify-items: end; }
  .q .btn { padding: 6px 12px; font-size: .82rem; }
  .guide { display: inline-flex; align-items: center; gap: 6px; margin-top: 12px; font-size: .8rem; color: var(--muted); text-decoration: none; }
  @media (hover: hover) { .guide:hover { color: var(--text); } .qbtn:hover { border-color: var(--accent); } }
  @media (max-width: 560px) {
    .q { grid-template-columns: 28px minmax(0, 1fr) auto; padding: 9px 10px; }
    .q .btn { grid-column: 2 / -1; justify-self: stretch; }
    .qi { width: 28px; height: 28px; }
    .scrim { display: block; position: fixed; inset: 0; z-index: 39; border: 0; padding: 0; background: #0008; animation: fade .2s var(--ease-snap) backwards; }
    .pop { position: fixed; left: 0; right: 0; bottom: 0; top: auto; width: auto; max-height: 80vh; border-radius: 18px 18px 0 0; padding-bottom: calc(14px + env(safe-area-inset-bottom)); transform-origin: bottom; animation: sheet .3s var(--spring-snappy) backwards; }
    @keyframes sheet { from { transform: translateY(100%); } }
    @keyframes fade { from { opacity: 0; } }
  }
  @media (prefers-reduced-motion: reduce) { .qbtn { transition: none; } .dot::after { animation: none; } .pop, .scrim { animation: fade .2s linear backwards; } @keyframes fade { from { opacity: 0; } } }
</style>
