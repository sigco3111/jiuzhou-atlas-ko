"""开场/结尾底图：把 kv_2560.jpg 里烧进去的书法标题抠掉，标题位置用周边天空做金字塔式（push-pull）补齐，存成 trailer/kv_plate.jpg。
title.webp 与底图里的标题逐像素对齐的位置是 x=540, y=112, 缩放 1.06（与 trailer.js 的 KV_TITLE 一致）。只读 assets，不改。
用法：python3 -I make_plate.py
"""
import numpy as np
from PIL import Image, ImageFilter
import pathlib
HERE = pathlib.Path(__file__).resolve().parent
A = str(HERE.parent / 'assets' / 'intro') + '/'
kv=Image.open(A+'kv_2560.jpg').convert('RGB'); ti=Image.open(A+'title.webp')
s,ox,oy=1.06,540,112
w,h=int(1400*s),int(419*s)
al=Image.new('L',kv.size,0); al.paste(ti.resize((w,h),Image.LANCZOS).split()[3],(ox,oy))
m=al.point(lambda v:255 if v>16 else 0).filter(ImageFilter.MaxFilter(25)).filter(ImageFilter.MaxFilter(9))
M=np.asarray(m).astype(np.float32)/255
K=np.asarray(kv).astype(np.float32)
def up(a,shape):
    return np.stack([np.asarray(Image.fromarray(a[...,c],mode='F').resize((shape[1],shape[0]),Image.BILINEAR)) for c in range(a.shape[2])],-1)
def pushpull(C,wt):
    if min(C.shape[:2])<4: 
        tot=wt.sum(); return np.broadcast_to((C*wt[...,None]).sum((0,1))/max(tot,1e-6),C.shape).copy()
    H,W=C.shape[:2]; H2,W2=H//2*2,W//2*2
    Cw=(C*wt[...,None])[:H2,:W2]; ww=wt[:H2,:W2]
    sC=Cw.reshape(H2//2,2,W2//2,2,3).sum((1,3)); sw=ww.reshape(H2//2,2,W2//2,2).sum((1,3))
    Cd=sC/np.maximum(sw,1e-6)[...,None]; wd=np.minimum(sw,1.0)
    coarse=pushpull(Cd,wd)
    U=up(coarse.astype(np.float32),C.shape)
    return C*wt[...,None]+U*(1-wt[...,None])
res=pushpull(K,1-M)
rng=np.random.default_rng(7); res=res+rng.normal(0,2.0,K.shape)*M[...,None]
im=Image.fromarray(np.clip(res,0,255).astype(np.uint8))
im.save(HERE / 'kv_plate.jpg', quality=92)
print('saved', HERE / 'kv_plate.jpg')
