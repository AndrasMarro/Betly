// Quartett-Duell: the server plays it (migrations 039, 045, 046). This is only what the page needs to show the same numbers.
import type { SetCardDef } from '../lib/cardSet1';

export const DECK = 6, SYNERGY = 6, FIELD = 10;
/** Deck budget; a card costs by rarity (common 1 … gold 5), exclusive achievement cards 5 (public.duel_cost). */
export const BUDGET = 18;
const COST = { common: 1, uncommon: 2, holo: 3, ultra: 4, gold: 5 } as const;
export const cost = (c: SetCardDef) => (c.id.startsWith('ach-') ? 5 : COST[c.rarity]);
export const deckCost = (deck: readonly SetCardDef[]) => deck.reduce((s, c) => s + cost(c), 0);
/** Double mark: only the attacker, only in these rounds, once per side; a doubled round counts this many points. */
export const DOUBLE_ROUNDS: readonly number[] = [4, 5];
export const DOUBLE_POINTS = 2;
/** Deck rest in minutes after a finished campaign duel or cup; deck slots: open at the start, unlock stage for slots 3 and 4, price of slot 5. */
export const REST_MINUTES = 15;
export const SLOTS_OPEN = 2, SLOT_UNLOCK: Readonly<Record<number, number>> = { 3: 4, 4: 8 }, SLOT_PRICE = 25000;
/** Cup: fee and prizes (winner, finalist, semi-finalist). */
export const CUP = { fee: 1000, win: 5000, final: 2000, semi: 1000 } as const;

/** Base values: power, stat 1, stat 2; cards without stats use their power for all three. */
export const values = (c: SetCardDef): [number, number, number] => [c.power, c.stats?.[0] ?? c.power, c.stats?.[1] ?? c.power];

/** Groups that give their bonus in this deck (three cards or more). */
export const synergies = (deck: readonly SetCardDef[]) => [...new Set(deck.map((c) => c.group))].filter((g) => deck.filter((c) => c.group === g).length >= 3);

/** What a card counts for value k (without the trump), as in public.duel_value. */
export const total = (c: SetCardDef, k: number, deck: readonly SetCardDef[], field: string | null) =>
  values(c)[k] + (synergies(deck).includes(c.group) ? SYNERGY : 0) + (c.group === field ? FIELD : 0);

/** Tie on points: the larger sum of margins (a − b) of the rounds won decides, a doubled round counts twice; equal again = null (loss against the bot, refund between friends). */
export const tiebreak = (margin: readonly [number, number]): 'me' | 'them' | null => (margin[0] > margin[1] ? 'me' : margin[1] > margin[0] ? 'them' : null);

/** A round's points and margin: the winner's gap, doubled when the round was doubled. */
export const roundScore = (a: number, b: number, doubled: boolean) => ({ points: doubled ? DOUBLE_POINTS : 1, margin: Math.abs(a - b) * (doubled ? DOUBLE_POINTS : 1) });
