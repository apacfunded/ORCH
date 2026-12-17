// Shared chrome + helpers
(function(){
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const C=window.CapConfig,reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const U=window.Cap={$,$$,reduce,
  toast(m){const t=$('#toast');if(!t)return;t.textContent=m;t.classList.add('show');clearTimeout(t._t);t._t=setTimeout(()=>t.classList.remove('show'),2600)},
  usd(v,d){if(v==null||isNaN(v))return'—';const a=Math.abs(v);if(d==null){if(a>=1e12)return'$'+(v/1e12).toFixed(2)+'T';if(a>=1e9)return'$'+(v/1e9).toFixed(a>=1e11?0:2)+'B';if(a>=1e6)return'$'+(v/1e6).toFixed(2)+'M';if(a>=1e4)return'$'+(v/1e3).toFixed(1)+'K';d=a>=100?0:2}return'$'+v.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d})},
  num(v){const a=Math.abs(v);return a>=1e6?(v/1e6).toFixed(2)+'M':a>=1e4?(v/1e3).toFixed(1)+'K':Math.round(v).toLocaleString('en-US')},
  price(p){if(!p)return'—';if(p>=1)return'$'+p.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});if(p>=0.01)return'$'+p.toFixed(4);const e=Math.floor(-Math.log10(p));return'$'+p.toFixed(e+3)},
  pct(v){return`<span class="${v>=0?'up':'down'}">${v>=0?'+':''}${v.toFixed(2)}%</span>`},
  ago(t){const s=(Date.now()-t)/1e3;return s<60?Math.max(1,Math.floor(s))+'s':s<3600?Math.floor(s/60)+'m':s<86400?Math.floor(s/3600)+'h':Math.floor(s/86400)+'d'},
  short:a=>a.slice(0,4)+'…'+a.slice(-4),
  icon(c,s=28){const h=c.hue,h2=(h+40)%360,t=c.ticker.replace(/x$/,'');return`<span class="ti ${c.kind==='stock'?'sq':''}" style="--s:${s}px;--a:hsl(${h} 78% 66%);--b:hsl(${h2} 62% 44%)">${t.slice(0,t.length>3?2:1)}</span>`},
  spark(arr,w=58,h=22,col){const mn=Math.min(...arr),mx=Math.max(...arr),r=mx-mn||1;col=col||(arr[arr.length-1]>=arr[0]?'#2fd38a':'#ff5468');return`<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><polyline fill="none" stroke="${col}" stroke-width="1.4" points="${arr.map((v,i)=>`${(i/(arr.length-1)*w).toFixed(1)},${(h-2-(v-mn)/r*(h-4)).toFixed(1)}`).join(' ')}"/></svg>`},
  copy(t){navigator.clipboard&&navigator.clipboard.writeText(t).then(()=>U.toast('Copied'),()=>U.toast('Copy failed'))}
};
// header
const top=$('header.top');if(top){const f=()=>top.classList.toggle('scrolled',scrollY>8);addEventListener('scroll',f,{passive:true});f()}
const bg=$('.burger'),mm=$('#mmenu');
if(bg)bg.onclick=()=>{const o=bg.getAttribute('aria-expanded')!=='true';bg.setAttribute('aria-expanded',o);mm.classList.toggle('open',o);document.documentElement.style.overflow=o?'hidden':''};
// header offset for sticky stage (strip pushes header only before scroll)
// CA + X
const caT=$('#caText'),caB=$('#caCopy');
$$('[data-cptl-buy]').forEach(a=>{if(C.TOKEN_CA){a.href='https://pump.fun/coin/'+C.TOKEN_CA;a.target='_blank';a.rel='noopener';a.hidden=false}});
if(caT){if(C.TOKEN_CA)caT.textContent='$CPTL · '+C.TOKEN_CA;caB.onclick=()=>C.TOKEN_CA?U.copy(C.TOKEN_CA):U.toast('Contract address is published at launch.')}
$$('[data-x]').forEach(a=>{if(C.X_HANDLE)a.href='https://x.com/'+C.X_HANDLE;else a.addEventListener('click',e=>{e.preventDefault();U.toast('X account is announced at launch.')})});
if(!C.DEMO_DATA)$$('.demo').forEach(e=>e.remove());
// live stats in strip / anywhere [data-s]
function paint(s){$$('[data-s]').forEach(el=>{const k=el.dataset.s,v=s[k];if(v==null)return;el.textContent=['markets','funded','trades24'].includes(k)?U.num(v):U.usd(v)})}
if(window.CapAPI&&$('[data-s]')){CapAPI.getPlatformStats().then(paint);CapAPI.subscribe('stats',paint)}
// reveal + footer wordmark
const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}}),{threshold:.12});
$$('.rv,.wordmark').forEach(el=>io.observe(el));
// count up
const cio=new IntersectionObserver(es=>es.forEach(e=>{if(!e.isIntersecting)return;cio.unobserve(e.target);const el=e.target,to=+el.dataset.count,dec=+(el.dataset.dec||0),pre=el.dataset.pre||'',suf=el.dataset.suf||'';const t0=performance.now(),dur=reduce?0:1500;(function f(t){const k=dur?Math.min(1,(t-t0)/dur):1,v=to*(1-Math.pow(1-k,3));el.textContent=pre+v.toLocaleString('en-US',{minimumFractionDigits:dec,maximumFractionDigits:dec})+suf;if(k<1)requestAnimationFrame(f)})(t0)}),{threshold:.4});
$$('[data-count]').forEach(el=>cio.observe(el));
// faq accordions
$$('.q button').forEach(b=>b.onclick=()=>b.setAttribute('aria-expanded',b.getAttribute('aria-expanded')!=='true'));
// smooth scroll on marketing pages
if(window.Lenis&&document.body.dataset.smooth&&!reduce){const l=new Lenis({lerp:.11});U.lenis=l;(function raf(t){l.raf(t);requestAnimationFrame(raf)})(0)}
})();
