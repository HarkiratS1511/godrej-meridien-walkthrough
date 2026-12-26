"""work/light.bin + faces.json -> data (maps as sqrt-encoded WebP, probes, room brightness)"""
import numpy as np,json,os,cv2,sys
D=os.path.join(os.path.dirname(__file__),'..');J=json.load(open(D+'/work/faces.json'));AW,AH=J['atlas']
a=np.fromfile(sys.argv[1] if len(sys.argv)>1 else D+'/work/light.bin',np.float32);n=AW*AH*3
R=np.random.default_rng(1);sc=[]
maps=[a[i*n:(i+1)*n].reshape(AH,AW,3) for i in range(3)];pr=a[3*n:].reshape(-1,6,9)
lum=np.array([.2126,.7152,.0722]);avg=[]
rects=[r['rects'] for r in J['rooms']]
for r in range(len(rects)):
    v=np.zeros(3);t=0
    for q in J['quads']:
        if q[7] in(10,11) or q[8]!=(0 if r<3 else r):continue
        x,y,w,h=q[9:];A=(q[4]-q[3])*(q[6]-q[5]);k=np.ones((h,w),bool)
        if r<3:  # the open-plan space is lit as one surface: split its average by position
            a_=q[3]+(np.arange(w)+.5)/w*(q[4]-q[3]);b_=q[5]+(np.arange(h)+.5)/h*(q[6]-q[5]);a_,b_=np.meshgrid(a_,b_);o=q[2]+q[1]*.02
            px,pz={0:(o+0*a_,a_),1:(a_,b_),2:(a_,o+0*a_)}[q[0]];k=np.zeros((h,w),bool)
            for c in rects[r]:k|=(px>=c[0])&(px<=c[2])&(pz>=c[1])&(pz<=c[3])
        if not k.any():continue
        A*=k.mean();v+=A*np.array([np.log((m[y:y+h,x:x+w]@lum)[k]+.002).mean() for m in maps]);t+=A
    avg.append(np.exp(v/t).round(5).tolist())
for i,m in enumerate(maps):
    s=[1.2,1.3,1.6][i];sc.append(s);e=np.cbrt(np.clip(m/s,0,1))*255+.5
    cv2.imwrite(D+f'/data/light{i}.webp',np.floor(e).clip(0,255).astype(np.uint8)[...,::-1],[cv2.IMWRITE_WEBP_QUALITY,101])
J['scale']=sc;J['probes']=pr.reshape(-1,54).round(4).tolist()
for r,v in zip(J['rooms'],avg):r['avg']=v
f=lambda o:round(o,4) if isinstance(o,float) else [f(x) for x in o] if isinstance(o,(list,tuple)) else {k:f(v) for k,v in o.items()} if isinstance(o,dict) else o
json.dump(f(J),open(D+'/data/flat.json','w'),separators=(',',':'))
for r in J['rooms']:print(r['id'],r['avg'])
