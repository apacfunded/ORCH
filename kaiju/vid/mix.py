import subprocess,numpy as np,wave
SR=48000
def rd(f):
    b=subprocess.run(['ffmpeg','-loglevel','error','-i',f,'-f','f32le','-ac','2','-ar',str(SR),'-'],capture_output=True).stdout
    return np.frombuffer(b,np.float32).reshape(-1,2).copy()
N=int(17*SR);m=rd('music.mp3');mus=np.zeros((N+SR,2),np.float32);xf=int(.015*SR)
for d0,d1,s0 in [(0,2,4),(2,6,6),(6,10,8),(10,12,12),(12,14,10),(14,15,13),(15,17,14)]:
    a=max(0,int(s0*SR)-xf);n=int((d1-d0)*SR)+2*xf;g=m[a:a+n].copy();l=len(g);e=np.ones(l,np.float32)
    e[:2*xf]=np.linspace(0,1,2*xf);e[-2*xf:]=np.linspace(1,0,2*xf);p=int(d0*SR)-xf
    if p<0:g=g[-p:];e=e[-p:];p=0
    mus[p:p+len(g)]+=g*e[:,None]
mus/=np.abs(mus).max();fx=np.zeros_like(mus);S={}
E=[(0,'low0',.8),(.45,'roar1',1.),(.9,'roar4',.5),(1.8,'swing1',.7),(2.,'burst',.8),(2.,'low1',.6),
(2.3,'swing2',.45),(2.45,'hit0',.55),(2.8,'swing3',.45),(2.95,'hit1',.6),(3.35,'wind',.5),(3.5,'arrow',.9),(3.6,'wind',.7),(4.35,'swing1',.5),(4.67,'fire',1.),(4.72,'exp0',.6),(5.35,'swing2',.5),(5.5,'exp1',.7),(5.6,'hit2',.7),(5.8,'hit3',.6),
(6.3,'swing1',.7),(6.5,'low0',.8),(6.5,'roar2',.5),(7.,'low1',.7),(7.,'roar3',.45),(7.5,'low0',.7),(7.5,'roar5',.45),(8.,'low1',.7),(8.,'roar2',.5),(8.5,'wind',.4),(8.75,'exp2',.7),(8.8,'roar1',.95),
(9.8,'swing3',.7),(10.,'wind',.5)]+[(10.2+i*.11,'coin1' if i%2 else 'coin2',.32+.02*i) for i in range(10)]+[(11.35,'swing1',.5),(11.5,'hit0',.7),(11.77,'hit2',.7),(12.,'hit1',.75),(12.27,'hit3',.75),(12.5,'hit0',.8),(12.77,'hit2',.8),(13.,'exp1',.9),(13.,'roar4',.7),(13.5,'exp3',1.),(13.5,'burst',.9)]+[(13.7+i*.085,'coin1' if i%2 else 'coin2',.5-.015*i) for i in range(14)]+[(14.8,'swing1',.7),(15.,'low0',.9),(15.1,'level',.6)]
for t,n,g in E:
    if n not in S:
        q=rd(f'sfx/{n}.mp3');S[n]=q/max(1e-6,np.abs(q).max())
    q=S[n];p=int(t*SR);l=min(len(q),len(fx)-p);fx[p:p+l]+=q[:l]*g
# dip the music under the loud effects
env=np.abs(fx).max(1);k=int(.05*SR);env=np.convolve(env,np.ones(k)/k,'same');duck=1-.45*np.clip(env*2.2,0,1)
o=mus*.62*duck[:,None]+fx*.5;o=o[:N];o[-int(.5*SR):]*=np.linspace(1,0,int(.5*SR))[:,None]**1.5
o=np.tanh(o*1.25);o=o/np.abs(o).max()*.89
w=wave.open('mix.wav','wb');w.setnchannels(2);w.setsampwidth(2);w.setframerate(SR);w.writeframes((o*32767).astype('<i2').tobytes());w.close()
for t in range(17):print(t,round(20*np.log10(np.sqrt((o[t*SR:(t+1)*SR]**2).mean())+1e-9),1),end=' | ')
