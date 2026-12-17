// Mock data source: the markets tradable on Capital funded accounts. Deterministic seed + live random walk.
// Replace with real price feeds (Pyth / onchain pools) and the Capital program via adapter.js.
(function(){
const C=window.CapConfig;
function rng(s){let h=1779033703^s.length;for(let i=0;i<s.length;i++){h=Math.imul(h^s.charCodeAt(i),3432918353);h=h<<13|h>>>19}return()=>{h=Math.imul(h^h>>>16,2246822507);h=Math.imul(h^h>>>13,3266489909);return((h^=h>>>16)>>>0)/4294967296}}
const B58='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const addr=(r,n=44)=>Array.from({length:n},()=>B58[Math.floor(r()*58)]).join('');
const short=a=>a.slice(0,4)+'…'+a.slice(-4);
const CLS={stock:{label:'Tokenized stock',lev:5,src:'Pyth',vol:.0011,cap:'50% of balance',fills:'Oracle price + spread'},crypto:{label:'Crypto',lev:10,src:'Pyth',vol:.0019,cap:'100% of balance',fills:'Oracle price + spread'},meme:{label:'Memecoin',lev:2,src:'Onchain pools',vol:.0055,cap:'25% of balance',fills:'Real pool price + slippage'}};
// [name, ticker, class, example price, example market cap ($B), hue]
const LIST=[
 ['NVIDIA','NVDAx','stock',182.4,4450,88],['Tesla','TSLAx','stock',428.9,1380,0],['Apple','AAPLx','stock',236.1,3520,210],['Microsoft','MSFTx','stock',478.2,3550,200],['Amazon','AMZNx','stock',226.7,2410,32],['Alphabet','GOOGLx','stock',191.3,2320,140],['Meta','METAx','stock',712.5,1790,215],['Strategy','MSTRx','stock',341.7,96,24],['Coinbase','COINx','stock',298.3,76,225],['Robinhood','HOODx','stock',108.6,96,75],['S&P 500 ETF','SPYx','stock',688.4,640,350],['Nasdaq 100 ETF','QQQx','stock',604.9,360,185],
 ['Bitcoin','BTC','crypto',104250,2070,36],['Ethereum','ETH','crypto',3920,472,230],['Solana','SOL','crypto',212.6,116,265],['XRP','XRP','crypto',2.41,140,205],['BNB','BNB','crypto',702.3,98,45],['Dogecoin','DOGE','crypto',0.312,46,42],['Hyperliquid','HYPE','crypto',38.4,12.8,165],['Sui','SUI','crypto',3.62,12.1,195],['Chainlink','LINK','crypto',22.8,15.2,222],['Avalanche','AVAX','crypto',38.1,16.4,355],['Jupiter','JUP','crypto',0.94,3.0,150],
 ['Bonk','BONK','meme',0.0000284,2.2,28],['dogwifhat','WIF','meme',1.92,1.9,20],['Pepe','PEPE','meme',0.0000192,8.1,110],['Popcat','POPCAT','meme',0.88,0.86,48],['Fartcoin','FARTCOIN','meme',1.31,1.31,95],['Pudgy Penguins','PENGU','meme',0.031,1.95,200],['Moo Deng','MOODENG','meme',0.21,0.21,330],['SPX6900','SPX','meme',1.12,1.04,0]];
const now=Date.now();
const markets=LIST.map(([name,ticker,kind,price,mcB,hue])=>{
  const r=rng(ticker),k=CLS[kind];
  const spark=[];let v=1;for(let i=0;i<30;i++){v*=1+(r()-.48)*k.vol*9;spark.push(v)}
  const w={stock:1,crypto:1.6,meme:.5}[kind]*(0.4+r()*1.4)*(1+Math.log10(1+mcB)/2);
  return {id:ticker.toUpperCase(),name,ticker,kind,hue,cls:k.label,lev:k.lev,src:k.src,hours:'24/7',sizeCap:k.cap,fills:k.fills,
    price,open:price/(spark[29]/spark[0]),supply:mcB*1e9/price,mc:mcB*1e9,
    vol24:Math.round(w*190000),volAll:Math.round(w*190000*(40+r()*30)),oi:Math.round(w*62000),traders:Math.round(20+w*70),trades24:Math.round(w*420),
    ch5m:(r()-.5)*k.vol*300,ch1h:(r()-.48)*k.vol*900,ch24:(spark[29]/spark[0]-1)*100,hi24:price*(1+k.vol*14),lo24:price*(1-k.vol*13),spark};
});
const byId=Object.fromEntries(markets.map(m=>[m.id,m]));
const find=id=>byId[String(id||'').toUpperCase()]||null;
const g=rng('capital-v3');
const wallets=Array.from({length:60},()=>addr(g));
const SIZES=[1000,2500,5000,5000,10000,10000,25000,50000];
const trades={all:[]};
function mkTrade(m,t){return {id:m.id,ticker:m.ticker,hue:m.hue,kind:m.kind,side:Math.random()<.55?'long':'short',usd:SIZES[Math.floor(Math.random()*SIZES.length)],lev:1+Math.floor(Math.random()*m.lev),price:m.price,wallet:wallets[Math.floor(Math.random()*wallets.length)],t:t||Date.now()}}
markets.forEach(m=>{trades[m.id]=[];for(let k=0;k<30;k++)trades[m.id].push(mkTrade(m,now-k*(25e3+Math.random()*120e3)))});
for(let k=0;k<30;k++)trades.all.push(mkTrade(markets[Math.floor(Math.random()*markets.length)],now-k*4000));
const subs={};const emit=(e,d)=>(subs[e]||[]).forEach(f=>{try{f(d)}catch(_){}});
let paidOut=2481900,funded=1874;
function stats(){const s={vol24:0,volAll:0,oi:0,markets:markets.length,funded,trades24:0,paidOut};
  markets.forEach(m=>{s.vol24+=m.vol24;s.volAll+=m.volAll;s.oi+=m.oi;s.trades24+=m.trades24});
  s.ch={vol24:8.4,volAll:2.1,oi:3.7,markets:0,funded:5.3,trades24:11.8,paidOut:12.4};return s}
let timer=null;
function start(){if(timer)return;timer=setInterval(()=>{
  if(document.hidden)return;
  markets.forEach(m=>{const k=CLS[m.kind],d=(Math.random()-.5)*2*k.vol*.55-Math.log(m.price/m.open/(1+m.spark[29]/m.spark[0]-1))*.002;
    m.price*=1+d;m.mc=m.price*m.supply;m.hi24=Math.max(m.hi24,m.price);m.lo24=Math.min(m.lo24,m.price);
    m.ch5m=m.ch5m*.98+d*100;m.ch1h=m.ch1h*.995+d*100;m.ch24+=d*100;m._d=d;
    if(Math.random()<.12){m.spark.push(m.spark[m.spark.length-1]*(1+d*4));if(m.spark.length>40)m.spark.shift()}
    emit('tick',{id:m.id,price:m.price,dir:d>=0?1:-1,market:m})});
  const n=1+Math.floor(Math.random()*3);
  for(let i=0;i<n;i++){const m=markets[Math.floor(Math.random()*markets.length)],tr=mkTrade(m);
    m.vol24+=tr.usd;m.volAll+=tr.usd;m.trades24++;m.oi=Math.max(20000,m.oi+(Math.random()-.45)*tr.usd*.3);
    trades[m.id].unshift(tr);trades[m.id].length=Math.min(trades[m.id].length,60);trades.all.unshift(tr);trades.all.length=Math.min(trades.all.length,50);emit('trade',tr)}
  if(Math.random()<.25)paidOut+=Math.round(300+Math.random()*4000);if(Math.random()<.05)funded++;
  emit('stats',stats());
},1000)}
const TF={'1m':60,'5m':300,'15m':900,'1h':3600,'4h':14400,'1D':86400};
function candles(id,tf){const m=find(id);if(!m)return[];const step=TF[tf]||300,r=rng(m.id+tf),n=260,vol=CLS[m.kind].vol*Math.sqrt(step/60)*1.1;
  const end=Math.floor(Date.now()/1000/step)*step,out=[];let close=m.price;
  for(let i=0;i<n;i++){const drift=(r()-.515)*2*vol,open=close/(1+drift),hi=Math.max(open,close)*(1+r()*vol*.7),lo=Math.min(open,close)*(1-r()*vol*.7);
    out.unshift({time:end-i*step,open,high:hi,low:lo,close,volume:Math.round(m.vol24/(86400/step)*(0.3+r()*1.6))});close=open}
  return out}
function list({tab='all',sort,dir=-1,q='',offset=0,limit=50}={}){
  let L=markets.slice();
  if(['stock','crypto','meme'].includes(tab))L=L.filter(m=>m.kind===tab);
  if(q){const s=q.toLowerCase();L=L.filter(m=>m.name.toLowerCase().includes(s)||m.ticker.toLowerCase().includes(s))}
  const key={gainers:m=>m.ch24,losers:m=>-m.ch24,volume:m=>m.vol24,movers:m=>Math.abs(m.ch24)}[tab];
  if(sort){L.sort((a,b)=>{const x=a[sort],y=b[sort];return typeof x==='string'?dir*x.localeCompare(y):dir*(x-y)})}
  else if(key)L.sort((a,b)=>key(b)-key(a));
  return {total:L.length,items:L.slice(offset,offset+limit)}}
function quote(side,id,usd,lev){const m=find(id);if(!m||!usd)return null;lev=Math.min(lev||1,m.lev);
  const spread={stock:.0004,crypto:.0003,meme:.004}[m.kind],entry=m.price*(1+(side==='long'?1:-1)*spread);
  return {entry,margin:usd/lev,feeUsd:usd*.0005,liq:entry*(1+(side==='long'?-1:1)*(1/lev)*.9),units:usd/entry}}
window.CapMock={
  getPlatformStats:async()=>stats(), listMarkets:async o=>list(o), getMarket:async id=>find(id), getCandles:async(id,tf)=>candles(id,tf),
  getTrades:async id=>(id==='all'||!id?trades.all:trades[(find(id)||{}).id]||[]).slice(),
  subscribe(e,cb){(subs[e]=subs[e]||[]).push(cb);start();return()=>{subs[e]=subs[e].filter(f=>f!==cb)}},
  quote:async(s,id,usd,lev)=>quote(s,id,usd,lev), trade:async()=>({ok:false,demo:true}),
  helpers:{short,TF,CLS,wallets}
};
})();
