// Mock data source. Deterministic seed + live random walk. Replace with a real indexer via adapter.js.
(function(){
const C=window.CapConfig, SOL=C.SOL_USD;
function rng(s){let h=1779033703^s.length;for(let i=0;i<s.length;i++){h=Math.imul(h^s.charCodeAt(i),3432918353);h=h<<13|h>>>19}return()=>{h=Math.imul(h^h>>>16,2246822507);h=Math.imul(h^h>>>13,3266489909);return((h^=h>>>16)>>>0)/4294967296}}
const B58='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const addr=(r,n=44)=>Array.from({length:n},()=>B58[Math.floor(r()*58)]).join('');
const short=a=>a.slice(0,4)+'…'+a.slice(-4);
const NAMES=[['Meridian','MRDN'],['Halcyon','HALC'],['Quorum','QRM'],['Vellum','VLM'],['Tessera','TSRA'],['Obsidian Loop','OBLP'],['Northwind','NWND'],['Parallax','PRLX'],['Keystone','KSTN'],['Driftwood','DRFT'],['Aperture','APTR'],['Cobalt Run','CBLT'],['Solstice','SLST'],['Fathom','FTHM'],['Ironbark','IRBK'],['Lumenfold','LMFD'],['Margin Call','MCAL'],['Nimbus','NMBS'],['Outpost','OTPS'],['Paper Crane','CRANE'],['Quanta','QNTA'],['Ridgeline','RDGL'],['Sable','SABL'],['Tidewater','TDWR'],['Umbra','UMBR'],['Vantage','VNTG'],['Waypoint','WYPT'],['Xylo','XYLO'],['Yield Garden','YGDN'],['Zenith Desk','ZDSK'],['Basis Point','BPNT'],['Carry','CARRY'],['Delta One','DLT1'],['Fold','FOLD'],['Gamma Ray','GRAY'],['Hedge','HEDG'],['Ledger Lines','LDGR'],['Open Float','OFLT'],['Spread','SPRD'],['Crease','CRSE']];
const DESC=['A community coin launched on Capital.','Built by funded traders, for funded traders.','Liquidity first. Everything else second.','Launched from a funded desk on Capital.','A long-only thesis in token form.','Trade it on a funded account.','Paper folded into a position.','For the ones who size up.'];
const g=rng('capital-v2');
const now=Date.now();
const coins=NAMES.map(([name,ticker],i)=>{
  const r=rng(ticker);
  const mc=Math.round(8000*Math.pow(500,Math.pow(r(),2.3)));
  const age=Math.round((0.02+Math.pow(r(),2)*30)*864e5);
  const vol24=Math.round(mc*(0.15+r()*1.6));
  const spark=[];let v=1;for(let k=0;k<30;k++){v*=1+(r()-.48)*.12;spark.push(v)}
  const ch24=(spark[29]/spark[0]-1)*100;
  const c={id:ticker,name,ticker,mint:addr(r,40)+'cap',desc:DESC[Math.floor(r()*DESC.length)],creator:addr(r),created:now-age,
    kind:['meme','crypto','stock'][Math.floor(r()*3)],hue:Math.floor(r()*360),
    supply:1e9,mc,price:mc/1e9,vol24,volAll:Math.round(vol24*(1+age/864e5*(0.4+r()))),liq:Math.round(mc*(0.12+r()*.2)),
    holders:Math.round(40+Math.sqrt(mc)*(0.6+r()*2)),trades24:Math.round(vol24/(60+r()*240)),
    ch5m:(r()-.5)*6,ch1h:(r()-.48)*18,ch24,ath:mc*(1+r()*1.8),spark,socials:{x:'#',tg:'#',site:'#'}};
  return c;
});
const byId=Object.fromEntries(coins.map(c=>[c.id,c]));
const find=id=>byId[String(id||'').toUpperCase()]||coins.find(c=>c.mint===id)||null;
const grad=c=>c.mc>=C.GRAD_MC, prog=c=>Math.min(100,c.mc/C.GRAD_MC*100);

// trades
const wallets=Array.from({length:60},()=>addr(g));
const trades={all:[]};
function mkTrade(c,t){const side=Math.random()<.56?'buy':'sell';const sol=+(0.05+Math.pow(Math.random(),3)*14).toFixed(2);
  return {id:c.id,ticker:c.ticker,hue:c.hue,kind:c.kind,side,sol,usd:sol*SOL,tokens:sol*SOL/c.price,mc:c.mc,wallet:wallets[Math.floor(Math.random()*wallets.length)],t:t||Date.now(),tx:addr(Math.random,64)}}
coins.forEach(c=>{trades[c.id]=[];for(let k=0;k<40;k++)trades[c.id].push(mkTrade(c,now-k*(20e3+Math.random()*90e3)))});
for(let k=0;k<30;k++){const c=coins[Math.floor(Math.random()*coins.length)];trades.all.push(mkTrade(c,now-k*4000))}

// events
const subs={};const emit=(e,d)=>(subs[e]||[]).forEach(f=>{try{f(d)}catch(_){}});
let paidOut=2481900,fees=0;
function stats(){
  const s={vol24:0,volAll:0,mc:0,coins:coins.length,holders:0,trades24:0,fees:0,paidOut,graduated:0};
  coins.forEach(c=>{s.vol24+=c.vol24;s.volAll+=c.volAll;s.mc+=c.mc;s.holders+=c.holders;s.trades24+=c.trades24;if(grad(c))s.graduated++});
  s.fees=s.volAll*0.01;
  s.ch={vol24:8.4,volAll:2.1,mc:3.7,coins:5.3,holders:4.2,trades24:11.8,fees:2.1};
  return s;
}
let timer=null;
function start(){ if(timer)return; timer=setInterval(()=>{
  if(document.hidden)return;
  const n=3+Math.floor(Math.random()*5);
  for(let k=0;k<n;k++){
    const c=coins[Math.floor(Math.pow(Math.random(),1.4)*coins.length)];
    const tr=mkTrade(c);const impact=Math.min(.04,tr.usd/c.liq*.5)*(tr.side==='buy'?1:-1)+(Math.random()-.5)*.004;
    c.price*=1+impact;c.mc=c.price*c.supply;c.ath=Math.max(c.ath,c.mc);
    c.ch5m+=impact*100*.6;c.ch1h+=impact*100*.4;c.ch24+=impact*100*.3;c.ch5m*=.985;
    c.vol24+=tr.usd;c.volAll+=tr.usd;c.trades24++;if(tr.side==='buy'&&Math.random()<.3)c.holders++;
    c.spark.push(c.spark[c.spark.length-1]*(1+impact));if(c.spark.length>40)c.spark.shift();
    tr.mc=c.mc;trades[c.id].unshift(tr);trades[c.id].length=Math.min(trades[c.id].length,80);
    trades.all.unshift(tr);trades.all.length=Math.min(trades.all.length,50);
    emit('tick',{id:c.id,price:c.price,mc:c.mc,dir:impact>=0?1:-1,coin:c});emit('trade',tr);
  }
  if(Math.random()<.25)paidOut+=Math.round(300+Math.random()*4000);
  emit('stats',stats());
},1000)}

const TF={'1m':60,'5m':300,'15m':900,'1h':3600,'4h':14400,'1D':86400};
function candles(id,tf){
  const c=find(id);if(!c)return[];const step=TF[tf]||300,r=rng(c.id+tf),n=260;
  const vol=0.006*Math.sqrt(step/60);const end=Math.floor(Date.now()/1000/step)*step;
  const out=[];let close=c.price;
  for(let i=0;i<n;i++){const drift=(r()-.52)*2*vol;const open=close/(1+drift);
    const hi=Math.max(open,close)*(1+r()*vol*.8),lo=Math.min(open,close)*(1-r()*vol*.8);
    out.unshift({time:end-i*step,open,high:hi,low:lo,close,volume:Math.round(c.vol24/(86400/step)*(0.3+r()*1.6))});close=open}
  return out;
}
function holders(id){const c=find(id);if(!c)return[];const r=rng(c.id+'h');const out=[];let left=100;
  const first=grad(c)?{wallet:addr(r),pct:8+r()*6,label:'Liquidity pool'}:{wallet:addr(r),pct:Math.max(12,100-prog(c)*.8),label:'Bonding curve'};
  out.push(first);left-=first.pct;out.push({wallet:c.creator,pct:Math.min(left*.2,1.5+r()*3),label:'Creator'});left-=out[1].pct;
  for(let i=0;i<18;i++){const p=left*(0.08+r()*.12);out.push({wallet:addr(r),pct:p});left-=p}
  return out.sort((a,b)=>b.pct-a.pct);
}
function list({tab='trending',sort,dir=-1,q='',mc='all',age='all',grad:gr=false,offset=0,limit=20}={}){
  let L=coins.slice();
  if(q){const s=q.toLowerCase();L=L.filter(c=>c.name.toLowerCase().includes(s)||c.ticker.toLowerCase().includes(s)||c.mint.toLowerCase().includes(s))}
  if(mc!=='all'){const[a,b]=mc.split('-').map(Number);L=L.filter(c=>c.mc>=a&&c.mc<b)}
  if(age!=='all'){const h=+age;L=L.filter(c=>Date.now()-c.created<h*36e5)}
  if(gr||tab==='graduated')L=L.filter(grad);
  const key={trending:c=>c.vol24*(1+Math.max(0,c.ch1h)/20),new:c=>c.created,mc:c=>c.mc,volume:c=>c.vol24,gainers:c=>c.ch24,graduated:c=>c.mc}[tab]||(c=>c.mc);
  const f=sort?(c=>sort==='age'?-c.created:sort==='progress'?prog(c):c[sort]):key;const d=sort?dir:-1;
  L.sort((a,b)=>{const x=f(a),y=f(b);return typeof x==='string'?d*x.localeCompare(y):d*(x-y)});
  return {total:L.length,items:L.slice(offset,offset+limit)};
}
function quote(side,id,amount){const c=find(id);if(!c||!amount)return null;
  const usd=side==='buy'?amount*SOL:amount*c.price;const impact=Math.min(30,usd/c.liq*50);const fee=usd*.01;
  return side==='buy'?{out:(usd-fee)/c.price*(1-impact/100),unit:c.ticker,impact,feeUsd:fee,usd}:{out:(usd-fee)/SOL*(1-impact/100),unit:'SOL',impact,feeUsd:fee,usd}}
window.CapMock={
  getPlatformStats:async()=>stats(), listCoins:async o=>list(o), getCoin:async id=>find(id), getCandles:async(id,tf)=>candles(id,tf),
  getTrades:async id=>(id==='all'||!id?trades.all:trades[(find(id)||{}).id]||[]).slice(), getHolders:async id=>holders(id),
  subscribe(e,cb){(subs[e]=subs[e]||[]).push(cb);start();return()=>{subs[e]=subs[e].filter(f=>f!==cb)}},
  quote:async(s,id,a)=>quote(s,id,a), trade:async()=>({ok:false,demo:true}),
  helpers:{grad,prog,short,TF}
};
})();
