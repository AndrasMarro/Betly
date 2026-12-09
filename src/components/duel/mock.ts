// DEV ONLY: made-up server for `#/duel?mock` (and `?mock=cup` for a tournament under way). Only loaded through a
// import.meta.env.DEV branch in rules.ts, so it is not part of the production build.
import { ALL_CARDS } from '../../lib/cardSet1';
import { collection } from '../../lib/cards.svelte';
import { wallet } from '../../lib/state.svelte';
import { total } from '../../games/duel';
import { BUDGET, DEF, deckCost, type Cup, type CupEntry, type Duel, type State } from './rules';

const S1 = ALL_CARDS.filter((c) => !c.id.startsWith('ach-'));
const ids = (from: number) => Array.from({ length: 6 }, (_, i) => S1[(from + i * 7) % S1.length].id);
S1.slice(0, 50).forEach((c) => (collection.qty[c.id] = 1));
collection.loaded = true;
wallet.balance = 20000;

const FIELDS = ['tank', 'arcade', 'slot', 'derby', 'cards', 'doodle'] as const;
const NAMES = ['Rost', 'Funke', 'Walze', 'Hufschlag', 'Mischer', 'Kleckser', 'Kettenfuchs', 'Joystick', 'Jackpot', 'Zielgerade', 'Falschspieler', 'Meister'];
const st: State = {
  decks: [
    { slot: 1, name: 'Starter', cards: ids(0), cost: 0, rest_until: null },
    { slot: 2, name: 'Ruhend', cards: ids(3), cost: 0, rest_until: new Date(Date.now() + 12 * 60000 + 34000).toISOString() },
  ],
  slots: { open: 2, unlock: { '3': 4, '4': 8 }, price: 25000, bought: false },
  budget: BUDGET,
  cleared: [1, 2, 3, 4, 5],
  loan: ids(11),
  duel: null,
  stages: NAMES.map((n, i) => ({
    n: i + 1, name_de: `${n}`, name_en: `${n}`, field: i % 4 === 3 ? FIELDS[(i + 2) % 6] : FIELDS[i % 6], skill: 40 + i * 4, edge: i < 8 ? 0 : i === 8 ? 0 : i === 10 ? 3 : i === 11 ? 5 : 1,
    bot: ids(20 + i * 3), credits: 200 + i * 150, shards: i % 2 ? 10 : 0, pack: (i + 1) % 4 === 0 ? 'basis' : null,
  })),
};
st.decks.forEach((d) => (d.cost = deckCost(d.cards)));
let bot: string[] = [];
let used = { me: false, bot: false };
let cup: Cup = { day: '2026-12-09', fee: 1000, prizes: { win: 5000, final: 2000, semi: 1000 }, entry: null };
const NM = ['Du', 'Nina', 'Bruno', 'Ayla', 'Kasimir', 'Lotta', 'Moe', 'Pia'];
const entry = (round: number, results: number[][], status: CupEntry['status'] = 'playing', prize = 0): CupEntry => ({
  slot: 1, round, status, prize, results, bracket: NM.map((name, i) => ({ name: i === 2 ? 'Du' : name === 'Du' ? 'Ole' : name, me: i === 2, cost: 12 + ((i * 5) % 7) })),
});
if (/mock=cup/.test(location.hash)) cup.entry = entry(2, [[0, 2, 4, 7]]);

const pts = (g: string | null, deck: string[], id: string, k: number) => total(DEF[id], k, deck.map((x) => DEF[x]), g as never);

function bump(d: Duel): Duel {
  // the bot attacks in even rounds; it doubles in round 4 when its value is 70 or more
  d.value = null; d.bot_double = false; d.can_double = false;
  if (d.round <= 6 && d.round % 2 === 0) {
    const k = d.round % 3, best = Math.max(...bot.map((b) => pts(d.field, bot, b, k))) + d.edge;
    d.attack = 'bot'; d.value = k; d.bot_double = d.round === 4 && best >= 70 && !used.bot;
  } else { d.attack = 'me'; d.can_double = (d.round === 4 || d.round === 5) && !used.me; }
  return d;
}

export async function mockRpc(fn: string, a: any = {}): Promise<unknown> {
  await new Promise((r) => setTimeout(r, 120));
  const d = st.duel;
  switch (fn) {
    case 'duel_state': return structuredClone(st);
    case 'cup_state': return structuredClone(cup);
    case 'duel_save_deck': {
      if (deckCost(a.p_cards) > BUDGET) throw new Error('budget');
      if (st.decks.some((x) => x.slot !== a.p_slot && x.cards.some((c: string) => a.p_cards.includes(c)))) throw new Error('used');
      st.decks = st.decks.filter((x) => x.slot !== a.p_slot);
      if (a.p_cards.length) st.decks.push({ slot: a.p_slot, name: a.p_name, cards: a.p_cards, cost: deckCost(a.p_cards), rest_until: null });
      return true;
    }
    case 'duel_buy_slot': if (!st.cleared.includes(8)) throw new Error('locked'); st.slots!.bought = true; wallet.balance -= 25000; return { open: 3, balance: wallet.balance };
    case 'duel_start': case 'cup_next': {
      const s = st.stages.find((x) => x.n === (fn === 'cup_next' ? 4 : a.p_stage))!;
      const mine = fn === 'cup_next' ? st.decks[0] : st.decks.find((x) => x.slot === a.p_slot);
      const deck = mine?.cards ?? st.loan;
      bot = s.bot ?? ids(1); used = { me: false, bot: false };
      st.duel = bump({ kind: fn === 'cup_next' ? 'cup' : 'campaign', stage: s.n, field: s.field, edge: s.edge, loan: !mine, deck, hand: [...deck], round: 1, attack: 'me', value: null, score: [0, 0], margin: [0, 0], status: 'open', last: null, reward: null });
      return structuredClone(st.duel);
    }
    case 'duel_leave': {
      if (!d || d.status !== 'open') throw new Error('duel');
      d.status = 'lost'; d.reward = null;
      if (d.kind === 'cup' && cup.entry) cup.entry = entry(cup.entry.round, cup.entry.results, 'out', 0);
      else st.decks[0].rest_until = new Date(Date.now() + 15 * 60000).toISOString();
      const out = structuredClone(st); st.duel = null; return out;
    }
    case 'duel_play': {
      if (!d) throw new Error('duel');
      const dbl = !!a.p_double && d.can_double;
      const k = d.attack === 'bot' ? d.value! : a.p_value;
      const bi = Math.floor(Math.random() * bot.length), bc = bot[bi];
      const x = pts(d.field, d.deck, a.p_card, k), y = pts(d.field, bot, bc, k) + d.edge;
      const botDbl = d.attack === 'bot' && d.bot_double, m = dbl || botDbl ? 2 : 1;
      if (dbl) used.me = true; if (botDbl) used.bot = true;
      const won = x > y ? 'me' : y > x ? 'bot' : null;
      if (won === 'me') { d.score[0] += m; d.margin![0] += (x - y) * m; } else if (won) { d.score[1] += m; d.margin![1] += (y - x) * m; }
      d.last = { mine: a.p_card, bot: bc, value: k, a: x, b: y, won, double: dbl || botDbl };
      d.hand = d.hand.filter((c) => c !== a.p_card); bot.splice(bi, 1); d.round++;
      if (d.round > 6) {
        const [s0, s1] = d.score, [m0, m1] = d.margin!;
        d.status = s0 > s1 || (s0 === s1 && m0 > m1) ? 'won' : 'lost';
        d.reward = d.status === 'won' ? { credits: 400, shards: 10, pack: null, cards: [S1[3].id] } : null;
        if (d.kind === 'cup' && cup.entry) cup.entry = d.status === 'won' ? entry(3, [[0, 2, 4, 7], [2, 4], [2]], 'won', 5000) : entry(2, [[0, 2, 4, 7], [0, 4]], 'out', 1000);
      } else bump(d);
      return structuredClone(d);
    }
    case 'cup_enter': cup.entry = entry(1, []); wallet.balance -= 1000; return structuredClone(cup);
  }
  throw new Error('Could not find the function ' + fn);
}
