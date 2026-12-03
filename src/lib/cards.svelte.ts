import { sb, account } from './account.svelte';
import { settings, syncWallet } from './state.svelte';
import { say } from './ranks.svelte';
import { STAT_LABELS, type SetCardDef } from './cardSet1';
import type { CardData } from '../components/BetlyCard.svelte';

const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);

export const collection = $state({ qty: {} as Record<string, number>, dust: 0, pity: 0, loaded: false });

/** Rarity -> [dust when disenchanting, dust to craft] (same as the server). */
export const DUST: Record<SetCardDef['rarity'], [number, number]> = {
  common: [5, 100], uncommon: [20, 400], holo: [80, 1600], ultra: [400, 8000], gold: [2000, 40000],
};
export const PITY_AT = 25;

/** Shown odds per pack, 5 slots; keys = rarity. Mirrors the `packs` table. */
export const PACKS = [
  { id: 'basis', name: ['Basis', 'Basic'], blurb: ['5 Karten, Platz 5 mit Chance auf Gold', '5 cards, slot 5 can be gold'], price: 2500, odds: [{ common: 1 }, { common: 1 }, { common: 1 }, { uncommon: 0.9, holo: 0.1 }, { uncommon: 0.45, holo: 0.4, ultra: 0.12, gold: 0.03 }] },
  { id: 'sammler', name: ['Sammler', 'Collector'], blurb: ['5 Karten, garantiert zwei Holo oder besser', '5 cards, two holo or better guaranteed'], price: 5500, odds: [{ common: 1 }, { common: 1 }, { common: 1 }, { holo: 1 }, { holo: 0.6, ultra: 0.32, gold: 0.08 }] },
] as const;

export const toCard = (d: SetCardDef): CardData => ({
  id: d.id, // BetlyCard finds the image by id
  name: L(d.name[0], d.name[1]),
  power: d.power,
  type: d.type,
  rarity: d.rarity,
  no: d.no,
  series: d.series,
  stats: d.stats && STAT_LABELS[d.group]
    ? STAT_LABELS[d.group]!.map((l, i) => [l[0], l[1], d.stats![i]] as [string, string, number])
    : [],
  flavor: d.flavor,
});

const WHY: Record<string, [string, string]> = {
  login: ['Bitte zuerst anmelden.', 'Please sign in first.'],
  pack: ['Unbekanntes Pack.', 'Unknown pack.'],
  funds: ['Nicht genug Credits.', 'Not enough credits.'],
  rate: ['Zu viele Packs in kurzer Zeit. Kurz warten.', 'Too many packs in a short time. Wait a moment.'],
  qty: ['Nicht genug Exemplare (gesperrte zählen nicht).', 'Not enough copies (locked ones do not count).'],
  dust: ['Nicht genug Splitter.', 'Not enough shards.'],
  card: ['Unbekannte Karte.', 'Unknown card.'],
};
const fail = (e: unknown): never => {
  const m = (e as { message?: string })?.message ?? '';
  say(WHY[m] ? L(...WHY[m]) : L('Verbindung zum Server fehlgeschlagen.', 'Could not reach the server.'));
  throw e;
};
const rpc = async (fn: string, args?: object) => {
  try {
    const { data, error } = await (await sb()).rpc(fn, args);
    if (error) throw error;
    return data;
  } catch (e) { return fail(e); }
};
const one = (d: any) => (Array.isArray(d) ? d[0] : d); // eslint-disable-line @typescript-eslint/no-explicit-any

export async function loadCollection() {
  if (!account.user) return;
  try {
    const c = await sb();
    const [inv, dust] = await Promise.all([
      c.from('inventory').select('card_id,qty'),
      c.from('dust').select('amount,pity').maybeSingle(),
    ]);
    if (inv.error) throw inv.error;
    collection.qty = Object.fromEntries((inv.data ?? []).map((r: { card_id: string; qty: number }) => [r.card_id, r.qty]));
    collection.dust = dust.data?.amount ?? 0;
    collection.pity = dust.data?.pity ?? 0;
    collection.loaded = true;
  } catch { say(L('Sammlung konnte nicht geladen werden.', 'Could not load your collection.')); }
}

export async function openPack(pack: string): Promise<{ cards: string[]; isNew: boolean[] }> {
  const r = one(await rpc('open_pack', { p_pack: pack, p_req: crypto.randomUUID() }));
  collection.pity = Number(r.pity) || 0;
  collection.dust = Number(r.dust) || collection.dust;
  r.cards.forEach((id: string) => (collection.qty[id] = (collection.qty[id] ?? 0) + 1));
  syncWallet();
  return { cards: r.cards, isNew: r.new };
}

export async function disenchant(card: string, n = 1) {
  collection.dust = Number(await rpc('disenchant', { p_card: card, p_n: n }));
  collection.qty[card] = Math.max(0, (collection.qty[card] ?? 0) - n);
}
/** rare: also gold/secret and exclusive duplicates (otherwise they are kept). */
export async function disenchantDupes(keep: 1 | 2 = 1, rare = false) {
  collection.dust = Number(await rpc('disenchant_dupes', { p_keep: keep, p_rare: rare }));
  await loadCollection();
}
export async function craft(card: string) {
  collection.dust = Number(await rpc('craft', { p_card: card }));
  collection.qty[card] = (collection.qty[card] ?? 0) + 1;
}
