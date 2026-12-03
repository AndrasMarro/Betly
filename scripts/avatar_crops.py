import cv2, os, numpy as np, sys, json
D='/home/andra/Documents/projects/GitHub/Betly/src/assets/cards'
OUT=sys.argv[1] if len(sys.argv)>1 else None
fs=sorted(f for f in os.listdir(D) if f.endswith('.webp'))
sal=cv2.saliency.StaticSaliencyFineGrained_create()
tiles=[];info={}
for f in fs:
    im=cv2.imread(os.path.join(D,f)); h,w=im.shape[:2]
    ok,m=sal.computeSaliency(im); m=(m*255).astype('uint8') if m.max()<=1 else m.astype('uint8')
    m=cv2.GaussianBlur(m,(0,0),9)
    # ignore outer 4% border
    b=int(w*.04); mm=np.zeros_like(m); mm[b:h-b,b:w-b]=m[b:h-b,b:w-b]
    t=np.percentile(mm[mm>0],80); ys,xs=np.where(mm>=t)
    wts=mm[ys,xs].astype(float)
    cx=np.average(xs,weights=wts); cy=np.average(ys,weights=wts)
    x0,x1=np.percentile(xs,3),np.percentile(xs,97); y0,y1=np.percentile(ys,3),np.percentile(ys,97)
    bw,bh=x1-x0,y1-y0
    cx=(x0+x1)/2; cy=(y0+y1)/2
    # circle must contain bbox: side so that half-diagonal of bbox fits in radius, with margin
    side=max(np.hypot(bw,bh)*1.0, 0.62*w); side=min(side, 1.25*w)
    # pad image with blurred replicate so crops can exceed bounds
    P=int(w*.4); pad=cv2.copyMakeBorder(im,P,P,P,P,cv2.BORDER_REFLECT)
    bl=cv2.GaussianBlur(pad,(0,0),25); mask=np.zeros(pad.shape[:2],np.float32); mask[P:P+h,P:P+w]=1
    mask=cv2.GaussianBlur(mask,(0,0),6)[...,None]; pad=(pad*mask+bl*(1-mask)).astype('uint8')
    sx=int(cx-side/2)+P; sy=int(cy-side/2)+P; s=int(side)
    crop=cv2.resize(pad[sy:sy+s,sx:sx+s],(256,256),interpolation=cv2.INTER_AREA)
    if OUT: cv2.imwrite(os.path.join(OUT,f),crop,[cv2.IMWRITE_WEBP_QUALITY,82])
    v=cv2.resize(crop,(80,80)); c=np.zeros_like(v); cv2.circle(c,(40,40),40,(255,255,255),-1); v=np.where(c>0,v,30)
    tiles.append(v)
cols=12
while len(tiles)%cols: tiles.append(np.zeros_like(tiles[0]))
cv2.imwrite('circ.png',np.vstack([np.hstack(tiles[i:i+cols]) for i in range(0,len(tiles),cols)]))
