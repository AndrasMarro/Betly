// Energy holds 4, tokens 3 (migration 043). What does not fit is exchanged for credits by the server (migrations 031 and 034).
export const CAP = { energy: 4, tokens: 3 }, EXCHANGE = 2500;
export type Stock = { energy: number; tokens: number };
type Reward = { reward: number; reward_kind?: string | null; extra?: number | null; extra_kind?: string | null };

/** Takes the reward into the stock and returns how many energy and token units do not fit. */
export function take(s: Stock, a: Reward) {
  const over = { energy: 0, tokens: 0 };
  for (const [k, n] of [[a.reward_kind, a.reward], [a.extra_kind, a.extra]] as const) {
    if ((k !== 'energy' && k !== 'tokens') || !n) continue;
    const fit = Math.min(n, Math.max(0, CAP[k] - s[k]));
    s[k] += fit;
    over[k] += n - fit;
  }
  return over;
}
