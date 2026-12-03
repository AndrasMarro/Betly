import { sb, account } from './account.svelte';
import { settings, syncWallet } from './state.svelte';
import { loadCollection } from './cards.svelte';
import { supplies, loadSupplies } from './market.svelte';

export type Achievement = {
  id: string; game: string; kind: 'rounds' | 'streak' | 'wins' | 'score' | 'multi'; board: string | null; tier: 1 | 2 | 3;
  goal: number; progress: number; done: boolean; claimed: boolean; reward: number; name_de: string; name_en: string;
  reward_kind: 'shards' | 'credits' | 'tokens' | 'energy'; hidden_card: boolean; card_id: string | null;
  /** Second reward on harder achievements. */
  extra_kind: 'shards' | 'credits' | 'tokens' | 'energy' | null; extra: number;
};

export const achievements = $state({ list: [] as Achievement[], loaded: false, failed: false });
/** Done but not yet collected. */
export const claimable = () => achievements.list.filter((a) => a.done && !a.claimed).length;

const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
const WHY: Record<string, [string, string]> = {
  login: ['Bitte zuerst anmelden.', 'Please sign in first.'],
  id: ['Diesen Erfolg gibt es nicht.', 'That achievement does not exist.'],
  notyet: ['Ziel noch nicht erreicht.', 'Goal not reached yet.'],
  claimed: ['Schon abgeholt.', 'Already claimed.'],
  full: ['Schon 3 von 3: erst etwas verbrauchen, dann abholen.', 'Already 3 of 3: use some first, then claim.'],
};
export const achError = (m: string) => (WHY[m] ? L(...WHY[m]) : L('Verbindung zum Server fehlgeschlagen.', 'Could not reach the server.'));

export async function loadAchievements() {
  if (!account.user) return;
  try {
    const { data, error } = await (await sb()).rpc('my_achievements');
    if (error) throw error;
    achievements.list = (data ?? []).map((r: Achievement) => ({ ...r, goal: Number(r.goal), progress: Number(r.progress), reward: Number(r.reward), extra: Number(r.extra ?? 0) }));
    achievements.failed = false;
  } catch { achievements.failed = true; }
  achievements.loaded = true;
}

/** Collects the reward. Returns an error text or null. */
export async function claimAchievement(id: string): Promise<string | null> {
  try {
    const { data, error } = await (await sb()).rpc('claim_achievement', { p_id: id });
    if (error) throw error;
    const r = Array.isArray(data) ? data[0] : data;
    if (supplies.v && r) supplies.v = { ...supplies.v, dust: Number(r.shards ?? supplies.v.dust), energy: Number(r.energy ?? supplies.v.energy), tokens: Number(r.tokens ?? supplies.v.tokens) }; else loadSupplies();
    if (r?.kind === 'credits' || r?.extra_kind === 'credits') syncWallet();
    if (r?.card) loadCollection();
    await loadAchievements();
    return null;
  } catch (e) {
    const m = (e as { message?: string })?.message ?? '';
    if (m === 'claimed' || m === 'notyet') await loadAchievements();
    return achError(m);
  }
}

/** Boards where a lower value is better (time, moves, guesses): done when the best value is at most the goal. */
export const ASC = new Set(['ms-medium', 'memory-16-normal', 'words-daily']);
/** Bar fill 0..1; on lower-is-better boards it fills as the best value comes down to the goal. */
export const fill = (a: Achievement) =>
  a.done ? 1 : !a.goal || !a.progress ? 0 : ASC.has(a.board ?? '') ? Math.min(1, a.goal / a.progress) : Math.min(1, a.progress / a.goal);
/** Progress label, e.g. "42/100" or, on lower-is-better boards, "best 180 s / goal 150 s". */
export const progressText = (a: Achievement) =>
  a.kind === 'multi' ? `×${a.progress} / ×${a.goal}` : !ASC.has(a.board ?? '') ? `${Math.min(a.progress, a.goal)}/${a.goal}` : a.progress ? `${a.progress} → ${a.goal}` : `– → ${a.goal}`;

/** Target text per kind (score: per board). */
export const goalText = (a: Achievement) => {
  const g = a.goal;
  if (a.kind === 'rounds') return L(`${g} Runden spielen`, `Play ${g} rounds`);
  if (a.kind === 'streak') return L(`${g} Siege in Folge`, `${g} wins in a row`);
  if (a.kind === 'wins') return L(`${g} Partien gewinnen`, `Win ${g} matches`);
  if (a.kind === 'multi') return L(`Eine Runde mit mindestens ${g}-fachem Einsatz gewinnen`, `Win a round paying at least ${g}× the stake`);
  switch (a.board) {
    case 'crossy': return L(`${g} Schritte schaffen`, `Make ${g} steps`);
    case 'ms-medium': return L(`Mittel in höchstens ${g} s lösen`, `Clear medium in ${g} s or less`);
    case 'memory-16-normal': return L(`16 Karten in höchstens ${g} Zügen`, `16 cards in ${g} moves or less`);
    case 'words-daily': return L(`Tageswort in höchstens ${g} Versuchen`, `Daily word in ${g} guesses or less`);
    case 'tanks-campaign': return L(`Mission ${g} erreichen`, `Reach mission ${g}`);
    case 'tanks-rush': return L(`Welle ${g} erreichen`, `Reach wave ${g}`);
    default: return L(`${g} Punkte erreichen`, `Reach ${g} points`);
  }
};
