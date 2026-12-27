'use strict';
/* Hollr. Practice shows run in this browser. Real shows stream host to viewer over WebRTC; the host's browser runs the auction. */
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clip=(s,n)=>String(s??'').replace(/\s+/g,' ').trim().slice(0,n);
const usd=n=>'$'+Number(n).toLocaleString('en-US',{maximumFractionDigits:2});
const short=a=>a.slice(0,4)+'…'+a.slice(-4);
const rid=(n=8)=>{const a='abcdefghjkmnpqrstuvwxyz23456789',b=crypto.getRandomValues(new Uint8Array(n));return[...b].map(v=>a[v%a.length]).join('')};
const ls=(k,v)=>{try{if(v===undefined)return JSON.parse(localStorage.getItem('hollr-'+k));localStorage.setItem('hollr-'+k,JSON.stringify(v));return true}catch{return v===undefined?null:false}};
const app=$('#app'),dlg=$('#dlg');let tt;
const toast=m=>{const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('on'),3400)};
const open=h=>{dlg.innerHTML='<button class="x" aria-label="Close">✕</button>'+h;$('.x',dlg).onclick=()=>dlg.close();if(!dlg.open)dlg.showModal()};
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
let CID=ls('cid');if(!CID)ls('cid',CID=rid(20));
const ORD=()=>ls('orders')||[],WIN=()=>ls('wins')||[];
const upd=(k,id,p)=>{const l=ls(k)||[],o=l.find(x=>x.id===id);if(o){Object.assign(o,p);ls(k,l)}return o};

/* ---------- the auction ---------- */
const step=p=>p<20?1:p<100?5:p<500?10:p<2000?25:p<10000?100:250;
class Auction{
  constructor(){this.lot=null;this.sold=[];this.n=0;this.subs=new Set}
  on(f){this.subs.add(f);return()=>this.subs.delete(f)}
  fire(e,d){for(const f of[...this.subs])f(e,d)}
  start(o){this.lot={n:++this.n,name:o.name||'Lot '+this.n,item:o.item,mode:o.mode||'bid',price:o.price,lead:null,total:o.secs*1000,end:Date.now()+o.secs*1000,sudden:!!o.sudden,status:'live',bids:0,born:performance.now()/1000};this.fire('start')}
  next(){const l=this.lot;return!l?0:l.mode==='buy'||!l.lead?l.price:l.price+step(l.price)}
  bid(who,amt){const l=this.lot;if(!l||l.status!=='live'||Date.now()>=l.end)return'This lot just closed.';if(l.lead?.id===who.id)return'You’re already in the lead.';
    if(!Number.isFinite(amt)||amt<this.next())return'Someone got there first. The next bid is '+usd(this.next())+'.';if(amt>1e6)return'That bid is too high.';
    amt=l.mode==='buy'?l.price:Math.floor(amt);if(amt<this.next())amt=this.next();
    l.price=amt;l.lead={id:who.id,name:who.name};l.bids++;
    if(l.mode==='buy'){this.fire('bid');this.close();return}
    if(!l.sudden){const r=l.end-Date.now();if(r<8000){l.end=Date.now()+8000;l.total=8000}}
    this.fire('bid')}
  tick(){if(this.lot?.status==='live'&&Date.now()>=this.lot.end)this.close()}
  close(){const l=this.lot;if(!l||l.status!=='live')return;l.end=Date.now();l.status=l.lead?'sold':'passed';if(l.lead)this.sold.unshift({n:l.n,name:l.name,price:l.price,who:l.lead.name,item:l.item});this.sold.length=Math.min(this.sold.length,40);this.fire('end')}
  left(){return this.lot?.status==='live'?Math.max(0,this.lot.end-Date.now()):0}
}

/* ---------- practice shows ---------- */
const SHOWS=[
 {id:'iced',title:'Iced out Saturday',table:'slate',items:[['iced-gold','Iced gold, green dial',900],['iced-chrono','Iced chrono',700],['iced-rose','Iced rose gold',820],['iced-president','Rainbow bezel, gold',1500],['iced-steel','Full bust-down steel',640],['iced-sport','Iced sport, blue dial',760]]},
 {id:'slabs',title:'Slab night, $1 starts',table:'felt',items:[['card1','Ember Otter, graded 10',1],['card2','Storm Heron, graded 10',1],['card6','Frost Lynx, graded 10',1],['card5','Reef King, graded 10',1],['card0','Mantis Knight, graded 10',1],['card4','Lantern Moth, graded 10',1]]},
 {id:'divers',title:'Dive watch hour',table:'blue',items:[['diver-black','Black diver, steel',180],['diver-green','Green bezel diver',220],['diver-blue-tt','Two-tone blue diver',340],['diver-wave','Wave dial diver',160],['regatta-grey','Grey regatta',210]]},
 {id:'dress',title:'Dress watch cleanout',table:'wood',items:[['rect-leather','Rectangular, black strap',90],['rose-calendar','Rose gold moonphase',420],['white-gold-dress','Slim dress, grey dial',130],['jewel-square','Square steel, roman dial',150],['round-roman','Round roman, steel',120]]},
 {id:'pink',title:'Ladies’ pieces, no reserve',table:'rose',items:[['iced-lady','Pink dial, iced bezel',40],['iced-two','Two-tone, pearl dial',55],['box-ice-shut','Crystal watch box',8],["fluted-silver","Fluted bezel, silver dial",45]]},
 {id:'daily',title:'Daily wear under $500',table:'bone',items:[['steel-green','Green dial, steel',60],['gmt-redblue','Red and blue bezel',110],['fluted-blue','Fluted bezel, blue dial',80],['moon-chrono','Black chrono',140],['box-black-open','Lacquer box, gold trim',12],['steel-black','Black dial, steel',55]]}];
const NAMES=['mika_b','tonearm','ovrclocked','deskfan22','jules.k','nopaper','kettle','rayray','sundaybest','lowtide','petra_w','two_lamps'];
const LINES=['clean','closer pls','oh thats nice','any scratches?','im out lol','run that one back','box included?','love this one','let me get one tonight','show the back','going crazy in here','nice piece'];
const pickr=a=>a[Math.random()*a.length|0];
for(const s of SHOWS){
  const a=s.a=new Auction;s.msgs=[];s.i=Math.random()*s.items.length|0;s.cool=0;s.nextBot=0;s.nextChat=Date.now()+Math.random()*4000;
  s.say=(who,text,bid)=>{s.msgs.push({who,text,bid});if(s.msgs.length>60)s.msgs.shift();a.fire('msg',s.msgs.at(-1))};
  s.go=()=>{const it=s.items[s.i++%s.items.length];s.cap=it[2]*(1.5+Math.random()*2.5)+20;a.start({item:it[0],name:it[1],price:it[2],secs:18});s.nextBot=Date.now()+900+Math.random()*2500};
  a.on(e=>{if(e==='end'){s.cool=Date.now()+4200;const l=a.lot;if(l.lead)s.say('hollr','Lot '+l.n+' sold to '+l.lead.name+' for '+usd(l.price),1)}if(e==='bid')s.say(a.lot.lead.name,'bid '+usd(a.lot.price),1)});
  s.go();a.lot.end-=Math.random()*7000;
  s.tick=()=>{a.tick();const l=a.lot,now=Date.now();if(l.status!=='live'){if(now>s.cool)s.go();return}
    if(now>s.nextBot){const mine=l.lead?.id==='me',go=l.price<s.cap&&Math.random()<(mine?.8:.72);if(go){let n;do n=pickr(NAMES);while(n===l.lead?.name);a.bid({id:n,name:n},a.next())}s.nextBot=now+900+Math.random()*3600}
    if(now>s.nextChat){s.say(pickr(NAMES),pickr(LINES));s.nextChat=now+2600+Math.random()*5200}}}
setInterval(()=>SHOWS.forEach(s=>s.tick()),200);

/* ---------- stage, shared by every kind of room ---------- */
const stageHTML=(media,tag,title,extra='')=>`${media}<div class="top">${tag}<b>${esc(title)}</b>${extra}</div><div class="bot"><div class="feed" aria-hidden="true"></div><div class="lot"><div class="nm"></div><div></div><div class="price num" aria-live="polite"></div><div class="clock num"></div><div class="who"></div><div></div></div><div class="bids"><button class="btn line cus">Custom</button><button class="btn hot go"></button></div><form class="say"><input class="in" maxlength="140" aria-label="Chat message" placeholder="Say something"></form></div>`;
/* v: {lot, left(), next(), me, bid(amt)} */
function mountStage(el,v){
  let last={};const q=s=>$(s,el),set=(k,node,val,html)=>{if(last[k]!==val){last[k]=val;if(node)html?node.innerHTML=val:node.textContent=val;return 1}};
  q('.go')?.addEventListener('click',()=>v.bid(v.next()));
  q('.cus')?.addEventListener('click',()=>{const m=v.next();open(`<h2 id="dh">Custom bid</h2><p>The next bid is ${usd(m)}. Enter that or more, in whole dollars.</p><form class="stack"><div class="f"><label for="cb">Your bid in dollars</label><input class="in" id="cb" inputmode="numeric" value="${m+step(m)}"></div><p class="err" role="alert"></p><button class="btn">Place bid</button></form>`);
    $('form',dlg).onsubmit=e=>{e.preventDefault();const n=Math.floor(+$('#cb').value.replace(/[$,\s]/g,''));if(!(n>=v.next())){$('.err',dlg).textContent='Enter '+usd(v.next())+' or more.';return}dlg.close();v.bid(n)}});
  return()=>{const l=v.lot;const live=l?.status==='live',left=v.left();
    set('n',q('.nm'),l?(l.name.startsWith('Lot ')?l.name:'Lot '+l.n+': '+l.name):'Next lot coming up');
    if(set('p',q('.price'),l?usd(l.price):'')&&l?.lead){const p=q('.price');p.classList.remove('pop');void p.offsetWidth;p.classList.add('pop')}
    const s=live?Math.ceil(left/1000):'';set('c',q('.clock'),String(s));q('.clock').classList.toggle('low',live&&left<5000);
    const mine=l?.lead&&l.lead.id===v.me;set('w',q('.who'),!l?'':l.status==='passed'?'No bids. Passed.':l.lead?(mine?(live?'You’re in the lead':'You won this one'):l.lead.name+(live?' is in the lead':' won it')):l.mode==='buy'?'First to tap gets it':'No bids yet');q('.who').classList.toggle('me',!!mine);
    const g=q('.go');if(g){set('g',g,!live?'Waiting for the next lot':mine?'You’re winning':(l.mode==='buy'?'Buy for ':'Bid ')+usd(v.next()));g.disabled=!live||!!mine;const c=q('.cus');c.disabled=g.disabled;c.style.display=l?.mode==='buy'?'none':''}
    const key=l&&l.status==='sold'?'s'+l.n:'';if(last.st!==key){last.st=key;q('.stamp')?.remove();if(key){const d=document.createElement('div');d.className='stamp num';d.innerHTML=`Sold<small>${esc(mine?'to you':'to '+l.lead.name)} for ${usd(l.price)}</small>`;el.append(d)}}}}
const line=m=>`<b>${esc(m.who)}</b> ${esc(m.text)}`;
function mountChat(root,initial,send){const outs=[$('.msgs',root),$('.feed',root)].filter(Boolean);
  const add=m=>outs.forEach(o=>{const d=document.createElement('div');if(m.bid)d.className='bid';d.innerHTML=line(m);o.append(d);while(o.children.length>(o.className==='feed'?7:80))o.firstChild.remove();if(o.scrollHeight-o.scrollTop-o.clientHeight<140||o.className==='feed')o.scrollTop=o.scrollHeight});
  initial.forEach(add);$$('form.say',root).forEach(f=>f.onsubmit=e=>{e.preventDefault();const i=$('input',f),t=clip(i.value,140);if(t){send(t);i.value=''}});return add}
const soldHTML=l=>l.length?l.map(s=>`<li><div>${esc(s.name)}<span>${esc(s.who)}</span></div><b class="num">${usd(s.price)}</b></li>`).join(''):'<li class="muted">Nothing sold yet.</li>';

/* ---------- views ---------- */
let clean=[];const later=f=>clean.push(f);
const loop=f=>{let on=1,h;const r=()=>{if(!on)return;f(performance.now()/1000);h=requestAnimationFrame(r)};r();later(()=>{on=0;cancelAnimationFrame(h)})};
function practice(s,el){return{get lot(){return s.a.lot},left:()=>s.a.left(),next:()=>s.a.next(),me:'me',bid(n){const e=s.a.bid({id:'me',name:'you'},n);if(e)toast(e)}}}

function home(anchor){
  const s=SHOWS[0];
  app.innerHTML=`<div class="hero"><div class="drain"></div><div><h1>Bid live.<br>Pay in crypto.</h1><p>Sellers go live and hold it up. You bid while the clock runs. Win it, and pay the seller straight from your wallet in SOL or USDC.</p><div class="acts"><a class="btn" href="#/sell">Go live and sell</a><button class="btn line" id="tojoin">Join a show</button></div><p class="hint">The orange is the clock. Bid and watch it refill.</p></div><div class="phone stage">${stageHTML('<canvas class="cam" aria-label="Practice show: a watch on a table"></canvas>','<span class="tag pr">Practice</span>',s.title)}</div></div>
  <section id="on"><div class="bar"><div><h2>Try a room</h2><p class="lead">These are practice shows with pretend bidders, so you can get the feel of it for free. Real shows open from the seller’s link or code.</p></div><form class="join"><div><label for="code">Show code</label><input class="in" id="code" maxlength="60" autocomplete="off" placeholder="ABC123"></div><button class="btn">Join</button></form></div>
  <div class="grid">${SHOWS.map(s=>`<a class="tile stage" href="#/show/${s.id}"><canvas class="cam"></canvas><div class="top"><span class="tag pr">Practice</span></div><div class="t"><span>${esc(s.title)}</span><div class="num"><span class="num tp"></span><span class="num tc"></span></div></div></a>`).join('')}</div></section>
  <section class="sell"><div class="two"><div><h2>Every sale saves its own photo</h2><p class="lead">Too much stock to list? Don’t. Hold a piece up and tap Start. When it sells, Hollr grabs the frame off your stream and ties it to the buyer, so you pack from pictures and never rewatch a video.</p><div class="acts" style="margin-top:26px"><a class="btn" href="#/sell">Set up a show</a></div></div><div class="slips" aria-label="Example packing list"></div></div></section>
  <section class="fees"><div class="two"><div><h2>You keep the sale</h2><p class="lead">Buyers pay your wallet directly. Hollr doesn’t hold the money or take a cut right now.</p><div style="margin-top:30px"><label for="amt"><b style="font-weight:600">Sale price</b> <span id="av"></span></label><input type="range" id="amt" min="5" max="1000" step="5" value="200"></div></div><div class="keep"><div class="row"><p><span>Hollr</span><span class="num" id="k1"></span></p><div class="track h"><i id="b1"></i></div></div><div class="row"><p><span>Card-based live marketplace</span><span class="num" id="k2"></span></p><div class="track"><i id="b2"></i></div></div></div></div><p class="note">Compared with an 8% commission plus 2.9% and $0.30 card processing, a common rate for live shopping apps. Solana charges the buyer a small network fee. Shipping isn’t included.</p></section>
  <section class="faq" id="faq"><h2>Good to know</h2><div class="q">${[['How does paying work?','Connect a Solana wallet before you bid. If you win, a pay screen opens with the exact amount in SOL or USDC. You approve it in your wallet and it goes directly to the seller.'],['Is there buyer protection?','Not yet. Payments go wallet to wallet and can’t be reversed, so only buy from sellers you trust. Escrow, where money is held until delivery, isn’t built yet.'],['How do I go live?','Tap Sell, allow your camera, add your wallet address and share your link. Keep the page open while you’re live, because your browser runs the show.'],['How many people can watch?','About 20 at once. Video goes directly from the seller’s device to each viewer, so your upload speed is the limit.'],['What happens in the last seconds?','A late bid puts 8 seconds back on the clock, so nobody can snipe at zero. Sellers can turn on sudden death, where the clock never extends.'],['Which wallets work?','Phantom, Solflare and Backpack. On a phone, open Hollr inside your wallet’s browser.']].map(([a,b])=>`<details><summary>${a}</summary><p>${b}</p></details>`).join('')}</div></section>
  <footer><div class="big num" aria-hidden="true">hollr</div><div><span>Practice shows, bidders and prices are examples.</span><span>Live auctions, paid in crypto.</span></div></footer>`;
  const hero=$('.phone'),draw=mountStage(hero,practice(s)),drain=$('.drain'),cam=$('canvas',hero);mountChat(hero,s.msgs.slice(-5),t=>s.say('you',t));$('.say',hero).remove();
  const add=mountFeed(hero);later(s.a.on((e,d)=>e==='msg'&&add(d)));
  let f=1;loop(t=>{draw();const l=s.a.lot,want=l.status==='live'?Math.min(1,s.a.left()/l.total):l.status==='sold'?1:0;f+=(want-f)*(calm?1:want>f?.13:.3);drain.style.transform=`scaleY(${f.toFixed(4)})`;if(scrollY<innerHeight)paint(cam,calm?1:t,l.item,s.table,l.born)});
  const tiles=$$('.tile');let k=0;loop(t=>{const i=k++%tiles.length,el=tiles[i],b=el.getBoundingClientRect();if(b.bottom<0||b.top>innerHeight)return;const s=SHOWS[i],l=s.a.lot;paint($('canvas',el),calm?1:t+i*3,l.item,s.table,l.born+(calm?0:i*3));$('.tp',el).textContent=(l.status==='sold'?'Sold ':'')+usd(l.price);$('.tc',el).textContent=l.status==='live'?Math.ceil(s.a.left()/1000):''});
  /* packing slips fill from the practice show */
  const box=$('.slips');let no=1042;const slip=(it,name,who,p,tb)=>{const d=document.createElement('div');d.className='slip';d.innerHTML=`<canvas></canvas><div><b>${esc(name)}</b><span>Order ${no++} for ${esc(who)}</span></div><span class="num" style="color:inherit">${usd(p)}</span>`;box.prepend(d);const im=img(it),go=()=>paint($('canvas',d),2,it,tb,0);im.complete?go():im.addEventListener('load',go);while(box.children.length>4)box.lastChild.remove()};
  slip('card6','Frost Lynx, graded 10','lowtide',46,'felt');slip('diver-green','Green bezel diver','rayray',430,'blue');slip('iced-rose','Iced rose gold','petra_w',1550,'slate');slip('rect-leather','Rectangular, black strap','kettle',165,'wood');
  SHOWS.forEach(s=>later(s.a.on(e=>{const l=s.a.lot;if(e==='end'&&l.lead&&!document.hidden){const b=box.getBoundingClientRect();if(b.top<innerHeight&&b.bottom>0)slip(l.item,l.name,l.lead.name,l.price,s.table)}})));
  const calc=()=>{const v=+$('#amt').value,o=Math.max(0,v-v*.109-.3);$('#av').textContent=usd(v);$('#k1').textContent=usd(v);$('#k2').textContent='$'+o.toFixed(2);$('#b1').style.width='100%';$('#b2').style.width=o/v*100+'%'};$('#amt').oninput=calc;calc();
  $('#tojoin').onclick=()=>{$('#on').scrollIntoView();$('#code').focus({preventScroll:true})};
  $('.join').onsubmit=e=>{e.preventDefault();const c=$('#code').value.trim().split('/').pop().toUpperCase();/^[A-Z0-9]{6}$/.test(c)?location.hash='#/live/'+c:toast('Show codes are 6 letters and numbers.')};
  if(anchor)$('#'+anchor)?.scrollIntoView();else scrollTo(0,0)}
function mountFeed(el){const o=$('.feed',el);return m=>{const d=document.createElement('div');if(m.bid)d.className='bid';d.innerHTML=line(m);o.append(d);while(o.children.length>7)o.firstChild.remove()}}

const roomHTML=(media,tag,title,extra)=>`<div class="room dark"><aside class="side lots"><h2>Sold tonight</h2><ul class="sold"></ul></aside><div class="stage">${stageHTML(media,tag,title,extra)}</div><aside class="side chat"><h2>Chat</h2><div class="msgs" role="log"></div><form class="say"><input class="in" maxlength="140" aria-label="Chat message" placeholder="Say something"><button class="btn hot sm">Send</button></form></aside></div>`;
function show(id){const s=SHOWS.find(x=>x.id===id);if(!s)return location.hash='#/';scrollTo(0,0);
  app.innerHTML=roomHTML('<canvas class="cam"></canvas>','<span class="tag pr">Practice</span>',s.title,'<a class="icb" style="display:grid;place-items:center;text-decoration:none" href="#/">Leave</a>');
  const st=$('.stage'),draw=mountStage(st,practice(s)),add=mountChat(app,s.msgs,t=>s.say('you',t)),list=()=>$('.sold').innerHTML=soldHTML(s.a.sold);list();
  later(s.a.on((e,d)=>{if(e==='msg')add(d);if(e==='end'){list();if(s.a.lot.lead?.id==='me')toast('You won! In a real show the pay screen opens now.')}}));
  loop(t=>{draw();const l=s.a.lot;paint($('canvas',st),calm?1:t,l.item,s.table,l.born)})}

/* ---------- wallet ---------- */
function walBtn(){$('#wal').textContent=W?short(W.addr):'Connect wallet'}
function connect(){return new Promise(done=>{
  const l=wallets(),mob=/Android|iPhone|iPad/i.test(navigator.userAgent),here=encodeURIComponent(location.href),ref=encodeURIComponent(location.origin);
  open(`<h2 id="dh">Connect a wallet</h2><p>Connecting only shares your address. Nothing moves until you approve a payment.</p><div class="stack">${l.map((w,i)=>`<button class="btn" data-i="${i}">${w[0]}</button>`).join('')||(mob?`<a class="btn" href="https://phantom.app/ul/browse/${here}?ref=${ref}">Open in Phantom</a><a class="btn line" href="https://solflare.com/ul/v1/browse/${here}?ref=${ref}">Open in Solflare</a>`:`<p class="warn">No Solana wallet found in this browser. Install one, then reload this page.</p><a class="btn" href="https://phantom.com/download" target="_blank" rel="noopener">Get Phantom</a>`)}</div><p class="err" role="alert"></p>`);
  let ok=null;dlg.addEventListener('close',()=>done(ok),{once:true});
  $$('[data-i]',dlg).forEach(b=>b.onclick=async()=>{const[n,p]=l[+b.dataset.i];b.disabled=true;try{const r=await p.connect(),k=(r?.publicKey||p.publicKey)?.toString();if(!k)throw 0;W={addr:k,name:n,provider:p};p.on?.('disconnect',()=>{W=null;walBtn()});p.on?.('accountChanged',a=>{W=a?{...W,addr:a.toString()}:null;walBtn()});walBtn();ok=W;dlg.close();toast('Wallet connected')}catch{b.disabled=false;$('.err',dlg).textContent='The wallet didn’t connect. Unlock it and try again.'}})})}
$('#wal').onclick=()=>{if(!W)return connect();open(`<h2 id="dh">${esc(W.name)}</h2><p style="overflow-wrap:anywhere">${esc(W.addr)}</p><div class="stack"><button class="btn" id="out">Disconnect</button></div>`);$('#out').onclick=()=>{try{W.provider.disconnect?.()}catch{}W=null;walBtn();dlg.close()}};

/* ---------- real shows ---------- */
const PRE='hollr-lol-',peerOpt=()=>window.HOLLR_PEER||{};
const pubLot=a=>a.lot&&{n:a.lot.n,name:a.lot.name,mode:a.lot.mode,price:a.lot.price,lead:a.lot.lead,total:a.lot.total,status:a.lot.status,left:a.left(),next:a.next()};

let hosting=false;
function sell(){
  scrollTo(0,0);const m=ls('seller')||{};let stream=null,face='environment',handed=false;
  app.innerHTML=`<div class="setup"><div><h1>Go live</h1><form class="form" novalidate><div class="f"><label for="sn">Your name</label><input class="in" id="sn" maxlength="24" value="${esc(m.name)}" autocomplete="nickname"></div><div class="f"><label for="st">Show title</label><input class="in" id="st" maxlength="50" value="${esc(m.title)}"></div><div class="f w"><label for="sa">Solana address to get paid</label><input class="in" id="sa" maxlength="44" spellcheck="false" autocomplete="off" value="${esc(W?.addr||m.addr)}"><small>Buyers pay this address directly in SOL or USDC. Check it carefully, because payments can’t be reversed. <button type="button" class="btn line sm" id="use" style="margin-top:8px">Use my connected wallet</button></small></div><p class="err f w" role="alert"></p><div class="f w"><button class="btn hot" style="width:100%;min-height:60px;font-size:20px">Go live</button><small>You’ll get a link to share. Up to about 20 people can watch at once.</small></div></form></div><div class="prev stage"><video autoplay playsinline muted></video><div class="wait"><h2>Camera</h2><p id="cm">Allow your camera and microphone to see a preview.</p><button class="btn hot" id="cam">Turn on camera</button></div></div></div>`;
  const v=$('.prev video'),wait=$('.prev .wait');
  const cam=async()=>{$('#cam').disabled=true;try{stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:face,width:{ideal:720},height:{ideal:1280},frameRate:{ideal:30}},audio:{echoCancellation:true}});v.srcObject=stream;v.classList.toggle('flip',stream.getVideoTracks()[0].getSettings().facingMode==='user');wait.style.display='none';return 1}
    catch(e){$('#cm').textContent=e?.name==='NotAllowedError'?'The camera is blocked. Allow it in your browser’s site settings, then try again.':'No camera was found, or another app is using it.';return 0}finally{$('#cam').disabled=false}};
  $('#cam').onclick=cam;$('#use').onclick=async()=>{const w=W||await connect();if(w)$('#sa').value=w.addr};
  later(()=>{if(!handed)stream?.getTracks().forEach(t=>t.stop())});
  $('.form').onsubmit=async e=>{e.preventDefault();const err=x=>$('.form .err').textContent=x,name=clip($('#sn').value,24),title=clip($('#st').value,50),addr=$('#sa').value.trim();
    if(!name)return err('Add your name so buyers know who’s selling.');if(!title)return err('Add a show title.');err('');
    try{if(!await validAddr(addr))return err('That doesn’t look like a Solana wallet address. Copy it from your wallet again.')}catch(x){return err(x.message)}
    if(!stream&&!await cam())return err('Turn on your camera to go live.');ls('seller',{name,title,addr});handed=true;hostRoom({name,title,addr,stream,face})}}

async function hostRoom(H){
  clean.forEach(f=>f());clean=[];hosting=true;const code=rid(6).toUpperCase(),a=new Auction,V=new Map,msgs=[];let orders=[],peer,uid=0,pays=new Map;
  app.innerHTML=`<div class="room host dark"><aside class="side"><h2>Next lot</h2><form class="ctl"><div class="f w"><label for="ln">Name (optional)</label><input class="in" id="ln" maxlength="60" placeholder="Lot 1"></div><div class="f"><label for="lp" id="lpl">Start at $</label><input class="in" id="lp" inputmode="numeric" value="1"></div><div class="f"><label for="lt">Seconds</label><select class="in" id="lt"><option>10</option><option selected>20</option><option>30</option><option>60</option></select></div><div class="f w"><label for="lm">Type</label><select class="in" id="lm"><option value="bid">Auction</option><option value="sd">Auction, sudden death</option><option value="buy">Buy now, first to tap</option></select></div><button class="btn hot w" id="run" style="min-height:62px;font-size:20px">Start lot</button><button type="button" class="btn line w" id="end" disabled>Close it now</button></form><h2 style="margin-top:34px">Pack list</h2><p class="muted">Each sale saves the frame from your camera.</p><div class="ords"></div></aside>
  <div class="stage">${stageHTML('<video autoplay playsinline muted></video>','<span class="tag">Live</span>',H.title,'<button class="icb" id="flip">Flip</button><button class="icb" id="stop">End</button>')}<div class="wait"><h2>Opening your show</h2><p>This takes a few seconds.</p></div></div>
  <aside class="side chat"><h2 id="vc">0 watching</h2><div class="link"><input class="in" readonly aria-label="Show link"><button class="btn hot sm" id="cp">Copy</button></div><div class="msgs" role="log"></div><form class="say"><input class="in" maxlength="140" aria-label="Chat message" placeholder="Say something"><button class="btn hot sm">Send</button></form></aside></div>`;
  $('.stage .bids').remove();$('.stage .say').remove();const url=location.href.split('#')[0]+'#/live/'+code;$('.link .in').value=url;
  const vid=$('.stage video');vid.srcObject=H.stream;const mir=()=>vid.classList.toggle('flip',H.stream.getVideoTracks()[0].getSettings().facingMode==='user');mir();
  const cast=m=>V.forEach(c=>c.ok&&c.open&&c.send(m)),state=()=>({t:'state',lot:pubLot(a),sold:a.sold.slice(0,20).map(({n,name,price,who})=>({n,name,price,who})),show:{title:H.title,host:H.name,addr:H.addr},watching:[...V.values()].filter(c=>c.ok).length});
  const count=()=>{$('#vc').textContent=[...V.values()].filter(c=>c.ok).length+' watching';cast(state())};
  const add=mountChat(app,[],t=>say(H.name,t)),say=(who,text,bid)=>{const m={who,text,bid};msgs.push(m);if(msgs.length>40)msgs.shift();add(m);cast({t:'msg',m})};
  const draw=mountStage($('.stage'),{get lot(){return a.lot},left:()=>a.left(),next:()=>a.next(),me:'host',bid(){}});loop(draw);
  const iv=setInterval(()=>a.tick(),100);later(()=>clearInterval(iv));const sync=setInterval(()=>cast(state()),4000);later(()=>clearInterval(sync));
  const snap=()=>{const c=document.createElement('canvas');c.width=270;c.height=330;const w=vid.videoWidth,h=vid.videoHeight;if(!w)return'';const k=Math.max(270/w,330/h);c.getContext('2d').drawImage(vid,(270-w*k)/2,(330-h*k)/2,w*k,h*k);return c.toDataURL('image/jpeg',.72)};
  const pack=()=>{$('.ords').innerHTML=orders.map(orderSlip).join('')||'<p class="muted">Sales show up here.</p>'};pack();
  const conn4=cid=>[...V.values()].find(c=>c.cid===cid&&c.open);
  const tell=o=>conn4(o.cid)?.send({t:'won',o:{id:o.id,n:o.n,name:o.name,price:o.price,to:H.addr,host:H.name,status:o.status}});
  a.on(e=>{if(e==='bid')say(a.lot.lead.name,(a.lot.mode==='buy'?'bought it for ':'bid ')+usd(a.lot.price),1);
    if(e==='end'){const l=a.lot;if(l.lead){const c=[...V.values()].find(c=>c.pid===l.lead.id),o={id:rid(10),show:H.title,at:Date.now(),n:l.n,name:l.name,price:l.price,buyer:l.lead.name,cid:c?.cid||l.cid,wallet:c?.addr||'',thumb:snap(),status:'unpaid'};orders.unshift(o);if(!ls('orders',[o,...ORD()]))toast('This browser is out of storage. Export and clear old orders so new ones save.');pack();tell(o);say('hollr','Sold to '+o.buyer+' for '+usd(o.price),1)}else say('hollr','Lot '+l.n+' passed',1)}
    $('#run').disabled=a.lot?.status==='live';$('#end').disabled=!$('#run').disabled;$('#ln').placeholder='Lot '+(a.n+1);cast(state())});
  $('.ctl').onsubmit=e=>{e.preventDefault();const p=Math.floor(+$('#lp').value.replace(/[$,\s]/g,''));if(!(p>=1&&p<=1e6))return toast('Enter a price of $1 or more.');const m=$('#lm').value;a.start({name:clip($('#ln').value,60),price:p,secs:+$('#lt').value,mode:m==='buy'?'buy':'bid',sudden:m==='sd'});$('#ln').value=''};
  $('#lm').onchange=e=>$('#lpl').textContent=e.target.value==='buy'?'Price $':'Start at $';$('#end').onclick=()=>a.close();
  $('#cp').onclick=()=>navigator.clipboard.writeText(url).then(()=>toast('Link copied'),()=>{$('.link .in').select();toast('Press copy on your keyboard')});
  $('#flip').onclick=async()=>{const f=H.face==='user'?'environment':'user';try{const old=H.stream.getVideoTracks()[0];old.stop();const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:f,width:{ideal:720},height:{ideal:1280}}}),n=s.getVideoTracks()[0];H.stream.removeTrack(old);H.stream.addTrack(n);H.face=f;vid.srcObject=H.stream;mir();V.forEach(c=>c.call?.peerConnection?.getSenders().find(x=>x.track?.kind==='video')?.replaceTrack(n))}catch{toast('The camera couldn’t switch. End the show and start again if the picture is frozen.')}};
  $('#stop').onclick=()=>{open(`<h2 id="dh">End the show?</h2><p>Everyone watching gets disconnected. Your orders stay on the Orders page.</p><div class="stack"><button class="btn hot" id="ye">End the show</button><button class="btn line" id="no">Keep going</button></div>`);$('#no').onclick=()=>dlg.close();$('#ye').onclick=()=>{dlg.close();cast({t:'bye'});setTimeout(()=>location.hash='#/orders',250)}};
  const bu=e=>e.preventDefault();addEventListener('beforeunload',bu);
  let dead=false;later(()=>{dead=true;hosting=false;removeEventListener('beforeunload',bu);H.stream.getTracks().forEach(t=>t.stop());peer?.destroy()});
  const fail=t=>{const w=$('.stage .wait')||Object.assign(document.createElement('div'),{className:'wait'});w.innerHTML=`<h2>Your show didn’t open</h2><p>${t}</p><a class="btn hot" href="#/">Back home</a>`;$('.stage').append(w)};
  try{await lib('peer')}catch(e){return fail(esc(e.message))}if(dead)return;
  peer=new Peer(PRE+code,peerOpt());let opened=false;
  peer.on('open',()=>{opened=true;$('.stage .wait')?.remove();history.replaceState(null,'','#/host');toast('You’re live. Share your link.')});
  peer.on('disconnected',()=>!dead&&setTimeout(()=>{if(!dead&&!peer.destroyed)peer.reconnect()},1500));
  peer.on('error',e=>{if(!opened)fail('The streaming service couldn’t be reached. Check your connection and try again.')});
  peer.on('connection',c=>{let budget=8;const rf=setInterval(()=>budget=Math.min(8,budget+1),700),drop=()=>{clearInterval(rf);c.call?.close();if(V.delete(c.connectionId))count()};
    c.on('close',drop);c.on('error',drop);
    c.on('data',async d=>{if(!d||typeof d!=='object'||budget--<=0)return;
      if(d.t==='hello'&&!c.ok){if(V.size>=25){c.send({t:'full'});return setTimeout(()=>c.close(),400)}
        c.cid=clip(d.cid,24);if(c.cid.length<10)return;c.pid='v'+(++uid);c.name=clip(d.name,20)||'guest'+uid;c.addr=clip(d.addr,44);c.ok=true;V.set(c.connectionId,c);const prev=a.lot?.lead&&a.lot.cid===c.cid;if(prev)a.lot.lead.id=c.pid;
        c.send({t:'you',id:c.pid,name:c.name});c.send(state());msgs.slice(-15).forEach(m=>c.send({t:'msg',m}));c.call=peer.call(c.peer,H.stream);count();orders.filter(o=>o.cid===c.cid).reverse().forEach(tell);return}
      if(!c.ok)return;
      if(d.t==='name'){const n=clip(d.name,20);if(n&&n.toLowerCase()!==H.name.toLowerCase()&&n.toLowerCase()!=='hollr')c.name=n;c.addr=clip(d.addr,44)}
      if(d.t==='chat'){const t=clip(d.text,140);if(t)say(c.name,t)}
      if(d.t==='bid'){if(!c.addr)return c.send({t:'err',m:'Connect a wallet to bid.'});const l=a.lot,was=l?.cid;if(l)l.cid=c.cid;const e=a.bid({id:c.pid,name:c.name},Number(d.amt));if(e){if(l)l.cid=was;c.send({t:'err',m:e})}}
      const o=d.id&&orders.find(o=>o.id===d.id&&o.cid===c.cid);if(!o)return;
      if(d.t==='ship'){o.ship=String(d.ship||'').slice(0,400);upd('orders',o.id,{ship:o.ship});pack()}
      if(d.t==='paid'&&o.status!=='paid'&&!pays.has(o.id)){const sig=clip(d.sig,100);if(!/^[1-9A-HJ-NP-Za-km-z]{60,90}$/.test(sig))return;pays.set(o.id,1);o.status='checking';o.sig=sig;upd('orders',o.id,{status:'checking',sig});pack();
        const r=await verifyPaid(sig,{to:H.addr,usd:o.price,memo:'hollr '+o.id});pays.delete(o.id);o.status=r?'paid':r===null?'checking':'unpaid';o.coin=r||'';upd('orders',o.id,{status:o.status,coin:o.coin});pack();tell(o);if(r)say('hollr',o.buyer+' paid for lot '+o.n,1)}})})}
const stat=o=>o.status==='paid'?`<span class="paid">Paid in ${esc(o.coin||'crypto')}</span>`:`<span>${o.status==='checking'?'Checking payment':'Waiting for payment'}</span>`;
const orderSlip=o=>`<div class="slip">${o.thumb?`<img src="${esc(o.thumb)}" alt="Lot ${o.n} on camera">`:'<img alt="">'}<div><b>${esc(o.name)}</b><span>${esc(o.buyer)}</span>${stat(o)}</div><b class="num">${usd(o.price)}</b></div>`;

async function live(code){
  scrollTo(0,0);app.innerHTML=roomHTML('<video autoplay playsinline muted></video>','<span class="tag">Live</span>','Show '+code,'<button class="icb" id="mute">Unmute</button>')+'';
  const st=$('.stage'),vid=$('video',st);let S=null,me='',c,peer,dead=false,at=0,name=ls('name')||'';const wait=(h,p,b='')=>{$('.wait',st)?.remove();if(h){const d=document.createElement('div');d.className='wait';d.innerHTML=`<h2>${h}</h2><p>${p}</p>${b}`;st.append(d);$('.re',d)?.addEventListener('click',()=>route())}};
  wait('Finding the show','Connecting you to '+esc(code)+'.');$('.sold').innerHTML=soldHTML([]);
  const send=m=>c?.open?c.send(m):toast('You’re not connected to the show.');
  const v={get lot(){return S?.lot},left:()=>S?.lot?.status==='live'?Math.max(0,S.lot.left-(performance.now()-at)):0,next:()=>S?.lot?.next||0,get me(){return me},async bid(n){if(!W||!name){if(!W&&!await connect())return;if(!name&&!await askName())return;send({t:'name',name,addr:W.addr});toast('You’re in. Tap bid again to place it.');return}send({t:'bid',amt:n})}};
  const askName=()=>new Promise(ok=>{open(`<h2 id="dh">Pick a bidder name</h2><p>Everyone in the show sees it.</p><form class="stack"><div class="f"><label for="bn">Bidder name</label><input class="in" id="bn" maxlength="20" autocomplete="nickname"></div><button class="btn">Save name</button></form>`);dlg.addEventListener('close',()=>ok(name),{once:true});$('form',dlg).onsubmit=e=>{e.preventDefault();const n=clip($('#bn').value,20);if(n){name=n;ls('name',n);dlg.close()}}});
  const draw=mountStage(st,v);loop(draw);const add=mountChat(app,[],async t=>{if(!name&&!await askName())return;send({t:'name',name,addr:W?.addr||''});send({t:'chat',text:t})});
  $('#mute').onclick=()=>{vid.muted=!vid.muted;$('#mute').textContent=vid.muted?'Unmute':'Mute';vid.play().catch(()=>{})};
  later(()=>{dead=true;peer?.destroy()});
  const again='<button class="btn hot re">Try again</button>';
  try{await lib('peer')}catch(e){return wait('Couldn’t connect',esc(e.message),again)}if(dead)return;
  peer=new Peer(peerOpt());let got=false;const to=setTimeout(()=>!got&&!dead&&wait('Couldn’t reach this show','It may have ended, or your network is blocking video calls. Ask the seller for a new link.',again),15000);later(()=>clearTimeout(to));
  peer.on('call',k=>{k.answer();k.on('stream',s=>{vid.srcObject=s;vid.play().catch(()=>{})})});
  peer.on('error',e=>{if(!got&&!dead){clearTimeout(to);wait(e.type==='peer-unavailable'?'This show isn’t live':'Couldn’t connect',e.type==='peer-unavailable'?'It ended or the code is wrong. Check it with the seller.':'The streaming service couldn’t be reached. Check your connection.',again)}});
  peer.on('open',()=>{c=peer.connect(PRE+code,{reliable:true});
    c.on('open',()=>c.send({t:'hello',cid:CID,name,addr:W?.addr||''}));
    c.on('close',()=>!dead&&S&&!S.bye&&wait('The show dropped','The seller may have lost signal. Any lot you won is on your Orders page.',again));
    c.on('data',d=>{if(d.t==='you')me=d.id;
      if(d.t==='state'){got=true;clearTimeout(to);if(!S)wait();S=d;at=performance.now();$('.top b',st).textContent=d.show.host+': '+d.show.title;$('.sold').innerHTML=soldHTML(d.sold)}
      if(d.t==='msg')add(d.m);if(d.t==='err')toast(d.m);if(d.t==='full'){got=true;wait('This show is full','Try again in a few minutes.',again)}
      if(d.t==='bye'){S={...S,bye:1};wait('That’s a wrap','The show ended. Anything you won is on your Orders page.','<a class="btn hot" href="#/orders">See my orders</a>')}
      if(d.t==='won'){const o=d.o;if(!/^[a-z0-9]{10}$/.test(o.id)||!(o.price>0))return;let w=WIN().find(x=>x.id===o.id);const fresh=!w;if(fresh){w={id:o.id,n:o.n,name:clip(o.name,60),price:o.price,to:o.to,host:clip(o.host,24),code,at:Date.now(),status:o.status};ls('wins',[w,...WIN()])}
        else if(o.status==='paid'||(w.sig&&o.status==='unpaid'&&!w.sent)){w=upd('wins',o.id,{status:o.status})}
        liveSend=send;if(w.sig&&o.status!=='paid'&&o.status!=='checking'&&!w.told){w.told=1;send({t:'paid',id:w.id,sig:w.sig})}if(w.ship&&!fresh)send({t:'ship',id:w.id,ship:w.ship});
        if(fresh&&o.status==='unpaid')pay(o.id);if(o.status==='paid'&&!fresh)toast('The seller got your payment.')}})});
  liveSend=send;later(()=>liveSend=null)}
let liveSend=null;

async function pay(id){
  const w=WIN().find(x=>x.id===id);if(!w)return;if(w.sig)return toast('You already sent this payment.');
  open(`<h2 id="dh">You won it for ${usd(w.price)}</h2><p>${esc(w.name)}, from ${esc(w.host)}.</p><form class="stack"><fieldset class="pick"><legend class="sr">Pay with</legend><label><input type="radio" name="c" value="USDC" checked>USDC<span>${w.price.toFixed(2)} USDC</span></label><label><input type="radio" name="c" value="SOL">SOL<span id="so">Getting price</span></label></fieldset><div class="f"><label for="sh">Ship to</label><textarea class="in" id="sh" maxlength="400" autocomplete="shipping street-address" placeholder="Name, street, city, postcode">${esc(w.ship||'')}</textarea></div><p class="warn">This pays the seller’s wallet, ${esc(short(w.to))}, directly. There’s no escrow and it can’t be reversed. Only pay if you trust this seller.</p><p class="err" role="alert"></p><button class="btn hot">Pay ${usd(w.price)}</button></form>`);
  const sol=$('[value=SOL]',dlg);sol.disabled=true;let px=0;getPx().then(p=>{px=p;const s=$('#so',dlg);if(!s)return;s.textContent=p?(Number(owed(w.price,'SOL',p))/1e9)+' SOL':'Price unavailable';sol.disabled=!p});
  $('form',dlg).onsubmit=async e=>{e.preventDefault();const f=e.target,b=$('.btn',f),er=t=>{const x=$('.err',f);x.textContent=t},ship=$('#sh').value.trim().slice(0,400);if(!ship)return er('Add a shipping address so the seller can send it.');
    if(!W){const x=await connect();if(x)pay(id);return}
    const coin=f.c.value;if(WIN().find(x=>x.id===id).sig)return er('You already sent this payment.');upd('wins',id,{ship});b.disabled=true;b.textContent='Approve it in your wallet';er('');
    try{if(coin==='SOL'){const n=await getPx();if(!n)throw Error('The SOL price isn’t available. Pay with USDC or try again.');if(Math.abs(n/px-1)>.01){px=n;$('#so',f).textContent=Number(owed(w.price,'SOL',n))/1e9+' SOL';throw Error('The SOL price moved. Check the new amount and pay again.')}}
      const r=await realSend({to:w.to,asset:coin,n:owed(w.price,coin,px),memo:'hollr '+id},sig=>{upd('wins',id,{sig,coin,status:'sent'});b.textContent='Confirming on Solana'});
      if(liveSend){liveSend({t:'ship',id,ship});liveSend({t:'paid',id,sig:r.sig})}dlg.close();toast(r.ok?'Paid. The seller has your address.':'Sent. Solana is still confirming it.');if(location.hash==='#/orders')orders()}
    catch(x){if(x.failed)upd('wins',id,{sig:'',status:'unpaid'});er(x.message||'That didn’t go through. Try again.');b.disabled=false;b.textContent='Pay '+usd(w.price)}}}

function orders(){
  scrollTo(0,0);const o=ORD(),w=WIN();
  app.innerHTML=`<div class="page"><h1>Orders</h1><h2>You won</h2>${w.map(x=>`<div class="slip"><img alt="" src="icon.svg" style="object-fit:contain;background:none"><div><b>${esc(x.name)}</b><span>From ${esc(x.host)}</span>${x.status==='paid'?'<span class="paid">Paid</span>':x.sig?`<br><a href="https://solscan.io/tx/${esc(x.sig)}" target="_blank" rel="noopener">Payment sent</a>`:''}</div><b class="num">${usd(x.price)}</b>${x.sig||x.status==='paid'?'':`<button class="btn sm" data-p="${esc(x.id)}">Pay now</button>`}</div>`).join('')||'<p>Lots you win in real shows appear here. Practice wins don’t count.</p>'}
  <h2>You sold</h2>${o.map(x=>`<div class="slip"><img src="${esc(x.thumb||'icon.svg')}" alt="Lot ${esc(x.n)} on camera"><div><b>${esc(x.name)}</b><span>${esc(x.buyer)}, ${new Date(x.at).toLocaleDateString()}</span>${stat(x)}${x.ship?`<p style="white-space:pre-line;margin-top:6px">${esc(x.ship)}</p>`:''}</div><b class="num">${usd(x.price)}</b>${x.status==='paid'?'':x.sig?`<button class="btn sm" data-c="${esc(x.id)}">Check again</button>`:''}</div>`).join('')||'<p>Every sale lands here with its photo, buyer and shipping address.</p><p style="margin-top:18px"><a class="btn" href="#/sell">Set up a show</a></p>'}
  ${o.length?'<div class="acts" style="margin-top:22px"><button class="btn" id="csv">Export CSV</button><button class="btn line" id="clr">Clear sold orders</button></div>':''}<p class="note">Orders are saved in this browser only. Clearing your browser data removes them.</p></div>`;
  $$('[data-p]').forEach(b=>b.onclick=()=>pay(b.dataset.p));
  $$('[data-c]').forEach(b=>b.onclick=async()=>{b.disabled=true;b.textContent='Checking';const x=o.find(y=>y.id===b.dataset.c),r=await verifyPaid(x.sig,{to:ls('seller')?.addr,usd:x.price,memo:'hollr '+x.id});if(r)upd('orders',x.id,{status:'paid',coin:r});toast(r?'Payment confirmed':r===null?'Solana hasn’t shown this payment yet.':'That payment doesn’t match this order.');orders()});
  if(o.length){$('#csv').onclick=()=>{const q=s=>{s=String(s??'');if(/^[=+\-@\t]/.test(s))s="'"+s;return'"'+s.replace(/"/g,'""')+'"'},t=[['Order','Date','Lot','Item','Buyer','Price USD','Status','Coin','Ship to','Transaction'],...o.map(x=>[x.id,new Date(x.at).toISOString(),x.n,x.name,x.buyer,x.price,x.status,x.coin,x.ship,x.sig])].map(r=>r.map(q).join(',')).join('\n'),l=document.createElement('a');l.href=URL.createObjectURL(new Blob([t],{type:'text/csv'}));l.download='hollr-orders.csv';l.click()};
    $('#clr').onclick=()=>{open(`<h2 id="dh">Clear ${o.length} sold order${o.length>1?'s':''}?</h2><p>Photos and shipping addresses are deleted from this browser for good. Export first if you still need them.</p><div class="stack"><button class="btn" id="yc">Clear orders</button></div>`);$('#yc').onclick=()=>{ls('orders',[]);dlg.close();orders()}}}}

function route(){if(dlg.open)dlg.close();clean.forEach(f=>f());clean=[];const[,p,id]=location.hash.split('/');
  p==='show'?show(id):p==='live'&&/^[A-Z0-9]{6}$/i.test(id||'')?live(id.toUpperCase()):p==='sell'?sell():p==='orders'?orders():home(p==='faq'?'faq':'')}
let back=false;addEventListener('hashchange',e=>{if(back){back=false;return}if(hosting&&!/orders$/.test(location.hash)&&!confirm('Leaving ends your show. Leave now?')){back=true;location.hash='#/host';return}route()});
SHOWS.forEach(s=>s.items.forEach(i=>img(i[0])));route();
