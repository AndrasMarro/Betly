# Upscales the crate weapon pictures (256x160 RGBA) x3 with FSRCNN (OpenCV dnn_superres).
# Usage: python3 -I scripts/upscale_weapons.py <FSRCNN_x4.pb> <src dir> <out dir>
# Model: https://github.com/Saafke/FSRCNN_Tensorflow/tree/master/models (not in the repo).
import cv2, os, sys, numpy as np
model, src, out = sys.argv[1:4]
sr = cv2.dnn_superres.DnnSuperResImpl_create(); sr.readModel(model); sr.setModel('fsrcnn', 4)
for f in sorted(os.listdir(src)):
    if not f.endswith('.webp'): continue
    im = cv2.imread(os.path.join(src, f), cv2.IMREAD_UNCHANGED)
    h, w = im.shape[:2]
    rgb = sr.upsample(im[..., :3])
    a = cv2.resize(im[..., 3], (w * 4, h * 4), interpolation=cv2.INTER_CUBIC) if im.shape[2] == 4 else np.full(rgb.shape[:2], 255, np.uint8)
    up = cv2.merge([*cv2.split(rgb), a])
    up = cv2.resize(up, (w * 3, h * 3), interpolation=cv2.INTER_AREA)  # x4 then down to x3: sharper, smaller files
    # light unsharp mask on colour only
    b = cv2.GaussianBlur(up[..., :3], (0, 0), 1.0); up[..., :3] = cv2.addWeighted(up[..., :3], 1.35, b, -0.35, 0)
    cv2.imwrite(os.path.join(out, f), up, [cv2.IMWRITE_WEBP_QUALITY, 88])
    print(f, up.shape[1], 'x', up.shape[0])
