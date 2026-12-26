import * as T from './lib/three.min.js';
import {surfV,surfF,probeV,probeF,glassF,skyV,skyF,cityV,cityF} from './shaders.js';

const $=id=>document.getElementById(id), V3=(x,y,z)=>new T.Vector3(x,y,z);
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v)), lerp=(a,b,t)=>a+(b-a)*t, ease=t=>t*t*(3-2*t);
const coarse=matchMedia('(pointer:coarse)').matches, calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
const EYE=1.6, RAD=.2;
const store={get(k,d){try{return JSON.parse(localStorage.getItem('flat.'+k))??d}catch{return d}},set(k,v){try{localStorage.setItem('flat.'+k,JSON.stringify(v))}catch{}}};

// ---------- loading ----------
let got=0; const step=n=>{got+=n;$('bar').style.width=got+'%'};
const texLoader=new T.TextureLoader();
const tex=(u,rep)=>texLoader.loadAsync(u).then(t=>{t.colorSpace=T.NoColorSpace;if(rep){t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=8;}else{t.generateMipmaps=false;t.minFilter=T.LinearFilter;t.flipY=false;}step(14);return t});
let F,maps,marble,wood;
try{
  [F,maps,marble,wood]=await Promise.all([fetch('data/flat.json').then(r=>r.json()).then(j=>(step(20),j)),
    Promise.all([0,1,2].map(i=>tex(`data/light${i}.webp`))),tex('tex/marble.jpg',1),tex('tex/wood.jpg',1)]);
}catch(e){$('startText').textContent='Could not load. Refresh to retry';throw e}
const R=F.rooms, RI=Object.fromEntries(R.map((r,i)=>[r.id,i]));

// ---------- renderer ----------
const canvas=$('view');
const gl=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:new URLSearchParams(location.search).has('still'),powerPreference:'high-performance'});
gl.autoClear=true; gl.setClearColor(0xe9e6e1,1);
let PR=Math.min(devicePixelRatio||1,coarse?1.75:2);
const scene=new T.Scene(), cam=new T.PerspectiveCamera(70,1,.05,3000);
const world=new T.Group(), city=new T.Group(), homeOnly=new T.Group(); scene.add(world,city,homeOnly);

const U={uExp:{value:3},uOut:{value:1},uMinY:{value:-50},uCut:{value:50},uSky:{value:V3()},uSun:{value:V3()},uLamp:{value:V3()},
  uTop:{value:V3()},uHor:{value:V3()},uGlow:{value:V3()},uSunC:{value:V3()},uSunDir:{value:V3()},uEx:{value:1},uNight:{value:0},uGY:{value:-50},
  tSky:{value:maps[0]},tSun:{value:maps[1]},tLamp:{value:maps[2]},tMarble:{value:marble},tWood:{value:wood},tRefl:{value:null},uReflM:{value:new T.Matrix4()},uHasRefl:{value:0},uFill:{value:0},
  uPaint:{value:R.map(()=>V3(.86,.85,.82))}};
const mat=(vs,fs,extra={},o={})=>new T.ShaderMaterial({glslVersion:T.GLSL3,vertexShader:vs,fragmentShader:fs,uniforms:{...U,...extra},...o});

// ---------- flat shell ----------
const surfMat=(()=>{let f=surfF.replaceAll('NROOMS',R.length).replaceAll('LOBBY',RI.lobby);['bed1','bed2','bed3','master','dress'].forEach((id,i)=>f=f.replaceAll('WOODMASK_'+'ABCDE'[i],RI[id]));return mat(surfV,f)})();
function shell(list){
  const n=list.length,P=new Float32Array(n*12),N=new Float32Array(n*12),L=new Float32Array(n*8),I=new Float32Array(n*8),X=new Uint32Array(n*6),[AW,AH]=F.atlas,e=.0006;
  list.forEach((q,i)=>{
    const [ax,sg,p,a0,a1,b0,b1,type,room,x,y,w,h]=q, a=ax==0?2:0, b=ax==1?2:1;
    [[0,0],[1,0],[1,1],[0,1]].forEach(([s,t],k)=>{
      const v=[0,0,0];v[ax]=p;v[a]=s?a1+e:a0-e;v[b]=t?b1+e:b0-e;P.set(v,(i*4+k)*3);N[(i*4+k)*3+ax]=sg;
      L.set([(x+(s?w:0))/AW,(y+(t?h:0))/AH],(i*4+k)*2);I.set([type,room<0?99:room],(i*4+k)*2)});
    // winding: a x b is +axis for z-normal, -axis for x and y normals
    const flip=(ax==2?1:-1)*sg<0,o=i*4;X.set(flip?[o,o+2,o+1,o,o+3,o+2]:[o,o+1,o+2,o,o+2,o+3],i*6)});
  const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(P,3));g.setAttribute('normal',new T.BufferAttribute(N,3));g.setAttribute('luv',new T.BufferAttribute(L,2));g.setAttribute('info',new T.BufferAttribute(I,2));g.setIndex(new T.BufferAttribute(X,1));
  const m=new T.Mesh(g,surfMat);m.frustumCulled=false;return m}
const isFloor=q=>q[0]==1&&q[1]>0&&q[2]==0;
const walls=shell(F.quads.filter(q=>!isFloor(q))), floors=shell(F.quads.filter(isFloor)); world.add(walls,floors);

// ---------- probe-lit parts ----------
const probeUsers=[];
function pm(p,o={}){const amb=Array.from({length:6},()=>V3());probeUsers.push([p,amb]);
  return mat(probeV,probeF,{uAmb:{value:amb},uGloss:{value:o.gloss??.3},uWood:{value:o.wood??0},uAlpha:{value:o.alpha??1}},{side:o.double?T.DoubleSide:T.FrontSide,transparent:!!o.alpha})}
const C={frame:[.10,.10,.105],steel:[.55,.55,.56],white:[.86,.86,.85],door:[.46,.33,.22],main:[.23,.135,.08],jamb:[.40,.285,.19],black:[.03,.03,.03]};
// merge geometries with a colour each: parts = [geometry, colour, optional matrix]
function merge(parts){let nv=0,ni=0;const g=parts.map(([q,c,m])=>{if(m)q.applyMatrix4(m);nv+=q.attributes.position.count;ni+=q.index?q.index.count:q.attributes.position.count;return[q,c]});
  const P=new Float32Array(nv*3),N=new Float32Array(nv*3),K=new Float32Array(nv*3),X=new Uint32Array(ni);let o=0,x=0;
  for(const[q,c]of g){const p=q.attributes.position,n=p.count;P.set(p.array,o*3);N.set(q.attributes.normal.array,o*3);for(let i=0;i<n;i++)K.set(c,(o+i)*3);
    if(q.index)for(const v of q.index.array)X[x++]=v+o;else for(let i=0;i<n;i++)X[x++]=o+i;o+=n;q.dispose()}
  const r=new T.BufferGeometry();r.setAttribute('position',new T.BufferAttribute(P,3));r.setAttribute('normal',new T.BufferAttribute(N,3));r.setAttribute('tint',new T.BufferAttribute(K,3));r.setIndex(new T.BufferAttribute(X,1));return r}
const box=(x0,y0,z0,x1,y1,z1)=>{const g=new T.BoxGeometry(Math.abs(x1-x0),Math.abs(y1-y0),Math.abs(z1-z0));g.translate((x0+x1)/2,(y0+y1)/2,(z0+z1)/2);return g};
const cyl=(r,h,x,y,z,axis='y',s=14)=>{const g=new T.CylinderGeometry(r,r,h,s);if(axis=='x')g.rotateZ(Math.PI/2);if(axis=='z')g.rotateX(Math.PI/2);g.translate(x,y,z);return g};
const glassMat=mat(probeV,glassF,{uTint:{value:V3(.6,.7,.75)}},{transparent:true,depthWrite:false,side:T.DoubleSide});
const glasses=new T.Group();world.add(glasses);
const pane=(x0,y0,z0,x1,y1,z1,parent=glasses)=>{const m=new T.Mesh(merge([[box(x0,y0,z0,x1,y1,z1),[1,1,1]]]),glassMat);parent.add(m);return m};

// hinged doors
const doors=[];
for(const d of F.doors){
  const J=.045,w=d.w-.02,h=d.h-J, main=d.kind=='main', gls=d.kind=='glass', t=main?.045:.036;
  const g=new T.Group();g.position.set(d.x+d.c[0]*.01,0,d.z+d.c[1]*.01);
  const leaf=gls?[[box(0,.01,-t/2,.07,h,t/2),C.frame],[box(w-.07,.01,-t/2,w,h,t/2),C.frame],[box(.07,.01,-t/2,w-.07,.1,t/2),C.frame],[box(.07,h-.08,-t/2,w-.07,h,t/2),C.frame]]:[[box(0,.008,-t/2,w,h,t/2),main?C.main:C.door]];
  if(main)for(const y of[.55,1.0,1.45])leaf.push([box(.02,y-.004,-t/2-.001,w-.02,y+.004,t/2+.001),[.5,.42,.3]]);
  const L=new T.Mesh(merge(leaf),pm(d.p,{gloss:.35,wood:gls?0:.13+doors.length*.11}));
  const hs=[];for(const s of[-1,1]){hs.push([cyl(.024,.012,w-.06,1,s*(t/2+.006),'z'),C.steel],[cyl(.009,.045,w-.06,1,s*(t/2+.025),'z'),C.steel]);
    hs.push(main?[box(w-.072,.65,s*(t/2+.04),w-.048,1.45,s*(t/2+.062)),C.steel]:[box(w-.19,.99,s*(t/2+.04),w-.05,1.01,s*(t/2+.055)),C.steel])}
  const Hd=new T.Mesh(merge(hs),pm(d.p,{gloss:.8}));g.add(L,Hd);if(gls)pane(.07,.1,-.004,w-.07,h-.08,.004,g);
  world.add(g);
  // jambs line the opening
  const [x0,z0,x1,z1]=d.r,e=.012,col=gls?C.frame:main?C.main:C.jamb,fr=[];
  if(d.c[0])fr.push([box(x0-.03,0,z0-e,x0+J-.03,d.h,z1+e),col],[box(x1-J+.03,0,z0-e,x1+.03,d.h,z1+e),col],[box(x0-.03,d.h-J+.02,z0-e,x1+.03,d.h+.02,z1+e),col]);
  else fr.push([box(x0-e,0,z0-.03,x1+e,d.h,z0+J-.03),col],[box(x0-e,0,z1-J+.03,x1+e,d.h,z1+.03),col],[box(x0-e,d.h-J+.02,z0-.03,x1+e,d.h+.02,z1+.03),col]);
  world.add(new T.Mesh(merge(fr),pm(d.p,{gloss:.3})));
  const o={type:'hinge',name:d.name,g,c:d.c,o:d.o,x:d.x+d.c[0]*d.w/2,z:d.z+d.c[1]*d.w/2,a:main||d.name=='Utility'?0:1,to:main||d.name=='Utility'?0:1,held:0,
    pose(){const t=ease(this.a)*(Math.PI/2-.03),x=this.c[0]*Math.cos(t)+this.o[0]*Math.sin(t),z=this.c[1]*Math.cos(t)+this.o[1]*Math.sin(t);g.rotation.y=Math.atan2(-z,x)}};
  L.userData.door=Hd.userData.door=o;o.pose();doors.push(o)}

// sliding balcony doors
const colliders=F.colliders.map(c=>c.slice());
for(const s of F.slides){
  const W=s.x1-s.x0,pw=W/2+.03,t=.022,e=.05,fr=[];
  fr.push([box(s.x0,0,s.z-.06,s.x0+.045,s.h,s.z+.06),C.frame],[box(s.x1-.045,0,s.z-.06,s.x1,s.h,s.z+.06),C.frame],[box(s.x0,s.h-.05,s.z-.06,s.x1,s.h,s.z+.06),C.frame],[box(s.x0,0,s.z-.06,s.x1,.018,s.z+.06),C.frame]);
  world.add(new T.Mesh(merge(fr),pm(s.p,{gloss:.4})));
  const panel=(x,z)=>{const g=new T.Group();g.position.set(x,0,z);g.add(new T.Mesh(merge([[box(0,.02,-t,e,s.h-.05,t),C.frame],[box(pw-e,.02,-t,pw,s.h-.05,t),C.frame],[box(e,.02,-t,pw-e,.09,t),C.frame],[box(e,s.h-.11,-t,pw-e,s.h-.05,t),C.frame],[box(pw-.035,.95,-t-.02,pw-.015,1.25,t+.02),C.steel]]),pm(s.p,{gloss:.4})));pane(e,.09,-.004,pw-e,s.h-.11,.004,g);world.add(g);return g};
  panel(s.x0+.03,s.z-.028);const m=panel(s.x1-pw-.03,s.z+.028),xc=s.x1-pw-.03,xo=s.x0+.09;
  colliders.push([s.x0,s.z-.05,s.x0+pw,s.z+.05]);
  const o={type:'slide',name:'Balcony door',x:s.x1-pw/2,z:s.z,a:.0,to:0,held:0,pose(){m.position.x=lerp(xc,xo,ease(this.a))}};
  m.children.forEach(c=>c.userData.door=o);o.pose();doors.push(o)}

// windows, vents and duct louvres
for(const w of F.windows){const[x0,z0,x1,z1]=w.r,h=x1-x0>z1-z0,c=h?(z0+z1)/2:(x0+x1)/2,b=.035,f=[];
  const bx=(u0,y0,u1,y1,d,col)=>f.push([h?box(u0,y0,c-d,u1,y1,c+d):box(c-d,y0,u0,c+d,y1,u1),col]);const u0=h?x0:z0,u1=h?x1:z1;
  if(w.k=='louvre')for(let y=w.y0+.05;y<w.y1;y+=.1){const g=h?box(u0,y-.004,c-.05,u1,y+.004,c+.05):box(c-.05,y-.004,u0,c+.05,y+.004,u1);f.push([g,[.62,.61,.59]])}
  else{bx(u0,w.y0,u0+b,w.y1,.03,C.frame);bx(u1-b,w.y0,u1,w.y1,.03,C.frame);bx(u0,w.y0,u1,w.y0+b,.03,C.frame);bx(u0,w.y1-b,u1,w.y1,.03,C.frame);
    if(w.k=='frost'){const g=[];const q=h?box(u0+b,w.y0+b,c-.004,u1-b,w.y1-b,c+.004):box(c-.004,w.y0+b,u0+b,c+.004,w.y1-b,u1-b);const m=mat(probeV,`precision highp float;uniform vec3 uSky,uSun;uniform float uExp,uOut,uMinY,uCut;in vec3 vN;in vec3 vP;in vec3 vT;in vec3 vO;out vec4 o;void main(){if(vP.y<uMinY||vP.y>uCut)discard;vec3 c=(vec3(.10,.115,.12)*(uSky+uSun*.02)+.012)*uExp;c=c/(1.+c)*1.1;o=vec4(uOut<.5?c:pow(c,vec3(.45)),1.);}`);world.add(new T.Mesh(merge([[q,[1,1,1]]]),m))}
    else h?pane(u0+b,w.y0+b,c-.004,u1-b,w.y1-b,c+.004):0}
  world.add(new T.Mesh(merge(f),pm(w.p,{gloss:.3})))}

// railings: slim vertical bars on a kerb
for(const r of F.rails){const lx=r.x1-r.x0,lz=r.z1-r.z0,h=lx>lz,L=Math.max(lx,lz);if(L<.25)continue;const c=h?(r.z0+r.z1)/2:(r.x0+r.x1)/2,s=h?r.x0:r.z0,p=[],top=1.15;
  const add=(a,y0,b,y1,d)=>p.push([h?box(a,y0,c-d,b,y1,c+d):box(c-d,y0,a,c+d,y1,b),C.frame]);add(s,top-.04,s+L,top,.03);add(s,.2,s+L,.225,.012);
  const n=Math.round(L/.115);for(let i=0;i<=n;i++){const u=s+L*i/n,k=i%10==0?.018:.007;add(clamp(u-k,s,s+L),i%10==0?.1:.2,clamp(u+k,s,s+L),top-.03,k)}
  world.add(new T.Mesh(merge(p),pm(r.p,{gloss:.3})))}

// fittings shown on the plan: WCs, basins, showers, sink, hob
const dee=(w,l,r)=>{const s=new T.Shape();s.moveTo(-w/2,0);s.lineTo(w/2,0);s.lineTo(w/2,l-w/2);s.absarc(0,l-w/2,w/2,0,Math.PI);s.lineTo(-w/2,0);return s};
const slab=(shape,y0,y1,b)=>{const g=new T.ExtrudeGeometry(shape,{depth:y1-y0-2*b,bevelEnabled:true,bevelThickness:b,bevelSize:b,bevelSegments:3,curveSegments:18});g.rotateX(Math.PI/2);g.translate(0,y1-b,0);return g};
const lathe=(p)=>new T.LatheGeometry(p.map(a=>new T.Vector2(...a)),36);
const KIT={
  wc(){const b=slab(dee(.33,.5),.1,.40,.025);const pos=b.attributes.position;for(let i=0;i<pos.count;i++){const k=clamp((pos.getY(i)-.1)/.28,0,1);pos.setX(i,pos.getX(i)*(.72+.28*k));pos.setZ(i,pos.getZ(i)*(.66+.34*k))}b.computeVertexNormals();
    return[[b,C.white],[slab(dee(.34,.515),.415,.45,.012),C.white],[box(-.11,.95,0,.11,1.10,.012),C.steel],[box(-.1,.965,.012,-.005,1.085,.018),C.steel],[box(.005,.965,.012,.1,1.085,.018),C.steel],[cyl(.012,.02,.3,.62,.03,'z'),C.steel],[box(.285,.55,.03,.315,.68,.05),C.steel]]},
  basin(){const b=lathe([[0,.012],[.12,.014],[.17,.05],[.195,.115],[.205,.12],[.21,.115],[.19,.04],[.14,0],[0,0]]);b.scale(1.05,1,.85);return[[b,C.white],[cyl(.02,.004,0,.018,0),C.steel],[cyl(.017,.2,0,.1,-.215),C.steel],[box(-.012,.18,-.215,.012,.2,-.08),C.steel],[box(-.006,.2,-.23,.006,.212,-.16),C.steel]]},
  shower(){return[[box(-.09,1.0,0,.09,1.12,.04),C.steel],[cyl(.03,.03,0,1.06,.055,'z'),C.steel],[cyl(.009,1.0,0,1.6,.05),C.steel],[cyl(.009,.34,0,2.1,.22,'z'),C.steel],[cyl(.105,.012,0,2.07,.38,'y',28),C.steel],[cyl(.014,.08,-.14,.62,.04,'z'),C.steel]]},
  sink(){return[[box(-.27,0,-.2,.27,.006,.2),C.steel],[box(-.24,.001,-.17,.1,.008,.17),[.2,.2,.205]],...[0,1,2,3,4].map(i=>[box(.13,.006,-.15+i*.07,.25,.011,-.135+i*.07),C.steel]),[cyl(.014,.24,-.07,.12,-.225),C.steel],[box(-.08,.235,-.23,-.06,.255,-.05),C.steel]]},
  hob(){const p=[[box(-.36,0,-.24,.36,.01,.24),C.black]];for(const x of[-.19,.19])for(const z of[-.1,.12]){p.push([cyl(.055,.014,x,.017,z),[.12,.12,.12]],[box(-.1+x,.028,z-.006,.1+x,.038,z+.006),[.05,.05,.05]],[box(x-.006,.028,z-.1,x+.006,.038,z+.1),[.05,.05,.05]])}return p},
  chimney(){return[[box(-.38,.0,-.24,.38,.07,.2),C.steel],[box(-.14,.07,-.24,.14,1.38,-.0),C.steel]]},
  glass(){return[[box(-.45,1.98,-.012,.45,2.0,.012),C.steel],[box(-.45,0,-.012,.45,.015,.012),C.steel]]}};
for(const f of F.fittings){const g=new T.Group();g.position.set(f.x,f.y,f.z);g.rotation.y=f.r*Math.PI/180;g.add(new T.Mesh(merge(KIT[f.k]()),pm(f.p,{gloss:f.k=='glass'?.5:.75,double:true})));
  if(f.k=='glass'){pane(-.45,.015,-.004,.45,1.98,.004,g);colliders.push([f.x-.45,f.z-.02,f.x+.45,f.z+.02])}world.add(g)}

// ceiling lights
const lampMat=mat(probeV,`precision highp float;uniform vec3 uLamp,uSky;uniform float uExp,uOut,uMinY,uCut;in vec3 vN;in vec3 vP;in vec3 vT;in vec3 vO;out vec4 o;void main(){if(vP.y<uMinY||vP.y>uCut)discard;vec3 c=vT*(uLamp*.9+uSky*.16)*uExp;c=c/(1.+c)*1.15;o=vec4(uOut<.5?c*2.:pow(min(c,1.),vec3(.45)),1.);}`);
world.add(new T.Mesh(merge(F.lamps.map(l=>[cyl(.13,.022,l.x,l.y-.011,l.z,'y',28),[1,1,1]])),lampMat));

// wall tops for the overview
{const g=merge(F.caps.map(c=>[box(c[0],F.CUT-.004,c[2],c[1],F.CUT-.002,c[3]),[.2,.225,.22]]));
 const m=mat(probeV,`precision highp float;in vec3 vN;in vec3 vP;in vec3 vT;in vec3 vO;out vec4 o;void main(){o=vec4(.26,.32,.33,1.);}`);const k=new T.Mesh(g,m);homeOnly.add(k);homeOnly.visible=false}

// ---------- outside (indicative) ----------
{const s=new T.Mesh(new T.SphereGeometry(1,40,24),mat(skyV,skyF,{},{side:T.BackSide,depthWrite:false}));s.frustumCulled=false;s.renderOrder=-10;city.add(s)}
const outside=new T.Group();city.add(outside);
const cityMat=k=>mat(cityV,cityF,{uKind:{value:k}});
{const col=(g,c)=>merge([[g,c]]);
 const gp=new T.PlaneGeometry(6000,6000,1,1);gp.rotateX(-Math.PI/2);outside.add(new T.Mesh(col(gp,[.3,.3,.2]),cityMat(0)));
 let sd=7;const rnd=()=>(sd=(sd*16807)%2147483647)/2147483647;const g=new T.BoxGeometry(1,1,1);g.translate(0,.5,0);
 const N=230,im=new T.InstancedMesh(col(g,[.7,.68,.64]),cityMat(1),N),M=new T.Matrix4(),q=new T.Object3D();
 for(let i=0;i<N;i++){let x,z,d;do{const a=rnd()*6.283;d=130+Math.pow(rnd(),.7)*1100;x=Math.cos(a)*d;z=Math.sin(a)*d}while(z<-20&&d<190&&Math.abs(x)<70);
  const tall=rnd()<.42;q.position.set(x,0,z);q.rotation.y=Math.round(rnd()*2)*.35;tall?q.scale.set(18+rnd()*16,45+rnd()*70,18+rnd()*14):q.scale.set(16+rnd()*30,8+rnd()*14,14+rnd()*22);q.updateMatrix();im.setMatrixAt(i,q.matrix)}
 // the project's own neighbouring blocks, from the key plan
 im.frustumCulled=false;outside.add(im);
 const b=(x0,z0,x1,z1,h)=>{const m=new T.Mesh(col(box(x0,0,z0,x1,h,z1),[.7,.68,.64]),cityMat(1));outside.add(m)};
 const S=F.S,X=u=>(u-1190)*S,Z=v=>(v-790)*S;b(X(-2450),Z(155),X(-260),Z(1540),114);b(X(300),Z(1840),X(2200),Z(3200),114);b(X(-300),Z(1580),X(190),Z(3200),114);
 const tr=new T.IcosahedronGeometry(1,1);tr.computeVertexNormals();const tm=new T.InstancedMesh(col(tr,[.13,.22,.07]),cityMat(2),420);
 for(let i=0;i<420;i++){const a=rnd()*6.283,d=38+Math.pow(rnd(),.6)*230,near=i<170;const x=near?3+Math.cos(a)*(33+rnd()*14):Math.cos(a)*d,z=near?-48+Math.sin(a)*(33+rnd()*14):Math.sin(a)*d;const s=2+rnd()*2.4;
  if(!near&&Math.hypot(x,z)<34||(near&&z>-14)){q.scale.set(0,0,0)}else q.scale.set(s,s*1.15,s);q.position.set(x,s*1.1,z);q.rotation.y=a;q.updateMatrix();tm.setMatrixAt(i,q.matrix)}tm.frustumCulled=false;outside.add(tm)}

// ---------- moods ----------
const MOODS={
 morning:{name:'Morning',sky:[1,.99,.98],sun:[6.6,6.0,5.2],lamp:[.42,.385,.34],top:[.22,.44,.86],hor:[.98,.93,.84],glow:[1.0,.62,.3],sunC:[1.5,1.2,.85],ex:1,night:0},
 afternoon:{name:'Afternoon',sky:[1.6,1.55,1.48],sun:[0,0,0],lamp:[.46,.425,.38],top:[.20,.44,.92],hor:[.86,.95,1.04],glow:[.05,.05,.05],sunC:[.75,.72,.66],ex:1,night:0},
 evening:{name:'Evening',sky:[.030,.036,.062],sun:[0,0,0],lamp:[2.0,1.74,1.40],top:[.025,.045,.12],hor:[.20,.15,.19],glow:[0,0,0],sunC:[0,0,0],ex:1.15,night:1}};
let lights=store.get('lights',true);const target=m=>({...MOODS[m],lamp:lights?MOODS[m].lamp:[0,0,0]});
let mood=null,mix={},level=store.get('level',14);
{const az=(78-45)*Math.PI/180,al=22*Math.PI/180;U.uSunDir.value.set(Math.sin(az)*Math.cos(al),Math.sin(al),-Math.cos(az)*Math.cos(al))}
const keys=['sky','sun','lamp','top','hor','glow','sunC'];
function applyMix(){const s=F.scale;U.uSky.value.set(...mix.sky).multiplyScalar(s[0]);U.uSun.value.set(...mix.sun).multiplyScalar(s[1]);U.uLamp.value.set(...mix.lamp).multiplyScalar(s[2]);
  U.uTop.value.set(...mix.top);U.uHor.value.set(...mix.hor);U.uGlow.value.set(...mix.glow);U.uSunC.value.set(...mix.sunC);U.uNight.value=mix.night;
  for(const[p,amb]of probeUsers){const a=F.probes[p];for(let f=0;f<6;f++){const o=f*9;amb[f].set(a[o]*mix.sky[0]+a[o+3]*mix.sun[0]+a[o+6]*mix.lamp[0],a[o+1]*mix.sky[1]+a[o+4]*mix.sun[1]+a[o+7]*mix.lamp[1],a[o+2]*mix.sky[2]+a[o+5]*mix.sun[2]+a[o+8]*mix.lamp[2])}}}
let fadeFrom=null,fadeT=1;
function setMood(m,now){mood=m;store.set('mood',m);const t=target(m);if(now||!mix.sky){mix=JSON.parse(JSON.stringify(t));fadeT=1;applyMix()}else{fadeFrom=JSON.parse(JSON.stringify(mix));fadeT=0}}
function tickMood(dt){if(fadeT>=1)return;fadeT=Math.min(1,fadeT+dt/1.1);const t=target(mood),e=ease(fadeT);for(const k of keys)mix[k]=mix[k].map((_,i)=>lerp(fadeFrom[k][i],t[k][i],e));mix.night=lerp(fadeFrom.night,t.night,e);mix.ex=lerp(fadeFrom.ex,t.ex,e);applyMix()}
const lum=v=>v[0]*.2126+v[1]*.7152+v[2]*.0722;
function roomExp(i){const a=R[i].avg,l=a[0]*lum(mix.sky)+a[1]*lum(mix.sun)+a[2]*(i==RI.lobby?1.9:lum(mix.lamp));return clamp((1-.2*mix.night)*Math.pow(Math.max(l,.003),-.74),.55,34)}
function setLevel(n){level=n;store.set('level',n);U.uGY.value=outside.position.y=-(n*3.1+1)}

// ---------- paint ----------
const PAINTS=[['Soft white','#efeeea'],['Ivory','#f0e8d6'],['Greige','#cfc6b8'],['Clay','#c9a08a'],['Blush','#e3c8bf'],['Mustard','#d3a950'],['Sage','#a9b59a'],['Powder blue','#a9c0cc'],['Deep teal','#2f5f66'],['Charcoal','#4a4d50']];
const hall=['living','dining','passage'].map(i=>RI[i]);
const linc=h=>[1,3,5].map(i=>Math.pow(parseInt(h.slice(i,i+2),16)/255,2.2));
let paint=store.get('paint',{});
const group=i=>hall.includes(i)?hall:R[i].id=='dress'||R[i].id=='master'?[RI.master,RI.dress]:[i];
function applyPaint(){R.forEach((r,i)=>U.uPaint.value[i].set(...linc(PAINTS[paint[r.id]??0][1])))}

// ---------- walking ----------
const blocked=(x,z,r=RAD)=>{for(const c of colliders){const dx=x-clamp(x,c[0],c[2]),dz=z-clamp(z,c[1],c[3]);if(dx*dx+dz*dz<r*r)return true}return false};
const byArea=R.map((_,i)=>i).sort((a,b)=>area(a)-area(b));function area(i){return R[i].rects.reduce((s,q)=>s+(q[2]-q[0])*(q[3]-q[1]),0)}
const roomAt=(x,z)=>{for(const i of byArea)for(const q of R[i].rects)if(x>=q[0]&&x<=q[2]&&z>=q[1]&&z<=q[3])return i;return -1};
// path grid
const CELL=.08,gx0=-11,gz0=-7.5,GW=276,GH=180,free=new Uint8Array(GW*GH);
for(let j=0;j<GH;j++)for(let i=0;i<GW;i++){const x=gx0+(i+.5)*CELL,z=gz0+(j+.5)*CELL;free[j*GW+i]=!blocked(x,z,RAD+.02)&&(roomAt(x,z)>=0||doors.some(d=>Math.hypot(d.x-x,d.z-z)<.75))?1:0}
const cellOf=(x,z)=>[clamp(Math.floor((x-gx0)/CELL),0,GW-1),clamp(Math.floor((z-gz0)/CELL),0,GH-1)];
function nearFree(x,z){const[ci,cj]=cellOf(x,z);let b=null,bd=1e9;for(let r=0;r<16;r++){for(let j=-r;j<=r;j++)for(let i=-r;i<=r;i++){const a=ci+i,c=cj+j;if(a<0||c<0||a>=GW||c>=GH||!free[c*GW+a])continue;const d=i*i+j*j;if(d<bd){bd=d;b=[a,c]}}if(b&&bd<=r*r)break}return b}
function path(x0,z0,x1,z1){const s=nearFree(x0,z0),e=nearFree(x1,z1);if(!s||!e)return null;const N=GW*GH,g=new Float32Array(N).fill(1e9),from=new Int32Array(N).fill(-1),done=new Uint8Array(N),S=s[1]*GW+s[0],E=e[1]*GW+e[0];
  const heap=[];const push=(f,n)=>{let i=heap.length;heap.push([f,n]);while(i){const p=(i-1)>>1;if(heap[p][0]<=heap[i][0])break;[heap[p],heap[i]]=[heap[i],heap[p]];i=p}};
  const pop=()=>{const t=heap[0],l=heap.pop();if(heap.length){heap[0]=l;let i=0;for(;;){let c=2*i+1;if(c>=heap.length)break;if(c+1<heap.length&&heap[c+1][0]<heap[c][0])c++;if(heap[i][0]<=heap[c][0])break;[heap[c],heap[i]]=[heap[i],heap[c]];i=c}}return t[1]};
  const hh=n=>Math.hypot(n%GW-e[0],(n/GW|0)-e[1]);g[S]=0;push(hh(S),S);
  while(heap.length){const n=pop();if(done[n])continue;done[n]=1;if(n==E)break;const i=n%GW,j=n/GW|0;for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){if(!a&&!b)continue;const u=i+a,v=j+b;if(u<0||v<0||u>=GW||v>=GH)continue;const m=v*GW+u;if(!free[m]||done[m]||(a&&b&&(!free[j*GW+u]||!free[v*GW+i])))continue;
    let w=0;for(const[p,q]of[[3,0],[-3,0],[0,3],[0,-3]]){const y=(v+q)*GW+u+p;if(!free[y])w+=.35}const c=g[n]+Math.hypot(a,b)*(1+w);if(c<g[m]){g[m]=c;from[m]=n;push(c+hh(m),m)}}}
  if(from[E]<0&&S!=E)return null;const p=[];for(let n=E;n>=0;n=from[n])p.push([gx0+(n%GW+.5)*CELL,gz0+((n/GW|0)+.5)*CELL]);p.reverse();
  const see=(a,b)=>{const L=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.ceil(L/.05);for(let i=0;i<=n;i++){const[u,v]=cellOf(lerp(a[0],b[0],i/n),lerp(a[1],b[1],i/n));if(!free[v*GW+u])return false}return true};
  const out=[p[0]];let i=0;while(i<p.length-1){let j=p.length-1;while(j>i+1&&!see(p[i],p[j]))j=Math.max(i+1,j-Math.max(1,(j-i)>>3));out.push(p[j]);i=j}return out}

// ---------- state ----------
const me={x:0,z:0,yaw:0,pitch:0,vx:0,vz:0,bob:0};let mode='intro',walk=null,room=-1,exp=3,tour=null,measuring=false,span=null;
const start=R[RI.dining].view;const yawTo=(x,z,a,b)=>Math.atan2(-(a-x),-(b-z));
function place(v){me.x=v[0];me.z=v[1];me.yaw=yawTo(v[0],v[1],v[2],v[3]);me.pitch=v[4]??-.05;me.vx=me.vz=0;walk=null}
const X=u=>(u-1190)*F.S,Z=v=>(v-790)*F.S;const ENTRY=[X(545),Z(1165),X(640),Z(300)];place(ENTRY);
const orb={yaw:.42,pitch:.98,dist:21,x:.1,z:0,tx:.1,tz:0};
function goRoom(i){const v=R[i].view;if(mode!='walk')return drop(v);const p=path(me.x,me.z,v[0],v[1]);if(!p)return jump(v);startWalk(p,v)}
function startWalk(p,look){let L=0;for(let i=1;i<p.length;i++)L+=Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]);if(calm&&look)return jump(look);walk={p,i:1,look,sp:clamp(L/4.5,1.7,3.6),turn:0};}
function jump(v){$('fade').classList.add('on');setTimeout(()=>{place(v);exp=roomExp(Math.max(0,roomAt(v[0],v[1])));$('fade').classList.remove('on')},230)}

// overview <-> inside flight
let fly=null;
function pose(){return{p:cam.position.clone(),q:cam.quaternion.clone(),fov:cam.fov}}
function setCut(on){U.uCut.value=on?F.CUT:50;homeOnly.visible=on;city.visible=!on}
function drop(v){place(v);setPanel(null);const a=pose();mode='fly';fly={a,t:0,d:calm?.01:1.9,end(){mode='walk';document.body.classList.remove('over')}};$('over').setAttribute('aria-pressed',false);clearSpan()}
function overview(){if(mode!='walk')return;setPanel(null);endTour();walk=null;clearSpan();setMeasure(false);mode='fly';document.body.classList.add('over');$('over').setAttribute('aria-pressed',true);$('labels').style.opacity=0;const a=pose();orb.tx=orb.x=.1;orb.tz=orb.z=0;orb.yaw=tall()?1.38:.42;orb.pitch=tall()?1.12:.98;orb.dist=fitDist();fly={a,t:0,d:calm?.01:1.7,up:true,end(){mode='over';$('labels').style.opacity=1}}}
const tall=()=>innerWidth<innerHeight*.8;
const fitDist=()=>{const as=innerWidth/innerHeight,k=1/Math.tan(25*Math.PI/180);return tall()&&mode!='intro'?Math.max(8.9/as,11.5)*k:clamp(11.6*k/Math.min(as,1.5),17,56)};
const insideFov=()=>innerWidth>innerHeight?64:78;
function orbCam(){const cp=Math.cos(orb.pitch);cam.position.set(orb.x+Math.sin(orb.yaw)*cp*orb.dist,Math.sin(orb.pitch)*orb.dist,orb.z+Math.cos(orb.yaw)*cp*orb.dist);cam.lookAt(orb.x,mode=='intro'?(tall()?2.5:4.6):.4,orb.z);cam.fov=50}
function eyeCam(){cam.position.set(me.x,EYE+Math.sin(me.bob)*.012,me.z);cam.rotation.set(me.pitch,me.yaw,0,'YXZ');cam.fov=insideFov()}

// ---------- tour ----------
const TOUR=['living','bliving','bed3','bbed3','t3','dining','kitchen','butil','passage','bed1','t1','bed2','bbed2','t2','master','bmaster','dress','tmaster'];
function startTour(){setPanel(null);if(mode!='walk'){drop(ENTRY)}tour={i:-1,wait:.6};toast('Touring every room. Touch anything to stop.')}
function endTour(){if(tour){tour=null;walk=null}}
function tickTour(dt){if(!tour||walk||mode!='walk')return;tour.wait-=dt;if(tour.i>=0)me.yaw+=dt*.16*(tour.i%2?1:-1);if(tour.wait<0){if(++tour.i>=TOUR.length){tour=null;toast('That was the whole flat.');return}tour.wait=2.6;const v=R[RI[TOUR[tour.i]]].view,p=path(me.x,me.z,v[0],v[1]);p?startWalk(p,v):jump(v)}}

// ---------- input ----------
const held={};let stick=[0,0];
addEventListener('keydown',e=>{if(e.target.matches?.('input'))return;const k=e.key.toLowerCase();if(k=='escape'){setPanel(null);setMeasure(false)}held[k]=1;if(/^arrow/.test(k)&&mode=='walk')e.preventDefault()});
addEventListener('keyup',e=>held[e.key.toLowerCase()]=0);addEventListener('blur',()=>{for(const k in held)held[k]=0});
const pts=new Map();let moved=0,downT=0,pinch=0,pc=null;
canvas.addEventListener('pointerdown',e=>{canvas.setPointerCapture(e.pointerId);pts.set(e.pointerId,[e.clientX,e.clientY]);if(pts.size==1){moved=0;downT=e.timeStamp}if(pts.size==2){const[a,b]=[...pts.values()];pinch=Math.hypot(a[0]-b[0],a[1]-b[1]);pc=[(a[0]+b[0])/2,(a[1]+b[1])/2];moved=99}if(tour)endTour()});
canvas.addEventListener('pointermove',e=>{const p=pts.get(e.pointerId);if(!p)return;const dx=e.clientX-p[0],dy=e.clientY-p[1];p[0]=e.clientX;p[1]=e.clientY;moved+=Math.abs(dx)+Math.abs(dy);
  if(mode=='walk'&&pts.size==1){const k=cam.fov/innerHeight*Math.PI/180*(e.pointerType=='touch'?1.5:1.25);me.yaw+=dx*k;me.pitch=clamp(me.pitch+dy*k,-1.35,1.35);if(walk&&moved>8)walk.free=true}
  if(mode=='over'){if(pts.size==1){orb.yaw-=dx*.006;orb.pitch=clamp(orb.pitch+dy*.005,.35,1.55)}
    else if(pts.size==2){const[a,b]=[...pts.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1]),c=[(a[0]+b[0])/2,(a[1]+b[1])/2];orb.dist=clamp(orb.dist*pinch/d,5,60);pinch=d;const s=orb.dist/innerHeight*.95,mx=(c[0]-pc[0])*s,my=(c[1]-pc[1])*s;pc=c;const cy=Math.cos(orb.yaw),sy=Math.sin(orb.yaw);orb.x=clamp(orb.x-mx*cy-my*sy,-10,10);orb.z=clamp(orb.z+mx*sy-my*cy,-7,7)}}});
const up=e=>{if(!pts.has(e.pointerId))return;pts.delete(e.pointerId);if(e.type=='pointerup'&&!pts.size&&moved<9&&e.timeStamp-downT<450)tap(e.clientX,e.clientY)};
canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',up);
canvas.addEventListener('wheel',e=>{e.preventDefault();if(mode=='over')orb.dist=clamp(orb.dist*Math.exp(e.deltaY*.001),5,60);else if(mode=='walk'){walk=null;const s=-Math.sign(e.deltaY)*.25;tryMove(-Math.sin(me.yaw)*s,-Math.cos(me.yaw)*s)}},{passive:false});
const ray=new T.Raycaster();
function cast(x,y,extra=true){ray.setFromCamera(new T.Vector2(x/innerWidth*2-1,1-y/innerHeight*2),cam);const l=[walls,floors];if(extra)world.traverse(o=>{if(o.userData.door)l.push(o)});return ray.intersectObjects(l,false).filter(h=>h.point.y<U.uCut.value)}
function tap(x,y){if(panelOpen){setPanel(null);return}
  if(mode=='over'){const h=cast(x,y,false)[0];let px,pz;if(h){px=h.point.x;pz=h.point.z}else return;const i=roomAt(px,pz);if(i>=0){const f=nearFree(px,pz);const v=R[i].view;drop(roomAt(gx0+f[0]*CELL,gz0+f[1]*CELL)==i&&Math.hypot(px-v[0],pz-v[1])>0?v:v)}return}
  if(mode!='walk')return;const h=cast(x,y)[0];if(!h)return;
  if(measuring)return measure(h);
  if(h.object.userData.door){const d=h.object.userData.door;if(h.distance<5){d.to=d.to>.5?0:1;d.held=1.5;return}}
  if(h.object==floors||h.face&&h.face.normal.y>.5&&h.point.y<.2){const p=path(me.x,me.z,h.point.x,h.point.z);if(p){startWalk(p);walk.sp=2.1;const d=$('dot');d.hidden=true;d.style.left=x+'px';d.style.top=y+'px';void d.offsetWidth;d.hidden=false}}}
// thumb stick
{const s=$('stick'),k=s.firstElementChild;let id=null;const mv=e=>{if(e.pointerId!==id)return;const r=s.getBoundingClientRect();let x=(e.clientX-r.left-r.width/2)/40,y=(e.clientY-r.top-r.height/2)/40;const l=Math.hypot(x,y);if(l>1){x/=l;y/=l}stick=[x,y];k.style.transform=`translate(${x*36}px,${y*36}px)`};
 const end=e=>{if(e.pointerId!==id)return;id=null;stick=[0,0];k.style.transform=''};s.addEventListener('pointerdown',e=>{id=e.pointerId;s.setPointerCapture(id);endTour();mv(e)});s.addEventListener('pointermove',mv);s.addEventListener('pointerup',end);s.addEventListener('pointercancel',end)}

function tryMove(dx,dz){const n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.06));for(let i=0;i<n;i++){const x=me.x+dx/n,z=me.z+dz/n;if(!blocked(x,me.z)&&inHouse(x,me.z))me.x=x;if(!blocked(me.x,z)&&inHouse(me.x,z))me.z=z}}
const inHouse=(x,z)=>{const[i,j]=cellOf(x,z);if(roomAt(x,z)>=0)return true;return !!free[j*GW+i]};
function autoDoors(dt,dx,dz){for(const d of doors){d.held=Math.max(0,d.held-dt);const ex=d.x-me.x,ez=d.z-me.z,l=Math.hypot(ex,ez);if((dx||dz)&&d.to<.5&&!d.held&&l<1.35&&(l<.45||(ex*dx+ez*dz)/(l*Math.hypot(dx,dz))>.6))d.to=1;
  if(d.a!=d.to){const s=dt/(d.type=='slide'?.75:.6);d.a=d.a<d.to?Math.min(d.to,d.a+s):Math.max(d.to,d.a-s);d.pose()}}}
const angd=(a,b)=>{let d=(b-a)%(2*Math.PI);if(d>Math.PI)d-=2*Math.PI;if(d<-Math.PI)d+=2*Math.PI;return d};

function tickWalk(dt){
  let f=(held.w||held.arrowup?1:0)-(held.s||held.arrowdown?1:0)-stick[1], s=(held.d?1:0)-(held.a?1:0)+stick[0];const turn=(held.arrowleft||held.q?1:0)-(held.arrowright||held.e?1:0);
  if(turn){me.yaw+=turn*dt*1.9;endTour()}
  const l=Math.hypot(f,s);let mx=0,mz=0;
  if(l>.05){endTour();walk=null;if(l>1){f/=l;s/=l}const sp=held.shift?3.4:1.9,c=Math.cos(me.yaw),n=Math.sin(me.yaw);mx=(-n*f+c*s)*sp;mz=(-c*f-n*s)*sp}
  if(walk){const w=walk;if(w.i<w.p.length){const t=w.p[w.i];let dx=t[0]-me.x,dz=t[1]-me.z,d=Math.hypot(dx,dz);const st=w.sp*dt;if(d<=st+.02){me.x=t[0];me.z=t[1];w.i++}else{me.x+=dx/d*st;me.z+=dz/d*st}me.bob+=dt*w.sp*4;
      if(!w.free){let r=.9,k=w.i,px=me.x,pz=me.z;while(k<w.p.length&&r>0){const q=w.p[k],e=Math.hypot(q[0]-px,q[1]-pz);if(e>=r){px+=(q[0]-px)/e*r;pz+=(q[1]-pz)/e*r;break}r-=e;px=q[0];pz=q[1];k++}if(Math.hypot(px-me.x,pz-me.z)>.3)me.yaw+=angd(me.yaw,yawTo(me.x,me.z,px,pz))*(1-Math.exp(-dt*5));me.pitch*=Math.exp(-dt*2)}
      autoDoors(dt,dx,dz)}
    else if(w.look&&!w.free){const y=yawTo(w.look[0],w.look[1],w.look[2],w.look[3]),d=angd(me.yaw,y);me.yaw+=d*(1-Math.exp(-dt*3.5));me.pitch+=((w.look[4]??-.05)-me.pitch)*(1-Math.exp(-dt*3));w.turn+=dt;if(Math.abs(d)<.02||w.turn>2.2)walk=null;autoDoors(dt,0,0)}else{walk=null;autoDoors(dt,0,0)}
    me.vx=me.vz=0;return}
  const k=1-Math.exp(-dt*10);me.vx+=(mx-me.vx)*k;me.vz+=(mz-me.vz)*k;const v=Math.hypot(me.vx,me.vz);if(v>.02){tryMove(me.vx*dt,me.vz*dt);me.bob+=dt*v*4}
  autoDoors(dt,mx,mz)}

// ---------- measure ----------
const ftin=m=>{let i=Math.round(m/.0254);return`${Math.floor(i/12)}′ ${i%12}″`};
const spanMesh=new T.Mesh(merge([[box(-.5,-.5,-.5,.5,.5,.5),[1,1,1]]]),new T.ShaderMaterial({glslVersion:T.GLSL3,depthTest:false,transparent:true,vertexShader:'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'out vec4 o;void main(){o=vec4(.06,.42,.52,1.);}'}));spanMesh.visible=false;spanMesh.renderOrder=20;spanMesh.frustumCulled=false;scene.add(spanMesh);
const spanLab=document.createElement('div');spanLab.className='span';spanLab.hidden=true;$('labels').append(spanLab);
function clearSpan(){span=null;spanMesh.visible=false;spanLab.hidden=true}
function measure(h){const n=h.face.normal.clone().transformDirection(h.object.matrixWorld);const a=h.point.clone().addScaledVector(n,.004);const r=new T.Raycaster(a,n);const k=r.intersectObjects([walls,floors],false)[0];if(!k){toast('Nothing opposite that spot.');return}
  span={a:h.point.clone(),b:k.point.clone(),n};const d=k.distance+.004;spanMesh.position.copy(span.a).lerp(span.b,.5);spanMesh.scale.set(.012+Math.abs(n.x)*d,.012+Math.abs(n.y)*d,.012+Math.abs(n.z)*d);spanMesh.visible=true;spanLab.innerHTML=`${ftin(d)}<small>${d.toFixed(2)} m</small>`;spanLab.hidden=false;$('toast').classList.remove('on')}
function setMeasure(on){measuring=on;$('measure').setAttribute('aria-pressed',on);if(!on)clearSpan();else toast('Tap any wall to measure to the one opposite. Tap the floor for ceiling height.',6000)}

// ---------- labels ----------
const labs=R.map((r,i)=>{const d=document.createElement('div');d.className='lab';d.innerHTML=r.name.replace('Bedroom passage','Passage')+(r.dims?`<small>${r.dims}</small>`:'');d.hidden=true;$('labels').append(d);const q=r.rects[0];return{d,p:r.id=='living'?V3(X(705),.3,Z(470)):r.id=='dining'?V3(X(800),.3,Z(960)):V3((q[0]+q[2])/2,.3,(q[1]+q[3])/2),i}});
const pv=V3();
function project(el,p){pv.copy(p).project(cam);const v=pv.z<1;el.style.transform=`translate(${((pv.x+1)/2*innerWidth).toFixed(1)}px,${((1-pv.y)/2*innerHeight).toFixed(1)}px) translate(-50%,-50%)`;return v}
function tickLabels(){const on=mode=='over',boxes=[];for(const l of labs){let vis=on;if(on){vis=project(l.d,l.p);if(vis){const w=l.d.offsetWidth/2||40,h=l.d.offsetHeight/2||12,x=(pv.x+1)/2*innerWidth,y=(1-pv.y)/2*innerHeight;if(boxes.some(b=>Math.abs(b[0]-x)<b[2]+w&&Math.abs(b[1]-y)<b[3]+h))l.d.style.opacity=0;else{boxes.push([x,y,w,h]);l.d.style.opacity=1}}}l.d.hidden=!vis}
  if(span){const m=span.a.clone().lerp(span.b,.5);spanLab.style.visibility=project(spanLab,m)?'':'hidden'}}

// ---------- minimap ----------
const map=$('map'),mc=map.getContext('2d');const MB=[X(20),Z(20),X(2260),Z(1570)];let mapBase=null,mapS=1;
function drawMapBase(){const w=map.clientWidth,h=w*(MB[3]-MB[1])/(MB[2]-MB[0]),d=Math.min(devicePixelRatio||1,2.5);map.style.height=h+'px';map.width=w*d;map.height=h*d;mapS=map.width/(MB[2]-MB[0]);const c=document.createElement('canvas');c.width=map.width;c.height=map.height;const g=c.getContext('2d');
  const r=(q,f)=>{g.fillStyle=f;g.fillRect((q[0]-MB[0])*mapS,(q[1]-MB[1])*mapS,(q[2]-q[0])*mapS,(q[3]-q[1])*mapS)};
  R.forEach(o=>{if(o.kind!='lobby')o.rects.forEach(q=>r(q,o.kind=='balcony'?'#cfdadb':o.kind=='toilet'?'#dfe5e5':o.floor=='wood'?'#e6d5c1':'#f2ebde'))});F.colliders.forEach(q=>r(q,'#2b3a3a'));mapBase=c}
function drawMap(){if(!map.clientWidth)return;if(!mapBase)drawMapBase();mc.clearRect(0,0,map.width,map.height);mc.drawImage(mapBase,0,0);const x=(me.x-MB[0])*mapS,y=(me.z-MB[1])*mapS,k=map.width/map.clientWidth;mc.save();mc.translate(x,y);mc.rotate(-me.yaw);
  mc.fillStyle='#0f4c5c40';mc.beginPath();mc.moveTo(0,0);mc.arc(0,0,30*k,-Math.PI/2-.55,-Math.PI/2+.55);mc.fill();mc.fillStyle='#0f4c5c';mc.strokeStyle='#fff';mc.lineWidth=2*k;mc.beginPath();mc.arc(0,0,5.5*k,0,7);mc.fill();mc.stroke();mc.restore();
  // north, from the plan's own arrow
  mc.save();mc.translate(map.width-15*k,map.height-15*k);mc.rotate(-Math.PI/4);mc.fillStyle='#0f4c5c';mc.beginPath();mc.moveTo(0,-9*k);mc.lineTo(4*k,2*k);mc.lineTo(-4*k,2*k);mc.fill();mc.translate(0,8*k);mc.rotate(Math.PI/4);mc.font=`600 ${10*k}px sans-serif`;mc.textAlign='center';mc.textBaseline='middle';mc.fillText('N',0,0);mc.restore()}
map.addEventListener('click',e=>{if(mode!='walk')return;endTour();const r=map.getBoundingClientRect(),x=MB[0]+(e.clientX-r.left)/r.width*(MB[2]-MB[0]),z=MB[1]+(e.clientY-r.top)/r.height*(MB[3]-MB[1]);const c=nearFree(x,z);if(!c)return;const px=gx0+(c[0]+.5)*CELL,pz=gz0+(c[1]+.5)*CELL,i=roomAt(px,pz);if(i<0)return;const q=R[i].rects[0];let tx=(q[0]+q[2])/2,tz=(q[1]+q[3])/2;if(Math.hypot(tx-px,tz-pz)<.5){tx=px-Math.sin(me.yaw);tz=pz-Math.cos(me.yaw)}clearSpan();jump([px,pz,tx,tz])});

// ---------- panels ----------
let panelOpen=null,toastT;
function toast(s,ms=4200){const t=$('toast');t.textContent=s;t.classList.add('on');clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove('on'),ms)}
const btn=(html,on,fn)=>{const b=document.createElement('button');b.innerHTML=html;if(on){b.classList.add('on');b.setAttribute('aria-pressed','true')}b.onclick=fn;return b};
const PANELS={
 rooms(el){const t=btn('Tour every room',0,startTour);t.className='wide';const g=document.createElement('div');g.className='rooms';R.forEach((r,i)=>{g.append(btn(r.name+(r.dims?`<small>${r.dims}</small>`:''),i==room&&mode=='walk',()=>{setPanel(null);endTour();clearSpan();goRoom(i)}))});el.append(t,g)},
 light(el){const s=document.createElement('div');s.className='seg';for(const k in MOODS)s.append(btn(MOODS[k].name,k==mood,()=>{setMood(k);setPanel('light')}));
  const p=document.createElement('p');p.textContent={morning:'About 7 am in early summer. The big balconies face north-east, so the sun comes straight in.',afternoon:'The sun is behind the building, so the rooms get soft, even sky light.',evening:'After sunset.'}[mood];
  const l=document.createElement('div');l.className='fl';l.innerHTML='<label for="lvl">View from floor</label><output></output>';const r=document.createElement('input');Object.assign(r,{type:'range',id:'lvl',min:1,max:32,value:level});const o=l.querySelector('output');o.textContent=level;r.oninput=()=>{setLevel(+r.value);o.textContent=r.value};const n=document.createElement('p');n.style.marginTop='0';n.textContent='The surroundings are made up, just to give a sense of height.';const sw=document.createElement('div');sw.className='seg';sw.style.marginTop='12px';for(const[v,n]of[[true,'Ceiling lights on'],[false,'Off']])sw.append(btn(n,lights==v,()=>{lights=v;store.set('lights',v);setMood(mood);setPanel('light')}));el.append(s,p,sw,l,r,n)},
 paint(el){const i=room<0||R[room].kind=='balcony'||R[room].kind=='lobby'?-1:room;if(i<0){el.innerHTML='<p style="margin:2px">Walk into a room to try wall colours there.</p>';return}
  const g=group(i),h=document.createElement('h2');h.textContent='Walls in '+(g==hall||g.length>2?'living, dining and passage':R[g[0]].name.toLowerCase());const s=document.createElement('div');s.className='sw';const cur=paint[R[i].id]??0;
  PAINTS.forEach(([n,c],k)=>s.append(btn(`<i style="background:${c}"></i>${n}`,k==cur,()=>{g.forEach(j=>paint[R[j].id]=k);store.set('paint',paint);applyPaint();setPanel('paint')})));
  const w=document.createElement('div');w.className='row';w.append(btn('Use in every room',0,()=>{R.forEach(r=>paint[r.id]=cur);store.set('paint',paint);applyPaint();toast('Applied everywhere.')}),btn('Reset all',0,()=>{paint={};store.set('paint',paint);applyPaint();setPanel('paint')}));el.append(h,s,w)}};
function setPanel(k){panelOpen=k;const p=$('panel'),y=p.scrollTop;p.innerHTML='';p.hidden=!k;document.body.classList.toggle('panel',!!k);document.querySelectorAll('[data-p]').forEach(b=>b.classList.toggle('on',b.dataset.p==k));if(k){PANELS[k](p);p.scrollTop=y;setMeasure(false)}}
document.querySelectorAll('[data-p]').forEach(b=>b.onclick=()=>{endTour();setPanel(panelOpen==b.dataset.p?null:b.dataset.p)});
$('measure').onclick=()=>{setPanel(null);endTour();if(mode=='over'){drop(R[RI.living].view);setTimeout(()=>setMeasure(true),2000);return}setMeasure(!measuring)};
$('over').onclick=()=>{mode=='over'?drop(R[Math.max(0,room)].view):overview()};

// ---------- floor reflections ----------
const rt=new T.WebGLRenderTarget(64,64,{type:T.HalfFloatType,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter});
const vc=new T.PerspectiveCamera();const bias=new T.Matrix4().set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1);let refl=true;
function reflect(){if(!refl||U.uCut.value<40){U.uHasRefl.value=0;return}
  const d=V3(0,0,-1).applyQuaternion(cam.quaternion),u=V3(0,1,0).applyQuaternion(cam.quaternion);vc.position.set(cam.position.x,-cam.position.y,cam.position.z);vc.up.set(u.x,-u.y,u.z);vc.lookAt(vc.position.x+d.x,vc.position.y-d.y,vc.position.z+d.z);vc.projectionMatrix.copy(cam.projectionMatrix);vc.projectionMatrixInverse.copy(cam.projectionMatrixInverse);vc.updateMatrixWorld();
  U.uReflM.value.copy(bias).multiply(vc.projectionMatrix).multiply(vc.matrixWorldInverse);U.uOut.value=0;U.uMinY.value=.004;U.tRefl.value=null;floors.visible=false;const sv=spanMesh.visible;spanMesh.visible=false;
  gl.setRenderTarget(rt);gl.render(scene,vc);gl.setRenderTarget(null);spanMesh.visible=sv;floors.visible=true;U.uOut.value=1;U.uMinY.value=-50;U.tRefl.value=rt.texture;U.uHasRefl.value=1}

// ---------- loop ----------
function resize(){const w=innerWidth,h=innerHeight;gl.setPixelRatio(PR);gl.setSize(w,h,false);cam.aspect=w/h;const k=coarse?.42:.5;rt.setSize(Math.max(64,Math.round(w*PR*k)),Math.max(64,Math.round(h*PR*k)));mapBase=null;if(mode=='intro'||mode=='over')orb.dist=mode=='intro'?fitDist()*(tall()?1.14:1.5):fitDist()}
addEventListener('resize',resize);
let last=0,slow=0,frames=0;
function frame(t){const dt=Math.min(.05,(t-last)/1000||.016);const raw=t-last;last=t;update(dt);draw();
  // keep it smooth on modest phones
  if(mode=='walk'&&raw<200){frames++;if(raw>27)slow++;if(frames>=90){if(slow>45){if(PR>1.05){PR=Math.max(1,PR*.8);resize()}else refl=false}frames=slow=0}}}
function update(dt){tickMood(dt);
  if(mode=='intro'){if(!calm)orb.yaw+=dt*.07;orb.pitch=.86;orbCam()}
  else if(mode=='over'){orbCam()}
  else if(mode=='walk'){tickTour(dt);tickWalk(dt);eyeCam()}
  else if(mode=='fly'){fly.t=Math.min(1,fly.t+dt/fly.d);const e=ease(fly.t),a=fly.a;if(fly.up){orbCam()}else eyeCam();const p=cam.position.clone(),q=cam.quaternion.clone(),f=cam.fov;cam.position.lerpVectors(a.p,p,e);cam.quaternion.slerpQuaternions(a.q,q,e);cam.fov=lerp(a.fov,f,e);const hi=cam.position.y>F.CUT+.02;if(hi!=homeOnly.visible)setCut(hi);if(fly.t>=1){setCut(!!fly.up);const x=fly;fly=null;x.end()}}
  cam.updateProjectionMatrix();cam.updateMatrixWorld();
  const i=roomAt(me.x,me.z);if(mode=='walk'&&i>=0&&i!=room){room=i;$('roomName').textContent=R[i].name;$('roomDims').textContent=R[i].dims;if(panelOpen=='paint')setPanel('paint')}
  if(mode=='over'&&room!=-2){room=-2;$('roomName').textContent='Overview';$('roomDims').textContent='Tap a room to step inside'}
  const over=U.uCut.value<40,want=over?({morning:2.1,afternoon:2.3,evening:2.0}[mood]):roomExp(Math.max(0,i));exp+=(want-exp)*(1-Math.exp(-dt*(over||fly?6:2.2)));U.uExp.value=exp;
  U.uEx.value=mix.ex*(mix.night>.5?1.1:1.15+.14*Math.min(exp,6));U.uFill.value=over?.07:0}
function draw(){reflect();gl.render(scene,cam);tickLabels();if(mode=='walk')drawMap()}
setLevel(level);applyPaint();setMood(MOODS[store.get('mood','')]?store.get('mood'):'morning',true);setCut(true);resize();exp=2.1;
gl.compile(scene,cam);
$('bar').style.width='100%';$('startText').textContent='Start walking';$('start').disabled=false;
$('start').onclick=()=>{document.body.classList.remove('intro');drawMapBase();drop(ENTRY);setTimeout(()=>toast(coarse?'Left thumb to walk, drag to look around. Tap doors to open or close them.':'W A S D to walk, drag to look around. Click the floor to go there, or a door to open it.',7000),2300)};
if(!new URLSearchParams(location.search).has('still'))gl.setAnimationLoop(frame);
// small hook for testing
window.flat={update,draw,me,R,RI,setMood,overview,drop,place,setCut,path,doors,setPanel,roomExp,measureAt:(x,y)=>measure(cast(x,y)[0]),get mode(){return mode},setMode(m){mode=m},snapExp(){for(let i=0;i<60;i++)update(.05)},gl,goRoom,setLevel,roomAt,blocked};
