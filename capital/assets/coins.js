// Coins page: platform totals, featured, list (table/grid), live trades
(function(){
const {$,$$,usd,num,pct,ago,short,icon,spark,toast,copy}=Cap,H=CapAPI.helpers,ROOT=document.body.dataset.root||'';
const href=c=>`${ROOT}coin/?c=${c.ticker}`;
const st={tab:'trending',sort:null,dir:-1,q:'',mc:'all',age:'all',grad:false,limit:20,view:innerWidth<760?'grid':'table'};
// totals
const TOT=[['vol24','24h volume',usd],['volAll','Total volume',usd],['mc','Market cap',usd],['coins','Coins launched',num],['holders','Total holders',num],['trades24','24h trades',num],['fees','Creator fees paid',usd]];
function totals(s){$('#totals').innerHTML=TOT.map(([k,l,f],i)=>{let v=1,a=[];for(let j=0;j<16;j++){v*=1+(Math.sin(i*7+j*1.7)+.35)*.03;a.push(v)}return`<div class="tot"><small>${l}</small><strong data-t="${k}">${f(s[k])}</strong><span class="chip mono up">+${s.ch[k].toFixed(1)}% 24h</span>${spark(a,56,20,'#c8f169')}</div>`}).join('')}
function totalsUpd(s){TOT.forEach(([k,,f])=>{const e=$(`[data-t=${k}]`);if(e)e.textContent=f(s[k])})}
const bar=c=>H.grad(c)?`<span class="badge">Graduated</span>`:`<div class="prog" title="${H.prog(c).toFixed(0)}% to graduation"><i class="stripes" style="width:${H.prog(c)}%"></i></div>`;
async function koth(){const {items}=await CapAPI.listCoins({tab:'trending',limit:3});
  $('#koth').innerHTML=items.map((c,i)=>`<a class="kcard" href="${href(c)}">${icon(c,56)}<div><h3>${c.name}<span class="mono">$${c.ticker}</span></h3><div class="m mono"><span>MC ${usd(c.mc)}</span><span>Vol ${usd(c.vol24)}</span>${pct(c.ch24)}</div>${bar(c)}</div><span class="crown mono">${i===0?'◆ King of the hill':'#'+(i+1)+' trending'}</span></a>`).join('')}
const COLS=[['#',null],['Coin','name'],['Price','price',1],['5m','ch5m',1],['1h','ch1h',1],['24h','ch24',1],['Market cap','mc',1],['24h vol','vol24',1],['Liquidity','liq',1],['Holders','holders',1],['Age','age',1],['Bonding','progress'],['7d',null],['',null]];
function row(c,i){return`<tr data-id="${c.id}" tabindex="0"><td class="mono" style="color:var(--dim)">${i+1}</td><td><span class="coin-c">${icon(c,30)}<span><b>${c.name}</b><i class="mono">$${c.ticker} · ${short(c.mint)}</i></span><button class="cpy mono" data-copy="${c.mint}" aria-label="Copy contract address">Copy</button></span></td><td class="num mono" data-f="price">${Cap.price(c.price)}</td><td class="num mono" data-f="ch5m">${pct(c.ch5m)}</td><td class="num mono" data-f="ch1h">${pct(c.ch1h)}</td><td class="num mono" data-f="ch24">${pct(c.ch24)}</td><td class="num mono" data-f="mc">${usd(c.mc)}</td><td class="num mono" data-f="vol24">${usd(c.vol24)}</td><td class="num mono">${usd(c.liq)}</td><td class="num mono">${num(c.holders)}</td><td class="num mono">${ago(c.created)}</td><td>${bar(c)}</td><td>${spark(c.spark.slice(-24))}</td><td><a class="btn primary sm" href="${href(c)}">Trade</a></td></tr>`}
function card(c){return`<a class="ccard" href="${href(c)}" data-id="${c.id}"><span class="coin-c">${icon(c,40)}<span><b>${c.name}</b><i class="mono">$${c.ticker}</i></span><span class="mono" style="margin-left:auto" data-f="ch24">${pct(c.ch24)}</span></span><p>${c.desc}</p><dl class="mono"><div><dt>MC</dt><dd data-f="mc">${usd(c.mc)}</dd></div><div><dt>Vol</dt><dd data-f="vol24">${usd(c.vol24)}</dd></div><div><dt>Age</dt><dd>${ago(c.created)}</dd></div></dl>${bar(c)}<span class="mono" style="font-size:12px;color:var(--dim)">by ${short(c.creator)}</span><span class="btn primary sm">Trade</span></a>`}
async function render(){
  const {items,total}=await CapAPI.listCoins(st),out=$('#list');
  if(!items.length){out.innerHTML=`<div class="box" style="text-align:center;padding:48px 20px"><h3 style="margin-bottom:8px">No coins match those filters</h3><p style="color:var(--mute);margin-bottom:16px">Clear the search or widen the filters to see more.</p><button class="btn ghost" id="clr">Clear filters</button></div>`;$('#clr').onclick=()=>{Object.assign(st,{q:'',mc:'all',age:'all',grad:false});$('#q').value='';$('#fmc').value='all';$('#fage').value='all';$('#fgrad').checked=false;render()};$('#more').hidden=true;return}
  if(st.view==='table'){out.innerHTML=`<div class="tbl-wrap"><table class="ctable"><thead><tr>${COLS.map(([l,k,n])=>`<th class="${n?'num':''} ${st.sort===k&&k?'sorted':''}" ${k?`data-k="${k}" role="button" tabindex="0"`:''}>${l}${st.sort===k&&k?(st.dir<0?' ↓':' ↑'):''}</th>`).join('')}</tr></thead><tbody>${items.map(row).join('')}</tbody></table></div>`}
  else out.innerHTML=`<div class="cgrid">${items.map(card).join('')}</div>`;
  $('#more').hidden=items.length>=total;$('#count').textContent=`${items.length} of ${total} coins`;
}
$('#list').addEventListener('click',e=>{const cp=e.target.closest('[data-copy]');if(cp){e.preventDefault();e.stopPropagation();copy(cp.dataset.copy);return}
  const th=e.target.closest('th[data-k]');if(th){const k=th.dataset.k;if(st.sort===k)st.dir*=-1;else{st.sort=k;st.dir=k==='name'?1:-1}render();return}
  const tr=e.target.closest('tr[data-id]');if(tr&&!e.target.closest('a'))location.href=`${ROOT}coin/?c=${tr.dataset.id}`});
$('#list').addEventListener('keydown',e=>{if(e.key==='Enter'){const t=e.target.closest('tr[data-id],th[data-k]');if(t)t.click()}});
$$('#tabs button').forEach(b=>b.onclick=()=>{$$('#tabs button').forEach(x=>x.setAttribute('aria-selected',x===b));st.tab=b.dataset.t;st.sort=null;st.limit=20;render()});
let qt;$('#q').oninput=e=>{clearTimeout(qt);qt=setTimeout(()=>{st.q=e.target.value.trim();render()},160)};
$('#fmc').onchange=e=>{st.mc=e.target.value;render()};$('#fage').onchange=e=>{st.age=e.target.value;render()};$('#fgrad').onchange=e=>{st.grad=e.target.checked;render()};
$$('#view button').forEach(b=>{b.setAttribute('aria-pressed',b.dataset.v===st.view);b.onclick=()=>{st.view=b.dataset.v;$$('#view button').forEach(x=>x.setAttribute('aria-pressed',x===b));render()}});
$('#more').onclick=()=>{st.limit+=20;render()};
// live
CapAPI.subscribe('tick',({id,coin:c,dir})=>{const el=$(`#list [data-id="${id}"]`);if(!el)return;
  const set=(f,h)=>{const e=$(`[data-f=${f}]`,el);if(e)e.innerHTML=h};set('price',Cap.price(c.price));set('mc',usd(c.mc));set('vol24',usd(c.vol24));set('ch5m',pct(c.ch5m));set('ch1h',pct(c.ch1h));set('ch24',pct(c.ch24));
  el.classList.remove('fu','fd');void el.offsetWidth;el.classList.add(dir>0?'fu':'fd')});
CapAPI.subscribe('stats',totalsUpd);
const tf=$('#tfeed');let lastT=0;
const tli=t=>`<li>${icon(t,22)}<span><b class="${t.side==='buy'?'up':'down'}" style="font-weight:500">${t.side==='buy'?'Buy':'Sell'}</b> $${t.ticker}<small class="mono">${short(t.wallet)} · ${ago(t.t)} ago</small></span><span class="mono" style="text-align:right">${t.sol.toFixed(2)} SOL<small>${usd(t.usd)}</small></span></li>`;
CapAPI.getTrades('all').then(a=>{tf.innerHTML=a.slice(0,8).map(tli).join('')});
CapAPI.subscribe('trade',t=>{const n=Date.now();if(n-lastT<700)return;lastT=n;tf.insertAdjacentHTML('afterbegin',tli(t));while(tf.children.length>8)tf.lastChild.remove()});
CapAPI.listCoins({tab:'new',limit:5}).then(({items})=>{$('#recent').innerHTML=items.map(c=>`<a class="coin-c" href="${href(c)}" style="padding:8px 0;border-bottom:1px solid var(--line)">${icon(c,28)}<span><b>${c.name}</b><i class="mono">$${c.ticker} · ${ago(c.created)} ago</i></span><span class="mono" style="margin-left:auto;font-size:13px">${usd(c.mc)}</span></a>`).join('')});
// launch modal
const md=$('#launch');let opener;
const close=()=>{md.classList.remove('open');opener&&opener.focus()};
$$('[data-launch]').forEach(b=>b.onclick=()=>{opener=b;md.classList.add('open');$('#l-name').focus()});
$('#l-close').onclick=close;md.onclick=e=>{if(e.target===md)close()};addEventListener('keydown',e=>{if(e.key==='Escape'&&md.classList.contains('open'))close()});
$('#l-img').onchange=e=>{const f=e.target.files[0];if(f){const u=URL.createObjectURL(f);$('#l-prev').innerHTML=`<img src="${u}" alt="" style="width:56px;height:56px;border-radius:50%;object-fit:cover">`}};
$('#l-form').onsubmit=e=>{e.preventDefault();toast('Coin launches open at launch. Nothing was submitted.')};
CapAPI.getPlatformStats().then(s=>{totals(s);koth();render()});
})();
