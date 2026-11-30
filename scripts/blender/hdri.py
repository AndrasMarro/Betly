# Rechnet das Poly-Haven-Studio-HDRI (CC0, brown_photostudio_02, 1k) auf 512×256 herunter, ohne die Lichter zu beschneiden.
# Quelle holt scripts/blender/fetch-polyhaven.sh. Lauf: blender -b -P scripts/blender/hdri.py  (oder per Blender-MCP ausführen)
import os
import bpy

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
src = os.path.join(ROOT, 'scripts/blender/.cache/studio_1k.hdr')
dst = os.path.join(ROOT, 'src/assets/tanks/studio.hdr')

img = bpy.data.images.load(src)
img.scale(512, 256)  # float-Pixel bleiben erhalten
img.filepath_raw = dst
img.file_format = 'HDR'
img.save()
bpy.data.images.remove(img)
print('hdri', dst, os.path.getsize(dst))
