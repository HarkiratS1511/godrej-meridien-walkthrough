// All materials are lit from baked light: three lightmaps (sky, morning sun, ceiling lights) mixed live.
export const common = /* glsl */`
uniform float uExp, uOut, uMinY, uCut;
vec3 finish(vec3 c){
  if (uOut < .5) return c;                       // reflections stay linear
  float l = dot(c, vec3(.2126,.7152,.0722));
  float t = l*(1.+l/6.25)/(1.+l);
  c = mix(c*(t/max(l,1e-4)), c/(1.+c)*1.25, .35);
  c = clamp(c,0.,1.);
  c = mix(c*12.92, 1.055*pow(c,vec3(1./2.4))-.055, step(.0031308,c));
  return c + (fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.;
}
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
`;

export const surfV = /* glsl */`
in vec2 luv; in vec2 info;
out vec2 vL; out vec3 vP; out vec3 vN; flat out ivec2 vI;
void main(){ vL=luv; vP=position; vN=normal; vI=ivec2(info+.5); gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`;

export const surfF = /* glsl */`
precision highp float; precision highp int;
${common}
uniform sampler2D tSky, tSun, tLamp, tMarble, tWood, tRefl;
uniform vec3 uSky, uSun, uLamp, uPaint[NROOMS];
uniform mat4 uReflM; uniform float uHasRefl, uFill;
in vec2 vL; in vec3 vP; in vec3 vN; flat in ivec2 vI;
out vec4 o;
vec3 dec(sampler2D t){ vec3 v=texture(t,vL).rgb; return v*v*v; }
// grout: 0 on the joint, 1 on the tile
float joint(vec2 p, float w){
  vec2 f=abs(fract(p-.5)-.5), a=fwidth(p)+1e-5;
  vec2 g=smoothstep(vec2(w)-a*.5, vec2(w)+a, f);
  return mix(1., min(g.x,g.y), clamp(.35/max(a.x,a.y),0.,1.));
}
vec3 hexrefl(vec2 uv, float r){
  vec3 c=textureLod(tRefl,uv,r).rgb*.4; vec2 d=vec2(.0022,.0036)*exp2(r);
  c+=textureLod(tRefl,uv+vec2(d.x,0.),r).rgb*.15+textureLod(tRefl,uv-vec2(d.x,0.),r).rgb*.15;
  c+=textureLod(tRefl,uv+vec2(0.,d.y),r).rgb*.15+textureLod(tRefl,uv-vec2(0.,d.y),r).rgb*.15;
  return c;
}
void main(){
  if (vP.y<uMinY || vP.y>uCut) discard;
  int T=vI.x, R=vI.y;
  vec3 N=normalize(vN), V=normalize(cameraPosition-vP);
  vec2 wuv = abs(N.x)>.5 ? vP.zy : vP.xy;
  vec3 paint = R<NROOMS ? uPaint[R] : vec3(.86,.85,.82);
  vec3 a=vec3(.8); float gloss=0., blur=2.; float ao=1.;
  if (T==0 || T==2) {
    a=paint;
    if (T==2 && vP.y>.86 && vP.y<1.47){ vec2 p=vec2(wuv.x/.3,(vP.y-.86)/.305); float g=joint(p,.006); a=mix(vec3(.62,.60,.56),vec3(.80,.78,.73)*(.97+.05*hash(floor(p))),g); gloss=.25*g; }
    if (vP.y<.10){ a=vec3(.62,.55,.45); ao=vP.y>.094?.72:1.; if (R==WOODMASK_A||R==WOODMASK_B||R==WOODMASK_C||R==WOODMASK_D||R==WOODMASK_E) a=vec3(.46,.31,.19); }
  } else if (T==1) {
    a=paint;
    if (vP.y<2.1){ vec2 p=vec2(wuv.x/.6,(2.1-vP.y)/.3); float g=joint(p,.004); float n=texture(tMarble,wuv*.31+hash(floor(p))*3.).g;
      vec3 t = vP.y<.9 ? vec3(.60,.565,.51) : vec3(.80,.775,.73);
      a=mix(t*.72,t*(.72+.36*n)*(.98+.04*hash(floor(p))),g); gloss=.3*g; }
  } else if (T==3) a=vec3(.80,.79,.76);
  else if (T==4) a=vec3(.86,.855,.84);
  else if (T==5) { float g=joint(vP.xz/.6,.012); a=mix(vec3(.62),vec3(.86,.86,.85),g); }
  else if (T==6) {
    vec2 p=vP.xz/1.2; vec2 id=floor(p); float h=hash(id+7.), g=joint(p,.0011);
    vec2 q=fract(p); if(h>.5) q=q.yx; if(fract(h*7.)>.5) q.x=1.-q.x; 
    vec2 dx=dFdx(p)*.55, dy=dFdy(p)*.55;
    vec3 m=lin(textureGrad(tMarble,q*.55+vec2(h,fract(h*13.)),dx,dy).rgb);
    a=m*(.95+.07*fract(h*31.))*mix(.62,1.,g); gloss=1.; blur=1.4;
  } else if (T==7) { a=lin(texture(tWood,vP.zx/1.55).rgb)*1.08; gloss=.55; blur=3.4; }
  else if (T==8) { vec2 p=vP.xz/.3; float g=joint(p,.008); a=mix(vec3(.30,.285,.26),vec3(.43,.41,.375)*(.95+.1*hash(floor(p))),g); gloss=.35*g; blur=4.; }
  else if (T==9) { vec2 p=vP.xz/.6; float g=joint(p,.005); float n=texture(tMarble,vP.xz*.9).r; a=mix(vec3(.26,.25,.24),vec3(.44,.42,.39)*(.6+.45*n)*(.95+.1*hash(floor(p))),g); gloss=.25*g; blur=4.5; }
  else if (T==12){ vec2 p=vP.xz/.6; float g=joint(p,.004); float n=texture(tMarble,vP.xz*.4).g; a=mix(vec3(.4,.38,.35),vec3(.66,.63,.57)*(.75+.28*n),g); gloss=.6*g; blur=2.8; }
  else if (T==10){ vec2 p=vec2(vP.x+vP.y*.31,vP.z+vP.y*.95)*260.; float s=hash(floor(p)), f=clamp(1.-fwidth(p.x)*.6,0.,1.); a=vec3(.028)+mix(.02,step(.9,s)*.2+step(.7,s)*.02,f)*vec3(1.,.97,.92); gloss=.8; }
  else if (T==11){ float d=abs(fract((abs(N.x)>.5?vP.z:vP.x)/.45)-.5); a=vec3(.60,.565,.50); if(vP.y<.1) a*=.25; else if(vP.y>.775) a*=.35; else a*=smoothstep(.497,.492,d)*.6+.4; gloss=.2; }
  vec3 L=dec(tSky)*uSky+dec(tSun)*uSun+dec(tLamp)*(R==LOBBY?max(uLamp,vec3(1.9,1.75,1.5)):uLamp)+uFill;
  vec3 c=a*L*ao*uExp;
  float nv=max(dot(N,V),0.), F=.035+.965*pow(1.-nv,5.);
  if (N.y>.5 && vP.y<.01 && uHasRefl>.5) {
    vec4 r=uReflM*vec4(vP,1.); vec3 rc=hexrefl(r.xy/r.w, blur);
    c=c*(1.-F*gloss)+rc*gloss*(F*.85+.05);
  } else if (gloss>0.) c=c*(1.-F*gloss)+L*uExp*gloss*F*.7;
  o=vec4(finish(c),1.);
}`;

// doors, fittings, frames, railings: lit by six-direction light probes
export const probeV = /* glsl */`
in vec3 tint; out vec3 vN; out vec3 vP; out vec3 vT; out vec3 vO;
void main(){ vO=position; vT=tint; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*w; }`;
export const probeF = /* glsl */`
precision highp float;
${common}
uniform vec3 uAmb[6]; uniform float uGloss, uWood, uAlpha; uniform sampler2D tWood;
in vec3 vN; in vec3 vP; in vec3 vT; in vec3 vO; out vec4 o;
vec3 amb(vec3 n){ vec3 s=n*n; return s.x*(n.x>0.?uAmb[0]:uAmb[1])+s.y*(n.y>0.?uAmb[2]:uAmb[3])+s.z*(n.z>0.?uAmb[4]:uAmb[5]); }
void main(){
  if (vP.y<uMinY || vP.y>uCut) discard;
  vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N; vec3 V=normalize(cameraPosition-vP);
  vec3 a=vT;
  if (uWood>0.) { float g=texture(tWood,vec2(vO.y*.32,vO.x*.05+uWood)).g; a*=.55+.85*g; }
  float F=.04+.96*pow(1.-max(dot(N,V),0.),5.);
  vec3 c=a*amb(N)+amb(reflect(-V,N))*F*uGloss;
  o=vec4(finish(c*uExp),uAlpha);
}`;

export const glassF = /* glsl */`
precision highp float;
${common}
uniform vec3 uTint; in vec3 vN; in vec3 vP; in vec3 vT; in vec3 vO; out vec4 o;
void main(){ if (vP.y<uMinY || vP.y>uCut) discard; vec3 V=normalize(cameraPosition-vP); float F=pow(1.-abs(dot(normalize(vN),V)),4.); o=vec4(finish(uTint),.07+.4*F); }`;

export const skyF = /* glsl */`
precision highp float;
${common}
uniform vec3 uTop, uHor, uGlow, uSunDir; uniform float uEx; in vec3 vD; out vec4 o;
void main(){ vec3 d=normalize(vD); float h=clamp(d.y,0.,1.), s=max(dot(d,uSunDir),0.);
  vec3 c=mix(uHor,uTop,1.-pow(1.-h,3.2)); c+=uGlow*(pow(s,6.)*.35+pow(s,90.)*.7+smoothstep(.99978,.99992,s)*14.);
  o=vec4(finish(c*uEx),1.); }`;
export const skyV = /* glsl */`
out vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`;

// the city outside: indicative only
export const cityV = /* glsl */`
in vec3 tint; out vec3 vP; out vec3 vN; out vec3 vT; flat out float vK;
void main(){ mat4 m=modelMatrix;
#ifdef USE_INSTANCING
 m=m*instanceMatrix; vK=fract(instanceMatrix[3][0]*.137+instanceMatrix[3][2]*.311);
#else
 vK=0.;
#endif
 vec4 w=m*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(m)*normal); vT=tint; gl_Position=projectionMatrix*viewMatrix*w; }`;
export const cityF = /* glsl */`
precision highp float;
${common}
uniform vec3 uTop, uHor, uSunDir, uSunC; uniform float uEx, uNight, uGY, uKind; in vec3 vP; in vec3 vN; in vec3 vT; flat in float vK; out vec4 o;
float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
void main(){ vec3 a=vT, e=vec3(0.); float y=vP.y-uGY; float dist=length(vP-cameraPosition);
  if (uKind<.5) { // ground: plots, roads, green
    vec2 p=vP.xz*mat2(.94,.34,-.34,.94); float g=n2(p*.012)*.6+n2(p*.05)*.3+n2(p*.4)*.1; a=mix(vec3(.17,.23,.10),vec3(.36,.33,.24),smoothstep(.38,.62,g));
    vec2 q=abs(fract(p/vec2(170.,230.))-.5)*vec2(170.,230.); float r=min(q.x,q.y); float rd=smoothstep(7.,6.,r); a=mix(a,vec3(.30,.30,.31),rd);
    e=uNight*rd*vec3(1.,.62,.28)*.10*step(.5,hash(floor(p/11.)));
    float l=length(vP.xz-vec2(3.,-48.)); a=mix(a,mix(vec3(.16,.27,.09),vec3(.20,.32,.11),step(.5,fract(p.x/5.))),smoothstep(38.,37.,l)); a=mix(a,vec3(.62,.57,.48),smoothstep(1.6,1.3,abs(l-30.)));
  } else if (uKind<1.5) { // buildings: floors, windows, balconies
    float u=abs(vN.x)>.5?vP.z:vP.x; vec2 p=vec2(u/3.6+vK*9.,y/3.1), f=fract(p); float aa=clamp(1.2-dist/420.,0.,1.);
    float w=step(.18,f.x)*step(f.x,.80)*step(.22,f.y)*step(f.y,.86)*step(abs(vN.y),.5); a=mix(vec3(.62,.59,.55),vec3(.74,.68,.60),vK); a*=mix(1.,.72+.4*step(.5,fract(p.x/3.)),.4);
    a=mix(a,vec3(.12,.15,.17),w*.85*aa+.35*(1.-aa)); a*=mix(1.,.65,step(f.y,.08)*aa);
    float lit=step(.62,hash(floor(p)+vK*50.)); e=uNight*w*lit*mix(vec3(1.,.72,.4),vec3(.9,.95,1.),step(.8,hash(floor(p)+3.)))*.55;
  }
  vec3 N=normalize(vN); vec3 L=mix(uHor*.35,mix(uTop,uHor,.5),N.y*.5+.5)*.9+uSunC*max(dot(N,uSunDir),0.);
  vec3 c=a*L+e; float fog=1.-exp(-pow(dist/900.,1.35)); vec3 vd=normalize(vP-cameraPosition); c=mix(c,uHor*.98,clamp(fog,0.,1.));
  o=vec4(finish(c*uEx),1.); }`;
