'use strict';
/* Solana payments. Every payment is approved in the buyer's own wallet and goes straight to the seller. */
const RPCS=['https://solana-rpc.publicnode.com','https://api.mainnet-beta.solana.com'];
const USDC='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGkZwyTDt1v',TOK='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',ATAP='ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL',MEMO='MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr',FEE=5000n;
let W=null,solPx=0,solAt=0;
async function rpc(method,params){let err;for(const u of RPCS){try{const r=await fetch(u,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});const j=await r.json();if(j.error)throw Error(j.error.message);return j.result}catch(e){err=e}}throw err}
const libs={};const lib=n=>libs[n]??=new Promise((ok,no)=>{const s=document.createElement('script');s.src='vendor/'+n+'.js';s.onload=ok;s.onerror=()=>{delete libs[n];no(Error('Couldn’t load part of the page. Check your connection and try again.'))};document.head.append(s)});
const pk=s=>new solanaWeb3.PublicKey(s);
const ata=(o,m)=>solanaWeb3.PublicKey.findProgramAddressSync([pk(o).toBytes(),pk(TOK).toBytes(),pk(m).toBytes()],pk(ATAP))[0];
async function validAddr(s){await lib('web3');try{const p=pk(s);return p.toBytes().length===32&&solanaWeb3.PublicKey.isOnCurve(p.toBytes())}catch{return false}}
async function getPx(){if(solPx&&Date.now()-solAt<45e3)return solPx;
  for(const[u,f]of[['https://api.coinbase.com/v2/prices/SOL-USD/spot',j=>+j.data.amount],['https://api.kraken.com/0/public/Ticker?pair=SOLUSD',j=>+Object.values(j.result)[0].c[0]]])try{const v=f(await(await fetch(u)).json());if(v>0){solPx=v;solAt=Date.now();return v}}catch{}
  return Date.now()-solAt<3e5?solPx:0}
const le64=n=>{const b=new Uint8Array(8);for(let i=0;i<8;i++){b[i]=Number(n&255n);n>>=8n}return b};
/* base units owed for a dollar price */
function owed(usd,asset,px){return asset==='USDC'?BigInt(Math.round(usd*1e6)):BigInt(Math.ceil(usd/px*1e4))*100000n}
function buildTx({from,to,asset,n,memo,blockhash}){
  const w=solanaWeb3,tx=new w.Transaction({feePayer:pk(from),recentBlockhash:blockhash}),k=(p,s,wr)=>({pubkey:p,isSigner:s,isWritable:wr});let ix;
  if(asset==='USDC'){const d=ata(to,USDC);
    tx.add(new w.TransactionInstruction({programId:pk(ATAP),keys:[k(pk(from),true,true),k(d,false,true),k(pk(to),false,false),k(pk(USDC),false,false),k(w.SystemProgram.programId,false,false),k(pk(TOK),false,false)],data:Uint8Array.of(1)}));
    ix=new w.TransactionInstruction({programId:pk(TOK),keys:[k(ata(from,USDC),false,true),k(pk(USDC),false,false),k(d,false,true),k(pk(from),true,false)],data:Uint8Array.of(12,...le64(n),6)});
  }else ix=w.SystemProgram.transfer({fromPubkey:pk(from),toPubkey:pk(to),lamports:n});
  tx.add(new w.TransactionInstruction({programId:pk(MEMO),keys:[],data:new TextEncoder().encode(memo)}));
  return tx.add(ix)}
async function realSend(o,onSig){
  await lib('web3');if(!W)throw Error('Connect a wallet first.');if(o.to===W.addr)throw Error('This wallet belongs to the seller. Connect a different one to pay.');
  const lam=BigInt((await rpc('getBalance',[W.addr])).value);
  if(o.asset==='SOL'&&lam<o.n+FEE)throw Error('Not enough SOL to cover this and the network fee.');
  if(o.asset==='USDC'){if(lam<FEE)throw Error('You need a little SOL to pay the network fee.');
    let have=0n;try{have=BigInt((await rpc('getTokenAccountBalance',[ata(W.addr,USDC).toBase58()])).value.amount)}catch{}
    if(have<o.n)throw Error('Not enough USDC for this payment.')}
  const{value:{blockhash}}=await rpc('getLatestBlockhash',[{commitment:'confirmed'}]);
  const tx=buildTx({...o,from:W.addr,blockhash});
  let r;try{r=await W.provider.signAndSendTransaction(tx)}catch(e){throw Error(/reject|denied|cancel/i.test(e?.message||'')?'Payment cancelled. Nothing was sent.':'Your wallet couldn’t send this. '+(e?.message||''))}
  const sig=typeof r==='string'?r:r.signature;onSig(sig);
  for(let i=0;i<20;i++){await new Promise(r=>setTimeout(r,1500));try{const s=(await rpc('getSignatureStatuses',[[sig]])).value[0];if(s?.err)throw{fail:1};if(s&&/confirmed|finalized/.test(s.confirmationStatus))return{sig,ok:true}}catch(e){if(e.fail){const x=Error('Solana rejected this payment. Only the network fee was charged.');x.failed=1;throw x}}}
  return{sig,ok:false}}
/* seller side: read the transaction from Solana and check it really paid this order */
function checkTx(t,{to,usd,memo,px}){
  if(!t||!t.meta||t.meta.err)return false;const m=t.transaction.message;
  if(!m.instructions.some(i=>(i.program==='spl-memo'||String(i.programId)===MEMO)&&i.parsed===memo))return false;
  const own=l=>(l||[]).filter(b=>b.owner===to&&b.mint===USDC).reduce((s,b)=>s+Number(b.uiTokenAmount.amount),0);
  const du=(own(t.meta.postTokenBalances)-own(t.meta.preTokenBalances))/1e6;if(du>=usd-.005)return'USDC';
  const i=m.accountKeys.findIndex(k=>(k.pubkey||k)===to);if(i<0||!px)return false;
  return(t.meta.postBalances[i]-t.meta.preBalances[i])/1e9*px>=usd*.96?'SOL':false}
async function verifyPaid(sig,o){for(let i=0;i<12;i++){try{const t=await rpc('getTransaction',[sig,{encoding:'jsonParsed',maxSupportedTransactionVersion:0,commitment:'confirmed'}]);if(t)return checkTx(t,{...o,px:await getPx()})}catch{}await new Promise(r=>setTimeout(r,2500))}return null}
const wallets=()=>[['Phantom',window.phantom?.solana],['Solflare',window.solflare],['Backpack',window.backpack]].filter(w=>w[1]&&(w[1].isPhantom||w[1].isSolflare||w[1].isBackpack||w[1].connect));
