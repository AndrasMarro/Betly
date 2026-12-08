// Quartett-Duell: the server plays it (migration 039). This is only what the page needs to show the same numbers.
import type { SetCardDef } from '../lib/cardSet1';

export const DECK = 6, SYNERGY = 6, FIELD = 10, TRUMP = 15;

/** Base values: power, stat 1, stat 2; cards without stats use their power for all three. */
export const values = (c: SetCardDef): [number, number, number] => [c.power, c.stats?.[0] ?? c.power, c.stats?.[1] ?? c.power];

/** Groups that give their bonus in this deck (three cards or more). */
export const synergies = (deck: readonly SetCardDef[]) => [...new Set(deck.map((c) => c.group))].filter((g) => deck.filter((c) => c.group === g).length >= 3);

/** What a card counts for value k (without the trump), as in public.duel_value. */
export const total = (c: SetCardDef, k: number, deck: readonly SetCardDef[], field: string | null) =>
  values(c)[k] + (synergies(deck).includes(c.group) ? SYNERGY : 0) + (c.group === field ? FIELD : 0);
