'use strict';
/* Motion for Halden. Everything here is decoration: the app works the same without it. */
const FX=(()=>{
const calm=matchMedia('(prefers-reduced-motion:reduce)'),wait=ms=>new Promise(r=>setTimeout(r,ms)),cl=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),mix=(a,b,t)=>a+(b-a)*t,sm=t=>t*t*(3-2*t);
const buzz=p=>{try{navigator.vibrate?.(p)}catch{}};
const out='cubic-bezier(.22,.8,.24,1)';

/* background light: moves with the tab and with scroll */
const sky=document.createElement('div');sky.id='sky';sky.setAttribute('aria-hidden','true');sky.innerHTML='<i><b></b></i><i><b></b></i><i><b></b></i>';document.body.prepend(sky);
const SPOT=[[[62,-8],[-14,46],[70,78]],[[-10,-12],[66,30],[20,84]],[[30,-22],[-18,60],[76,50]],[[74,6],[8,70],[-20,-10]],[[4,8],[72,64],[50,-26]],[[56,-20],[-16,20],[60,80]],[[-16,24],[60,-16],[34,82]]];
let tab=0;function light(){const s=innerWidth?scrollY/innerHeight:0;[...sky.children].forEach((e,i)=>{const p=SPOT[tab][i];e.style.transform=`translate3d(${p[0]}vw,${p[1]-s*(5+i*5)%60}vh,0)`})}

/* a little snow, only on the dark overview page */
const sn=document.createElement('canvas');sn.id='snow';sn.setAttribute('aria-hidden','true');const sx=sn.getContext('2d');let fl=[],snowOn=false,ly=0,gust=0,ls=0;
const fit=()=>{const d=Math.min(2,devicePixelRatio||1);sn.width=innerWidth*d;sn.height=innerHeight*d;sx.setTransform(d,0,0,d,0,0);const n=innerWidth<820?26:54;fl=Array.from({length:n},()=>({x:Math.random()*innerWidth,y:Math.random()*innerHeight,z:.35+Math.random()*.65,p:Math.random()*6.3}))};
const snow=t=>{if(!snowOn||document.hidden){snowOn=false;sx.clearRect(0,0,innerWidth,innerHeight);return}const dt=Math.min(50,t-ls||16)/16;ls=t;gust+=((scrollY-ly)*.05-gust)*.12;ly=scrollY;sx.clearRect(0,0,innerWidth,innerHeight);sx.fillStyle='#fff';for(const f of fl){f.y+=(.22+f.z*.5-gust*f.z)*dt;f.x+=Math.sin(t/2600+f.p)*.28*f.z*dt;if(f.y>innerHeight+6)f.y=-6;if(f.y<-8)f.y=innerHeight+4;if(f.x<-6)f.x=innerWidth+4;if(f.x>innerWidth+6)f.x=-4;sx.globalAlpha=.35+f.z*.6;sx.beginPath();sx.arc(f.x,f.y,f.z*2.1,0,6.3);sx.fill()}sx.globalAlpha=1;requestAnimationFrame(snow)};
const setSnow=on=>{if(on&&!calm.matches){if(!snowOn){fit();snowOn=true;ly=scrollY;requestAnimationFrame(snow)}}else snowOn=false};
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&document.documentElement.classList.contains('sky'))setSnow(true)});
/* the card that rides down the overview page */
const c3=()=>`<div id="ride" class="c3" aria-hidden="true">${[1,2,3,4,5,6].map(i=>`<u style="transform:translateZ(${-i}px)"></u>`).join('')}<div class="f"><img src="assets/card6.jpg" alt=""><div class="gl"></div><span class="nm"><img class="em" src="assets/emblem.svg?v=5" alt="">Halden</span><span class="no">•••• 0000</span><img class="rime" src="assets/rime1.webp" alt=""><img class="rime r2" src="assets/rime2.webp" alt=""></div><div class="f bk"><s></s></div></div>`;
const POSE=[{x:14,y:-26,z:-5},{x:44,y:360,z:-13},{x:0,y:720,z:0}];
let R2=null,raf=0,fl0=0,cur=null,px=0,py=0;
function measure(){const pg=$('.pg'),o=pg.getBoundingClientRect();return $$('[data-slot]').map(s=>{const r=s.getBoundingClientRect();return{x:r.left-o.left+r.width/2,y:r.top-o.top+r.height/2,w:r.width,at:r.top+scrollY+r.height/2-innerHeight/2+(s.dataset.slot==='1'?Math.min(120,innerHeight*.13):0)}})}
function frame(){raf=0;const el=$('#ride');if(!el){cur=null;return}
  const S=measure();if(S.length<3)return;const at0=Math.max(0,S[0].at),raw=scrollY<S[1].at?cl((scrollY-at0)/Math.max(1,S[1].at-at0)):1+cl((scrollY-S[1].at)/Math.max(1,S[2].at-S[1].at));
  if(cur==null||calm.matches)cur=raw;else{const n=performance.now();cur+=(raw-cur)*(1-Math.exp(-Math.min(120,n-fl0||16)/95));fl0=n}if(Math.abs(raw-cur)<.0006)cur=raw;
  const i=cur>=1?1:0,t=sm(cl((cur-i-.1)/.8)),A=S[i],B=S[i+1],a=POSE[i],b=POSE[i+1];
  let x=mix(A.x,B.x,t),y=mix(A.y,B.y,t);if(i&&innerWidth<=820)x+=Math.sin(Math.PI*t)*innerWidth*1.05;
  const lift=1+Math.sin(Math.PI*t)*.1,base=S[0].w,s=mix(A.w,B.w,t)/base*lift,hold=1-cl(cur*5);
  let ry=mix(a.y,b.y,t)+px*22*hold,rx=mix(a.x,b.x,t)-py*16*hold;if(calm.matches)ry=0;
  el.style.width=base+'px';el.style.transform=`translate3d(${x-base/2}px,${y-base/1.594/2}px,0) perspective(1300px) scale(${s}) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${mix(a.z,b.z,t)}deg)`;
  el.style.opacity=1;el.style.setProperty('--gx',50+Math.sin(ry*Math.PI/180)*70+'%');el.style.setProperty('--gy',30-rx+'%');(R2??=$('.r2',el)).isConnected||(R2=$('.r2',el));R2.style.opacity=sm(cl((cur-1.1)/.85));
  const T=$('.term'),ok=cur>.86&&cur<1.2;if(T&&T.classList.contains('ok')!==ok){T.classList.toggle('ok',ok);if(ok)buzz(12)}
  if(cur!==raw)raf=requestAnimationFrame(frame)}
const kick=()=>{if(!raf)fl0=performance.now()-16,raf=requestAnimationFrame(frame)};
const edge=()=>{document.documentElement.classList.toggle('atop',scrollY<24);const i=$('.peak img');if(i&&!calm.matches&&scrollY<innerHeight*1.4)i.style.transform=`translate3d(0,${scrollY*.28}px,0) scale(${1+scrollY/innerHeight*.07})`};
addEventListener('scroll',()=>{light();kick();edge()},{passive:true});addEventListener('resize',()=>{light();kick();if(snowOn)fit()});
addEventListener('pointermove',e=>{if(e.pointerType!=='mouse'||calm.matches||!$('#ride'))return;px=e.clientX/innerWidth-.5;py=e.clientY/innerHeight-.5;kick()},{passive:true});

/* money that travels */
function fly(from,to,text){if(calm.matches||!from||!to)return Promise.resolve();const a=from.getBoundingClientRect(),b=to.getBoundingClientRect(),e=document.createElement('div');e.className='flyer num';e.textContent=text;(from.closest('dialog')||document.body).append(e);const w=e.offsetWidth,h=e.offsetHeight,X=r=>cl(r.right-w,8,innerWidth-w-8),Y=r=>r.top+r.height/2-h/2,dy=Math.min(Y(a),Y(b))-46;
  const an=e.animate([{transform:`translate(${X(a)}px,${Y(a)}px) scale(.8)`,opacity:0},{transform:`translate(${X(a)}px,${Y(a)-12}px) scale(1.08)`,opacity:1,offset:.22,easing:'cubic-bezier(.4,0,.6,1)'},{transform:`translate(${(X(a)+X(b))/2}px,${dy}px) scale(1.12)`,opacity:1,offset:.6,easing:'cubic-bezier(.4,0,.7,1)'},{transform:`translate(${X(b)}px,${Y(b)}px) scale(.7)`,opacity:.1}],{duration:820,fill:'forwards'});
  return an.finished.then(()=>{e.remove();to.animate([{transform:'scale(1)'},{transform:'scale(1.09)'},{transform:'scale(1)'}],{duration:320,easing:out})}).catch(()=>e.remove())}
function coin(to,asset){if(calm.matches||!to)return Promise.resolve();const r=to.getBoundingClientRect(),e=document.createElement('div');e.className='coin '+asset;e.innerHTML='<span><b>'+(asset==='SOL'?'S':'$')+'</b></span>';document.body.append(e);const x=Math.min(r.left+110,innerWidth-90),y=r.top+r.height/2-32;
  const an=e.animate([{transform:`translate(${x}px,-90px) rotateY(0)`,easing:'cubic-bezier(.5,0,.9,.6)'},{transform:`translate(${x}px,${y}px) rotateY(540deg)`,offset:.5,easing:'cubic-bezier(.1,.6,.4,1)'},{transform:`translate(${x+14}px,${y-62}px) rotateY(720deg)`,offset:.7,easing:'cubic-bezier(.6,0,.9,.5)'},{transform:`translate(${x+22}px,${y}px) rotateY(900deg) scale(.5)`,opacity:1,offset:.93},{transform:`translate(${x+22}px,${y}px) rotateY(900deg) scale(.1)`,opacity:0}],{duration:1050,fill:'forwards'});
  setTimeout(()=>buzz(14),520);return an.finished.then(()=>e.remove()).catch(()=>e.remove())}
async function fold(el){if(calm.matches||!el)return;await el.animate([{transform:'perspective(900px) rotateX(0)',opacity:1},{transform:'perspective(900px) rotateX(-78deg) scale(.8)',opacity:0}],{duration:340,easing:'cubic-bezier(.6,0,.9,.4)',fill:'forwards'}).finished.catch(()=>{})}

/* scrub the balance chart */
function chart(C){const box=$('#cw'),dot=$('#cdot'),lab=$('#clab');if(!box||!C)return;const {pts,lo,hi,now,span}=C,end=pts.at(-1)[1];let k=1;
  const val=t=>{let v=pts[0][1];for(const p of pts){if(p[0]>t)break;v=p[1]}return v};
  const go=(f,quiet)=>{k=cl(f);const t=now-span+k*span,v=k>=.995?end:val(t),y=1-(v-lo)/(hi-lo);dot.style.transform=`translate(${k*box.clientWidth}px,${y*150}px)`;$('.rule',box).style.transform=`translateX(${k*box.clientWidth}px)`;if(quiet)return;box.classList.add('on');setTotal(usd(v));const d=k>=.995?'Demo balance':'Balance on '+new Date(t).toLocaleDateString('en-US',{month:'long',day:'numeric'});lab.textContent=d;box.setAttribute('aria-valuenow',Math.round(k*30));box.setAttribute('aria-valuetext',d+', '+usd(v))};
  const at=e=>{const r=box.getBoundingClientRect();return(e.clientX-r.left)/r.width},rest=()=>{box.classList.remove('on');go(1);box.classList.remove('on')};
  box.onpointerdown=e=>{box.setPointerCapture(e.pointerId);go(at(e))};box.onpointermove=e=>{if(e.pointerType==='mouse'||box.hasPointerCapture(e.pointerId))go(at(e))};box.onpointerleave=box.onpointercancel=rest;box.onpointerup=e=>{if(e.pointerType!=='mouse')rest()};
  box.onkeydown=e=>{const s={ArrowLeft:-1,ArrowRight:1,Home:-99,End:99}[e.key];if(s){e.preventDefault();go(k+s/30)}};box.onblur=rest;go(1,true)}

/* break whatever is drawn on a canvas into falling pieces */
async function shatter(cv,x,W,H,cx,cy,mid){
    const snap=document.createElement('canvas');snap.width=W;snap.height=H;snap.getContext('2d').drawImage(cv,0,0);const P=[];for(let j=0;j<=cy;j++)for(let i=0;i<=cx;i++)P.push([(i+(i&&i<cx?(Math.random()-.5)*.75:0))*W/cx,(j+(j&&j<cy?(Math.random()-.5)*.75:0))*H/cy]);
    const T=[];for(let j=0;j<cy;j++)for(let i=0;i<cx;i++){const q=j*(cx+1)+i,[a,b,c,d]=[P[q],P[q+1],P[q+cx+2],P[q+cx+1]];for(const t of Math.random()<.5?[[a,b,c],[a,c,d]]:[[a,b,d],[b,c,d]])T.push({t,mx:(t[0][0]+t[1][0]+t[2][0])/3,my:(t[0][1]+t[1][1]+t[2][1])/3,v:(Math.random()-.5)*.5,r:(Math.random()-.5)*2.4,w:Math.random()*.22})}
    const path=t=>{x.beginPath();x.moveTo(...t[0]);x.lineTo(...t[1]);x.lineTo(...t[2]);x.closePath()};
    x.strokeStyle='rgba(255,255,255,.95)';x.lineWidth=W/420;T.sort((a,b)=>Math.hypot(a.mx-W/2,a.my-H/2)-Math.hypot(b.mx-W/2,b.my-H/2));buzz([10,30,10,20,24]);
    for(let i=0;i<T.length;i+=5){T.slice(i,i+5).forEach(s=>{path(s.t);x.stroke()});await wait(20)}await wait(90);mid?.();
    const t0=performance.now();await new Promise(res=>{const f=now=>{const e=(now-t0)/900;x.clearRect(0,0,W,H);for(const s of T){const u=cl((e-s.w)/.78);if(u>=1)continue;x.save();x.globalAlpha=1-u*u;x.translate(s.mx+s.v*W*.3*u,s.my+H*1.15*u*u);x.rotate(s.r*u);x.scale(1-u*.35,1-u*.35);x.translate(-s.mx,-s.my);path(s.t);x.clip();x.drawImage(snap,0,0);x.restore()}e<1?requestAnimationFrame(f):res()};requestAnimationFrame(f)});
}
/* ice: rub to clear, then it cracks and falls */
const frost=new Image();frost.src='assets/frost.jpg?v=5';
function ice(card,done){const cv=$('.ice',card),x=cv.getContext('2d',{willReadFrequently:true});let W,H,on=false,last=null,busy=false,n=0;
  const paint=async()=>{try{await frost.decode()}catch{return false}const r=Math.min(2,devicePixelRatio||1);W=cv.width=card.clientWidth*r;H=cv.height=card.clientHeight*r;x.globalCompositeOperation='source-over';x.drawImage(frost,0,0,W,H);on=true;return true};
  const clear=()=>{x.clearRect(0,0,W||0,H||0);on=false};
  const left=()=>{const d=x.getImageData(0,0,W,H).data;let a=0,c=0;for(let i=3;i<d.length;i+=4*97){c++;if(d[i]>90)a++}return a/c};
  const smash=async()=>{if(busy)return;busy=true;if(!on&&!await paint()){busy=false;return done()}card.classList.add('rub');
    if(calm.matches){clear();busy=false;return done()}
    await shatter(cv,x,W,H,7,4,()=>card.classList.add('melt'));
    clear();busy=false;done()};
  cv.onpointerdown=async e=>{if(!D.card.frozen||busy)return;const r=cv.getBoundingClientRect();cv.setPointerCapture(e.pointerId);last=[(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height];if(!on){if(!await paint())return;}card.classList.add('rub')};
  cv.onpointermove=e=>{if(!last||!on||busy)return;const r=cv.getBoundingClientRect(),p=[(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height];x.globalCompositeOperation='destination-out';const R=W*.085,k=Math.ceil(Math.hypot((p[0]-last[0])*W,(p[1]-last[1])*H)/(R*.3))||1;for(let i=1;i<=k;i++){const X=mix(last[0],p[0],i/k)*W,Y=mix(last[1],p[1],i/k)*H,g=x.createRadialGradient(X,Y,R*.35,X,Y,R);g.addColorStop(0,'rgba(0,0,0,.9)');g.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=g;x.fillRect(X-R,Y-R,2*R,2*R)}x.globalCompositeOperation='source-over';last=p;if(++n%10===0){buzz(4);if(left()<.55)smash()}};
  cv.onpointerup=cv.onpointercancel=()=>{last=null};
  return{smash,reset(){clear();card.classList.remove('rub','melt')},busy:()=>busy}}

/* the frozen pay track breaks when the payment lands */
async function crack(el){if(!el||calm.matches)return;try{await frost.decode()}catch{return}const c=document.createElement('canvas');c.className='crk';const d=Math.min(2,devicePixelRatio||1);c.width=el.clientWidth*d;c.height=el.clientHeight*d;const x=c.getContext('2d'),h=c.width*frost.naturalHeight/frost.naturalWidth;x.drawImage(frost,0,(c.height-h)/2,c.width,h);el.append(c);$('.t',el).textContent='Paid';el.classList.add('thaw');await shatter(c,x,c.width,c.height,11,2);c.remove()}
/* page changes: shared pieces glide, the rest slides */
function go(draw,back){if(calm.matches||!document.startViewTransition)return draw(false);document.documentElement.dataset.nav=back?'back':'fwd';const tagR=on=>{const e=$('#ride');if(e){const q=e.getBoundingClientRect();e.style.viewTransitionName=on&&q.bottom>80&&q.top<innerHeight?'hcard':''}};tagR(true);const v=document.startViewTransition(()=>{draw(true);frame();tagR(true)});v.ready.catch(()=>{});v.finished.catch(()=>{}).then(()=>tagR(false))}
return{c3,fly,crack,coin,fold,chart,ice,go,buzz,wait,start(i){tab=i;if(!i)$('.peak')?.append(sn);setSnow(!i);edge();light();cur=null;kick()}}})();
