// Cosmetics shop (Phase 8, migration 012): ownership lives on the server; title/frame are set there too.
import { sb, account } from './account.svelte';
import { settings, syncWallet } from './state.svelte';
import { say } from './ranks.svelte';

const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);

export type ItemKind = 'theme' | 'cardback' | 'title' | 'frame';
export type ShopItem = { id: string; kind: ItemKind; price: number; owned: boolean };

/** Display names; profiles.title/frame store the item id. */
export const ITEM_NAMES: Record<string, [string, string]> = {
  'theme-ember': ['Glut', 'Ember'], 'theme-jade': ['Jade', 'Jade'],
  'back-copper': ['Kupferblech', 'Copper plate'], 'back-night': ['Nachtblau', 'Night blue'], 'back-gold': ['Goldprägung', 'Gold stamp'],
  'title-collector': ['Sammler', 'Collector'], 'title-highroller': ['Hochstapler', 'High roller'], 'title-lucky': ['Glückspilz', 'Lucky one'], 'title-dealer': ['Kartengeber', 'Dealer'],
  'frame-silver': ['Silberrahmen', 'Silver frame'], 'frame-gold': ['Goldrahmen', 'Gold frame'], 'frame-neon': ['Neonrahmen', 'Neon frame'],
};
export const itemName = (id: string | null | undefined) => (id ? (ITEM_NAMES[id] ? L(...ITEM_NAMES[id]) : id) : '');

export const shop = $state({ list: [] as ShopItem[], loaded: false });
/** True if the signed-in player owns the item (cosmetic gates in the browser only). */
export const owns = (id: string) => shop.list.some((i) => i.id === id && i.owned);

const WHY: Record<string, [string, string]> = {
  login: ['Bitte zuerst anmelden.', 'Please sign in first.'],
  guest: ['Der Laden braucht ein Google-Konto.', 'The shop needs a Google account.'],
  item: ['Diesen Artikel gibt es nicht (oder er gehört dir nicht).', 'That item does not exist (or you do not own it).'],
  owned: ['Den hast du schon.', 'You already own this.'],
  funds: ['Nicht genug Credits.', 'Not enough credits.'],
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

export async function loadShop() {
  if (!account.user) return;
  const d = (await rpc('shop_list')) as ShopItem[];
  shop.list = d.map((r) => ({ id: r.id, kind: r.kind, price: Number(r.price), owned: !!r.owned }));
  shop.loaded = true;
}

/** Returns true on success. One request id per click guards against double booking. */
export async function buyItem(id: string): Promise<boolean> {
  try {
    await rpc('buy_item', { p_item: id, p_req: crypto.randomUUID() });
  } catch { return false; }
  const it = shop.list.find((i) => i.id === id);
  if (it) it.owned = true;
  syncWallet();
  return true;
}

export async function setCosmetic(kind: 'title' | 'frame', id: string | null): Promise<boolean> {
  try { await rpc('set_cosmetic', { p_kind: kind, p_item: id }); return true; } catch { return false; }
}
