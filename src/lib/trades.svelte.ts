import { sb, account } from './account.svelte';
import { settings } from './state.svelte';
import { say } from './ranks.svelte';
import { loadCollection } from './cards.svelte';

const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);

export type Item = { card: string; qty: number };
export type Trade = {
  id: string; dir: 'in' | 'out'; other: string; other_name: string; other_code: string | null;
  other_title?: string | null; other_frame?: string | null; other_avatar?: string | null; other_photo?: string | null; other_upload?: string | null;
  give: Item[]; take: Item[]; status: 'open' | 'done' | 'declined' | 'cancelled' | 'expired'; created_at: string; expires_at: string;
};
export type TradeStatus = { ok: boolean; reason: string | null; ready_at: string | null };
export type AlbumRow = { card_id: string; qty: number; free: number };

export const trades = $state({ list: [] as Trade[], status: null as TradeStatus | null, loaded: false });

const WHY: Record<string, [string, string]> = {
  login: ['Bitte zuerst anmelden.', 'Please sign in first.'],
  self: ['Du kannst nicht mit dir selbst tauschen.', 'You cannot trade with yourself.'],
  friend: ['Nur mit Freunden möglich.', 'Only possible with friends.'],
  account: ['Tauschen geht nur mit Google-Konten ab 7 Tagen Alter (beide Seiten).', 'Trading needs Google accounts at least 7 days old (both sides).'],
  items: ['Ungültige Kartenauswahl (höchstens 5 Karten-Arten und 10 Karten pro Seite).', 'Invalid card selection (at most 5 kinds and 10 cards per side).'],
  limit: ['Limit erreicht (10 offene Angebote).', 'Limit reached (10 open offers).'],
  qty: ['Nicht genug freie Exemplare, es wurde nichts getauscht.', 'Not enough free copies, nothing was traded.'],
  trade: ['Das ist nicht dein Tausch.', 'That is not your trade.'],
  state: ['Das Angebot ist nicht mehr offen.', 'This offer is no longer open.'],
  expired: ['Das Angebot ist abgelaufen.', 'This offer has expired.'],
  card: ['Unbekannte Karte.', 'Unknown card.'],
  tokens: ['Keine Tauschmarke. Morgen gibt es eine neue, oder hol dir eine über die Tagesaufgaben.', 'No trade token. A new one comes tomorrow, or earn one with the daily quests.'],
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

export async function loadTrades() {
  if (!account.user) return;
  try {
    const [list, st] = await Promise.all([rpc('my_trades'), rpc('trade_status')]);
    trades.list = list ?? [];
    trades.status = (Array.isArray(st) ? st[0] : st) ?? null;
    trades.loaded = true;
  } catch { /* message already shown */ }
}

export async function offerTrade(to: string, give: Item[], take: Item[]) {
  await rpc('offer_trade', { p_to: to, p_give: give, p_take: take });
  await Promise.all([loadTrades(), loadCollection()]);
}
export async function acceptTrade(id: string) {
  // an expired offer comes back as the text 'expired' (not an error, so the release of the reserved cards is kept)
  if ((await rpc('accept_trade', { p_id: id, p_req: crypto.randomUUID() })) === 'expired') say(L('Das Angebot ist abgelaufen.', 'The offer has expired.'));
  await Promise.all([loadTrades(), loadCollection()]);
}
export async function declineTrade(id: string) { await rpc('decline_trade', { p_id: id }); await loadTrades(); }
export async function cancelTrade(id: string) { await rpc('cancel_trade', { p_id: id }); await Promise.all([loadTrades(), loadCollection()]); }
export async function friendAlbum(id: string): Promise<AlbumRow[]> { return (await rpc('friend_album', { p_friend: id })) ?? []; }
export async function tradeStatus(): Promise<TradeStatus | null> { await loadTrades(); return trades.status; }

/** My own free copies (qty - locked) per card; cards.svelte.ts only keeps qty. */
export async function myFree(): Promise<Record<string, number>> {
  const { data, error } = await (await sb()).from('inventory').select('card_id,qty,locked');
  if (error) { say(L('Sammlung konnte nicht geladen werden.', 'Could not load your collection.')); return {}; }
  return Object.fromEntries((data ?? []).map((r: { card_id: string; qty: number; locked: number }) => [r.card_id, Math.max(0, r.qty - r.locked)]));
}
