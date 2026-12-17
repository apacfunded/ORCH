// Coin page: header, chart, buy/sell, bonding, trades/holders/info
(function(){
const {$,$$,usd,num,pct,ago,short,icon,toast,copy}=Cap,H=CapAPI.helpers,CFG=CapConfig,ROOT=document.body.dataset.root||'',LC=window.LightweightCharts;
const id=new URLSearchParams(location.search).get('c');
CapAPI.getCoin(id).then(async c=>{
  if(!c){$('#coin').innerHTML=`<div class="box" style="text-align:center;padding:64px 20px"><h2 style="margin-bottom:10px">Coin not found</h2><p style="color:var(--mute);margin-bottom:20px">That ticker or address isn't listed on Capital.</p><a class="btn primary" href="${ROOT}coins/">Back to all coins</a></div>`;return}
  document.title=`${c.name} ($${c.ticker}) — Capital`;
  $('#h-ic').innerHTML=icon(c,64);$('#h-name').innerHTML=`${c.name} <span class="mono">$${c.ticker}</span>`;
  $('#h-meta').innerHTML=`<span class="mono">${short(c.mint)}</span><button class="cpy mono" id="cp">Copy CA</button><span>by <span class="mono">${short(c.creator)}</span></span><span>${ago(c.created)} old</span>${H.grad(c)?'<span class="badge">Graduated</span>':`<span class="tag mono">Bonding ${H.prog(c).toFixed(0)}%</span>`}<a class="tag" href="#" data-soc>X</a><a class="tag" href="#" data-soc>Telegram</a><a class="tag" href="#" data-soc>Website</a>`;
  $('#cp').onclick=()=>copy(c.mint);$$('[data-soc]').forEach(a=>a.onclick=e=>{e.preventDefault();toast('Example coin. No socials linked.')});
  $('#share').onclick=()=>copy(location.href);
  const CH=[['Price','price',()=>Cap.price(c.price)],['Market cap','mc',()=>usd(c.mc)],['24h volume','vol',()=>usd(c.vol24)],['Liquidity','liq',()=>usd(c.liq)],['Holders','hold',()=>num(c.holders)],['24h change','ch',()=>pct(c.ch24)],['ATH','ath',()=>usd(c.ath)],['Supply','sup',()=>'1B']];
  $('#chips').innerHTML=CH.map(([l,k,f])=>`<div class="chip-s"><small>${l}</small><b data-c="${k}">${f()}</b></div>`).join('');
  const chipUpd=()=>CH.forEach(([,k,f])=>{$(`[data-c=${k}]`).innerHTML=f()});
  // bonding
  const bond=()=>{const p=H.prog(c);$('#bond').innerHTML=H.grad(c)?`<div class="lbl">Bonding curve</div><p style="margin:8px 0"><span class="badge">Graduated</span></p><p style="font-size:13px;color:var(--mute)">This coin filled its curve and now trades from a liquidity pool.</p>`:`<div class="lbl" style="display:flex;justify-content:space-between"><span>Bonding curve</span><span class="mono" style="color:var(--text)">${p.toFixed(1)}%</span></div><div class="track" style="margin:10px 0"><i class="stripes" style="width:${p}%"></i></div><div class="kv mono"><div>SOL in curve<b>${(c.liq/CFG.SOL_USD).toFixed(1)} SOL</b></div><div>Graduates at<b>${usd(CFG.GRAD_MC)} MC</b></div><div>To go<b>${usd(Math.max(0,CFG.GRAD_MC-c.mc))}</b></div></div>`};bond();
  // chart
  let tf='5m',mode='price',data=[],cs,vs,chart;
  const k=()=>mode==='mc'?c.supply:1;
  if(LC){
    chart=LC.createChart($('#chart'),{autoSize:true,layout:{background:{color:'#0c0e11'},textColor:'#8b939e',fontFamily:'IBM Plex Mono, monospace',fontSize:12,attributionLogo:true},grid:{vertLines:{color:'#1a1e24'},horzLines:{color:'#1a1e24'}},
      crosshair:{mode:0,vertLine:{color:'#c8f169',labelBackgroundColor:'#3a4a12'},horzLine:{color:'#c8f169',labelBackgroundColor:'#3a4a12'}},timeScale:{timeVisible:true,secondsVisible:false,borderColor:'#1f242b'},rightPriceScale:{borderColor:'#1f242b'}});
    cs=chart.addSeries(LC.CandlestickSeries,{upColor:'#2fd38a',downColor:'#ff5468',borderVisible:false,wickUpColor:'#2fd38a',wickDownColor:'#ff5468',priceFormat:{type:'custom',minMove:1e-12,formatter:v=>mode==='mc'?usd(v):Cap.price(v)}});
    vs=chart.addSeries(LC.HistogramSeries,{priceFormat:{type:'volume'},priceScaleId:'vol'});chart.priceScale('vol').applyOptions({scaleMargins:{top:.82,bottom:0}});
  }else $('#chart').innerHTML='<p style="padding:40px;color:var(--mute)">Chart could not load. Refresh to try again.</p>';
  const map=d=>({time:d.time,open:d.open*k(),high:d.high*k(),low:d.low*k(),close:d.close*k()});
  const vol=d=>({time:d.time,value:d.volume,color:d.close>=d.open?'rgba(47,211,138,.35)':'rgba(255,84,104,.35)'});
  async function load(){data=await CapAPI.getCandles(c.id,tf);if(!cs)return;cs.setData(data.map(map));vs.setData(data.map(vol));chart.timeScale().fitContent()}
  $$('#tfs button').forEach(b=>b.onclick=()=>{$$('#tfs button').forEach(x=>x.setAttribute('aria-selected',x===b));tf=b.dataset.tf;load()});
  $$('#mode button').forEach(b=>b.onclick=()=>{$$('#mode button').forEach(x=>x.setAttribute('aria-selected',x===b));mode=b.dataset.m;load()});
  await load();
  // trade panel
  let side='buy',wallet=null;const amt=$('#amt');
  const QB={buy:[['0.1',.1],['0.5',.5],['1',1],['5',5]],sell:[['25%',.25],['50%',.5],['75%',.75],['100%',1]]};
  async function quote(){const a=parseFloat(amt.value)||0,q=await CapAPI.quote(side,c.id,side==='buy'?a:a);
    $('#q-out').textContent=q?(side==='buy'?num(q.out)+' '+c.ticker:q.out.toFixed(3)+' SOL'):'—';$('#q-imp').innerHTML=q?`<span class="${q.impact>5?'down':''}">${q.impact.toFixed(2)}%</span>`:'—';$('#q-fee').textContent=q?usd(q.feeUsd,2):'—'}
  function setSide(s){side=s;$$('#bs button').forEach(x=>x.setAttribute('aria-selected',x.dataset.s===s));$('#unit').textContent=s==='buy'?'SOL':c.ticker;amt.value=s==='buy'?'1':'';amt.placeholder=s==='buy'?'0.0':'Amount of '+c.ticker;
    $('#quick').innerHTML=QB[s].map(([l,v])=>`<button class="mono" data-v="${v}">${l}${s==='buy'?' SOL':''}</button>`).join('');const g=$('#go');g.className='go-btn '+(s==='buy'?'b':'s');g.textContent=wallet?(s==='buy'?'Buy ':'Sell ')+'$'+c.ticker:'Connect wallet';quote()}
  $('#quick').onclick=e=>{const b=e.target.closest('button');if(!b)return;if(side==='buy')amt.value=b.dataset.v;else{if(!wallet){toast('Connect a wallet to sell a share of your balance.');return}amt.value='0'}quote()};
  $$('#bs button').forEach(b=>b.onclick=()=>setSide(b.dataset.s));amt.oninput=quote;setSide('buy');
  async function connect(){const p=window.solana||window.phantom&&window.phantom.solana||window.solflare;
    if(!p){toast('No Solana wallet found. Install Phantom or Solflare, then reload.');return}
    try{const r=await p.connect();wallet=(r&&r.publicKey||p.publicKey).toString();$('#wal').innerHTML=`<span class="mono">${short(wallet)}</span><span class="mono" id="bal">…</span>`;setSide(side);
      try{const res=await fetch('https://api.mainnet-beta.solana.com',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getBalance',params:[wallet]})}).then(r=>r.json());$('#bal').textContent=(res.result.value/1e9).toFixed(3)+' SOL'}catch(_){$('#bal').textContent='Balance unavailable'}
    }catch(_){toast('Wallet connection was cancelled.')}}
  $('#go').onclick=async()=>{if(!wallet)return connect();const r=await CapAPI.trade(side,c.id,parseFloat(amt.value)||0);if(r.demo)toast('Trading opens at launch. No transaction was sent.')};
  // tabs
  const trow=t=>`<tr><td class="mono">${short(t.wallet)}</td><td class="${t.side==='buy'?'up':'down'}">${t.side==='buy'?'Buy':'Sell'}</td><td class="mono">${t.sol.toFixed(2)}</td><td class="mono">${num(t.tokens)}</td><td class="mono">${usd(t.mc)}</td><td class="mono">${ago(t.t)} ago</td><td class="mono" style="color:var(--dim)">${t.tx.slice(0,6)}…</td></tr>`;
  const panes={
    async trades(){const a=await CapAPI.getTrades(c.id);return`<div class="tbl-wrap" style="border:0;border-radius:0"><table class="ctable"><thead><tr><th>Wallet</th><th>Type</th><th>SOL</th><th>${c.ticker}</th><th>MC</th><th>Time</th><th>Tx</th></tr></thead><tbody id="trb">${a.slice(0,25).map(trow).join('')}</tbody></table></div>`},
    async holders(){const a=await CapAPI.getHolders(c.id);return`<div class="tbl-wrap" style="border:0;border-radius:0"><table class="ctable"><thead><tr><th>#</th><th>Wallet</th><th>Share</th><th></th></tr></thead><tbody>${a.map((h,i)=>`<tr><td class="mono" style="color:var(--dim)">${i+1}</td><td class="mono">${short(h.wallet)} ${h.label?`<span class="tag">${h.label}</span>`:''}</td><td class="mono">${h.pct.toFixed(2)}%</td><td><div class="hbar"><i style="width:${Math.min(100,h.pct*2)}%"></i></div></td></tr>`).join('')}</tbody></table></div>`},
    async info(){return`<div style="padding:20px;display:grid;gap:14px"><p>${c.desc}</p><div class="kv mono" style="max-width:520px"><div>Contract<b>${short(c.mint)}</b></div><div>Creator<b>${short(c.creator)}</b></div><div>Total supply<b>1,000,000,000</b></div><div>Created<b>${new Date(c.created).toLocaleString()}</b></div><div>Creator fee<b>1%</b></div><div>Graduates at<b>${usd(CFG.GRAD_MC)} MC</b></div></div></div>`}};
  let pane='trades';
  async function show(p){pane=p;$$('#subtabs button').forEach(x=>x.setAttribute('aria-selected',x.dataset.p===p));$('#pane').innerHTML=await panes[p]()}
  $$('#subtabs button').forEach(b=>b.onclick=()=>show(b.dataset.p));show('trades');
  // related
  CapAPI.listCoins({tab:'trending',limit:9}).then(({items})=>{$('#related').innerHTML=items.filter(x=>x.id!==c.id).slice(0,8).map(x=>`<a class="ccard" href="${ROOT}coin/?c=${x.ticker}"><span class="coin-c">${icon(x,36)}<span><b>${x.name}</b><i class="mono">$${x.ticker}</i></span></span><span class="mono" style="font-size:13px;color:var(--mute)">MC ${usd(x.mc)} · ${pct(x.ch24)}</span></a>`).join('')});
  // live
  CapAPI.subscribe('tick',t=>{if(t.id!==c.id)return;chipUpd();bond();
    if(cs&&data.length){const step=H.TF[tf],now=Math.floor(Date.now()/1000/step)*step;let l=data[data.length-1];
      if(now>l.time){l={time:now,open:l.close,high:c.price,low:c.price,close:c.price,volume:0};data.push(l)}
      l.close=c.price;l.high=Math.max(l.high,c.price);l.low=Math.min(l.low,c.price);cs.update(map(l));vs.update(vol(l))}});
  CapAPI.subscribe('trade',t=>{if(t.id!==c.id||pane!=='trades')return;const b=$('#trb');if(!b)return;b.insertAdjacentHTML('afterbegin',trow(t));while(b.children.length>25)b.lastChild.remove()});
});
})();
