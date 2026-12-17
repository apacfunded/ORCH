// Holder claim flow: connect wallet -> read $CPTL tier -> sign a free message -> claim pass
(function(){
const {$,$$,toast,copy,short}=Cap,CFG=CapConfig;
const root=$('#claim');if(!root)return;
const T=[{n:'Access',min:3e6,acc:'$10K Instant',col:'#9aa6b2'},{n:'Trader',min:6e6,acc:'$25K One-Step',col:'#7aa7ff'},{n:'Floor',min:1.2e7,acc:'$50K Funded',col:'#c58bff'},{n:'Partner',min:2e7,acc:'$100K Funded',col:'#c8f169'}];
const B58='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function b58(bytes){let d=[0];for(const b of bytes){let c=b;for(let j=0;j<d.length;j++){c+=d[j]<<8;d[j]=c%58;c=(c/58)|0}while(c){d.push(c%58);c=(c/58)|0}}let s='';for(const b of bytes){if(b===0)s+='1';else break}for(let i=d.length-1;i>=0;i--)s+=B58[d[i]];return s}
const snap=()=>{const n=new Date();return new Date(Date.UTC(n.getUTCFullYear(),n.getUTCMonth()+1,1))};
const snapTxt=()=>snap().toISOString().slice(0,10)+' 00:00 UTC';
const KEY='capital-claim';
let st={step:1,wallet:null,bal:null,tier:null,sig:null,when:null};
try{const s=JSON.parse(localStorage.getItem(KEY)||'null');if(s&&s.sig&&s.snap===snapTxt())st=Object.assign(st,s,{step:4})}catch(_){}
const prov=()=>window.phantom&&window.phantom.solana||window.solana||window.backpack||window.solflare||null;
const tierOf=b=>{let t=null;T.forEach(x=>{if(b>=x.min)t=x});return t};
async function balance(w){
  if(!CFG.TOKEN_CA)return null;
  const body=JSON.stringify({jsonrpc:'2.0',id:1,method:'getTokenAccountsByOwner',params:[w,{mint:CFG.TOKEN_CA},{encoding:'jsonParsed'}]});
  for(const u of [CFG.RPC_URL,'https://api.mainnet-beta.solana.com','https://solana-rpc.publicnode.com'].filter(Boolean)){
    try{const r=await fetch(u,{method:'POST',headers:{'Content-Type':'application/json'},body}).then(r=>r.json());
      if(r&&r.result)return r.result.value.reduce((a,x)=>a+(x.account.data.parsed.info.tokenAmount.uiAmount||0),0)}catch(_){}}
  return null}
const msg=()=>`Capital free funded account claim\nWallet: ${st.wallet}\nSnapshot: ${snapTxt()}\nTier at signing: ${st.tier?st.tier.n:'set at snapshot'}\n\nSigning is free. It moves no funds and approves no transaction.`;
function steps(){$$('.cl-step',root).forEach((el,i)=>{el.classList.toggle('on',i+1===Math.min(st.step,3));el.classList.toggle('done',i+1<st.step)})}
function view(){
  steps();const b=$('#cl-body');
  if(st.step===1){b.innerHTML=`<h3>Connect the wallet that holds your $CPTL</h3><p>Phantom, Solflare or Backpack. Connecting only shares your public address.</p><button class="btn primary big" id="cl-connect">Connect wallet</button>`;$('#cl-connect').onclick=connect}
  else if(st.step===2){const t=st.tier,nx=T[t?T.indexOf(t)+1:0];
    b.innerHTML=`<h3>${CFG.TOKEN_CA?(t?`You qualify for ${t.n}`:'Not at a tier yet'):'Wallet connected'}</h3>
      <div class="kv mono cl-kv"><div>Wallet<b>${short(st.wallet)}</b></div><div>$CPTL held<b>${st.bal==null?(CFG.TOKEN_CA?'Could not read, checked at snapshot':'Token not live yet'):Math.floor(st.bal).toLocaleString('en-US')}</b></div><div>Free account<b style="color:${t?t.col:'var(--mute)'}">${t?t.acc:'Set at snapshot'}</b></div><div>Snapshot<b>${snapTxt()}</b></div></div>
      <p>${CFG.TOKEN_CA?(t?(nx?`${Math.ceil(nx.min-st.bal).toLocaleString('en-US')} more $CPTL moves you up to ${nx.n} (${nx.acc}).`:'You are at the top tier.'):`You need ${Math.ceil(T[0].min-(st.bal||0)).toLocaleString('en-US')} more $CPTL for the first tier. You can still reserve now; your tier is read at the snapshot.`):'$CPTL is not live yet, so your tier is read at the first snapshot after launch. You can reserve your claim now.'}</p>
      <div class="row"><button class="btn primary big" id="cl-sign">Sign to claim (free)</button><button class="btn ghost big" id="cl-back">Use another wallet</button></div>`;
    $('#cl-sign').onclick=sign;$('#cl-back').onclick=reset}
  else{const t=st.tier,col=t?t.col:'#c8f169';
    b.innerHTML=`<div class="pass" style="--tc:${col}"><div class="pass-top"><span class="mono">CAPITAL · HOLDER CLAIM</span><img src="${document.body.dataset.root||''}mark.png" alt="" width="26" height="26"></div>
      <div class="pass-tier">${t?t.n:'Reserved'}</div><div class="pass-acc mono">${t?'Free '+t.acc:'Tier set at snapshot'}</div>
      <div class="kv mono"><div>Wallet<b>${short(st.wallet)}</b></div><div>Snapshot<b>${snapTxt()}</b></div><div>Claim ID<b>${st.sig.slice(0,10)}…${st.sig.slice(-6)}</b></div></div><div class="pass-bar stripes"></div></div>
      <div><h3>Claim signed</h3><p>Keep holding through the snapshot. If your wallet is at a tier when balances are read, the account is issued to this wallet. Nothing else to do.</p>
      <div class="row"><button class="btn primary" id="cl-x">Post claim on X</button><button class="btn ghost" id="cl-copy">Copy claim</button><button class="btn ghost" id="cl-new">Start over</button></div>
      <p class="fine">Your claim is a signature only this wallet could make. It is saved in this browser. Accounts are issued at the first snapshot after launch.</p></div>`;
    b.classList.add('two-col');
    const full=`${msg()}\n\nSignature: ${st.sig}`;
    $('#cl-copy').onclick=()=>copy(full);$('#cl-new').onclick=reset;
    $('#cl-x').onclick=()=>{const h=CFG.X_HANDLE?` @${CFG.X_HANDLE}`:'';open('https://x.com/intent/tweet?text='+encodeURIComponent(`claiming my free funded account on Capital${h}\n\nwallet ${short(st.wallet)}\nclaim ${st.sig.slice(0,16)}\n\nhttpss.lol/capital/holders`),'_blank','noopener')}}
  if(st.step!==4&&st.step!==3)b.classList.remove('two-col');
}
function reset(){st={step:1,wallet:null,bal:null,tier:null,sig:null};try{localStorage.removeItem(KEY)}catch(_){}const p=prov();try{p&&p.disconnect&&p.disconnect()}catch(_){}view()}
async function connect(){const p=prov();if(!p){toast('No Solana wallet found. Install Phantom, Solflare or Backpack, then reload.');return}
  try{const btn=$('#cl-connect');btn.textContent='Connecting…';const r=await p.connect();st.wallet=(r&&r.publicKey||p.publicKey).toString();
    st.bal=await balance(st.wallet);st.tier=st.bal==null?null:tierOf(st.bal);st.step=2;view()}
  catch(_){toast('Wallet connection was cancelled.');view()}}
const API='https://capital-claims-aislopv1-8230.vercel.app/api/claim';
function save(){try{localStorage.setItem(KEY,JSON.stringify({wallet:st.wallet,bal:st.bal,tier:st.tier,sig:st.sig,m:st.m,sent:!!st.sent,snap:snapTxt()}))}catch(_){}}
async function submit(){if(!st.sig||!st.m||st.sent)return true;
  try{const r=await fetch(API,{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify({wallet:st.wallet,message:st.m,signature:st.sig})});const j=await r.json();if(j&&j.ok){st.sent=true;save();return true}}catch(_){}
  return false}
async function sign(){const p=prov();if(!p||!p.signMessage){toast('This wallet cannot sign messages. Try Phantom or Solflare.');return}
  let r;const m=msg();
  try{$('#cl-sign').textContent='Check your wallet…';r=await p.signMessage(new TextEncoder().encode(m),'utf8')}
  catch(_){toast('Signing was cancelled. Nothing was claimed.');view();return}
  st.sig=b58(r.signature||r);st.m=m;st.sent=false;st.step=4;save();view();
  toast(await submit()?'Claim signed and recorded.':'Claim signed. We could not record it yet, so it will retry when you reopen this page.')}
if(st.step===4&&!st.sent)submit();
view();
})();
