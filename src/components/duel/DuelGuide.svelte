<script lang="ts">
  // Guide chapter «Duell»: short sections, each with a small picture made of the real card parts.
  import BetlyCard from '../BetlyCard.svelte';
  import RarityMark from '../RarityMark.svelte';
  import CardIcon from '../CardIcon.svelte';
  import { ALL_CARDS } from '../../lib/cardSet1';
  import { DECK, CUP, DOUBLE_ROUNDS, DOUBLE_POINTS, REST_MINUTES, SLOTS_OPEN, SLOT_UNLOCK, SLOT_PRICE } from '../../games/duel';
  import { L, DEF, BUDGET, SYNERGY, FIELD, cost, cardFinal, finalOf, statLabel } from './rules';

  const fmt = (n: number) => n.toLocaleString('de-CH').replace(/[’']/g, ' ');
  const face = (id: string) => cardFinal(id, [], null);
  const num = (id: string, k: number) => finalOf(id, [], null)[k];
  const A = 'tank-hunter', B = 'tank-engineer', S = 'tank-plow';
  const K = 1; // value shown in the round example
  const RAR = (['common', 'uncommon', 'holo', 'ultra', 'gold'] as const).map((r) => ({ r, c: cost(ALL_CARDS.find((x) => x.rarity === r)!) }));
  const EXCL = cost(ALL_CARDS.find((x) => x.id.startsWith('ach-'))!);
  const ATK = [1, 3, 5];
  const SLOT_NEED = [SLOTS_OPEN, SLOT_UNLOCK[3], SLOT_UNLOCK[4]];
  // tie example: lead of my won rounds against the opponent's
  const ME = [5, 12, 3], OPP = [9, 6, 2];
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
</script>

<div class="dg">
  <section>
    <h4>{L('So läuft eine Runde', 'How a round works')}</h4>
    <p>{L(`Wer angreift, wählt Karte und Wert. Der Gegner antwortet mit einer Karte, die höhere Zahl gewinnt. Du greifst in den Runden ${ATK.join(', ')} an, es gibt ${DECK} Runden.`, `The attacker picks a card and a value. The other side answers with a card, the higher number wins. You attack in rounds ${ATK.join(', ')}, there are ${DECK} rounds.`)}</p>
    <div class="vis duo">
      <div class="side"><BetlyCard card={face(A)} width={78} strength={0} /><span class="hl win"><small>{statLabel(DEF[A], K)}</small><b class="mono">{num(A, K)}</b></span></div>
      <b class="vs">VS</b>
      <div class="side"><BetlyCard card={face(B)} width={78} strength={0} /><span class="hl"><small>{statLabel(DEF[B], K)}</small><b class="mono">{num(B, K)}</b></span></div>
    </div>
  </section>

  <section>
    <h4>{L('Drei Werte pro Karte', 'Three values per card')}</h4>
    <p>{L('Jede Karte hat Kraft und zwei eigene Werte. Spiel den Wert, in dem die Karte stark ist.', 'Every card has Power and two stats of its own. Play the value where the card is strong.')}</p>
    <div class="vis duo">
      <BetlyCard card={face(S)} width={78} strength={0} />
      <div class="vals">
        {#each [0, 1, 2] as k (k)}<span class:top={k === 2}><small>{statLabel(DEF[S], k)}</small><b class="mono">{num(S, k)}</b></span>{/each}
      </div>
    </div>
  </section>

  <section>
    <h4>{L('Deck und Budget', 'Deck and budget')}</h4>
    <p>{L(`Ein Deck hat ${DECK} Karten und höchstens ${BUDGET} Kosten. Eine Karte steckt in nur einem Deck.`, `A deck has ${DECK} cards and at most ${BUDGET} cost. A card can be in only one deck.`)}</p>
    <div class="vis costs" role="list">
      {#each RAR as x (x.r)}<span role="listitem"><RarityMark rarity={x.r} size={20} /><b class="mono">{x.c}</b></span>{/each}
      <span role="listitem" class="ex"><CardIcon name="album" size={18} /><small>{L('Exklusiv', 'Exclusive')}</small><b class="mono">{EXCL}</b></span>
    </div>
  </section>

  <section>
    <h4>{L('Boni', 'Bonuses')}</h4>
    <p>{L(`Drei Karten einer Gruppe im Deck geben diesen Karten +${SYNERGY}. Hat die Stufe ein Feld, bekommen alle Karten dieser Gruppe +${FIELD}, auch die des Gegners. Im Duell sind die Zahlen auf den Karten schon fertig gerechnet.`, `Three cards of one group in your deck give those cards +${SYNERGY}. If the stage has a field, all cards of that group get +${FIELD}, the opponent’s too. In a duel the numbers on the cards already include this.`)}</p>
    <div class="vis chips"><span class="ui-badge gold">{L('Gruppe', 'Group')} +{SYNERGY}</span><span class="ui-badge">{L('Feld', 'Field')} +{FIELD}</span></div>
  </section>

  <section>
    <h4>{L('Doppel-Marke', 'Double mark')}</h4>
    <p>{L(`Einmal pro Duell, nur als Angreifer in Runde ${DOUBLE_ROUNDS.join(' oder ')}: Die Runde zählt ${DOUBLE_POINTS} Punkte.`, `Once per duel, only as the attacker in round ${DOUBLE_ROUNDS.join(' or ')}: the round counts ${DOUBLE_POINTS} points.`)}</p>
    <div class="vis rounds" aria-hidden="true">
      {#each Array(DECK) as _, n (n)}<span class:dbl={DOUBLE_ROUNDS.includes(n + 1)}>{n + 1}{#if DOUBLE_ROUNDS.includes(n + 1)}<em>×{DOUBLE_POINTS}</em>{/if}</span>{/each}
    </div>
  </section>

  <section>
    <h4>{L('Gleichstand', 'Tie')}</h4>
    <p>{L('Bei gleichen Punkten gewinnt der grössere Vorsprung: Du zählst, um wie viel du deine gewonnenen Runden gewonnen hast.', 'With equal points the bigger lead wins: add up by how much you won your rounds.')}</p>
    <div class="vis tie">
      <div class:win={sum(ME) > sum(OPP)}><small>{L('Du', 'You')}</small><span class="mono">{ME.join(' + ')}</span><b class="mono">= {sum(ME)}</b></div>
      <div><small>{L('Gegner', 'Opponent')}</small><span class="mono">{OPP.join(' + ')}</span><b class="mono">= {sum(OPP)}</b></div>
    </div>
    <p class="sub">{L('Eine gedoppelte Runde zählt doppelt. Ist auch das gleich, verlierst du gegen den Bot.', 'A doubled round counts twice. If that is level too, you lose against the bot.')}</p>
  </section>

  <section>
    <h4>{L('Deck-Pause und Plätze', 'Deck rest and slots')}</h4>
    <p>{L(`Nach einem Kampagnen-Duell ruht das Deck ${REST_MINUTES} Minuten. ${SLOTS_OPEN} Plätze sind offen, Platz 3 kommt nach Stufe ${SLOT_UNLOCK[3]}, Platz 4 nach Stufe ${SLOT_UNLOCK[4]}, Platz 5 kostet ${fmt(SLOT_PRICE)} Credits (nach Platz 4).`, `After a campaign duel the deck rests ${REST_MINUTES} minutes. ${SLOTS_OPEN} slots are open, slot 3 comes after stage ${SLOT_UNLOCK[3]}, slot 4 after stage ${SLOT_UNLOCK[4]}, slot 5 costs ${fmt(SLOT_PRICE)} credits (after slot 4).`)}</p>
    <div class="vis slots" aria-hidden="true">
      {#each [1, 2, 3, 4, 5] as n (n)}<span class:open={n <= SLOTS_OPEN}><b>{n}</b><small>{n <= SLOTS_OPEN ? L('offen', 'open') : n < 5 ? L(`Stufe ${SLOT_UNLOCK[n]}`, `Stage ${SLOT_UNLOCK[n]}`) : fmt(SLOT_PRICE)}</small></span>{/each}
    </div>
  </section>

  <section>
    <h4>{L('Turniere', 'Tournaments')}</h4>
    <div class="cups">
      <div class="cup">
        <b>{L('Tagesturnier', 'Daily cup')}</b>
        <span>{L(`Du gegen 7 Bots. Startgeld ${fmt(CUP.fee)}.`, `You against 7 bots. Entry ${fmt(CUP.fee)}.`)}</span>
        <span class="prz"><span class="ui-badge gold">{L('Sieger', 'Winner')} {fmt(CUP.win)}</span><span class="ui-badge">{L('Final', 'Final')} {fmt(CUP.final)}</span><span class="ui-badge">{L('Halbfinal', 'Semi')} {fmt(CUP.semi)}</span></span>
      </div>
      <div class="cup">
        <b>{L('Spieler-Turnier', 'Player tournament')}</b>
        <span>{L('8 Plätze, Startgeld 2 000. Bots füllen auf. Start mit 8 Spielern oder nach 24 Stunden mit mindestens 2. Pro Partie hast du 24 Stunden Bedenkzeit. Der Topf geht an die Besten.', '8 seats, entry 2,000. Bots fill up. It starts with 8 players or after 24 hours with at least 2. You get 24 hours of thinking time per match. The pot goes to the best players.')}</span>
      </div>
    </div>
    <p class="gift"><CardIcon name="credits" size={16} /> {L(`Erster Turniersieg: ${fmt(10000)} Credits, ein Sammler-Pack und der Nametag «Turniersieger».`, `First tournament win: ${fmt(10000)} credits, a Collector pack and the nametag “Tournament Champion”.`)}</p>
  </section>

  <section>
    <h4>{L('Drei Tipps', 'Three tips')}</h4>
    <ol class="tips">
      <li>{L(`Heb dir eine starke Karte für Runde ${DOUBLE_ROUNDS.join(' und ')} auf.`, `Save a strong card for rounds ${DOUBLE_ROUNDS.join(' and ')}.`)}</li>
      <li>{L('Antworte mit der schwächsten Karte, die noch gewinnt.', 'Answer with the weakest card that still wins.')}</li>
      <li>{L('Ist eine Runde verloren, opfere die schwächste Karte.', 'When a round is lost anyway, sacrifice your weakest card.')}</li>
    </ol>
  </section>
</div>

<style>
  .dg { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr)); margin: 4px 0 14px; }
  section { display: grid; gap: 8px; align-content: start; min-width: 0; padding: 12px; border-radius: 14px; background: var(--surface-2); border: 1px solid var(--line); }
  section:nth-last-child(-n+2) { grid-column: 1 / -1; }
  @media (min-width: 900px) { section:nth-child(7) { grid-column: 1 / -1; } }
  h4 { margin: 0; font-size: 1rem; color: var(--text); }
  section p { margin: 0 !important; font-size: .92rem; line-height: 1.45 !important; max-width: none !important; }
  .sub { font-size: .85rem !important; }
  .vis { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 10px; padding: 10px; border-radius: 12px; background: var(--bg-2); }
  .duo { gap: 14px; }
  .side { display: grid; gap: 6px; justify-items: center; }
  .vs { color: var(--muted); font-size: .8rem; letter-spacing: .1em; }
  .hl, .vals span { display: grid; justify-items: center; padding: 4px 12px; border-radius: 10px; border: 2px solid var(--line-2); color: var(--text); }
  .hl small, .vals small { color: var(--muted); font-size: 11px; }
  .hl b, .vals b { font-size: 1.15rem; }
  .hl.win { border-color: var(--c-t, #5fd08a); }
  .vals { display: grid; gap: 6px; min-width: 120px; }
  .vals span { grid-template-columns: 1fr auto; align-items: center; gap: 12px; }
  .vals .top { border-color: var(--accent); }
  .costs span { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 999px; background: var(--surface-2); border: 1px solid var(--line-2); }
  .costs small { color: var(--muted); }
  .costs b { color: var(--text); }
  .rounds { flex-wrap: nowrap; gap: 8px; }
  .rounds > span { position: relative; flex: 0 1 36px; min-width: 0; padding: 7px 0; text-align: center; border-radius: 10px; background: var(--surface-2); border: 1px solid var(--line-2); font-weight: 800; color: var(--muted); }
  .rounds .dbl { color: var(--text); border-color: var(--accent); background: color-mix(in srgb, var(--accent) 14%, var(--surface-2)); }
  .rounds em { position: absolute; right: -5px; top: -9px; padding: 0 5px; border-radius: 99px; background: var(--accent); color: var(--accent-ink); font-style: normal; font-size: 10px; line-height: 16px; }
  .tie { display: grid; gap: 6px; }
  .tie div { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; padding: 6px 12px; border-radius: 10px; border: 2px solid var(--line-2); color: var(--text); }
  .tie small { width: 4.5em; color: var(--muted); }
  .tie span { flex: 1; color: var(--muted); }
  .tie .win { border-color: var(--c-t, #5fd08a); }
  .slots { flex-wrap: nowrap; gap: 6px; }
  .slots > span { display: grid; justify-items: center; gap: 1px; flex: 0 1 64px; min-width: 0; padding: 6px 2px; border-radius: 10px; border: 1px dashed var(--line-2); color: var(--muted); }
  .slots > span.open { border-style: solid; border-color: var(--accent); color: var(--text); }
  .slots small { font-size: 10px; text-align: center; }
  .cups { display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr)); }
  .cup { display: grid; gap: 6px; align-content: start; padding: 10px 12px; border-radius: 12px; background: var(--bg-2); font-size: .9rem; color: var(--muted); line-height: 1.4; }
  .cup b { color: var(--text); }
  .prz { display: flex; gap: 6px; flex-wrap: wrap; }
  .gift { display: flex; align-items: center; gap: 8px; color: var(--gold) !important; font-weight: 700; }
  .tips { margin: 0; padding-left: 1.3em; display: grid; gap: 4px; color: var(--muted); line-height: 1.45; font-size: .92rem; }
</style>
