# Upscales the crate weapon pictures with Real-ESRGAN (x4plus) from the 256x160 originals to 768x480 RGBA.
# 1) originals: git show bc80682:src/assets/cases/<name>.webp  (256x160)
# 2) python3 -I scripts/upscale_weapons.py split <orig dir> <rgb dir>        -> RGB PNGs on black
# 3) realesrgan-ncnn-vulkan -i <rgb dir> -o <up dir> -n realesrgan-x4plus -f png -t 128   (tool not in the repo)
# 4) python3 -I scripts/upscale_weapons.py merge <orig dir> <up dir> <out dir> -> alpha from the original, 768x480 WebP
import os, sys
from PIL import Image
cmd, *a = sys.argv[1:]
for f in sorted(os.listdir(a[0])):
    if not f.endswith('.webp'): continue
    o = Image.open(os.path.join(a[0], f)).convert('RGBA')
    if cmd == 'split':
        bg = Image.new('RGB', o.size); bg.paste(o, mask=o.split()[3]); bg.save(os.path.join(a[1], f[:-5] + '.png'))
    else:
        u = Image.open(os.path.join(a[1], f[:-5] + '.png')).convert('RGB')
        r = Image.merge('RGBA', (*u.split(), o.split()[3].resize(u.size, Image.LANCZOS))).resize((768, 480), Image.LANCZOS)
        r.save(os.path.join(a[2], f), 'WEBP', quality=90, method=6)
        print(f)
