/* Everything that works without WebGL: prices, savings, copy, menu. The 3D reads window.nulo. */
(()=>{
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)],root=document.documentElement;
// [name, logo, list $ per 1M output, example % off, example $]
const M=[['Claude Opus 5.6','claude',20,71,5.8],['Claude Sonnet 5.6','claude',10,82,1.8],['GPT-6.3 Astra','openai',40,64,14.4],['Gemini Helium','gemini',7.5,91,.675],['Kimi K3.2 Flash','kimi',1.2,88,.144],['GLM 5.4','zai',4.4,79,.924],['Mistral 5 Flash','mistral',.24,58,.101],['DeepSeek V4.1 Flash','deepseek',.06,47,.032]];
const money=v=>'$'+(v<1?v.toFixed(3):v.toFixed(2)),usd=v=>'$'+v.toLocaleString('en-US');
const S=window.nulo={M,money,usd,sel:1,spend:710,version:0,calm:matchMedia('(prefers-reduced-motion:reduce)').matches};
const ico=S.ico=k=>(window.MONO&&MONO[k])||'';

/* price list. The picked row says the saving in words, right where you tapped. */
const rows=$('#rows');
rows.innerHTML=M.map(([n,k,list,off,ex],i)=>`<button type="button" class="row" data-i="${i}" aria-pressed="false" aria-label="${n}. List price ${money(list)}. Example Nulo price ${money(ex)}. ${off}% off."><span class="name"><span class="ic">${ico(k)}</span>${n}</span><span class="list"><s>${money(list)}</s></span><span class="ex"><i>Example</i> ${money(ex)}</span><span class="off">${off}%<i> off</i></span><span class="pay">Keep about <b>$${off}</b> of every $100</span></button>`).join('');
const paint=i=>$$('.row').forEach((r,j)=>r.setAttribute('aria-pressed',j==i));paint(1);
rows.addEventListener('click',e=>{const r=e.target.closest('.row');if(r){const i=+r.dataset.i;pick(i);$('#pick-sr').textContent=`${M[i][0]}: keep about $${M[i][3]} of every $100. Example.`}});

const model=$('#model'),spend=$('#spend');
model.innerHTML=M.map((m,i)=>`<option value="${i}">${m[0]}</option>`).join('');
let shown=582,raf=0,say=0;
function savings(){const[n,,,off]=M[S.sel],keep=Math.round(S.spend*off/100),bill=S.spend-keep;S.keep=keep;S.bill=bill;
  $('#s-spend').textContent=usd(S.spend);$('#s-model').textContent=n;$('#bill').textContent=usd(bill);model.value=S.sel;
  spend.style.setProperty('--p',(S.spend-10)/1990*100+'%');spend.setAttribute('aria-valuetext',usd(S.spend)+' a month');
  clearTimeout(say);say=setTimeout(()=>$('#keep-sr').textContent=`You'd keep ${usd(keep)}, estimate from example prices`,600);
  cancelAnimationFrame(raf);const from=shown,t0=performance.now();
  const step=t=>{const k=S.calm?1:Math.min(1,Math.max(0,t-t0)/260);shown=Math.round(from+(keep-from)*(1-(1-k)**3));$('#keep').textContent=usd(shown);if(k<1)raf=requestAnimationFrame(step)};raf=requestAnimationFrame(step)}
function pick(i){S.sel=i;S.version++;paint(i);savings()}
S.pick=pick;
model.addEventListener('change',()=>pick(+model.value));
spend.addEventListener('input',()=>{S.spend=+spend.value;S.version++;savings()});
spend.value=710;savings();

/* the reward for sweeping: an honest count of the cubes you touched */
const saved=$('#saved'),hint=matchMedia('(pointer:coarse)').matches?'Swipe to save them':'Sweep to save them';saved.textContent=hint;
S.saved=n=>{const t=n?`You saved ${n}`:hint;if(saved.textContent!=t){saved.textContent=t;saved.classList.toggle('won',n>0)}};

const copy=$('#copy'),line=$('#line');let back;
copy.addEventListener('click',async()=>{clearTimeout(back);try{await navigator.clipboard.writeText('base_url = "https://api.nulo.example/v1"');copy.textContent='Copied';S.arrive?.()}
  catch{const r=document.createRange();r.selectNodeContents(line);const s=getSelection();s.removeAllRanges();s.addRange(r);copy.textContent='Select it to copy'}
  back=setTimeout(()=>copy.textContent='Copy line',2200)});

const bar=$('#top-bar'),head=()=>bar.classList.toggle('scrolled',scrollY>12);
addEventListener('scroll',head,{passive:true});head();
const menu=$('#menu');menu.addEventListener('click',e=>{if(e.target.closest('a'))menu.open=false});
addEventListener('keydown',e=>{if(e.key=='Escape'&&menu.open){menu.open=false;menu.querySelector('summary').focus()}});
addEventListener('pointerdown',e=>{if(menu.open&&!menu.contains(e.target))menu.open=false});

/* 3D. Anything that goes wrong, at load or later, lands on the pictures. Runs once. */
S.nogl=()=>{if(S.off)return;S.off=1;root.classList.add('nogl');root.classList.remove('ready');$$('img[data-src]').forEach(i=>i.src=i.dataset.src)};
(async()=>{const q=new URLSearchParams(location.search);try{const K=await import('./kit.js'),g=K.canWebGL();
  if(!g.ok||q.has('nogl')||(g.soft&&!q.has('q')))return S.nogl();
  (await import('./scene.js')).start(g)}catch(e){console.warn('Nulo 3D off:',e);S.nogl()}})();
})();
