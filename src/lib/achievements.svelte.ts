import { sb, account } from './account.svelte';
import { settings, syncWallet } from './state.svelte';
import { loadCollection } from './cards.svelte';
import { supplies, loadSupplies } from './market.svelte';
import { loadShop, itemName } from './shop.svelte';
import { say } from './ranks.svelte';

export type Achievement = {
  id: string; game: string; kind: 'rounds' | 'streak' | 'wins' | 'score' | 'multi' | 'highwin' | 'highstake' | 'feat'; board: string | null; tier: 1 | 2 | 3;
  goal: number; progress: number; done: boolean; claimed: boolean; reward: number; name_de: string; name_en: string;
  reward_kind: 'shards' | 'credits' | 'tokens' | 'energy'; hidden_card: boolean; card_id: string | null;
  /** Second reward on harder achievements. */
  extra_kind: 'shards' | 'credits' | 'tokens' | 'energy' | null; extra: number;
  title_id: string | null;
};

export const achievements = $state({ list: [] as Achievement[], loaded: false, failed: false, uid: '' });
/** Done but not yet collected. */
export const claimable = () => achievements.list.filter((a) => a.done && !a.claimed).length;

const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
const WHY: Record<string, [string, string]> = {
  login: ['Bitte zuerst anmelden.', 'Please sign in first.'],
  id: ['Diesen Erfolg gibt es nicht.', 'That achievement does not exist.'],
  notyet: ['Ziel noch nicht erreicht.', 'Goal not reached yet.'],
  claimed: ['Schon abgeholt.', 'Already claimed.'],
};
export const achError = (m: string) => (WHY[m] ? L(...WHY[m]) : L('Verbindung zum Server fehlgeschlagen.', 'Could not reach the server.'));

let inflight: Promise<void> | null = null;
export async function loadAchievements(force = false) {
  const uid = account.user?.id;
  if (!uid) return;
  if (achievements.uid !== uid) { achievements.uid = uid; achievements.list = []; achievements.loaded = false; achievements.failed = false; }
  if (inflight && !force) return inflight;
  const run = (async () => {
    try {
      const { data, error } = await (await sb()).rpc('my_achievements');
      if (error) throw error;
      if (account.user?.id !== uid) return;
      achievements.list = (data ?? []).map((r: Achievement) => ({ ...r, goal: Number(r.goal), progress: Number(r.progress), reward: Number(r.reward), extra: Number(r.extra ?? 0) }));
      achievements.failed = false;
    } catch { achievements.failed = true; }
    achievements.loaded = true;
  })().finally(() => { if (inflight === run) inflight = null; });
  inflight = run;
  return run;
}

/** Collects the reward. Returns an error text or null. */
export async function claimAchievement(id: string): Promise<string | null> {
  try {
    const { data, error } = await (await sb()).rpc('claim_achievement', { p_id: id });
    if (error) throw error;
    const r = Array.isArray(data) ? data[0] : data;
    if (supplies.v && r) supplies.v = { ...supplies.v, dust: Number(r.shards ?? supplies.v.dust), energy: Number(r.energy ?? supplies.v.energy), tokens: Number(r.tokens ?? supplies.v.tokens) }; else loadSupplies();
    if (r?.kind === 'credits' || r?.extra_kind === 'credits' || Number(r?.overflow_credits) > 0) syncWallet();
    if (Number(r?.overflow_credits) > 0) say(L(`+${Number(r.overflow_credits).toLocaleString('de-CH')} Credits (Speicher voll)`, `+${Number(r.overflow_credits).toLocaleString('en-US')} credits (storage full)`));
    if (r?.card) loadCollection();
    if (r?.title) { loadShop().catch(() => {}); say(L(`Titel freigeschaltet: ${itemName(r.title)}`, `Title unlocked: ${itemName(r.title)}`)); }
    await loadAchievements(true);
    return null;
  } catch (e) {
    const m = (e as { message?: string })?.message ?? '';
    if (m === 'claimed' || m === 'notyet') await loadAchievements();
    return achError(m);
  }
}

/** Reports a special in-game feat to the server (idempotent, silent on offline). */
export async function recordFeat(id: string) {
  if (!account.user) return;
  try {
    const { data, error } = await (await sb()).rpc('record_feat', { p_id: id });
    if (!error && data) {
      await loadAchievements(true);
      const a = achievements.list.find((x) => x.id === id);
      if (a) say(L(`Erfolg freigeschaltet: ${a.name_de}`, `Achievement unlocked: ${a.name_en}`));
    }
  } catch { /* offline / not yet migrated */ }
}

/** Boards where a lower value is better (time, moves, guesses): done when the best value is at most the goal. */
export const ASC = new Set(['ms-easy', 'ms-medium', 'ms-hard', 'memory-16-normal', 'memory-24-normal', 'memory-36-normal', 'words-daily']);
/** Bar fill 0..1; on lower-is-better boards it fills as the best value comes down to the goal. */
export const fill = (a: Achievement) =>
  a.done ? 1 : !a.goal || !a.progress ? 0 : ASC.has(a.board ?? '') ? Math.min(1, a.goal / a.progress) : Math.min(1, a.progress / a.goal);
/** Progress label, e.g. "42/100" or, on lower-is-better boards, "best 180 s / goal 150 s". */
export const progressText = (a: Achievement) =>
  a.kind === 'multi' ? `×${a.progress} / ×${a.goal}`
  : a.kind === 'feat' ? (a.done ? '1/1' : '0/1')
  : !ASC.has(a.board ?? '') ? `${Math.min(a.progress, a.goal)}/${a.goal}`
  : a.progress ? `${a.progress} → ${a.goal}` : `– → ${a.goal}`;

const FEAT_TEXT: Record<string, [string, string]> = {
  'roulette-feat-zero': ['Eine Runde mit Einsatz auf Grün (0) gewinnen', 'Win a round with a bet on Green (0)'],
  'blackjack-feat-natural': ['Einen natürlichen Blackjack (21 beim Austeilen) treffen', 'Hit a Natural Blackjack on the deal'],
  'blackjack-feat-double': ['Eine verdoppelte Hand gewinnen', 'Win a Doubled Down hand'],
  'blackjack-feat-charlie': ['21 oder ohne Überkaufen mit 5 Karten stehen', 'Reach 21 or stand with 5 cards without busting'],
  'holdem-feat-monster': ['Mit Vierling, Straight Flush oder Royal Flush gewinnen', 'Win a showdown with Four of a Kind, Straight Flush or Royal Flush'],
  'jass-feat-stoeck': ['Stöck (König & Ober/Dame Trumpf) ansagen', 'Score Stöck (Trump King & Queen)'],
  'jass-feat-match': ['Alle 9 Stiche in einer Runde holen (Match)', 'Win all 9 tricks in one round (Match)'],
  'durak-feat-clean': ['Eine Partie gewinnen, ohne jemals Karten aufzunehmen', 'Win a match without ever picking up cards'],
  'durak-feat-dump': ['Dem Gegner mindestens 6 Karten in einem Zug aufdrücken', 'Force an opponent to pick up 6+ cards in one turn'],
  'crossy-feat-highway': ['In einem Lauf 15 Münzen sammeln', 'Collect 15 coins in one run'],
  'g2048-feat-1024': ['Die 1024-Kachel erreichen', 'Reach the 1024 tile'],
  'g2048-feat-2048': ['Die 2048-Kachel erreichen', 'Reach the 2048 tile'],
  'words-feat-octo': ['Eine Arcade-Runde mit 8 Wörtern lösen', 'Solve an 8-word Arcade round'],
  'ships-feat-flawless': ['Gewinnen und höchstens 1 Schiff verlieren', 'Win a match losing at most 1 ship'],
  'slf-feat-perfect': ['Alle Kategorien füllen und zuerst auf Stopp drücken', 'Fill every category and hit Stop first'],
  'doodle-feat-artist': ['Eine Runde Kritzelpost mit voller Punktzahl oder Blitz-Tipp holen', 'Win a round or guess correctly in under 5 s'],
  'tanks-feat-boss': ['Einen Boss-Panzer besiegen', 'Defeat a Boss tank'],
  'tanks-feat-kills': ['Insgesamt 100 gegnerische Panzer zerstören', 'Destroy 100 enemy tanks total'],
  'tetris-feat-quad': ['4 Reihen auf einmal abräumen (Tetris)', 'Clear 4 lines at once (Tetris)'],
  'tetris-feat-versus': ['Ein Tetris-Versus-Match gewinnen', 'Win a Tetris Versus match'],
};

/** Target text per kind (score: per board). */
export const goalText = (a: Achievement) => {
  const g = a.goal;
  if (a.kind === 'rounds') return L(`${g} Runden spielen`, `Play ${g} rounds`);
  if (a.kind === 'streak') return L(`${g} Siege in Folge`, `${g} wins in a row`);
  if (a.kind === 'wins') return L(`${g} Partien gewinnen`, `Win ${g} matches`);
  if (a.kind === 'multi') return L(`Eine Runde mit mindestens ${g}-fachem Einsatz gewinnen`, `Win a round paying at least ${g}× the stake`);
  if (a.kind === 'highwin') return L(`In einer Runde mindestens ${g.toLocaleString('de-CH')} gewinnen`, `Win at least ${g.toLocaleString('en-US')} in a single round`);
  if (a.kind === 'highstake') return L(`Mit mindestens ${g.toLocaleString('de-CH')} Einsatz gewinnen`, `Win a round with at least ${g.toLocaleString('en-US')} stake`);
  if (a.kind === 'feat') return FEAT_TEXT[a.id] ? L(...FEAT_TEXT[a.id]) : L(a.name_de, a.name_en);
  switch (a.board) {
    case 'crossy': return L(`${g} Schritte schaffen`, `Make ${g} steps`);
    case 'snake-daily': return L(`${g} Punkte im Tages-Snake erreichen`, `Reach ${g} points in Daily Snake`);
    case 'ms-easy': return L(`Leicht in höchstens ${g} s lösen`, `Clear easy in ${g} s or less`);
    case 'ms-medium': return L(`Mittel in höchstens ${g} s lösen`, `Clear medium in ${g} s or less`);
    case 'ms-hard': return L(`Schwer in höchstens ${g} s lösen`, `Clear hard in ${g} s or less`);
    case 'memory-16-normal': return L(`16 Karten in höchstens ${g} Zügen`, `16 cards in ${g} moves or less`);
    case 'memory-24-normal': return L(`24 Karten in höchstens ${g} Zügen`, `24 cards in ${g} moves or less`);
    case 'memory-36-normal': return L(`36 Karten in höchstens ${g} Zügen`, `36 cards in ${g} moves or less`);
    case 'words-daily': return g === 1 ? L('Tageswort beim 1. Versuch lösen', 'Solve daily word on the 1st guess') : L(`Tageswort in höchstens ${g} Versuchen`, `Daily word in ${g} guesses or less`);
    case 'tanks-campaign': return L(`Mission ${g} erreichen`, `Reach mission ${g}`);
    case 'tanks-rush': return L(`Welle ${g} erreichen`, `Reach wave ${g}`);
    default: return L(`${g} Punkte erreichen`, `Reach ${g} points`);
  }
};
