(()=>{'use strict';
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const RM=matchMedia('(prefers-reduced-motion:reduce)').matches;
const LG={nfl:['NFL','football/nfl','var(--org)','#ff7a3a',[]],nba:['NBA','basketball/nba','var(--pnk)','#ff9fd0',[0,1,2,3]],nhl:['NHL','hockey/nhl','var(--sky)','#8ad0ff',[1,2]],cfb:['College football','football/college-football','var(--vio)','#b7a4ff',[]],epl:['Premier League','soccer/eng.1','var(--grn)','#3bd68b',[]],liga:['La Liga','soccer/esp.1','var(--grn)','#3bd68b',[]]};
const API='https://site.api.espn.com/apis/site/v2/sports/';
const DS='https://dd.dexscreener.com/ds-data/tokens/';
const CO={SOL:['Solana'],BTC:['Bitcoin'],ETH:['Ethereum'],DOGE:['Dogecoin'],XRP:['XRP'],WIF:['dogwifhat',DS+'solana/EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm.png'],BONK:['Bonk',DS+'solana/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263.png'],FARTCOIN:['Fartcoin',DS+'solana/9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump.png'],PENGU:['Pudgy Penguins',DS+'solana/2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv.png'],PEPE:['Pepe',DS+'ethereum/0x6982508145454ce325ddbe47a25d4ec3d2311933.png'],TRUMP:['Official Trump',DS+'solana/6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN.png'],HYPE:['Hyperliquid']};
// Chance that a coin touches each target, before the 5% edge. Targets are placed to match.
const RUNG=[[.6,.5485],[.93,.3524],[1.44,.1499]],EDGE=.95,HRS={1:'1 hour',6:'6 hours',24:'24 hours'},MAXL=10;
/* state */
let S={bal:10,tk:[],slip:[],fmt:'us',n:1,w:'',mk:[],ps:[],jar:4,log:[]};
try{S={...S,...JSON.parse(localStorage.getItem('cashed:v1')||'{}')}}catch(e){}
const save=()=>{try{localStorage.setItem('cashed:v1',JSON.stringify(S))}catch(e){}};
let games=[],coins={},feed='load',cfeed='load',lgF='all',hr=6,view='';
/* money and odds */
const dec=a=>a>0?1+a/100:1+100/-a;
const pa=s=>{if(s==null)return null;s=String(s).trim();if(/^even$/i.test(s))return 100;const n=+s.replace('+','');return isFinite(n)&&Math.abs(n)>=100?n:null};
const us=d=>d>=2?'+'+Math.round((d-1)*100):'-'+Math.round(100/(d-1));
const x=d=>(d>=1000?Math.round(d).toLocaleString():d>=100?d.toFixed(0):d.toFixed(2))+'x';
const od=d=>S.fmt==='us'?us(d):x(d);
const sol=n=>(n>=1000?Math.round(n).toLocaleString():(+n.toFixed(3)).toString());
const px=p=>'$'+(p>=1000?p.toLocaleString(undefined,{maximumFractionDigits:0}):p>=1?p.toFixed(2):p.toPrecision(4).replace(/e-(\d+)/,'')&&p.toFixed(Math.min(10,3-Math.floor(Math.log10(p)))));
const usd=n=>coins.SOL?.p?' (about $'+(n*coins.SOL.p).toLocaleString(undefined,{maximumFractionDigits:n*coins.SOL.p<100?2:0})+')':'';
const tot=l=>l.reduce((a,b)=>a*(b.st==='void'?1:b.d),1);
const clk=d=>new Date(d).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
const day=d=>{const a=new Date(d),t=new Date();const k=Math.round((new Date(a).setHours(0,0,0,0)-new Date(t).setHours(0,0,0,0))/864e5);return k===0?'Today':k===1?'Tomorrow':a.toLocaleDateString([],{weekday:'long',month:'short',day:'numeric'})};
const etd=d=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York'}).format(new Date(d)).replace(/-/g,'');
/* feeds */
const get=async u=>{const c=new AbortController(),t=setTimeout(()=>c.abort(),12000);try{const r=await fetch(u,{signal:c.signal});if(!r.ok)throw Error(r.status);return await r.json()}finally{clearTimeout(t)}};
const hex=c=>/^[0-9a-f]{6}$/i.test(c||'')?c:'3c3744';
const dark=c=>{c=hex(c);const [r,g,b]=[0,2,4].map(i=>parseInt(c.substr(i,2),16));return r*.299+g*.587+b*.114>150?'3c3744':c};
function parse(lg,e){try{const c=e.competitions[0],o=c.odds&&c.odds[0];if(!o||e.status.type.state!=='pre'||new Date(e.date)<Date.now())return null;
 const T=h=>{const q=c.competitors.find(z=>z.homeAway===h).team;return{n:q.shortDisplayName||q.displayName,a:q.abbreviation||'',c:dark(q.color)}};
 const cl=(m,s)=>o[m]?.[s]?.close||{};const M=[];const add=(m,s,am,ln)=>{if(am!=null&&(ln==null||isFinite(ln)))M.push({m,s,d:dec(am),ln})};
 for(const s of['away','home']){const p=cl('pointSpread',s);if(p.line!=null)add('sp',s,pa(p.odds),+String(p.line).replace(/^(pk|even)$/i,'0'));add('ml',s,pa(cl('moneyline',s).odds??o[s+'TeamOdds']?.moneyLine))}
 for(const s of['over','under']){const p=cl('total',s);if(p.line!=null)add('to',s,pa(p.odds),+String(p.line).replace(/[ou]/i,''))}
 if(/soccer/.test(LG[lg][1]))add('ml','draw',pa(cl('moneyline','draw').odds??o.drawOdds?.moneyLine));
 const im={};M.forEach(o=>im[o.m]=(im[o.m]||0)+1/o.d);M.forEach(o=>o.p=im[o.m]>1?1/o.d/im[o.m]:1/o.d);
 return M.length?{lg,id:String(e.id),date:e.date,away:T('away'),home:T('home'),M}:null}catch(_){return null}}
async function loadGames(){const jobs=[];for(const lg in LG){const b=API+LG[lg][1]+'/scoreboard';if(lg!=='nba')jobs.push([lg,b]);for(const k of LG[lg][4])jobs.push([lg,b+'?dates='+etd(Date.now()+k*864e5)])}
 let ok=0;const m=new Map;await Promise.all(jobs.map(async([lg,u])=>{try{const j=await get(u);ok++;(j.events||[]).forEach(e=>{const g=parse(lg,e);if(g)m.set(lg+g.id,g)})}catch(e){}}));
 if(!ok){if(!games.length)feed='err';return paint()}
 games=[...m.values()].sort((a,b)=>new Date(a.date)-new Date(b.date)||a.id-b.id);feed='ok';syncSlip();paint()}
async function loadCoins(){let ok=0;await Promise.all(Object.keys(CO).map(async s=>{try{const j=await get('https://api.exchange.coinbase.com/products/'+s+'-USD/candles?granularity=3600');if(j.length<48)return;const c=j.map(r=>r[4]);let v=0,n=0;for(let i=0;i<Math.min(167,c.length-1);i++){v+=Math.log(c[i]/c[i+1])**2;n++}
 coins[s]={p:c[0],v:Math.sqrt(v/n),h:c.slice(0,24).reverse(),ch:c[0]/c[24]-1};ok++}catch(e){}}));cfeed=ok?'ok':Object.keys(coins).length?'ok':'err';syncSlip();paint()}
const target=l=>{const c=coins[l.sym];return c?c.p*Math.exp((l.dir==='up'?1:-1)*c.v*Math.sqrt(l.hr)*RUNG[l.r][0]):null};
/* legs */
const key=l=>l.k==='c'?['c',l.sym,l.dir,l.r,l.hr].join('.'):[l.lg,l.id,l.m,l.s].join('.');
const sg=n=>n>0?'+'+n:n===0?'PK':String(n);
function gLeg(g,o){const t=o.s==='home'?g.home:o.s==='away'?g.away:null;return{k:'g',lg:g.lg,id:g.id,date:g.date,m:o.m,s:o.s,ln:o.ln,d:o.d,p:o.p,pick:o.m==='to'?(o.s==='over'?'Over ':'Under ')+o.ln:o.m==='sp'?t.n+' '+sg(o.ln):t?t.n+' to win':'Draw',match:g.away.n+' at '+g.home.n}}
const cLeg=(sym,dir,r,h)=>({k:'c',sym,dir,r,hr:h,d:EDGE/RUNG[r][1]});
const fromKey=k=>{const p=k.split('.');if(p[0]==='c')return CO[p[1]]&&RUNG[p[3]]&&HRS[p[4]]&&/^(up|down)$/.test(p[2])?cLeg(p[1],p[2],+p[3],+p[4]):null;const g=games.find(g=>g.lg===p[0]&&g.id===p[1]);const o=g?.M.find(o=>o.m===p[2]&&o.s===p[3]);return o?gLeg(g,o):null};
const same=(a,b)=>a.k===b.k&&(a.k==='c'?a.sym===b.sym:a.id===b.id);
function toggle(k){const l=fromKey(k);if(!l)return toast('That line just moved. Pick again.');const i=S.slip.findIndex(q=>key(q)===k);
 if(i>=0)S.slip.splice(i,1);else{const j=S.slip.findIndex(q=>same(q,l));if(j>=0)S.slip[j]=l;else if(S.slip.length>=MAXL)return toast('A ticket holds '+MAXL+' legs. Remove one to add this.');else S.slip.push(l)}
 save();slip(i<0);marks()}
function syncSlip(){const b=S.slip.length;S.slip=S.slip.filter(l=>l.k==='c'||new Date(l.date)>Date.now()).map(l=>l.k==='c'?l:(feed==='ok'&&fromKey(key(l)))||l);if(S.slip.length<b)toast('A game started, so its leg came off your ticket.');save()}
const txt=l=>{if(l.k==='c'){const t=l.t||target(l);return{a:'Coin · '+(l.end?(l.st?'':'until '+clk(l.end)):HRS[l.hr]),b:l.sym+' touches '+(t?px(t):'target'),c:l.end?'from '+px(l.p0):(l.dir==='up'?'Up':'Down')+(t?' '+Math.abs((t/coins[l.sym].p-1)*100).toFixed(1)+'% from '+px(coins[l.sym].p):'')}}
 return{a:LG[l.lg][0]+' · '+(l.live||day(l.date)+' '+clk(l.date)),b:l.pick,c:l.match+(l.sc?' '+l.sc:'')}};
const col=l=>l.k==='c'?'var(--yel)':LG[l.lg][2];
const stw={hit:'Hit',miss:'Missed',void:'Void'};
const legH=(l,end,last)=>{const t=txt(l);return`<div class="leg ${l.st||''} ${last?'last':''}" style="--c:${col(l)}"><span><small>${esc(t.a)}${l.st?' · '+stw[l.st]:''}</small><b>${esc(t.b)}</b><small>${esc(t.c)}</small></span><span class="o num">${od(l.d)}</span>${end||'<span class="c"></span>'}</div>`};
/* live price of a parlay: the chance that every leg lands, updated from scores, lines and coin ticks */
const N=z=>{const t=1/(1+.2316419*Math.abs(z)),q=.39894228*Math.exp(-z*z/2)*t*(.31938153+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));return z>0?1-q:q};
const Ni=p=>{let a=-6,b=6;for(let i=0;i<40;i++){const m=(a+b)/2;N(m)<p?a=m:b=m}return(a+b)/2};
const SD={nfl:[13.5,13.5],cfb:[15.5,16],nba:[12.5,18],nhl:[2.3,2.3],epl:[1.65,1.65],liga:[1.65,1.65]};
const clampP=p=>Math.max(.002,Math.min(.998,p));
function prob(l){if(l.st)return l.st==='miss'?0:1;
 if(l.k==='c'){const c=coins[l.sym];if(!l.end)return RUNG[l.r][1];if(!c)return l.lp||RUNG[l.r][1];const T=(l.end-Date.now())/36e5;if(l.dir==='up'?c.p>=l.t:c.p<=l.t)return .998;if(T<=0)return .002;return l.lp=clampP(2*(1-N(Math.abs(Math.log(l.t/c.p))/(c.v*Math.sqrt(T)))))}
 const so=/soccer/.test(LG[l.lg][1]),sd=SD[l.lg][l.m==='to'?1:0],sn=l.s==='under'?-1:1;
 const c0=(m,s,ln)=>m==='to'?(s==='under'?ln:-ln):m==='sp'?ln:so?-.5:0;let p0=l.p||1/l.d;
 if(l.f==null){const g=games.find(g=>g.lg===l.lg&&g.id===l.id),o=g?.M.find(o=>o.m===l.m&&o.s===l.s);if(o){if(o.ln===l.ln||l.m==='ml')return clampP(o.p);const mu=Ni(o.p)*sd-c0(l.m,l.s,o.ln);return clampP(N((c0(l.m,l.s,l.ln)+mu)/sd))}return clampP(p0)}
 const f=Math.max(.004,l.f),w=sd*Math.sqrt(f);
 if(l.s==='draw'){const D=l.h-l.a,q=(e,v)=>N((.5-e)/v)-N((-.5-e)/v);return clampP(q(D,w)*(f>.5?p0/q(0,sd):1))}
 const mu=Ni(p0)*sd-c0(l.m,l.s,l.ln),cur=l.m==='to'?sn*(l.a+l.h-l.ln):(l.s==='home'?l.h-l.a:l.a-l.h)+c0(l.m,l.s,l.ln);return clampP(N((cur+mu*f)/w))}
const price=L=>L.reduce((a,l)=>a*prob(l),1);
const FEE=.02,ask=p=>Math.min(.999,p*(1+FEE)+.001),bid=p=>Math.max(0,p*(1-FEE)-.001);
const worth=t=>t.stake*tot(t.legs)*bid(price(t.legs));
/* markets */
const hist={};let lpm='add',sel=0,side='yes',mode='buy',amt='0.5',tErr='';
const fix=L=>{const now=Date.now();return L.map(l=>l.k==='c'?{...l,t:target(l),p0:coins[l.sym].p,start:now,end:now+l.hr*36e5,cur:now}:{...l})};
const addMk=(name,L,mine)=>{const m={id:'m'+S.n++,name,legs:fix(L),at:Date.now(),mine:mine?1:0,st:'open'};m.p0=price(m.legs);S.mk.unshift(m);return m};
function seedMk(){if(feed!=='ok'||cfeed!=='ok')return;S.mk=S.mk.filter(m=>m.st==='open'||S.ps.some(q=>q.mk===m.id&&!q.done));
 const has=n=>S.mk.some(m=>m.name===n&&m.st==='open'&&!m.legs.some(l=>l.st==='miss')),G=games.filter(g=>new Date(g.date)>Date.now()+3e5);
 const best=(g,m,hi)=>g.M.filter(o=>o.m===m&&o.s!=='draw').sort((a,b)=>hi?b.d-a.d:a.d-b.d)[0],C=(s,d,r,h)=>coins[s]?cLeg(s,d,r,h):null;
 const mk=(n,L)=>{L=L.filter(Boolean);if(L.length>1&&!has(n)){addMk(n,L);S.mk.push(S.mk.shift())}};
 const by=k=>G.filter(g=>g.lg===k),leg=(g,m,hi)=>{const o=g&&best(g,m,hi);return o?gLeg(g,o):null},ov=g=>{const o=g?.M.find(o=>o.s==='over');return o?gLeg(g,o):null};
 mk('Quick coins',[C('SOL','up',0,1),C('DOGE','up',0,1)]);
 mk('Coin run',[C('SOL','up',0,6),C('WIF','up',0,6)]);
 mk('Chalk and Solana',[leg(by('nfl')[0],'ml'),leg(by('nfl')[1],'ml'),C('SOL','up',0,24)]);
 mk('Hoops and dogs',[leg(by('nba')[0],'ml'),leg(by('nba')[1],'ml'),C('DOGE','up',0,24)]);
 mk('On ice',[leg(by('nhl')[0],'ml',1),ov(by('nhl')[1]),C('BTC','up',0,24)]);
 mk('Saturday overs',[ov(by('cfb')[0]),ov(by('cfb')[1]),C('ETH','up',0,24)]);
 mk('Three favorites',[...G].map(g=>leg(g,'ml')).filter(l=>l&&l.d>1.2).sort((a,b)=>a.d-b.d).slice(0,3));
 mk('Matchday',[leg(by('epl')[0],'ml'),leg(by('epl')[1],'ml')]);
 mk('Memes bleed',[C('BONK','down',0,24),C('FARTCOIN','down',0,24)]);feedPools();save()}
/* pools: each parlay has its own. Depositors are the house. Half of a dead pool's profit rolls to the live ones. */
const SEED=40,ROLL=.5;
const PL=m=>{if(!m.P){m.P={cash:SEED,sh:SEED,my:0,myc:0,base:SEED,yes:0,no:0,cc:0,boost:0,vol:0};for(const q of S.ps)if(q.mk===m.id&&!q.done){m.P[q.side]+=q.sh;m.P.cash+=q.cost}}return m.P};
const nav=m=>{const P=PL(m),p=price(m.legs);return Math.max(0,P.cash-P.yes*p-P.no*(1-p))};
const spare=(P,c=0,y=0,n=0)=>P.cash+c-Math.max(P.yes+y,P.no+n);
const maxBuy=(m,s)=>{const P=PL(m),a=ask(sp(m,s));return Math.max(0,Math.floor((P.cash-P[s])/(1/a-1)*990)/1000)};
const myLp=m=>{const P=PL(m);return P.my?P.my/P.sh*nav(m):0};
const bonus=m=>{const P=PL(m);return P.boost?Math.min(1,P.boost/Math.max(P.yes,1)):0};
const feedPools=()=>{const O=openM();if(!O.length||S.jar<.001)return;const e=S.jar/O.length;O.forEach(m=>PL(m).boost+=e);S.jar=0};
function closeMk(m,miss){const P=PL(m),v=!miss&&m.legs.every(l=>l.st==='void');m.st=miss?'dead':v?'void':'cashed';const b=m.st==='cashed'?bonus(m):0;let mine=0;
 for(const q of S.ps.filter(q=>q.mk===m.id&&!q.done)){mine+=v?q.cost:(q.side==='yes')===!miss?q.sh*(1+(q.side==='yes'?b:0)):0;q.done=1}
 P.cash-=v?P.cc+S.ps.filter(q=>q.mk===m.id).reduce((a,q)=>a+q.cost,0):miss?P.no:P.yes;P.cash=Math.max(0,P.cash);P.boost-=b*P.yes;
 let roll=0;if(miss){roll=Math.max(0,P.cash-P.base)*ROLL;P.cash-=roll}
 const lp=P.my/P.sh*P.cash,tot=mine+lp,send=roll+Math.max(0,P.boost);S.jar+=send;P.boost=0;S.bal=+(S.bal+tot).toFixed(3);
 S.log.unshift({n:m.name,st:m.st,v:send,b:b*P.yes});S.log=S.log.slice(0,4);
 if(mine||P.my||S.ps.some(q=>q.mk===m.id))toast(m.name+(miss?' died. ':v?' was voided. ':' cashed. ')+(tot>.001?'You got '+sol(tot)+' SOL.':'Your shares paid nothing.'));P.my=0}
/* practice crowd: simulated orders so the pools have something to earn from */
function crowd(){const O=openM().filter(m=>!m.legs.some(l=>l.st==='miss'));if(!O.length||feed!=='ok')return;for(let i=0;i<2;i++){const m=O[Math.random()*O.length|0],P=PL(m),s=Math.random()<.55?'yes':'no',q=sp(m,s);if(q<.03||q>.97)continue;const own=P[s]-S.ps.filter(z=>z.mk===m.id&&z.side===s&&!z.done).reduce((a,z)=>a+z.sh,0);
 if(Math.random()<.4&&own>.2){const n=own*(.1+Math.random()*.3),g=n*bid(q);if(spare(P,-g,s==='yes'?-n:0,s==='no'?-n:0)<0)continue;P.cash-=g;P[s]-=n;P.cc=Math.max(0,P.cc-g);P.vol+=g}
 else{const v=.05+Math.random()**2*.9,n=v/ask(q);if(P[s]+n>P.cash*.6)continue;P.cash+=v;P[s]+=n;P.cc+=v;P.vol+=v;const t=$('[data-tank="mk"]');if(t&&m.id===sel)splash(t,v)}}}
const pos=(m,s)=>S.ps.find(q=>q.mk===m.id&&q.side===s&&!q.done);
const sp=(m,s)=>{const p=price(m.legs);return s==='yes'?p:1-p};
const dv=d=>Math.abs(d)<.0005?['0.000','fl']:[(d>0?'+':'')+d.toFixed(3),d<0?'dn':'up'];
const p3=n=>n.toFixed(3),pc=p=>p>.995?'over 99%':p<.01?'under 1%':Math.round(p*100)+'%';
const bars=L=>`<span class="bars" aria-hidden="true">${L.map(l=>`<i style="background:${col(l)}" class="${l.st||''}"></i>`).join('')}</span>`;
const mRow=(m,a)=>{const p=price(m.legs),d=p-m.p0;return`<button class="mk" data-mk="${m.id}" ${a?`aria-pressed="${m.id===sel}"`:''}>${bars(m.legs)}<span class="mn"><b>${esc(m.name)}</b><small>${esc(m.legs.map(l=>l.k==='c'?l.sym+' '+px(l.t):l.pick).join(', '))}</small></span><span class="mp num"><b data-p="${m.id}">${p3(p)}</b><small data-d="${m.id}" class="${dv(d)[1]}">${dv(d)[0]}</small></span><span class="bn num" data-b="${m.id}">${bnT(m)}</span></button>`};
const bnT=m=>PL(m).boost>.005?'+'+sol(+PL(m).boost.toFixed(2))+' SOL dead money':'';
const openM=()=>S.mk.filter(m=>m.st==='open');
function trade(){const M=openM();if(!M.find(m=>m.id===sel))sel=M[0]?.id;
 $('#main').innerHTML=`<div class="wrap pg"><h1 class="wide">Trade</h1><p class="lead2">Every parlay has a price between 0 and 1. A share pays 1 SOL if all legs land. Buy it, bet against it, or put SOL in its pool and be the house.</p><div class="dead"><b>Dead parlays feed the live ones.</b><span class="num" id="dm"></span></div>${M.length?`<div class="trd"><div class="ml" id="ml">${M.map(m=>mRow(m,1)).join('')}</div><div id="md"></div></div>`:feed==='err'?errB('Games','rg'):'<div class="sk"></div>'.repeat(6)}</div>`;if(M.length)market()}
function market(){const m=S.mk.find(m=>m.id===sel),el=$('#md');if(!m||!el)return;const n=m.name;
 el.innerHTML=`<div class="mh"><div><h2>${esc(n)}</h2><div class="mprice num"><b data-p="${m.id}"></b><span>SOL a share</span></div></div><button class="lnk" data-mlink="${m.id}">Copy tail link</button></div><div class="chart"><canvas id="ch1" role="img" aria-label="Live price of this parlay"></canvas><span class="fine">Live since you opened it</span></div>
 <div class="pool"><canvas data-tank="mk" aria-hidden="true"></canvas><div class="pst num"><div><b id="pz"></b><span><i style="background:var(--sky)"></i>in the pool</span></div><div><b id="pd"></b><span><i style="background:var(--pnk)"></i>dead money</span></div><div><b id="pv"></b><span>traded</span></div><p id="pb"></p></div></div>
 <div class="mbody"><div class="tk" id="mlegs"></div><form class="ordr" id="ord"><div class="segc w" role="group" aria-label="Buy or sell">${[['buy','Buy'],['sell','Sell'],['pool','Pool']].map(([q,t])=>`<button type="button" data-mode="${q}" aria-pressed="${q===mode}">${t}</button>`).join('')}</div>${mode==='pool'?`<div class="sides" role="group" aria-label="Pool action">${[['add','Add SOL','Be the house'],['out','Take out',sol(myLp(m))+' SOL in']].map(([q,t,u])=>`<button type="button" class="sd pl" data-lp="${q}" aria-pressed="${q===lpm}"><b>${t}</b><span class="num">${u}</span></button>`).join('')}</div>`:`<div class="sides" role="group" aria-label="Side">${[['yes','It cashes'],['no','It dies']].map(([q,t])=>`<button type="button" class="sd ${q}" data-side="${q}" aria-pressed="${q===side}"><span>${t}</span><b class="num" data-sp="${q}"></b></button>`).join('')}</div>`}
 <label for="amt" id="amtl"></label><div class="inp"><input id="amt" inputmode="decimal" autocomplete="off" value="${esc(amt)}"><span id="amtu"></span></div><div class="qk" id="aq"></div><div id="est"></div><button class="btn k lg" id="go"></button><div class="err" role="alert" id="terr">${tErr}</div></form></div><div id="mypos"></div>`;quick();live()}
function quick(){const m=S.mk.find(m=>m.id===sel),q=m&&pos(m,side);if(mode==='pool'){const o=lpm==='out',v=o?myLp(m):0;$('#aq').innerHTML=(o?[.25,.5,.75,1].map(f=>[Math.floor(v*f*1000)/1000,f===1?'All':f*100+'%']):[['0.5','0.5'],['1','1'],['5','5'],[S.bal,'Max']]).map(([v,t])=>`<button type="button" data-aq="${v}">${t}</button>`).join('');$('#amtl').textContent=o?'Take out, practice SOL':'Add to the pool, practice SOL';$('#amtu').textContent='SOL';return}$('#aq').innerHTML=(mode==='buy'?[['0.1','0.1'],['0.5','0.5'],['1','1'],[String(Math.min(S.bal,maxBuy(m,side))),'Max']]:[[.25,'25%'],[.5,'50%'],[.75,'75%'],[1,'All']].map(([f,t])=>[String(q?Math.floor(q.sh*f*1000)/1000:0),t])).map(([v,t])=>`<button type="button" data-aq="${v}">${t}</button>`).join('');$('#amtl').textContent=mode==='buy'?'Spend, practice SOL':'Shares to sell'+(q?' (you have '+q.sh.toFixed(2)+')':'');$('#amtu').textContent=mode==='buy'?'SOL':'shares'}
function est(){const m=S.mk.find(m=>m.id===sel);if(!m||!$('#est'))return;const v=parseFloat(amt)||0,p=sp(m,side),w=side==='yes'?'every leg lands':'any leg misses';
 if(mode==='pool'){const P=PL(m),n=nav(m),o=lpm==='out';$('#est').innerHTML=`<div class="pay"><span>Your share after this</span><b class="num">${((o?Math.max(0,myLp(m)-v):myLp(m)+v)/Math.max(.001,o?n-v:n+v)*100).toFixed(1)}%</b></div><p class="fine">${o?'You get your share at its current value. SOL backing open bets stays until they close.':'You earn the fee on every trade. If the parlay dies you usually gain, and if it cashes you usually lose.'}</p>`;$('#go').textContent=o?'Take SOL out':'Add to pool';return}
 $('#est').innerHTML=mode==='buy'?`<div class="pay"><span>Shares</span><b class="num">${(v/ask(p)).toFixed(2)}</b></div><div class="pay"><span>Pays if ${w}</span><b class="num">${sol(v/ask(p))} SOL</b></div>${side==='yes'&&bonus(m)>.0005?`<div class="pay"><span>Plus dead money</span><b class="num">about ${sol(v/ask(p)*Math.min(1,PL(m).boost/Math.max(1,PL(m).yes+v/ask(p))))} SOL</b></div>`:''}`:`<div class="pay"><span>You get</span><b class="num">${sol(v*bid(p))} SOL</b></div>`;$('#go').textContent=mode==='buy'?(side==='yes'?'Buy the parlay':'Bet against it'):'Sell shares'}
function live(){const O=openM();for(const m of O){const p=price(m.legs),h=hist[m.id]??=[];if(!h.length||Date.now()-h[h.length-1][0]>900){h.push([Date.now(),p]);if(h.length>600)h.shift()}$$(`[data-p="${m.id}"]`).forEach(e=>{const t=p3(p);if(e.textContent!==t){if(e.textContent&&!RM)e.animate([{background:+t>+e.textContent?'#3bd68b':'#ffb0a6'},{background:'transparent'}],700);e.textContent=t}});$$(`[data-d="${m.id}"]`).forEach(e=>{const d=dv(p-m.p0);e.textContent=d[0];e.className=d[1]})}
 $$('[data-b]').forEach(e=>{const m=S.mk.find(m=>m.id===e.dataset.b);if(m)e.textContent=bnT(m)});
 if(view==='trade'){const dm=$('#dm');if(dm){const L=S.log[0];dm.textContent=sol(+O.reduce((a,m)=>a+PL(m).boost,0).toFixed(2))+' SOL is riding on '+O.length+' live parlays.'+(L?' Last to finish: '+L.n+(L.st==='dead'?' died and passed on '+sol(+L.v.toFixed(2))+' SOL.':L.st==='cashed'?' cashed'+(L.b>.005?' and paid out '+sol(+L.b.toFixed(2))+' SOL of dead money.':'.'):' was voided.'):'')}
 const m=S.mk.find(m=>m.id===sel);if(m&&$('#pz')){const P=PL(m);$('#pz').textContent=sol(+nav(m).toFixed(2))+' SOL';$('#pd').textContent=sol(+P.boost.toFixed(2))+' SOL';$('#pv').textContent=sol(+P.vol.toFixed(2))+' SOL';$('#pb').textContent=P.boost>.005?`If this cashes, each winning share gets about ${bonus(m).toFixed(2)} SOL extra. If it dies, the dead money moves on.`:'No dead money here yet. It arrives when another parlay dies.'}
 if(m&&$('#mlegs')){$('#mlegs').innerHTML=m.legs.map((l,i)=>legH(l,`<span class="pr num">${l.st?'':pc(prob(l))}</span>`,i===m.legs.length-1)).join('');$$('[data-sp]').forEach(e=>e.textContent=p3(mode==='buy'?ask(sp(m,e.dataset.sp)):bid(sp(m,e.dataset.sp))));est();chart(hist[m.id]||[]);
  const P=S.ps.filter(q=>!q.done),LP=O.filter(m=>PL(m).my>0);$('#mypos').innerHTML=P.length+LP.length?`<h3>Your positions</h3>${P.map(q=>{const k=S.mk.find(m=>m.id===q.mk);if(!k)return'';const v=q.sh*bid(sp(k,q.side)),g=v-q.cost;return`<div class="ps num"><span><b>${esc(k.name)}</b><small>${q.side==='yes'?'Cashes':'Dies'} · ${q.sh.toFixed(2)} shares · paid ${sol(q.cost)}</small></span><span><b>${sol(v)} SOL</b><small class="${g<0?'dn':'up'}">${(g>=0?'+':'')+sol(g)}</small></span><button class="btn" data-close="${q.mk}|${q.side}">Sell all</button></div>`}).join('')}${LP.map(k=>{const v=myLp(k),g=v-k.P.myc;return`<div class="ps num"><span><b>${esc(k.name)}</b><small>Pool · ${(k.P.my/k.P.sh*100).toFixed(1)}% of it · put in ${sol(+k.P.myc.toFixed(3))}</small></span><span><b>${sol(v)} SOL</b><small class="${dv(g)[1]}">${dv(g)[0]}</small></span><button class="btn" data-lpo="${k.id}">Take out</button></div>`}).join('')}`:''}}
 if(view==='tickets')$$('[data-w]').forEach(e=>{const t=S.tk.find(t=>t.id==e.dataset.w);if(t)e.textContent='Sell for '+sol(worth(t))+' SOL'})}
function chart(h){const c=$('#ch1');if(!c)return;const d=Math.min(devicePixelRatio||1,2),W=c.clientWidth,H=c.clientHeight;if(c.width!==Math.round(W*d)){c.width=W*d;c.height=H*d}const g=c.getContext('2d');g.setTransform(d,0,0,d,0,0);g.clearRect(0,0,W,H);if(!h.length)return;const v=h.map(q=>q[1]);let a=Math.min(...v),b=Math.max(...v);const pad=Math.max(.004,(b-a)*.25);a=Math.max(0,a-pad);b=Math.min(1,b+pad);const R0=W-54,Y=q=>H-14-(q-a)/(b-a)*(H-28),t0=Math.min(h[0][0],Date.now()-6e4),X=t=>(t-t0)/(Date.now()-t0||1)*R0;
 g.font='450 12px Archivo';g.fillStyle='#5d5866';g.strokeStyle='#e2dfe7';for(let i=0;i<4;i++){const q=a+(b-a)*(i+.5)/4,y=Y(q);g.beginPath();g.moveTo(0,y);g.lineTo(R0,y);g.stroke();g.fillText(p3(q),R0+12,y+4)}
 g.strokeStyle='#17141c';g.lineWidth=2.2;g.lineJoin='round';g.beginPath();g.moveTo(X(h[0][0]),Y(v[0]));for(let i=1;i<h.length;i++){g.lineTo(X(h[i][0]),Y(v[i-1]));g.lineTo(X(h[i][0]),Y(v[i]))}g.lineTo(R0,Y(v[v.length-1]));g.stroke();g.fillStyle=v[v.length-1]>=v[0]?'#3bd68b':'#ff7a3a';g.beginPath();g.arc(R0,Y(v[v.length-1]),6,0,7);g.fill();g.stroke()}
function order(){const m=S.mk.find(m=>m.id===sel),v=Math.floor((parseFloat(amt)||0)*1000)/1000;tErr='';if(!m||m.st!=='open')tErr='This parlay is settled. Pick another one.';else if(mode==='pool')tErr=lpOrder(m,v);else{const p=sp(m,side),P=PL(m);let q=pos(m,side);
 if(mode==='buy'){if(!(v>=.01))tErr='Enter 0.01 SOL or more.';else if(v>S.bal)tErr=`You have ${sol(S.bal)} SOL. Lower the amount.`;else if(p<.002)tErr='This side is priced at almost zero, so it is closed.';else if(v>maxBuy(m,side))tErr=`This pool can cover ${sol(maxBuy(m,side))} SOL on this side right now. Lower the amount.`;else{P.cash+=v;P[side]+=v/ask(p);P.vol+=v;if(!q)S.ps.push(q={mk:m.id,side,sh:0,cost:0});q.sh+=v/ask(p);q.cost+=v;S.bal=+(S.bal-v).toFixed(3);toast('Bought '+(v/ask(p)).toFixed(2)+' shares.')}}
 else{if(!q)tErr='You have no shares on this side.';else if(!(v>0))tErr='Enter how many shares to sell.';else if(v>q.sh+.001)tErr=`You have ${q.sh.toFixed(2)} shares. Lower the amount.`;else sellP(q,m,Math.min(v,q.sh))}}
 save();head();market()}
function lpOrder(m,v){const P=PL(m),n=nav(m);if(!(v>=.01))return'Enter 0.01 SOL or more.';
 if(lpm==='add'){if(v>S.bal)return`You have ${sol(S.bal)} SOL. Lower the amount.`;if(n<.01)return'This pool is empty, so it is closed.';const z=v*P.sh/n;P.sh+=z;P.my+=z;P.myc+=v;P.cash+=v;P.base+=v;S.bal=+(S.bal-v).toFixed(3);const t=$('[data-tank="mk"]');toast('Added '+sol(v)+' SOL. You are the house now.');return''}
 const have=myLp(m);if(have<.001)return'You have nothing in this pool yet.';if(v>have+.002)return`You have ${sol(have)} SOL in here. Lower the amount.`;v=Math.min(v,have);if(spare(P,-v)<0)return`Only ${sol(Math.max(0,Math.floor(spare(P)*1000)/1000))} SOL is free. The rest is backing open bets.`;
 const f=v/have,z=P.my*f;P.base*=1-z/P.sh;P.sh-=z;P.my-=z;P.myc*=1-f;P.cash-=v;if(P.my<.001){P.sh-=P.my;P.my=P.myc=0}S.bal=+(S.bal+v).toFixed(3);toast('Took out '+sol(v)+' SOL.');return''}
function sellP(q,m,n){const got=n*bid(sp(m,q.side)),P=PL(m);if(spare(P,-got,q.side==='yes'?-n:0,q.side==='no'?-n:0)<0)return toast('The pool is fully used right now. Try a smaller amount.');P.cash-=got;P[q.side]=Math.max(0,P[q.side]-n);P.vol+=got;q.cost*=1-n/q.sh;q.sh-=n;S.bal=+(S.bal+got).toFixed(3);if(q.sh<.002)S.ps=S.ps.filter(z=>z!==q);toast('Sold for '+sol(got)+' SOL.')}
let ws;function stream(){try{ws=new WebSocket('wss://ws-feed.exchange.coinbase.com');ws.onopen=()=>ws.send(JSON.stringify({type:'subscribe',product_ids:Object.keys(CO).map(s=>s+'-USD'),channels:['ticker']}));ws.onmessage=e=>{const j=JSON.parse(e.data),c=j.type==='ticker'&&coins[j.product_id.split('-')[0]];if(c&&+j.price>0)c.p=+j.price};ws.onclose=()=>setTimeout(stream,8000)}catch(e){}}
/* board */
const btn=(l,a,label)=>l?`<button class="od num" style="--c:${col(l)}" data-k="${esc(key(l))}" aria-label="${esc(label)}">${a}</button>`:'<button class="od" disabled aria-label="No line">–</button>';
function gRow(g){const f=(m,s)=>{const o=g.M.find(o=>o.m===m&&o.s===s);if(!o)return btn();const l=gLeg(g,o);return btn(l,(m==='sp'?`<span>${sg(o.ln)}</span>`:m==='to'?`<span>${s[0].toUpperCase()} ${o.ln}</span>`:'')+`<b>${od(o.d)}</b>`,l.pick+', '+od(o.d)+', '+l.match)};
 const T=t=>`<div><i style="background:#${t.c}">${esc(t.a)}</i><span>${esc(t.n)}</span></div>`,so=/soccer/.test(LG[g.lg][1]);
 return`<div class="gm"><div class="t"><small>${LG[g.lg][0]} · ${clk(g.date)}</small>${T(g.away)}${T(g.home)}</div><div class="col">${f('sp','away')+f('sp','home')}</div><div class="col">${f('to','over')+f('to','under')}</div><div class="col">${f('ml','away')+f('ml','home')}${so?(()=>{const o=g.M.find(o=>o.s==='draw');return o?btn(gLeg(g,o),`<span>Draw</span><b>${od(o.d)}</b>`,'Draw, '+od(o.d)+', '+g.away.n+' at '+g.home.n):''})():''}</div></div>`}
const spark=h=>{const a=Math.min(...h),b=Math.max(...h);return`<svg viewBox="0 0 110 38" width="100%" height="38" preserveAspectRatio="none" aria-hidden="true"><polyline fill="none" stroke="#17141c" stroke-width="1.8" vector-effect="non-scaling-stroke" points="${h.map((v,i)=>(i/(h.length-1)*110).toFixed(1)+','+(35-(v-a)/((b-a)||1)*32).toFixed(1)).join(' ')}"/></svg>`};
let dir='up';
const ico=s=>`<span class="ci"><img src="${CO[s][1]||'./assets/coins/'+s.toLowerCase()+'.svg'}" alt="" loading="lazy" onerror="this.replaceWith('${s.slice(0,2)}')"></span>`;
function cRow(s){const c=coins[s];return`<div class="co"><div class="n">${ico(s)}<span><span>${s}</span><small class="num">${px(c.p)} · ${(c.ch>=0?'+':'')+(c.ch*100).toFixed(1)}% today</small></span></div><div>${spark(c.h)}</div><div class="r">${RUNG.map((_,r)=>{const l=cLeg(s,dir,r,hr),t=target(l);return btn(l,`<span>${px(t)}</span><b>${od(l.d)}</b>`,s+' touches '+px(t)+' within '+HRS[hr]+', '+od(l.d))}).join('')}</div></div>`}
const errB=(w,a)=>`<div class="emp"><b>${w} didn't load</b>The feed isn't answering right now. <button class="lnk" data-a="${a}">Try again</button></div>`;
function list(){const el=$('#list');if(!el)return;$$('.chip').forEach(c=>c.setAttribute('aria-pressed',c.dataset.lg===lgF));
 if(lgF==='coins'){el.innerHTML=`<div class="tool"><div class="segc" role="group" aria-label="Direction">${['up','down'].map(d=>`<button data-dir="${d}" aria-pressed="${d===dir}">${d==='up'?'Goes up':'Goes down'}</button>`).join('')}</div><div class="segc" role="group" aria-label="Clock">${Object.keys(HRS).map(h=>`<button data-hr="${h}" aria-pressed="${+h===hr}">${HRS[h]}</button>`).join('')}</div></div>`+(cfeed==='load'?'<div class="sk"></div>'.repeat(6):cfeed==='err'?errB('Coin prices','rc'):Object.keys(CO).filter(s=>coins[s]).map(cRow).join('')+'<p class="fine" style="padding-top:18px">The coin only has to touch the price once before the clock ends. Targets move with the live price until you lock the ticket.</p>');return marks()}
 if(feed==='load'){el.innerHTML='<div class="sk"></div>'.repeat(7);return}if(feed==='err'){el.innerHTML=errB('Games','rg');return}
 const G=games.filter(g=>(lgF==='all'||g.lg===lgF)&&new Date(g.date)>Date.now());let last='',h='';
 for(const g of G){const d=day(g.date);if(d!==last){h+=`<div class="day"><b>${d}</b><span>Spread</span><span>Total</span><span>Winner</span></div>`;last=d}h+=gRow(g)}
 el.innerHTML=h||`<div class="emp" style="margin-top:20px"><b>No open lines here</b>Lines show up a day or two before tip-off. <button class="lnk" data-lg="coins">Pick a coin leg</button></div>`;marks()}
const marks=()=>{const s=new Set(S.slip.map(key));$$('[data-k]').forEach(b=>b.setAttribute('aria-pressed',s.has(b.dataset.k)))};
/* slip */
let stake='0.5',sErr='';
function slip(anim){const el=$('#slip');if(!el)return;const L=S.slip,n=L.length,d=tot(L),v=parseFloat(stake)||0;
 const foc=document.activeElement?.id==='stake',scr=$('.legs',el)?.scrollTop||0;
 el.innerHTML=`<div class="hd"><h2>Your ticket</h2>${n?'<button class="lnk" data-a="clear">Clear</button>':''}<button class="lnk sx" data-a="close">Close</button></div>`+(n?`<div class="legs ${anim?'':'still'}">${L.map((l,i)=>legH(l,`<button class="rm" data-rm="${i}" aria-label="Remove ${esc(txt(l).b)}">×</button>`,i===n-1)).join('')}</div>
 <form class="stk"><label for="stake">Stake, practice SOL</label><div class="inp"><input id="stake" inputmode="decimal" autocomplete="off" value="${esc(stake)}" aria-describedby="serr"><span>SOL</span></div><div class="qk">${['0.1','0.5','1'].map(q=>`<button type="button" data-q="${q}">${q}</button>`).join('')}<button type="button" data-q="max">Max</button></div>
 <div class="pay"><span>${n} leg${n>1?'s':''} together</span><b class="num">${od(d)}${S.fmt==='us'?' · '+x(d):''}</b></div><div class="pay l"><span>Cashes for</span><b class="num" id="pout"></b></div><button class="btn k lg" id="lock" ${n<2?'disabled':''}>${n<2?'Add one more leg':'Lock ticket'}</button>${n>1?'<button type="button" class="btn" data-a="mkt">Open a pool for it</button>':''}<div class="err" id="serr" role="alert">${sErr}</div></form>`:`<div class="emp"><b>No legs yet</b>Tap any line to add it. You need 2 legs, and a ticket holds up to ${MAXL}.</div>`);
 if(n){payout();$('.legs',el).scrollTop=anim?1e5:scr}if(foc){const i=$('#stake');i?.focus();i?.setSelectionRange(99,99)}
 const b=$('#sbar');b.innerHTML=n?`<span>${n} leg${n>1?'s':''}</span><span class="num">${x(d)}</span><span>Open ticket</span>`:'<span>No legs yet</span><span>Tap a line to start</span>'}
const payout=()=>{const v=parseFloat(stake)||0,e=$('#pout');if(e)e.textContent=sol(v*tot(S.slip))+' SOL'};
async function lock(){const v=Math.round(parseFloat(stake)*1000)/1000;sErr='';const L=S.slip;
 if(!(v>=.01))sErr='Enter a stake of 0.01 SOL or more.';else if(v>S.bal)sErr=`You have ${sol(S.bal)} SOL. Lower the stake to lock this.`;
 else if(L.some(l=>l.k==='c'&&!coins[l.sym]))sErr='Coin prices are still loading. Try again in a second.';
 if(sErr)return slip();const b=$('#lock');b.disabled=true;b.textContent='Checking lines';const before=tot(L);
 await Promise.all([loadGames(),L.some(l=>l.k==='c')&&loadCoins()]);if(S.slip.length<2)return slip();
 if(feed!=='ok'&&S.slip.some(l=>l.k==='g')){sErr="Couldn't confirm the lines. Try again.";return slip()}
 if(tot(S.slip)<before*.98){sErr='A line moved. Check the new payout, then lock again.';return slip()}
 const now=Date.now(),legs=S.slip.map(l=>l.k==='c'?{...l,t:target(l),p0:coins[l.sym].p,start:now,end:now+l.hr*36e5,cur:now}:{...l});
 S.tk.unshift({id:S.n++,at:now,stake:v,legs,st:'open'});S.tk=S.tk.slice(0,60);S.bal=+(S.bal-v).toFixed(3);S.slip=[];save();head();location.hash='#/tickets';toast('Ticket locked. Good luck.')}
/* grading */
function gradeGame(l,e){const c=e.competitions[0],q=h=>+c.competitors.find(z=>z.homeAway===h).score,a=q('away'),h=q('home'),t=e.status.type;l.live=t.state==='pre'?'':t.shortDetail;l.sc=t.state==='pre'?'':a+'-'+h;
 if(t.state!=='pre'){l.a=a;l.h=h;const P={nfl:[4,900],cfb:[4,900],nba:[4,720],nhl:[3,1200]}[l.lg],k=+e.status.clock||0,n=+e.status.period||1;l.f=P?(n>P[0]?.03:((P[0]-n)*P[1]+Math.min(k,P[1]))/(P[0]*P[1])):Math.max(.01,1-k/5400)}
 if(/POSTPONED|CANCELED|ABANDONED/.test(t.name))return l.st='void';if(!t.completed)return;
 let m;if(l.m==='to')m=(a+h-l.ln)*(l.s==='over'?1:-1);else if(l.s==='draw')m=a===h?1:-1;else{const D=l.s==='home'?h-a:a-h;m=l.m==='sp'?D+l.ln:/soccer/.test(LG[l.lg][1])?(D>0?1:-1):D}
 l.st=m>0?'hit':m<0?'miss':'void'}
async function gradeCoin(l){const now=Date.now(),end=Math.min(now,l.end);let g=0;while(l.cur<end&&g++<6){const s=Math.ceil(l.cur/6e4)*6e4,e=Math.min(s+299*6e4,end);if(s>=end)break;
 const j=await get(`https://api.exchange.coinbase.com/products/${l.sym}-USD/candles?granularity=60&start=${new Date(s).toISOString()}&end=${new Date(e).toISOString()}`);
 if(j.some(r=>r[0]*1e3>=s&&r[0]*1e3<l.end&&(l.dir==='up'?r[2]>=l.t:r[1]<=l.t))){l.st='hit';return}
 if(e>=end){l.cur=Math.max(l.cur,Math.min(end,now-12e4));break}l.cur=e}
 if(now>l.end+12e4)l.st='miss'}
let busy=0;async function settle(){if(busy)return;busy=1;try{const O=S.tk.filter(t=>t.st==='open'),K=openM(),P=[...O,...K].flatMap(t=>t.legs).filter(l=>!l.st),U={};
 P.filter(l=>l.k==='g'&&new Date(l.date)<Date.now()).forEach(l=>(U[LG[l.lg][1]+'/scoreboard?dates='+etd(l.date)]??=[]).push(l));
 await Promise.all([...Object.entries(U).map(async([u,ls])=>{try{const j=await get(API+u);ls.forEach(l=>{const e=(j.events||[]).find(e=>String(e.id)===l.id);if(e)gradeGame(l,e)})}catch(e){}}),...P.filter(l=>l.k==='c').map(l=>gradeCoin(l).catch(()=>{}))]);
 for(const t of O){if(t.legs.some(l=>l.st==='miss')){t.st='dead';toast('Ticket '+t.id+' is dead. A leg missed.')}else if(t.legs.every(l=>l.st)){const v=t.legs.every(l=>l.st==='void');t.st=v?'void':'cashed';t.paid=+(t.stake*tot(t.legs)).toFixed(3);S.bal=+(S.bal+t.paid).toFixed(3);toast(v?'Ticket '+t.id+' was voided. Stake returned.':'Ticket '+t.id+' cashed for '+sol(t.paid)+' SOL.')}}
 let ch=0;for(const m of K){const miss=m.legs.some(l=>l.st==='miss');if(!miss&&!m.legs.every(l=>l.st))continue;ch=1;closeMk(m,miss)}
 S.ps=S.ps.filter(q=>!q.done);if(K.length){if(ch)seedMk();save();head();if(ch&&view==='trade')trade()}
 if(O.length){save();head();if(view==='tickets')tickets()}}finally{busy=0}}
/* tickets */
const tickH=t=>`<div class="tk">${t.legs.map(l=>legH(l)).join('')}<div class="leg tot last"><span><small>${t.st==='open'?'Cashes for':t.st==='cashed'?'Cashed for':t.st==='void'?'Returned':t.st==='sold'?'Sold for':'Staked '+sol(t.stake)+' SOL'}</small><b class="num">${t.st==='dead'?'Dead':sol(t.paid||t.stake*tot(t.legs))+' SOL'}</b></span><span class="${t.st==='cashed'?'st':'num'}">${t.st==='cashed'?'Cashed':x(tot(t.legs))}</span></div></div>`;
function tickets(){const T=S.tk,c=T.filter(t=>t.st==='cashed'),o=T.filter(t=>t.st==='open');
 $('#main').innerHTML=`<div class="wrap pg"><h1 class="wide">My tickets</h1>${T.length?`<div class="stats num"><div><b>${sol(S.bal)} SOL</b>practice balance</div><div><b>${o.length}</b>open</div><div><b>${c.length} of ${T.filter(t=>t.st==='dead').length+c.length}</b>cashed</div><div><b>${sol(T.reduce((a,t)=>a+(t.paid||0),0))} SOL</b>paid out</div></div><div class="tks">${T.map(t=>`<div class="tw">${tickH(t)}<div class="ac">${t.st==='open'?`<button class="btn" data-sell="${t.id}" data-w="${t.id}">Sell for ${sol(worth(t))} SOL</button>`:''}<button class="lnk" data-img="${t.id}">Save image</button><button class="lnk" data-link="${t.id}">Copy tail link</button></div></div>`).join('')}</div>`:`<div class="emp" style="max-width:520px;margin-top:32px"><b>No tickets yet</b>You have ${sol(S.bal)} practice SOL to play with.<br><a class="btn k" style="margin-top:18px;color:#fff" href="#/board">Build a ticket</a></div>`}<p class="fine" style="margin-top:32px">Tickets are saved in this browser and graded while the site is open, or the next time you open it.${S.bal<.1&&!o.length?' <button class="lnk" data-a="refill">Refill to 10 SOL</button>':''}</p></div>`}
async function image(t){await document.fonts.ready;const W=1080,p=90,H=150,c=document.createElement('canvas');c.width=W;c.height=t.legs.length*H+430;const g=c.getContext('2d');const bg=t.st==='cashed'?'#3bd68b':t.st==='dead'?'#d9d5df':'#ffcf24';g.fillStyle=bg;g.fillRect(0,0,W,c.height);
 const f=(s,w=600)=>g.font=`${w} ${s}px Archivo, sans-serif`,fit=(s,w)=>{while(g.measureText(s).width>w&&s.length>4)s=s.slice(0,-2);return s};g.fillStyle='#17141c';f(58);g.fillText('Cashed',p,110);f(28,450);g.textAlign='right';g.fillText('Practice ticket '+t.id,W-p,106);g.textAlign='left';let y=160;
 const row=(h,color,fn)=>{g.fillStyle=color;g.fillRect(p,y,W-2*p,h);fn();g.fillStyle=bg;for(const X of[p,W-p])for(const Y of[y,y+h]){g.beginPath();g.arc(X,Y,15,0,7);g.fill()}y+=h};
 t.legs.forEach(l=>{const q=txt(l);row(H,l.k==='c'?(bg==='#ffcf24'?'#fff':'#ffcf24'):LG[l.lg][3],()=>{g.fillStyle='#17141c';f(23,450);g.fillText(fit(q.a+(l.st?' · '+stw[l.st]:''),560),p+36,y+42);f(38);g.fillText(fit(q.b,600),p+36,y+84);f(23,450);g.fillText(fit(q.c,600),p+36,y+120);f(32);g.textAlign='right';g.fillText(od(l.d),W-p-120,y+86);g.textAlign='left';g.beginPath();g.arc(W-p-62,y+75,27,0,7);if(l.st==='hit'){g.fillStyle=bg;g.fill()}else{g.strokeStyle='#17141c';g.lineWidth=3;g.setLineDash([7,6]);g.stroke();g.setLineDash([]);if(l.st==='miss'){f(40);g.fillText('×',W-p-73,y+89)}}})});
 row(150,'#17141c',()=>{g.fillStyle='#fff';f(24,450);g.fillText(t.st==='cashed'?'Cashed for':t.st==='sold'?'Sold for':t.st==='dead'?'Dead ticket':'Cashes for',p+36,y+50);f(56);g.fillText(sol(t.paid||t.stake*tot(t.legs))+' SOL',p+36,y+112);g.textAlign='right';f(48);g.fillText(x(tot(t.legs)),W-p-36,y+100);g.textAlign='left'});
 g.fillStyle='#17141c';f(26,450);g.fillText('httpss.lol/cashed',p,y+62);const a=document.createElement('a');a.download='cashed-ticket-'+t.id+'.png';a.href=c.toDataURL('image/png');a.click()}
/* tail links */
let pend=null;function tail(q){if(!q)return;pend=q.split('~').slice(0,MAXL);tryTail()}
function tryTail(){if(!pend||(feed==='load'&&pend.some(k=>k[0]!=='c'||k[1]!=='.')))return;const L=pend.map(fromKey).filter(Boolean),n=pend.length;pend=null;if(L.length){S.slip=L;save();toast(L.length===n?'Ticket copied. Set your stake.':`${n-L.length} leg${n-L.length>1?'s have':' has'} already started. The rest are on your ticket.`)}else toast('Those games already started.');slip(true);marks();history.replaceState(null,'','#/board')}
/* views */
const rowsNext=()=>{const N=games.filter(g=>new Date(g.date)>Date.now()).slice(0,4);return feed==='load'?'<div class="sk"></div>'.repeat(4):N.length?`<div class="day"><b>${day(N[0].date)}</b><span>Spread</span><span>Total</span><span>Winner</span></div>`+N.map((g,i)=>(i&&day(g.date)!==day(N[i-1].date)?`<div class="day"><b>${day(g.date)}</b></div>`:'')+gRow(g)).join(''):errB('Games','rg')};
const hmk=()=>openM().length?openM().slice(0,5).map(m=>mRow(m)).join(''):'<div class="sk"></div>'.repeat(5);
const demo=(a,st)=>`<div class="tk">${a.map(([c,s,b,m,o,z])=>`<div class="leg ${z}" style="--c:var(--${c})"><span><small>${s}</small><b>${b}</b><small>${m}</small></span><span class="o num">${o}</span><span class="c"></span></div>`).join('')}<div class="leg tot last"><span><small>${st[0]}</small><b>${st[1]}</b></span>${st[2]?`<span class="st">${st[2]}</span>`:''}</div></div>`;
const V={trade,
home(){$('#main').innerHTML=`<section class="wrap hero" data-bg="#ffcf24"><div><h1 class="wide">Every leg hits, it's cashed.</h1><p>Stack real games and coin prices on one ticket. Hold it for the full payout, or sell it mid-game while the price moves.</p><div class="cta"><a class="btn k lg" href="#/board">Build a ticket</a><a class="btn lg" href="#/trade">Trade parlays</a></div></div><div class="rigw"><div class="slot"></div><div class="rig" id="rig"></div><p class="hint">Tap a leg to punch it. Pull hard to tear it off.</p></div></section>
<section class="sec" data-bg="#8ad0ff"><div class="wrap"><div class="shd"><h2 class="wide">Next up</h2><a class="btn" href="#/board">Open the full board</a></div><div class="panel" id="next">${rowsNext()}</div></div></section>
<section class="sec" data-bg="#b7a4ff"><div class="wrap odds"><div><h2 class="wide">Trade the whole parlay</h2><p class="lead">Each one has a live price that moves with every score and every coin tick. Buy the ones you like, bet against the ones you don't, and get out whenever you want.</p><a class="btn k lg" style="margin-top:30px" href="#/trade">Start trading</a></div><div class="panel" id="hm">${hmk()}</div></div></section>
<section class="sec" data-bg="#ffffff"><div class="wrap odds"><div><h2 class="wide">Dead parlays feed the live ones</h2><p class="lead">Every parlay is its own pool. Add SOL and you're the house: you earn the fee on each trade and gain when it dies.</p><p class="lead">Then half of a dead pool's profit rolls into the parlays still alive. It keeps growing until one cashes, and the people holding it get paid extra.</p><div class="cta" style="margin-top:30px"><button class="btn k lg" data-a="kill">Kill a parlay</button><a class="btn lg" href="#/trade">See the pools</a></div></div><div class="tank"><canvas data-tank="demo" aria-hidden="true"></canvas><p class="num"><span><i style="background:var(--pnk)"></i>dead money</span><span><i style="background:var(--sky)"></i>pool</span></p></div></div></section>
<section class="sec" data-bg="#ff9fd0"><div class="wrap odds"><div><h2 class="wide">Know what you're chasing</h2><p class="lead">Here are 100 tickets of coin-flip legs at the usual -110. Add legs and watch how many are left.</p><div class="big num"><div><b id="mx"></b>pays</div><div><b id="ch"></b>chance to cash</div></div><label for="nl" id="nll"></label><input type="range" id="nl" min="1" max="10" value="3"></div><div class="hund" id="hund" aria-hidden="true">${Array.from({length:100},(_,i)=>`<span><i style="--r:${(i*37%50)-25}deg;--d:${i*61%100}"></i></span>`).join('')}</div></div></section>
<section class="sec" data-bg="#3bd68b"><div class="wrap"><h2 class="wide" style="margin-bottom:56px">Punched, cashed or torn</h2><div class="three"><div>${demo([['org','NFL · 3rd quarter','Over 44.5','Example game','-110','hit'],['yel','Coin · 6 hours','SOL touches target','Example leg','+170','']],['Cashes for','2.58 SOL'])}<h3>Still alive</h3><p>Each leg gets a hole punched the moment it lands. Scores and prices update by themselves.</p></div><div>${demo([['sky','NHL · Final','Home to win','Example game','-125','hit'],['pnk','NBA · Final','Away +4.5','Example game','-110','hit']],['Cashed for','1.72 SOL','Cashed'])}<h3>Cashed</h3><p>All legs landed. The payout goes to your balance and you can save the ticket as an image.</p></div><div>${demo([['vio','College football · Final','Home -7','Example game','-108','hit'],['pnk','NBA · Final','Under 221','Example game','-112','miss']],['Staked 0.5 SOL','Dead'])}<h3>Dead</h3><p>One miss tears the ticket. If a game is called off, only that leg drops and the rest play on.</p></div></div></div></section>`;hund(3);rig()},
board(){$('#main').innerHTML=`<div class="wrap pg brdp"><div class="brd"><div><div class="shd" style="margin:0"><h1 class="wide">Board</h1><div class="segc" role="group" aria-label="Odds format"><button data-fmt="us" aria-pressed="${S.fmt==='us'}">-110</button><button data-fmt="x" aria-pressed="${S.fmt!=='us'}">1.91x</button></div></div><div class="chips" role="group" aria-label="Filter">${[['all','All games'],['coins','Coins'],...Object.entries(LG).map(([k,v])=>[k,v[0]])].map(([k,n])=>`<button class="chip" data-lg="${k}">${n}</button>`).join('')}</div><div id="list"></div></div><aside class="slip" id="slip" aria-label="Your ticket"></aside></div></div><button class="sbar" id="sbar" data-a="open"></button>`;list();slip()},
tickets,
how(){$('#main').innerHTML=`<div class="wrap pg doc"><h1 class="wide">The rules</h1><p>Pick 2 to 10 legs. Every one has to land. The odds of each leg multiply together, so more legs pay more and land less often.</p>
<h2>Trading</h2><p>Every parlay on the Trade page has a price from 0 to 1, which is the estimated chance that all of its legs land. One share pays 1 SOL if the parlay cashes. A share against it pays 1 SOL if any leg misses.</p><p>Prices move with betting lines before a game, score and time left during it, and coin prices the whole way. They come from a model that treats each leg as independent, so trades don't move them. Buying and selling each cost about 2%.</p><p>You can also sell a locked ticket before it settles. The offer is its full payout times its current chance, minus the 2%.</p><h2>Pools</h2><p>Every parlay has its own pool, and the pool takes the other side of every trade. When you add SOL you own a share of it. Your share grows with fees and with losing bets, and shrinks when winning bets get paid. You can lose what you put in.</p><p>The pool always holds enough to pay every open share, so a trade or withdrawal it can't cover is turned down.</p><h2>Dead money</h2><p>When a parlay dies, half of its pool's profit is split evenly between the parlays still alive. The other half stays with the people in that pool.</p><p>If a parlay cashes, its dead money is shared between the winning shares, up to 1 extra SOL each. Anything left moves on. If it dies, all of its dead money moves on.</p><p>In practice mode each pool starts with ${SEED} practice SOL, the first dead money is a 4 SOL starter, and a simulated crowd places small trades while the page is open. No other real people are trading yet.</p><h2>Game legs</h2><p><b>Winner:</b> your team wins, overtime included. Soccer is settled on the final score, and a draw is its own pick.</p><p><b>Spread:</b> your team's score plus the number beats the other team.</p><p><b>Total:</b> both scores added together land over or under the number.</p><p>You can use one line per game. Lines close at the scheduled start.</p>
<h2>Coin legs</h2><p>Pick a coin, a direction and a clock. The coin has to touch the target once before time runs out, and the closing price doesn't matter. The clock starts when you lock the ticket.</p><p>Targets come from how much the coin has moved over the past week, so a wild coin gets a farther target for the same payout. The price includes a 5% edge.</p>
<h2>Ties and called-off games</h2><p>If a line lands exactly on the number, or a game is postponed or cancelled, that leg is void. It counts as 1x and the rest of the ticket plays on.</p>
<h2>Questions</h2><details><summary>Is this real money?</summary><p>No. Cashed is in practice mode. The lines, scores and coin prices are real. The SOL balance is practice only and can't be deposited or withdrawn.</p></details><details><summary>Where do the lines come from?</summary><p>Game lines and scores come from ESPN's public scoreboard. Coin prices come from Coinbase Exchange.</p></details><details><summary>What is a tail link?</summary><p>It copies your picks into a link. Whoever opens it gets the same legs on their own ticket, at the current odds.</p></details><details><summary>Is there a $CASHED coin?</summary><p>Not yet. There is no contract address, so anything using the name today isn't ours.</p></details></div>`}};
function hund(n){n=+n;const w=100*.5**n,k=Math.round(w);$$('#hund i').forEach((e,i)=>e.classList.toggle('x',(i*61%100)>=k));$('#mx').textContent=x(1.909**n);$('#ch').textContent='1 in '+2**n;$('#nll').textContent=n+(n>1?' legs':' leg');$('#nl').setAttribute('aria-valuetext',n+' legs, 1 in '+2**n)}
/* hero ticket: a verlet chain of stubs hanging from the slot */
let R=null;
function rig(){const el=$('#rig');R=null;if(!el)return;const go=()=>{if(!$('#rig')||R)return;R={el,seg:[],vis:true,t:0};print();new IntersectionObserver(e=>R&&(R.vis=e[0].isIntersecting)).observe(el);if(!RM)requestAnimationFrame(tick)};if(feed==='load'){R=null;rig.go=go;setTimeout(go,2500)}else go()}
function heroLegs(){const L=[],seen={};for(const g of games){if(seen[g.lg]||L.length>2)continue;seen[g.lg]=1;const m=['ml','sp','to'][L.length],o=g.M.filter(o=>o.m===m).sort((a,b)=>b.d-a.d)[L.length?0:0]||g.M[0];L.push(gLeg(g,o))}
 const s=['SOL','WIF','BTC'].find(s=>coins[s]);if(s)L.splice(1,0,cLeg(s,'up',1,6));return L}
function print(){const el=R.el;let L=heroLegs();const ex=[['org','Football','Home to win','Example leg',1.8],['sky','Coin','SOL touches target','Example leg',2.7],['pnk','Basketball','Over 221.5','Example leg',1.91],['sky','Hockey','Away +1.5','Example leg',1.6]];
 const it=L.length>2?L.map(l=>{const t=txt(l);return[l.k==='c'?'#fff':col(l),t.a,t.b,t.c,l.d]}):ex.map(e=>['var(--'+e[0]+')',...e.slice(1)]);const D=it.reduce((a,b)=>a*b[4],1);
 const W=Math.min(340,el.clientWidth-16),cx=el.clientWidth/2;R.W=W;R.done=0;
 el.innerHTML=it.map((i,n)=>`<button class="seg" data-n="${n}" style="width:${W}px;height:104px" aria-label="Punch ${esc(i[2])}"><span class="leg" style="--c:${i[0]}"><span><small>${esc(i[1])}</small><b>${esc(i[2])}</b><small>${esc(i[3])}</small></span><span class="o num">${od(i[4])}</span><span class="c"></span></span></button>`).join('')+`<div class="seg" data-n="${it.length}" style="width:${W}px;height:88px"><div class="leg tot last"><span><small>1 SOL cashes for</small><b class="num">${sol(+D.toFixed(2))} SOL</b></span><span class="st off">Cashed</span></div></div>`;
 let y=RM?0:-(it.length*104+88);R.feed=y;R.seg=$$('.seg',el).map((e,i)=>{const h=e.offsetHeight||104,s={e,h,a:{x:cx,y,px:cx,py:y},b:{x:cx,y:y+h,px:cx,py:y+h},j:true};y+=h;return s});R.cx=cx;R.drag=null;draw();
 }
function draw(){for(const s of R.seg){const a=Math.atan2(s.b.y-s.a.y,s.b.x-s.a.x)-Math.PI/2,mx=(s.a.x+s.b.x)/2,my=(s.a.y+s.b.y)/2;s.e.style.transform=`translate(${(mx-R.W/2).toFixed(2)}px,${(my-s.h/2).toFixed(2)}px) rotate(${a.toFixed(4)}rad)`}}
function tick(){if(!R||!R.el.isConnected)return;requestAnimationFrame(tick);if(!R.vis||document.hidden)return;R.t+=1/60;const G=R.seg;if(R.feed<0)R.feed=Math.min(0,R.feed+7);
 const wind=Math.sin(R.t*.9)*.016+Math.sin(R.t*2.3)*.01;
 for(const s of G)for(const p of[s.a,s.b]){const vx=(p.x-p.px)*.985,vy=(p.y-p.py)*.985;p.px=p.x;p.py=p.y;p.x+=vx+wind*(p.y/200);p.y+=vy+.42}
 const d=R.drag;
 for(let k=0;k<14;k++){if(G[0].j){G[0].a.x=R.cx;G[0].a.y=R.feed}
  if(d){const s=d.s;s.b.x+=(d.x-(s.a.x+s.b.x)/2)*.12;s.b.y+=(d.y-(s.a.y+s.b.y)/2)*.12}
  for(let i=0;i<G.length;i++){const s=G[i];let dx=s.b.x-s.a.x,dy=s.b.y-s.a.y,l=Math.hypot(dx,dy)||1,f=(l-s.h)/l/2;s.a.x+=dx*f;s.a.y+=dy*f;s.b.x-=dx*f;s.b.y-=dy*f;
   const n=G[i+1];if(n&&n.j){const mx=(s.b.x+n.a.x)/2,my=(s.b.y+n.a.y)/2;s.b.x=n.a.x=mx;s.b.y=n.a.y=my;dx=n.b.x-s.a.x;dy=n.b.y-s.a.y;l=Math.hypot(dx,dy)||1;f=(l-(s.h+n.h))/l*.12;s.a.x+=dx*f;s.a.y+=dy*f;n.b.x-=dx*f;n.b.y-=dy*f}}}
 if(d){const s=d.s;if(Math.hypot(d.x-(s.a.x+s.b.x)/2,d.y-(s.a.y+s.b.y)/2)>95&&R.feed>=0){s.j=false;R.drag=null;s.a.px=s.a.x-(d.x-s.a.x)*.05;R.torn=R.torn||R.t}}
 if(R.torn&&R.t-R.torn>1.1){G[0].j=false;if(R.t-R.torn>2.2){R.torn=0;return print()}}
 draw()}
document.addEventListener('pointerdown',e=>{const b=e.target.closest('.seg');if(!b||!R||e.button)return;const r=R.el.getBoundingClientRect();R.down=[e.clientX,e.clientY];R.drag={s:R.seg[+b.dataset.n],x:e.clientX-r.left,y:e.clientY-r.top};R.mv=0;
 const s=R.drag.s;R.off=[R.drag.x-(s.a.x+s.b.x)/2,R.drag.y-(s.a.y+s.b.y)/2];R.drag.x-=R.off[0];R.drag.y-=R.off[1]});
addEventListener('pointermove',e=>{if(!R?.drag)return;const r=R.el.getBoundingClientRect();R.drag.x=e.clientX-r.left-R.off[0];R.drag.y=e.clientY-r.top-R.off[1];if(Math.hypot(e.clientX-R.down[0],e.clientY-R.down[1])>7)R.mv=1});
for(const t of['pointerup','pointercancel'])addEventListener(t,()=>{if(R)R.drag=null});
function punch(b){if(R.mv){R.mv=0;return}const l=$('.leg',b);if(l.classList.contains('hit')||R.torn)return;l.classList.add('hit');const s=R.seg[+b.dataset.n];s.b.px=s.b.x-5;if(R.seg.slice(0,-1).every(s=>$('.hit',s.e))){$('.st',R.el).classList.remove('off');const r=R;setTimeout(()=>{if(R===r&&!RM&&!r.torn)r.torn=r.t-1.1},2400)}}
/* the tank: spring-column water, pool below and dead money on top */
const dem={k:0,l:.1};const TK=new WeakMap;
const tk=c=>{let t=TK.get(c);if(!t)TK.set(c,t={y:new Float32Array(80),v:new Float32Array(80),a:0,b:0,d:[]});return t};
const splash=(c,f,x=Math.random())=>{const t=tk(c),i=Math.max(2,Math.min(77,x*80|0));for(let k=-2;k<3;k++)t.v[i+k]+=Math.min(9,2+f*6)*(1-Math.abs(k)/3)};
const dropT=c=>{if(RM){dem.l=Math.min(.42,dem.l+.07);return drawTank(c)}tk(c).d.push({x:.15+Math.random()*.7,y:-70,v:0,r:Math.random()-.5,w:(Math.random()-.5)*.07,c:['#ff7a3a','#8ad0ff','#b7a4ff','#ffcf24'][dem.k%4],s:0})};
function drawTank(c){const t=tk(c),W=c.clientWidth,H=c.clientHeight;if(!W)return;const d=Math.min(devicePixelRatio||1,2);if(c.width!==Math.round(W*d)||c.height!==Math.round(H*d)){c.width=Math.round(W*d);c.height=Math.round(H*d)}const g=c.getContext('2d');g.setTransform(d,0,0,d,0,0);g.clearRect(0,0,W,H);
 let A,B;if(c.dataset.tank==='demo'){A=.3;B=dem.l}else{const m=S.mk.find(m=>m.id===sel);if(!m)return;A=.62*(1-Math.exp(-nav(m)/40));B=PL(m).boost?Math.min(.3,.05+PL(m).boost/40):0}
 const e=RM?1:.06;t.a+=(A-t.a)*e;t.b+=(B-t.b)*e;
 if(!RM)for(let k=0;k<3;k++){for(let i=0;i<80;i++){const l=t.y[i?i-1:0],r=t.y[i<79?i+1:79];t.v[i]+=(l+r-2*t.y[i])*.22-t.y[i]*.006;t.v[i]*=.985}for(let i=0;i<80;i++)t.y[i]+=t.v[i]*.33}
 const now=RM?0:performance.now()/900,lay=(h,col,q)=>{g.fillStyle=col;g.beginPath();g.moveTo(0,H);for(let i=0;i<80;i++)g.lineTo(i/79*W,H-h*H+t.y[i]*q+Math.sin(i*.17+now)*2.2);g.lineTo(W,H);g.fill();g.strokeStyle='#17141c';g.lineWidth=2;g.beginPath();for(let i=0;i<80;i++)g.lineTo(i/79*W,H-h*H+t.y[i]*q+Math.sin(i*.17+now)*2.2);g.stroke()};
 for(const o of t.d){const top=H-(t.a+t.b)*H;if(!o.s&&o.y>top){o.s=1;splash(c,1.2,o.x);if(c.dataset.tank==='demo')dem.l=dem.l>.4?.1:dem.l+.06;o.v*=.25}o.v+=o.s?.03:.5;o.y+=o.v;o.r+=o.s?o.w*.3:o.w;g.save();g.translate(o.x*W,o.y);g.rotate(o.r);g.fillStyle=o.c;g.strokeStyle='#17141c';g.lineWidth=2;g.beginPath();g.rect(-46,-19,92,38);g.fill();g.stroke();g.setLineDash([4,4]);g.beginPath();g.moveTo(20,-19);g.lineTo(20,19);g.stroke();g.beginPath();g.moveTo(-34,0);g.lineTo(8,0);g.setLineDash([]);g.stroke();g.restore()}
 t.d=t.d.filter(o=>o.y<H+60);if(t.b>.004)lay(t.a+t.b,'rgba(255,159,208,.93)',1);lay(t.a,'rgba(138,208,255,.96)',.45)}
(function wet(){if(!RM)requestAnimationFrame(wet);else setTimeout(wet,1000);if(document.hidden)return;$$('[data-tank]').forEach(c=>{const r=c.getBoundingClientRect();if(r.bottom>0&&r.top<innerHeight)drawTank(c)})})();
document.addEventListener('pointermove',e=>{const c=e.target.closest?.('[data-tank]');if(c&&!RM){const r=c.getBoundingClientRect(),i=Math.max(0,Math.min(79,(e.clientX-r.left)/r.width*80|0));tk(c).v[i]+=Math.max(-3,Math.min(3,e.movementY*.3+Math.abs(e.movementX)*.08))}});
/* background: guilloche security lines that morph and recolour as you scroll */
const bg=$('#bg'),bx=bg.getContext('2d');let bw,bh,bt=0,bq=0;
const rs=()=>{const d=Math.min(devicePixelRatio||1,1.5);bw=innerWidth;bh=innerHeight;bg.width=bw*d;bg.height=bh*d;bx.setTransform(d,0,0,d,0,0);if(RM)paintBg()};
const rgb=h=>[1,3,5].map(i=>parseInt(h.substr(i,2),16));
function paintBg(){const Q=$$('[data-bg]');if(!Q.length)return;const mid=scrollY+bh*.55;let c=rgb(Q[0].dataset.bg);Q.forEach((s,i)=>{if(!i)return;const t=s.getBoundingClientRect().top+scrollY,k=Math.max(0,Math.min(1,(mid-t+140)/280)),n=rgb(s.dataset.bg);c=c.map((v,j)=>v+(n[j]-v)*k)});
 const f=`rgb(${c.map(Math.round)})`;document.body.style.setProperty('--hd',f);bx.fillStyle=f;bx.fillRect(0,0,bw,bh);bx.strokeStyle='rgba(23,20,28,.13)';bx.lineWidth=1;const p=bq/1100,A=50+34*Math.sin(p*1.7),B=30+26*Math.cos(p*1.1),f1=.0042+.0016*Math.sin(p),f2=.011+.004*Math.cos(p*.8);bx.beginPath();
 for(let k=0;k<40;k++){const y0=-80+(bh+160)*k/39,q=k*(.16+.1*Math.sin(p*.9));for(let X=0;X<=bw+16;X+=16){const y=y0+A*Math.sin(X*f1+bt+q)+B*Math.sin(X*f2-bt*.7+q*2.1);X?bx.lineTo(X,y):bx.moveTo(X,y)}}bx.stroke()}
(function loop(){if(!RM)requestAnimationFrame(loop);if(view!=='home'||document.hidden||R?.drag&&0)return;bt+=.0035;bq+=(scrollY-bq)*.08;paintBg()})();
addEventListener('resize',()=>{rs();if(R&&R.el.isConnected)print()});addEventListener('scroll',()=>{document.body.classList.toggle('sc',scrollY>20);if(RM&&view==='home')paintBg()},{passive:true});
/* shell */
function head(){$('#bal').innerHTML=`<b class="num">${sol(S.bal)}</b> SOL`;const w=$('#wal');w.textContent=S.w?S.w.slice(0,4)+'…'+S.w.slice(-4):'Connect wallet'}
function paint(){const had=openM().length;seedMk();if(view==='trade'&&(openM().length!==had||!$('#md')))trade();if(view==='home'&&$('#hm')&&!had)$('#hm').innerHTML=hmk();if(view==='board'){list();slip();tryTail()}if(view==='home'){const n=$('#next');if(n){n.innerHTML=rowsNext();marks()}if(feed!=='load'&&rig.go){const g=rig.go;rig.go=null;setTimeout(g,cfeed==='load'?700:0)}}}
function route(){const m=location.hash.match(/^#\/(\w+)(?:\?t=(.*))?/),v=m&&V[m[1]]?m[1]:'home';if(v===view&&!m?.[2])return;view=v;R=null;document.body.className=v==='home'?'home':'';document.title={home:'Cashed: sports and crypto parlays',board:'Board | Cashed',trade:'Trade parlays | Cashed',tickets:'My tickets | Cashed',how:'Rules | Cashed'}[v];
 $$('nav.m a').forEach(a=>a.getAttribute('href')==='#/'+v?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));V[v]();marks();scrollTo(0,0);if(m?.[2]){try{tail(decodeURIComponent(m[2]))}catch(e){}}if(v==='tickets')settle()}
let tt;function toast(s){const t=$('#toast');t.textContent=s;t.classList.add('on');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('on'),3600)}
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b){if($('.slip.open')&&!e.target.closest('.slip')&&!e.target.closest('a'))$('.slip.open').classList.remove('open');return}const D=b.dataset;
 if(b.classList.contains('seg'))return punch(b);
 if(D.mk){sel=D.mk;tErr='';if(view==='trade'){$$('.mk').forEach(q=>q.setAttribute('aria-pressed',q.dataset.mk===sel));market();if(innerWidth<1061)$('#md').scrollIntoView({behavior:RM?'auto':'smooth'})}else location.hash='#/trade';return}
 if(D.mode){mode=D.mode;tErr='';amt=mode==='buy'?'0.5':mode==='pool'?'1':'';lpm='add';return market()}if(D.side){side=D.side;tErr='';if(mode==='sell')amt='';return market()}if(D.aq){amt=D.aq;$('#amt').value=amt;$('#terr').textContent='';return est()}
 if(D.lp){lpm=D.lp;amt=lpm==='add'?'1':'';tErr='';return market()}
 if(D.lpo){sel=D.lpo;mode='pool';lpm='out';tErr='';const m=S.mk.find(m=>m.id===sel);amt=String(Math.floor(myLp(m)*1000)/1000);$$('.mk').forEach(q=>q.setAttribute('aria-pressed',q.dataset.mk===sel));market();return $('#ord').scrollIntoView({block:'center',behavior:RM?'auto':'smooth'})}
 if(D.a==='kill'){const t=$('[data-tank="demo"]');dem.k++;dropT(t);return}
 if(D.close){const[k,z]=D.close.split('|'),m=S.mk.find(m=>m.id===k),q=m&&pos(m,z);if(q){sellP(q,m,q.sh);save();head();market()}return}
 if(D.sell){const t=S.tk.find(t=>t.id==D.sell);if(t?.st==='open'){t.paid=+worth(t).toFixed(3);t.st='sold';S.bal=+(S.bal+t.paid).toFixed(3);save();head();tickets();toast('Sold for '+sol(t.paid)+' SOL.')}return}
 if(D.a==='mkt'){if(S.slip.some(l=>l.k==='c'&&!coins[l.sym]))return toast('Coin prices are still loading. Try again in a second.');const m=addMk('My parlay '+S.n,S.slip,1);S.slip=[];sel=m.id;mode='buy';side='yes';save();location.hash='#/trade';return}
 if(D.k)return toggle(D.k),view==='home'&&toast(S.slip.length+(S.slip.length===1?' leg':' legs')+' on your ticket. Open the board to lock it.');
 if(D.lg){lgF=D.lg;list();scrollTo({top:0});return}if(D.dir){dir=D.dir;return list()}if(D.hr){hr=+D.hr;return list()}if(D.fmt){S.fmt=D.fmt;save();$$('[data-fmt]').forEach(q=>q.setAttribute('aria-pressed',q.dataset.fmt===S.fmt));list();return slip()}
 if(D.rm){S.slip.splice(+D.rm,1);save();slip();return marks()}if(D.q){stake=D.q==='max'?String(S.bal):D.q;sErr='';return slip()}
 if(D.a==='clear'){S.slip=[];save();slip();marks()}if(D.a==='open')$('#slip').classList.add('open');if(D.a==='close')$('#slip').classList.remove('open');
 if(D.a==='rg'){feed='load';paint();loadGames()}if(D.a==='rc'){cfeed='load';paint();loadCoins()}if(D.a==='refill'){S.bal=10;save();head();tickets()}
 if(D.img)image(S.tk.find(t=>t.id==D.img));
 if(D.link||D.mlink){const t=D.link?S.tk.find(t=>t.id==D.link):S.mk.find(m=>m.id===D.mlink),u=location.origin+location.pathname+'#/board?t='+t.legs.map(key).join('~');try{await navigator.clipboard.writeText(u);toast('Tail link copied.')}catch(e){prompt('Copy this link',u)}}
 if(b.id==='wal'){if(S.w){S.w='';save();head();return toast('Wallet disconnected.')}const p=window.phantom?.solana||window.solflare||window.backpack;if(!p)return toast('No Solana wallet found. Install Phantom, then try again.');try{const r=await p.connect();S.w=String(r?.publicKey||p.publicKey);save();head();toast('Wallet connected. Nothing was signed or charged.')}catch(e){toast('Wallet not connected. Try again when ready.')}}});
document.addEventListener('submit',e=>{e.preventDefault();e.target.id==='ord'?order():lock()});
document.addEventListener('input',e=>{if(e.target.id==='stake'){stake=e.target.value;$('#serr').textContent='';payout()}if(e.target.id==='amt'){amt=e.target.value;$('#terr').textContent='';est()}if(e.target.id==='nl')hund(e.target.value)});
document.addEventListener('keydown',e=>{if(e.key==='Escape')$('.slip.open')?.classList.remove('open')});
addEventListener('hashchange',route);S.mk||=[];S.ps||=[];S.log||=[];S.jar??=4;rs();head();route();loadGames();loadCoins();settle();
setInterval(()=>{if(!document.hidden){settle();loadCoins()}},25000);setInterval(()=>{if(!document.hidden)live()},1000);setInterval(()=>{if(!document.hidden)crowd()},3500);stream();setInterval(()=>{if(!document.hidden)loadGames()},180000);
})();
