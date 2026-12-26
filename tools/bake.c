// Path-traced lightmaps for the flat: sky, morning sun and ceiling lights, kept separate.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <pthread.h>
typedef float V[3];
static int nx,ny,nz,NR,AW,AH,NQ,NL,NP,NB,fl[64];static float *g[3];static int n[3];static unsigned char*M;static int*RM;
static float (*Q)[13],(*L)[4],(*P)[3],(*B)[6];static float*out[4];static float*pr;static int SPP=160;
static V SUN;
#define MAT(i,j,k) M[((i)*ny+(j))*nz+(k)]
static inline float rnd(unsigned*s){*s^=*s<<13;*s^=*s>>17;*s^=*s<<5;return (*s>>8)*(1.f/16777216);}
static int fnd(const float*a,int m,float v){int lo=0,hi=m;while(hi-lo>1){int c=(lo+hi)/2;if(a[c]<=v)lo=c;else hi=c;}return lo;}
// returns 1 on hit: t, axis, material, air cell room; 0 if escaped; passes maxt -> 0
static int trace(const V o,const V d,float maxt,float*t,int*ax,int*m,int*rm){
  int c[3],st[3];float tm[3],T=0;
  for(int a=0;a<3;a++){if(o[a]<=g[a][0]||o[a]>=g[a][n[a]])return 0;c[a]=fnd(g[a],n[a],o[a]);st[a]=d[a]>0?1:-1;
    tm[a]=fabsf(d[a])<1e-9f?1e30f:(g[a][c[a]+(d[a]>0)]-o[a])/d[a];}
  for(;;){int a=tm[0]<tm[1]?(tm[0]<tm[2]?0:2):(tm[1]<tm[2]?1:2);T=tm[a];if(T>=maxt)return 0;int old=c[a];c[a]+=st[a];
    if(c[a]<0||c[a]>=n[a])return 0;int q=MAT(c[0],c[1],c[2]);
    if(q){*t=T;*ax=a;*m=q;c[a]=old;*rm=RM[c[0]*nz+c[2]];return 1;}
    tm[a]=fabsf(d[a])<1e-9f?1e30f:(g[a][c[a]+(d[a]>0)]-o[a])/d[a];}
}
static int boxhit(const V o,const V d){for(int b=0;b<NB;b++){float t0=0,t1=1e9;for(int a=0;a<3;a++){float i=1.f/(fabsf(d[a])<1e-8f?1e-8f:d[a]),p=(B[b][a]-o[a])*i,q=(B[b][a+3]-o[a])*i;if(p>q){float w=p;p=q;q=w;}if(p>t0)t0=p;if(q<t1)t1=q;}if(t0<t1)return 1;}return 0;}
static void sky(const V o,const V d,float*c){
  if(boxhit(o,d)){c[0]=.30f;c[1]=.31f;c[2]=.33f;return;}
  if(d[1]<0){float k=.24f;c[0]=k*.95f;c[1]=k;c[2]=k*.85f;return;}
  float h=powf(1-d[1],3);c[0]=.62f+.42f*h;c[1]=.80f+.24f*h;c[2]=1.08f+.02f*h;}
static void alb(int m,int ax,int up,int rm,float*a){float k=.80f;a[0]=k;a[1]=k*.985f;a[2]=k*.96f;
  if(m==4){a[0]=a[1]=a[2]=.10f;return;}if(m==5){a[0]=.62f;a[1]=.60f;a[2]=.56f;return;}
  if(m==2&&ax==1&&up){int f=rm>=0?fl[rm]:12;if(f==6){a[0]=.66f;a[1]=.60f;a[2]=.51f;}else if(f==7){a[0]=.42f;a[1]=.28f;a[2]=.17f;}else{a[0]=.46f;a[1]=.45f;a[2]=.43f;}}}
static void cosdir(int ax,int sg,V d,unsigned*s){float u=rnd(s),f=6.2831853f*rnd(s),r=sqrtf(u);int a=(ax+1)%3,b=(ax+2)%3;d[ax]=sg*sqrtf(1-u)+sg*1e-5f;d[a]=r*cosf(f);d[b]=r*sinf(f);}
static float sunvis(const V p,int ax,int sg,unsigned*s){V d;float r=.012f;for(int a=0;a<3;a++)d[a]=SUN[a]+r*(rnd(s)*2-1);float c=d[ax]*sg;if(c<=0)return 0;float t;int a,m,q;if(trace(p,d,1e9,&t,&a,&m,&q)||boxhit(p,d))return 0;return c;}
static float lamp1(const V p,int ax,int sg,int i,unsigned*s){V d;float j=.14f;d[0]=L[i][0]+j*(rnd(s)*2-1)-p[0];d[1]=L[i][1]-p[1];d[2]=L[i][2]+j*(rnd(s)*2-1)-p[2];
  float r2=d[0]*d[0]+d[1]*d[1]+d[2]*d[2];if(r2>60||d[1]<=0.01f)return 0;float c=d[ax]*sg;if(c<=0)return 0;float t;int a,m,q;if(trace(p,d,.999f,&t,&a,&m,&q))return 0;return L[i][3]*c*d[1]/(r2*r2+.004f);}
static float lampr(const V p,int ax,int sg,unsigned*s){float w[64],S=0;for(int i=0;i<NL;i++){float x=L[i][0]-p[0],z=L[i][2]-p[2],r=x*x+z*z+.6f;w[i]=1/(r*r);S+=w[i];}float u=rnd(s)*S;int i=0;while(i<NL-1&&u>w[i]){u-=w[i];i++;}return lamp1(p,ax,sg,i,s)*S/w[i];}
// indirect light at a point: k[0..2] sky, k[3..5] sun, k[6] lamps
static void gather(const V p0,int ax0,int sg0,unsigned*s,float*k){V p,d,th={1,1,1};memcpy(p,p0,12);int ax=ax0,sg=sg0;
  for(int b=0;b<6;b++){cosdir(ax,sg,d,s);float t;int a,m,r;
    if(!trace(p,d,1e9,&t,&a,&m,&r)){V o;for(int i=0;i<3;i++)o[i]=p[i];float c[3];sky(o,d,c);for(int i=0;i<3;i++)k[i]+=th[i]*c[i];return;}
    int up=d[a]<0;V al;alb(m,a,up,r,al);if(m==9)return;for(int i=0;i<3;i++){p[i]+=d[i]*t;th[i]*=al[i];}
    ax=a;sg=up?1:-1;p[a]+=sg*1.5e-3f;
    float sv=sunvis(p,ax,sg,s),lv=lampr(p,ax,sg,s);if(lv>30)lv=30;for(int i=0;i<3;i++){k[3+i]+=th[i]*sv;k[6+i]+=th[i]*lv;}
    if(b>2){float q=th[0]>.5f?.9f:.6f;if(rnd(s)>q)return;for(int i=0;i<3;i++)th[i]/=q;}}}
static int nextq=0,nextp=0;static pthread_mutex_t mu=PTHREAD_MUTEX_INITIALIZER;
static int take(int*c,int m){pthread_mutex_lock(&mu);int r=*c<m?(*c)++:-1;pthread_mutex_unlock(&mu);return r;}
static void blur(float*b,int w,int h,int ch,float sig){int R=(int)(sig*2.5f);float*t=malloc(sizeof(float)*w*h*ch),K[32];for(int i=0;i<=R;i++)K[i]=expf(-i*i/(2*sig*sig));
  for(int pass=0;pass<2;pass++){for(int y=0;y<h;y++)for(int x=0;x<w;x++){float S=0,a[9]={0};for(int i=-R;i<=R;i++){int X=pass?x:x+i,Y=pass?y+i:y;if(X<0||Y<0||X>=w||Y>=h)continue;float k=K[abs(i)];S+=k;for(int c=0;c<ch;c++)a[c]+=k*b[(Y*w+X)*ch+c];}for(int c=0;c<ch;c++)t[(y*w+x)*ch+c]=a[c]/S;}memcpy(b,t,sizeof(float)*w*h*ch);}free(t);}
static void*work(void*_){int qi;(void)_;
  while(SPP&&(qi=take(&nextq,NQ))>=0){float*q=Q[qi];int ax=q[0],sg=q[1],w=q[11],h=q[12],a=ax==0?2:0,b=ax==1?2:1;unsigned s=qi*7919u+12345;for(int i=0;i<8;i++)rnd(&s);
    // indirect light is smooth: sample it on a 3x coarser grid with 9x the rays, then interpolate
    float*ind=calloc(w*h*9,4),*dir=calloc(w*h*2,4);int cw=(w+2)/3,ch=(h+2)/3;if(cw<2)cw=2;if(ch<2)ch=2;float*co=calloc(cw*ch*9,4);
    int spp=(q[8]<0?SPP/6:SPP)*9;
#define PT(fx,fy) V p;p[ax]=q[2]+sg*1.5e-3f;p[a]=q[3]+(q[4]-q[3])*(.002f+.996f*(fx));p[b]=q[5]+(q[6]-q[5])*(.002f+.996f*(fy));
    for(int y=0;y<ch;y++)for(int x=0;x<cw;x++){float*k=co+(y*cw+x)*9;for(int i=0;i<spp;i++){PT((x+rnd(&s))/cw,(y+rnd(&s))/ch) gather(p,ax,sg,&s,k);}for(int c=0;c<9;c++)k[c]/=spp;}
    blur(co,cw,ch,9,.9f);
    for(int y=0;y<h;y++)for(int x=0;x<w;x++){float*k=ind+(y*w+x)*9,*D=dir+(y*w+x)*2;
      float u=(x+.5f)*cw/w-.5f,v=(y+.5f)*ch/h-.5f;if(u<0)u=0;if(v<0)v=0;int i=u,j=v;if(i>cw-2)i=cw-2;if(j>ch-2)j=ch-2;u-=i;v-=j;if(u>1)u=1;if(v>1)v=1;u=u*u*(3-2*u)*.5f+u*.5f;v=v*v*(3-2*v)*.5f+v*.5f;
      float*A=co+(j*cw+i)*9;for(int c=0;c<9;c++)k[c]=(A[c]*(1-u)+A[9+c]*u)*(1-v)+(A[cw*9+c]*(1-u)+A[cw*9+9+c]*u)*v;
      for(int i=0;i<64;i++){PT((x+(i%8+rnd(&s))/8)/w,(y+(i/8+rnd(&s))/8)/h) D[0]+=sunvis(p,ax,sg,&s)/64;}
      for(int i=0;i<9;i++){PT((x+(i%3+rnd(&s))/3)/w,(y+(i/3+rnd(&s))/3)/h) for(int l=0;l<NL;l++)D[1]+=lamp1(p,ax,sg,l,&s)/9;}}
    free(co);blur(dir,w,h,2,.75f);
    for(int y=-2;y<h+2;y++)for(int x=-2;x<w+2;x++){int X=x<0?0:x>=w?w-1:x,Y=y<0?0:y>=h?h-1:y;float*k=ind+(Y*w+X)*9,*D=dir+(Y*w+X)*2;int o=(((int)q[10]+y)*AW+(int)q[9]+x)*3;
      for(int c=0;c<3;c++){out[0][o+c]=k[c];out[1][o+c]=k[3+c]+D[0];out[2][o+c]=k[6+c]+D[1];}}
    free(ind);free(dir);}
  while((qi=take(&nextp,NP*6))>=0){unsigned s=qi*104729u+77;for(int i=0;i<8;i++)rnd(&s);int ax=(qi%6)/2,sg=qi%2?-1:1;float*k=pr+qi*9;int m=3000;
    for(int i=0;i<m;i++){V p;memcpy(p,P[qi/6],12);gather(p,ax,sg,&s,k);if(i<100){float v=sunvis(p,ax,sg,&s)*m/100;for(int c=0;c<3;c++)k[3+c]+=v;}if(i<20)for(int l=0;l<NL;l++){float v=lamp1(p,ax,sg,l,&s)*m/20;for(int c=0;c<3;c++)k[6+c]+=v;}}
    for(int c=0;c<9;c++)k[c]/=m;}
  return 0;}
#define RD(...) if(fscanf(f,__VA_ARGS__)<1)exit(3)
int main(int c,char**v){FILE*f=fopen(v[1],"r");if(c>3)SPP=atoi(v[3]);RD("%d",&nx);RD("%d",&ny);RD("%d",&nz);n[0]=nx;n[1]=ny;n[2]=nz;
  for(int a=0;a<3;a++){g[a]=malloc(4*(n[a]+1));for(int i=0;i<=n[a];i++)RD("%f",&g[a][i]);}
  M=malloc(nx*ny*nz);for(int i=0;i<nx*ny*nz;i++){int q;RD("%d",&q);M[i]=q;}RM=malloc(4*nx*nz);for(int i=0;i<nx*nz;i++)RD("%d",&RM[i]);
  RD("%d",&NR);for(int i=0;i<NR;i++)RD("%d",&fl[i]);RD("%d",&AW);RD("%d",&AH);RD("%d",&NQ);Q=malloc(NQ*sizeof*Q);for(int i=0;i<NQ*13;i++)RD("%f",&Q[0][i]);
  RD("%d",&NL);L=malloc(NL*16);for(int i=0;i<NL*4;i++)RD("%f",&L[0][i]);RD("%d",&NP);P=malloc(NP*12);for(int i=0;i<NP*3;i++)RD("%f",&P[0][i]);
  RD("%d",&NB);B=malloc(NB*24);for(int i=0;i<NB*6;i++)RD("%f",&B[0][i]);
  // plan-up is north-east; early summer sun at azimuth 78, altitude 22
  float az=(78-45)*M_PI/180,al=22*M_PI/180;SUN[0]=sinf(az)*cosf(al);SUN[1]=sinf(al);SUN[2]=-cosf(az)*cosf(al);
  for(int i=0;i<3;i++)out[i]=calloc(AW*AH*3,4);pr=calloc(NP*54,4);pthread_t t[2];for(int i=0;i<2;i++)pthread_create(t+i,0,work,0);for(int i=0;i<2;i++)pthread_join(t[i],0);
  f=fopen(v[2],"wb");for(int i=0;i<3;i++)fwrite(out[i],4,AW*AH*3,f);fwrite(pr,4,NP*54,f);fclose(f);return 0;}
