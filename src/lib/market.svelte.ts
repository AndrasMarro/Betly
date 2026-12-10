import { sb, account } from './account.svelte';
import { settings, syncWallet } from './state.svelte';
import { say } from './ranks.svelte';
import { loadCollection } from './cards.svelte';

const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);

export type Supplies = { energy: number; tokens: number; dust: number; pity: number; next_refill: string | null };
export type Quest = { quest: string; goal: number; progress: number; reward: 'energy' | 'token'; claimed: boolean; credits: number };
export type Lucky = { id: string; n: number; cards: string[]; picked: string | null; slot: number | null; /** 1-based position the server drew (1..5) */ picked_at: string | null; day: string; /** name of the friend whose pack this offer comes from, else null */ src_name: string | null; /** 'friend' | 'player' | null: where offer 6 comes from */ src_kind: string | null };
export type Ware = {
  slot: number; kind: 'buy' | 'swap'; card_id: string; rarity: number; credits: number; dust: number;
  swap_rarity: number | null; swap_n: number | null; bought: boolean;
};

export const supplies = $state({ v: null as Supplies | null });
export const quests = $state({ list: [] as Quest[], loaded: false, bonus: { ready: false, claimed: false } });
export const lucky = $state({ list: [] as Lucky[], loaded: false });
export const market = $state({ list: [] as Ware[], loaded: false });

const WHY: Record<string, [string, string]> = {
  login: ['Bitte zuerst anmelden.', 'Please sign in first.'],
  quest: ['Diese Aufgabe gibt es heute nicht.', 'That quest is not available today.'],
  progress: ['Ziel noch nicht erreicht.', 'Goal not reached yet.'],
  claimed: ['Schon abgeholt.', 'Already claimed.'],
  notyet: ['Erst alle 3 Aufgaben abholen.', 'Claim all 3 quests first.'],
  energy: ['Keine Energie mehr. Morgen gibt es neue, oder hol dir welche über die Tagesaufgaben.', 'No energy left. More comes tomorrow, or earn some with the daily quests.'],
  offer: ['Dieses Angebot gilt nicht mehr.', 'This offer is no longer valid.'],
  slot: ['Diese Ware gibt es nicht.', 'That item does not exist.'],
  bought: ['Heute schon gekauft.', 'Already bought today.'],
  funds: ['Nicht genug Credits.', 'Not enough credits.'],
  dust: ['Nicht genug Splitter.', 'Not enough shards.'],
  cards: ['Ungültige Karten für den Tauschhandel (nur Dubletten der verlangten Stufe).', 'Invalid cards for the swap (duplicates of the required tier only).'],
  owned: ['Hast du schon – Tausch nicht möglich. Der Tauschhandel gilt nur für Karten, die dir noch fehlen.', 'You already have it – swap not possible. The swap deal only covers cards you are missing.'],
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
const sup = (d: any): Supplies => { // eslint-disable-line @typescript-eslint/no-explicit-any
  const r = one(d);
  return { energy: Number(r.energy), tokens: Number(r.tokens), dust: Number(r.dust), pity: Number(r.pity), next_refill: r.next_refill ?? null };
};

export async function loadSupplies() {
  if (!account.user) return;
  try { supplies.v = sup(await rpc('my_supplies')); } catch { /* message already shown */ }
}
export async function loadQuests() {
  if (!account.user) return;
  try { quests.list = (await rpc('my_quests')) ?? []; quests.bonus = ((await rpc('my_quest_bonus')) as { ready: boolean; claimed: boolean }[])?.[0] ?? { ready: false, claimed: false }; quests.loaded = true; } catch { /* shown */ }
}
export async function claimQuestBonus() {
  supplies.v = sup(await rpc('claim_quest_bonus'));
  await loadQuests();
}
export async function claimQuest(id: string) {
  supplies.v = sup(await rpc('claim_quest', { p_quest: id }));
  syncWallet();
  await loadQuests();
}
export async function loadLucky() {
  if (!account.user) return;
  try { lucky.list = (await rpc('my_lucky')) ?? []; lucky.loaded = true; } catch { /* shown */ }
}
/** Wonder Pick on offer `id` (the server draws the slot). Returns the card and the slot the server drew. */
export async function luckyPick(id: string): Promise<{ card: string; slot: number; isNew: boolean }> {
  const r = one(await rpc('lucky_pick', { p_id: id, p_req: crypto.randomUUID() }));
  if (supplies.v) supplies.v = { ...supplies.v, energy: Number(r.energy) };
  await Promise.all([loadCollection(), loadLucky()]);
  return { card: r.card, slot: Number(r.slot), isNew: !!r.new };
}
export async function loadMarket() {
  if (!account.user) return;
  try { market.list = (await rpc('market_today')) ?? []; market.loaded = true; } catch { /* shown */ }
}
async function after() { syncWallet(); await Promise.all([loadCollection(), loadMarket(), loadSupplies()]); }
export async function marketBuy(slot: number, pay: 'credits' | 'dust'): Promise<string> {
  const r = one(await rpc('market_buy', { p_slot: slot, p_pay: pay }));
  await after();
  return r.card;
}
export async function marketSwap(slot: number, cards: string[]): Promise<string> {
  const r = one(await rpc('market_swap', { p_slot: slot, p_cards: cards }));
  await after();
  return r.card;
}
