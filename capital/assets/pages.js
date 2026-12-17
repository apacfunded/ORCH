// Inner pages: pricing, holder calculator, payout pool, leaderboard
(function(){
const {$,$$,reduce,toast,usd,short}=Cap;
// ---- accounts
if($('#caps')){
  const BASE={5000:59,10000:99,25000:199,50000:329,100000:549,200000:999};let cap=100000;
  const set=c=>{cap=c;const b=BASE[c],f=v=>'$'+Math.round(v).toLocaleString('en-US')+'<small> one-time</small>';
    $('[data-p=instant]').innerHTML=f(b*1.9);$('[data-p=one]').innerHTML=f(b);$('[data-p=two]').innerHTML=f(b*.78);
    $$('#caps button').forEach(x=>x.setAttribute('aria-pressed',+x.dataset.c===c))};
  $$('#caps button').forEach(b=>b.onclick=()=>set(+b.dataset.c));set(cap);
  $$('[data-buy]').forEach(a=>a.onclick=()=>toast(`${a.dataset.buy} $${cap/1000}K opens at launch.`));
}
// ---- holders
if($('#bag')){
  const T=[{n:'Access',min:1e6,acc:'$10K',type:'Instant',col:'#9aa6b2',perks:['Free $10K Instant account','80% profit split']},
   {n:'Trader',min:2.5e6,acc:'$25K',type:'One-Step',col:'#7aa7ff',perks:['Free $25K One-Step account','85% profit split']},
   {n:'Floor',min:5e6,acc:'$50K',type:'Funded',col:'#c58bff',perks:['Free $50K, skip the challenge','85% split, priority payouts']},
   {n:'Partner',min:1e7,acc:'$100K',type:'Funded',col:'#c8f169',perks:['Free $100K, skip the challenge','90% split + 2 accounts']}],MAX=12e6;
  $('#tiers').innerHTML=T.map((t,i)=>`<button class="tier" style="--tc:${t.col}" data-i="${i}"><span class="nm mono">${t.n}</span><span class="amt mono">${t.acc}<small> ${t.type}</small></span><ul class="mono">${t.perks.map(p=>`<li>${p}</li>`).join('')}</ul><span class="req mono">Hold ${t.min/1e6}M+ $CAPITAL · ${(t.min/1e7).toFixed(2)}% of supply</span></button>`).join('');
  $('#ladder').insertAdjacentHTML('beforeend',T.map(t=>`<i style="left:${t.min/MAX*100}%"><em>${t.min/1e6}M</em></i>`).join(''));
  const bag=$('#bag'),rng=$('#bagR');
  function set(v,from){v=Math.max(0,Math.min(1e9,Math.round(v||0)));if(from!=='in')bag.value=v.toLocaleString('en-US');if(from!=='r')rng.value=Math.min(MAX,v);
    let ti=-1;T.forEach((t,i)=>{if(v>=t.min)ti=i});$('#lf').style.width=Math.min(100,v/MAX*100)+'%';
    $$('#ladder i').forEach((el,i)=>el.classList.toggle('hit',i<=ti));$$('.tier').forEach((el,i)=>el.classList.toggle('on',i===ti));
    const c=T[ti],nx=T[ti+1];
    $('#res').innerHTML=c?`<span class="t">${c.acc} ${c.type} <span class="mono" style="font-size:14px;color:${c.col}">${c.n}</span></span><span class="badge">Free</span><span class="n mono">${nx?`${(nx.min-v).toLocaleString('en-US')} more $CAPITAL to reach ${nx.n} (${nx.acc})`:'Top tier. Two free accounts each snapshot.'}</span>`
      :`<span class="t" style="color:var(--mute)">No free account yet</span><span></span><span class="n mono">${(T[0].min-v).toLocaleString('en-US')} more $CAPITAL to unlock a free $10K account</span>`}
  bag.oninput=()=>set(+bag.value.replace(/\D/g,''),'in');bag.onblur=()=>set(+bag.value.replace(/\D/g,''));rng.oninput=()=>set(+rng.value,'r');set(2500000);
  $$('.tier').forEach(t=>{t.onclick=()=>set(T[+t.dataset.i].min);if(reduce)return;
    t.onpointermove=e=>{const r=t.getBoundingClientRect();t.style.transform=`rotateY(${((e.clientX-r.left)/r.width-.5)*10}deg) rotateX(${(.5-(e.clientY-r.top)/r.height)*10}deg)`};t.onpointerleave=()=>t.style.transform=''});
  const cd=()=>{const n=new Date(),d=Date.UTC(n.getUTCFullYear(),n.getUTCMonth()+1,1)-n,p=x=>String(x).padStart(2,'0');$('#cd').textContent=`${Math.floor(d/864e5)}d ${p(Math.floor(d/36e5)%24)}h ${p(Math.floor(d/6e4)%60)}m ${p(Math.floor(d/1e3)%60)}s`};cd();setInterval(cd,1000);
}
// ---- pool
if($('#feed')){
  let pool=1284500;const pb=$('#poolBal'),paint=()=>pb.textContent='$'+Math.round(pool).toLocaleString('en-US');paint();
  CapAPI.listMarkets({limit:40}).then(({items})=>{const W=CapAPI.helpers.wallets;
    const add=init=>{const c=items[Math.floor(Math.random()*items.length)],amt=Math.round(400+Math.random()*Math.random()*9000),li=document.createElement('li');
      li.innerHTML=`<span class="mono" style="color:var(--mute)">${short(W[Math.floor(Math.random()*W.length)])}</span><span class="tag" style="display:inline-flex;gap:6px;align-items:center">${Cap.icon(c,16)}${c.ticker}</span><span class="up mono">+$${amt.toLocaleString('en-US')}</span>`;
      $('#feed').prepend(li);while($('#feed').children.length>7)$('#feed').lastChild.remove();if(!init){pool-=amt;paint()}};
    for(let i=0;i<7;i++)add(true);
    if(!reduce){setInterval(()=>add(false),3400);setInterval(()=>{pool+=Math.round(60+Math.random()*900);paint()},1500)}
    const mixes=[[20,25,55],[70,20,10],[10,30,60],[40,50,10],[55,35,10],[0,40,60]],paid=[61240,48910,39505,31870,27330,22145],acct=['Two-Step','One-Step','Instant','Two-Step','One-Step','One-Step'],wr=[61.2,57.8,54.1,59.6,52.3,49.9];
    $('#lb').innerHTML=`<div class="lb-row h"><span>#</span><span>Trader</span><span>Paid out</span><span>Mix</span><span class="hs">Account</span><span class="hs">Win rate</span></div>`+paid.map((p,i)=>`<div class="lb-row"><span style="color:var(--dim)">${i+1}</span><span>${short(W[i])}</span><span class="up">$${p.toLocaleString('en-US')}</span><span><span class="mix"><i style="width:${mixes[i][0]}%;background:var(--stock)"></i><i style="width:${mixes[i][1]}%;background:var(--crypto)"></i><i style="width:${mixes[i][2]}%;background:var(--meme)"></i></span></span><span class="hs" style="color:var(--mute)">${acct[i]}</span><span class="hs">${wr[i]}%</span></div>`).join('');
  });
}
})();
