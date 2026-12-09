<script lang="ts">
  // Three-step intro for the first duel; the page remembers that it was shown.
  import CardIcon, { type IconName } from '../CardIcon.svelte';
  import { DECK, FIELD, SYNERGY } from '../../games/duel';
  import { L } from './rules';

  let { onclose }: { onclose: () => void } = $props();
  const steps: { icon: IconName; h: [string, string]; p: [string, string] }[] = [
    { icon: 'duel', h: ['Angriff und Wert', 'Attack and value'],
      p: [`Wer angreift, wählt eine Karte und einen ihrer drei Werte. Der Gegner kontert mit einer Karte, die höhere Zahl gewinnt die Runde. Du greifst in den ungeraden Runden an, der Gegner in den geraden. Es gibt ${DECK} Runden.`,
          `The attacker picks a card and one of its three values. The other side answers with a card, the higher number wins the round. You attack in odd rounds, the opponent in even ones. There are ${DECK} rounds.`] },
    { icon: 'spark', h: ['Doppel-Marke', 'Double mark'],
      p: ['Einmal pro Duell, nur in Runde 4 oder 5 und nur als Angreifer: Die Runde zählt 2 Punkte. Doppelt der Gegner, siehst du es sofort als ×2.',
          'Once per duel, only in round 4 or 5 and only as the attacker: the round counts 2 points. If the opponent doubles, you see it at once as ×2.'] },
    { icon: 'check', h: ['Zahlen und Gleichstand', 'Numbers and ties'],
      p: [`Auf jeder Karte steht die endgültige Zahl, Boni schon eingerechnet (Gruppe +${SYNERGY}, Feld +${FIELD}). Steht es nach Punkten gleich, gewinnt, wer den grösseren Vorsprung seiner gewonnenen Runden hat.`,
          `Every card shows its final number with bonuses included (group +${SYNERGY}, field +${FIELD}). If points are level, the bigger lead over your won rounds decides.`] },
  ];
  let i = $state(0);
  const last = $derived(i === steps.length - 1);
  let btn: HTMLButtonElement | undefined;
  $effect(() => { i; btn?.focus(); });
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape') onclose(); }} />

<div class="back" role="presentation">
  <div class="box" role="dialog" aria-modal="true" aria-label={L('So geht das Duell', 'How the duel works')}>
    {#key i}
      <div class="step">
        <span class="ic"><CardIcon name={steps[i].icon} size={34} /></span>
        <h2>{L(...steps[i].h)}</h2>
        <p>{L(...steps[i].p)}</p>
      </div>
    {/key}
    <div class="dots" aria-hidden="true">{#each steps as _, k (k)}<i class:on={k === i}></i>{/each}</div>
    <div class="acts">
      <button class="btn sm ghost" onclick={onclose}>{L('Überspringen', 'Skip')}</button>
      <button class="btn primary" bind:this={btn} onclick={() => (last ? onclose() : i++)}>{last ? L('Los geht’s', 'Let’s go') : L('Weiter', 'Next')} <small class="mono">{i + 1}/{steps.length}</small></button>
    </div>
  </div>
</div>

<style>
  .back { position: fixed; inset: 0; z-index: 95; display: grid; place-items: center; padding: 16px; background: #000b; animation: fade .3s var(--ease-snap) backwards; }
  .box { width: min(420px, 100%); display: grid; gap: 16px; padding: 22px 20px 18px; border-radius: 22px; background: var(--surface); border: 1px solid var(--line-2); animation: pop .5s var(--spring-snappy) backwards; }
  .step { display: grid; gap: 10px; justify-items: center; text-align: center; animation: slide .45s var(--spring-smooth) backwards; }
  .ic { display: grid; place-items: center; width: 64px; height: 64px; border-radius: 50%; background: color-mix(in srgb, var(--accent) 16%, transparent); color: var(--accent); border: 2px solid var(--accent); }
  h2 { margin: 0; font-size: 1.2rem; }
  p { margin: 0; color: var(--muted); line-height: 1.5; font-size: .95rem; }
  .dots { display: flex; justify-content: center; gap: 8px; }
  .dots i { width: 8px; height: 8px; border-radius: 50%; background: var(--line-2); transition: background .2s, transform .3s var(--spring-snappy); }
  .dots i.on { background: var(--accent); transform: scale(1.35); }
  .acts { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  @keyframes fade { from { opacity: 0; } }
  @keyframes pop { from { opacity: 0; transform: scale(.94) translateY(12px); } }
  @keyframes slide { from { opacity: 0; transform: translateX(24px); } }
  @media (prefers-reduced-motion: reduce) { .back, .box, .step { animation: none; } .dots i { transition: none; } }
</style>
