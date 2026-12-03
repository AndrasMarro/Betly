# Kartenmotive Serie 1 «Eröffnung» (BTL-01)

Vorlage für die Bildgenerierung mit Gemini oder AntiGravity. Gehört zu `docs/konzept-ranglisten-karten.md`, Abschnitt 4. Die Karten sind eigene Betly-Entwürfe: keine echten Personen, keine fremden Figuren, Logos oder Markennamen.

## Stil-Satz (an jeden Prompt anhängen)

**DE:** «Handgemachtes Diorama aus Karton und Blech, warmes Licht, schlichter Hintergrund, keine Schrift, keine echten Personen, keine Logos. Hochformat 5:7.»

**EN:** "Handmade diorama made of cardboard and tin, warm light, plain background, no text, no real people, no logos. Portrait format 5:7."

Prompt-Muster: `<Motivbeschreibung aus der Tabelle> + Stil-Satz (EN)`.

## Vorgaben

| Punkt | Wert |
|---|---|
| Format | 5:7 hochkant, Export 600 × 840 px |
| Datei | WebP, Qualität 80, unter 60 KB, `src/assets/cards/<id>.webp` |
| Rahmen, Name, Werte | zeichnet der Code (SVG/CSS), nicht ins Bild |
| Full-Art (F) und Gold (G) | Motiv füllt das ganze Bild, der Rahmen liegt darüber; Rand und obere und untere Zone frei von wichtigen Details |
| Kontrolle | Jedes Bild vor dem Einbau von Hand ansehen: keine Schrift, keine erkennbaren Personen oder fremden Figuren |

Seltenheit: C = Common, U = Uncommon, H = Holo-Rare, F = Full-Art, G = Gold (Secret).
Typ-Farbwelt: Panzer oliv, Arcade neon-türkis, Slot rot-gold, Derby grasgrün, Karten bordeaux, Kritzel tinte-blau, Ort grau.

## Karten (80 + 6)

Quellen der Namen: Pferde aus `src/games/horses.ts`, Slot-Symbole aus `src/games/slots.ts` und `src/lib/slotArt.ts`. Die Spezial-Karten zeigen Betly-Ranglisten-Motive.

| Nr. | id | Name DE | Name EN | Gruppe | Typ | Selt. | Motiv (für den Prompt) |
|---|---|---|---|---|---|---|---|
| 001/080 | `tank-hunter` | Jäger | Hunter | Panzer | Panzer | C | A small olive cardboard tank with a long barrel, tracking something off-frame across a sandy table. |
| 002/080 | `tank-dash` | Flitzer | Dasher | Panzer | Panzer | C | A light cardboard tank with a tin fin, tilted forward as if speeding over a ramp. |
| 003/080 | `tank-shadow` | Schatten | Shadow | Panzer | Panzer | C | A dark grey cardboard tank half hidden behind a paper curtain, only the barrel peeking out. |
| 004/080 | `tank-arrow` | Pfeil | Arrow | Panzer | Panzer | C | A slim arrow-shaped cardboard tank with a pointed tin nose, aimed straight ahead. |
| 005/080 | `tank-plow` | Pflug | Plow | Panzer | Panzer | C | A sturdy cardboard tank with a tin plow blade pushing a small heap of sand. |
| 006/080 | `tank-engineer` | Pionier | Pioneer | Panzer | Panzer | C | A cardboard tank with a little tin crane arm lifting a tiny cardboard crate. |
| 007/080 | `tank-sniper` | Scharfschütze | Sharpshooter | Panzer | Panzer | U | A cardboard tank with an extra-long barrel and a tin scope, lying low on a hill of sand. |
| 008/080 | `tank-commander` | Kommandant | Commander | Panzer | Panzer | U | A larger cardboard tank with a tin antenna and a small paper pennant, standing on a crate. |
| 009/080 | `tank-stack` | Kartonstapel | Cardboard Stack | Panzer | Panzer | U | A tall stack of cardboard boxes forming a barricade, with a tiny tank behind it. |
| 010/080 | `tank-column` | Marmorsäule | Marble Column | Panzer | Panzer | U | A cardboard-and-plaster marble column standing alone on a small arena stage. |
| 011/080 | `tank-phantom` | Phantom | Phantom | Panzer | Panzer | H | A translucent paper-and-foil tank that shimmers like a ghost above a dark tabletop. |
| 012/080 | `tank-boss` | Boss | Boss | Panzer | Panzer | H | A huge cardboard tank with riveted tin plates and a heavy double barrel, towering over small tanks. |
| 013/080 | `tank-battle` | Grosse Schlacht | Big Battle | Panzer | Panzer | F | A wide cardboard diorama of many small tanks clashing in a sandy arena, lit from above, filling the whole frame. |
| 014/080 | `tank-fog` | Phantom im Nebel | Phantom in the Fog | Panzer | Panzer | F | A ghostly paper tank emerging from a cotton-wool fog bank, with tiny tin trees around it, filling the whole frame. |
| 015/080 | `arc-chicken` | Huhn | Chicken | Arcade | Arcade | C | A small cardboard chicken hopping across a strip of paper road. |
| 016/080 | `arc-car` | Kartonauto | Cardboard Car | Arcade | Arcade | C | A boxy cardboard car with round tin wheels on a paper road. |
| 017/080 | `arc-tree` | Baum | Tree | Arcade | Arcade | C | A cube-shaped cardboard tree with a green paper crown on a grass strip. |
| 018/080 | `arc-snake` | Schlange | Snake | Arcade | Arcade | C | A segmented cardboard snake curling over a checkered board. |
| 019/080 | `arc-apple` | Apfel | Apple | Arcade | Arcade | C | A shiny red tin apple on a small paper plate. |
| 020/080 | `arc-balloon` | Ballon | Balloon | Arcade | Arcade | C | A bright paper balloon floating up with a tiny cardboard basket. |
| 021/080 | `arc-rocket` | Rakete | Rocket | Arcade | Arcade | U | A cardboard rocket with tin fins on a launch pad of crates. |
| 022/080 | `arc-tower` | Turm | Tower | Arcade | Arcade | U | A tall tower of stacked cardboard blocks, slightly wobbling. |
| 023/080 | `arc-gem` | Minen-Edelstein | Mine Gem | Arcade | Arcade | U | A faceted paper gem in a small cardboard mine cart, lit warmly. |
| 024/080 | `arc-train` | Güterzug | Freight Train | Arcade | Arcade | H | A cardboard freight train with tin wagons crossing a paper bridge. |
| 025/080 | `arc-gold-apple` | Goldapfel | Golden Apple | Arcade | Arcade | H | A golden foil apple glowing on a tiny cardboard pedestal. |
| 026/080 | `arc-liftoff` | Raketenstart | Liftoff | Arcade | Arcade | F | A cardboard rocket leaving its pad with cotton-wool smoke and tin sparks, filling the whole frame. |
| 027/080 | `slot-cherry` | Kirsche | Cherry | Slot | Slot | C | Two glossy red cherries made of painted clay on a small tin tray. |
| 028/080 | `slot-lemon` | Zitrone | Lemon | Slot | Slot | C | A bright yellow lemon made of painted cardboard on a tin tray. |
| 029/080 | `slot-bell` | Glocke | Bell | Slot | Slot | C | A little golden tin bell hanging from a paper ribbon. |
| 030/080 | `slot-amethyst` | Amethyst | Amethyst | Slot | Slot | C | A purple faceted paper gem on a dark velvet scrap. |
| 031/080 | `slot-clover` | Kleeblatt | Clover | Slot | Slot | C | A four-leaf clover cut from green cardboard on a small mossy base. |
| 032/080 | `slot-arsenal` | Arsenal-Kiste | Arsenal Crate | Slot | Slot | C | A small wooden crate of toy cardboard shells with tin tips. |
| 033/080 | `slot-bar` | Barren | Bar | Slot | Slot | U | A stack of tin bars with embossed stripes on a red felt scrap. |
| 034/080 | `slot-ruby` | Rubin | Ruby | Slot | Slot | U | A deep red faceted paper gem catching the light. |
| 035/080 | `slot-comet` | Komet | Comet | Slot | Slot | U | A foil comet with a glittering tail crossing a dark blue cardboard sky. |
| 036/080 | `slot-seven` | Glückssieben | Lucky Seven | Slot | Slot | H | A big red tin number seven with a gold outline, standing upright on a stage. |
| 037/080 | `slot-crown` | Edelsteinkrone | Gem Crown | Slot | Slot | H | A cardboard crown covered in tiny paper gems on a velvet cushion. |
| 038/080 | `slot-swirl` | Sternenwirbel | Star Swirl | Slot | Slot | F | A swirling galaxy of foil stars and paper planets around a glowing wild star, filling the whole frame. |
| 039/080 | `horse-foehnsturm` | Föhnsturm | Foehn Storm | Derby | Derby | C | A cardboard racehorse with a swirling grey paper mane galloping on a green felt track. |
| 040/080 | `horse-alpengluehen` | Alpenglühen | Alpine Glow | Derby | Derby | C | A cardboard racehorse in orange silks with a paper mountain at sunset behind it. |
| 041/080 | `horse-rotkaeppli` | Rotkäppli | Little Red Cap | Derby | Derby | C | A cardboard racehorse with a small red paper cap, trotting on a green felt track. |
| 042/080 | `horse-morgenrot` | Morgenrot | Morning Red | Derby | Derby | C | A pink-coated cardboard racehorse at dawn, with a paper sun rising behind the fence. |
| 043/080 | `horse-silberpfeil` | Silberpfeil | Silver Arrow | Derby | Derby | U | A sleek silver foil racehorse stretched out at full gallop. |
| 044/080 | `horse-donnerhuf` | Donnerhuf | Thunder Hoof | Derby | Derby | U | A dark cardboard racehorse kicking up paper dust under a small cotton-wool thundercloud. |
| 045/080 | `horse-edelweiss` | Edelweiss | Edelweiss | Derby | Derby | H | A white foil racehorse with a paper edelweiss flower on its bridle, on a green felt track. |
| 046/080 | `horse-nebelgeist` | Nebelgeist | Mist Ghost | Derby | Derby | F | A pale cardboard racehorse galloping out of cotton-wool mist at the finish line, filling the whole frame. |
| 047/080 | `card-jass-jack` | Jass-Bauer | Jass Jack | Kartentische | Karten | C | A hand-drawn playing card with a cardboard jack figure, held up on a green felt table. |
| 048/080 | `card-durak-trump` | Durak-Trumpf | Durak Trump | Kartentische | Karten | C | A single card turned face-up beside a draw pile, with a small trump marker. |
| 049/080 | `card-chip` | Chip | Chip | Kartentische | Karten | C | A single round tin casino chip standing on its edge on red felt. |
| 050/080 | `card-chip-stack` | Chip-Stapel | Chip Stack | Kartentische | Karten | C | A neat stack of colorful tin chips on green felt. |
| 051/080 | `card-dice` | Würfel | Die | Kartentische | Karten | C | A single painted wooden die showing a six, on a felt table. |
| 052/080 | `card-felt` | Tischfilz | Felt Table | Kartentische | Karten | C | An empty green felt card table with a small lamp above it. |
| 053/080 | `card-dice-pair` | Doppelwürfel | Double Dice | Kartentische | Karten | U | Two dice caught mid-air above a felt table. |
| 054/080 | `card-royal-row` | Königsreihe | Royal Row | Kartentische | Karten | U | Five hand-drawn cards fanned out in a row, topped by a cardboard king. |
| 055/080 | `card-chip-tower` | Chip-Turm | Chip Tower | Kartentische | Karten | H | A tall, slightly leaning tower of shiny tin chips on a dark table. |
| 056/080 | `card-dealer-hand` | Hand der Bank | Dealer Hand | Kartentische | Karten | F | A cardboard cut-out hand fanning cards over a vast green felt table with chips scattered around, filling the whole frame. |
| 057/080 | `doodle-blob` | Kleckskopf | Blob Head | Kritzelpost und Memory | Kritzel | C | A friendly round ink-blot monster head with two uneven eyes on lined paper. |
| 058/080 | `doodle-legs` | Spinnenbeine | Spider Legs | Kritzelpost und Memory | Kritzel | C | Six thin scribbled legs below a tiny round body on lined paper. |
| 059/080 | `doodle-belly` | Wackelbauch | Wobble Belly | Kritzelpost und Memory | Kritzel | C | A big round wobbly belly with a zigzag pattern, drawn in blue ink. |
| 060/080 | `doodle-pencil` | Stift | Pencil | Kritzelpost und Memory | Kritzel | C | A chewed blue pencil lying on a sheet of scribbles. |
| 061/080 | `doodle-moon` | Memory-Mond | Memory Moon | Kritzelpost und Memory | Kritzel | C | A crescent moon drawn on a square cardboard memory tile. |
| 062/080 | `doodle-star` | Memory-Stern | Memory Star | Kritzelpost und Memory | Kritzel | C | A five-point star drawn on a square cardboard memory tile. |
| 063/080 | `doodle-cyclops` | Einauge | Cyclops Scribble | Kritzelpost und Memory | Kritzel | U | A one-eyed scribble creature grinning over the edge of a notebook page. |
| 064/080 | `doodle-pair` | Memory-Paar | Memory Pair | Kritzelpost und Memory | Kritzel | U | Two matching cardboard memory tiles flipped face-up side by side. |
| 065/080 | `doodle-monster` | Kritzel-Monster | Doodle Monster | Kritzelpost und Memory | Kritzel | H | A tall three-part ink monster with mismatched head, body and legs, on aged paper. |
| 066/080 | `doodle-chain` | Kritzelkette | Doodle Chain | Kritzelpost und Memory | Kritzel | F | A long chain of ink drawings morphing from one creature into the next across a giant sheet, filling the whole frame. |
| 067/080 | `place-lobby` | Lobby | Lobby | Orte | Ort | C | A cozy cardboard casino lobby with a small tin sign and warm lamps, no text. |
| 068/080 | `place-arena` | Panzer-Arena | Tank Arena | Orte | Ort | C | A round sandy cardboard arena seen from above with tiny crates as obstacles. |
| 069/080 | `place-lotto-drum` | Lotto-Trommel | Lotto Drum | Orte | Ort | C | A hand-cranked tin lottery drum filled with numbered paper balls. |
| 070/080 | `place-bonus` | Tagesbonus | Daily Bonus | Orte | Ort | U | A cardboard gift box with a tin bow opening to a soft golden glow. |
| 071/080 | `place-lotto-draw` | Lotto-Ziehung | Lotto Draw | Orte | Ort | U | Colored paper balls rolling down a cardboard chute onto a small stage. |
| 072/080 | `place-vault` | Tresor | Vault | Orte | Ort | H | A heavy tin vault door slightly ajar with warm light spilling out. |
| 073/080 | `rank-cup-bronze` | Bronze-Pokal | Bronze Cup | Ranglisten-Spezial | Ort | C | A small bronze foil cup on a cardboard pedestal. |
| 074/080 | `rank-cup-silver` | Silber-Pokal | Silver Cup | Ranglisten-Spezial | Ort | C | A small silver foil cup on a cardboard pedestal. |
| 075/080 | `rank-stamp` | Stempelkarte | Stamp Card | Ranglisten-Spezial | Ort | C | A cardboard punch card with a few round stamp marks and a rubber stamp beside it. |
| 076/080 | `rank-flag` | Zielflagge | Finish Flag | Ranglisten-Spezial | Ort | U | A checkered cardboard flag on a tin pole at a finish line. |
| 077/080 | `rank-stopwatch` | Stoppuhr | Stopwatch | Ranglisten-Spezial | Ort | U | A round tin stopwatch with a paper dial, lying on a cardboard podium. |
| 078/080 | `rank-cup-gold` | Gold-Pokal | Gold Cup | Ranglisten-Spezial | Ort | H | A large golden foil cup with two handles on a podium. |
| 079/080 | `rank-medal` | Wochensieger-Medaille | Weekly Winner Medal | Ranglisten-Spezial | Ort | H | A big round tin medal on a ribbon, hanging in front of a paper curtain. |
| 080/080 | `rank-hall` | Ruhmeshalle | Hall of Fame | Ranglisten-Spezial | Ort | F | A grand cardboard hall with rows of small cups and medals on shelves, bathed in warm light, filling the whole frame. |
| 081/080 | `tank-boss-gold` | Goldener Boss | Golden Boss | Panzer | Panzer | G | A giant tank in gold foil with a crown-shaped turret, glowing on a black velvet stage. |
| 082/080 | `slot-seven-gold` | Goldene Sieben | Golden Seven | Slot | Slot | G | A huge golden seven made of foil, gleaming in the center of a dark stage. |
| 083/080 | `horse-goldregen` | Goldregen | Golden Rain | Derby | Derby | G | A golden foil racehorse rearing under a shower of tiny gold paper flakes. |
| 084/080 | `card-dice-gold` | Goldener Würfel | Golden Die | Kartentische | Karten | G | A single large golden die floating above a dark green felt table. |
| 085/080 | `doodle-pencil-gold` | Goldener Stift | Golden Pencil | Kritzelpost und Memory | Kritzel | G | A golden pencil drawing a glowing line of ink across dark blue paper. |
| 086/080 | `place-jackpot` | Goldene Ziehung | Golden Draw | Orte | Ort | G | A tin lottery drum overflowing with golden balls and confetti on a dark stage. |

## Nachbesserungen (Runde 1, Dezember 2026)

Für die Panzer gilt zusätzlich der Panzer-Zusatz. Danach wie immer der Stil-Satz (EN) anhängen.

**Panzer-Zusatz (EN):** "Clearly built from corrugated cardboard: visible fluted cardboard edges on the hull and tracks, masking tape strips, brass paper fasteners as rivets, a paper-straw or pencil barrel, hand-painted with uneven matte paint. Toy-like and slightly exaggerated proportions. Not a realistic military scale model, no real tank type, no insignia, no numbers, no flags of real countries."

| id | Problem | Neuer Prompt (EN) |
|---|---|---|
| `tank-hunter` | wirkt wie ein echter Modellbau-Panzer | A small olive cardboard tank with an extra-long pencil barrel, leaning forward as if tracking something off-frame, on a sandy cardboard table with a few cardboard rocks. + Panzer-Zusatz |
| `tank-shadow` | erinnert an einen echten Panzertyp | A dark grey cardboard tank half hidden behind a crumpled paper curtain, only its straw barrel and one cardboard track peeking out, cool shadowy light from the side. + Panzer-Zusatz |
| `tank-dash` | etwas zu realistisch | A small, light cardboard tank with a tin-can fin on the back, launching off a bent cardboard ramp, a little dust of paper confetti behind it. + Panzer-Zusatz |
| `slot-crown` | echte Juwelenkrone, kein Karton | A crown cut from gold cardboard with folded points, decorated with paper gems and foil scraps held by visible glue dots, sitting on a cushion made of folded red felt and cardboard. |
| `place-lotto-draw` | Leimflasche mit markenähnlichem Etikett | Colored crumpled-paper balls rolling down a cardboard chute onto a small cardboard stage with a felt curtain. Craft table background with paper scraps and scissors only, no bottles, no packaging, no labels. |
| `doodle-chain` | 149 KB (Ziel < 60 KB), Motiv zu unruhig | A single loose chain of five ink doodle creatures on a large sheet of paper, each one morphing into the next from left to right, lots of empty white paper around them, calm composition. Export: WebP quality 70, under 60 KB. |

## Phase 10.2: Exklusive Karten pro Spiel (Erfolge)

Je eine exklusive Belohnungskarte pro Spiel (`src/assets/cards/ach-<game>.webp`, 600 × 840 px WebP unter 60 KB). Nicht in Packs, Markt oder Herstellung – nur über die Erfolge des jeweiligen Spiels.

### Top-Spiele (Runde 1)

| id | Spiel | Status | Hinweis / Motiv |
|---|---|---|---|
| `ach-blackjack` | Blackjack | fertig (`46 KB`) | Pik-Ass & Bube aus Pappe mit Blechkrone und Blechchips auf grünem Filz (kleine Eck-Indizes `A` / `J`) |
| `ach-holdem` | Texas Hold'em | fertig (`50.6 KB`) | Zwei gefächerte Königskarten, Blech-Dealer-Button und Chip-Stapel auf dunklem Pokertisch (kleine Eck-Indizes `K` / `Q`) |
| `ach-roulette` | Roulette | fertig (`48.5 KB`) | Geschichteter Papp- und Messingblech-Roulettekessel mit Stahlkugel auf grünem Filz |
| `ach-slots` | Slots | fertig (`57.4 KB`) | Vintage-Spielautomat aus Wellpappe und genietetem Blech mit drei Goldstern-Walzen |
| `ach-rocket` | Rocket | fertig (`49.4 KB`) | Rote Papp-Rakete mit Goldfolien-Abgasstrahl durch Wattewolken vor Sternenpapier |
| `ach-tanks` | Pappkameraden | fertig (`57.5 KB`) | Sieger-Papppanzer mit Bleistift-Rohren, Musterband und Goldlorbeerkranz *(Hinweis: Sockel trägt «CHAMPION», ggf. bei Bedarf nachbessern)* |
| `ach-mines` | Minen | fertig (`50.1 KB`) | 5×5-Wellpapp-Raster mit drei aufgeklappten blauen Papier-Diamanten und einer Stachelmine mit roter Filzfahne |
| `ach-plinko` | Plinko | fertig (`56.7 KB`) | Hochkant-Plinko-Brett aus Wellpappe mit Messingstiften, goldener Blechkugel und beleuchteten Fächern |
| `ach-derby` | Pferderennen | fertig (`48.3 KB`) | Reiterloses Sieger-Papppferd mit Goldfolien-Kranz am Ziel *(Hinweis: Zielfähnchen tragen «FINISH» und «1», ggf. nachbessern)* |
| `ach-jass` | Jass | fertig (`48.4 KB`) | Vier französisch-schweizerische Papp-Jasskarten (Bube/Puur mit Schaufel, Herz, Ecke, Kreuz) neben Schiefertafel, Kreide und grünem Filz auf Holztisch |
| `ach-durak` | Durak | fertig (`39.0 KB`) | Verwitterter Papp-Kartenstapel mit aufrechter, bunt bemalter Narr-/Trumpfkarte unter Blechkrone auf dunklem Holztisch |
| `ach-tetris` | Tetris | fertig (`43.7 KB`) | Bunte geometrische Tetromino-Steine aus Wellpappe und lackiertem Blech in einem offenen Papp-Arcade-Rahmen |
| `ach-g2048` | 2048 | fertig (`55.1 KB`) | 4×4-Schieberahmen aus Pappe mit glänzenden Kupfer-, Silber- und Goldfolien-Kacheln (ohne Zahlen) |
| `ach-snake` | Snake | fertig (`37.5 KB`) | Grüne Papp-Schlange mit kleiner Blechkrone vor Goldfolien-Apfel auf dunklem Raster |
| `ach-crossy` | Retro Crossy Run | fertig (`32.7 KB`) | Blockiges weisses Papphuhn mit kleiner Goldkrone auf Papp-Baumstamm über Papierfluss |
| `ach-minesweeper` | Minesweeper | fertig (`27.2 KB`) | 5×5-Pappkachel-Feld mit aufgeklappten Feldern, roten Fähnchen und freigelegter Blechmine |
| `ach-memory` | Memory | fertig (`52.3 KB`) | Holztisch mit quadratischen Papp-Kärtchen, zwei aufgedeckten goldenen Stern-Kärtchen |
| `ach-words` | Wortjagd | fertig (`49.8 KB`) | Blanke Holz-/Papp-Kreuzwort-Kacheln (ohne Text) neben kleiner Lupe auf Holztisch |
| `ach-baccarat` | Baccarat | fertig (`39.3 KB`) | Zwei Pappkarten auf dunklem Samt-Tablett neben Messing-Kartenschlitten und Chip-Stapeln |
| `ach-threecard` | Three Card Poker | fertig (`54.5 KB`) | Drei gefächerte Königskarten aus Pappe mit kleinen Blech-Kronen und Chip-Stapeln auf grünem Filz |
| `ach-hop` | Hop Street | fertig (`42.8 KB`) | Blockiges Papphuhn mit Blechbrille im Sprung über Pappsteg und blauen Papierbach |
| `ach-keno` | Keno | fertig (`58.8 KB`) | Papp-Keno-Brett mit Zahlenfächern und goldenen Kugeln im diagonalen Treffermuster |
| `ach-scratch` | Rubbellos | fertig (`53.4 KB`) | Papp-Rubbellos mit abgeschabten Silberfolien-Locken, Blechmünze und drei Goldsternen |
| `ach-lotto` | Lotto | fertig (`53.3 KB`) | Handgekurbelter Draht-/Blech-Lottoturm mit geschwungener Papprutsche und bunten/goldenen Kugeln auf rotem Samt |
| `ach-ships` | Schiffe versenken | fertig (`49.7 KB`) | Zwei Miniatur-Flotten aus Wellpappe auf blauem Knitterpapier-Meer mit Watte-Rauch und roten Treffer-Pins |
| `ach-slf` | Stadt Land Fluss | fertig (`46.7 KB`) | Aufgeschlagenes leeres liniertes Heft mit Buntstiften, Mini-Globus, Papierfluss und Papphaus |
| `ach-doodle` | Kritzelpost | fertig (`58.2 KB`) | Papp-Pop-up-Kreatur auf aufgeschlagenem Skizzenbuch neben Füller und Tintenfass |

### Noch offen (`8` Live-Spiele aus Block 2)

`ach-cases` (Kisten), `ach-dice` (Würfel), `ach-wheel` (Glücksrad), `ach-hilo` (Hi-Lo), `ach-tower` (Turm), `ach-coinflip` (Münzwurf), `ach-balloon` (Ballon), `ach-cups` (Hütchenspiel).
