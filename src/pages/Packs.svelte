<script lang="ts">
  import CardIcon from '../components/CardIcon.svelte';
  import { onDestroy } from 'svelte';
  import { settings, wallet, fmt } from '../lib/state.svelte';
  import { account } from '../lib/account.svelte';
  import { CARD_SET_1, CARD_ACH, CARD_GROUPS } from '../lib/cardSet1';
  import { collection, loadCollection, openPack, toCard, PACKS, PITY_AT } from '../lib/cards.svelte';
  import BetlyCard from '../components/BetlyCard.svelte';
    import BoosterPack from '../components/BoosterPack.svelte';
  import PackOpening from '../components/PackOpening.svelte';
  import type { SetCardDef } from '../lib/cardSet1';
  import { achievements, loadAchievements, goalText } from '../lib/achievements.svelte';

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
  let ach = $state(false); // the achievement pack is shown, not sold
  let drawn = $state<{ cards: string[]; isNew: boolean[] } | null>(null); // set while the opening overlay is shown

  $effect(() => { if (account.user && !collection.loaded) loadCollection(); });
  $effect(() => { if (account.user && ach) loadAchievements(); });
  let lock = $state<SetCardDef | null>(null); // locked achievement card: hint instead of the picture
  const lockAch = $derived(lock ? achievements.list.find((a) => a.card_id === lock!.id) : undefined);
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

  let big = $state<SetCardDef | null>(null);
  const RAR = ['common', 'uncommon', 'holo', 'ultra', 'gold'] as const;
  const COUNT = Object.fromEntries(RAR.map((r) => [r, CARD_SET_1.filter((d) => d.rarity === r).length]));
  const rate = (p: (typeof PACKS)[number], r: string) => p.odds.map((s) => ((s as Record<string, number>)[r] ?? 0) / COUNT[r]);
  // chance that a given card shows up at least once in one pack (pity not included)
  const chance = (p: (typeof PACKS)[number], r: string) => 1 - rate(p, r).reduce((a, x) => a * (1 - x), 1);
  const pc = (x: number) => `${+(x * 100).toFixed(x < 0.1 ? 2 : 1)} %`;
  const rars = $derived(RAR.filter((r) => sel.odds.some((s) => (s as Record<string, number>)[r])));
  const secret = (d: SetCardDef) => d.rarity === 'gold' && !collection.qty[d.id];
  const ownedN = $derived(CARD_SET_1.filter((d) => collection.qty[d.id]).length);
  const gw = $derived(innerWidth <= 560 ? Math.max(84, Math.floor((innerWidth - 28 - 28 - 20) / 3)) : 128);
  const packName = (id: string) => { const n = PACKS.find((p) => p.id === id)!.name; return L(n[0], n[1]); };
</script>

<svelte:window bind:innerWidth onkeydown={(e) => e.key === 'Escape' && (big = lock = null)} />

{#snippet ghost(w: number)}
  <div class="secret" style:width="{w}px" aria-label={L('Geheime Karte', 'Secret card')}><span>???</span></div>
{/snippet}

<section class="pg">
  {#if !account.user}
    <p class="hint">{L('Zum Kaufen und Sammeln musst du angemeldet sein (Konto oben rechts).', 'Sign in to buy and collect (account button, top right).')}</p>
  {/if}

  {#snippet shelf(variant: 'basis' | 'sammler' | 'ach' | 'soon', id: string, label: string, price?: string)}
    {@const w = innerWidth <= 560 ? 120 : innerWidth < 960 ? 150 : 165}
    {#if id === 'soon'}
      <div class="pack soon" aria-label={L('Neues Pack, kommt bald', 'New pack, coming soon')}>
        <BoosterPack {variant} width={w} />
        <span class="pn">{label}</span>
      </div>
    {:else}
      {@const on = id === 'ach' ? ach : !ach && pack === id}
      <button class="pack" class:on onclick={() => { if (id === 'ach') ach = true; else { pack = id; ach = false; } }} role="radio" aria-checked={on} aria-label={label}>
        <BoosterPack {variant} {price} width={w} tilt />
        <span class="pn">{label}</span>
      </button>
    {/if}
  {/snippet}

  <section class="cpanel store rise" style="--i:0">
    <div class="groups" role="radiogroup" aria-label={L('Pack wählen', 'Choose a pack')}>
      <div class="grp">
        <div class="ui-head"><h2>{L('Basis-Packs', 'Basic packs')}</h2><span class="ui-sub">{L('Mit Credits kaufen, 5 Karten aus Serie 1.', 'Buy with credits, 5 cards from series 1.')}</span></div>
        <div class="row">
          {#each PACKS as p}{@render shelf(p.id as 'basis' | 'sammler', p.id, packName(p.id), fmt(p.price))}{/each}
        </div>
      </div>
      <div class="grp">
        <div class="ui-head"><h2>{L('Erfolge', 'Achievements')}</h2><span class="ui-sub">{L('Nicht käuflich: die Karten gibt es über Erfolge.', 'Not for sale: the cards come from achievements.')}</span></div>
        <div class="row">{@render shelf('ach', 'ach', L('Erfolge', 'Achievements'))}</div>
      </div>
      <div class="grp">
        <div class="ui-head"><h2>{L('Bald', 'Soon')}</h2><span class="ui-sub">{L('Ein neues Pack ist in Arbeit.', 'A new pack is in the works.')}</span></div>
        <div class="row">{@render shelf('soon', 'soon', '???')}</div>
      </div>
    </div>
  </section>

  <section class="cpanel det rise" style="--i:1">
    {#if ach}
      <div class="ui-head"><h2>{L('Erfolgs-Pack', 'Achievement pack')}</h2><span class="ui-badge">{CARD_ACH.filter((d) => collection.qty[d.id]).length} / {CARD_ACH.length}</span></div>
      <p class="blurb">{L('Nicht zu kaufen und nicht herstellbar. Jede dieser exklusiven Karten steckt versteckt in einem besonders schweren Erfolg. Zu finden im Tresor unter «Erfolge».', 'Not for sale and cannot be crafted. Each of these exclusive cards hides in one especially hard achievement. Found under "Achievements".')}</p>
      <div class="achg">
        {#each CARD_ACH as d (d.id)}
          {#if collection.qty[d.id]}<button class="zoom" onclick={() => (big = d)} aria-label={L(d.name[0], d.name[1])}><BetlyCard card={toCard(d)} width={innerWidth <= 560 ? 84 : 104} strength={6} /></button>
          {:else}<button class="achl" style:width="{innerWidth <= 560 ? 84 : 104}px" onclick={() => (lock = d)} aria-label={L('Gesperrte Karte', 'Locked card')}><span>?</span><small class="mono">EX {String(d.no).padStart(3, '0')}</small></button>{/if}
        {/each}
      </div>
    {:else}
      <div class="ui-head"><h2>{packName(sel.id)}</h2><span class="ui-sub">{L(sel.blurb[0], sel.blurb[1])}</span></div>
      <button class="btn primary buy" onclick={buy} disabled={busy || !account.user || wallet.balance < sel.price}>
        {#if account.user}{L('Kaufen und öffnen', 'Buy and open')}<span class="cprice"><CardIcon name="credits" size={16} />{fmt(sel.price)}</span>{:else}{L('Anmeldung nötig', 'Sign-in needed')}{/if}
      </button>
      {#if account.user && wallet.balance < sel.price}<p class="hint">{L('Nicht genug Credits.', 'Not enough credits.')}</p>{/if}
      {#if account.user}
        <div class="pity">
          <span class="pt">{left > 0
            ? L(`noch ${left} Packs bis garantiert Full-Art oder besser`, `${left} more packs until a Full Art or better is guaranteed`)
            : L('Das nächste Pack enthält sicher eine Full-Art oder besser.', 'Your next pack is guaranteed to hold a Full Art or better.')}</span>
          <span class="bar" role="progressbar" aria-valuemin="0" aria-valuemax={PITY_AT} aria-valuenow={Math.min(collection.pity, PITY_AT)}><i style:width="{Math.min(100, collection.pity / PITY_AT * 100)}%"></i></span>
        </div>
      {/if}

      <details class="oddsd">
        <summary><CardIcon name="spark" size={15} />{L('Chancen pro Kartenplatz', 'Odds per card slot')}<span class="chev" aria-hidden="true"></span></summary>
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

      <div class="ui-head inh"><h3>{L('Inhalt', 'Contents')}</h3><span class="ui-sub">{account.user ? L(`Besitz: ${ownedN} von ${CARD_SET_1.length}`, `Owned: ${ownedN} of ${CARD_SET_1.length}`) : L('Anmelden, um deinen Besitz zu sehen.', 'Sign in to see what you own.')} · {L('Chance, dass eine Karte mindestens einmal im Pack steckt (ohne Mitleidsregel).', 'Chance that a card appears at least once in a pack (pity rule not included).')}</span></div>
      {#each rars as r}
        {@const list = CARD_SET_1.filter((d) => d.rarity === r)}
        <h4 class="rh r-{r}"><span class="ui-badge" style="--c:var(--rc)">{L(RN[r][0], RN[r][1])}</span><small>{list.length} {L('Karten', 'cards')} · {pc(chance(sel, r))} {L('je Karte', 'each')}</small></h4>
        <div class="grid" style="--gw:{gw}px">
          {#each list as d (d.id)}
            {@const q = collection.qty[d.id] ?? 0}
            <div class="cell" class:miss={!q}>
              {#if secret(d)}{@render ghost(gw)}{:else}
                <button class="zoom" onclick={() => (big = d)} aria-label={L(d.name[0], d.name[1])}><BetlyCard card={toCard(d)} width={gw} strength={0} /></button>
              {/if}
              {#if q}<span class="qty mono">×{q}</span>{/if}
              <span class="cn mono">{pc(chance(sel, r))}</span>
            </div>
          {/each}
        </div>
      {/each}
    {/if}
    <a class="ui-pill album" href="#/album"><CardIcon name="album" size={15} />{L('Alle Karten im Album', 'All cards in the album')}</a>
  </section>
</section>

{#if drawn}
  <!-- keyed: every new draw mounts a fresh, closed pack that must be torn open -->
  {#key drawn}<PackOpening {drawn} variant={pack as 'basis' | 'sammler'} price={sel.price} canAgain={wallet.balance >= sel.price} {busy} onagain={more} onclose={() => (drawn = null)} />{/key}
{/if}

{#if big}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <div class="lb" role="dialog" aria-modal="true" aria-label={L(big.name[0], big.name[1])} tabindex="-1" onclick={() => (big = null)}>
    <div class="lbc">
      <BetlyCard card={toCard(big)} width={Math.min(340, innerWidth - 40)} strength={12} />
      <p class="mono">{big.series === 2 ? 'EX ' + String(big.no).padStart(3, '0') : String(big.no).padStart(3, '0') + '/080'} · {L(CARD_GROUPS[big.group][0], CARD_GROUPS[big.group][1])} · {L(RN[big.rarity][0], RN[big.rarity][1])}{collection.qty[big.id] ? ` · ×${collection.qty[big.id]}` : ''}</p>
      <button class="btn" onclick={() => (big = null)}>{L('Schliessen', 'Close')}</button>
    </div>
  </div>
{/if}

{#if lock}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <div class="lb" role="dialog" aria-modal="true" aria-label={L('Gesperrte Karte', 'Locked card')} tabindex="-1" onclick={() => (lock = null)}>
    <div class="lbc">
      <span class="achl big"><span>?</span><small class="mono">EX {String(lock.no).padStart(3, '0')}</small></span>
      {#if lockAch}
        <p class="why"><b>{L(lockAch.name_de, lockAch.name_en)}</b><br />{goalText(lockAch)}</p>
      {:else}
        <p class="why">{L('Diese Karte steckt in einem besonders schweren Erfolg. Mehr verrät das Spiel noch nicht.', 'This card hides in an especially hard achievement. The game keeps the rest secret for now.')}</p>
      {/if}
      <button class="btn" onclick={() => (lock = null)}>{L('Schliessen', 'Close')}</button>
    </div>
  </div>
{/if}

<style>
  .pg { padding: 6px 0 0; }
  .hint { color: var(--muted); margin: 14px 0 0; max-width: 68ch; }
  .store, .det { margin-top: 16px; }
  .store { --c-e: #f5c542; --c-t: #2dd4bf; }
  :global([data-theme='ivory']) .store { --c-e: #b7791f; --c-t: #0f8f84; }
  .groups { display: flex; flex-wrap: wrap; gap: 18px 28px; justify-content: center; }
  .grp { display: grid; align-content: start; justify-items: center; gap: 4px; }
  .grp .ui-head { flex-direction: column; align-items: center; text-align: center; gap: 2px; margin-bottom: 4px; max-width: 24ch; }
  .row { display: flex; gap: 6px; }
  .blurb { margin: 0; text-align: left; color: var(--muted); font-size: .88rem; animation: fadeup .3s var(--ease-snap) both; }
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
  .achg { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; margin: 14px auto 6px; max-width: 690px; }
  .achl { display: grid; place-items: center; align-content: center; gap: 4px; aspect-ratio: 5/7; border-radius: 8px; border: 1px dashed #d8ad4566; color: #d8ad45; background: repeating-linear-gradient(-45deg, #0000 0 6px, #ffffff08 6px 12px); }
  button.achl { font: inherit; cursor: pointer; padding: 0; transition: transform .3s var(--spring-snappy); }
  button.achl:active { transform: scale(.97); }
  .achl.big { width: min(240px, 60vw); background-color: var(--bg-2); box-shadow: 0 20px 50px -20px #000; }
  .lbc .why { max-width: 36ch; font-size: .95rem; line-height: 1.4; }
  .achl span { font: 800 1.8rem/1 system-ui, sans-serif; } .achl small { font-size: .65rem; color: var(--muted); }
  .pack.soon { cursor: default; opacity: .75; }
  @media (hover: hover) { .pack:not(.soon):hover { transform: translateY(-4px); } }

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
  .buy { margin: 4px 0 0; min-height: 52px; width: 100%; max-width: 320px; display: flex; align-items: center; justify-content: center; gap: 12px; font-size: 1.02rem; }
  .buy .cprice { font-size: 1rem; }

  .inh { margin-top: 22px; }
  .album { margin-top: 22px; }
  .rh { font-size: 1rem; margin: 20px 0 12px; display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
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

  @media (max-width: 560px) { .pack { padding: 8px 8px 10px; } }
</style>
