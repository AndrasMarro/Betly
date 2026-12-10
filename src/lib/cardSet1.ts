export type Rarity = 'common' | 'uncommon' | 'holo' | 'ultra' | 'gold' | 'variant';
export type CardType = 'tank' | 'arcade' | 'slot' | 'derby' | 'cards' | 'doodle' | 'place';
export type CardGroup = 'tank' | 'arcade' | 'slot' | 'derby' | 'cards' | 'doodle' | 'place' | 'rank' | 'ach';

export interface SetCardDef {
  id: string;
  no: number;
  name: [string, string];
  group: CardGroup;
  type: CardType;
  rarity: Exclude<Rarity, 'variant'>;
  power: number;
  /** Zwei gruppenspezifische Werte 1..99 (Labels: STAT_LABELS); bei allen Gruppen gesetzt. */
  stats: [number, number] | null;
  flavor: [string, string];
  /** 2 = exklusive Erfolgs-Karte (sonst Serie 1). */
  series?: 2;
}

export const CARD_GROUPS: Record<CardGroup, [string, string]> = {
  tank: ['Panzer', 'Tanks'],
  arcade: ['Arcade', 'Arcade'],
  slot: ['Slot', 'Slots'],
  derby: ['Derby', 'Derby'],
  cards: ['Kartentische', 'Card Tables'],
  doodle: ['Kritzelpost & Memory', 'Doodle & Memory'],
  place: ['Orte', 'Places'],
  rank: ['Ranglisten-Spezial', 'Leaderboard Specials'],
  ach: ['Exklusiv', 'Exclusive'],
};

export const STAT_LABELS: Record<CardGroup, [[string, string], [string, string]] | null> = {
  tank: [['Feuerkraft', 'Firepower'], ['Panzerung', 'Armor']],
  arcade: [['Tempo', 'Speed'], ['Geschick', 'Skill']],
  slot: [['Glück', 'Luck'], ['Risiko', 'Risk']],
  derby: [['Tempo', 'Speed'], ['Ausdauer', 'Stamina']],
  cards: [['Köpfchen', 'Brains'], ['Glück', 'Luck']],
  doodle: [['Fantasie', 'Imagination'], ['Chaos', 'Chaos']],
  place: [['Atmosphäre', 'Atmosphere'], ['Andrang', 'Crowd']],
  rank: [['Ruhm', 'Fame'], ['Ausdauer', 'Endurance']],
  ach: [['Glanz', 'Shine'], ['Seltenheit', 'Rarity']],
};

const c = (
  no: number,
  id: string,
  name: [string, string],
  group: CardGroup,
  type: CardType,
  rarity: Exclude<Rarity, 'variant'>,
  power: number,
  stats: [number, number] | null,
  flavor: [string, string],
): SetCardDef => ({ no, id, name, group, type, rarity, power, stats, flavor });

/** Serie 1 «Eröffnung» (BTL-01): 80 reguläre Karten + 6 Secret-Gold-Karten. */
export const CARD_SET_1: readonly SetCardDef[] = [
  // Panzer (001–014)
  c(1, 'tank-hunter', ['Jäger', 'Hunter'], 'tank', 'tank', 'common', 34, [40, 35], [
    'Aus Pappe gefaltet, auf Sand gelandet.',
    'Folded from cardboard, landed on sand.',
  ]),
  c(2, 'tank-dash', ['Flitzer', 'Dasher'], 'tank', 'tank', 'common', 31, [38, 25], [
    'Nimmt jede Papp-Rampe mit Vollgas.',
    'Hits every cardboard ramp at full throttle.',
  ]),
  c(3, 'tank-shadow', ['Schatten', 'Shadow'], 'tank', 'tank', 'common', 36, [45, 30], [
    'Nur das Blechrohr schaut hinter dem Vorhang vor.',
    'Only the tin barrel peeks past the curtain.',
  ]),
  c(4, 'tank-arrow', ['Pfeil', 'Arrow'], 'tank', 'tank', 'common', 33, [42, 28], [
    'Spitze Nase aus Blech, immer geradeaus.',
    'Pointed tin nose, always straight ahead.',
  ]),
  c(5, 'tank-plow', ['Pflug', 'Plow'], 'tank', 'tank', 'common', 38, [28, 55], [
    'Schiebt Sandhaufen und Minen einfach beiseite.',
    'Pushes sand piles and mines straight aside.',
  ]),
  c(6, 'tank-engineer', ['Pionier', 'Pioneer'], 'tank', 'tank', 'common', 35, [35, 40], [
    'Baut aus einer Kiste die nächste Deckung.',
    'Builds the next cover from a single crate.',
  ]),
  c(7, 'tank-sniper', ['Scharfschütze', 'Sharpshooter'], 'tank', 'tank', 'uncommon', 54, [78, 30], [
    'Liegt still auf dem Sandhügel und wartet auf den Abpraller.',
    'Waits quietly on the sand hill for the ricochet.',
  ]),
  c(8, 'tank-commander', ['Kommandant', 'Commander'], 'tank', 'tank', 'uncommon', 58, [62, 55], [
    'Mit Blechantenne und Wimpel auf dem Feldherrn-Karton.',
    'Tin antenna and pennant atop the command crate.',
  ]),
  c(9, 'tank-stack', ['Kartonstapel', 'Cardboard Stack'], 'tank', 'tank', 'uncommon', 46, [30, 65], [
    'Wackelige Festung aus Wellpappe und Klebeband.',
    'A wobbly fortress of corrugated board and tape.',
  ]),
  c(10, 'tank-column', ['Marmorsäule', 'Marble Column'], 'tank', 'tank', 'uncommon', 49, [15, 85], [
    'Steht im Weg und prallt jede Kugel sauber ab.',
    'Stands firm and bounces every shell clean off.',
  ]),
  c(11, 'tank-phantom', ['Phantom', 'Phantom'], 'tank', 'tank', 'holo', 74, [82, 48], [
    'Schimmert wie Pauspapier über dem Tisch.',
    'Shimmers like tracing paper above the tabletop.',
  ]),
  c(12, 'tank-boss', ['Boss', 'Boss'], 'tank', 'tank', 'holo', 78, [55, 80], [
    'Genietete Blechplatten und doppeltes Rohr.',
    'Riveted tin plates and a heavy double barrel.',
  ]),
  c(13, 'tank-battle', ['Grosse Schlacht', 'Big Battle'], 'tank', 'tank', 'ultra', 86, [78, 72], [
    'Zwölf Pappkameraden auf engstem Sand.',
    'Twelve cardboard tanks clashing on tight sand.',
  ]),
  c(14, 'tank-fog', ['Phantom im Nebel', 'Phantom in the Fog'], 'tank', 'tank', 'ultra', 88, [80, 62], [
    'Taucht lautlos aus der Watte-Nebelbank auf.',
    'Emerges silently from a bank of cotton mist.',
  ]),

  // Arcade (015–026)
  c(15, 'arc-chicken', ['Huhn', 'Chicken'], 'arcade', 'arcade', 'common', 28, [55, 30], [
    'Die Strasse ist nur ein sehr langer Zebrastreifen.',
    'The road is just one very long crosswalk.',
  ]),
  c(16, 'arc-car', ['Kartonauto', 'Cardboard Car'], 'arcade', 'arcade', 'common', 32, [65, 30], [
    'Kastiges Chassis, runde Blechräder, keine Bremse.',
    'Boxy chassis, round tin wheels, no brakes.',
  ]),
  c(17, 'arc-tree', ['Baum', 'Tree'], 'arcade', 'arcade', 'common', 24, [10, 55], [
    'Steht genau da, wo man abbiegen wollte.',
    'Stands right where you planned to turn.',
  ]),
  c(18, 'arc-snake', ['Schlange', 'Snake'], 'arcade', 'arcade', 'common', 35, [45, 50], [
    'Wird mit jedem Apfel ein Karton-Glied länger.',
    'Grows one cardboard segment per apple.',
  ]),
  c(19, 'arc-apple', ['Apfel', 'Apple'], 'arcade', 'arcade', 'common', 26, [20, 45], [
    'Lackiertes Blech auf einem kleinen Pappteller.',
    'Glossy red tin resting on a paper plate.',
  ]),
  c(20, 'arc-balloon', ['Ballon', 'Balloon'], 'arcade', 'arcade', 'common', 30, [45, 40], [
    'Steigt höher, bis der Mut oder das Papier reisst.',
    'Climbs higher until nerve or paper gives out.',
  ]),
  c(21, 'arc-rocket', ['Rakete', 'Rocket'], 'arcade', 'arcade', 'uncommon', 48, [80, 35], [
    'Drei Blechflossen und viel zu viel Mut.',
    'Three tin fins and far too much nerve.',
  ]),
  c(22, 'arc-tower', ['Turm', 'Tower'], 'arcade', 'arcade', 'uncommon', 51, [30, 70], [
    'Noch eine Etage aus Pappe, bevor alles kippt.',
    'One more cardboard floor before it all tips.',
  ]),
  c(23, 'arc-gem', ['Minen-Edelstein', 'Mine Gem'], 'arcade', 'arcade', 'uncommon', 55, [45, 60], [
    'Glitzert warm in der kleinen Lore — solange nichts knallt.',
    'Glows warmly in the cart — while the mines stay quiet.',
  ]),
  c(24, 'arc-train', ['Güterzug', 'Freight Train'], 'arcade', 'arcade', 'holo', 71, [85, 40], [
    'Rauscht mit Blechwaggons über die Papierbrücke.',
    'Thunders with tin wagons across the paper bridge.',
  ]),
  c(25, 'arc-gold-apple', ['Goldapfel', 'Golden Apple'], 'arcade', 'arcade', 'holo', 69, [50, 70], [
    'Zählt doppelt, wenn man ihn noch vor der Wand erwischt.',
    'Counts double if caught before hitting the wall.',
  ]),
  c(26, 'arc-liftoff', ['Raketenstart', 'Liftoff'], 'arcade', 'arcade', 'ultra', 85, [92, 58], [
    'Watte-Qualm, Blechfunken und kein Zurück mehr.',
    'Cotton smoke, tin sparks, and no turning back.',
  ]),

  // Slot (027–038)
  c(27, 'slot-cherry', ['Kirsche', 'Cherry'], 'slot', 'slot', 'common', 27, [55, 15], [
    'Der kleinste Treffer, aber immer willkommen.',
    'The smallest hit, yet always welcome.',
  ]),
  c(28, 'slot-lemon', ['Zitrone', 'Lemon'], 'slot', 'slot', 'common', 29, [45, 20], [
    'Frisch auf das Blechtablett gemalt.',
    'Freshly painted onto the tin tray.',
  ]),
  c(29, 'slot-bell', ['Glocke', 'Bell'], 'slot', 'slot', 'common', 34, [62, 25], [
    'Klingelt leise, wenn drei Walzen einig sind.',
    'Chimes softly when three reels agree.',
  ]),
  c(30, 'slot-amethyst', ['Amethyst', 'Amethyst'], 'slot', 'slot', 'common', 36, [60, 30], [
    'Gefaltetes Papier auf dunklem Samt.',
    'Folded paper resting on dark velvet.',
  ]),
  c(31, 'slot-clover', ['Kleeblatt', 'Clover'], 'slot', 'slot', 'common', 39, [75, 20], [
    'Vier Blätter, drei Walzen, eine Hoffnung.',
    'Four leaves, three reels, one hope.',
  ]),
  c(32, 'slot-arsenal', ['Arsenal-Kiste', 'Arsenal Crate'], 'slot', 'slot', 'common', 40, [45, 50], [
    'Spielzeug-Granaten mit Blechspitze für die Bonusrunde.',
    'Toy shells with tin tips for the bonus spin.',
  ]),
  c(33, 'slot-bar', ['Barren', 'Bar'], 'slot', 'slot', 'uncommon', 50, [65, 35], [
    'Geprägtes Blech auf rotem Filz.',
    'Embossed tin stacked on red felt.',
  ]),
  c(34, 'slot-ruby', ['Rubin', 'Ruby'], 'slot', 'slot', 'uncommon', 56, [72, 38], [
    'Fängt jedes warme Studio-Licht ein.',
    'Catches every warm studio ray.',
  ]),
  c(35, 'slot-comet', ['Komet', 'Comet'], 'slot', 'slot', 'uncommon', 59, [70, 45], [
    'Zieht einen Glitzerschweif über den Papp-Himmel.',
    'Drags a glittering tail across the cardboard sky.',
  ]),
  c(36, 'slot-seven', ['Glückssieben', 'Lucky Seven'], 'slot', 'slot', 'holo', 76, [85, 50], [
    'Steht aufrecht, als gehöre ihr die ganze Bühne.',
    'Stands upright as if it owns the whole stage.',
  ]),
  c(37, 'slot-crown', ['Edelsteinkrone', 'Gem Crown'], 'slot', 'slot', 'holo', 68, [78, 45], [
    'Papier-Rubine auf rotem Samt.',
    'Paper rubies resting on crimson velvet.',
  ]),
  c(38, 'slot-swirl', ['Sternenwirbel', 'Star Swirl'], 'slot', 'slot', 'ultra', 89, [90, 60], [
    'Alle Papierplaneten drehen sich um den Wild-Stern.',
    'Every paper planet orbits the glowing wild star.',
  ]),

  // Derby (039–046)
  c(39, 'horse-foehnsturm', ['Föhnsturm', 'Foehn Storm'], 'derby', 'derby', 'common', 37, [60, 35], [
    'Staubt den grünen Filz schon beim Start ein.',
    'Kicks dust across the green felt right off the gate.',
  ]),
  c(40, 'horse-alpengluehen', ['Alpenglühen', 'Alpine Glow'], 'derby', 'derby', 'common', 35, [55, 40], [
    'Orange Seide vor einem Berg aus Packpapier.',
    'Orange silks ahead of a paper mountain at dusk.',
  ]),
  c(41, 'horse-rotkaeppli', ['Rotkäppli', 'Little Red Cap'], 'derby', 'derby', 'common', 33, [45, 45], [
    'Klein, rot bemützt und auf der Aussenbahn unterschätzt.',
    'Small, red-capped, and underestimated on the outside.',
  ]),
  c(42, 'horse-morgenrot', ['Morgenrot', 'Morning Red'], 'derby', 'derby', 'common', 34, [52, 40], [
    'Startet, sobald die Pappsonne über dem Zaun aufgeht.',
    'Breaks cleanly as the paper sun clears the fence.',
  ]),
  c(43, 'horse-silberpfeil', ['Silberpfeil', 'Silver Arrow'], 'derby', 'derby', 'uncommon', 57, [85, 30], [
    'Schlanke Silberfolie im vollen Galopp.',
    'Sleek silver foil stretched at full gallop.',
  ]),
  c(44, 'horse-donnerhuf', ['Donnerhuf', 'Thunder Hoof'], 'derby', 'derby', 'uncommon', 55, [70, 45], [
    'Unter der Watte-Gewitterwolke wird es laut.',
    'Things get loud beneath the cotton thundercloud.',
  ]),
  c(45, 'horse-edelweiss', ['Edelweiss', 'Edelweiss'], 'derby', 'derby', 'holo', 73, [78, 52], [
    'Weisse Folie mit Papierblüte am Zaumzeug.',
    'White foil with a paper blossom on its bridle.',
  ]),
  c(46, 'horse-nebelgeist', ['Nebelgeist', 'Mist Ghost'], 'derby', 'derby', 'ultra', 84, [88, 60], [
    'Taucht erst auf der Zielgeraden aus der Watte auf.',
    'Only emerges from the cotton mist at the finish line.',
  ]),

  // Kartentische (047–056)
  c(47, 'card-jass-jack', ['Jass-Bauer', 'Jass Jack'], 'cards', 'cards', 'common', 41, [65, 25], [
    'Trumpf sticht immer — auch aus Karton.',
    'Trump always wins — even cut from cardboard.',
  ]),
  c(48, 'card-durak-trump', ['Durak-Trumpf', 'Durak Trump'], 'cards', 'cards', 'common', 38, [55, 35], [
    'Liegt offen unter dem Stapel und entscheidet das Ende.',
    'Lies face-up under the deck and decides the finish.',
  ]),
  c(49, 'card-chip', ['Chip', 'Chip'], 'cards', 'cards', 'common', 25, [25, 40], [
    'Ein einzelner Blechchip auf rotem Filz.',
    'A single tin chip balanced on red felt.',
  ]),
  c(50, 'card-chip-stack', ['Chip-Stapel', 'Chip Stack'], 'cards', 'cards', 'common', 39, [35, 45], [
    'Sauber gestapelt, bis jemand All-in geht.',
    'Neatly stacked until someone pushes all-in.',
  ]),
  c(51, 'card-dice', ['Würfel', 'Die'], 'cards', 'cards', 'common', 32, [12, 70], [
    'Zeigt eine Sechs — zumindest auf diesem Foto.',
    'Shows a six — at least in this diorama.',
  ]),
  c(52, 'card-felt', ['Tischfilz', 'Felt Table'], 'cards', 'cards', 'common', 28, [45, 20], [
    'Ruhiges Grün unter der kleinen Schreibtischlampe.',
    'Quiet green under the little tabletop lamp.',
  ]),
  c(53, 'card-dice-pair', ['Doppelwürfel', 'Double Dice'], 'cards', 'cards', 'uncommon', 52, [25, 80], [
    'Noch in der Luft ist alles möglich.',
    'Still mid-air, anything is possible.',
  ]),
  c(54, 'card-royal-row', ['Königsreihe', 'Royal Row'], 'cards', 'cards', 'uncommon', 60, [75, 40], [
    'Fünf handgezeichnete Karten in perfekter Folge.',
    'Five hand-drawn cards fanned in unbroken order.',
  ]),
  c(55, 'card-chip-tower', ['Chip-Turm', 'Chip Tower'], 'cards', 'cards', 'holo', 70, [50, 70], [
    'Neigt sich bedenklich, hält aber noch.',
    'Leans dangerously, yet refuses to topple.',
  ]),
  c(56, 'card-dealer-hand', ['Hand der Bank', 'Dealer Hand'], 'cards', 'cards', 'ultra', 87, [85, 65], [
    'Fächert das ganze Blatt lautlos über den Filz.',
    'Fans the whole hand silently across the felt.',
  ]),

  // Kritzelpost und Memory (057–066)
  c(57, 'doodle-blob', ['Kleckskopf', 'Blob Head'], 'doodle', 'doodle', 'common', 29, [45, 40], [
    'Zwei ungleiche Augen auf liniertem Papier.',
    'Two uneven eyes drawn on lined paper.',
  ]),
  c(58, 'doodle-legs', ['Spinnenbeine', 'Spider Legs'], 'doodle', 'doodle', 'common', 31, [35, 50], [
    'Sechs dünne Striche tragen einen viel zu runden Körper.',
    'Six thin scribbles carrying an overly round body.',
  ]),
  c(59, 'doodle-belly', ['Wackelbauch', 'Wobble Belly'], 'doodle', 'doodle', 'common', 34, [35, 45], [
    'Mit Zickzack-Muster in blauer Tinte gezeichnet.',
    'Drawn with a zigzag pattern in blue ink.',
  ]),
  c(60, 'doodle-pencil', ['Stift', 'Pencil'], 'doodle', 'doodle', 'common', 27, [55, 25], [
    'Leicht angekaut, aber voller Ideen.',
    'Slightly chewed, yet full of ideas.',
  ]),
  c(61, 'doodle-moon', ['Memory-Mond', 'Memory Moon'], 'doodle', 'doodle', 'common', 30, [50, 30], [
    'Wo lag gleich das zweite Kärtchen?',
    'Now where did the matching tile go?',
  ]),
  c(62, 'doodle-star', ['Memory-Stern', 'Memory Star'], 'doodle', 'doodle', 'common', 33, [48, 32], [
    'Fünf Zacken auf quadratischer Pappe.',
    'Five points sketched on square cardboard.',
  ]),
  c(63, 'doodle-cyclops', ['Einauge', 'Cyclops Scribble'], 'doodle', 'doodle', 'uncommon', 49, [60, 45], [
    'Grinst über den Rand des Notizhefts.',
    'Grins over the edge of the notebook page.',
  ]),
  c(64, 'doodle-pair', ['Memory-Paar', 'Memory Pair'], 'doodle', 'doodle', 'uncommon', 53, [62, 38], [
    'Zwei Treffer nebeneinander, beim ersten Versuch.',
    'Two matching tiles flipped side by side on the first try.',
  ]),
  c(65, 'doodle-monster', ['Kritzel-Monster', 'Doodle Monster'], 'doodle', 'doodle', 'holo', 72, [70, 60], [
    'Kopf, Bauch und Beine von drei verschiedenen Händen.',
    'Head, belly, and legs drawn by three different hands.',
  ]),
  c(66, 'doodle-chain', ['Kritzelkette', 'Doodle Chain'], 'doodle', 'doodle', 'ultra', 83, [85, 65], [
    'Aus jedem Strich wächst das nächste Wesen.',
    'Each ink line morphs straight into the next creature.',
  ]),

  // Orte (067–072)
  c(67, 'place-lobby', ['Lobby', 'Lobby'], 'place', 'place', 'common', 38, [31, 27], [
    'Hier fängt jede Serie an. Zwischen Neonschild und Papp-Skyline wartet der nächste Tisch auf dich.',
    'Every streak starts right here. Between the neon sign and the paper skyline, the next table is waiting for you.',
  ]),
  c(68, 'place-arena', ['Panzer-Arena', 'Tank Arena'], 'place', 'place', 'common', 42, [30, 34], [
    'Sand, Kisten und acht scharfe Ecken für Abpraller. Wer hier gewinnt, hat die Wand besser gelesen als den Gegner.',
    'Sand, crates, and eight sharp corners for ricochets. Whoever wins here read the wall better than the opponent.',
  ]),
  c(69, 'place-lotto-drum', ['Lotto-Trommel', 'Lotto Drum'], 'place', 'place', 'common', 35, [29, 25], [
    'Handkurbel aus Blech, Kugeln aus Papier. Einmal am Tag dreht sie sich für alle und zieht die Gewinnzahlen.',
    'Hand-cranked tin drum packed with paper balls. Once a day it turns for everyone and draws the winning numbers.',
  ]),
  c(70, 'place-bonus', ['Tagesbonus', 'Daily Bonus'], 'place', 'place', 'uncommon', 47, [33, 39], [
    'Alle fünfzehn Minuten ein warmes Leuchten aus der Kiste. Wer wartet, bekommt etwas Spielgeld zum Weiterspielen.',
    'Every fifteen minutes, a warm glow from the gift box. Those who wait get a little play money to keep going.',
  ]),
  c(71, 'place-lotto-draw', ['Lotto-Ziehung', 'Lotto Draw'], 'place', 'place', 'uncommon', 54, [44, 39], [
    'Bunte Papierkugeln rollen über die Papprutsche. Sechs Zahlen entscheiden, wer heute den Topf teilt.',
    'Colored paper balls rolling down the cardboard chute. Six numbers decide who shares today\'s pot.',
  ]),
  c(72, 'place-vault', ['Tresor', 'Vault'], 'place', 'place', 'holo', 75, [53, 62], [
    'Schwere Blechtür, einen Spalt breit für Gewinner offen. Dahinter liegt, was der Tisch über die Wochen behalten hat.',
    'Heavy tin door left ajar with warm light spilling out. Behind it lies whatever the table has kept over the weeks.',
  ]),

  // Ranglisten-Spezial (073–080)
  c(73, 'rank-cup-bronze', ['Bronze-Pokal', 'Bronze Cup'], 'rank', 'place', 'common', 36, [30, 25], [
    'Der dritte Podestplatz zählt genauso. Wer ihn holt, steht in der Rangliste und hat den Anfang geschafft.',
    'The third step on the podium counts just as much. Whoever takes it is on the leaderboard and has made a start.',
  ]),
  c(74, 'rank-cup-silver', ['Silber-Pokal', 'Silver Cup'], 'rank', 'place', 'common', 41, [29, 34], [
    'Knapp vorbei ist manchmal richtig stark. Nur ein einziger Lauf trennt dich vom obersten Platz.',
    'Just short of first can still be a mighty run. A single attempt separates you from the top spot.',
  ]),
  c(75, 'rank-stamp', ['Stempelkarte', 'Stamp Card'], 'rank', 'place', 'common', 33, [27, 23], [
    'Jeder geprüfte Lauf bekommt einen runden Abdruck. Gestempelt heisst: nachgespielt und für echt befunden.',
    'Every verified run earns one crisp ink stamp. Stamped means replayed and found genuine.',
  ]),
  c(76, 'rank-flag', ['Zielflagge', 'Finish Flag'], 'rank', 'arcade', 'uncommon', 56, [40, 46], [
    'Kariertes Papier am Blechmast: Endspurt. Wer zuerst darunter durchläuft, schreibt seinen Namen aufs Brett.',
    'Checkered paper on a tin pole: final sprint. Whoever crosses beneath it first writes their name on the board.',
  ]),
  c(77, 'rank-stopwatch', ['Stoppuhr', 'Stopwatch'], 'rank', 'place', 'uncommon', 58, [48, 41], [
    'Jede Zehntelsekunde zählt auf dem Server. Geschummelt wird hier nicht, die Uhr läuft für alle gleich.',
    'Every tenth of a second is measured by the server. No cheating here, the clock runs the same for everyone.',
  ]),
  c(78, 'rank-cup-gold', ['Gold-Pokal', 'Gold Cup'], 'rank', 'place', 'holo', 77, [55, 63], [
    'Zwei Henkel, ein Podest, null Zweifel. Der Platz an der Spitze gehört dem, der am Ende vorn liegt.',
    'Two handles, one podium, zero doubt. The top spot belongs to whoever is ahead when the week ends.',
  ]),
  c(79, 'rank-medal', ['Wochensieger-Medaille', 'Weekly Winner Medal'], 'rank', 'place', 'holo', 74, [60, 53], [
    'Verliehen am Montag um Mitternacht Zürcher Zeit. Die Woche endet, das Brett wird archiviert, die Besten bleiben.',
    'Awarded Monday at midnight, Zurich time. The week ends, the board is archived, and the best stay on record.',
  ]),
  c(80, 'rank-hall', ['Ruhmeshalle', 'Hall of Fame'], 'rank', 'place', 'ultra', 91, [65, 74], [
    'Regal um Regal voller Pokale im warmen Licht. Hier stehen alle, die einmal ganz oben waren.',
    'Shelf after shelf of cups bathed in warm light. Everyone who ever reached the very top stands here.',
  ]),

  // Secret-Gold (081–086)
  c(81, 'tank-boss-gold', ['Goldener Boss', 'Golden Boss'], 'tank', 'tank', 'gold', 97, [85, 95], [
    'Hat die Runde schon gewonnen, bevor sie beginnt.',
    'Has won the round before it starts.',
  ]),
  c(82, 'slot-seven-gold', ['Goldene Sieben', 'Golden Seven'], 'slot', 'slot', 'gold', 95, [95, 70], [
    'Glänzt in Goldfolie mitten auf der dunklen Bühne.',
    'Gleams in gold foil at the center of a dark stage.',
  ]),
  c(83, 'horse-goldregen', ['Goldregen', 'Golden Rain'], 'derby', 'derby', 'gold', 96, [90, 75], [
    'Steigt unter einem Schauer winziger Goldflocken.',
    'Rears beneath a shower of tiny gold paper flakes.',
  ]),
  c(84, 'card-dice-gold', ['Goldener Würfel', 'Golden Die'], 'cards', 'cards', 'gold', 94, [70, 92], [
    'Schwebt über dem dunklen Filz und landet immer richtig.',
    'Hovers above dark green felt and always lands right.',
  ]),
  c(85, 'doodle-pencil-gold', ['Goldener Stift', 'Golden Pencil'], 'doodle', 'doodle', 'gold', 93, [92, 70], [
    'Zieht eine leuchtende Tintenlinie über nachtblaues Papier.',
    'Draws a glowing line of ink across dark blue paper.',
  ]),
  c(86, 'place-jackpot', ['Goldene Ziehung', 'Golden Draw'], 'place', 'place', 'gold', 99, [80, 72], [
    'Die Blechtrommel läuft über vor Goldkugeln und Konfetti. Einmal gezogen, gehört der ganze Topf einem einzigen Namen.',
    'The tin drum overflows with golden balls and confetti. Once drawn, the entire pot belongs to a single name.',
  ]),
];

/** Serie 2 «Exklusiv»: je eine Ultra-Karte pro Spiel, nur über Spezial- und Meister-Erfolge (024–026). */
const x = (no: number, game: string, name: [string, string], type: CardType, power: number, stats: [number, number], flavor: [string, string]): SetCardDef =>
  ({ ...c(no, 'ach-' + game, name, 'ach', type, 'ultra', power, stats, flavor), series: 2 });
export const CARD_ACH: readonly SetCardDef[] = [
  x(1, 'blackjack', ['Einundzwanzig', 'Twenty-One'], 'cards', 90, [64, 74], ['Tausend Hände gespielt, und die Karten zählen jetzt für dich.', 'A thousand hands played, and now the cards count for you.']),
  x(2, 'holdem', ['Königspaar', 'Royal Pair'], 'cards', 91, [74, 65], ['Zwei Kronen auf der Hand, und der ganze Tisch wird still.', 'Two crowns in hand, and the whole table goes quiet.']),
  x(3, 'jass', ['Stöckmeister', 'Stöck Master'], 'cards', 90, [64, 74], ['Wer tausend Runden gejasst hat, ruft Stöck schon im Schlaf.', 'After a thousand rounds of Jass you call Stöck in your sleep.']),
  x(4, 'durak', ['Trumpfkrone', 'Trump Crown'], 'cards', 90, [74, 64], ['Nie mehr der Narr am Tisch: der Trumpf gehorcht dir.', 'Never the fool at the table again: trumps obey you.']),
  x(5, 'roulette', ['Messingkessel', 'Brass Wheel'], 'slot', 91, [65, 74], ['Der Kessel dreht sich, die Kugel kennt deinen Namen.', 'The wheel spins, and the ball knows your name.']),
  x(6, 'slots', ['Sternenautomat', 'Star Machine'], 'slot', 92, [75, 66], ['Tausend Hebel gezogen, und jede Walze leuchtet wie ein Stern.', 'A thousand pulls, and every reel shines like a star.']),
  x(7, 'rocket', ['Goldschweif', 'Gold Trail'], 'arcade', 91, [65, 74], ['Zieht einen goldenen Schweif bis ganz nach oben.', 'Leaves a golden trail all the way to the top.']),
  x(8, 'mines', ['Diamantfeld', 'Diamond Field'], 'arcade', 90, [74, 64], ['Unter jedem Feld ein Diamant, wenn man weiss, wo man tritt.', 'A diamond under every tile, if you know where to step.']),
  x(9, 'plinko', ['Messingregen', 'Brass Rain'], 'arcade', 90, [64, 74], ['Tausend Kugeln gefallen, und alle klingen nach Gewinn.', 'A thousand balls dropped, and every one rings like a win.']),
  x(10, 'tanks', ['Lorbeerpanzer', 'Laurel Tank'], 'tank', 93, [76, 66], ['Ein Papp-Veteran mit Lorbeer am Rohr.', 'A cardboard veteran with laurels on its barrel.']),
  x(11, 'derby', ['Siegerpferd', 'Winning Horse'], 'derby', 91, [65, 74], ['Tausend Rennen gelaufen, immer eine Nasenlänge vorn.', 'A thousand races run, always a nose ahead.']),
  x(12, 'baccarat', ['Samtschlitten', 'Velvet Shoe'], 'cards', 90, [74, 64], ['Zwei Karten, ein Paar, und der Schlitten glänzt wie neu.', 'Two cards, a pair, and the shoe shines like new.']),
  x(13, 'threecard', ['Drei Kronen', 'Three Crowns'], 'cards', 91, [65, 74], ['Drei Könige in einer Reihe, so selten wie ein Sternschnuppen-Abend.', 'Three kings in a row, rare as a night of shooting stars.']),
  x(14, 'keno', ['Goldraster', 'Golden Grid'], 'arcade', 90, [74, 64], ['Die Kugeln fallen genau dorthin, wo du sie haben wolltest.', 'The balls land exactly where you wanted them.']),
  x(15, 'scratch', ['Silberlocke', 'Silver Curl'], 'arcade', 90, [64, 74], ['Unter der Folie drei Sterne und ein leises Klingeln.', 'Under the foil, three stars and a quiet chime.']),
  x(16, 'hop', ['Brillenhuhn', 'Goggle Hen'], 'arcade', 90, [74, 64], ['Mit Schutzbrille über jeden Bach, ohne nasse Füsse.', 'Goggles on, over every stream, feet still dry.']),
  x(17, 'crossy', ['Kronenhuhn', 'Crowned Hen'], 'arcade', 91, [65, 74], ['Hundert Schritte weit, und die Krone sitzt noch.', 'A hundred steps on, and the crown still sits tight.']),
  x(18, 'g2048', ['Goldkachel', 'Golden Tile'], 'arcade', 91, [74, 65], ['Kupfer, Silber, Gold: am Ende bleibt nur eine Kachel.', 'Copper, silver, gold: in the end only one tile remains.']),
  x(19, 'tetris', ['Blechturm', 'Tin Stack'], 'arcade', 91, [65, 74], ['Jede Lücke gefüllt, jede Reihe verschwunden.', 'Every gap filled, every row gone.']),
  x(20, 'snake', ['Schlangenkönigin', 'Serpent Queen'], 'arcade', 90, [74, 64], ['So lang, dass sie sich selbst kaum noch sieht.', 'So long she can barely see her own tail.']),
  x(21, 'minesweeper', ['Fähnchenmeister', 'Flag Master'], 'arcade', 90, [64, 74], ['Jede Mine markiert, bevor die Uhr nervös wird.', 'Every mine flagged before the clock gets nervous.']),
  x(22, 'memory', ['Sternenpaar', 'Star Pair'], 'doodle', 90, [74, 64], ['Zwei Sterne, sofort gefunden, als wäre es ein Kinderspiel.', 'Two stars, found at once, as if it were child\'s play.']),
  x(23, 'words', ['Wortlupe', 'Word Lens'], 'arcade', 90, [64, 74], ['Drei Versuche genügen, wenn die Lupe richtig liegt.', 'Three guesses are enough when the lens sits right.']),
  x(24, 'lotto', ['Goldkurbel', 'Golden Crank'], 'place', 91, [74, 65], ['Die Trommel dreht sich, und deine Zahlen rollen heraus.', 'The drum turns, and your numbers roll out.']),
  x(25, 'ships', ['Flottenadmiral', 'Fleet Admiral'], 'place', 91, [65, 74], ['Kein Schiff blieb unentdeckt, keine Welle unberührt.', 'No ship went unfound, no wave untouched.']),
  x(26, 'slf', ['Heftmeister', 'Notebook Master'], 'doodle', 90, [74, 64], ['Jede Spalte gefüllt, bevor der Stift stumpf wird.', 'Every column filled before the pencil goes blunt.']),
  x(27, 'doodle', ['Tintenwesen', 'Ink Creature'], 'doodle', 90, [64, 74], ['Aus einem Klecks wurde ein Wesen, das alle erraten.', 'A blot became a creature everyone guessed.']),
];
/** Alles, was im Inventar liegen kann (Besitz auflösen, anzeigen). Packs, Markt und Wonder Pick bleiben bei CARD_SET_1. */
export const ALL_CARDS: readonly SetCardDef[] = [...CARD_SET_1, ...CARD_ACH];
