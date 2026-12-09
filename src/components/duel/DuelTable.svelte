<script lang="ts">
  // The running duel: big score with six round cells, double mark, hand with final numbers, the reveal and the result.
  import { onDestroy, type Snippet } from 'svelte';
  import BetlyCard from '../BetlyCard.svelte';
  import CardIcon from '../CardIcon.svelte';
  import FullscreenButton from '../FullscreenButton.svelte';
  import DuelTutorial from './DuelTutorial.svelte';
  import FieldIcon from './FieldIcon.svelte';
  import { CARD_GROUPS, type SetCardDef } from '../../lib/cardSet1';
  import { toCard, PACKS } from '../../lib/cards.svelte';
  import { sfx } from '../../lib/sfx';
  import { synergies, total, DECK, FIELD, SYNERGY } from '../../games/duel';
  import { DEF, L, bonusOf, cardFinal, finalOf, fmt, statLabel, values, type Duel, type Last } from './rules';

  let { d, rounds, reveal, revealIdx, busy, title, onplay, onnext, onleave, actions }: {
    d: Duel; rounds: (Last | null)[]; reveal: Last | null; revealIdx: number; busy: boolean; title: string;
    onplay: (card: string, value: number, double: boolean) => void; onnext: () => void; onleave: () => void; actions: Snippet;
  } = $props();

  const nm = (id: string) => L(DEF[id].name[0], DEF[id].name[1]);
  const label = statLabel;
  const packName = (id: string) => { const p = PACKS.find((x) => x.id === id); return p ? L(p.name[0], p.name[1]) + '-Pack' : id; };

  const TUT = 'betly:duel2-tutorial';
  let tut = $state((() => { try { return localStorage.getItem(TUT) !== '1'; } catch { return false; } })());
  function closeTut() { tut = false; try { localStorage.setItem(TUT, '1'); } catch { /* private mode: shown again next time */ } }

  let picked = $state<string | null>(null);
  let dbl = $state(false);
  let width = $state(340);
  let root = $state<HTMLElement>();
  let askLeave = $state(false);
  const cup = $derived(d.kind === 'cup');
  /** Name of value k as it is called on the cards in your hand (the groups differ: Armor on a tank, Stamina on a horse). */
  const handNames = (k: number) => [...new Set(d.hand.map((id) => statLabel(DEF[id], k)))].join(' / ');

  const armed = $derived(dbl && !!d.can_double);

  // reveal: a short "thinking" pause, both cards flip together, the numbers count up, the winner glows
  let phase = $state<'think' | 'show' | 'done'>('done');
  let ca = $state(0), cb = $state(0);
  $effect(() => {
    const r = reveal;
    if (!r) { phase = 'done'; return; }
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const end = () => { ca = r.a; cb = r.b; phase = 'done'; sfx(r.won === 'me' ? 'win' : r.won === 'bot' ? 'lose' : 'stop'); };
    phase = 'think'; ca = 0; cb = 0;
    timers.push(setTimeout(() => {
      phase = 'show'; sfx('flip');
      if (calm) { end(); return; }
      const t0 = performance.now() + 350, span = 800;
      [0, 1, 2, 3].forEach((n) => timers.push(setTimeout(() => sfx('countsoft'), 350 + n * 190)));
      const step = (t: number) => {
        const p = Math.max(0, Math.min(1, (t - t0) / span)), e = 1 - (1 - p) ** 3;
        ca = Math.round(r.a * e); cb = Math.round(r.b * e);
        if (p < 1) raf = requestAnimationFrame(step); else end();
      };
      raf = requestAnimationFrame(step);
    }, calm ? 0 : 600));
    return () => { timers.forEach(clearTimeout); cancelAnimationFrame(raf); };
  });
  const held = $derived(!!reveal && phase !== 'done');

  // while the reveal is running the score still shows the state before this round
  const pts = $derived(reveal?.double ? 2 : 1);
  const score = $derived<[number, number]>(held && reveal ? [d.score[0] - (reveal.won === 'me' ? pts : 0), d.score[1] - (reveal.won === 'bot' ? pts : 0)] : d.score);
  const margin = $derived<[number, number] | null>(!d.margin ? null : held && reveal ? [d.margin[0] - (reveal.won === 'me' ? (reveal.a - reveal.b) * pts : 0), d.margin[1] - (reveal.won === 'bot' ? (reveal.b - reveal.a) * pts : 0)] : d.margin);

  const deckDefs = $derived(d.deck.map((id) => DEF[id]));
  const syn = $derived(synergies(deckDefs));
  const val = (id: string, k: number) => total(DEF[id], k, deckDefs, d.field);
  const fin = (id: string) => cardFinal(id, d.deck, d.field);
  const cur = $derived(Math.min(d.round, DECK));

  function tap(id: string) {
    if (busy || reveal) return;
    if (d.attack === 'bot') onplay(id, d.value!, false);
    else { picked = picked === id ? null : id; sfx('card'); }
  }
  function choose(k: number) {
    const id = picked!;
    picked = null; dbl = false;
    onplay(id, k, armed);
  }

  // hand: at least ~150 px on the desktop; on narrow screens the row scrolls sideways
  const cw = $derived(width >= 1000 ? Math.min(190, Math.floor((width - 52 - 5 * 14 - 6 * 16) / 6)) : width >= 600 ? 150 : 132);
  const big = $derived(width >= 900 ? 220 : width >= 600 ? 190 : Math.max(110, Math.min(160, Math.floor((width - 50) / 2))));
  const left = $derived(Math.max(0, DECK - (d.round - 1)) + (held ? 1 : 0));
  const tie = $derived(d.score[0] === d.score[1]);
</script>

{#snippet fig(id: string, n: number, win: boolean, lose: boolean, mine: boolean, k: number)}
  {@const extra = n - values(DEF[id])[k]}
  <figure class:win={phase === 'done' && win} class:lose={phase === 'done' && lose}>
    {#if phase === 'think'}<BetlyCard card={toCard(DEF[id])} back width={big} strength={0} />{:else}<span class="face"><BetlyCard card={mine ? fin(id) : cardFinal(id, [], d.field)} width={big} strength={0} /></span>{/if}
    <figcaption class="mono">{phase === 'think' ? '?' : n}{#if phase === 'done' && extra > 0}<small>+{extra} {L('Bonus', 'bonus')}</small>{/if}</figcaption>
  </figure>
{/snippet}

<section class="dt" bind:this={root}>
  <div class="felt" bind:clientWidth={width} style="--field-ico:1">
    {#if d.field}<span class="motif" aria-hidden="true"><FieldIcon name={d.field} size={360} /></span>{/if}

    <header class="top">
      <div class="bar">
        <small class="ttl">{title}</small>
        <span class="acts">
          {#if d.status === 'open' && !reveal}<button class="btn sm ghost" disabled={busy} onclick={() => (askLeave = true)}>{L('Duell verlassen', 'Leave duel')}</button>{/if}
          <FullscreenButton target={root} />
        </span>
      </div>
      <div class="foe-side">
        <span class="foe-lbl">{L('Gegner', 'Foe')}{#if d.edge} <i class="ui-badge warn">+{d.edge}</i>{/if}</span>
        <span class="backs" aria-label={L(`${left} Karten beim Gegner`, `${left} cards left for the foe`)}>
          {#each Array(left) as _, i (i)}<span class="bk" style="--i:{i}"><BetlyCard card={toCard(deckDefs[0])} back width={width < 600 ? 40 : 54} strength={0} /></span>{/each}
        </span>
      </div>
      <div class="mid">
      <div class="score mono" aria-live="polite">
        <span class="me"><small>{L('Du', 'You')}</small><b>{score[0]}</b></span>
        <span class="colon">:</span>
        <span class="foe"><b>{score[1]}</b><small>{L('Gegner', 'Foe')}</small></span>
      </div>
      <ol class="rounds" aria-label={L('Runden', 'Rounds')}>
        {#each Array(DECK) as _, i (i)}
          {@const r = held && i === revealIdx ? null : rounds[i]}
          <li class:now={d.status === 'open' && !held && i === cur - 1} class:me={r?.won === 'me'} class:foe={r?.won === 'bot'} class:tie={r && !r.won} class:dbl={r?.double}>
            <small>{i + 1}</small>
            {#if r}<b class="mono">{r.a}<i>:</i>{r.b}</b>{:else}<b class="mono">–</b>{/if}
            {#if r?.double}<span class="x2">×2</span>{/if}
          </li>
        {/each}
      </ol>
      </div>
      <span class="chips">
        {#if d.field}<span class="ui-badge" title={L('Alle drei Werte jeder Karte dieser Gruppe zählen +10', 'All three values of every card in this group count +10')}><FieldIcon name={d.field} size={14} />{L('Feld', 'Field')}: {L(...CARD_GROUPS[d.field])} +{FIELD}</span>{/if}
        {#each syn as g (g)}<span class="ui-badge gold">{L(...CARD_GROUPS[g])} +{SYNERGY}</span>{/each}
        {#if margin}<span class="ui-badge neutral mono" title={L('Vorsprung: Summe der Wertunterschiede deiner gewonnenen Runden', 'Lead: sum of the value gaps in your won rounds')}>{L('Vorsprung', 'Lead')} {margin[0]}:{margin[1]}</span>{/if}
      </span>
    </header>

    {#if reveal}
      {@const r = reveal}
      <div class="table zone" aria-live="polite">
        <small class="muted">{label(DEF[r.mine], r.value)}{label(DEF[r.mine], r.value) !== label(DEF[r.bot], r.value) ? ` / ${label(DEF[r.bot], r.value)}` : ''}{r.double ? ' · ×2' : ''}</small>
        <div class="versus">
          {@render fig(r.mine, ca, r.won === 'me', r.won === 'bot', true, r.value)}
          {@render fig(r.bot, cb, r.won === 'bot', r.won === 'me', false, r.value)}
        </div>
        {#if phase === 'think'}<strong class="think">{L('denkt', 'thinking')}<i>.</i><i>.</i><i>.</i></strong>
        {:else if phase === 'done'}
          <strong class="verdict" class:me={r.won === 'me'} class:foe={r.won === 'bot'}>{r.won === 'me' ? L('Punkt für dich', 'Your point') : r.won === 'bot' ? L('Punkt für den Gegner', 'Opponent scores') : L('Gleichstand', 'Tie')}{r.double && r.won ? ` · ×2 (+2)` : ''}</strong>
          <button class="btn primary go" onclick={onnext}>{d.status === 'open' ? L('Weiter', 'Next') : L('Ergebnis', 'Result')}</button>
        {:else}<strong class="think">&nbsp;</strong>{/if}
      </div>
    {:else if d.status !== 'open'}
      <div class="table zone result">
        <h2 class:win={d.status === 'won'}>{d.status === 'won' ? L('Gewonnen!', 'You win!') : L('Nicht gewonnen', 'Not this time')}</h2>
        {#if tie && d.margin}
          <p class="why">{#if d.margin[0] === d.margin[1]}{L('Gleichstand auch im Vorsprung: das gilt als Niederlage.', 'Level on lead too: that counts as a loss.')}
            {:else}{L(`Punkte gleich, entschieden nach Vorsprung ${d.margin[0]}:${d.margin[1]}.`, `Points level, decided by lead ${d.margin[0]}:${d.margin[1]}.`)}{/if}</p>
        {/if}
        {#if d.reward}
          <span class="chips">
            {#if d.reward.credits}<span class="ui-badge gold"><CardIcon name="credits" size={14} />{fmt(d.reward.credits)}</span>{/if}
            {#if d.reward.shards}<span class="ui-badge"><CardIcon name="shard" size={14} />{d.reward.shards}</span>{/if}
            {#if d.reward.pack}<span class="ui-badge gold"><CardIcon name="pack" size={14} />{packName(d.reward.pack)}</span>{/if}
          </span>
          {#if d.reward.cards?.length}<div class="loot">{#each d.reward.cards as id, i (i)}<span style="--i:{i}"><BetlyCard card={toCard(DEF[id])} width={Math.min(cw, 130)} strength={0} /></span>{/each}</div>{/if}
        {:else if d.status === 'won'}<small class="muted">{L('Schon geschafft, keine neue Belohnung.', 'Already beaten, no new reward.')}</small>{/if}
        <div class="chips">{@render actions()}</div>
      </div>
    {:else}
      {#if d.attack === 'bot' && d.bot_double}
        <div class="botdbl" role="alert"><b class="mono">×2</b><span>{L('Der Gegner doppelt: Diese Runde zählt 2 Punkte.', 'The opponent doubles: this round counts 2 points.')}</span></div>
      {/if}
      <div class="table zone">
        {#if d.attack === 'bot'}
          <small class="muted">{L('Gegner greift an mit', 'Opponent attacks with')}</small>
          <strong class="call">{d.value === 0 ? L('Kraft', 'Power') : L(`Wert ${d.value}`, `Value ${d.value}`)}</strong>
          {#if d.value}<span class="ui-badge neutral">{handNames(d.value)}</span>{/if}
          <small class="muted">{L('Wähle deine Karte.', 'Pick your card.')}</small>
        {:else if picked}
          <small class="muted">{nm(picked)}: {L('Wähle den Wert.', 'Pick the value.')}{armed ? ' ×2' : ''}</small>
          <div class="vals">
            {#each [0, 1, 2] as k (k)}
              {@const b = bonusOf(picked, d.deck, d.field)}
              <button class="val" class:x2={armed} disabled={busy} onclick={() => choose(k)}><small>{label(DEF[picked], k)}</small><b class="mono">{val(picked, k)}</b>{#if b.field + b.group > 0}<em>{values(DEF[picked])[k]} +{b.field + b.group}</em>{/if}{#if armed}<span class="x2">×2</span>{/if}</button>
            {/each}
          </div>
        {:else}
          <small class="muted">{L('Du greifst an: Karte antippen.', 'Your attack: tap a card.')}</small>
        {/if}
      </div>
      <button class="mark" class:armed disabled={!d.can_double || d.attack !== 'me'} aria-pressed={armed} onclick={() => (dbl = !dbl)}
        title={L('Nur in Runde 4 und 5, wenn du angreifst, einmal pro Duell', 'Only in round 4 and 5 when you attack, once per duel')}>
        <b class="mono">×2</b>
        <span>{d.can_double ? (armed ? L('Doppel-Marke gesetzt', 'Double mark set') : L('Doppel-Marke setzen', 'Set double mark')) : L('Doppel-Marke: nicht jetzt', 'Double mark: not now')}</span>
      </button>
      <div class="hand" style="--cw:{cw}px">
        {#each d.hand as id (id)}
          {@const c = DEF[id]}
          {@const b = bonusOf(id, d.deck, d.field)}
          <button class="pick" class:sel={picked === id} disabled={busy} aria-label={nm(id)} onclick={() => tap(id)}>
            <BetlyCard card={fin(id)} width={cw} strength={0} />
            <span class="nums">
              {#each [0, 1, 2] as k (k)}
                <span class="n" class:hl={d.attack === 'bot' && d.value === k}><small>{label(c, k)}</small><b class="mono">{val(id, k)}</b>{#if b.field + b.group > 0}<i>+{b.field + b.group}</i>{/if}</span>
              {/each}
            </span>
            <span class="bonus">
              {#if b.group}<i class="ui-badge gold">{L('Gruppe', 'Group')} +{SYNERGY}</i>{/if}
              {#if b.field}<i class="ui-badge">{L('Feld', 'Field')} +{FIELD}</i>{/if}
            </span>
          </button>
        {/each}
      </div>
    {/if}
  </div>

  {#if askLeave}
    <div class="ask" role="presentation" onclick={() => (askLeave = false)}></div>
    <div class="dlg" role="alertdialog" aria-modal="true" aria-label={L('Duell verlassen', 'Leave duel')}>
      <h3>{L('Duell verlassen?', 'Leave the duel?')}</h3>
      <p>{cup ? L('Du scheidest aus.', 'You are out of the tournament.') : L('Das Duell zählt als verloren, das Deck ruht 15 Minuten.', 'The duel counts as lost, the deck rests for 15 minutes.')}</p>
      <div class="chips">
        <button class="btn" onclick={() => (askLeave = false)}>{L('Weiterspielen', 'Keep playing')}</button>
        <button class="btn primary danger" disabled={busy} onclick={() => { askLeave = false; onleave(); }}>{L('Verlassen', 'Leave')}</button>
      </div>
    </div>
  {/if}
  {#if tut}<DuelTutorial onclose={closeTut} />{/if}
</section>

<style>
  .dt { display: block; min-width: 0; max-width: 100%; }
  .dt:fullscreen { overflow-y: auto; background: #0b0d12; }
  .dt:fullscreen .felt { border-radius: 0; min-height: 100dvh; }
  .ask { position: fixed; inset: 0; z-index: 600; background: #000a; animation: fade .2s var(--ease-snap) backwards; }
  .dlg { position: fixed; z-index: 601; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(380px, calc(100% - 24px)); display: grid; gap: 12px; padding: 20px; border-radius: 20px; background: var(--surface); color: var(--text); border: 1px solid var(--line-2); box-shadow: 0 30px 80px -20px #000d; text-align: center; animation: pop .4s var(--spring-snappy) backwards; }
  .dlg h3 { margin: 0; } .dlg p { margin: 0; color: var(--muted); }
  .dlg .chips { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
  .dlg .danger { background: #c4452f; border-color: transparent; color: #fff; }
  @keyframes fade { from { opacity: 0; } }
  @keyframes pop { from { transform: translate(-50%, -46%) scale(.96); opacity: 0; } }
  .felt { position: relative; isolation: isolate; display: flex; flex-direction: column; align-items: center; gap: 14px; padding: clamp(10px, 2.4vw, 26px); min-height: 100%; box-sizing: border-box; border-radius: 22px; overflow: hidden;
    background: radial-gradient(120% 90% at 50% 45%, #2c7a54 0%, #1d5a3d 45%, #0d2c1f 100%); box-shadow: inset 0 0 0 5px #5b3a1f, inset 0 0 0 7px #8a5e32, inset 0 0 120px 20px #000a; color: #f3f1e6; }
  .felt::before { content: ''; position: absolute; inset: 0; z-index: -1; background: repeating-linear-gradient(45deg, #ffffff06 0 2px, transparent 2px 5px); }
  .motif { position: absolute; z-index: -1; left: 50%; top: 50%; transform: translate(-50%, -50%); color: #ffffff; opacity: .07; pointer-events: none; }
  .felt :global(.muted), .felt .score small, .felt .rounds small { color: #cfe3d6; }

  .top { align-self: stretch; display: grid; justify-items: center; gap: 8px; }
  .bar { align-self: stretch; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .ttl { font-size: .85rem; color: #cfe3d6; }
  .acts { display: flex; align-items: center; gap: 6px; }
  .acts .btn { background: #0006; color: #f3f1e6; border-color: #fff4; }
  .foe-side { display: grid; justify-items: center; gap: 4px; }
  .foe-lbl { font-size: .72rem; text-transform: uppercase; letter-spacing: .08em; color: #cfe3d6; }
  .backs { display: flex; gap: 6px; min-height: 40px; padding-block: 4px; }
  .bk { display: inline-block; line-height: 0; margin-left: -22px; transform: rotate(calc((var(--i) - 2.5) * 3deg)); transition: transform .5s var(--spring-snappy); }
  .bk:first-child { margin-left: 0; }
  .mid { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px 28px; align-self: stretch; }
  .score { display: flex; align-items: center; gap: 14px; }
  .score span { display: grid; justify-items: center; line-height: 1; }
  .score b { font-size: clamp(2.4rem, 8vw, 3.2rem); font-weight: 800; letter-spacing: -.04em; text-shadow: 0 2px 10px #0008; }
  .score small { font-size: .72rem; text-transform: uppercase; letter-spacing: .08em; }
  .score .me b { color: #ffd76a; }
  .colon { font-size: 2rem; color: #cfe3d6; }

  .rounds { list-style: none; margin: 0; padding: 0; flex: 0 1 420px; min-width: min(300px, 100%); display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 6px; }
  .rounds li { position: relative; display: grid; justify-items: center; gap: 1px; padding: 5px 0 6px; border-radius: 12px; background: #0005; box-shadow: inset 0 0 0 1px #fff3; transition: background .3s var(--ease-snap), transform .4s var(--spring-snappy); }
  .rounds small { font-size: .66rem; }
  .rounds b { font-size: .82rem; color: #cfe3d6; }
  .rounds i { font-style: normal; opacity: .5; padding: 0 1px; }
  .rounds li.now { box-shadow: inset 0 0 0 2px var(--accent); transform: translateY(-2px); }
  .rounds li.me { background: color-mix(in srgb, var(--gold) 26%, #0006); box-shadow: inset 0 0 0 1px var(--gold); }
  .rounds li.me b { color: #ffd76a; }
  .rounds li.foe { background: color-mix(in srgb, #ff6b5a 24%, #0006); box-shadow: inset 0 0 0 1px #ff6b5a99; }
  .rounds li.foe b { color: #ff9a8c; }
  .rounds li.tie b { color: #fff; }
  .x2 { position: absolute; right: -3px; top: -7px; padding: 0 5px; border-radius: 999px; background: var(--accent); color: var(--accent-ink); font-size: .66rem; font-weight: 800; line-height: 1.5; animation: stamp .5s var(--spring-snappy) backwards; }
  .chips { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; }
  .felt :global(.ui-badge) { background: #0007; }
  .felt :global(.ui-badge.gold) { color: #ffd76a; }

  .zone { align-self: stretch; flex: 1 1 auto; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; min-height: clamp(150px, 24dvh, 340px); margin-inline: auto; width: min(900px, 100%); border-radius: 26px; border: 2px dashed #ffffff30; background: #0000002e; padding: 14px 10px; box-sizing: border-box; }
  .call { font-size: 2.6rem; letter-spacing: -.03em; color: #ffd76a; line-height: 1.1; }
  .vals { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; width: min(560px, 100%); }
  .val { position: relative; display: grid; justify-items: center; gap: 2px; padding: 14px 4px; border-radius: 18px; border: 1px solid var(--line-2); background: var(--surface-2); color: var(--text); font: inherit; cursor: pointer; transition: transform .25s var(--spring-snappy), border-color .2s; }
  .val.x2 { border-color: var(--accent); }
  .val small { font-size: .74rem; color: var(--muted); }
  .val b { font-size: 2rem; }
  .val em { font-style: normal; font-size: .72rem; color: var(--gold); }
  .val .x2 { top: -8px; }

  .mark { display: inline-flex; align-items: center; gap: 10px; min-height: 44px; padding: 0 16px 0 8px; border-radius: 999px; border: 1px dashed #fff5; background: #0004; color: #cfe3d6; font: inherit; font-size: .85rem; font-weight: 600; cursor: pointer; transition: transform .3s var(--spring-snappy), background .2s, color .2s; }
  .mark b { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; background: var(--bg-2); border: 1px solid var(--line-2); color: var(--muted); font-size: .85rem; }
  .mark:not(:disabled) { border-style: solid; border-color: var(--accent); color: #fff; }
  .mark:not(:disabled) b { background: var(--accent); color: var(--accent-ink); border-color: transparent; }
  .mark.armed { background: color-mix(in srgb, var(--accent) 30%, #0006); transform: scale(1.04); box-shadow: 0 0 22px -4px var(--accent); }
  .mark:disabled { cursor: default; opacity: .7; }
  .botdbl { display: flex; align-items: center; gap: 12px; padding: 10px 16px; border-radius: 16px; background: color-mix(in srgb, #ff6b5a 24%, #000b); border: 2px solid #ff6b5a; font-weight: 700; animation: stamp .6s var(--spring-snappy) backwards; }
  .botdbl b { font-size: 1.9rem; color: #ff9a8c; line-height: 1; }

  .hand { align-self: stretch; display: flex; gap: 14px; padding: 10px 6px 14px; justify-content: safe center; overflow-x: auto; scroll-snap-type: x proximity; scrollbar-width: thin; -webkit-overflow-scrolling: touch; }
    .pick { flex: 0 0 auto; width: calc(var(--cw) + 12px); scroll-snap-align: center; display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 6px 2px 8px; border: 2px solid transparent; border-radius: 16px; background: #0003; color: #f3f1e6; font: inherit; cursor: pointer; transition: transform .25s var(--spring-snappy), background .2s, border-color .2s; min-width: 0; }
  .pick.sel { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 22%, #0005); transform: translateY(-10px); }
  .pick:disabled { opacity: .6; cursor: default; }
  .pick :global(.card) { pointer-events: none; }
  .nums { width: 100%; display: grid; gap: 1px; padding-inline: 6px; box-sizing: border-box; }
  .n { display: flex; align-items: baseline; gap: 5px; padding: 1px 6px; border-radius: 6px; line-height: 1.3; }
  .n small { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: .72rem; text-align: left; }
  .n b { font-size: 1.05rem; }
  .n i { font-style: normal; font-size: .68rem; color: #ffd76a; }
  .n.hl { background: var(--accent); color: var(--accent-ink); }
  .n.hl small, .n.hl i { color: inherit; }
  .bonus { display: flex; flex-wrap: wrap; justify-content: center; gap: 3px; min-height: 18px; }
  .bonus .ui-badge { font-size: .62rem; padding: 0 6px; font-style: normal; }

  .versus { display: flex; gap: clamp(14px, 6vw, 80px); }
  figure { margin: 0; display: grid; justify-items: center; gap: 6px; animation: deal .45s var(--spring-snappy) backwards; transition: filter .3s, opacity .3s, transform .5s var(--spring-snappy); }
  figure .face { display: block; line-height: 0; animation: flip .55s var(--ease-snap) backwards; }
  figure.win { filter: drop-shadow(0 0 22px color-mix(in srgb, var(--gold) 80%, transparent)); transform: scale(1.06); }
  figure.win figcaption { color: #ffd76a; }
  figure.lose { opacity: .55; }
  figcaption { display: grid; justify-items: center; font-size: 2.2rem; font-weight: 800; min-width: 2ch; line-height: 1.1; }
  figcaption small { font-size: .72rem; font-weight: 600; color: #cfe3d6; }
  .think { height: 1.5em; color: #cfe3d6; }
  .think i { font-style: normal; animation: dot 1.2s infinite; }
  .think i:nth-child(2) { animation-delay: .2s; } .think i:nth-child(3) { animation-delay: .4s; }
  .verdict { font-size: 1.2rem; }
  .verdict.me { color: #ffd76a; } .verdict.foe { color: #ff9a8c; }
  .go { min-height: 48px; padding-inline: 28px; }

  .result { min-height: 300px; gap: 14px; text-align: center; }
  .result h2 { margin: 0; font-size: 1.8rem; }
  .result h2.win { color: #ffd76a; }
  .why { margin: 0; color: #cfe3d6; max-width: 36ch; }
  .loot { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
  .loot span { animation: flip .5s var(--ease-snap) backwards; animation-delay: calc(var(--i) * 150ms); }

  @keyframes deal { from { opacity: 0; transform: translateY(40px); } }
  @keyframes flip { from { opacity: 0; transform: rotateY(90deg) scale(.9); } }
  @keyframes stamp { from { opacity: 0; transform: scale(2); } }
  @keyframes dot { 0%, 60%, 100% { opacity: .2; } 30% { opacity: 1; } }
  @media (hover: hover) and (pointer: fine) { .val:hover, .pick:hover:not(:disabled) { transform: translateY(-4px); } }
  @media (max-width: 560px) { .felt { border-radius: 16px; gap: 10px; } .call { font-size: 2rem; } .versus { gap: 10px; } figcaption { font-size: 1.7rem; } }
  @media (prefers-reduced-motion: reduce) {
    .ask, .dlg { animation: none; }
    figure, figure .face, .x2, .botdbl, .loot span, .think i { animation: none; }
    figure, .val, .pick, .mark, .rounds li, .bk { transition: none; }
  }
</style>
