// Seven scenes behind the home page. Stills hold until the play; the play is scrubbed by scroll or runs when a leg is picked.
const CDN='https://d2ol7oe51mr4n9.cloudfront.net/user_3K5xdyyILiZysqAFASaQNChCHCw/';
const REEL=CDN+'c1b56a4b-6582-4a27-9d53-cabac9f4c221.mp4',REEL_M=CDN+'9f207724-1093-4cc7-9008-1aee0b17fe33.mp4';
const CUT=[[0,121],[121,195],[195,292],[292,371],[371,468],[468,565]].map(([a,b])=>[a/24+.012,b/24-.05]);
const cl=(t,a=0,b=1)=>Math.max(a,Math.min(b,t)),ss=(a,b,t)=>{t=cl((t-a)/(b-a));return t*t*(3-2*t)};
export function create(root,opt){
 const small=innerWidth<820,box=root.querySelector('#ar'),fx=root.querySelector('#fx'),gl=root.querySelector('#gl'),g=fx.getContext('2d');
 const S=Array.from({length:7},(_,i)=>{const e=document.createElement('div');e.className='sc';e.innerHTML=`<div class="fr"><div class="tile" style="--i:${i}"></div></div>`;box.append(e);return{e,f:e.firstChild,v:null,mode:'scrub',want:0,o:-1}});
 let run=true,dead=false,sm=opt.progress(),mx=0,my=0,px=0,py=0,W,H,D,flash=0,last=performance.now();
 const load=i=>{const s=S[i];if(s.v||i>5||opt.still)return;const v=s.v=document.createElement('video');v.muted=true;v.defaultMuted=true;v.playsInline=true;v.setAttribute('playsinline','');v.preload='auto';v.disablePictureInPicture=true;v.src=(small?REEL_M:REEL)+'#t='+CUT[i][0].toFixed(3);v.onloadeddata=()=>{s.ok=1;if(s.jump){v.currentTime=CUT[i][1];s.jump=0}if(i===0&&s.mode==='scrub')go(0)};v.onseeked=()=>{s.rdy=1};s.f.append(v)};
 const drop=i=>{const s=S[i];if(!s.v)return;s.v.removeAttribute('src');s.v.load();s.v.remove();s.v=null;s.ok=s.rdy=0;if(s.mode!=='scrub'){s.mode='done';s.jump=1}};
 const go=i=>{const s=S[i];s.mode='play';if(!s.v||!s.ok)return;if(s.v.currentTime>CUT[i][1]-.5)s.v.currentTime=CUT[i][0];s.v.playbackRate=i?1:.7;s.v.play().then(()=>s.rdy=1).catch(()=>{s.v&&(s.v.currentTime=CUT[i][1]);s.mode='done'})};
 const size=()=>{D=Math.min(devicePixelRatio||1,1.5);W=root.clientWidth;H=root.clientHeight;fx.width=W*D;fx.height=H*D};size();const ro=new ResizeObserver(size);ro.observe(root);
 const mv=e=>{mx=e.clientX/innerWidth-.5;my=e.clientY/innerHeight-.5};if(!small)addEventListener('pointermove',mv,{passive:true});
 /* air: rain, dust, ice, sparks and confetti, plus camera flashes in the stands */
 const N=small?70:150,P=Array.from({length:N},()=>({x:Math.random(),y:Math.random(),z:.3+Math.random()*.7,p:Math.random()*7}));
 const AIR=[['dust',.5],['rain',1],['dust',.8],['ice',.9],['dust',.7],['gold',.9],['conf',1]],CC=['#ffcf24','#fff','#e7a911','#ffe9a3'];let fl=[];
 const air=(k,a,t,dt)=>{for(let i=0;i<P.length;i++){const q=P[i],z=q.z;let x,y;g.globalAlpha=a;
  if(k==='rain'){q.y+=dt*1.5*z;q.x-=dt*.09*z;g.strokeStyle='#cfe2ff';g.globalAlpha=a*.2*z;g.lineWidth=1;x=q.x*W;y=q.y*H;g.beginPath();g.moveTo(x,y);g.lineTo(x+3*z,y-26*z);g.stroke()}
  else if(k==='conf'){q.y+=dt*.1*z;x=(q.x+Math.sin(t*.8+q.p)*.02)*W;y=q.y*H;g.save();g.translate(x,y);g.rotate(t*1.4*z+q.p);g.scale(1,Math.cos(t*3*z+q.p));g.fillStyle=CC[i%4];g.globalAlpha=a*(.45+.55*z);g.fillRect(-4*z,-6*z,8*z,12*z);g.restore()}
  else{if(i%2&&k!=='ice')continue;q.y-=dt*(k==='gold'?.05:k==='ice'?-.035:.012)*z;q.x+=dt*.012*Math.sin(t*.4+q.p);x=q.x*W;y=q.y*H;const r=(k==='ice'?1.5:1.2)*z*(1+.4*Math.sin(t+q.p));g.fillStyle=k==='gold'?'#ffd766':k==='ice'?'#e9f4ff':'#fff';g.globalAlpha=a*(.1+.32*z*(.5+.5*Math.sin(t*1.3+q.p)));g.beginPath();g.arc(x,y,r,0,7);g.fill()}
  if(q.y>1.05){q.y=-.05;q.x=Math.random()}if(q.y<-.05){q.y=1.05;q.x=Math.random()}if(q.x<-.05)q.x=1.05;if(q.x>1.05)q.x=-.05}
  flash=Math.max(0,flash-dt*.45);if(Math.random()<dt*(1.5+flash*60))fl.push([Math.random()*W,H*(.18+Math.random()*(small?.24:.34)),1]);for(const f of fl){f[2]-=dt*5;const r=16*(1.3-f[2]);const q=g.createRadialGradient(f[0],f[1],0,f[0],f[1],r);q.addColorStop(0,'#fff');q.addColorStop(1,'#fff0');g.globalAlpha=a*Math.max(0,f[2])*.85;g.fillStyle=q;g.fillRect(f[0]-r,f[1]-r,r*2,r*2)}fl=fl.filter(f=>f[2]>0);g.globalAlpha=1};
 function frame(n){if(dead)return;requestAnimationFrame(frame);if(!run||document.hidden)return;draw(n)}
 function draw(n){const dt=Math.min(.05,(n-last)/1000);last=n;sm+=(opt.progress()-sm)*(opt.still?1:1-Math.exp(-dt*9));px+=(mx-px)*.06;py+=(my-py)*.06;const cur=cl(Math.floor(sm),0,6);
  S.forEach((s,i)=>{const o=(i?ss(i-.05,i+.05,sm):1)*(i<6?1-ss(i+.95,i+1.06,sm)*(i===cur||i+1===cur?0:1):1),vis=i===cur||(i===cur+1&&sm>i-.06)||(i===cur-1&&sm<i+1.06),a=vis?(i>cur||i===cur&&sm<i+.06&&i?o:1):0;if(a!==s.o){s.o=a;s.e.style.opacity=a;s.e.style.visibility=a?'visible':'hidden'}
   if(Math.abs(sm-i-.5)<1.3)load(i);else if(Math.abs(sm-i-.5)>2.6)drop(i);if(!a)return;const t=cl(sm-i);
   s.f.style.transform=`translate3d(${(-px*18).toFixed(1)}px,${(-py*12).toFixed(1)}px,0) scale(${(1.035+t*.075).toFixed(4)})`;
   const v=s.v;if(!v||!s.ok)return;const[A,B]=CUT[i];if(s.mode==='play'){if(v.paused&&v.currentTime<B-.1)go(i);if(v.currentTime>=B){v.pause();s.mode='done'}}else if(s.mode==='scrub'&&i){const T=A+cl((t-.52)/.4)*(B-A);if(!v.seeking&&Math.abs(v.currentTime-T)>.03)v.currentTime=T}
   v.style.opacity=s.rdy&&(s.mode!=='scrub'||v.currentTime>A+.03)?1:0});
  const e=sm-Math.round(sm),b=Math.round(sm);gl.style.opacity=opt.still||b<2||b>6?0:(.4*(1-ss(0,.07,Math.abs(e)))).toFixed(3);
  if(!opt.still){g.setTransform(D,0,0,D,0,0);g.clearRect(0,0,W,H);air(AIR[cur][0],AIR[cur][1],n/1000,dt)}}
 if(opt.still){draw(performance.now());addEventListener('scroll',sc,{passive:true})}else requestAnimationFrame(frame);
 function sc(){draw(performance.now())}
 return{shoot:(k,on,now)=>{const i=k+1,s=S[i];if(!!on===!!s.want)return;s.want=on;if(on){if(now){s.mode='done';s.jump=1;if(s.ok){s.v.currentTime=CUT[i][1];s.jump=0}}else{flash=1;go(i)}}else{s.v?.pause();s.mode='scrub'}},run:v=>{run=v;last=performance.now();if(!v)S.forEach(s=>s.v?.pause())},destroy(){dead=true;ro.disconnect();removeEventListener('pointermove',mv);removeEventListener('scroll',sc);S.forEach((_,i)=>drop(i))}}}
