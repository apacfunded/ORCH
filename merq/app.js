const $=s=>document.querySelector(s),RPC='https://solana-rpc.publicnode.com',still=matchMedia('(prefers-reduced-motion:reduce)').matches,TAU=Math.PI*2;
const fmt=n=>Math.round(n).toLocaleString('en-US'),short=k=>k.slice(0,4)+'…'+k.slice(-4),clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),wait=ms=>new Promise(r=>setTimeout(r,ms));
async function call(method,params=[]){const r=await fetch(RPC,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});if(!r.ok)throw Error('http '+r.status);const j=await r.json();if(j.error)throw Object.assign(Error(j.error.message),{code:j.error.code});return j.result}
const seen=(el,f,m='0px')=>new IntersectionObserver(e=>e.forEach(x=>f(x.isIntersecting)),{rootMargin:m}).observe(el);

/* sound: small tuned drops, off until asked */
let ac=null,sound=false;const scale=[0,3,5,7,10,12,15,17];
function drop(i=0,v=.05){if(!sound||!ac)return;const t=ac.currentTime,o=ac.createOscillator(),g=ac.createGain(),f=392*2**(scale[i%8]/12);o.frequency.setValueAtTime(f*1.900,t);o.frequency.exponentialRampToValueAtTime(f,t+.05);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+.006);g.gain.exponentialRampToValueAtTime(.0001,t+.38);o.connect(g).connect(ac.destination);o.start(t);o.stop(t+.4)}
$('#snd').onclick=e=>{sound=!sound;ac=ac||new(window.AudioContext||webkitAudioContext)();ac.resume();const b=e.currentTarget;b.setAttribute('aria-pressed',sound);b.lastElementChild.textContent=sound?'Sound on':'Sound off';drop(4,.08)};

/* ---------- hero: ray-marched liquid mercury ---------- */
const hero=(()=>{const cv=$('#gl'),gl=cv.getContext('webgl',{alpha:true,premultipliedAlpha:true,antialias:false,powerPreference:'high-performance'});const plain=()=>{cv.replaceWith(Object.assign(new Image,{src:'blob.webp',alt:'',className:'plain'}));return{drop(){}}};if(!gl)return plain();
const N=10,FS=`precision highp float;uniform vec2 R,O;uniform float T,Z,W,K;uniform vec4 B[${N}];uniform vec3 H;uniform vec2 E;
float sm(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float map(vec3 p){float d=1e3;for(int i=0;i<${N};i++){if(B[i].w>.001)d=sm(d,length(p-B[i].xyz)-B[i].w,.46);}
float q=length(p-H);d+=W*.05*sin(q*13.-T*15.)*exp(-q*1.900);return d+.008*sin(p.x*3.+T)*sin(p.y*4.-T*1.200);}
float box(vec2 p,vec2 c,vec2 s,float f){vec2 d=abs(p-c)-s;return 1.-smoothstep(0.,f,max(d.x,d.y));}
vec3 env(vec3 r){float a=atan(r.x,r.z)+E.x*.35;float y=r.y+E.y*.12;
vec3 c=mix(vec3(.60,.625,.65),vec3(.93,.94,.95),smoothstep(-.2,.9,y));
c=mix(c,vec3(.80,.81,.82),smoothstep(.0,-.7,y));
c=mix(c,vec3(.035,.045,.055),exp(-pow((y+.05-.05*sin(a*2.))/.17,2.)));
c=mix(c,vec3(.05,.06,.07),box(vec2(a,y),vec2(2.15,.35),vec2(.16,.5),.12));
c=mix(c,vec3(.07,.08,.09),box(vec2(a,y),vec2(-1.500,.30),vec2(.10,.55),.10));
c+=vec3(.55)*box(vec2(a,y),vec2(.75,.56),vec2(.42,.16),.07);
c+=vec3(.45)*box(vec2(a,y),vec2(-2.500,.50),vec2(.45,.12),.10);
c=mix(c,vec3(1.,.27,.07),.95*box(vec2(a,y),vec2(-.95,.10),vec2(.035,.36),.035));
return c;}
void main(){vec2 uv=(gl_FragCoord.xy-.5*R)/R.y*Z-O;vec3 ro=vec3(0.,.35,6.),rd=normalize(vec3(uv,-1.900));
rd.yz=mat2(.9983,.0583,-.0583,.9983)*rd.yz;
float t=3.,d=1.,m=1.,tm=3.,px=1.6*Z/(R.y*1.9);vec3 oc=ro+rd*dot(-ro,rd);float col0=length(vec2(dot(vec3(B[9].xyz)-ro,vec3(1.,0.,0.))-(rd*6.).x,(ro+rd*6.).y-B[9].y));bool skip=dot(oc,oc)>K&&(B[9].w<.001||col0>.6);
if(!skip)for(int i=0;i<56;i++){d=map(ro+rd*t);if(d/t<m){m=d/t;tm=t;}if(d<.0015||t>10.)break;t+=d*.9;}
float cov=1.-smoothstep(px*.15,px,m);t=tm;vec4 col=vec4(0.);if(cov>0.){vec3 p=ro+rd*t;vec2 e=vec2(.003,-.003);vec3 n=normalize(e.xyy*map(p+e.xyy)+e.yyx*map(p+e.yyx)+e.yxy*map(p+e.yxy)+e.xxx*map(p+e.xxx));
vec3 r=reflect(rd,n);float s=.05,h=1.;for(int i=0;i<12;i++){h=map(p+n*.02+r*s);if(h<.01||s>3.)break;s+=h;}
vec3 c=env(r);if(h<.03){vec3 q=p+r*s;vec3 g=normalize(e.xyy*map(q+e.xyy)+e.yyx*map(q+e.yyx)+e.yxy*map(q+e.yxy)+e.xxx*map(q+e.xxx));c=env(reflect(r,g))*.82;}
float f=pow(1.-max(dot(-rd,n),0.),4.);c=mix(c*vec3(.965,.98,1.),vec3(.93,.94,.95),f*.55);
c*=.80+.20*smoothstep(-1.400,-.2,p.y);col=vec4(c*cov,cov);}
float sh=0.;if(rd.y<0.){float k=(-1.62-ro.y)/rd.y;vec3 q=ro+rd*k;for(int i=0;i<${N};i++){vec2 g=(q.xz-B[i].xz)/vec2(1.,1.300);float hh=max(B[i].y+1.62,.1);sh+=B[i].w*exp(-dot(g,g)/(B[i].w*B[i].w*1.500+hh*.45))/(1.+hh*1.300);}}
sh=clamp(sh*.36,0.,.42);gl_FragColor=col+vec4(vec3(.05,.07,.09)*sh,sh)*(1.-col.a);}`;
const mk=(t,s)=>{const x=gl.createShader(t);gl.shaderSource(x,s);gl.compileShader(x);if(!gl.getShaderParameter(x,35713))console.error(gl.getShaderInfoLog(x));return x};
const pr=gl.createProgram();gl.attachShader(pr,mk(35633,'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));gl.attachShader(pr,mk(35632,FS));gl.linkProgram(pr);if(!gl.getProgramParameter(pr,35714))return plain();gl.useProgram(pr);
gl.bindBuffer(34962,gl.createBuffer());gl.bufferData(34962,new Float32Array([-1,-1,3,-1,-1,3]),35044);gl.enableVertexAttribArray(0);gl.bindAttribLocation(pr,0,'a');gl.vertexAttribPointer(gl.getAttribLocation(pr,'a'),2,5126,false,0,0);
const U={};for(const k of['R','O','T','Z','W','B','H','E','K'])U[k]=gl.getUniformLocation(pr,k);
let q=innerWidth<700?1:1.150,W,Hh,O=[0,0],Z=1;
function size(){const w=cv.clientWidth,h=cv.clientHeight,d=Math.min(devicePixelRatio||1,1.600)*q*.85;W=cv.width=w*d|0;Hh=cv.height=h*d|0;gl.viewport(0,0,W,Hh);const a=w/h;if(a>1.15){Z=1.2+clamp(1.6-a,0,.5)*1.1;O=[a*(.215+clamp(1.6-a,0,.5)*.09)*Z,(.125+clamp(1.6-a,0,.5)*.22)*Z]}else{Z=a<.7?2.8:2;O=[.08*Z*a,.285*Z]}}
addEventListener('resize',size);size();
// 8 body blobs on springs, one pointer blob, one falling drop
const b=[...Array(8)].map((_,i)=>{const a=i*2.400,r=i?.70+.13*(i%3):0;return{h:[Math.cos(a)*r*1.1,Math.sin(a)*r*.86+(i%2?.06:-.06),Math.sin(a*1.700)*.36],p:[0,0,0],v:[0,0,0],r:i?.20+.17*((i*5)%4)/3:.66,s:i*1.300}});b.forEach(k=>k.p=k.h.map(x=>x*2.2));
const mouse={x:9,y:9,tx:9,ty:9,r:0,on:0},fall={y:9,x:0,v:0,r:0,live:false},hit=[0,.8,.2];let amp=0,e=[0,0],vis=true,last=0,queue=0,slow=0;
const toW=ev=>{const r=cv.getBoundingClientRect(),x=(ev.clientX-r.left-r.width/2)/r.height*Z-O[0],y=-(ev.clientY-r.top-r.height/2)/r.height*Z-O[1];return[x*3.160,y*3.160+.02]};
const sec=$('#hero');sec.addEventListener('pointermove',ev=>{const[x,y]=toW(ev);mouse.tx=x;mouse.ty=y;mouse.on=1});sec.addEventListener('pointerleave',()=>mouse.on=0);
sec.addEventListener('pointerdown',ev=>{if(ev.target.closest('a'))return;const[x,y]=toW(ev);for(const k of b){const dx=k.p[0]-x,dy=k.p[1]-y,l=Math.hypot(dx,dy)+.25,f=5.500/(l+.3);k.v[0]+=dx/l*f;k.v[1]+=dy/l*f;k.v[2]+=(Math.random()-.5)*f*.6}amp=1;hit[0]=x;hit[1]=y;hit[2]=.5;drop(Math.random()*8|0,.07)});
const buf=new Float32Array(N*4);
function step(t,dt){const s=t/1000;for(const k of b){for(let i=0;i<3;i++){const w=k.h[i]+Math.sin(s*(.55+i*.13)+k.s*(i+1))*(k===b[0]?.05:.20);k.v[i]+=((w-k.p[i])*15-k.v[i]*3.100)*dt;k.p[i]+=k.v[i]*dt}}
mouse.x+=(mouse.tx-mouse.x)*Math.min(1,dt*9);mouse.y+=(mouse.ty-mouse.y)*Math.min(1,dt*9);const near=mouse.on&&Math.hypot(mouse.x,mouse.y)<2.300;mouse.r+=((near?.33:0)-mouse.r)*Math.min(1,dt*7);
if(!fall.live&&queue){queue--;fall.live=true;fall.y=3;fall.x=(Math.random()-.5)*.9;fall.v=-1.500;fall.r=.17}
if(fall.live){fall.v-=11*dt;fall.y+=fall.v*dt;if(fall.y<.62){hit[0]=fall.x;hit[1]=.75;hit[2]=.25;amp=.85;for(const k of b){const d=Math.hypot(k.p[0]-fall.x,k.p[1]-.7);k.v[1]-=1.900*Math.exp(-d*1.400);k.v[0]+=(k.p[0]-fall.x)*.8*Math.exp(-d)}fall.live=false;fall.r=0;fall.y=9}}
amp*=Math.exp(-dt*2.300);e[0]+=((mouse.on?mouse.tx*.5:Math.sin(s*.25))-e[0])*dt*2;e[1]+=((mouse.on?mouse.ty*.6:0)-e[1])*dt*2}
function draw(t){b.forEach((k,i)=>buf.set([...k.p,k.r],i*4));buf.set([mouse.x,mouse.y,.45,mouse.r],32);buf.set([fall.x,fall.y,.25,fall.r],36);
let ex=mouse.r>.001?Math.hypot(mouse.x,mouse.y,.45)+mouse.r:0;for(const k of b)ex=Math.max(ex,Math.hypot(...k.p)+k.r);gl.uniform1f(U.K,(ex+.25)**2);gl.uniform2f(U.R,W,Hh);gl.uniform2f(U.O,O[0],O[1]);gl.uniform1f(U.T,t/1000%1000);gl.uniform1f(U.Z,Z);gl.uniform1f(U.W,amp);gl.uniform4fv(U.B,buf);gl.uniform3fv(U.H,hit);gl.uniform2f(U.E,e[0],e[1]);gl.drawArrays(4,0,3)}
let run=false;function loop(t){if(!vis||document.hidden){run=false;return}const raw=t-last;last=t;const dt=clamp(raw/1000,.001,.033);step(t,dt*.5);step(t,dt*.5);draw(t);
if(raw>36&&raw<400){if(++slow>45&&q>.72){q=Math.max(.7,q*.88);slow=0;size()}}else slow=Math.max(0,slow-.4);requestAnimationFrame(loop)}
const go=()=>{if(!run&&vis&&!document.hidden){run=true;last=performance.now();requestAnimationFrame(loop)}};
if(still){for(let i=0;i<300;i++)step(i*16,.016);draw(4800);addEventListener('resize',()=>draw(4800));return{drop(){}}}
seen(sec,v=>{vis=v;go()});document.addEventListener('visibilitychange',go);go();return{drop(){if(vis)queue=Math.min(queue+1,2)}}})();

/* ---------- live slots ---------- */
const cells=[],tray=$('#tray'),COUNT=innerWidth<=560?35:innerWidth<=900?36:48;let clientOf={},streak=0,prev=null,checked=0,times=[];
for(let i=0;i<COUNT;i++){const c=document.createElement('button');c.className='c';c.disabled=true;c.setAttribute('aria-label','Empty mould');c.innerHTML='<span class="l"><i></i></span><em class="m"></em>';c.onclick=()=>{const s=+c.dataset.s;$('#check').scrollIntoView({behavior:still?'auto':'smooth'});check({slot:s},c)};tray.append(c);cells.push(c)}
let at=0,trayOn=false,known=new Set,tip=0;seen(tray,v=>trayOn=v,'200px');
function mould(slot,skip){const c=cells[at++%COUNT],gap=cells[(at+1)%COUNT];gap.className='c';gap.disabled=true;c.className='c'+(skip?' skip':'');c.disabled=true;c.dataset.s=slot;const z=Math.sin(slot*12.9898)*43758.5453,f=z-Math.floor(z);c.style.setProperty('--a',(150+f*60).toFixed(0)+'deg');c.style.setProperty('--b',(f*100|0)+'%');c.lastElementChild.textContent=String(slot).slice(-3);c.setAttribute('aria-label',skip?`Slot ${slot} was skipped`:`Slot ${slot}, pouring`);if(!skip){void c.offsetWidth;c.classList.add('in')}return c}
async function settle(slot,c,t0){for(let i=0;i<7;i++){await wait(i?700:900);if(c.dataset.s!=slot)return;try{const b=await call('getBlock',[slot,{transactionDetails:'none',rewards:false,maxSupportedTransactionVersion:1,commitment:'confirmed'}]);if(!b)continue;return{slot,hash:b.blockhash,parent:b.previousBlockhash,ps:b.parentSlot,c,t0}}catch(e){if(e.code===-32007||e.code===-32009)return}}}
const done=new Map;let want=null;
function link(r){done.set(r.slot,r);if(want===null)want=r.slot;
 while(done.size){let k=done.get(want);if(!k){const next=Math.min(...done.keys());if(next-want>6||done.size>10){want=next;streak=0;prev=null;continue}return}
 done.delete(want);if(k.skip){want++;continue}
 if(!prev||prev===k.parent)streak++;else streak=1;prev=k.hash;want++;
 if(k.c.dataset.s==k.slot){k.c.classList.add('set');k.c.disabled=false;k.c.setAttribute('aria-label',`Check slot ${k.slot}`);if(trayOn)drop(k.slot%8,.035)}
 times.push((performance.now()-k.t0)/1000);if(times.length>20)times.shift();$('#s1').textContent=fmt(streak);$('#s3').textContent=(times.reduce((a,b)=>a+b)/times.length).toFixed(1)}}
let leaders=[],lfrom=0,lbusy=false;
async function getLeaders(s){if(lbusy)return;lbusy=true;try{leaders=await call('getSlotLeaders',[s,120]);lfrom=s;who(tip)}catch(e){}setTimeout(()=>lbusy=false,3000)}
function who(s){const k=leaders[s-lfrom];if(!leaders.length||s-lfrom>90)getLeaders(s);if(!k){$('#who').textContent='latest slot';return}$('#who').textContent=`made by ${short(k)}${clientOf[k]?' on '+clientOf[k]:''}`;
 if(!trayOn)return;const up=[];for(let i=s-lfrom+1;i<leaders.length&&up.length<4;i++)if(leaders[i]!==(up.at(-1)||k))up.push(leaders[i]);$('#next').replaceChildren('Next to pour',...up.map(x=>{const b=document.createElement('b');b.textContent=short(x)+(clientOf[x]?' on '+clientOf[x]:'');return b}))}
let ws,beat=0,tries=0;
function onSlot({slot,parent}){beat=Date.now();tries=0;if(known.has(slot)||slot<tip-20)return;known.add(slot);if(known.size>400)known=new Set([...known].slice(-100));if(slot<=tip)return;
 $('#slot').textContent=fmt(slot);who(slot);hero.drop();
 if(tip&&slot-tip<8)for(let s=tip+1;s<slot;s++){if(s>parent){if(trayOn)mould(s,true);link({slot:s,skip:true})}else pour(s)}
 tip=slot;pour(slot)}
function pour(slot){if(!trayOn||document.hidden){if(want!==null){want=null;prev=null;streak=0;done.clear()}return}const c=mould(slot),t0=performance.now();settle(slot,c,t0).then(r=>link(r||{slot,skip:true}))}
function connect(){ws=new WebSocket(RPC.replace('https','wss'));ws.onopen=()=>ws.send('{"jsonrpc":"2.0","id":1,"method":"slotSubscribe"}');ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='slotNotification')onSlot(m.params.result)};
 ws.onclose=()=>{$('#slot').textContent='Feed offline';$('#who').textContent='Trying again';setTimeout(connect,Math.min(15000,1000*2**tries++))}}
connect();setInterval(()=>{if(beat&&!document.hidden&&Date.now()-beat>9000){beat=Date.now();ws.close()}},3000);
async function tps(){if(document.hidden)return;try{const[a]=await call('getRecentPerformanceSamples',[1]);$('#s2').textContent=fmt(a.numTransactions/a.samplePeriodSecs)}catch(e){}}tps();setInterval(tps,30000);

/* ---------- mercury sprites ---------- */
function ball(px,hot){const c=document.createElement('canvas');c.width=c.height=px;const x=c.getContext('2d'),d=x.createImageData(px,px);
 for(let j=0;j<px;j++)for(let i=0;i<px;i++){const u=(i+.5)/px*2-1,v=1-(j+.5)/px*2,r2=u*u+v*v,k=(j*px+i)*4;if(r2>1.050)continue;const z=Math.sqrt(Math.max(0,1-r2)),ry=2*z*v,rx=2*z*u,rz=2*z*z-1;
 const sst=(a,b,q)=>{q=clamp((q-a)/(b-a),0,1);return q*q*(3-2*q)};let g=.80+.10*Math.min(ry,0)+(.62+.34*Math.max(ry,0)-.80)*sst(-.05,.2,ry);g+=(-.03-g+.10)*Math.exp(-Math.pow((ry+.10-.12*rx)/.20,2));g+=(1-g)*sst(.36,.46,ry)*sst(.86,.76,ry)*sst(-.8,-.7,rx)*sst(.2,.1,rx)*(z>.55?1:0);if(r2>.80)g=g*(1-(r2-.80)*2.200)+(r2-.80)*2.200*.72;
 let R=g*.975,G=g*.985,B=g;const strip=Math.exp(-Math.pow((rx-.80)/.055,2))*sst(.5,.38,Math.abs(ry))*(z<.62?1:0);R+=(1-R)*strip;G+=(.30-G)*strip;B+=(.08-B)*strip;
 if(hot){R=Math.min(1,.25+g*.95);G=.05+g*g*.80;B=.02+g*g*g*.72}
 d.data.set([R*255,G*255,B*255,clamp((1-Math.sqrt(r2))*px/2+.5,0,1)*255],k)}x.putImageData(d,0,0);return c}
const S=ball(420),SH=ball(420,true),s1=ball(40),h1=ball(40,true);
function fit(cv){const d=Math.min(devicePixelRatio||1,2),r=cv.getBoundingClientRect();cv.width=r.width*d;cv.height=r.height*d;const x=cv.getContext('2d');x.setTransform(d,0,0,d,0,0);return[x,r.width,r.height]}

/* ---------- the check ---------- */
const lab=(()=>{const cv=$('#dots');let x,w,h,pts=[],phase='idle',t0=0,vis=false,run=false,core=0,cv0=0,played=0;
const size=()=>{[x,w,h]=fit(cv);if(!run)draw(performance.now())};
function lay(n){const R=w*.47;pts=[...Array(n)].map((_,i)=>{const a=i*2.39996,r=R*Math.sqrt((i+.5)/n);return{x:Math.cos(a)*r,y:Math.sin(a)*r,r:clamp(R/Math.sqrt(n)*.80,2.500,w*.10),ok:null,d:i/n,ph:Math.random()*TAU}})}
function draw(t){x.clearRect(0,0,w,h);x.save();x.translate(w/2,h/2);const s=(t-t0)/1000;
 if(phase==='idle'){for(const p of pts){const k=1+.10*Math.sin(t/900+p.ph);x.strokeStyle='#59626a';x.lineWidth=1.500;x.beginPath();x.arc(p.x,p.y,p.r*k*.80,0,TAU);x.stroke()}}
 else if(phase==='load'){for(const p of pts){const k=.5+.5*Math.sin(t/260-p.d*13);x.fillStyle=`rgba(200,207,212,${.10+.45*k})`;x.beginPath();x.arc(p.x,p.y,p.r*(.35+.5*k),0,TAU);x.fill()}}
 else{const pop=1.500,join=2.100,len=1.500;let in_=0;const Rf=w*.31;
  for(const p of pts){const a=s-p.d*pop;if(a<0){x.strokeStyle='#59626a';x.lineWidth=1.500;x.beginPath();x.arc(p.x,p.y,p.r*.80,0,TAU);x.stroke();continue}
   if(!p.done){p.done=1;played++;if(played%Math.ceil(pts.length/22)===0)drop(played/Math.ceil(pts.length/22)|0,.045);$('#rn').textContent=fmt(played)}
   const j=clamp((s-join-(1-p.d)*.0-p.d*.75)/len,0,1);if(p.ok&&j>=1){in_++;continue}
   const e=j*j*j,sw=e*1.700,c=Math.cos(sw),n=Math.sin(sw),q=1-e,X=(p.x*c-p.y*n)*q,Y=(p.x*n+p.y*c)*q,k=a<.5?1+.7*Math.exp(-a*9)*Math.cos(a*22):1,r=p.r*k*(p.ok?1:.95);
   x.drawImage(p.ok?s1:h1,(p.ok?X:p.x)-r,(p.ok?Y:p.y)-r,r*2,r*2)}
  const good=pts.filter(p=>p.ok).length||1,goal=in_?Rf*Math.sqrt(in_/good):0;cv0+=((goal-core)*.16-cv0*.20);core+=cv0;
  if(core>1){const wob=clamp(cv0*.020,-.12,.12)+.012*Math.sin(t/480),a=core*(1+wob),b=core*(1-wob);x.drawImage(S,-a,-b,a*2,b*2)}}
 x.restore()}
function loop(t){if(!vis){run=false;return}draw(t);requestAnimationFrame(loop)}
const go=()=>{if(!run&&vis&&!still){run=true;requestAnimationFrame(loop)}};
size();lay(420);draw(0);addEventListener('resize',()=>{const o=pts.map(p=>p.ok);size();lay(o.length);pts.forEach((p,i)=>{p.ok=o[i];p.done=phase==='pop'});draw(performance.now())});seen(cv,v=>{vis=v;go()});
return{load(){phase='load';core=cv0=played=0;lay(420);go()},idle(){phase='idle';lay(420);draw(performance.now())},pop(res){phase='pop';core=cv0=played=0;lay(res.length);res.forEach((o,i)=>pts[i].ok=o);t0=performance.now();if(still){t0-=9999;for(let i=0;i<60;i++)draw(performance.now())}go();return still?0:2300}}})();
let worker,job=0,busy=false,latest;
function check(what,cell){if(busy)return;busy=true;const btn=$('#run'),rn=$('#rn'),rt=$('#rt'),id=++job;btn.disabled=true;btn.textContent='Checking';rt.className='';rn.textContent='Pouring';rt.textContent=what.slot?`Downloading block ${fmt(what.slot)}`:'Finding that transaction';lab.load();
 worker=worker||new Worker('verify.js?v=1');const end=()=>{busy=false;btn.disabled=false;btn.textContent='Check the latest block'};
 const fail=(a,b)=>{end();rn.textContent=a;rt.textContent=b;rt.className='bad';lab.idle()};
 worker.onerror=()=>fail('Not run','The checker couldn’t load. Refresh the page and try again.');
 worker.onmessage=async({data:d})=>{if(d.id!==id)return;
  if(d.type==='loaded'){rt.textContent=`${fmt(d.total)} signatures in ${fmt(d.txs)} ${d.txs===1?'transaction':'transactions'}`;return}
  if(d.type==='error'){if(d.code==='NotSupportedError'||d.code==='TypeError'&&!crypto.subtle)return fail('Not run','This browser can’t check these signatures yet. Update it, or try Chrome, Safari or Firefox.');
   if(d.code==='missing'||d.code===-32602)return fail('Not found',what.signature?'Check the signature and try again.':'That block isn’t available yet. Try the latest one.');return fail('Not run','The block feed didn’t answer. Try again in a moment.')}
  const bad=d.results.filter(o=>!o).length,ms=lab.pop(d.results);await wait(ms);if(id!==job)return;const good=d.results.length-bad;
  rn.textContent=bad?`${fmt(bad)} failed`:`${fmt(good)} of ${fmt(d.results.length)}`;rt.className=bad?'bad':'';
  const tm=d.checkMs<1000?Math.max(1,Math.round(d.checkMs))+' ms':(d.checkMs/1000).toFixed(1)+' s';
  rt.textContent=`${bad?'Some signatures didn’t match.':good===1?'The signature is valid.':'Every signature is valid.'} Slot ${fmt(d.slot)}, checked in ${tm} on this device.${d.failed?' The transaction itself failed on chain.':''}`;
  checked+=good;$('#s4').textContent=fmt(checked);if(cell&&!bad&&cell.dataset.s==d.slot)cell.classList.add('ok');end()};
 worker.postMessage({id,...what})}
async function newest(){try{check({slot:tip?tip-4:await call('getSlot',[{commitment:'confirmed'}])})}catch(e){$('#rn').textContent='Not run';$('#rt').textContent='The block feed didn’t answer. Try again in a moment.'}}
$('#run').onclick=newest;
$('#tx').onsubmit=e=>{e.preventDefault();const v=$('#sig').value.trim().split('/').pop().split('?')[0];if(!/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(v)){$('#rn').textContent='Not run';$('#rt').textContent='Paste the full signature. It’s about 88 characters.';return}check({signature:v})};
$('details.code').addEventListener('toggle',async()=>{try{$('#src').textContent=await(await fetch('verify.js?v=1')).text()}catch(e){$('#src').textContent='Couldn’t load the code. Close this and open it again.'}},{once:true});

/* ---------- scroll film (Higgsfield clip, every frame a keyframe) ---------- */
(()=>{const cv=$('#fr'),sec=$('#melt'),SRC='https://d2ol7oe51mr4n9.cloudfront.net/user_3K5xdyyILiZysqAFASaQNChCHCw/fabe04e3-e3cd-4026-bc41-ffa59ea78df2.mp4';let x=cv.getContext('2d'),cur=0,on=false,started=false,run=false,ready=false,v=null;const caps=[...document.querySelectorAll('.cap')];
const paint=()=>{if(!v||v.readyState<2)return;const W=cv.width,H=cv.height,s=Math.max(W/v.videoWidth,H/v.videoHeight);x.drawImage(v,(W-v.videoWidth*s)/2,(H-v.videoHeight*s)/2,v.videoWidth*s,v.videoHeight*s)};
const size=()=>{const d=Math.min(devicePixelRatio||1,1.5);cv.width=cv.clientWidth*d;cv.height=cv.clientHeight*d;paint()};size();addEventListener('resize',size);
async function load(){if(started)return;started=true;v=document.createElement('video');v.muted=true;v.playsInline=true;v.setAttribute('playsinline','');v.preload='auto';v.onseeked=paint;v.onloadeddata=()=>{ready=true;v.play().then(()=>v.pause()).catch(()=>{});v.currentTime=still?v.duration-.05:.01};
 try{const r=await fetch(SRC);if(!r.ok)throw 0;v.src=URL.createObjectURL(await r.blob())}catch(e){v.src=SRC}v.load()}
function loop(){if(!on){run=false;return}const r=sec.getBoundingClientRect(),p=still?1:clamp(-r.top/(r.height-innerHeight),0,1);
 if(ready){const end=v.duration-.05,want=clamp(p*1.12-.03,0,1)*end;cur+=(want-cur)*.16;if(!v.seeking&&Math.abs(v.currentTime-cur)>.02)v.currentTime=clamp(cur,.01,end)}
 const c=p<.30?0:p<.64?1:2;caps.forEach((e,n)=>e.classList.toggle('on',n===c));requestAnimationFrame(loop)}
seen(sec,v=>{if(v)load()},'1500px');seen(sec,v=>{on=v;if(on&&!run){run=true;loop()}})})();

/* ---------- nodes ---------- */
(()=>{const cv=$('#pool');let x,w,h,g=[],mode='n',vis=false,run=false,nodes=[],grab=null,mx=0,my=0;const nice={JitoLabs:'Jito',AgaveBam:'Agave BAM',HarmonicAgave:'Harmonic Agave',HarmonicFiredancer:'Harmonic Firedancer',FireBAM:'FireBAM',SolanaLabs:'Solana Labs'},nm=c=>!c||/^Unknown/.test(c)?'Other':nice[c]||c;
const size=()=>{[x,w,h]=fit(cv);goal()};
function goal(){const tot=g.reduce((a,b)=>a+b[mode],0)||1,A=w*h*(w<600?.44:.40);for(const b of g)b.R=b[mode]?Math.max(9,Math.min(h*.36,w*.33,Math.sqrt(A*b[mode]/tot/Math.PI))):0}
function phys(){for(const b of g){b.r+=(b.R-b.r)*.07;b.vx+=(w*.5-b.x)*.00055;b.vy+=(h*.5-b.y)*.0014;if(b===grab){b.vx=(mx-b.x)*.25;b.vy=(my-b.y)*.25}}
 for(let i=0;i<g.length;i++)for(let j=i+1;j<g.length;j++){const a=g[i],b=g[j],dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1,o=a.r+b.r+5-d;if(o>0){const f=o*.045/d,ma=a.r*a.r+80,mb=b.r*b.r+80,k=mb/(ma+mb);a.vx-=dx*f*k;a.vy-=dy*f*k;b.vx+=dx*f*(1-k);b.vy+=dy*f*(1-k);const hit=Math.min(.10,o*.004);a.sq=Math.max(a.sq,hit*k);b.sq=Math.max(b.sq,hit*(1-k))}}
 for(const b of g){b.vx*=.94;b.vy*=.94;b.x=clamp(b.x+b.vx,b.r+2,w-b.r-2);b.y=clamp(b.y+b.vy,b.r+2,h-b.r-2);b.sq*=.92}}
function draw(t){x.clearRect(0,0,w,h);for(const b of g){if(b.r<2)continue;const sp=Math.hypot(b.vx,b.vy),st=Math.min(.12,sp*.012),an=Math.atan2(b.vy,b.vx),wob=b.sq*Math.sin(t/60);
 x.save();x.translate(b.x,b.y);x.fillStyle='rgba(20,30,38,.13)';x.beginPath();x.ellipse(0,b.r*.96,b.r*.76,b.r*.13,0,0,TAU);x.fill();x.rotate(an);x.scale(1+st+wob,1-st-wob);x.rotate(-an);x.drawImage(b===grab?SH:S,-b.r,-b.r,b.r*2,b.r*2);x.restore()}
 x.textAlign='center';for(const b of g){if(b.r<44)continue;const tot=g.reduce((a,c)=>a+c[mode],0),fs=clamp(b.r*.21,14,34),pw=Math.min(b.r*1.800,Math.max(x.measureText(b.k).width,60)+26);x.font=`600 ${fs}px "Familjen Grotesk",sans-serif`;const tw=Math.max(x.measureText(b.k).width,x.measureText('00.0%').width)+fs*1.100,th=fs*2.600;x.fillStyle='rgba(14,17,19,.94)';x.beginPath();x.roundRect(b.x-tw/2,b.y-th/2,tw,th,th/2.600);x.fill();x.fillStyle='#fff';x.fillText(b.k,b.x,b.y-fs*.10);x.fillStyle='#c9ced2';x.font=`400 ${Math.max(13,fs*.80)}px "Familjen Grotesk",sans-serif`;x.fillText((b[mode]/tot*100).toFixed(1)+'%',b.x,b.y+fs*.88)}}
function loop(t){if(!vis){run=false;return}phys();draw(t);requestAnimationFrame(loop)}
const go=()=>{if(vis&&!run&&g.length){run=true;requestAnimationFrame(loop)}};
const pos=e=>{const r=cv.getBoundingClientRect();mx=e.clientX-r.left;my=e.clientY-r.top};
cv.addEventListener('pointerdown',e=>{pos(e);grab=g.find(b=>Math.hypot(b.x-mx,b.y-my)<b.r)||null;for(const b of g){if(b===grab)continue;const d=Math.hypot(b.x-mx,b.y-my)+20;b.vx+=(b.x-mx)/d*900/d;b.vy+=(b.y-my)/d*900/d}drop(grab?g.indexOf(grab):5,.06);if(grab)cv.setPointerCapture(e.pointerId)});
cv.addEventListener('pointermove',e=>{const ox=mx,oy=my;pos(e);if(!grab)for(const b of g){const d=Math.hypot(b.x-mx,b.y-my);if(d<b.r+24){b.vx+=clamp((mx-ox)*.05,-2,2);b.vy+=clamp((my-oy)*.05,-2,2)}}});for(const n of['pointerup','pointercancel'])addEventListener(n,()=>grab=null);
document.querySelectorAll('.seg button').forEach(b=>b.onclick=()=>{mode=b.dataset.m;document.querySelectorAll('.seg button').forEach(o=>o.setAttribute('aria-pressed',o===b));goal();drop(mode==='n'?2:5,.06);if(still){for(let i=0;i<300;i++)phys();draw(0)}});
function rows(){const q=$('#q').value.trim().toLowerCase(),f=q?nodes.filter(n=>n.pubkey.toLowerCase().includes(q)||n.k.toLowerCase().includes(q)):nodes;$('#qn').textContent=fmt(f.length)+(f.length===1?' node':' nodes');
 $('#rows').replaceChildren(...(f.length?f.slice(0,12).map(n=>{const tr=document.createElement('tr');[[short(n.pubkey),'m'],[n.k,''],[n.version||'Unknown','n h3'],[n.stake?fmt(n.stake):'None','n']].forEach(([v,c])=>{const td=document.createElement('td');td.textContent=v;td.className=c;tr.append(td)});tr.title=n.pubkey;return tr}):[(()=>{const tr=document.createElement('tr');tr.innerHTML='<td colspan="4">No node matches. Try a client name like Firedancer.</td>';return tr})()]))}
$('#q').oninput=()=>nodes.length&&rows();let asked=false;
async function load(){if(asked)return;asked=true;try{const[a,v]=await Promise.all([call('getClusterNodes'),call('getVoteAccounts').catch(()=>null)]);const st={};if(v)for(const o of[...v.current,...v.delinquent])st[o.nodePubkey]=(st[o.nodePubkey]||0)+o.activatedStake/1e9;
 const m={};nodes=a.map(n=>{const k=nm(n.clientId),stake=st[n.pubkey]||0;clientOf[n.pubkey]=k;(m[k]=m[k]||{k,n:0,s:0}).n++;m[k].s+=stake;return{pubkey:n.pubkey,k,version:n.version,stake}}).sort((a,b)=>b.stake-a.stake);
 g=Object.values(m).sort((a,b)=>b.n-a.n).map((b,i)=>({...b,x:w*(.5+.38*Math.cos(i*2.400)),y:h*(.5+.36*Math.sin(i*2.400)),vx:0,vy:0,r:0,R:0,sq:0}));if(!v)$('.seg').hidden=true;goal();rows();if(still){for(let i=0;i<400;i++)phys();draw(0)}go()}
 catch(e){asked=false;$('#rows').innerHTML='<tr><td colspan="4">Couldn’t load the node list. <button class="btn o" style="min-height:44px;margin-left:8px">Load it again</button></td></tr>';$('#rows button').onclick=load}}
size();addEventListener('resize',size);seen(cv,v=>{vis=v;go()});seen($('#nodes'),v=>v&&load(),'1200px');setTimeout(load,3500)})();

/* ---------- swap quote ---------- */
(()=>{const SOL='So11111111111111111111111111111111111111112',amt=$('#amt'),tok=$('#tok'),mint=$('#mint'),got=$('#got'),out=$('#rtx'),btn=$('#jup'),lv=document.querySelectorAll('.fld i');let k=0,tm,dec={};
async function quote(){const id=++k,v=parseFloat(amt.value.replace(',','.')),m=tok.value||mint.value.trim();btn.href=`https://jup.ag/swap?sell=${SOL}`+(m?`&buy=${m}`:'');const none=t=>{got.textContent='–';lv[1].style.height=0;out.textContent=t};
 lv[0].style.height=v>0?clamp(26+Math.log10(v*10+1)*16,18,84)+'px':0;if(!(v>0))return none('Enter an amount of SOL.');if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(m))return none('Paste a token address to see what you get.');
 out.textContent='Getting a quote';try{let d=tok.selectedOptions[0].dataset.d||dec[m];if(d===undefined){const s=await call('getTokenSupply',[m]);d=dec[m]=s.value.decimals}
 const r=await fetch(`https://lite-api.jup.ag/swap/v1/quote?inputMint=${SOL}&outputMint=${m}&amount=${Math.round(v*1e9)}&slippageBps=50`),j=await r.json();if(id!==k)return;if(!r.ok||!j.outAmount)return none('No route for that token right now.');
 const n=j.outAmount/10**d,min=j.otherAmountThreshold/10**d,f=z=>z.toLocaleString('en-US',{maximumFractionDigits:z>1e4?0:z>1?2:6}),via=[...new Set((j.routePlan||[]).map(p=>p.swapInfo.label))].slice(0,3).join(', ');got.textContent=f(n);lv[1].style.height='52px';drop(6,.03);
 out.textContent=`At least ${f(min)} at 0.5% slippage${via?', through '+via:''}.`}catch(e){if(id===k)none('Couldn’t get a quote. Change the amount to try again.')}}
const soon=()=>{clearTimeout(tm);tm=setTimeout(quote,350)};amt.oninput=mint.oninput=soon;tok.onchange=()=>{mint.hidden=!!tok.value;soon();if(!tok.value)mint.focus()};
let on=false;seen($('.box'),v=>{on=v;if(v)soon()},'200px');setInterval(()=>{if(on&&!document.hidden&&document.activeElement!==amt)quote()},20000)})();

/* ---------- page ---------- */
document.querySelectorAll('.rv').forEach(e=>seen(e,v=>v&&e.classList.add('go'),'0px 0px -10% 0px'));
const scr=()=>{$('#hd').classList.toggle('s',scrollY>40);const r=$('#big').getBoundingClientRect();if(r.top<innerHeight)$('#big').style.setProperty('--y',clamp((innerHeight-r.top)/r.height*100,0,100)+'%')};addEventListener('scroll',scr,{passive:true});scr();
