# Glue the lid flipbook frames (crates.py with FRAMES) into one horizontal WEBP strip per crate, cropped to the shared bounding box.
import sys, glob, os
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
for cid in ('field', 'arsenal', 'prototype'):
    fr = [Image.open(f) for f in sorted(glob.glob(os.path.join(src, f'{cid}-*.webp')))]
    box = None
    for im in fr:
        b = im.getchannel('A').point(lambda a: 255 if a > 6 else 0).getbbox()
        box = b if not box else (min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3]))
    box = (max(0, box[0] - 6), max(0, box[1] - 6), min(fr[0].width, box[2] + 6), min(fr[0].height, box[3] + 6))
    w, h = box[2] - box[0], box[3] - box[1]
    strip = Image.new('RGBA', (w * len(fr), h))
    for i, im in enumerate(fr): strip.paste(im.crop(box), (i * w, 0))
    p = os.path.join(out, f'{cid}-lid.webp'); strip.save(p, quality=82, method=6)
    print(cid, len(fr), w, h, os.path.getsize(p) // 1024, 'KB')
