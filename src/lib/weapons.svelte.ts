// Waffenkammer (v3.9.0, migration 013): collectible weapon crates. Rolled on the server; dust is shared with the cards.
import { sb, account } from './account.svelte';
import { settings, syncWallet } from './state.svelte';
import { say } from './ranks.svelte';
import { collection } from './cards.svelte';
import { loadSupplies } from './market.svelte';
import { CLASSIC_CASES, RARITIES } from '../games/arcade';

const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);

export type Weapon = { id: string; name: string; set: string; rarity: number };
/** Same 36 weapons as the arcade crates (the `weapons` table mirrors this). */
export const WEAPONS: Weapon[] = CLASSIC_CASES.flatMap((c) => c.items.map((i) => ({ id: i.img!, name: i.name, set: c.id, rarity: i.rarity })));
/** Mirrors `weapon_cases`: price in credits, dust factor per set. */
export const WCASES = [
  { id: 'field', name: ['Feld-Kiste', 'Field crate'], price: 800, mult: 1, color: CLASSIC_CASES[0].color },
  { id: 'arsenal', name: ['Arsenal-Kiste', 'Arsenal crate'], price: 2000, mult: 2.5, color: CLASSIC_CASES[1].color },
  { id: 'prototype', name: ['Prototyp-Kiste', 'Prototype crate'], price: 5000, mult: 6.25, color: CLASSIC_CASES[2].color },
] as const;
export const WODDS = [0.6, 0.27, 0.09, 0.03, 0.01];
export const WPITY = 30;
export const RCOLOR = RARITIES.map((r) => r.color);
export const RNAME: [string, string][] = [['Gewöhnlich', 'Common'], ['Ungewöhnlich', 'Uncommon'], ['Selten', 'Rare'], ['Episch', 'Epic'], ['Legendär', 'Legendary']];
/** Dust when breaking one down; crafting costs 8x (same as the server). */
export const wvalue = (w: Weapon) => Math.floor([5, 20, 80, 400, 2000][w.rarity] * WCASES.find((c) => c.id === w.set)!.mult);

export const armory = $state({ qty: {} as Record<string, number>, keys: {} as Record<string, number>, loaded: false });

const WHY: Record<string, [string, string]> = {
  login: ['Bitte zuerst anmelden.', 'Please sign in first.'],
  case: ['Unbekannte Kiste.', 'Unknown crate.'],
  funds: ['Nicht genug Credits.', 'Not enough credits.'],
  key: ['Für diese Kiste fehlt ein Schlüssel.', 'You need a key for this crate.'],
  rate: ['Zu viele Kisten in kurzer Zeit. Kurz warten.', 'Too many crates in a short time. Wait a moment.'],
  qty: ['Nicht genug Exemplare.', 'Not enough copies.'],
  dust: ['Nicht genug Splitter.', 'Not enough shards.'],
  weapon: ['Unbekannte Waffe.', 'Unknown weapon.'],
};
const rpc = async (fn: string, args?: object) => {
  try {
    const { data, error } = await (await sb()).rpc(fn, args);
    if (error) throw error;
    return data;
  } catch (e) {
    const m = (e as { message?: string })?.message ?? '';
    say(WHY[m] ? L(...WHY[m]) : L('Verbindung zum Server fehlgeschlagen.', 'Could not reach the server.'));
    throw e;
  }
};

export async function loadArmory() {
  if (!account.user) return;
  const [d, k] = await Promise.all([rpc('my_weapons'), (await sb()).from('weapon_keys').select('case_id,n')]);
  armory.qty = Object.fromEntries((d as { weapon_id: string; qty: number }[]).map((r) => [r.weapon_id, r.qty]));
  armory.keys = Object.fromEntries((k.data ?? []).map((r: { case_id: string; n: number }) => [r.case_id, r.n]));
  armory.loaded = true;
}

/** One key per click; the request id guards against a double booking. */
export async function buyKey(id: string) {
  const r = await rpc('buy_key', { p_case: id, p_req: crypto.randomUUID() });
  armory.keys[id] = r.keys;
  syncWallet();
}
/** Uses one key of that crate; the server picks the weapon. */
export async function openCase(id: string): Promise<{ weapon: string; rarity: number; isNew: boolean }> {
  const r = await rpc('open_case', { p_case: id, p_req: crypto.randomUUID() });
  armory.qty[r.weapon] = (armory.qty[r.weapon] ?? 0) + 1;
  armory.keys[id] = r.keys;
  return { weapon: r.weapon, rarity: r.rarity, isNew: r.new };
}
export async function disenchantWeapon(id: string, n = 1) {
  const r = await rpc('weapon_disenchant', { p_weapon: id, p_n: n });
  collection.dust = r.dust; armory.qty[id] = r.qty; loadSupplies();
}
export async function disenchantWeaponDupes() {
  collection.dust = (await rpc('weapon_disenchant_dupes')).dust;
  for (const k in armory.qty) armory.qty[k] = Math.min(1, armory.qty[k]);
  loadSupplies();
}
export async function craftWeapon(id: string) {
  const r = await rpc('weapon_craft', { p_weapon: id });
  collection.dust = r.dust; armory.qty[id] = r.qty; loadSupplies();
}
