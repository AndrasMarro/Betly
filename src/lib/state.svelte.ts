// Global state: settings (localStorage) + play-money wallet (server-side, see below).
import { today as todayNo } from './daily';
import { sb, account } from './account.svelte';
import { say } from './ranks.svelte';
import { book, round2, skillRoom as skillRoomOf, type SkillEntry } from '../games/economy';
import type { Deck } from '../games/jass';
const load = <T extends object>(key: string, def: T): T => {
  try {
    return { ...def, ...JSON.parse(localStorage.getItem(key) || '{}') };
  } catch {
    return def;
  }
};

export type Theme = 'noir' | 'midnight' | 'ivory' | 'ember' | 'jade';
export type CardBack = 'tin' | 'copper' | 'night' | 'silver' | 'obsidian' | 'rose' | 'gold';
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
    // order of the game tiles inside each group
    gameSort: 'az' as 'az' | 'za',
    // compact numbers (10k, 1.25M) instead of full ones
    short: false,
    // card deck for Jass and Durak (older saves: the Jass choice)
    cards: ((): 'classic' | 'de' | 'fr' | 'intl' | 'ru' => { try { return (localStorage.getItem('betly:jass-deck') as 'de') || 'de'; } catch { return 'de'; } })(),
    // the 52-card games have their own choice and start on the drawn standard cards
    cards52: 'classic' as Deck,
    // card back skin (non-default ones need to be bought in the shop)
    cardback: 'tin' as CardBack,
  }),
);

export const START = 10_000;
export const BONUS = 1_000;
export const BONUS_COOLDOWN = 15 * 60_000;
export const BROKE = 100; // below this the dialogs hint at the bonus (no shortcut: same 15 min wait)

// ---------- wallet ----------
// The balance lives on the server (RPCs bet / pay / claim_bonus / my_wallet / import_wallet). The browser books locally
// at once so games feel instant, queues the server calls one after the other and takes over the server's balance
// whenever the queue is empty or a call fails. localStorage is only a display cache.
type W = { balance: number; lastBonus: number; biggestWin: number; rounds: number; day: number; dayPaid: number; skill: SkillEntry[] };
const FRESH = (): W => ({ balance: START, lastBonus: 0, biggestWin: 0, rounds: 0, day: 0, dayPaid: 0, skill: [] });
function loadWallet(): W {
  try {
    const w = JSON.parse(localStorage.getItem('betly:wallet') || '');
    const nums = [w.balance, w.lastBonus, w.biggestWin, w.rounds, w.day ?? 0, w.dayPaid ?? 0];
    if (!nums.every((x) => typeof x === 'number' && Number.isFinite(x) && x >= 0)) return FRESH();
    const skill = Array.isArray(w.skill) && w.skill.every((e: unknown) => Array.isArray(e) && e.length === 2 && e.every((x) => typeof x === 'number' && Number.isFinite(x))) ? w.skill : [];
    return { balance: w.balance, lastBonus: w.lastBonus, biggestWin: w.biggestWin, rounds: w.rounds, day: w.day ?? 0, dayPaid: w.dayPaid ?? 0, skill };
  } catch { return FRESH(); }
}
export const wallet = $state(loadWallet());

$effect.root(() => {
  $effect(() => {
    localStorage.setItem('betly:settings', JSON.stringify(settings));
    document.documentElement.dataset.theme = settings.theme;
    document.documentElement.lang = settings.lang;
  });
  $effect(() => {
    const w: W = { balance: wallet.balance, lastBonus: wallet.lastBonus, biggestWin: wallet.biggestWin, rounds: wallet.rounds, day: wallet.day, dayPaid: wallet.dayPaid, skill: wallet.skill.map((e) => [e[0], e[1]] as SkillEntry) };
    localStorage.setItem('betly:wallet', JSON.stringify(w));
  });
});

const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
const WHY: Record<string, [string, string]> = {
  funds: ['Nicht genug Guthaben.', 'Not enough balance.'],
  rate: ['Zu viele Einsätze in kurzer Zeit.', 'Too many stakes in a short time.'],
  amount: ['Ungültiger Betrag.', 'Invalid amount.'],
  payout: ['Auszahlung vom Server abgelehnt.', 'Payout refused by the server.'],
  round: ['Keine offene Runde.', 'No open round.'],
  early: ['Der Bonus ist noch nicht bereit.', 'The bonus is not ready yet.'],
  game: ['Unbekanntes Spiel.', 'Unknown game.'],
  login: ['Nicht angemeldet.', 'Not signed in.'],
};
const NEED_ONLINE = () => L('Für Einsätze brauchst du eine Verbindung zum Server. Gratis-Modi laufen auch offline.', 'Stakes need a connection to the server. Free modes also work offline.');

const rpc = async (fn: string, args?: object) => {
  const { data, error } = await (await sb()).rpc(fn, args);
  if (error) throw error;
  return data;
};
const row = (d: any) => (Array.isArray(d) ? d[0] : d); // eslint-disable-line @typescript-eslint/no-explicit-any
const setBonus = (t: unknown) => { wallet.lastBonus = typeof t === 'string' ? Date.parse(t) || 0 : 0; };

let q: Promise<unknown> = Promise.resolve();
let pend = 0;
let dirty = false;
/** Queue a server call. fn returns the server's balance (or nothing); it is taken over once nothing else is queued. */
function op(fn: () => Promise<number | undefined>) {
  pend++;
  q = q.then(async () => {
    let bal: number | undefined;
    try { bal = await fn(); }
    catch (e) {
      dirty = true;
      const m = (e as { message?: string })?.message ?? '';
      say(WHY[m] ? L(...WHY[m]) : L('Verbindung zum Server fehlgeschlagen. Guthaben wird neu geladen.', 'Could not reach the server. Reloading your balance.'));
    }
    pend--;
    if (pend > 0) return;
    if (dirty) { dirty = false; try { const w = row(await rpc('my_wallet')); bal = Number(w.balance); setBonus(w.last_bonus); } catch { /* stays as it is */ } }
    if (bal !== undefined && Number.isFinite(bal)) wallet.balance = round2(bal);
  });
  return q;
}

/** Runs fn once every stake and payout so far has reached the server; its errors stay silent. */
export const afterBooked = (fn: () => Promise<unknown>) => { q = q.then(fn).catch(() => {}); };

/** After sign-in, account change and on focus: bring in the local balance once (new accounts), then take over the server's wallet. */
export function syncWallet() {
  op(async () => {
    await new Promise((r) => setTimeout(r, 0)); // never call the client inside its own auth callback
    let w = row(await rpc('my_wallet'));
    if (!w.imported) {
      try { await rpc('import_wallet', { p_local: round2(wallet.balance) }); w = row(await rpc('my_wallet')); } catch { /* server keeps its own balance */ }
    }
    setBonus(w.last_bonus);
    return Number(w.balance);
  });
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && account.user) syncWallet(); });

/** The game id on the server = first segment of the route. */
const gameId = () => location.hash.slice(2).split('?')[0].split('/')[0];

// stake taken but round not yet settled (warns before leaving mid-round)
// ponytail: credit() mid-round clears the warning too
export const risk = $state({ amt: 0 });

/** Free skill-game allowance of the current hour (display; the server enforces its own window). */
export const skillRoom = (now = Date.now()) => skillRoomOf(wallet.skill, now);

/** Book a payout through the pure economy rules (display of the skill allowance); returns the amount added locally and the cut. */
function bookPayout(net: number, skill: boolean) {
  const now = Date.now();
  const r = book(wallet, { net, staked: risk.amt, skill, daily: false, rate: 0, now, day: todayNo() });
  Object.assign(wallet, r.state);
  if (r.cut > 0) ui.capped = { amt: r.cut, id: now };
  return r;
}

/** Send a payout to the server (no call for 0). The server may pay less (hourly window); then its balance wins. */
function payOut(net: number, localCut: number, onPaid?: (paid: number, bonus: number) => void) {
  if (!(net > 0)) return;
  const g = gameId(), amt = round2(net);
  // all slot machines book as 'slots'; the server needs the machine for the slot of the day
  const m = g === 'slots' ? new URLSearchParams(location.hash.split('?')[1]).get('m') : null;
  op(async () => {
    const r = row(await rpc('pay', { p_game: g, p_amt: amt, ...(m && { p_machine: m }) }));
    const cut = round2(amt - Number(r.paid));
    onPaid?.(Number(r.paid), Number(r.bonus) || 0);
    if (Number(r.bonus) > 0) say(L(`Tagesspiel-Bonus: +${fmt(Number(r.bonus))}`, `Daily game bonus: +${fmt(Number(r.bonus))}`));
    if (cut - localCut > 0.005) say(L(`Gewinnfenster der Stunde erreicht: ${fmt(cut)} nicht ausgezahlt.`, `Hourly win window reached: ${fmt(cut)} not paid.`));
    return Number(r.balance);
  });
}

/** Apply the gross payout of a finished round (the stake was already taken off). onPaid: what the server really booked, with the daily bonus. */
export function settle(net: number, won = 0, skill = false, onPaid?: (paid: number, bonus: number) => void) {
  if (!Number.isFinite(net) || !Number.isFinite(won) || won < 0) throw new Error('invalid result');
  const r = bookPayout(net, skill);
  won = Math.max(0, won - r.cut);
  wallet.balance = Math.max(0, round2(wallet.balance + r.gain));
  wallet.rounds++;
  risk.amt = 0;
  if (won > wallet.biggestWin) wallet.biggestWin = won;
  payOut(net, r.cut, onPaid);
}

/** Take a stake off the balance up front (arcade games pay back via settle(win, win)). Needs the server; throws without it. */
export function stake(amt: number) {
  if (!Number.isFinite(amt)) throw new Error('invalid stake');
  amt = round2(amt);
  // a stake must be a real amount of at least 1 that you can afford; anything else stops the round
  if (amt < 1 || amt > wallet.balance + 1e-9) throw new Error('invalid stake');
  if (!account.user || navigator.onLine === false) { say(NEED_ONLINE()); throw new Error('offline'); }
  wallet.balance = round2(wallet.balance - amt);
  risk.amt += amt;
  const g = gameId();
  op(async () => Number(await rpc('bet', { p_game: g, p_amt: amt })));
}

/** Return chips to the balance (e.g. cashing out a poker stack). skill: the amount counts as profit against the hourly allowance. */
export function credit(amt: number, skill = false) {
  if (!Number.isFinite(amt) || amt < 0) throw new Error('invalid credit');
  const r = bookPayout(amt, skill);
  wallet.balance = round2(wallet.balance + r.gain);
  risk.amt = 0;
  payOut(amt, r.cut);
}

export const bonusReadyIn = (now: number) => Math.max(0, wallet.lastBonus + BONUS_COOLDOWN - now);

export function claimBonus() {
  if (bonusReadyIn(Date.now()) > 0) return false;
  if (!account.user || navigator.onLine === false) { say(NEED_ONLINE()); return false; }
  wallet.balance = round2(wallet.balance + BONUS);
  wallet.lastBonus = Date.now();
  op(async () => {
    const r = row(await rpc('claim_bonus'));
    setBonus(r.last_bonus);
    return Number(r.balance);
  });
  return true;
}

/** Collect a daily-lotto prize on the server (once per day); resolves with the paid amount. */
export function claimLotto(day: string) {
  return new Promise<number>((resolve, reject) => {
    op(async () => {
      try {
        const prize = Number(await rpc('claim_daily_lotto', { p_day: day })) || 0;
        const w = row(await rpc('my_wallet'));
        setBonus(w.last_bonus);
        if (prize > wallet.biggestWin) wallet.biggestWin = prize;
        resolve(prize);
        return Number(w.balance);
      } catch (e) { reject(e); throw e; }
    });
  });
}

/** Number for display. `full` forces the exact value (credits window); short numbers are for display only, never for inputs. */
export const fmt = (n: number, full = false) => {
  const de = settings.lang === 'de';
  const nf = (x: number, d: number) => new Intl.NumberFormat(de ? 'de-CH' : 'en-US', { maximumFractionDigits: d }).format(x);
  const a = Math.abs(n);
  if (full || !settings.short || a < 1000) return nf(n, 2);
  const [div, suf] = a >= 1e9 ? [1e9, de ? ' Mrd.' : 'B'] : a >= 1e6 ? [1e6, de ? ' Mio.' : 'M'] : [1e3, 'k'];
  return nf(Math.trunc((n / div) * 100) / 100, 2) + suf;
};

export const ui = $state({ search: false, credits: false, settings: false, account: false, signedIn: false, friendUid: null as string | null, tradeTo: null as string | null, nameAsk: null as null | ((ok: boolean) => void), welcome: false, capped: null as null | { amt: number; id: number }, ask: null as null | { title: string; text: string; yes: string; no: string; done: (ok: boolean) => void } });
/** In-app yes/no question (rendered by Dialogs.svelte). A second question answers the first with no. */
export const ask = (q: { title: string; text: string; yes: string; no: string }) =>
  new Promise<boolean>((resolve) => { ui.ask?.done(false); ui.ask = { ...q, done: (ok) => { ui.ask = null; resolve(ok); } }; });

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
