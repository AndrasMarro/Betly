<script lang="ts">
  import SegTabs from '../components/SegTabs.svelte';
  import CardIcon from '../components/CardIcon.svelte';
  import { onDestroy } from 'svelte';
  import { settings, wallet, fmt } from '../lib/state.svelte';
  import { account } from '../lib/account.svelte';
  import { CARD_SET_1, CARD_GROUPS } from '../lib/cardSet1';
  import { collection, loadCollection, openPack, toCard, PACKS, PITY_AT } from '../lib/cards.svelte';
  import BetlyCard from '../components/BetlyCard.svelte';
  import { quests, loadQuests, claimQuest } from '../lib/market.svelte';
  import BoosterPack from '../components/BoosterPack.svelte';
  import PackOpening from '../components/PackOpening.svelte';
  import type { SetCardDef } from '../lib/cardSet1';

  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  const RN: Record<string, [string, string]> = {
    common: ['Common', 'Common'], uncommon: ['Uncommon', 'Uncommon'], holo: ['Holo-Rare', 'Holo Rare'], ultra: ['Full-Art', 'Full Art'], gold: ['Gold / Secret', 'Gold / Secret'],
  };
  const pct = (x: number) => `${+(x * 100).toFixed(1)} %`;

  let alive = true;
  onDestroy(() => (alive = false));
  let innerWidth = $state(400);
  let busy = $state(false);
  let pack = $state('basis');
  let drawn = $state<{ cards: string[]; isNew: boolean[] } | null>(null); // set while the opening overlay is shown

  $effect(() => { if (account.user && !collection.loaded) loadCollection(); });
  $effect(() => { if (account.user) loadQuests(); });
  const QT: Record<string, [string, string]> = {
    pack: ['1 Pack öffnen', 'Open 1 pack'], games3: ['In 3 verschiedenen Spielen setzen', 'Bet in 3 different games'],
    stake5k: ['5 000 Credits einsetzen', 'Bet 5,000 credits'], win2k: ['2 000 Credits gewinnen', 'Win 2,000 credits'],
    bonus3: ['3× Bonus abholen', 'Claim the bonus 3×'], run: ['Einen Ranglisten-Lauf beenden', 'Finish a leaderboard run'], pick: ['1 Glücksgriff machen', 'Make 1 lucky pick'],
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

  const sel = $derived(PACKS.find((p) => p.id === pack)!);
  const left = $derived(Math.max(0, PITY_AT - collection.pity));

  async function buy() {
    if (busy || !account.user) return;
    busy = true;
    try {
      const r = await openPack(pack);
      if (alive) drawn = r;
    } catch { /* message already shown */ }
    busy = false;
  }
  // "another pack": the old overlay stays until the new cards are there
  async function more() {
    const prev = drawn;
    await buy();
    if (alive && drawn === prev) drawn = null;
  }

  // views
  let view = $state<'packs' | 'content' | 'all'>('packs');
  let rf = $state(''), gf = $state('');
  let big = $state<SetCardDef | null>(null);
  const RAR = ['common', 'uncommon', 'holo', 'ultra', 'gold'] as const;
  const COUNT = Object.fromEntries(RAR.map((r) => [r, CARD_SET_1.filter((d) => d.rarity === r).length]));
  const rate = (p: (typeof PACKS)[number], r: string) => p.odds.map((s) => ((s as Record<string, number>)[r] ?? 0) / COUNT[r]);
  // chance that a given card shows up at least once in one pack (pity not included)
  const chance = (p: (typeof PACKS)[number], r: string) => 1 - rate(p, r).reduce((a, x) => a * (1 - x), 1);
  const pc = (x: number) => `${+(x * 100).toFixed(x < 0.1 ? 2 : 1)} %`;
  const rars = $derived(RAR.filter((r) => sel.odds.some((s) => (s as Record<string, number>)[r])));
  const secret = (d: SetCardDef) => d.rarity === 'gold' && !collection.qty[d.id];
  const shownAll = $derived(CARD_SET_1.filter((d) => (!rf || d.rarity === rf) && (!gf || d.group === gf)));
  const ownedN = $derived(CARD_SET_1.filter((d) => collection.qty[d.id]).length);
  const gw = $derived(innerWidth <= 560 ? Math.max(84, Math.floor((innerWidth - 28 - 28 - 20) / 3)) : 128);
  const packName = (id: string) => { const n = PACKS.find((p) => p.id === id)!.name; return L(n[0], n[1]); };
</script>

<svelte:window bind:innerWidth onkeydown={(e) => e.key === 'Escape' && (big = null)} />

{#snippet ghost(w: number)}
  <div class="secret" style:width="{w}px" aria-label={L('Geheime Karte', 'Secret card')}><span>???</span></div>
{/snippet}

<section class="pg">

    <SegTabs items={[['packs', 'Packs', 'Packs'], ['content', 'Inhalt', 'Contents'], ['all', 'Alle Karten', 'All cards']].map(([id, de, en]) => ({ id, label: L(de, en) }))} value={view} onpick={(id) => (view = id as typeof view)} />

    {#if view === 'packs'}
      {#if !account.user}
        <p class="hint">{L('Zum Kaufen und Sammeln musst du angemeldet sein (Konto oben rechts).', 'Sign in to buy and collect (account button, top right).')}</p>
      {/if}
      <div class="shop" class:solo={!(account.user && quests.list.length)}>
        <section class="cpanel store rise" style="--i:0">
          <h2 class="chead"><span class="ico"><CardIcon name="pack" size={18} /></span>{L('Pack-Laden', 'Pack shop')}</h2>
          <!-- a scrolling shelf: more packs just add to the row -->
          <div class="packs" role="radiogroup" aria-label={L('Pack wählen', 'Choose a pack')}>
            {#each PACKS as p}
              <button class="pack" class:on={pack === p.id} onclick={() => (pack = p.id)} role="radio" aria-checked={pack === p.id} aria-label={packName(p.id)}>
                <BoosterPack variant={p.id as 'basis' | 'sammler'} price={fmt(p.price)} width={innerWidth <= 560 ? 120 : innerWidth < 960 ? 150 : 165} tilt />
                <span class="pn">{packName(p.id)}</span>
              </button>
            {/each}
          </div>
          {#key pack}<p class="blurb"><b>{packName(sel.id)}</b> · {L(sel.blurb[0], sel.blurb[1])}</p>{/key}

          <button class="btn primary buy" onclick={buy} disabled={busy || !account.user || wallet.balance < sel.price}>
            {#if account.user}{L('Kaufen und öffnen', 'Buy and open')}<span class="cprice"><CardIcon name="credits" size={16} />{fmt(sel.price)}</span>{:else}{L('Anmeldung nötig', 'Sign-in needed')}{/if}
          </button>
          {#if account.user}
            <div class="pity">
              <span class="pt">{left > 0
                ? L(`noch ${left} Packs bis garantiert Full-Art oder besser`, `${left} more packs until a Full Art or better is guaranteed`)
                : L('Das nächste Pack enthält sicher eine Full-Art oder besser.', 'Your next pack is guaranteed to hold a Full Art or better.')}</span>
              <span class="bar" role="progressbar" aria-valuemin="0" aria-valuemax={PITY_AT} aria-valuenow={Math.min(collection.pity, PITY_AT)}><i style:width="{Math.min(100, collection.pity / PITY_AT * 100)}%"></i></span>
            </div>
          {/if}

          {#if account.user && wallet.balance < sel.price}<p class="hint">{L('Nicht genug Credits.', 'Not enough credits.')}</p>{/if}

          <details class="oddsd">
            <summary><CardIcon name="spark" size={15} />{L('Chancen pro Platz', 'Odds per slot')}<span class="chev" aria-hidden="true"></span></summary>
            <ul class="odds">
              {#each sel.odds as slot, i}
                <li>
                  <span class="no mono">{i + 1}{i === 4 ? '★' : ''}</span>
                  <span class="ob" aria-hidden="true">{#each Object.entries(slot) as [r, v]}<i class="r-{r}" style:width="{v * 100}%"></i>{/each}</span>
                  <span class="ot">{#each Object.entries(slot) as [r, v]}<span><b class="dot r-{r}"></b>{L(RN[r][0], RN[r][1])} <span class="mono">{pct(v)}</span></span>{/each}</span>
                </li>
              {/each}
            </ul>
          </details>
        </section>

        {#if account.user && quests.list.length}
          <aside class="cpanel qp rise" style="--i:1">
            <h2 class="chead"><span class="ico"><CardIcon name="quest" size={18} /></span>{L('Tagesaufgaben', 'Daily quests')}<span class="sub">{L('neu in', 'new in')} {reset}</span></h2>
            <div class="ql">
              {#each quests.list as q, i}
                {@const pr = Math.min(q.progress, q.goal)}
                {@const ready = !q.claimed && q.progress >= q.goal}
                <div class="q rise" class:fin={q.claimed} class:ready style="--i:{i + 2}">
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
          </aside>
        {/if}
      </div>

    {:else if view === 'content'}
      <div class="fls">
        {#each PACKS as p}
          <button class="fl" class:on={pack === p.id} onclick={() => (pack = p.id)}>{packName(p.id)} · {fmt(p.price)}</button>
        {/each}
      </div>
      <p class="hint">{L('Chance, dass eine bestimmte Karte in einem Pack mindestens einmal steckt (ohne Mitleidsregel).', 'Chance that a given card appears at least once in one pack (pity rule not included).')}</p>
      {#each rars as r}
        {@const list = CARD_SET_1.filter((d) => d.rarity === r)}
        <h2 class="rh r-{r}">{L(RN[r][0], RN[r][1])} <small>{list.length} {L('Karten', 'cards')} · {pc(chance(sel, r))} {L('je Karte', 'each')}</small></h2>
        <div class="grid" style="--gw:{gw}px">
          {#each list as d (d.id)}
            <div class="cell" class:miss={!collection.qty[d.id]}>
              {#if secret(d)}{@render ghost(gw)}{:else}
                <button class="zoom" onclick={() => (big = d)} aria-label={L(d.name[0], d.name[1])}><BetlyCard card={toCard(d)} width={gw} strength={0} /></button>
              {/if}
              <span class="cn mono">{pc(chance(sel, r))}</span>
            </div>
          {/each}
        </div>
      {/each}

    {:else}
      <div class="fls">
        <button class="fl" class:on={!rf} onclick={() => (rf = '')}>{L('Alle', 'All')}</button>
        {#each RAR as r}<button class="fl" class:on={rf === r} onclick={() => (rf = r)}>{L(RN[r][0], RN[r][1])}</button>{/each}
        <select bind:value={gf} aria-label={L('Gruppe', 'Group')}>
          <option value="">{L('Alle Gruppen', 'All groups')}</option>
          {#each Object.entries(CARD_GROUPS) as [g, n]}<option value={g}>{L(n[0], n[1])}</option>{/each}
        </select>
      </div>
      <p class="hint">{account.user ? L(`Besitz: ${ownedN} von ${CARD_SET_1.length}`, `Owned: ${ownedN} of ${CARD_SET_1.length}`) : L('Anmelden, um deinen Besitz zu sehen.', 'Sign in to see what you own.')} · {shownAll.length} {L('angezeigt', 'shown')}</p>
      <div class="grid" style="--gw:{gw}px">
        {#each shownAll as d (d.id)}
          {@const q = collection.qty[d.id] ?? 0}
          <div class="cell" class:miss={!q}>
            {#if secret(d)}{@render ghost(gw)}{:else}
              <button class="zoom" onclick={() => (big = d)} aria-label={L(d.name[0], d.name[1])}><BetlyCard card={toCard(d)} width={gw} strength={0} /></button>
            {/if}
            {#if q}<span class="qty mono">×{q}</span>{/if}
          </div>
        {/each}
      </div>
    {/if}

</section>

{#if drawn}
  <PackOpening {drawn} variant={pack as 'basis' | 'sammler'} price={sel.price} canAgain={wallet.balance >= sel.price} {busy} onagain={more} onclose={() => (drawn = null)} />
{/if}

{#if big}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <div class="lb" role="dialog" aria-modal="true" aria-label={L(big.name[0], big.name[1])} tabindex="-1" onclick={() => (big = null)}>
    <div class="lbc">
      <BetlyCard card={toCard(big)} width={Math.min(340, innerWidth - 40)} strength={12} />
      <p class="mono">{String(big.no).padStart(3, '0')}/080 · {L(CARD_GROUPS[big.group][0], CARD_GROUPS[big.group][1])} · {L(RN[big.rarity][0], RN[big.rarity][1])}{collection.qty[big.id] ? ` · ×${collection.qty[big.id]}` : ''}</p>
      <button class="btn" onclick={() => (big = null)}>{L('Schliessen', 'Close')}</button>
    </div>
  </div>
{/if}

<style>
  .pg { padding: 6px 0 0; }
  .hint { color: var(--muted); margin: 14px 0 0; max-width: 68ch; }
  .shop { display: grid; gap: 16px; margin-top: 16px; align-items: start; }
  @media (min-width: 960px) { .shop { grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); } .shop.solo { grid-template-columns: minmax(0, 1fr); } }
  .store, .qp { --c-e: #f5c542; --c-t: #2dd4bf; }
  :global([data-theme='ivory']) .store, :global([data-theme='ivory']) .qp { --c-e: #b7791f; --c-t: #0f8f84; }
  .chead { margin-bottom: 16px; }
  .packs { display: flex; gap: 10px; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: thin; padding: 4px 4px 8px; margin-inline: -4px; }
  .packs::before, .packs::after { content: ''; flex: 1 0 0; } /* centered while it fits, scrolls when it does not */
  .pack { scroll-snap-align: center; flex: none; }
  .blurb { margin: 6px 0 0; text-align: center; color: var(--muted); font-size: .88rem; animation: fadeup .3s var(--ease-snap) both; }
  .blurb b { color: var(--text); }
  @keyframes fadeup { from { opacity: 0; transform: translateY(4px); } }
  .oddsd { margin-top: 16px; border-top: 1px solid var(--line); padding-top: 4px; }
  .oddsd summary { display: flex; align-items: center; gap: 8px; cursor: pointer; list-style: none; padding: 10px 2px; font-size: .84rem; font-weight: 600; color: var(--muted); }
  .oddsd summary::-webkit-details-marker { display: none; }
  .chev { margin-left: auto; width: 8px; height: 8px; border-right: 2px solid currentColor; border-bottom: 2px solid currentColor; transform: rotate(45deg); transition: transform .3s var(--spring-snappy); }
  .oddsd[open] .chev { transform: rotate(-135deg); }
  .oddsd[open] .odds { animation: fadeup .3s var(--ease-snap) both; }
  @media (hover: hover) { .oddsd summary:hover { color: var(--text); } }
  .pack { background: none; border: 2px solid transparent; border-radius: 18px; padding: 16px 16px 12px; color: inherit; cursor: pointer; display: grid; justify-items: center; gap: 8px; font: inherit; transition: transform .35s var(--spring-snappy), box-shadow .35s var(--ease-snap), border-color .2s var(--ease-snap); }
  .pack.on { border-color: var(--accent); background: var(--surface-2); box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 16%, transparent), 0 10px 32px -8px color-mix(in srgb, var(--accent) 45%, transparent); }
  .pack:active { transform: scale(.98); }
  .pn { font-weight: 650; font-size: .92rem; color: var(--muted); }
  .pack.on .pn { color: var(--text); }
  @media (hover: hover) { .pack:hover { transform: translateY(-4px); } }

  .r-common { --rc: #b98d55; } .r-uncommon { --rc: #4fa36b; } .r-holo { --rc: #4da3ff; } .r-ultra { --rc: #b06cff; } .r-gold { --rc: #f0b429; }
  .odds { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  .odds li { display: grid; grid-template-columns: 28px 1fr; gap: 3px 10px; align-items: center; }
  .no { color: var(--muted); font-size: .8rem; text-align: center; }
  .ob { display: flex; gap: 2px; height: 10px; border-radius: 99px; overflow: hidden; background: var(--line); }
  .ob i { display: block; height: 100%; background: var(--rc); min-width: 3px; }
  .ot { grid-column: 2; display: flex; flex-wrap: wrap; gap: 2px 12px; font-size: .78rem; color: var(--muted); }
  .dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: var(--rc); margin-right: 5px; }
  .pity { margin-top: 12px; display: grid; gap: 6px; font-size: .84rem; color: var(--muted); }
  .bar { display: block; height: 6px; border-radius: 99px; background: var(--line); overflow: hidden; flex: 1; }
  .bar i { display: block; height: 100%; background: var(--accent); border-radius: inherit; }
  .buy { margin-top: 14px; min-height: 52px; width: 100%; display: inline-flex; align-items: center; justify-content: center; gap: 12px; font-size: 1.02rem; }
  .buy .cprice { font-size: 1rem; }

  .ql { display: grid; gap: 8px; }
  .q { display: grid; grid-template-columns: 32px minmax(0, 1fr) auto auto; gap: 6px 12px; align-items: center; padding: 10px 12px; border: 1px solid var(--line-2); border-radius: 12px; background: var(--bg-2); }
  .q.ready { border-color: color-mix(in srgb, #34c77b 55%, var(--line-2)); }
  .q.fin { opacity: .6; }
  .qi { width: 32px; height: 32px; border-radius: 10px; display: grid; place-items: center; background: var(--surface-2); color: var(--accent); }
  .q.ready .qi, .q.fin .qi { color: #34c77b; }
  .qt { display: grid; gap: 5px; min-width: 0; }
  .qn { font-size: .88rem; line-height: 1.25; }
  .qb { display: flex; align-items: center; gap: 8px; }
  .qb small { color: var(--muted); font-size: .72rem; }
  .q.ready .bar i, .q.fin .bar i { background: #34c77b; }
  .rw { display: inline-flex; align-items: center; gap: 3px; padding: 3px 8px; border-radius: 999px; font: 700 .76rem/1 'Geist Mono Variable', monospace; color: var(--c); background: color-mix(in srgb, var(--c) 16%, transparent); border: 1px solid color-mix(in srgb, var(--c) 35%, transparent); }
  .re { --c: var(--c-e); } .rt { --c: var(--c-t); }
  .q .btn { padding: 6px 12px; font-size: .82rem; }
  .guide { display: inline-flex; align-items: center; gap: 6px; margin-top: 14px; font-size: .82rem; color: var(--muted); text-decoration: none; }
  @media (hover: hover) { .guide:hover { color: var(--text); } }
  @media (max-width: 560px) {
    .q { grid-template-columns: 28px minmax(0, 1fr) auto; padding: 9px 10px; }
    .q .btn { grid-column: 2 / -1; justify-self: stretch; }
    .qi { width: 28px; height: 28px; }
  }

  .fls { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 18px; align-items: center; }
  .fl, select { font: inherit; font-size: .85rem; padding: 6px 13px; border-radius: 999px; border: 1px solid var(--line-2); background: var(--bg-2); color: var(--text); cursor: pointer; }
  .fl.on { background: var(--accent); border-color: var(--accent); color: var(--accent-ink); }
  .rh { font-size: 1.05rem; margin: 26px 0 12px; display: flex; gap: 10px; align-items: baseline; flex-wrap: wrap; }
  .rh small { color: var(--muted); font-weight: 400; font-size: .8rem; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(calc(var(--gw, 128px)), 1fr)); gap: 16px 12px; justify-items: center; margin-top: 14px; }
  .rh + .grid { margin-top: 0; }
  .cell { position: relative; display: grid; gap: 5px; justify-items: center; }
  .cell.miss :global(.card) { filter: brightness(.5) saturate(.6); }
  .cell.miss .zoom:hover :global(.card) { filter: none; }
  .zoom { padding: 0; border: 0; background: none; cursor: zoom-in; border-radius: 10px; }
  .cn { font-size: .74rem; color: var(--muted); }
  .qty { position: absolute; top: 4px; right: 4px; z-index: 5; background: var(--accent); color: var(--accent-ink); font-size: .7rem; font-weight: 700; padding: 2px 7px; border-radius: 999px; pointer-events: none; }
  .secret { aspect-ratio: 5/7; border: 2px dashed var(--line-2); border-radius: 12px; display: grid; place-items: center; color: var(--muted); font: 700 1.4rem 'Courier New', monospace; background: repeating-linear-gradient(-45deg, #0000 0 8px, #ffffff08 8px 16px); }
  .lb { position: fixed; inset: 0; z-index: 200; background: #000c; display: grid; place-items: center; padding: 20px; overflow-y: auto; cursor: zoom-out; }
  .lbc { display: grid; gap: 12px; justify-items: center; cursor: default; }
  .lbc p { margin: 0; color: #fffc; font-size: .8rem; text-align: center; }

  @media (max-width: 560px) { .packs { gap: 6px; } .pack { padding: 8px 8px 10px; } }
</style>
