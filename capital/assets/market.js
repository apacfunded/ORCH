// Market page: header, live chart, long/short ticket, trades, rules
(function(){
const {$,$$,usd,num,pct,ago,short,icon,toast,copy}=Cap,H=CapAPI.helpers,ROOT=document.body.dataset.root||'',LC=window.LightweightCharts;
const id=new URLSearchParams(location.search).get('m')||'BTC';
const KC={stock:'var(--stock)',crypto:'var(--crypto)',meme:'var(--meme)'};
CapAPI.getMarket(id).then(async m=>{
  if(!m){$('#market').innerHTML=`<div class="box" style="text-align:center;padding:64px 20px"><h2 style="margin-bottom:10px">Market not found</h2><p style="color:var(--mute);margin-bottom:20px">That ticker isn't listed on Capital.</p><a class="btn primary" href="${ROOT}markets/">Back to all markets</a></div>`;return}
  document.title=`${m.name} (${m.ticker}) — Capital`;
  $('#h-ic').innerHTML=icon(m,64);$('#h-name').innerHTML=`${m.name} <span class="mono">${m.ticker}</span>`;
  $('#h-meta').innerHTML=`<span class="tag mono"><span class="cls" style="background:${KC[m.kind]}"></span>${m.cls}</span><span class="tag mono">${m.lev}x max</span><span class="tag mono">${m.src}</span><span class="tag mono">${m.hours}</span>`;
  $('#share').onclick=()=>copy(location.href);
  $('#h-px').innerHTML=`<span id="px">${Cap.price(m.price)}</span><small id="pxc">${pct(m.ch24)} 24h</small>`;
  const CH=[['24h high','hi',()=>Cap.price(m.hi24)],['24h low','lo',()=>Cap.price(m.lo24)],['Market cap','mc',()=>usd(m.mc)],['24h vol on Capital','vol',()=>usd(m.vol24)],['Open interest','oi',()=>usd(m.oi)],['Traders','tr',()=>num(m.traders)],['Max size','sz',()=>m.sizeCap],['Fills','fl',()=>m.fills]];
  $('#chips').innerHTML=CH.map(([l,k,f])=>`<div class="chip-s"><small>${l}</small><b data-c="${k}" style="${k==='sz'||k==='fl'?'font-size:12px;white-space:normal':''}">${f()}</b></div>`).join('');
  const upd=()=>{CH.slice(0,6).forEach(([,k,f])=>{$(`[data-c=${k}]`).innerHTML=f()});$('#px').innerHTML=Cap.price(m.price);$('#pxc').innerHTML=pct(m.ch24)+' 24h'};
  // chart
  let tf='5m',data=[],cs,vs,chart;
  if(LC){
    chart=LC.createChart($('#chart'),{autoSize:true,layout:{background:{color:'#0c0e11'},textColor:'#8b939e',fontFamily:'IBM Plex Mono, monospace',fontSize:12},grid:{vertLines:{color:'#1a1e24'},horzLines:{color:'#1a1e24'}},
      crosshair:{mode:0,vertLine:{color:'#c8f169',labelBackgroundColor:'#3a4a12'},horzLine:{color:'#c8f169',labelBackgroundColor:'#3a4a12'}},timeScale:{timeVisible:true,secondsVisible:false,borderColor:'#1f242b'},rightPriceScale:{borderColor:'#1f242b'}});
    cs=chart.addSeries(LC.CandlestickSeries,{upColor:'#2fd38a',downColor:'#ff5468',borderVisible:false,wickUpColor:'#2fd38a',wickDownColor:'#ff5468',priceFormat:{type:'custom',minMove:1e-12,formatter:v=>Cap.price(v)}});
    vs=chart.addSeries(LC.HistogramSeries,{priceFormat:{type:'volume'},priceScaleId:'vol'});chart.priceScale('vol').applyOptions({scaleMargins:{top:.82,bottom:0}});
  }else $('#chart').innerHTML='<p style="padding:40px;color:var(--mute)">Chart could not load. Refresh to try again.</p>';
  const vol=d=>({time:d.time,value:d.volume,color:d.close>=d.open?'rgba(47,211,138,.35)':'rgba(255,84,104,.35)'});
  async function load(){data=await CapAPI.getCandles(m.id,tf);if(!cs)return;cs.setData(data);vs.setData(data.map(vol));chart.timeScale().fitContent()}
  $$('#tfs button').forEach(b=>b.onclick=()=>{$$('#tfs button').forEach(x=>x.setAttribute('aria-selected',x===b));tf=b.dataset.tf;load()});
  await load();
  // ticket
  let side='long',size=10000,lev=Math.min(2,m.lev);
  $('#lev').innerHTML=Array.from({length:m.lev},(_,i)=>`<option value="${i+1}" ${i+1===lev?'selected':''}>${i+1}x</option>`).join('');
  async function quote(){const q=await CapAPI.quote(side,m.id,size,lev);$('#q-entry').innerHTML=Cap.price(q.entry);$('#q-margin').textContent=usd(q.margin,0);$('#q-liq').innerHTML=lev>1?Cap.price(q.liq):'None at 1x';$('#q-fee').textContent=usd(q.feeUsd,2);
    const g=$('#go');g.className='go-btn '+(side==='long'?'b':'s');g.textContent=(side==='long'?'Long ':'Short ')+m.ticker}
  $$('#bs button').forEach(b=>b.onclick=()=>{side=b.dataset.s;$$('#bs button').forEach(x=>x.setAttribute('aria-selected',x===b));quote()});
  $$('#quick button').forEach(b=>b.onclick=()=>{size=+b.dataset.v;$$('#quick button').forEach(x=>x.setAttribute('aria-pressed',x===b));quote()});
  $('#lev').onchange=e=>{lev=+e.target.value;quote()};quote();
  $('#go').onclick=async()=>{const r=await CapAPI.trade(side,m.id,size,lev);if(r.demo)toast('Trading opens at launch. No order was placed.')};
  // tabs
  const trow=t=>`<tr><td class="mono">${short(t.wallet)}</td><td class="${t.side==='long'?'up':'down'}">${t.side==='long'?'Long':'Short'}</td><td class="mono">${usd(t.usd,0)}</td><td class="mono">${t.lev}x</td><td class="mono">${Cap.price(t.price)}</td><td class="mono">${ago(t.t)} ago</td></tr>`;
  const panes={
    async trades(){const a=await CapAPI.getTrades(m.id);return`<div class="tbl-wrap" style="border:0;border-radius:0"><table class="ctable"><thead><tr><th>Funded trader</th><th>Side</th><th>Size</th><th>Lev</th><th>Entry</th><th>Time</th></tr></thead><tbody id="trb">${a.slice(0,20).map(trow).join('')}</tbody></table></div>`},
    async rules(){return`<div style="padding:20px"><div class="kv mono" style="max-width:560px"><div>Asset class<b>${m.cls}</b></div><div>Max leverage<b>${m.lev}x</b></div><div>Max size per market<b>${m.sizeCap}</b></div><div>Fills<b>${m.fills}</b></div><div>Price source<b>${m.src}</b></div><div>Min hold time<b>${m.kind==='meme'?'60 seconds':'None'}</b></div><div>Hours<b>24/7</b></div></div><p class="fine"><a href="${ROOT}rules/" style="color:var(--accent)">See all trading rules →</a></p></div>`}};
  let pane='trades';
  async function show(p){pane=p;$$('#subtabs button').forEach(x=>x.setAttribute('aria-selected',x.dataset.p===p));$('#pane').innerHTML=await panes[p]()}
  $$('#subtabs button').forEach(b=>b.onclick=()=>show(b.dataset.p));show('trades');
  CapAPI.listMarkets({tab:m.kind,limit:12}).then(({items})=>{$('#related').innerHTML=items.filter(x=>x.id!==m.id).slice(0,8).map(x=>`<a class="ccard" href="${ROOT}market/?m=${x.ticker}"><span class="coin-c">${icon(x,36)}<span><b>${x.name}</b><i class="mono">${x.ticker}</i></span></span><span class="mono" style="font-size:13px;color:var(--mute)">${Cap.price(x.price)} · ${pct(x.ch24)}</span></a>`).join('')});
  // live
  let n=0;CapAPI.subscribe('tick',t=>{if(t.id!==m.id)return;upd();if(++n%3===0)quote();
    if(cs&&data.length){const step=H.TF[tf],now=Math.floor(Date.now()/1000/step)*step;let l=data[data.length-1];
      if(now>l.time){l={time:now,open:l.close,high:m.price,low:m.price,close:m.price,volume:0};data.push(l)}
      l.close=m.price;l.high=Math.max(l.high,m.price);l.low=Math.min(l.low,m.price);cs.update(l);vs.update(vol(l))}});
  CapAPI.subscribe('trade',t=>{if(t.id!==m.id||pane!=='trades')return;const b=$('#trb');if(!b)return;b.insertAdjacentHTML('afterbegin',trow(t));while(b.children.length>20)b.lastChild.remove()});
});
})();
