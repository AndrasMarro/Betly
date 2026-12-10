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
  'back-copper': ['Kupferblech', 'Copper plate'], 'back-night': ['Nachtblau', 'Night blue'], 'back-silver': ['Silberprägung', 'Silver stamp'], 'back-obsidian': ['Obsidian', 'Obsidian'], 'back-rose': ['Roségold', 'Rose gold'], 'back-gold': ['Goldprägung', 'Gold stamp'],
  'title-collector': ['Sammler', 'Collector'], 'title-highroller': ['Hochstapler', 'High roller'], 'title-lucky': ['Glückspilz', 'Lucky one'], 'title-dealer': ['Kartengeber', 'Dealer'],
  'title-eagle-eye': ['Adlerauge', 'Eagle Eye'], 'title-master-sketcher': ['Meisterzeichner', 'Master Sketcher'],
  'title-bullseye': ['Volltreffer', 'Bullseye'], 'title-card-counter': ['Kartenzähler', 'Card Counter'],
  'title-21-ace': ['21-Ass', 'Ace of 21'], 'title-reel-king': ['Walzenkönig', 'Reel King'],
  'title-unbeatable': ['Unschlagbar', 'Unbeatable'], 'title-poker-shark': ['Pokerhai', 'Poker Shark'],
  'title-punto-banco': ['Punto Banco', 'Punto Banco'], 'title-straight-flush': ['Strassenflush', 'Straight Flush'],
  'title-table-lord': ['Tischherr', 'Table Lord'], 'title-match-maker': ['Match-Macher', 'Sweep Master'],
  'title-long-shot': ['Aussenseiter', 'Long Shot'], 'title-never-fool': ['Nie der Narr', 'Never the Fool'],
  'title-lotto-king': ['Lotto-König', 'Lotto King'], 'title-orbit': ['Raumfahrer', 'Void Walker'],
  'title-prototype': ['Prototyp-Jäger', 'Prototype Hunter'], 'title-mine-master': ['Minenmeister', 'Mine Master'],
  'title-dice-miracle': ['Würfelwunder', 'Dice Miracle'], 'title-frog-king': ['Froschkönig', 'Frog King'],
  'title-edge-hit': ['Randtreffer', 'Edge Hit'], 'title-plinko-legend': ['Plinko-Legende', 'Plinko Legend'],
  'title-top-slice': ['Glücksdreher', 'Wheel Master'], 'title-clairvoyant': ['Hellseher', 'Clairvoyant'],
  'title-number-whisperer': ['Zahlenflüsterer', 'Number Whisperer'], 'title-tower-top': ['Turmkletterer', 'Sky Climber'],
  'title-coin-prophet': ['Münzprophet', 'Coin Prophet'], 'title-last-breath': ['Letzter Atemzug', 'Last Breath'],
  'title-golden-ticket': ['Goldlos', 'Golden Ticket'], 'title-crown-chicken': ['Kronenhuhn', 'Crown Chicken'],
  'title-serpent': ['Schlangenkönig', 'Serpent King'], 'title-sweeper': ['Minenräumer', 'Sweeper'],
  'title-bomb-squad': ['Bombenkommando', 'Bomb Squad'], 'title-2048': ['2048-Meister', '2048 Master'],
  'title-wordsmith': ['Wortschmied', 'Wordsmith'], 'title-oracle': ['Wort-Orakel', 'Word Oracle'],
  'title-eidetic': ['Fotogedächtnis', 'Eidetic'], 'title-fleet-admiral': ['Flottenadmiral', 'Fleet Admiral'],
  'title-lexicon': ['Wandelndes Lexikon', 'Walking Lexicon'], 'title-tank-ace': ['Panzerass', 'Tank Ace'],
  'title-architect': ['Baumeister', 'Block Architect'], 'title-cup-champion': ['Turniersieger', 'Tournament Champion'],
  'frame-silver': ['Silberrahmen', 'Silver frame'], 'frame-gold': ['Goldrahmen', 'Gold frame'], 'frame-neon': ['Neonrahmen', 'Neon frame'],
};
export const UNLOCK_TITLES: { id: string; game: string; pending?: true }[] = [
  { id: 'title-eagle-eye', game: 'cups' }, { id: 'title-master-sketcher', game: 'doodle' },
  { id: 'title-bullseye', game: 'roulette' }, { id: 'title-card-counter', game: 'blackjack' },
  { id: 'title-21-ace', game: 'blackjack', pending: true }, { id: 'title-reel-king', game: 'slots' },
  { id: 'title-unbeatable', game: 'holdem' }, { id: 'title-poker-shark', game: 'holdem', pending: true },
  { id: 'title-punto-banco', game: 'baccarat' }, { id: 'title-straight-flush', game: 'threecard' },
  { id: 'title-table-lord', game: 'jass' }, { id: 'title-match-maker', game: 'jass', pending: true },
  { id: 'title-long-shot', game: 'derby' }, { id: 'title-never-fool', game: 'durak' },
  { id: 'title-lotto-king', game: 'lotto' }, { id: 'title-orbit', game: 'rocket' },
  { id: 'title-prototype', game: 'cases' }, { id: 'title-mine-master', game: 'mines' },
  { id: 'title-dice-miracle', game: 'dice' }, { id: 'title-frog-king', game: 'hop' },
  { id: 'title-edge-hit', game: 'plinko' }, { id: 'title-plinko-legend', game: 'plinko' },
  { id: 'title-top-slice', game: 'wheel' }, { id: 'title-clairvoyant', game: 'hilo' },
  { id: 'title-number-whisperer', game: 'keno' }, { id: 'title-tower-top', game: 'tower' },
  { id: 'title-coin-prophet', game: 'coinflip' }, { id: 'title-last-breath', game: 'balloon' },
  { id: 'title-golden-ticket', game: 'scratch' }, { id: 'title-crown-chicken', game: 'crossy' },
  { id: 'title-serpent', game: 'snake' }, { id: 'title-sweeper', game: 'minesweeper' },
  { id: 'title-bomb-squad', game: 'minesweeper' }, { id: 'title-2048', game: 'g2048' },
  { id: 'title-wordsmith', game: 'words' }, { id: 'title-oracle', game: 'words' },
  { id: 'title-eidetic', game: 'memory' }, { id: 'title-fleet-admiral', game: 'ships' },
  { id: 'title-lexicon', game: 'slf' }, { id: 'title-tank-ace', game: 'tanks' },
  { id: 'title-architect', game: 'tetris' }, { id: 'title-cup-champion', game: 'duel-cup' },
];
export const itemName = (id: string | null | undefined) => (id ? (ITEM_NAMES[id] ? L(...ITEM_NAMES[id]) : id) : '');

export const shop = $state({ list: [] as ShopItem[], unlocked: [] as string[], loaded: false });
/** True if the signed-in player owns the item (cosmetic gates in the browser only). */
export const owns = (id: string) => shop.list.some((i) => i.id === id && i.owned) || shop.unlocked.includes(id);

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
  const c = await sb();
  const [d, ownedRes] = await Promise.all([rpc('shop_list') as Promise<ShopItem[]>, c.from('owned_items').select('item_id')]);
  shop.list = d.map((r) => ({ id: r.id, kind: r.kind, price: Number(r.price), owned: !!r.owned }));
  shop.unlocked = ((ownedRes.data ?? []) as { item_id: string }[]).map((r) => r.item_id);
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
  try {
    await rpc('set_cosmetic', { p_kind: kind, p_item: id });
    if (account.user) {
      if (kind === 'title') account.user.title = id;
      else account.user.frame = id;
    }
    return true;
  } catch { return false; }
}
