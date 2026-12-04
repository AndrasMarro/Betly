// Optional account (Supabase + Google login). Local first: the games keep reading and writing localStorage,
// this module mirrors every `betly:*` key to the `saves` table in the background (see docs/konzept-accounts.md).
// Guests are anonymous Supabase users (needed for the leaderboards, see ensureUser): they have a session but are not
// "signed in" and their saves are not synced. Signing in with Google links the identity to the same user.
import type { SupabaseClient } from '@supabase/supabase-js';
import { settings, ui, syncWallet } from './state.svelte';
import { t } from './i18n';

// Both are public by design; RLS on the table does the protecting.
const SB_URL = 'https://wcztqzznlunixrdpschq.supabase.co';
const KEY = 'sb_publishable_z1GFMefrjm_lIVM47elIlg_qBbGLoO9';
const TOKEN = 'sb-wcztqzznlunixrdpschq-auth-token'; // where supabase-js keeps the session
const META = 'betly-sync'; // { uid, keys: { key: { v: last synced value, t: server updated_at } } }
const SKIP = new Set(['betly:id', 'betly:sealed']); // leftovers of the old wallet seal
const NOSYNC = (k: string) => k === 'betly:wallet'; // the balance lives on the server (RPCs in state.svelte.ts), not in saves

export type Me = { id: string; guest: boolean; email?: string; name?: string; avatar?: string; avatarCard?: string | null; upload?: string | null; title?: string | null; frame?: string | null; showCards?: string[]; showWeapons?: string[]; invisible?: boolean; picReady?: boolean };
export const account = $state({ user: null as null | Me, busy: false, error: '' });

// the own picture choice (upload / card / Google) is cached so a reload renders it at once instead of flipping initial -> Google -> choice
const PIC = 'betly-pic';
const cachedPic = (id: string) => { try { const c = JSON.parse(localStorage.getItem(PIC) || ''); return c?.id === id ? c : null; } catch { return null; } };
const cachePic = (u: Me) => { try { localStorage.setItem(PIC, JSON.stringify({ id: u.id, card: u.avatarCard ?? null, upload: u.upload ?? null, title: u.title ?? null, frame: u.frame ?? null, sc: u.showCards ?? [], sw: u.showWeapons ?? [], g: u.avatar ?? null })); } catch {} };
/** The cached picture of the stored (non-guest) session, read synchronously: the top bar shows it before supabase-js has loaded. */
export const bootPic: { card: string | null; upload: string | null; g: string | null } | null = (() => {
  try { const t = JSON.parse(localStorage.getItem(TOKEN) || ''); return t?.user && !t.user.is_anonymous ? cachedPic(t.user.id) : null; } catch { return null; }
})();
/** Public URL of an uploaded picture (bucket `avatars`). */
export const uploadUrl = (path: string) => `${SB_URL}/storage/v1/object/public/avatars/${path}`;

/** A stored session of a real account means this browser is (most likely) signed in, known before supabase-js has loaded. A guest session does not count. */
export const hasSession = () => {
  try {
    const raw = localStorage.getItem(TOKEN);
    if (!raw) return false;
    try { return !JSON.parse(raw)?.user?.is_anonymous; } catch { return true; }
  } catch { return false; }
};

let client: Promise<SupabaseClient> | null = null;
export const sb = () =>
  (client ??= import('@supabase/supabase-js').then(({ createClient }) => {
    const c = createClient(SB_URL, KEY, { auth: { flowType: 'pkce' } });
    c.auth.onAuthStateChange((_, s) => {
      const id = s?.user.id;
      const md = s?.user.user_metadata ?? {};
      const guest = !!s?.user.is_anonymous;
      const keep = account.user?.id === id ? account.user : null; // the profile fields survive token refreshes
      const c = s && !guest && !keep ? cachedPic(s.user.id) : null;
      account.user = s ? { id: s.user.id, guest, email: s.user.email, name: md.full_name ?? md.name, avatar: md.avatar_url ?? md.picture, avatarCard: keep?.avatarCard ?? c?.card ?? null, upload: keep?.upload ?? c?.upload ?? null, title: keep?.title ?? c?.title ?? null, frame: keep?.frame ?? c?.frame ?? null, showCards: keep?.showCards ?? c?.sc ?? [], showWeapons: keep?.showWeapons ?? c?.sw ?? [], picReady: !!(keep?.picReady || c) } : null;
      if (s) setTimeout(ping, 0);
      ui.signedIn = !!s && !guest;
      // a fresh browser still has the random default name: take the first name from Google (the account's saved name wins in pull)
      if (s && !guest && /^Player-\d{4}$/.test(settings.name) && (md.given_name || md.full_name)) settings.name = String(md.given_name || md.full_name).slice(0, 20);
      if (location.search.includes('code=')) history.replaceState(history.state, '', location.pathname + location.hash);
      // wallet: once per user (guests too); syncWallet defers its calls itself
      if (id && id !== walletFor) { walletFor = id; syncWallet(); }
      // never await other auth calls inside this callback (supabase-js deadlocks), so run the sync afterwards
      if (id && !guest && id !== synced) { synced = id; setTimeout(async () => { await pull().catch(fail); loadProfile(); sharePhoto(); loadMyName(); }, 0); }
      else if (id && guest && id !== namedFor) { namedFor = id; setTimeout(loadMyName, 0); }
    });
    return c;
  }));
let synced = '', namedFor = '';
/** Google picture for friends (the server only takes googleusercontent.com URLs). */
function sharePhoto() {
  const u = account.user?.avatar;
  if (u && /^https:\/\/[a-z0-9.-]+\.googleusercontent\.com\//.test(u)) sb().then((c) => c.rpc('set_photo', { p_url: u })).catch(() => {});
}
// ---- the public name: the server is the source (my_name), changes only through rename ----
/** When the name can be changed for free again (ms, 0 = now). */
export const nameInfo = $state({ free: 0 });
const when = (s: string | null) => (s ? Date.parse(s) : 0);
const DEFAULT_NAME = /^Player-\d{4}$/;
export async function loadMyName() {
  const u = account.user?.id;
  try {
    const { data } = await (await sb()).rpc('my_name');
    const r = data?.[0];
    if (!r || account.user?.id !== u) return;
    nameInfo.free = when(r.next_free_at);
    // the server still has its random name but this browser has a chosen one (first start, Google name): the first change is free
    if (DEFAULT_NAME.test(r.name) && settings.name !== r.name && !(await renameTo(settings.name))) return;
    settings.name = r.name;
  } catch {}
}
const NAME_ERR: Record<string, [string, string]> = {
  name: ['Name nicht erlaubt (2 bis 20 Zeichen, Buchstaben, Zahlen, Leerzeichen . _ -).', 'Name not allowed (2 to 20 characters: letters, digits, space . _ -).'],
  cooldown: ['Gratis nur alle 7 Tage. Du kannst die Änderung mit Credits bezahlen.', 'Free once every 7 days. You can pay for the change with credits.'],
  funds: ['Nicht genug Credits.', 'Not enough credits.'], login: ['Bitte zuerst anmelden.', 'Please sign in first.'],
};
export const nameError = (code: string) => { const m = NAME_ERR[code] ?? ['Nicht erreichbar.', 'Unreachable.']; return settings.lang === 'de' ? m[0] : m[1]; };
/** Changes the public name on the server (pay = 10 000 credits inside the 7 day pause). null = done, else the error code. */
export async function renameTo(name: string, pay = false): Promise<string | null> {
  try {
    if (!(await ensureUser())) return 'login';
    const { data, error } = await (await sb()).rpc('rename', { p_name: name.trim(), p_pay: pay });
    if (error) return error.message;
    settings.name = data.name;
    nameInfo.free = when(data.next_free_at);
    if (pay) syncWallet();
    return null;
  } catch { return 'net'; }
}
/** Invisible: friends see you offline (no heartbeat). Returns an error text or null. */
export async function setInvisible(on: boolean): Promise<string | null> {
  const u = account.user;
  if (!u || u.guest) return picErr('guest');
  const prev = !!u.invisible;
  u.invisible = on;
  try { const { error } = await (await sb()).rpc('set_invisible', { p_on: on }); if (error) { u.invisible = prev; return picErr(error.message); } return null; }
  catch { u.invisible = prev; return NET(); }
}
/** The own picture choice, frame and showcase from `my_profile`. */
export async function loadProfile() {
  const u = account.user;
  if (!u || u.guest) return;
  const { data } = await (await sb()).rpc('my_profile');
  const r = data?.[0];
  if (account.user?.id !== u.id) return;
  if (r) { u.avatarCard = r.avatar ?? null; u.upload = r.upload ?? null; u.title = r.title ?? null; u.frame = r.frame ?? null; u.showCards = r.show_cards ?? []; u.showWeapons = r.show_weapons ?? []; u.invisible = !!r.invisible; cachePic(u); }
  u.picReady = true;
}
const NET = () => (settings.lang === 'de' ? 'Nicht erreichbar.' : 'Unreachable.');
const PIC_ERR: Record<string, [string, string]> = {
  card: ['Diese Karte besitzt du nicht.', 'You do not own this card.'], weapon: ['Diese Waffe besitzt du nicht.', 'You do not own this weapon.'],
  size: ['Zu viele oder doppelte Einträge.', 'Too many or duplicate entries.'], login: ['Bitte zuerst anmelden.', 'Please sign in first.'],
  guest: ['Nur mit Google-Konto.', 'Google account only.'], path: ['Bild nicht erlaubt.', 'Picture not allowed.'],
};
const picErr = (m: string) => { const e = PIC_ERR[m]; return e ? (settings.lang === 'de' ? e[0] : e[1]) : NET(); };
/** Sets the profile picture to an owned card (null = Google picture / initial). Returns an error text or null. */
export async function setAvatar(card: string | null): Promise<string | null> {
  try {
    const { error } = await (await sb()).rpc('set_avatar', { p_card: card });
    if (error) return picErr(error.message);
    const u = account.user, old = u?.upload;
    if (u) { u.avatarCard = card; u.upload = null; cachePic(u); }
    if (old) (await sb()).storage.from('avatars').remove([old]).catch(() => {}); // the old own picture is no longer referenced
    return null;
  } catch { return NET(); }
}
/** Crops the picture to a centred square, 256x256 WebP. */
async function square(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const n = Math.min(bmp.width, bmp.height), c = document.createElement('canvas');
  c.width = c.height = 256;
  c.getContext('2d')!.drawImage(bmp, (bmp.width - n) / 2, (bmp.height - n) / 2, n, n, 0, 0, 256, 256);
  bmp.close();
  const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/webp', 0.85));
  if (!b || b.type !== 'image/webp') throw new Error('webp');
  return b;
}
/** Uploads an own picture (Google accounts only) and makes it the profile picture. Returns an error text or null. */
export async function uploadAvatar(file: File): Promise<string | null> {
  const u = account.user;
  if (!u || u.guest) return picErr('guest');
  try {
    const blob = await square(file);
    const c = await sb();
    const path = `${u.id}/${Array.from(crypto.getRandomValues(new Uint8Array(8)), (x) => (x % 36).toString(36)).join('')}.webp`;
    const up = await c.storage.from('avatars').upload(path, blob, { contentType: 'image/webp', upsert: true });
    if (up.error) return NET();
    const { error } = await c.rpc('set_upload', { p_path: path });
    if (error) { c.storage.from('avatars').remove([path]).catch(() => {}); return picErr(error.message); }
    const old = u.upload;
    u.upload = path; u.avatarCard = null; cachePic(u);
    if (old && old !== path) c.storage.from('avatars').remove([old]).catch(() => {});
    return null;
  } catch { return settings.lang === 'de' ? 'Bild konnte nicht verarbeitet werden.' : 'Could not process the picture.'; }
}
/** Saves the showcase (up to 4 cards, 3 weapons). Returns an error text or null. */
export async function saveShowcase(cards: string[], weapons: string[]): Promise<string | null> {
  try {
    const { error } = await (await sb()).rpc('set_showcase', { p_cards: cards, p_weapons: weapons });
    if (error) return picErr(error.message);
    if (account.user) { account.user.showCards = cards; account.user.showWeapons = weapons; cachePic(account.user); }
    return null;
  } catch { return NET(); }
}
/** Lifesign for the "online" dot of friends: every 60 s while signed in (guests too) and the tab is visible. */
function ping() { if (account.user && !document.hidden) sb().then((c) => c.rpc('ping')).catch(() => {}); }
setInterval(ping, 60_000);
let walletFor = '';

const fail = (e: unknown) => { account.error = e instanceof Error ? e.message : String(e); };

type Meta = { uid: string; keys: Record<string, { v: string; t: string }> };
const loadMeta = (): Meta => { try { return JSON.parse(localStorage.getItem(META) || ''); } catch { return { uid: '', keys: {} }; } };
const saveMeta = (m: Meta) => localStorage.setItem(META, JSON.stringify(m));
const keys = () => Object.keys(localStorage).filter((k) => k.startsWith('betly:') && !SKIP.has(k));

// settings live in $state, so they are read from and written to the state
function read(k: string) {
  if (k === 'betly:settings') return JSON.stringify(settings);
  return localStorage.getItem(k);
}
function write(k: string, v: string) {
  if (k === 'betly:settings') Object.assign(settings, JSON.parse(v));
  else localStorage.setItem(k, v);
}

/** Load the account's saves. Server changes win; keys only changed here are pushed afterwards. */
async function pull() {
  if (!account.user || account.user.guest) return;
  const c = await sb();
  const uid = account.user!.id;
  const { data: rows, error } = await c.from('saves').select('key,data,updated_at');
  if (error) throw error;
  let meta = loadMeta();
  if (meta.uid !== uid) meta = { uid, keys: {} };
  for (const r of rows) {
    if (NOSYNC(r.key) || meta.keys[r.key]?.t === r.updated_at) continue; // unchanged on the server, or the wallet
    write(r.key, r.data);
    meta.keys[r.key] = { v: r.data, t: r.updated_at };
  }
  saveMeta(meta);
  account.error = '';
  await push();
}

let pushing = false;
/** Send every key that changed since the last sync. */
async function push() {
  const meta = loadMeta();
  if (!account.user || account.user.guest || meta.uid !== account.user.id || pushing) return;
  const rows = keys().filter((k) => !NOSYNC(k)).map((key) => ({ user_id: meta.uid, key, data: read(key)! })).filter((r) => meta.keys[r.key]?.v !== r.data);
  if (!rows.length) return;
  pushing = true;
  try {
    const { data, error } = await (await sb()).from('saves').upsert(rows).select('key,data,updated_at');
    if (error) throw error;
    const m = loadMeta();
    for (const r of data) m.keys[r.key] = { v: r.data, t: r.updated_at };
    saveMeta(m);
    account.error = '';
  } finally { pushing = false; }
}

/** Start syncing when this browser already has a session (or is coming back from Google). */
export function initAccount() {
  // coming back from a failed link: the Google account already has a Betly user, so sign in to that one instead
  const taken = /identity_already_exists/.test(location.search + location.hash);
  if (taken) history.replaceState(history.state, '', location.pathname + (location.hash.includes('error_code') ? '' : location.hash));
  // every visitor needs a session now (the balance lives on the server): without one a guest is created
  if (!localStorage.getItem(TOKEN) && !location.search.includes('code=') && !taken) { ensureUser(); return; }
  sb().then(() => { if (taken) return oauth(); }).catch(fail);
}
// ponytail: polls every 5 s instead of hooking every game's save; cheap string compares, push only on change
setInterval(() => account.user && push().catch(fail), 5000);
document.addEventListener('visibilitychange', () => {
  if (!account.user) return;
  if (!document.hidden) ping();
  (document.hidden ? push() : pull()).catch(fail);
});

const redirectTo = () => location.origin + location.pathname;
async function oauth() {
  const { error } = await (await sb()).auth.signInWithOAuth({ provider: 'google', options: { redirectTo: redirectTo() } });
  if (error) throw error;
}

/**
 * A guest links Google to the guest user (runs and name stay). If that cannot start (manual linking off), plain sign-in.
 * If the Google account already has a Betly user, Supabase reports it after the redirect: initAccount() then signs in to it,
 * and the account's own saves and leaderboard entries count (the guest's runs stay with the old guest).
 */
export async function signIn() {
  account.busy = true;
  try {
    const c = await sb();
    if ((await c.auth.getSession()).data.session?.user.is_anonymous) {
      const { error } = await c.auth.linkIdentity({ provider: 'google', options: { redirectTo: redirectTo() } });
      if (!error) return; // the browser is on its way to Google
    }
    await oauth();
  } catch (e) { fail(e); account.busy = false; }
}

let ensuring: Promise<string | null> | null = null;
/** The id of the current user; without a session a guest (anonymous user) is created. null when offline or on any error. Concurrent calls share one request. */
export function ensureUser(): Promise<string | null> {
  return (ensuring ??= (async () => {
    try {
      const c = await sb();
      const { data } = await c.auth.getSession();
      if (data.session) return data.session.user.id;
      const { data: d, error } = await c.auth.signInAnonymously();
      return error ? null : (d.user?.id ?? null);
    } catch { return null; }
  })().finally(() => { ensuring = null; }));
}

/** Forget this browser's copy so the next guest or account starts fresh (the account keeps its saves). */
function clearLocal() {
  for (const k of keys()) if (k !== 'betly:settings') localStorage.removeItem(k);
  localStorage.removeItem(META);
  location.reload();
}

export async function signOut() {
  account.busy = true;
  try { await push(); } catch {}
  await (await sb()).auth.signOut({ scope: 'local' });
  clearLocal();
}

export async function deleteAccount() {
  if (!confirm(t('acc.deleteConfirm'))) return;
  account.busy = true;
  const c = await sb();
  const { error } = await c.rpc('delete_me');
  if (error) { fail(error); account.busy = false; return; }
  await c.auth.signOut({ scope: 'local' });
  clearLocal();
}

/** Download everything stored for this account as JSON. */
export async function exportData() {
  const { data, error } = await (await sb()).from('saves').select('key,data,updated_at');
  if (error) return fail(error);
  const blob = new Blob([JSON.stringify({ email: account.user?.email, saves: data }, null, 2)], { type: 'application/json' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'betly-daten.json' });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
