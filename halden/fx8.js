'use strict';
/* Motion for Halden. Everything here is decoration: the app works the same without it. */
const FX=(()=>{
const calm=matchMedia('(prefers-reduced-motion:reduce)'),wait=ms=>new Promise(r=>setTimeout(r,ms)),cl=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),mix=(a,b,t)=>a+(b-a)*t,sm=t=>t*t*(3-2*t);
const buzz=p=>{try{navigator.vibrate?.(p)}catch{}};
const out='cubic-bezier(.22,.8,.24,1)';

/* the building on the overview page: real geometry, redrawn as you scroll or move the pointer */
let tab=0,by=null,bx=0,sun=-.75,t0=0;
function build(now){const c=$('.peak canvas');if(!c||typeof TEMPLE==='undefined')return false;const w=c.clientWidth,h=c.clientHeight,d=Math.min(2,devicePixelRatio||1);if(scrollY>h&&by!==null)return false;
  if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d);by=null}
  if(!t0)t0=now;const intro=calm.matches?1:1-Math.pow(1-cl((now-t0)/1500),3),ty=cl(scrollY/h),tx=calm.matches?0:px,ts=-.75+(calm.matches?0:px*.9)-ty*1.1;
  const old=by,ox=bx,os=sun;if(by===null){by=ty;bx=tx;sun=ts}else{by+=(ty-by)*.14;bx+=(tx-bx)*.07;sun+=(ts-sun)*.07}
  const g=c.getContext('2d'),m=w<=820;g.setTransform(d,0,0,d,0,0);g.fillStyle='#124a39';g.fillRect(0,0,w,h);
  TEMPLE.draw(g,w,h,{cam:[4.2+bx*1.6+(1-intro)*2.5,-1.6+by*7-(1-intro)*3.5,-11-by*2],at:[-3.9,8.4+by*1.5,0],fov:m?66:50,cx:m?.6:.7,cy:m?.72:.54,sun:sun-(1-intro)*1.3});
  return intro<1||old===null||Math.abs(by-old)>.0004||Math.abs(bx-ox)>.0006||Math.abs(sun-os)>.0006}
const light=()=>document.documentElement.classList.toggle('atop',scrollY<24);
/* the card that rides down the overview page */
const c3=()=>`<div id="ride" class="c3" aria-hidden="true">${[1,2,3,4,5,6].map(i=>`<u style="transform:translateZ(${-i}px)"></u>`).join('')}<div class="f"><img src="assets/card.png" alt=""><div class="gl"></div><span class="nm">Halden</span><span class="no">•••• 0000</span></div><div class="f bk"><s></s></div></div>`;
const POSE=[{x:14,y:-26,z:-5},{x:44,y:360,z:-13},{x:0,y:720,z:0}];
let raf=0,fl0=0,cur=null,px=0,py=0;
function measure(){const pg=$('.pg'),o=pg.getBoundingClientRect();return $$('[data-slot]').map(s=>{const r=s.getBoundingClientRect();return{x:r.left-o.left+r.width/2,y:r.top-o.top+r.height/2,w:r.width,at:r.top+scrollY+r.height/2-innerHeight/2+(s.dataset.slot==='1'?Math.min(120,innerHeight*.13):0)}})}
function frame(now=performance.now()){raf=0;const more=build(now);if(more)raf=requestAnimationFrame(frame);const el=$('#ride');if(!el){cur=null;return}
  const S=measure();if(S.length<3)return;const at0=Math.max(0,S[0].at),raw=scrollY<S[1].at?cl((scrollY-at0)/Math.max(1,S[1].at-at0)):1+cl((scrollY-S[1].at)/Math.max(1,S[2].at-S[1].at));
  if(cur==null||calm.matches)cur=raw;else{const n=performance.now();cur+=(raw-cur)*(1-Math.exp(-Math.min(120,n-fl0||16)/95));fl0=n}if(Math.abs(raw-cur)<.0006)cur=raw;
  const i=cur>=1?1:0,t=sm(cl((cur-i-.1)/.8)),A=S[i],B=S[i+1],a=POSE[i],b=POSE[i+1];
  let x=mix(A.x,B.x,t),y=mix(A.y,B.y,t);if(i&&innerWidth<=820)x+=Math.sin(Math.PI*t)*innerWidth*1.05;
  const lift=1+Math.sin(Math.PI*t)*.1,base=S[0].w,s=mix(A.w,B.w,t)/base*lift,hold=1-cl(cur*5);
  let ry=mix(a.y,b.y,t)+px*22*hold,rx=mix(a.x,b.x,t)-py*16*hold;if(calm.matches)ry=0;
  el.style.width=base+'px';el.style.transform=`translate3d(${x-base/2}px,${y-base/1.594/2}px,0) perspective(1300px) scale(${s}) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${mix(a.z,b.z,t)}deg)`;
  el.style.opacity=1;el.style.setProperty('--gx',50+Math.sin(ry*Math.PI/180)*70+'%');el.style.setProperty('--gy',30-rx+'%');
  const T=$('.term'),ok=cur>.86&&cur<1.2;if(T&&T.classList.contains('ok')!==ok){T.classList.toggle('ok',ok);if(ok)buzz(12)}
  if(cur!==raw&&!raf)raf=requestAnimationFrame(frame)}
const kick=()=>{if(!raf)raf=requestAnimationFrame(frame)};
addEventListener('scroll',()=>{light();kick()},{passive:true});addEventListener('resize',()=>{light();kick()});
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

/* the card's doors are drawn in CSS; this only tells the page when they open */
function ice(card,done){return{smash(){buzz([10,40,20]);done()},reset(){},busy:()=>false}}
/* page changes: shared pieces glide, the rest slides */
function go(draw,back){if(calm.matches||!document.startViewTransition)return draw(false);document.documentElement.dataset.nav=back?'back':'fwd';const tagR=on=>{const e=$('#ride');if(e){const q=e.getBoundingClientRect();e.style.viewTransitionName=on&&q.bottom>80&&q.top<innerHeight?'hcard':''}};tagR(true);const v=document.startViewTransition(()=>{draw(true);frame();tagR(true)});v.ready.catch(()=>{});v.finished.catch(()=>{}).then(()=>tagR(false))}
return{c3,fly,coin,fold,chart,ice,go,buzz,wait,start(i){tab=i;by=null;t0=t0&&!i&&t0>1?t0:0;document.documentElement.classList.toggle('dark',!i);light();cur=null;kick()}}})();
