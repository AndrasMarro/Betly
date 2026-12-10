# Konzept Kartenset Serie 3 «Bleiglas»

Stand: 10.12.2026, **entschieden: Bleiglas**. Die Bilder erzeugt Andras selbst mit FLUX (eigener Chat); Bilder lokal mit **FLUX 3 Image Klein**, Rahmen, Name und Werte zeichnet weiterhin der Code.

## Idee

Serie 1 ist Karton und Blech bei warmem Licht. Serie 3 ist das Gegenteil: **leuchtende Bleiglasfenster im dunklen Raum**. Thema ist eine Kathedrale des Spiels, in der jedes Fenster eine Figur aus der Betly-Welt zeigt, nachts, wenn die Tische leer sind.

Warum der Stil passt:
- Er hält ohne Training zusammen: dicke Bleiruten, satte Farbflächen und schwarzer Grund beschreiben sich in jedem Prompt gleich.
- Er bleibt bei 600 × 840 px und kleinem Vorschaubild lesbar.
- Er passt zur Karte: Holo wird irisierendes Glas, Gold wird Blattgold.


## Seltenheit sieht man im Glas

| Seltenheit | Anzahl | Glas |
|---|---|---|
| Common | 20 | zwei bis drei Farben, einfaches Spitzbogenfenster |
| Uncommon | 10 | fünf Farben, verzierter Rand |
| Holo | 6 | Opalglas mit Regenbogenschimmer |
| Full-Art | 4 | randloses Rosettenfenster, Lichtstrahlen in den Raum |
| Gold (Secret) | 2 | Blattgold, weisses Gegenlicht |

42 Karten: klein genug, um jedes Bild von Hand zu prüfen und auszuwählen.

## Die 42 Motive (vier Fraktionen)

Jede Fraktion hat eine Leitfarbe und zwei Werte (für Karte und Quartett-Duell).

**Die Wache** (Rubinrot, Werte «Mut» und «Standhaftigkeit»)
C: Kartonritter · Torwächter mit Dosendeckel-Schild · Trommler · Laternenträger · Bogenschützin aus Wäscheklammern
U: Zwillingstürme · Fahnenträger-Fuchs
H: Der Blechdrache · F: Belagerung im Mondlicht · G: Der letzte Wächter

**Die Spieler** (Smaragdgrün, «Köpfchen» und «Glück»)
C: Eule mit Kartenfächer · Dachs am Würfelbecher · Frosch mit Münze · Krähe mit Dominostein · Maus auf dem Chipstapel
U: Die Kartenlegerin (Katze) · Der Bankhalter (Schildkröte) · Der Zocker (Waschbär)
H: Das vierblättrige Reh · H: Die Roulette-Spinne · F: Das Fest der Trümpfe

**Die Läufer** (Saphirblau, «Tempo» und «Ausdauer»)
C: Huhn an der Strasse · Hase im Sprung · Schnecke mit Startnummer · Rennpferd · Libelle
U: Die Nachtkutsche · Der Seiltänzer-Gecko
H: Der Kometenfuchs · F: Das grosse Rennen · G: Das Ross aus Morgenlicht

**Die Tüftler** (Bernstein, «Fantasie» und «Chaos»)
C: Uhrwerk-Käfer · Tintenfisch mit Stiften · Raupe aus Bausteinen · Motte an der Glühbirne · Igel mit Zahnrädern
U: Der Automatenbauer (Biber) · Die Sternguckerin (Fledermaus) · Das Memory-Chamäleon
H: Die Spieluhr · H: Der Papierwal · F: Die Werkstatt unter den Sternen

## Prompt-Aufbau

Klein ist auf ausführliche Szenenbeschreibungen trainiert, Stichwörter geben Einheitsbrei. Wir schreiben darum selbst volle Beschreibungen und schalten den mitgelieferten Prompt-Erweiterer ab (spart viel Speicher und hält den Stil ruhig).

```text
A leaded stained glass window, portrait format, seen straight on in a dark stone room at night.
Thick black lead came separates flat panes of saturated coloured glass with subtle bubbles and ripples.
The subject: {MOTIV: Figur, Haltung, Material, Position}.
Dominant glass colour {LEITFARBE}, supported by {NEBENFARBEN}; {GLAS DER SELTENHEIT}.
Soft backlight comes through the glass and spills faint coloured light onto the stone sill.
The figure is centred and large, the top and bottom tenth stay calm. No text, no letters, no numbers, no logos, no real people.
```

Negative Prompts gibt es beim distillierten Modell nicht, Verbote stehen darum im Satz selbst.

## Stil festhalten

1. Zuerst **eine Ankerkarte je Fraktion** erzeugen, 8 bis 12 Varianten, die beste wählen.
2. Alle weiteren Karten der Fraktion mit dieser Ankerkarte als **Referenzbild** erzeugen («gleiche Glasart, Rahmung und Lichtstimmung wie das Referenzbild, neues Motiv»). Ein, höchstens zwei Referenzbilder.
3. **Keine LoRA:** Laut Lizenz sind trainierte Ableitungen nur nicht-kommerziell nutzbar.

## Ablauf und Technik

| Schritt | Einstellung |
|---|---|
| Modell | `black-forest-labs/flux-3-image-klein` (distilliert), 16 Schritte, ohne Guidance |
| Auflösung | 1024 × 1440 erzeugen (5:7), auf 600 × 840 verkleinern. Die Modellkarte nennt keine Formate, bitte beim ersten Bild prüfen |
| Auswahl | 4 Seeds je Karte, Seed der Gewinnerin notieren |
| Export | WebP Qualität 80, unter 60 KB, `src/assets/cards/<id>.webp` |
| Kontrolle | jedes Bild ansehen: keine Schrift, keine fremden Figuren, Hände und Pfoten in Ordnung |

Skript-Skizze (ungetestet), liest `serie3.json` mit `[{ "id": "...", "prompt": "...", "ref": "..." }]`:

```python
import json, torch
from diffusers import ModularPipeline
from diffusers.utils import load_image

pipe = ModularPipeline.from_pretrained("black-forest-labs/flux-3-image-klein")
pipe.load_components(dtype={"vae": torch.float32, "default": torch.bfloat16})
pipe.blocks.sub_blocks.pop("prompt_upsampler")  # unsere Prompts sind schon vollständig
pipe.to("cuda")

for card in json.load(open("serie3.json", encoding="utf-8")):
    extra = {"image": load_image(card["ref"])} if card.get("ref") else {}
    for seed in range(1, 5):
        img = pipe(prompt=card["prompt"], generator=torch.Generator().manual_seed(seed), output="images", **extra)[0]
        img.save(f"out/{card['id']}-{seed}.png")
```

## Hardware

Erzeugung läuft bei Andras (eigener Chat/Rechner). Für das Repo zählt nur das Ergebnis: Bilder nach Ablieferung-Regeln oben.

## Lizenz

FLUX Kommunity License: Bilder dürfen genutzt werden, solange der Jahresumsatz unter 5 Mio. USD liegt. Bedingungen: Bilder vor der Veröffentlichung prüfen und, wo gesetzlich verlangt, als KI-erzeugt kennzeichnen (Vorschlag: eine Zeile auf der Anleitungsseite der Karten). Gewichte nicht ins Repo, die Marke FLUX nicht im Spiel verwenden. Keine Rechtsberatung.

## Einbau (mein Teil, nach den Bildern)

Migration mit den 42 Karten und eigenem Pack «Bleiglas», Texte DE/EN, Album-Reiter für Serie 3, Rahmen in Bleirute. Preise und Chancen rechne ich vorher nach.

## Ablieferung an das Repo

1. Bilder als `src/assets/cards/<id>.webp` (600 × 840, WebP Q80, < 60 KB), Dateiname = Karten-ID (Vorschlag: `s3-<fraktion>-<nr>`, z. B. `s3-wache-01`).
2. Dazu `docs/serie3.json` mit `[{ "id", "name_de", "name_en", "fraktion", "seltenheit", "seed" }]`, damit Migration und Texte daraus entstehen.
3. Danach: Migration, Pack «Bleiglas», Album-Reiter, Bleiruten-Rahmen, Preise und Chancen (economist).

## Entschieden

- Stil: **Bleiglas**.
- 42 Karten in vier Fraktionen wie oben (änderbar, solange die Bilder noch nicht fertig sind).
- Bilder: Andras mit FLUX, eigener Chat.

Quellen: [Modellkarte](https://huggingface.co/black-forest-labs/flux-3-image-klein) · [Lizenz](https://huggingface.co/black-forest-labs/flux-3-image-klein/blob/main/LICENSE.md)
