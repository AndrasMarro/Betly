// Duell 2.0, shared by the duel page and its parts: types of the server state, the deck budget and the RPC call.
import { ALL_CARDS, STAT_LABELS, type CardGroup, type SetCardDef } from '../../lib/cardSet1';
import { sb } from '../../lib/account.svelte';
import { say } from '../../lib/ranks.svelte';
import { settings } from '../../lib/state.svelte';
import { toCard } from '../../lib/cards.svelte';
import type { CardData } from '../BetlyCard.svelte';

export const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
export const fmt = (n: number) => n.toLocaleString('de-CH');
export const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
export const DEF: Record<string, SetCardDef> = Object.fromEntries(ALL_CARDS.map((c) => [c.id, c]));

// Budget and card cost come from the shared rules (same as the server, migration 045).
import { BUDGET, cost, total, values, FIELD, SYNERGY, synergies } from '../../games/duel';
export { BUDGET, cost };
export const deckCost = (ids: readonly string[]) => ids.reduce((s, id) => s + (DEF[id] ? cost(DEF[id]) : 0), 0);

/** Final value k of a card in a deck on a field (power, stat 1, stat 2), as the server counts it. */
export const finalOf = (id: string, deck: readonly string[], field: CardGroup | null) => ([0, 1, 2] as const).map((k) => total(DEF[id], k, deck.map((x) => DEF[x]), field)) as [number, number, number];
/** Bonus a card gets in this deck/field (same on all three values): group +SYNERGY and field +FIELD. */
export const bonusOf = (id: string, deck: readonly string[], field: CardGroup | null) => {
  const g = DEF[id].group;
  return { group: synergies(deck.map((x) => DEF[x])).includes(g) ? SYNERGY : 0, field: g === field ? FIELD : 0 };
};
/** The card as the duel counts it: the printed numbers are replaced by the final values, so the card never shows a stale base value. */
export const cardFinal = (id: string, deck: readonly string[], field: CardGroup | null): CardData => {
  const c = toCard(DEF[id]), f = finalOf(id, deck, field);
  return { ...c, power: f[0], stats: c.stats.map((s, i) => [s[0], s[1], f[i + 1]] as [string, string, number]) };
};
export { values, FIELD, SYNERGY };
/** Name of value k on a card, as printed on it: Power, then the two stats of its group. */
export const statLabel = (c: SetCardDef, k: number) => (k > 0 && STAT_LABELS[c.group] ? L(...STAT_LABELS[c.group]![k - 1]) : L('Kraft', 'Power'));

export type Stage = {
  n: number; name_de: string; name_en: string; field: CardGroup | null; skill?: number; edge: number;
  bot?: string[] | null; credits: number; shards: number; pack: string | null;
};
export type Deck = { slot: number; name: string; cards: string[]; cost?: number; rest_until?: string | null };
export type Last = { mine: string; bot: string; value: number; a: number; b: number; won: 'me' | 'bot' | null; double?: boolean };
export type Reward = { credits: number; shards: number; pack: string | null; cards?: string[] | null };
export type Duel = {
  kind?: 'campaign' | 'cup'; stage: number; field: CardGroup | null; edge: number; loan: boolean; deck: string[]; hand: string[];
  round: number; attack: 'me' | 'bot'; value: number | null; bot_double?: boolean; can_double?: boolean;
  score: [number, number]; margin?: [number, number]; status: 'open' | 'won' | 'lost'; last: Last | null; reward: Reward | null;
};
export type Slots = { open: number; unlock: Record<string, number>; price: number; bought: boolean };
export type State = { decks: Deck[]; slots?: Slots; budget?: number; cleared: number[]; stages: Stage[]; loan: string[]; duel: Duel | null };
export type CupEntry = {
  slot: number; round: number; status: 'playing' | 'out' | 'won'; prize?: number;
  bracket: Seat[]; results: (number | null)[][]; first_win?: FirstWin | null;
};
export type Seat = { name: string; me: boolean; cost: number; bot?: boolean };
/** Special prize of the first tournament win: credits, a pack, the nametag `title-cup-champion`. */
export type CupFirst = { credits: number; pack: string; title: string; got: boolean };
export type FirstWin = { credits: number; pack: string; cards: string[]; title: string };
export type Cup = { day: string; fee: number; prizes: { win: number; final: number; semi: number }; first?: CupFirst | null; entry: CupEntry | null };
/** Player tournament (migration 054): 8 seats, bots fill up. Seats are empty while gathering. */
export type PCup = {
  id: string; status: 'gather' | 'playing' | 'done'; n: number; pot: number; starts_at: string | null; round: number;
  seats: Seat[]; results: (number | null)[][]; out: number | null; champion: boolean;
  match: null | { round: number; kind: 'bot' | 'player'; duel: string | null; opp: string; deadline: string | null; turn: 'me' | 'opp' | null };
  prize: number; paid: boolean; first_win: FirstWin | null;
};
export type PCState = {
  fee: number; wait_hours: number; clock_hours: number; weights: { win: number; final: number; semi: number };
  lobby: { n: number; names: string[]; starts_at: string | null }; mine: PCup | null;
};

export const SLOTS_DEFAULT: Slots = { open: 2, unlock: { '3': 4, '4': 8 }, price: 25000, bought: false };

const WHY: Record<string, [string, string]> = {
  login: ['Bitte zuerst anmelden.', 'Please sign in first.'],
  deck: ['Dieses Deck geht nicht (6 verschiedene eigene Karten).', 'This deck does not work (6 different cards you own).'],
  budget: ['Das Deck ist über dem Budget.', 'The deck is over budget.'],
  slot: ['Dieser Deck-Platz ist nicht offen.', 'That deck slot is not open.'],
  rest: ['Dieses Deck ruht noch.', 'That deck is still resting.'],
  locked: ['Noch gesperrt: erst die Stufe davor schaffen bzw. Platz 4 freischalten.', 'Still locked: beat the previous stage first, or unlock slot 4.'],
  used: ['Eine dieser Karten steckt schon in einem anderen Deck.', 'One of these cards is already in another deck.'],
  stage: ['Diese Stufe gibt es nicht.', 'That stage does not exist.'],
  duel: ['Dieses Duell läuft nicht mehr, oder ein anderes läuft schon.', 'That duel is not running, or another one already is.'],
  card: ['Diese Karte ist nicht auf der Hand.', 'That card is not in your hand.'],
  value: ['Ungültiger Wert.', 'Invalid value.'],
  double: ['Doppeln ist jetzt nicht erlaubt.', 'Doubling is not allowed now.'],
  funds: ['Zu wenig Credits.', 'Not enough credits.'],
  done: ['Das ist schon erledigt.', 'That is already done.'],
  account: ['Für Turniere braucht es ein älteres, angemeldetes Konto (kein Gast).', 'Tournaments need an older, signed-in account (no guest).'],
  prize: ['Der Preis ist schon abgeholt.', 'The prize was already collected.'],
};
/** Dev only (never true in a production build): `#/duel?mock` runs the page on made-up data. */
export const isMock = () => import.meta.env.DEV && /[?&]mock\b/.test(location.hash);

/** Call an RPC; on failure show a short note and return undefined (the new RPCs may not be live yet). */
export async function rpc<T>(fn: string, args?: object): Promise<T | undefined> {
  try {
    if (import.meta.env.DEV && isMock()) return (await (await import('./mock')).mockRpc(fn, args)) as T;
    const { data, error } = await (await sb()).rpc(fn, args);
    if (error) throw error;
    return (data ?? null) as T;
  } catch (e) {
    const m = (e as { message?: string })?.message ?? '';
    say(WHY[m] ? L(...WHY[m]) : /Could not find|schema cache|PGRST202/.test(m) ? L('Duell 2.0 ist auf dem Server noch nicht bereit.', 'Duel 2.0 is not ready on the server yet.') : L('Verbindung zum Server fehlgeschlagen.', 'Could not reach the server.'));
    return undefined;
  }
}
