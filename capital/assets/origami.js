// Origami engine: every form is 24 quads on a shared grid; folds are vertex tweens with front/back colour swap.
(function(){
const N=24,FRONT=[200,241,105],BACK=[168,205,74];
const R=(x,y,w,h,b)=>({p:[x,y,x+w,y,x+w,y+h,x,y+h],b:!!b});
const Q=(ax,ay,bx,by,dx,dy,b)=>({p:[ax+dx,ay+dy,bx+dx,by+dy,bx-dx,by-dy,ax-dx,ay-dy],b:!!b});
const P=(p,b)=>({p,b:!!b});
const mv=(q,dx,dy,s=1)=>({p:q.p.map((v,i)=>v*s+(i%2?dy:dx)),b:q.b});
const spread=base=>Array.from({length:N},(_,i)=>base[Math.floor(i*base.length/N)]);

const SQUARE=spread([R(-180,-180,180,180),R(0,-180,180,180,1),R(-180,0,180,180,1),R(0,0,180,180)]);
// ribbon C
const sc=(F,k,dy=0)=>F.map(q=>mv(q,0,dy,k));
const LOGO=sc(spread([Q(-128,0,-8,-120,46,0,1),Q(-8,-120,72,-40,46,0,0),Q(-128,0,-8,120,46,0,0),Q(-8,120,72,40,46,0,1)]),1.7);
const STRIP=Array.from({length:N},(_,i)=>R(-444+i*37,-26,37.5,52,i%2));
// CAPITAL letters
function letters(){
  const t=26,h=150,L=[
   [92,[R(0,0,t,h),R(0,0,92,t,1),R(0,h-t,92,t,1)]],
   [100,[Q(13,150,50,0,13,0),Q(87,150,50,0,13,0,1),R(27,92,46,22,1)]],
   [92,[R(0,0,t,h),R(0,0,92,t,1),R(0,62,92,t,1),R(92-t,0,t,88)]],
   [26,[R(0,0,t,h)]],
   [96,[R(0,0,96,t,1),R(35,0,t,h)]],
   [100,[Q(13,150,50,0,13,0),Q(87,150,50,0,13,0,1),R(27,92,46,22,1)]],
   [84,[R(0,0,t,h),R(0,h-t,84,t,1)]]];
  const gap=18,total=L.reduce((a,l)=>a+l[0],0)+gap*6,s=1.28;let x=-total/2;const out=[];
  L.forEach(([w,qs])=>{qs.forEach(q=>out.push(mv(mv(q,x,-h/2),0,0,s)));x+=w+gap});
  return spread(out);
}
const LETTERS=letters();
function tiles(cx,cy){
  const sq=[P([-78,-78,78,-78,-78,78,-78,78]),P([78,-78,78,78,-78,78,-78,78],1)];
  const di=[P([0,-98,0,98,-98,0,-98,0]),P([0,-98,98,0,0,98,0,98],1)];
  const bo=[Q(34,-98,-30,6,34,0),Q(30,-6,-34,98,34,0,1)];
  return spread([...sq.map(q=>mv(q,cx[0],cy[0])),...di.map(q=>mv(q,cx[1],cy[1])),...bo.map(q=>mv(q,cx[2],cy[2]))]);
}
const TILES_A=tiles([-330,0,330],[-56,48,-24]), TILES_B=tiles([-196,0,196],[0,0,0]);
const KEY=spread([
  Q(-300,0,-200,-100,24,0,1),Q(-200,-100,-100,0,24,0),Q(-100,0,-200,100,24,0,1),Q(-200,100,-300,0,24,0),
  R(-80,-19,200,38),R(120,-19,200,38,1),R(210,19,34,58),R(266,19,34,40,1)]);
const STAIRS=spread([0,1,2].flatMap(k=>{const x=-228+k*152,hh=86*(k+1);return[R(x,130-hh,152,hh,k%2),R(x,130-hh-20,152,20,!(k%2))]}));
const CROWN=spread([0,1,2,3].flatMap(j=>{const y=118-j*66,w=190-j*34;return[Q(-w,y+w*.42,0,y,0,19,j%2),Q(w,y+w*.42,0,y,0,19,!(j%2))]}));
function vault(open){
  const box=[R(-140,-70,280,150),P([-140,-70,140,-70,108,-122,-108,-122],1),P([-140,-70,-108,-122,-196,-160,-228,-108]),P([140,-70,108,-122,196,-160,228,-108],1)];
  const b=Array.from({length:12},(_,i)=>box[Math.floor(i/3)]);
  const coins=Array.from({length:12},(_,i)=>{const r=open?15+(i%3)*3:1,x=open?-286+i*52:-60+i*11,y=open?168+((i*7)%4)*24:-92;return P([x,y-r,x+r,y,x,y+r,x-r,y],i%2)});
  return[...b,...coins];
}
const VAULT_A=vault(0),VAULT_B=vault(1);
const up=(F,k,dy)=>F.map(q=>mv(q,0,dy||0,k));
const forms={SQUARE,LOGO,STRIP,LETTERS,TILES_A:up(TILES_A,1.08),TILES_B:up(TILES_B,1.3),KEY:up(KEY,1.3),STAIRS:up(STAIRS,1.45,30),CROWN:up(CROWN,1.4,-70),VAULT_A:up(VAULT_A,1.12,-10),VAULT_B:up(VAULT_B,1.12,-10)};

const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v;
function create(svg){
  svg.setAttribute('viewBox','-500 -330 1000 660');
  const NS='http://www.w3.org/2000/svg',els=[];
  for(let i=0;i<N;i++){const p=document.createElementNS(NS,'polygon');svg.appendChild(p);els.push(p)}
  let lastKey='';
  function draw(A,B,t,stag=.6){
    const key=A===B?'s'+Object.keys(forms).find(k=>forms[k]===A):null;
    if(key&&key===lastKey)return;lastKey=key||'';
    for(let i=0;i<N;i++){
      const a=A[i],b=B[i];let tq=clamp(t*(1+stag)-stag*i/(N-1));const e=.5-.5*Math.cos(Math.PI*tq);
      let pts='';for(let k=0;k<8;k+=2)pts+=(a.p[k]+(b.p[k]-a.p[k])*e).toFixed(1)+','+(a.p[k+1]+(b.p[k+1]-a.p[k+1])*e).toFixed(1)+' ';
      const back=tq<.5?a.b:b.b,c=back?BACK:FRONT,sh=A===B?1:1-.34*Math.sin(Math.PI*tq);
      els[i].setAttribute('points',pts);els[i].setAttribute('fill',`rgb(${c[0]*sh|0},${c[1]*sh|0},${c[2]*sh|0})`);
    }
  }
  return {draw};
}
// Static symbol that folds in from a square when it scrolls into view
function symbol(svg,name){
  const o=create(svg),F=forms[name]||forms.LOGO,reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(reduce){o.draw(F,F,1);return}
  o.draw(SQUARE,SQUARE,0);
  new IntersectionObserver((es,ob)=>{if(!es[0].isIntersecting)return;ob.disconnect();const t0=performance.now();(function f(t){const k=Math.min(1,(t-t0)/1300);o.draw(SQUARE,F,k);if(k<1)requestAnimationFrame(f);else o.draw(F,F,1)})(t0)},{threshold:.3}).observe(svg);
}
window.Origami={forms,create,symbol,N};
document.querySelectorAll('svg[data-origami]').forEach(s=>symbol(s,s.dataset.origami));
})();
