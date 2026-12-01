import assert from 'node:assert/strict';
import { DAILY_CAP, DAILY_ROUND_CAP, SKILL_CAP, SKILL_WINDOW, dailyExtra, skillRoom, skillClamp, skillAdd, pruneSkill, book, adoptable } from '../src/games/economy.ts';

// daily extra
assert.equal(dailyExtra(0, 0.2, 0), 0);
assert.equal(dailyExtra(-50, 0.2, 0), 0);
assert.equal(dailyExtra(NaN, 0.2, 0), 0);
assert.equal(dailyExtra(100, 0.2, 0), 20);
assert.equal(dailyExtra(10_000, 0.2, 0), DAILY_ROUND_CAP);
assert.equal(dailyExtra(10_000, 0.2, 450), 50);
assert.equal(dailyExtra(10_000, 0.2, DAILY_CAP), 0);
assert.equal(dailyExtra(10_000, 0.2, 9999), 0);
// a day of max rounds pays exactly the daily cap
let paid = 0; for (let i = 0; i < 50; i++) paid += dailyExtra(1e6, 0.2, paid);
assert.equal(paid, DAILY_CAP);
// next day: counter reset by the wallet gives full round cap again
assert.equal(dailyExtra(1e6, 0.2, 0), DAILY_ROUND_CAP);

// skill allowance
const t0 = 1_000_000;
assert.equal(skillRoom([], t0), SKILL_CAP);
assert.equal(skillRoom([[t0, SKILL_CAP]], t0 + 1000), 0);
assert.equal(skillRoom([[t0, SKILL_CAP]], t0 + SKILL_WINDOW - 1), 0);
assert.equal(skillRoom([[t0, SKILL_CAP]], t0 + SKILL_WINDOW), SKILL_CAP); // older than 1 h drops out
assert.equal(skillRoom([[t0, 4000], [t0 + 1800_000, 1000]], t0 + SKILL_WINDOW), 5000);
assert.deepEqual(skillClamp(2500, [[t0, 4000]], t0 + 1), { paid: 2000, cut: 500 });
assert.deepEqual(skillClamp(100, [], t0), { paid: 100, cut: 0 });
assert.deepEqual(skillClamp(-30, [[t0, SKILL_CAP]], t0), { paid: -30, cut: 0 }); // losses never capped
assert.deepEqual(skillClamp(50, [[t0, SKILL_CAP]], t0 + 1), { paid: 0, cut: 50 });
// many tiny wins cannot beat the cap, even when the list is merged
let l = [] as ReturnType<typeof skillAdd>, tot = 0;
for (let i = 0; i < 500; i++) { const { paid: p } = skillClamp(100, l, t0 + i); tot += p; l = skillAdd(l, t0 + i, p); }
assert.equal(tot, SKILL_CAP);
assert.ok(l.length <= 60);
assert.equal(pruneSkill([[t0, 5]], t0 + SKILL_WINDOW).length, 0);

// book(): stake comes back, cap only on profit, extra only on paid profit, day resets only forward
const full = { day: 20260101, dayPaid: 0, skill: [[t0, SKILL_CAP]] as [number, number][] };
const o = { skill: true, daily: false, rate: 0.2, now: t0 + 1, day: 20260101 };
let r = book(full, { ...o, net: 300, staked: 100 }); // settle: gross 300 on stake 100, full allowance
assert.equal(r.gain, 100); assert.equal(r.cut, 200);
r = book(full, { ...o, net: 500, staked: 500 }); // credit refund of a stake: nothing lost
assert.equal(r.gain, 500); assert.equal(r.cut, 0);
r = book(full, { ...o, net: 0, staked: 100 }); // loss
assert.equal(r.gain, 0);
const half = { day: 20260101, dayPaid: 0, skill: [[t0, SKILL_CAP - 50]] as [number, number][] };
r = book(half, { ...o, daily: true, net: 300, staked: 100 }); // profit 200 cut to 50, extra on 50 only
assert.equal(r.cut, 150); assert.equal(r.extra, 10); assert.equal(r.gain, 100 + 50 + 10);
r = book({ day: 20260105, dayPaid: 500, skill: [] }, { ...o, skill: false, daily: true, net: 1000, staked: 0, day: 20260104 });
assert.equal(r.extra, 0); assert.equal(r.state.day, 20260105); // clock back: no new cap
r = book({ day: 20260105, dayPaid: 500, skill: [] }, { ...o, skill: false, daily: true, net: 1000, staked: 0, day: 20260106 });
assert.equal(r.extra, 100); assert.equal(r.state.dayPaid, 100);
// adopt decision
assert.ok(adoptable(3, 4, true)); assert.ok(!adoptable(3, 3, true)); assert.ok(!adoptable(3, 9, false));

// bonus exploit: claimBonus lives in state.svelte.ts (runes, not testable here). The maths shows the bound:
// bust farming yields BONUS(1000) per 15 min = 4000/h at most, and skill/daily bonuses are capped above.
assert.ok(1000 * (SKILL_WINDOW / (15 * 60_000)) <= SKILL_CAP);
console.log('economy tests ok');
