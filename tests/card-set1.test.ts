import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CARD_ACH, CARD_SET_1, STAT_LABELS } from '../src/lib/cardSet1.ts';

assert.equal(CARD_SET_1.length, 86, 'Serie 1 has 80 regular + 6 secret cards');

const SUM = { common: [60, 100], uncommon: [90, 120], holo: [110, 140], ultra: [130, 160], gold: [150, 190] };
const ids = new Set<string>();
const counts = { common: 0, uncommon: 0, holo: 0, ultra: 0, gold: 0 };

CARD_SET_1.forEach((card, i) => {
  assert.equal(card.no, i + 1, `sequential number for ${card.id}`);
  assert.ok(!ids.has(card.id), `unique id ${card.id}`);
  ids.add(card.id);
  counts[card.rarity]++;
  assert.ok(card.power >= 10 && card.power <= 99, `power range 10..99 for ${card.id}`);
  const lab = STAT_LABELS[card.group];
  assert.ok(lab && lab.every((l) => l[0] && l[1]), `labels for ${card.group}`);
  assert.ok(card.stats && card.stats.length === 2, `2 stats for ${card.id}`);
  for (const v of card.stats!) assert.ok(Number.isInteger(v) && v >= 1 && v <= 99, `stat 1..99 for ${card.id}`);
  if (card.group === 'place' || card.group === 'rank') {
    assert.ok(card.flavor[0].length > 60 && card.flavor[1].length > 60, `long flavor for ${card.id}`);
  } else {
    const sum = card.stats![0] + card.stats![1];
    const [lo, hi] = SUM[card.rarity];
    assert.ok(sum >= lo && sum <= hi, `sum ${sum} in ${lo}..${hi} for ${card.id}`);
  }
  assert.ok(card.name[0].length > 0 && card.name[1].length > 0, `DE/EN name for ${card.id}`);
  assert.ok(card.flavor[0].length > 0 && card.flavor[1].length > 0, `DE/EN flavor for ${card.id}`);
  if (card.no > 80) assert.equal(card.rarity, 'gold', `secret slot ${card.no} must be gold`);
});

assert.deepEqual(counts, { common: 40, uncommon: 20, holo: 12, ultra: 8, gold: 6 });
// 009_cards.sql inserts exactly these cards: id, number, rarity (common 0 .. gold 4), group
const RAR = ['common', 'uncommon', 'holo', 'ultra', 'gold'];
const sql = readFileSync(new URL('../supabase/migrations/009_cards.sql', import.meta.url), 'utf8');
const block = sql.slice(sql.indexOf('insert into public.cards'), sql.indexOf('on conflict (id)'));
const rows = [...block.matchAll(/\('([^']+)', (\d+), (\d+), (\d+), '([^']+)'\)/g)].map((m) => ({ id: m[1], series: +m[2], no: +m[3], rarity: RAR[+m[4]], group: m[5] }));
assert.deepEqual(rows, CARD_SET_1.map((c) => ({ id: c.id, series: 1, no: c.no, rarity: c.rarity, group: c.group })), '009_cards.sql matches CARD_SET_1');

// places, ranks and exclusives: own stat names, average of the three values about 85 % of the power, one strength and one weakness
for (const card of [...CARD_SET_1.filter((c) => c.group === 'place' || c.group === 'rank'), ...CARD_ACH]) {
  const [a, b] = card.stats!, avg = (card.power + a + b) / 3 / card.power;
  assert.ok(avg >= 0.8 && avg <= 0.9, `avg ${avg.toFixed(2)} of power for ${card.id}`);
  assert.ok(a !== b && Math.max(a, b) <= card.power + 3, `spread for ${card.id}`);
}
assert.equal(CARD_ACH.length, 27);
// 050_card_stats_all.sql carries exactly these stats
const s50 = readFileSync(new URL('../supabase/migrations/050_card_stats_all.sql', import.meta.url), 'utf8');
const got = [...s50.matchAll(/\('([^']+)', (\d+), (\d+)\)/g)].map((m) => [m[1], +m[2], +m[3]]);
const want = [...CARD_SET_1, ...CARD_ACH].filter((c) => c.group === 'place' || c.group === 'rank' || c.group === 'ach').map((c) => [c.id, ...c.stats!]);
assert.deepEqual(got, want, '050_card_stats_all.sql matches the stats in cardSet1.ts');

console.log('card-set1.test.ts: all 86 cards verified');
