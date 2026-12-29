# Letters of the «Передряга» logo: burlap with stitches, a leather edge, team patches. Masks -> webp.
import cv2,numpy as np,sys
rng=np.random.default_rng(7)
L=lambda *v:np.array(v,np.float32)
def noise(h,w,s):
    return cv2.GaussianBlur(cv2.resize(rng.random((max(2,h//s),max(2,w//s))).astype(np.float32),(w,h),interpolation=cv2.INTER_CUBIC),(0,0),s/3)-.5
def shift(m,dy): return np.vstack([np.zeros((dy,m.shape[1]),m.dtype),m[:-dy]]) if dy else m
def over(dst,rgb,a):
    a=np.clip(a,0,1)[...,None]; dst[...,:3]=dst[...,:3]*(1-a)+rgb*a; dst[...,3:]=dst[...,3:]*(1-a)+a
def light(hm,k):
    hm=hm.astype(np.float32)
    gx=cv2.Sobel(hm,cv2.CV_32F,1,0,ksize=3)/8*k; gy=cv2.Sobel(hm,cv2.CV_32F,0,1,ksize=3)/8*k
    n=np.dstack([-gx,-gy,np.ones_like(gx)]); return n/np.linalg.norm(n,axis=2,keepdims=True)
def dot(n,l): l=np.array(l,np.float32); l/=np.linalg.norm(l); return np.clip((n*l).sum(2),0,1)
def weave(h,w,p=14):
    y,x=np.mgrid[0:h,0:w].astype(np.float32); x+=noise(h,w,40)*9; y+=noise(h,w,40)*9
    a=np.abs(np.sin(np.pi*x/p)); b=np.abs(np.sin(np.pi*y/p)); c=((np.floor(x/p)+np.floor(y/p))%2)
    return np.where(c>0,a**.6*(.55+.45*b),b**.6*(.55+.45*a))
def fabric(mask,top,bot,pillow=46,rough=5.5):
    h,w=mask.shape; d=cv2.distanceTransform((mask>.5).astype(np.uint8),cv2.DIST_L2,5)
    t=np.clip(d/pillow,0,1); H=pillow*.62*np.sqrt(1-(1-t)**2); H=cv2.GaussianBlur(H,(0,0),4)
    wv=weave(h,w); n=light(H+wv*rough+noise(h,w,26)*16,1.15)
    ys=np.where(mask.any(1))[0]; g=np.clip((np.arange(h)-ys[0])/(ys[-1]-ys[0]),0,1)[:,None,None].astype(np.float32)
    base=top*(1-g)+bot*g; base=base*(.72+.34*wv[...,None])*(1+noise(h,w,18)[...,None]*.25)
    key=dot(n,(-.45,-.75,.6)); spec=dot(n,(-.3,-.62,.75))**26
    col=base*(.46+1.0*key[...,None])+L(1,.93,.75)*spec[...,None]*.32
    col+=L(.25,.55,1)*(dot(n,(-1,.15,.12))**3)[...,None]*.38+L(1,.25,.12)*(dot(n,(1,.25,.12))**3)[...,None]*.42
    return np.clip(col,0,1),d
def stitches(dst,d,inset,dash=30,gap=17,th=8,color=L(1,.95,.82),closed=True):
    m=(d>inset).astype(np.uint8); cs,_=cv2.findContours(m,cv2.RETR_CCOMP,cv2.CHAIN_APPROX_NONE)
    S=np.zeros(d.shape,np.uint8)
    for c in cs:
        c=c[:,0,:].astype(np.float32); k=9; c=np.stack([np.convolve(np.r_[c[-k:,i],c[:,i],c[:k,i]],np.ones(2*k+1)/(2*k+1),'valid') for i in (0,1)],1)
        s=np.r_[0,np.cumsum(np.hypot(*np.diff(np.r_[c,c[:1]],axis=0).T))]; T=s[-1]
        if T<120: continue
        n=max(3,round(T/(dash+gap))); at=lambda q:np.array([np.interp(q%T,s,np.r_[c[:,i],c[:1,i]]) for i in (0,1)])
        for j in range(n):
            a=j*T/n; pts=np.array([at(a+u*dash) for u in np.linspace(0,1,5)]); cv2.polylines(S,[np.round(pts*16).astype(np.int32)],False,255,th,cv2.LINE_AA,4)
    s=cv2.GaussianBlur(S.astype(np.float32)/255,(0,0),.7); thread(dst,s,th,color)
def thread(dst,s,th,color):
    over(dst,L(.16,.07,.03),shift(cv2.GaussianBlur(s,(0,0),3),5)*.85)
    hm=cv2.GaussianBlur(s,(0,0),th*.33)*th; n=light(hm,1.3); over(dst,np.clip(color*(.45+.75*dot(n,(-.4,-.75,.6))[...,None]),0,1),s)
def line(h,w,a,b,th):
    S=np.zeros((h,w),np.uint8); cv2.line(S,a,b,255,th,cv2.LINE_AA); return S.astype(np.float32)/255
def patch(dst,mask,cx,cy,w,h,ang,top,bot):
    H,W=mask.shape; P=np.zeros((H,W),np.uint8); box=cv2.boxPoints(((cx,cy),(w,h),ang)); cv2.fillPoly(P,[box.astype(np.int32)],255)
    p=cv2.GaussianBlur(P.astype(np.float32)/255,(0,0),5); p=(np.clip((p-.42)*8,0,1))*mask
    over(dst,L(.12,.05,.03),shift(cv2.GaussianBlur(p,(0,0),4),6)*.7*mask); f,_=fabric(p,top,bot,14,5); over(dst,f,p)
    for i in range(4):
        a,b=box[i],box[(i+1)%4]; v=b-a; ln=np.hypot(*v); u=v/ln; nn=np.array([-u[1],u[0]]); k=max(2,int(ln//34))
        for j in range(k):
            c=a+u*ln*(j+.5)/k; q=lambda z:tuple(int(t) for t in z); thread(dst,line(H,W,q(c-nn*14),q(c+nn*14),7)*mask,7,L(1,.95,.82))
def button(dst,cx,cy,r,col):
    H,W=dst.shape[:2]; y,x=np.mgrid[0:H,0:W].astype(np.float32); d=np.hypot(x-cx,y-cy); a=np.clip(r-d+.5,0,1)
    over(dst,L(.08,.03,.02),shift(cv2.GaussianBlur(a,(0,0),6),9)*.9)
    hm=np.clip(1-np.abs(d-r*.82)/(r*.2),0,1)**.5*r*.28; n=light(cv2.GaussianBlur(hm,(0,0),1.5),1.2)
    c=col*(.35+.9*dot(n,(-.45,-.75,.6))[...,None])+dot(n,(-.3,-.6,.75))[...,None]**30*.7; over(dst,np.clip(c,0,1),a)
    o=r*.27
    for sx in(-1,1):
        for sy in(-1,1): over(dst,L(.05,.02,.02),np.clip(r*.13-np.hypot(x-cx-sx*o,y-cy-sy*o)+.5,0,1))
    for s in(-1,1): thread(dst,line(H,W,(int(cx-o),int(cy-s*o)),(int(cx+o),int(cy+s*o)),7),7,L(1,.9,.7))
def nail(dst,x,y):
    H,W=dst.shape[:2]; s=line(H,W,(x,y),(x+58,y-128),26); hm=cv2.GaussianBlur(s,(0,0),5)*20; n=light(hm,1)
    over(dst,L(.06,.03,.03),cv2.GaussianBlur(line(H,W,(x-3,y+6),(x+38,y-72),30),(0,0),5)*.6)
    over(dst,L(.62,.64,.7)*(.3+.95*dot(n,(-.7,-.5,.6))[...,None]),s)
    S=np.zeros((H,W),np.uint8); cv2.ellipse(S,(x+61,y-134),(54,25),24,0,360,255,-1,cv2.LINE_AA); s=S.astype(np.float32)/255
    over(dst,L(.12,.12,.15),shift(s,9)); n=light(cv2.GaussianBlur(s,(0,0),4)*16,1); over(dst,np.clip(L(.72,.74,.8)*(.35+.9*dot(n,(-.4,-.7,.6))[...,None]),0,1),s)
def letter(k,name,extra=None,inset=22):
    M=cv2.imread(f'm{k}.png',0).astype(np.float32)/255; M=cv2.GaussianBlur(M,(0,0),7); M=np.clip((M-.5)*5+.5,0,1) # softer corners
    h,w=M.shape; dst=np.zeros((h,w,4),np.float32)
    out=cv2.distanceTransform((M<.5).astype(np.uint8),cv2.DIST_L2,5); E=np.clip(27-out,0,1)
    side=np.max([shift(E,i) for i in range(0,41,2)],0); sh=cv2.GaussianBlur(shift(side,22),(0,0),13); over(dst,L(.03,.01,.05),sh*.75)
    y=np.arange(h)[:,None,None]/h; over(dst,(L(.33,.13,.07)*(1.05-y*.75)).astype(np.float32),side); over(dst,L(.75,.36,.15),np.clip(side-shift(side,3),0,1)*0)
    dE=cv2.distanceTransform((E>.5).astype(np.uint8),cv2.DIST_L2,5); hm=np.sqrt(1-(1-np.clip(dE/15,0,1))**2)*13; n=light(cv2.GaussianBlur(hm,(0,0),1.6)+noise(h,w,9)*3,1.1)
    lea=L(.36,.15,.08)*(.4+1.15*dot(n,(-.45,-.75,.6))[...,None])+L(1,.75,.5)*(dot(n,(-.3,-.62,.75))**18)[...,None]*.35+L(.2,.5,1)*(dot(n,(-1,.1,.15))**3)[...,None]*.45+L(1,.2,.1)*(dot(n,(1,.2,.15))**3)[...,None]*.5
    over(dst,np.clip(lea,0,1),E); over(dst,L(.1,.03,.02),cv2.GaussianBlur(np.clip(M,0,1),(0,0),5)*.8)
    f,d=fabric(M,L(1,.93,.5),L(1,.52,.1)); over(dst,f,M); stitches(dst,d,inset)
    if extra: extra(dst,M)
    rgb=np.clip(dst[...,:3],0,1); a=dst[...,3:]; a=np.clip(a,0,1)
    im=(np.dstack([np.clip(rgb[...,::-1]/np.maximum(a,.004),0,1),a])*255).astype(np.uint8); s=.6
    im=cv2.resize(im,None,fx=s,fy=s,interpolation=cv2.INTER_AREA); cv2.imwrite(name+'.webp',im,[cv2.IMWRITE_WEBP_QUALITY,90]); return im
B1,B2=L(.28,.6,1),L(.1,.3,.85); R1,R2=L(1,.36,.27),L(.75,.08,.1)
def hole(k): # centre of the counter
    m=(cv2.imread(f'm{k}.png',0)<128).astype(np.uint8); n,_,st,c=cv2.connectedComponentsWithStats(m); i=1+np.argmin(st[1:,4]) ; return c[i],st[i]
if __name__=='__main__':
    for k in(2,3,4,6): print(k,hole(k))
    c2=hole(2)[0]; c4=hole(4)[0]
    ims=[letter(0,'1',lambda d,m:patch(d,m,205,560,150,120,-9,B1,B2)),letter(1,'2'),letter(2,'3',lambda d,m:button(d,c2[0],c2[1],50,L(.2,.5,.95))),
     letter(1,'4',lambda d,m:nail(d,405,235)),letter(3,'5'),letter(2,'6'),letter(4,'7',lambda d,m:button(d,c4[0],c4[1],50,L(.95,.22,.18))),letter(5,'8'),letter(6,'9',lambda d,m:patch(d,m,500,575,140,115,12,R1,R2))]
