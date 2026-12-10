<script lang="ts">
  // Four-step intro for the first duel with a small practice round on real cards. Nothing here blocks: wrong picks get a hint, Next and Skip always work.
  import BetlyCard from '../BetlyCard.svelte';
  import { DOUBLE_ROUNDS, DOUBLE_POINTS, DECK } from '../../games/duel';
  import { L, DEF, cardFinal, finalOf, statLabel } from './rules';

  let { onclose }: { onclose: () => void } = $props();

  const MINE = ['tank-hunter', 'tank-plow', 'tank-shadow'];
  const FOE2 = 'tank-engineer'; // step 2: you attack, this card answers
  const FOE3 = 'tank-arrow'; // step 3: this card attacks with value K3
  const K3 = 1;
  const num = (id: string, k: number) => finalOf(id, [], null)[k];
  const face = (id: string) => cardFinal(id, [], null);
  const nm = (id: string) => L(DEF[id].name[0], DEF[id].name[1]);
  const lab = (id: string, k: number) => statLabel(DEF[id], k);

  const TOTAL = 4;
  let i = $state(0);
  let sel = $state<string | null>(null); // step 1: tapped card, used again in step 2
  let k2 = $state<number | null>(null); // step 2: chosen value
  let c3 = $state<string | null>(null); // step 3: chosen card
  const me2 = $derived(sel ?? MINE[0]);
  const win2 = $derived(k2 !== null && num(me2, k2) > num(FOE2, k2));
  const win3 = $derived(c3 !== null && num(c3, K3) > num(FOE3, K3));
  const last = $derived(i === TOTAL - 1);

  let box: HTMLElement | undefined;
  // move focus to the first control of the new step (the primary button on the last one)
  $effect(() => { i; queueMicrotask(() => box?.querySelector<HTMLElement>('[data-first]')?.focus()); });
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape') onclose(); }} />

<div class="back" role="presentation">
  <div class="box" role="dialog" aria-modal="true" aria-label={L('So geht das Duell', 'How the duel works')} bind:this={box}>
    {#key i}
      <div class="step">
        {#if i === 0}
          <h2>{L('Tippe eine Karte an', 'Tap a card')}</h2>
          <p>{L('Jede Karte hat drei Werte. Wer angreift, wählt Karte und Wert.', 'Every card has three values. The attacker picks a card and a value.')}</p>
          <div class="hand">
            {#each MINE as id, n (id)}
              <button class="pick" class:sel={sel === id} data-first={n === 0 ? '' : undefined} aria-pressed={sel === id} aria-label={nm(id)} onclick={() => (sel = id)}>
                <BetlyCard card={face(id)} width={84} strength={0} />
                <span class="nums">{#each [0, 1, 2] as k (k)}<span><small>{lab(id, k)}</small><b class="mono">{num(id, k)}</b></span>{/each}</span>
              </button>
            {/each}
          </div>
          <p class="note" aria-live="polite" class:ok={sel}>{sel ? L(`Gut, ${nm(sel)} ist deine Karte. Unten stehen ihre drei Werte.`, `Nice, ${nm(sel)} is your card. Its three values are below.`) : L('Tipp auf eine der drei Karten.', 'Tap one of the three cards.')}</p>

        {:else if i === 1}
          <h2>{L('Wähle den stärkeren Wert', 'Pick the stronger value')}</h2>
          <p>{L('Du greifst an. Die höhere Zahl gewinnt. Welcher deiner Werte schlägt den Gegner?', 'You attack. The higher number wins. Which of your values beats the opponent?')}</p>
          <div class="duo">
            <BetlyCard card={face(me2)} width={84} strength={0} />
            <b class="vs">VS</b>
            <BetlyCard card={face(FOE2)} width={84} strength={0} />
          </div>
          <div class="rows">
            {#each [0, 1, 2] as k (k)}
              {@const w = num(me2, k) > num(FOE2, k)}
              <div class="row" class:won={k2 === k && w} class:lost={k2 === k && !w}>
                <button class="val" class:sel={k2 === k} data-first={k === 0 ? '' : undefined} aria-pressed={k2 === k} onclick={() => (k2 = k)}>
                  <span>{lab(me2, k)}</span><b class="mono">{num(me2, k)}</b>
                </button>
                <span class="vsm" aria-hidden="true">vs</span>
                <span class="foe mono" class:show={k2 !== null}>{num(FOE2, k)}</span>
              </div>
            {/each}
          </div>
          <p class="note" aria-live="polite" class:ok={k2 !== null && win2}>
            {#if k2 === null}{L('Tipp auf einen Wert.', 'Tap a value.')}
            {:else if win2}{L(`${lab(me2, k2)}: ${num(me2, k2)} gegen ${num(FOE2, k2)}. Gewonnen, die Runde ist dein.`, `${lab(me2, k2)}: ${num(me2, k2)} against ${num(FOE2, k2)}. Won, the round is yours.`)}
            {:else}{L(`${num(me2, k2)} gegen ${num(FOE2, k2)} reicht nicht. Probier einen anderen Wert.`, `${num(me2, k2)} against ${num(FOE2, k2)} is not enough. Try another value.`)}{/if}
          </p>

        {:else if i === 2}
          <h2>{L('Jetzt greift der Gegner an', 'Now the opponent attacks')}</h2>
          <p>{L(`Er spielt ${lab(FOE3, K3)} mit ${num(FOE3, K3)}. Antworte mit einer Karte, deren ${lab(FOE3, K3)} höher ist.`, `It plays ${lab(FOE3, K3)} at ${num(FOE3, K3)}. Answer with a card whose ${lab(FOE3, K3)} is higher.`)}</p>
          <div class="duo">
            <BetlyCard card={face(FOE3)} width={84} strength={0} />
            <span class="atk"><small>{lab(FOE3, K3)}</small><b class="mono">{num(FOE3, K3)}</b></span>
          </div>
          <div class="hand">
            {#each MINE as id, n (id)}
              <button class="pick" class:sel={c3 === id} class:won={c3 === id && win3} class:lost={c3 === id && !win3} data-first={n === 0 ? '' : undefined} aria-pressed={c3 === id} aria-label={nm(id)} onclick={() => (c3 = id)}>
                <BetlyCard card={face(id)} width={84} strength={0} />
                <span class="nums one"><span><small>{lab(id, K3)}</small><b class="mono">{num(id, K3)}</b></span></span>
              </button>
            {/each}
          </div>
          <p class="note" aria-live="polite" class:ok={c3 !== null && win3}>
            {#if c3 === null}{L('Tipp auf die Karte, die gewinnt.', 'Tap the card that wins.')}
            {:else if win3}{L(`${num(c3, K3)} gegen ${num(FOE3, K3)}: Gewonnen.`, `${num(c3, K3)} against ${num(FOE3, K3)}: Won.`)}
            {:else}{L(`${num(c3, K3)} gegen ${num(FOE3, K3)} verliert. Schau auf die Zahl unter der Karte.`, `${num(c3, K3)} against ${num(FOE3, K3)} loses. Look at the number under the card.`)}{/if}
          </p>

        {:else}
          <h2>{L('Die Doppel-Marke', 'The double mark')}</h2>
          <p>{L(`Einmal pro Duell, nur als Angreifer in Runde ${DOUBLE_ROUNDS.join(' oder ')}: Die Runde zählt ${DOUBLE_POINTS} Punkte.`, `Once per duel, only as the attacker in round ${DOUBLE_ROUNDS.join(' or ')}: the round counts ${DOUBLE_POINTS} points.`)}</p>
          <div class="rounds" aria-hidden="true">
            {#each Array(DECK) as _, n (n)}<span class:dbl={DOUBLE_ROUNDS.includes(n + 1)}>{n + 1}{#if DOUBLE_ROUNDS.includes(n + 1)}<em>×{DOUBLE_POINTS}</em>{/if}</span>{/each}
          </div>
          <p class="note">{L('Zahlen auf den Karten sind schon mit allen Boni gerechnet. Viel Glück!', 'Numbers on the cards already include all bonuses. Good luck!')}</p>
        {/if}
      </div>
    {/key}
    <div class="dots" aria-hidden="true">{#each Array(TOTAL) as _, k (k)}<i class:on={k === i}></i>{/each}</div>
    <div class="acts">
      <button class="btn sm ghost" onclick={onclose}>{L('Überspringen', 'Skip')}</button>
      <button class="btn primary" data-first={last ? '' : undefined} onclick={() => (last ? onclose() : i++)}>{last ? L('Los geht’s', 'Let’s go') : L('Weiter', 'Next')} <small class="mono">{i + 1}/{TOTAL}</small></button>
    </div>
  </div>
</div>

<style>
  .back { position: fixed; inset: 0; z-index: 95; display: grid; place-items: center; padding: 12px; background: #000b; animation: fade .3s var(--ease-snap) backwards; }
  .box { width: min(460px, 100%); max-height: 100%; overflow-y: auto; display: grid; gap: 14px; padding: 20px 16px 16px; border-radius: 22px; background: var(--surface); border: 1px solid var(--line-2); animation: pop .5s var(--spring-snappy) backwards; }
  .step { display: grid; gap: 10px; justify-items: center; text-align: center; animation: slide .45s var(--spring-smooth) backwards; min-width: 0; }
  h2 { margin: 0; font-size: 1.2rem; }
  p { margin: 0; color: var(--muted); line-height: 1.45; font-size: .93rem; max-width: 40ch; }
  .note { min-height: 2.9em; color: var(--text); font-weight: 600; font-size: .9rem; }
  .note.ok { color: var(--c-t, #5fd08a); }

  .hand { display: grid; grid-template-columns: repeat(3, 100px); gap: 8px; justify-content: center; }
  .pick { display: grid; gap: 6px; justify-items: center; padding: 6px 4px 8px; border-radius: 14px; border: 2px solid transparent; background: var(--surface-2); color: var(--text); font: inherit; cursor: pointer; transition: transform .2s var(--ease-snap), border-color .2s; }
  .pick:active { transform: scale(.96); }
  .pick.sel { border-color: var(--accent); }
  .pick.won { border-color: var(--c-t, #5fd08a); }
  .pick.lost { border-color: #ff9d6b; }
  .nums { display: grid; gap: 2px; width: 100%; }
  .nums span { display: flex; justify-content: space-between; gap: 4px; font-size: 11px; line-height: 1.3; }
  .nums small { color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .nums.one span { flex-direction: column; align-items: center; gap: 0; font-size: 13px; }

  .duo { display: flex; align-items: center; justify-content: center; gap: 16px; }
  .vs { color: var(--muted); font-size: .85rem; letter-spacing: .1em; }
  .atk { display: grid; justify-items: center; gap: 2px; padding: 10px 16px; border-radius: 14px; background: var(--surface-2); border: 2px solid var(--accent); }
  .atk small { color: var(--muted); font-size: 12px; }
  .atk b { font-size: 1.8rem; }

  .rows { display: grid; gap: 6px; width: min(100%, 340px); }
  .row { display: grid; grid-template-columns: 1fr auto 44px; align-items: center; gap: 8px; }
  .val { display: flex; justify-content: space-between; align-items: center; gap: 8px; min-height: 44px; padding: 0 14px; border-radius: 12px; border: 2px solid var(--line-2); background: var(--surface-2); color: var(--text); font: inherit; font-weight: 700; cursor: pointer; transition: transform .2s var(--ease-snap), border-color .2s; }
  .val:active { transform: scale(.97); }
  .val.sel { border-color: var(--accent); }
  .row.won .val { border-color: var(--c-t, #5fd08a); }
  .row.lost .val { border-color: #ff9d6b; }
  .val b { font-size: 1.1rem; }
  .vsm { color: var(--muted); font-size: .8rem; }
  .foe { text-align: center; padding: 8px 0; border-radius: 10px; background: var(--bg-2); color: var(--muted); font-weight: 700; opacity: .55; }
  .foe.show { opacity: 1; color: var(--text); }

  .rounds { display: flex; gap: 6px; }
  .rounds span { position: relative; width: 38px; padding: 8px 0; border-radius: 10px; background: var(--surface-2); border: 1px solid var(--line-2); font-weight: 800; color: var(--muted); }
  .rounds .dbl { color: var(--text); border-color: var(--accent); background: color-mix(in srgb, var(--accent) 14%, var(--surface-2)); }
  .rounds em { position: absolute; right: -5px; top: -9px; padding: 0 5px; border-radius: 99px; background: var(--accent); color: var(--accent-ink); font-style: normal; font-size: 10px; line-height: 16px; }

  .dots { display: flex; justify-content: center; gap: 8px; }
  .dots i { width: 8px; height: 8px; border-radius: 50%; background: var(--line-2); transition: background .2s, transform .3s var(--spring-snappy); }
  .dots i.on { background: var(--accent); transform: scale(1.35); }
  .acts { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .pick:focus-visible, .val:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  @media (max-width: 400px) { .hand { grid-template-columns: repeat(3, 76px); gap: 6px; } .hand :global(.card) { width: 68px !important; } }
  @keyframes fade { from { opacity: 0; } }
  @keyframes pop { from { opacity: 0; transform: scale(.94) translateY(12px); } }
  @keyframes slide { from { opacity: 0; transform: translateX(24px); } }
  @media (prefers-reduced-motion: reduce) { .back, .box, .step { animation: none; } .dots i, .pick, .val { transition: none; } }
</style>
