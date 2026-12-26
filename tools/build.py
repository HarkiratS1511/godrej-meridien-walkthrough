"""plan.py -> grid + merged faces + lightmap layout (work/scene.txt for bake.c, work/faces.json)"""
import json,os,bisect,sys
sys.path.insert(0,os.path.dirname(__file__))
from plan import *
W=os.path.join(os.path.dirname(__file__),'..','work')
X=lambda u:round((u-CX)*S,4); Z=lambda v:round((v-CY)*S,4)
FL={"marble":6,"wood":7,"bath":8,"deck":9,"tile":12}
xs,zs=set(),set(); ys={-.2,0,KERB,H,H+.2,FC}
def rc(q):
    r=(X(q[0]),Z(q[1]),X(q[2]),Z(q[3])); xs.update((r[0],r[2])); zs.update((r[1],r[3])); return r
rq=lambda q:(X(q[0]),Z(q[1]),X(q[2]),Z(q[3]))
walls=[rc(w) for w in WALLS]; opens=[(rc(o[:4]),o[4],o[5]) for o in OPEN]
kerbs=[rc(k) for k in KERBS]; cnt=[(rc(c[:4]),c[4],c[5],c[6]) for c in COUNTERS]
prox=[(rc(p[:4]),p[4],p[5]) for p in PROXY]; rooms=[[rc(r) for r in R[5]] for R in ROOMS]; ducts=[rc(d) for d in DUCTS]
for l in (opens,cnt,prox):
    for o in l: ys.update((o[1],o[2]))
ys.add(.82)
xs=sorted(xs);zs=sorted(zs);ys=sorted(ys)
xs=[xs[0]-.5]+xs+[xs[-1]+.5]; zs=[zs[0]-.5]+zs+[zs[-1]+.5]; ys=ys+[H+.7]
nx,ny,nz=len(xs)-1,len(ys)-1,len(zs)-1
area=lambda R:sum((r[2]-r[0])*(r[3]-r[1]) for r in R)
order=sorted(range(len(rooms)),key=lambda n:area(rooms[n]))  # where outlines overlap the smaller room wins
ins=lambda r,x,z:r[0]<x<r[2] and r[1]<z<r[3]
SOL,PRX=1,2
# materials of solid cells: 1 wall 2 slab 3 false ceiling 4 stone 5 cabinet 6 kerb
room=[[-1]*nz for _ in range(nx)]
cell=[[[0]*nz for _ in range(ny)] for _ in range(nx)]; mat=[[[0]*nz for _ in range(ny)] for _ in range(nx)]; blk=[[[0]*nz for _ in range(ny)] for _ in range(nx)]
for i in range(nx):
  x=(xs[i]+xs[i+1])/2
  for k in range(nz):
    z=(zs[k]+zs[k+1])/2
    wall=any(ins(w,x,z) for w in walls); op=[o for o in opens if ins(o[0],x,z)]
    rm=next((n for n in order if any(ins(r,x,z) for r in rooms[n])),-1)
    duct=any(ins(d,x,z) for d in ducts) and not wall and rm<0
    if op and rm<0:  # opening floor belongs to the nearest room
        best=9
        for n,R in enumerate(rooms):
            for r in R:
                d=max(r[0]-x,x-r[2],0)+max(r[1]-z,z-r[3],0)
                if d<best: best=d;rm=n
        if best>.4: rm=-1
    if wall and not op: room[i][k]=-1
    else: room[i][k]=rm
    foot=wall or rm>=0 or bool(op)
    kb=any(ins(q,x,z) for q in kerbs); cs=[c for c in cnt if ins(c[0],x,z)]; ps=[p for p in prox if ins(p[0],x,z)]
    toilet=rm>=0 and ROOMS[rm][4]=="toilet" and not wall
    for j in range(ny):
      y=(ys[j]+ys[j+1])/2; m=0
      if y<0 or (H<y<H+.2): m=2 if foot else 0
      elif y<H:
        if wall and not (op and op[0][1]<y<op[0][2]): m=1
        elif op and not wall and not(op[0][1]<y<op[0][2]): m=1
        elif toilet and y>FC and not op: m=3
        elif kb and y<KERB: m=6
        else:
          for c in cs:
            if c[1]<y<c[2]: m=4 if (c[3]=="stone" or y>.82) else 5
      cell[i][j][k]=1 if m else 0; mat[i][j][k]=m
      blk[i][j][k]=1 if m or any(p[1]<y<p[2] for p in ps) else 0
def ftype(m,ax,sg,rm,i,j,k):
    if m==4: return 10
    if m==5: return 11
    if rm<0: return 3
    kind,fl=ROOMS[rm][4],ROOMS[rm][3]
    if ax==1 and sg>0: return FL[fl] if m==2 else (3 if kind=="balcony" else 0)
    if ax==1: return 5 if m==3 else (4 if m==2 else (1 if kind=="toilet" else 0))
    if kind=="balcony": return 3
    if kind=="toilet": return 1
    if ROOMS[rm][0]=="kitchen" and any(cell[i][jj][k] and mat[i][jj][k]==4 for jj in range(ny)): return 2
    return 0
quads=[]
G=[xs,ys,zs];N=[nx,ny,nz]
at=lambda A,c:A[c[0]][c[1]][c[2]]
for ax in range(3):
  a,b={0:(2,1),1:(0,2),2:(0,1)}[ax]
  for p in range(1,N[ax]):
    for sg in (1,-1):
      mask={}
      for u in range(N[a]):
        for v in range(N[b]):
          c=[0,0,0];c[a]=u;c[b]=v;s=c[:];o=c[:]
          s[ax]=p-1 if sg>0 else p;o[ax]=p if sg>0 else p-1
          if at(cell,s) and not at(cell,o):
            rm=room[o[0]][o[2]]
            m=at(mat,s)
            if ax==1 and sg<0 and G[1][p]<0: continue   # underside
            mask[u,v]=(ftype(m,ax,sg,rm,*o),0 if rm in(1,2) else rm)  # living, dining and passage are one space
      while mask:
        (u,v)=min(mask,key=lambda t:(t[1],t[0]));key=mask[u,v];w=1
        while mask.get((u+w,v))==key:w+=1
        h=1
        while all(mask.get((u+q,v+h))==key for q in range(w)):h+=1
        for q in range(w):
          for r in range(h): del mask[u+q,v+r]
        quads.append([ax,sg,G[ax][p],G[a][u],G[a][u+w],G[b][v],G[b][v+h],key[0],key[1]])
# caps at the dollhouse cut
CUT=2.34; j=next(j for j in range(ny) if ys[j]<CUT<ys[j+1]); caps=[]; mask={(i,k) for i in range(nx) for k in range(nz) if cell[i][j][k]}
while mask:
    i,k=min(mask);w=1
    while (i+w,k) in mask:w+=1
    h=1
    while all((i+q,k+h) in mask for q in range(w)):h+=1
    for q in range(w):
        for r in range(h):mask.discard((i+q,k+r))
    caps.append([xs[i],xs[i+w],zs[k],zs[k+h]])
# colliders: anything solid between ankle and head height
j0=[j for j in range(ny) if ys[j+1]>.05 and ys[j]<1.75 and ys[j+1]<=H]
mask={(i,k) for i in range(nx) for k in range(nz) if any(blk[i][j][k] for j in j0) and not any(ins(prox[q][0],(xs[i]+xs[i+1])/2,(zs[k]+zs[k+1])/2) for q in (-1,-2))}
col=[]
while mask:
    i,k=min(mask);w=1
    while (i+w,k) in mask:w+=1
    h=1
    while all((i+q,k+h) in mask for q in range(w)):h+=1
    for q in range(w):
        for r in range(h):mask.discard((i+q,k+r))
    col.append([xs[i],zs[k],xs[i+w],zs[k+h]])
# lightmap packing
def res(q):
    if q[8]<0: return .12
    kind=ROOMS[q[8]][4]
    if q[7]==4 or q[7]==5: return .05
    if kind=="lobby": return .06
    if kind=="balcony": return .045
    return .03
items=[]
for n,q in enumerate(quads):
    r=res(q); items.append([n,max(2,min(1000,round((q[4]-q[3])/r)+1)),max(2,min(1000,round((q[6]-q[5])/r)+1))])
AW,PAD=2048,2
items.sort(key=lambda t:-t[2]); x=y=0;row=0;pos={}
for n,w,h in items:
    if x+w+2*PAD>AW: x=0;y+=row;row=0
    row=max(row,h+2*PAD); pos[n]=(x+PAD,y+PAD,w,h); x+=w+2*PAD
AH=y+row; AH=(AH+63)//64*64
for n,q in enumerate(quads): q+=list(pos[n])
print("grid",nx,ny,nz,"quads",len(quads),"caps",len(caps),"colliders",len(col),"atlas",AW,AH)
# probes: points where movable or curved things sit
probes=[]
def probe(x,y,z): probes.append((x,y,z)); return len(probes)-1
dj=[]
for n,hx,hz,w,c,o,k in DOORS:
    L=w*S; px,pz=X(hx)+o[0]*L*.6+c[0]*.12, Z(hz)+o[1]*L*.6+c[1]*.12
    op=min((o for o in OPEN if o[5]==DH and o[4]==0),key=lambda o:(max(o[0]-hx-c[0]*w/2,hx+c[0]*w/2-o[2],0)+max(o[1]-hz-c[1]*w/2,hz+c[1]*w/2-o[3],0)))
    dj.append(dict(r=rq(op),name=n,x=X(hx),z=Z(hz),w=L,c=c,o=o,kind=k,h=DH,p=probe(px,1.1,pz)))
sl=[dict(x0=X(a),x1=X(b),z=Z(c),h=SH,p=probe((X(a)+X(b))/2,1.2,Z(c)-.35),q=probe((X(a)+X(b))/2,1.2,Z(c)+.35)) for a,b,c in SLIDES]
fx=[]
def fit(kind,u,v,rot,y=0,ox=0,oz=0,py=.6): fx.append(dict(k=kind,x=X(u),z=Z(v),y=y,r=rot,p=probe(X(u)+ox,py,Z(v)+oz)))
# rot: direction the fitting faces, degrees from +z (down the plan) towards +x
fit("wc",955,579,90,ox=.35,oz=.35);fit("wc",1330,872,0,oz=.75);fit("wc",218,957,90,ox=.75);fit("wc",2205,512,-90,ox=-.75);fit("wc",710,1503,180,oz=-.8)
fit("basin",1050,661,180,.82,oz=-.15,py=1.1);fit("basin",1207,1060,90,.82,ox=.15,py=1.1);fit("basin",392,860,0,.82,oz=.15,py=1.1);fit("basin",2171,634,-90,.82,ox=-.15,py=1.1)
fit("shower",955,480,90,ox=.4,py=1.4);fit("shower",1172,935,90,ox=.4,py=1.4);fit("shower",218,1052,90,ox=.4,py=1.4);fit("shower",2205,408,-90,ox=-.4,py=1.4)
fit("glass",2065,457,0,oz=.3,py=1.1);fit("glass",300,1003,0,oz=-.2,py=1.1)
fit("sink",1277,1185,-90,.86,ox=-.1,py=1.2);fit("hob",1200,1384,180,.86,oz=-.1,py=1.2);fit("chimney",1200,1384,180,1.5,oz=-.3,py=1.5)
win=[dict(r=rq(o),y0=o[4],y1=o[5],k="louvre" if o[5]==SH else ("clear" if o[4]==1.05 else "frost"),p=probe((X(o[0])+X(o[2]))/2+(.4 if o[2]-o[0]<40 else 0),1.8,(Z(o[1])+Z(o[3]))/2+(.35 if o[1]<600 and o[4]>1 else -.35 if o[4]>1 else 0))) for o in OPEN if o[4]>0]
lamps=[dict(x=X(a),z=Z(b),y=h,s=s) for a,b,s,h in LAMPS]
for l in lamps:l["p"]=0
rail=[dict(x0=q[0],z0=q[1],x1=q[2],z1=q[3],p=probe((q[0]+q[2])/2+(0.3 if q[0]<X(100) else 0),.8,(q[1]+q[3])/2)) for q in kerbs]
RJ=[]
for n,R in enumerate(ROOMS):
    v=R[6];RJ.append(dict(id=R[0],name=R[1],dims=R[2],floor=R[3],kind=R[4],rects=rooms[n],view=[X(v[0]),Z(v[1]),X(v[2]),Z(v[3]),*v[4:]]))
json.dump(dict(S=S,H=H,FC=FC,DH=DH,SH=SH,CUT=CUT,kerb=KERB,atlas=[AW,AH],quads=quads,caps=caps,colliders=col,rooms=RJ,doors=dj,slides=sl,fittings=fx,windows=win,lamps=lamps,rails=rail),open(W+'/faces.json','w'))
with open(W+'/scene.txt','w') as f:
    f.write(f"{nx} {ny} {nz}\n"+" ".join(map(str,xs))+"\n"+" ".join(map(str,ys))+"\n"+" ".join(map(str,zs))+"\n")
    for i in range(nx):
        for j_ in range(ny):
            f.write(" ".join(str(mat[i][j_][k] or (9 if blk[i][j_][k] else 0)) for k in range(nz))+"\n")
    for i in range(nx): f.write(" ".join(str(room[i][k]) for k in range(nz))+"\n")
    f.write(f"{len(ROOMS)}\n"+" ".join(str(FL[R[3]]) for R in ROOMS)+"\n")
    f.write(f"{AW} {AH} {len(quads)}\n"+"\n".join(" ".join(map(str,q)) for q in quads)+"\n")
    f.write(f"{len(lamps)}\n"+"\n".join(f"{l['x']} {l['y']-.02} {l['z']} {l['s']}" for l in lamps)+"\n")
    f.write(f"{len(probes)}\n"+"\n".join("%f %f %f"%p for p in probes)+"\n")
    # neighbouring blocks that shade the flat (from the key plan): x0 y0 z0 x1 y1 z1
    b=[(-2450,155,-260,1540),(300,1840,2200,3200),(-300,1580,190,3200)]
    f.write(f"{len(b)}\n"+"\n".join(f"{X(q[0])} -200 {Z(q[1])} {X(q[2])} 12 {Z(q[3])}" for q in b)+"\n")
