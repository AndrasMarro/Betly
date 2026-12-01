// Pure credit-economy maths: capped daily bonus and the hourly skill allowance. No runes, no DOM.
export const DAILY_CAP = 500; // most bonus credits per calendar day
export const DAILY_ROUND_CAP = 100; // most bonus credits per round
export const SKILL_CAP = 6000; // free net winnings per sliding hour from skill games
export const SKILL_WINDOW = 3_600_000;
const SKILL_ENTRIES = 60;

/** [time, amount] of net winnings counted against the skill allowance */
export type SkillEntry = [number, number];

export const round2 = (n: number) => Math.round(n * 100) / 100;

/** Daily-game bonus on a round's net profit: none on refunds/losses, capped per round and per day. */
export function dailyExtra(profit: number, rate: number, paidToday: number) {
  if (!(profit > 0)) return 0;
  return Math.max(0, Math.min(DAILY_ROUND_CAP, DAILY_CAP - paidToday, round2(rate * profit)));
}

/** Drop entries older than the window and keep the list short (oldest are merged, keeping the later time: stricter). */
export function pruneSkill(list: readonly SkillEntry[], now: number): SkillEntry[] {
  const l = list.filter((e) => Array.isArray(e) && now - e[0] < SKILL_WINDOW && e[1] > 0).map((e) => [e[0], e[1]] as SkillEntry);
  while (l.length > SKILL_ENTRIES) { const [a, b] = l.splice(0, 2); l.unshift([Math.max(a[0], b[0]), a[1] + b[1]]); }
  return l;
}

/** Free allowance left in the current hour. */
export const skillRoom = (list: readonly SkillEntry[], now: number) =>
  Math.max(0, round2(SKILL_CAP - pruneSkill(list, now).reduce((s, e) => s + e[1], 0)));

/** Limit a positive net profit to the allowance; returns the paid profit and the part cut off. */
export function skillClamp(profit: number, list: readonly SkillEntry[], now: number) {
  if (!(profit > 0)) return { paid: profit, cut: 0 };
  const paid = Math.min(profit, skillRoom(list, now));
  return { paid, cut: round2(profit - paid) };
}

/** Record paid profit in the window. */
export const skillAdd = (list: readonly SkillEntry[], now: number, amt: number): SkillEntry[] =>
  amt > 0 ? pruneSkill([...list, [now, amt]], now) : pruneSkill(list, now);

export type Econ = { day: number; dayPaid: number; skill: SkillEntry[] };

/**
 * Book a payout: profit = net - staked (the stake always comes back); skill games cap the profit to the hourly
 * allowance; the daily game adds a capped extra on the paid profit. The day counter only resets when the day moves forward.
 * Returns the new counters, the amount to add to the balance, the extra and the cut-off part.
 */
export function book(s: Econ, o: { net: number; staked: number; skill: boolean; daily: boolean; rate: number; now: number; day: number }) {
  const profit = o.net - o.staked;
  const { paid, cut } = o.skill ? skillClamp(profit, s.skill, o.now) : { paid: profit, cut: 0 };
  const skill = o.skill ? skillAdd(s.skill, o.now, paid > 0 ? paid : 0) : s.skill;
  const fresh = o.day > s.day;
  const day = fresh ? o.day : s.day;
  const dayPaid = fresh ? 0 : s.dayPaid;
  const extra = o.daily ? dailyExtra(paid, o.rate, dayPaid) : 0;
  return { state: { day, dayPaid: round2(dayPaid + extra), skill }, gain: round2(o.net - cut + extra), extra, cut };
}

/** Take over another tab's wallet only with a valid seal and a higher version. */
export const adoptable = (curVer: number, otherVer: number, sealOk: boolean) => sealOk && otherVer > curVer;
