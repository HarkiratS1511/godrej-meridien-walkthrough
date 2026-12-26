"""Seamless marble and wood textures."""
import numpy as np,cv2,os
O=os.path.join(os.path.dirname(__file__),'..','tex');N=1024;R=np.random.default_rng(5)
def noise(fx,fy,oct=5,p=.5):
    o=np.zeros((N,N),np.float32);a=1;t=0
    for i in range(oct):
        gx,gy=fx*2**i,fy*2**i
        if max(gx,gy)>N//2:break
        g=R.standard_normal((gy,gx)).astype(np.float32);g=np.tile(g,(3,3))
        b=cv2.resize(g,(N*3,N*3),interpolation=cv2.INTER_CUBIC)[N:2*N,N:2*N];o+=a*b;t+=a*a;a*=p
    return o/np.sqrt(t)
def warp(im,dx,dy):
    y,x=np.mgrid[0:N,0:N].astype(np.float32);return cv2.remap(im,((x+dx)%N).astype(np.float32),((y+dy)%N).astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_WRAP)
sm=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
mix=lambda a,b,t:a+(b-a)*t[...,None]
# cream marble
n=noise(3,3);m=noise(5,5,6,.6);w1,w2=noise(4,4,4)*34,noise(4,4,4)*34
base=mix(np.array([226,215,196.]),np.array([238,230,215.]),sm(-1.2,1.2,n));base=mix(base,np.array([214,198,174.]),.45*sm(.4,2.2,m))
v1=np.exp(-(warp(noise(3,4,4,.55),w1,w2)/.022)**2)*sm(-.2,1.2,noise(4,4,3));v2=np.exp(-(warp(noise(6,6,4,.55),w2,w1)/.035)**2)*sm(0,1.4,noise(5,5,3))
base=mix(base,np.array([176,146,112.]),.55*v1);base=mix(base,np.array([248,243,233.]),.5*v2);base+=(noise(128,128,2)*1.6)[...,None]
cv2.imwrite(O+'/marble.jpg',np.clip(base,0,255).astype(np.uint8)[...,::-1],[1,88])
# laminate planks: 1.536 m tile = 8 planks across, boards 1.28 m-ish long with staggered ends
out=np.zeros((N,N,3),np.float32);grain=noise(4,96,4,.6);fine=noise(10,256,2,.7);fig=noise(2,12,4,.55);ph=N//8
for i in range(8):
    y0=i*ph;cut=(i*397+130)%N
    for s in range(2):
        a=cut+s*N//2;xs=np.arange(a,a+N//2)%N;off=R.integers(0,N);o2=R.integers(0,N)
        yy=(np.arange(ph)+o2)%N;xx=(xs+off)%N
        g=grain[np.ix_(yy,xx)];f=fine[np.ix_(yy,xx)];q=fig[np.ix_(yy,xx)]
        cat=np.exp(-((np.sin(q*5.5)+0)/.25)**2)
        c=mix(np.array([158,116,78.]),np.array([186,142,99.]),sm(-1.5,1.5,q));c=mix(c,np.array([122,84,54.]),.32*cat);c+=(g*6+f*4.5)[...,None]
        c*=R.uniform(.9,1.08);j=np.ones((ph,N//2),np.float32);j[0]=.55;j[1]=.8;j[-1]=.8;j[:,0]=.6;j[:,1]=.85
        for k,x in enumerate(xs):out[y0:y0+ph,x]=(c*j[...,None])[:,k]
cv2.imwrite(O+'/wood.jpg',np.clip(out,0,255).astype(np.uint8)[...,::-1],[1,88])
