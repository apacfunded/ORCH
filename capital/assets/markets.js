// Markets page: platform totals, top movers, every tradable market, live trades
(function(){
const {$,$$,usd,num,pct,ago,short,icon,spark}=Cap,ROOT=document.body.dataset.root||'';
const href=m=>`${ROOT}market/?m=${m.ticker}`;
const KC={stock:'var(--stock)',crypto:'var(--crypto)',meme:'var(--meme)'};
const st={tab:'all',sort:null,dir:-1,q:'',view:innerWidth<760?'grid':'table'};
const TOT=[['vol24','24h volume',usd],['volAll','Total volume',usd],['oi','Open interest',usd],['markets','Markets',num],['funded','Funded accounts',num],['trades24','24h trades',num],['paidOut','Paid out to traders',usd]];
function totals(s){$('#totals').innerHTML=TOT.map(([k,l,f],i)=>{let v=1,a=[];for(let j=0;j<16;j++){v*=1+(Math.sin(i*7+j*1.7)+.35)*.03;a.push(v)}return`<div class="tot"><small>${l}</small><strong data-t="${k}">${f(s[k])}</strong><span class="chip mono ${s.ch[k]?'up':''}" ${s.ch[k]?'':'style="color:var(--dim)"'}>${s.ch[k]?'+'+s.ch[k].toFixed(1)+'% 24h':'3 classes'}</span>${spark(a,56,20,'#c8f169')}</div>`}).join('')}
function totalsUpd(s){TOT.forEach(([k,,f])=>{const e=$(`[data-t=${k}]`);if(e)e.textContent=f(s[k])})}
const cls=m=>`<span class="tag mono"><span class="cls" style="background:${KC[m.kind]}"></span>${m.cls}</span>`;
async function movers(){const {items}=await CapAPI.listMarkets({tab:'movers',limit:3});
  $('#koth').innerHTML=items.map((m,i)=>`<a class="kcard" href="${href(m)}" data-id="${m.id}">${icon(m,56)}<div style="min-width:0"><h3>${m.name}<span class="mono">${m.ticker}</span></h3><div class="m mono"><span data-f="price">${Cap.price(m.price)}</span><span data-f="ch24">${pct(m.ch24)}</span><span>${m.lev}x max</span></div>${spark(m.spark,180,30)}</div><span class="crown mono">◆ Top mover ${i+1}</span></a>`).join('')}
const COLS=[['#',null],['Market','name'],['Class','kind'],['Price','price',1],['5m','ch5m',1],['1h','ch1h',1],['24h','ch24',1],['Market cap','mc',1],['24h vol','vol24',1],['Open interest','oi',1],['Max lev','lev',1],['Trend',null],['',null]];
function row(m,i){return`<tr data-id="${m.id}" tabindex="0"><td class="mono" style="color:var(--dim)">${i+1}</td><td><span class="coin-c">${icon(m,30)}<span><b>${m.name}</b><i class="mono">${m.ticker}</i></span></span></td><td>${cls(m)}</td><td class="num mono" data-f="price">${Cap.price(m.price)}</td><td class="num mono" data-f="ch5m">${pct(m.ch5m)}</td><td class="num mono" data-f="ch1h">${pct(m.ch1h)}</td><td class="num mono" data-f="ch24">${pct(m.ch24)}</td><td class="num mono" data-f="mc">${usd(m.mc)}</td><td class="num mono" data-f="vol24">${usd(m.vol24)}</td><td class="num mono" data-f="oi">${usd(m.oi)}</td><td class="num mono">${m.lev}x</td><td>${spark(m.spark.slice(-24))}</td><td><a class="btn primary sm" href="${href(m)}">Trade</a></td></tr>`}
function card(m){return`<a class="ccard" href="${href(m)}" data-id="${m.id}"><span class="coin-c">${icon(m,40)}<span><b>${m.name}</b><i class="mono">${m.ticker}</i></span><span class="mono" style="margin-left:auto" data-f="ch24">${pct(m.ch24)}</span></span><span class="mono" style="font-size:22px" data-f="price">${Cap.price(m.price)}</span>${spark(m.spark,220,36)}<dl class="mono"><div><dt>Vol</dt><dd data-f="vol24">${usd(m.vol24)}</dd></div><div><dt>OI</dt><dd data-f="oi">${usd(m.oi)}</dd></div><div><dt>Max</dt><dd>${m.lev}x</dd></div></dl>${cls(m)}<span class="btn primary sm">Trade</span></a>`}
async function render(){
  const {items,total}=await CapAPI.listMarkets(st),out=$('#list');
  if(!items.length){out.innerHTML=`<div class="box" style="text-align:center;padding:48px 20px"><h3 style="margin-bottom:8px">No markets match that search</h3><p style="color:var(--mute);margin-bottom:16px">Try a ticker like BTC or NVDA.</p><button class="btn ghost" id="clr">Clear search</button></div>`;$('#clr').onclick=()=>{st.q='';$('#q').value='';render()};$('#count').textContent='';return}
  if(st.view==='table')out.innerHTML=`<div class="tbl-wrap"><table class="ctable"><thead><tr>${COLS.map(([l,k,n])=>`<th class="${n?'num':''} ${st.sort===k&&k?'sorted':''}" ${k?`data-k="${k}" role="button" tabindex="0"`:''}>${l}${st.sort===k&&k?(st.dir<0?' ↓':' ↑'):''}</th>`).join('')}</tr></thead><tbody>${items.map(row).join('')}</tbody></table></div>`;
  else out.innerHTML=`<div class="cgrid">${items.map(card).join('')}</div>`;
  $('#count').textContent=`${total} markets`;
}
$('#list').addEventListener('click',e=>{const th=e.target.closest('th[data-k]');if(th){const k=th.dataset.k;if(st.sort===k)st.dir*=-1;else{st.sort=k;st.dir=(k==='name'||k==='kind')?1:-1}render();return}
  const tr=e.target.closest('tr[data-id]');if(tr&&!e.target.closest('a'))location.href=`${ROOT}market/?m=${tr.dataset.id}`});
$('#list').addEventListener('keydown',e=>{if(e.key==='Enter'){const t=e.target.closest('tr[data-id],th[data-k]');if(t)t.click()}});
$$('#tabs button').forEach(b=>b.onclick=()=>{$$('#tabs button').forEach(x=>x.setAttribute('aria-selected',x===b));st.tab=b.dataset.t;st.sort=null;render()});
let qt;$('#q').oninput=e=>{clearTimeout(qt);qt=setTimeout(()=>{st.q=e.target.value.trim();render()},160)};
$$('#view button').forEach(b=>{b.setAttribute('aria-pressed',b.dataset.v===st.view);b.onclick=()=>{st.view=b.dataset.v;$$('#view button').forEach(x=>x.setAttribute('aria-pressed',x===b));render()}});
CapAPI.subscribe('tick',({id,market:m,dir})=>{$$(`[data-id="${id}"]`).forEach(el=>{
  const set=(f,h)=>{const e=$(`[data-f=${f}]`,el);if(e)e.innerHTML=h};set('price',Cap.price(m.price));set('mc',usd(m.mc));set('vol24',usd(m.vol24));set('oi',usd(m.oi));set('ch5m',pct(m.ch5m));set('ch1h',pct(m.ch1h));set('ch24',pct(m.ch24));
  if(el.tagName==='TR'&&Math.random()<.3){el.classList.remove('fu','fd');void el.offsetWidth;el.classList.add(dir>0?'fu':'fd')}})});
CapAPI.subscribe('stats',totalsUpd);
const tf=$('#tfeed');let lastT=0;
const tli=t=>`<li>${icon(t,22)}<span><b class="${t.side==='long'?'up':'down'}" style="font-weight:500">${t.side==='long'?'Long':'Short'}</b> ${t.ticker} <span class="mono" style="color:var(--dim)">${t.lev}x</span><small class="mono">${short(t.wallet)} · ${ago(t.t)} ago</small></span><span class="mono" style="text-align:right">${usd(t.usd,0)}<small>@ ${Cap.price(t.price)}</small></span></li>`;
CapAPI.getTrades('all').then(a=>{tf.innerHTML=a.slice(0,8).map(tli).join('')});
CapAPI.subscribe('trade',t=>{const n=Date.now();if(n-lastT<900)return;lastT=n;tf.insertAdjacentHTML('afterbegin',tli(t));while(tf.children.length>8)tf.lastChild.remove()});
CapAPI.listMarkets({tab:'gainers',limit:5}).then(({items})=>{$('#gainers').innerHTML=items.map(m=>`<a class="coin-c" href="${href(m)}" style="padding:8px 0;border-bottom:1px solid var(--line)">${icon(m,28)}<span><b>${m.name}</b><i class="mono">${m.ticker}</i></span><span class="mono" style="margin-left:auto;font-size:13px">${pct(m.ch24)}</span></a>`).join('')});
CapAPI.getPlatformStats().then(s=>{totals(s);movers();render()});
})();
