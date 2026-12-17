// Home: scroll-driven origami stage
(function(){
const {$,$$,reduce}=Cap,F=Origami.forms,NS='http://www.w3.org/2000/svg';
const wrap=$('.stage-wrap'),stage=$('.stage'),paper=$('.paper'),svg=$('.paper svg'),panels=$$('.panel');
if(!wrap)return;
if(reduce){document.body.classList.add('static-mode');panels.forEach(p=>{const s=document.createElementNS(NS,'svg');s.setAttribute('class','st');p.prepend(s);const f=F[p.dataset.form];Origami.create(s).draw(f,f,1)});return}
const o=Origami.create(svg);
const KEYS=[['STRIP',.04,.09],['LETTERS',.09,.17],['TILES_A',.24,.31],['TILES_B',.31,.37],['KEY',.42,.49],['STAIRS',.55,.62],['CROWN',.68,.75],['VAULT_A',.81,.87],['VAULT_B',.87,.92],['LOGO',.94,.98]];
const R=panels.map(p=>p.dataset.range.split(',').map(Number));
const seqs=panels.map(p=>$$('[data-seq]',p));
const ticks=$$('.rail i'),numEl=$('.rail .num b'),hint=$('.hint'),floats=$$('.floaters i'),logo=$('header.top .brand img');
const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v;
let cur=0,target=0,intro=0,t0=performance.now(),last=-1,lastIntro=-1;
function progress(){const hh=$('header.top').offsetHeight,r=wrap.getBoundingClientRect(),total=wrap.offsetHeight-stage.offsetHeight;return clamp((hh-r.top)/total)}
function paperForm(p){
  if(p<.04&&intro<1){o.draw(F.SQUARE,F.LOGO,intro,.5);return}
  let prev='LOGO';
  for(const[k,a,b]of KEYS){if(p>=b){prev=k;continue}if(p>a){o.draw(F[prev],F[k],(p-a)/(b-a),k==='LETTERS'?1.4:.6);return}break}
  o.draw(F[prev],F[prev],1);
}
function frame(now){
  intro=clamp((now-t0-250)/1400);target=progress();cur+=(target-cur)*.16;if(Math.abs(target-cur)<.0002)cur=target;
  const p=cur;
  if(p!==last||intro!==lastIntro){
    last=p;lastIntro=intro;paperForm(p);
    let active=0;
    panels.forEach((el,i)=>{const[a,b]=R[i],f=.014;let op=Math.min(a===0?1:(p-a)/f,b>=1?1:(b-p)/f,1);op=clamp(op);
      el.style.opacity=op;el.style.transform=`translateY(${(1-op)*(p<(a+b)/2?28:-28)}px)`;el.classList.toggle('live',op>.5);if(op>.5)active=i;
      if(op>0&&seqs[i].length){const l=(p-a)/(b-a),n=seqs[i].length;seqs[i].forEach((s,j)=>s.classList.toggle('on',l>.08+j/n*.62))}});
    ticks.forEach((t,i)=>t.classList.toggle('on',i===active));if(numEl)numEl.textContent=String(active+1).padStart(2,'0');
    if(hint)hint.style.opacity=p>.015?0:1;
    floats.forEach(f=>{f.style.transform=`translateY(${-p*+f.dataset.sp*innerHeight}px) rotate(${45+p*+f.dataset.sp*90}deg)`});
    // dock the C into the header logo at the end
    const d=clamp((p-.972)/.028),e=d*d*(3-2*d);
    if(e>0&&logo){const lr=logo.getBoundingClientRect(),pr=stage.getBoundingClientRect(),w=paper.offsetWidth,h=paper.offsetHeight;
      const cx=pr.left+paper.offsetLeft+w/2,cy=pr.top+paper.offsetTop+h/2,sr=svg.getBoundingClientRect();
      const unit=Math.min(svg.clientWidth/1000,svg.clientHeight/660),s=lr.height/(408*unit);
      paper.style.transform=`translate(${(lr.left+lr.width/2-cx)*e}px,${(lr.top+lr.height/2-cy)*e}px) scale(${1-(1-s)*e})`;paper.style.zIndex=90}
    else{paper.style.transform='';paper.style.zIndex=''}
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
})();
