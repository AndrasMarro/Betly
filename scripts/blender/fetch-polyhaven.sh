#!/usr/bin/env bash
# Holt die Poly-Haven-Assets (CC0) für das Panzer-Diorama und rechnet sie aufs Web-Budget herunter.
# Braucht curl, python3 und ImageMagick (convert). Ergebnis: src/assets/tanks/tex/*.jpg und scripts/blender/.cache/studio_1k.hdr (danach hdri.py in Blender)
set -euo pipefail
cd "$(dirname "$0")/../.."
OUT=src/assets/tanks/tex; mkdir -p "$OUT"
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT

# Datei-URL aus der Poly-Haven-API: url <id> <map> <res> <format>
url() { curl -fsS "https://api.polyhaven.com/files/$1" | python3 -I -c "import json,sys; print(json.load(sys.stdin)['$2']['$3']['$4']['url'])"; }

# Textur-Sets: <poly-haven-id> <kurzname>
for pair in "laminate_floor_02 floor" "white_maple_veneer maple" "red_oak_veneer oak" "marble_rock_02 marble"; do
  set -- $pair
  curl -fsS -o "$TMP/d.jpg" "$(url "$1" Diffuse 1k jpg)"
  curl -fsS -o "$TMP/n.jpg" "$(url "$1" nor_gl 1k jpg)"
  curl -fsS -o "$TMP/r.jpg" "$(url "$1" Rough 1k jpg)"
  convert "$TMP/d.jpg" -strip -quality 80 "$OUT/$2_diff.jpg"
  convert "$TMP/n.jpg" -strip -quality 85 "$OUT/$2_nor.jpg"
  convert "$TMP/r.jpg" -strip -colorspace Gray -resize 512x512 -quality 80 "$OUT/$2_rough.jpg"
done

# Studio-HDRI in 1k; Blender rechnet es auf 512×256 herunter (scripts/blender/hdri.py), weil ImageMagick ohne HDRI-Build die Lichter abschneidet
mkdir -p scripts/blender/.cache
curl -fsS -o scripts/blender/.cache/studio_1k.hdr "$(url brown_photostudio_02 hdri 1k hdr)"

ls -la "$OUT" scripts/blender/.cache
