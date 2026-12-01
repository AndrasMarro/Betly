// Global persisted state: settings + play-money wallet (localStorage only, nothing leaves the browser).
import { isDaily, dailySlot, DAILY_BONUS, today as todayNo } from './daily';
import { book, adoptable, round2, skillRoom as skillRoomOf, type SkillEntry } from '../games/economy';
import type { Deck } from '../games/jass';
const load = <T extends object>(key: string, def: T): T => {
  try {
    return { ...def, ...JSON.parse(localStorage.getItem(key) || '{}') };
  } catch {
    return def;
  }
};

export type Theme = 'noir' | 'midnight' | 'ivory';
export type Lang = 'de' | 'en';

export const settings = $state(
  load('betly:settings', {
    theme: 'noir' as Theme,
    lang: (navigator.language?.toLowerCase().startsWith('de') ? 'de' : 'en') as Lang,
    bots: true,
    sound: true,
    music: true,
    sfxVol: 0.7,
    musicVol: 0.5,
    name: 'Player-' + Math.floor(1000 + Math.random() * 9000),
    accepted: false,
    // card deck for Jass and Durak (older saves: the Jass choice)
    cards: ((): 'classic' | 'de' | 'fr' | 'intl' | 'ru' => { try { return (localStorage.getItem('betly:jass-deck') as 'de') || 'de'; } catch { return 'de'; } })(),
    // the 52-card games have their own choice and start on the drawn standard cards
    cards52: 'classic' as Deck,
  }),
);

export const START = 10_000;
export const BONUS = 1_000;
export const BONUS_COOLDOWN = 15 * 60_000;
export const BROKE = 100; // below this the dialogs hint at the bonus (no shortcut: same 15 min wait)

// ---------- wallet integrity ----------
// The wallet lives in localStorage, so it is sealed with a checksum over its values and a per-browser salt.
// Editing the stored balance by hand breaks the seal and the wallet starts over. (Without a server this
// cannot be perfect, but casual edits and console tricks no longer work.)
const SALT_KEY = 'betly:id';
const salt = (() => {
  try {
    let v = localStorage.getItem(SALT_KEY);
    if (!v) { v = Array.from(crypto.getRandomValues(new Uint32Array(4)), (x) => x.toString(36)).join(''); localStorage.setItem(SALT_KEY, v); }
    return v;
  } catch { return 'betly'; }
})();
type W = { balance: number; lastBonus: number; biggestWin: number; rounds: number; ver: number; day: number; dayPaid: number; skill: SkillEntry[] };
function hash(str: string) {
  // cyrb53-style hash: small, fast, good enough as a tamper seal
  let h1 = 0xdeadbeef ^ 7, h2 = 0x41c6ce57 ^ 7;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
const seal = (w: W) => hash(`${w.balance}|${w.lastBonus}|${w.biggestWin}|${w.rounds}|${w.ver}|${w.day}|${w.dayPaid}|${JSON.stringify(w.skill)}|${salt}|b4tly`);
// seal of the earlier format (four values): wallets saved before the economy update stay valid once
const sealV3 = (w: W) => hash(`${w.balance}|${w.lastBonus}|${w.biggestWin}|${w.rounds}|${salt}|b3tly`);
const FRESH = (): W => ({ balance: START, lastBonus: 0, biggestWin: 0, rounds: 0, ver: 0, day: 0, dayPaid: 0, skill: [] });
export let tampered = false;
/** Check and fill a stored wallet; null if invalid or the seal is wrong. */
function parseWallet(raw: string | null, allowLegacy: boolean): W | null {
  try {
    if (!raw) return null;
    const w = JSON.parse(raw);
    const nums = [w.balance, w.lastBonus, w.biggestWin, w.rounds, w.ver ?? 0, w.day ?? 0, w.dayPaid ?? 0];
    if (!nums.every((x) => typeof x === 'number' && Number.isFinite(x) && x >= 0)) return null;
    if (w.skill !== undefined && !(Array.isArray(w.skill) && w.skill.every((e: unknown) => Array.isArray(e) && e.length === 2 && e.every((x) => typeof x === 'number' && Number.isFinite(x))))) return null;
    const full: W = { ...FRESH(), balance: w.balance, lastBonus: w.lastBonus, biggestWin: w.biggestWin, rounds: w.rounds, ver: w.ver ?? 0, day: w.day ?? 0, dayPaid: w.dayPaid ?? 0, skill: w.skill ?? [] };
    if (w.ver !== undefined) return w.sig === seal(full) ? full : null;
    // no ver: earlier format. Accept a valid old seal, or (once) wallets from before any seal existed
    const legacy = w.sig === undefined && allowLegacy && !localStorage.getItem('betly:sealed');
    return legacy || w.sig === sealV3(full) ? full : null;
  } catch { return null; }
}
function loadWallet() {
  const raw = localStorage.getItem('betly:wallet');
  const w = parseWallet(raw, true);
  if (w) return w;
  if (raw) tampered = true;
  return FRESH();
}
export const wallet = $state(loadWallet());

/** Take over a newer valid wallet from another tab (or from storage before booking). */
function adopt(raw: string | null) {
  const w = parseWallet(raw, false);
  if (w && adoptable(wallet.ver, w.ver, true)) Object.assign(wallet, w);
}
const syncWallet = () => { try { adopt(localStorage.getItem('betly:wallet')); } catch { /* storage blocked */ } };
window.addEventListener('storage', (e) => { if (e.key === 'betly:wallet') adopt(e.newValue); });

$effect.root(() => {
  $effect(() => {
    localStorage.setItem('betly:settings', JSON.stringify(settings));
    document.documentElement.dataset.theme = settings.theme;
    document.documentElement.lang = settings.lang;
  });
  $effect(() => {
    const w: W = { balance: wallet.balance, lastBonus: wallet.lastBonus, biggestWin: wallet.biggestWin, rounds: wallet.rounds, ver: wallet.ver, day: wallet.day, dayPaid: wallet.dayPaid, skill: wallet.skill.map((e) => [e[0], e[1]] as SkillEntry) };
    localStorage.setItem('betly:wallet', JSON.stringify({ ...w, sig: seal(w) }));
    localStorage.setItem('betly:sealed', '1');
  });
});

// stake taken but round not yet settled (warns before leaving mid-round)
// ponytail: credit() mid-round clears the warning too; per-round tracking comes with open_round in phase 4
export const risk = $state({ amt: 0 });

/** Free skill-game allowance of the current hour. */
export const skillRoom = (now = Date.now()) => skillRoomOf(wallet.skill, now);

/** Book a payout through the pure economy rules; returns the amount to add to the balance and the extra. */
function bookPayout(net: number, skill: boolean, daily: boolean) {
  const now = Date.now();
  const r = book(wallet, { net, staked: risk.amt, skill, daily, rate: DAILY_BONUS, now, day: todayNo() });
  Object.assign(wallet, r.state);
  if (r.cut > 0) ui.capped = { amt: r.cut, id: now };
  if (r.extra > 0) ui.bonus = { amt: r.extra, id: now };
  return r;
}

/** Apply the net result of a finished round (stake already included). The game of the day adds a capped bonus on net profit. */
export function settle(net: number, won = 0, skill = false) {
  if (!Number.isFinite(net) || !Number.isFinite(won) || won < 0) throw new Error('invalid result');
  syncWallet();
  const [route, query = ''] = location.hash.slice(2).split('?');
  const machine = route === 'slots' && new URLSearchParams(query).get('m');
  const r = bookPayout(net, skill, won > 0 && (isDaily(route.split('/')[0]) || machine === dailySlot()));
  won = Math.max(0, won - r.cut) + r.extra;
  wallet.balance = Math.max(0, round2(wallet.balance + r.gain));
  wallet.rounds++;
  wallet.ver++;
  risk.amt = 0;
  if (won > wallet.biggestWin) wallet.biggestWin = won;
}

/** Take a stake off the balance up front (arcade games pay back via settle(win, win)). */
export function stake(amt: number) {
  syncWallet();
  // a stake must be a real, positive amount you can afford; anything else stops the round
  if (!Number.isFinite(amt) || amt <= 0 || amt > wallet.balance + 1e-9) throw new Error('invalid stake');
  wallet.balance = round2(wallet.balance - amt);
  wallet.ver++;
  risk.amt += amt;
}

/** Return chips to the balance (e.g. cashing out a poker stack). skill: the amount counts as profit against the hourly allowance. */
export function credit(amt: number, skill = false) {
  if (!Number.isFinite(amt) || amt < 0) throw new Error('invalid credit');
  syncWallet();
  wallet.balance = round2(wallet.balance + bookPayout(amt, skill, false).gain);
  wallet.ver++;
  risk.amt = 0;
}

export const bonusReadyIn = (now: number) => Math.max(0, wallet.lastBonus + BONUS_COOLDOWN - now);

export function claimBonus() {
  syncWallet();
  if (bonusReadyIn(Date.now()) > 0) return false;
  wallet.balance += BONUS;
  wallet.lastBonus = Date.now();
  wallet.ver++;
  return true;
}

export function resetWallet() {
  Object.assign(wallet, { ...FRESH(), ver: wallet.ver + 1 });
}

export const fmt = (n: number) =>
  new Intl.NumberFormat(settings.lang === 'de' ? 'de-CH' : 'en-US', { maximumFractionDigits: 2 }).format(n);

export const ui = $state({ search: false, credits: false, settings: false, account: false, signedIn: false, nameAsk: null as null | ((ok: boolean) => void), welcome: false, bonus: null as null | { amt: number; id: number }, capped: null as null | { amt: number; id: number } });

let pending: Promise<boolean> | null = null;
/** Show the name dialog. welcome = first screen of a session (cannot be cancelled). Concurrent calls share one dialog. */
export function askName(welcome = false) {
  if (!welcome && ui.signedIn) return Promise.resolve(true); // signed in: the account's name is used
  if (welcome) ui.welcome = true;
  return (pending ??= new Promise<boolean>((resolve) => {
    ui.nameAsk = (ok) => {
      pending = null;
      ui.nameAsk = null;
      ui.welcome = false;
      resolve(ok);
    };
  }));
}
