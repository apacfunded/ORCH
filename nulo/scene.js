/* One dark room, nine layouts of the same glass cubes. Every layout is fitted to a DOM "stage" box,
   so the 3D moves with the page and editing the CSS moves the 3D. Words are never covered: see uRect in kit.js. */
import * as T from 'three';
import * as K from './kit.js';
const {clamp,smooth,rnd,calm}=K,N=window.nulo,root=document.documentElement,mix=(a,b,k)=>a+(b-a)*k,V3=(...a)=>new T.Vector3(...a);
const PAGE=new T.Color('#12081a');

export function start(gl){
const cv=document.getElementById('gl'),R=K.makeRenderer(cv),scene=new T.Scene(),cam=new T.PerspectiveCamera(30,1,.3,120),env=K.makeEnv(R);
R.setClearColor(PAGE,1);
new MutationObserver(()=>{if(root.classList.contains('nogl')){N.nogl();loop?.stop()}}).observe(root,{attributes:true,attributeFilter:['class']});
let cubes,knot=null,loop=null,dirty=2;
const kq=q=>q>2?2:q>0?1:0;                                         // fur is the costliest thing here, keep it modest
const gov=K.makeGovernor(R,{soft:gl.soft,onTier:q=>{cubes?.setQuality(q);knot?.setQuality(Math.min(kq(q),knot.q))}});
const phone=()=>innerWidth<=760||innerWidth/innerHeight<=.8,COUNT=gov.tier>=2?250:210;
const secs=[...document.querySelectorAll('[data-scene]')],stages=secs.map(s=>s.querySelector('.stage')),NS=secs.length,code=document.getElementById('codecard');

/* camera per scene: height and turn in degrees, distance */
const WIDE=[[31,27,11.5],[15,0,14],[13,-20,17],[15,-24,16],[7,-24,15],[15,-16,17],[24,0,16],[7,0,16],[5,0,16]],TALL=[[38,20,13],[19,0,15],[19,-14,24],[15,-20,15],[9,-16,15],[17,-12,17],[30,0,16],[7,0,16],[5,0,16]];
let VIEW=[],P=phone();
/* light shafts per scene, in stage units: x, where it lands, half width, strength */
const SHAFT=[[[-.32,-.1,.10,.35],[.0,-.2,.15,.55],[.34,-.22,.11,.42],[.62,-.1,.1,.25]],[[-.18,.1,.05,.6],[.05,.1,.09,1],[.26,.1,.05,.7],[.4,.1,.04,.4]],[[-.36,-.3,.12,1],[-.02,.1,.07,.3],[.2,.2,.08,.35],[.42,.3,.09,.4]],[[.05,-.3,.2,.95],[-.3,.1,.07,.3],[.36,.1,.09,.35],[.6,0,.05,.2]],[[-.1,-.2,.26,.55],[.35,-.2,.12,.35],[-.5,0,.08,.2],[.6,0,.05,.2]],[[-.25,-.2,.16,.45],[.2,-.2,.24,.75],[.55,0,.07,.2],[-.6,0,.07,.2]],[[0,-.1,.16,1],[-.18,.1,.05,.4],[.2,.1,.06,.4],[.36,.1,.04,.3]],[[0,-.2,.2,.45],[-.4,0,.07,.25],[.35,0,.09,.3],[.6,0,.05,.2]],[[-.02,-.2,.24,.75],[-.42,0,.07,.35],[.36,0,.09,.5],[.6,0,.05,.3]]];
const HAZE=[.35,.7,.85,.8,.7,.75,.8,.7,1.15],WALL=[.5,1,1,1,1,1,1,1,1.15],LANE=[1,0,0,0,0,0,0,0,0];

let U=60,W=innerWidth,H=innerHeight;const size=[],info={};
const day=Array.from({length:35},(_,d)=>({glow:1,shade:0,lift:0,v:0,saved:false,gone:false,flash:0}));
const L=Array.from({length:NS},()=>[]),none=()=>({p:[0,0,0],s:0,glow:0,shade:.4});

/* perspective maths for one view: world -> stage units and back. The stage centre always looks at the world origin. */
const proj=([x,y,z],[el,az,D])=>{const q=x*Math.sin(az)+z*Math.cos(az),b=y*Math.sin(el)+q*Math.cos(el),f=D/(D-b);return[(x*Math.cos(az)-z*Math.sin(az))*f,(y*Math.cos(el)-q*Math.sin(el))*f]};
const face=(sx,sy,[el,az],b=0)=>[sx*Math.cos(az)-sy*Math.sin(az)*Math.sin(el)+b*Math.sin(az)*Math.cos(el),sy*Math.cos(el)+b*Math.sin(el),-sx*Math.sin(az)-sy*Math.cos(az)*Math.sin(el)+b*Math.cos(az)*Math.cos(el)];
const at=(sx,sy,y,v)=>{const[el,az,D]=v,e=[D*Math.sin(az)*Math.cos(el),D*Math.sin(el),D*Math.cos(az)*Math.cos(el)],s=face(sx,sy,v),t=(y-e[1])/Math.min(-1e-3,s[1]-e[1]);return[e[0]+(s[0]-e[0])*t,y,e[2]+(s[2]-e[2])*t]};
/* scale points until they fill a w x h box. off = how far to shift the lens so the box is centred on ox,oy */
function fit(pts,v,w,h,ox=0,oy=0,maxK=9){let k=1,cx=0,cy=0;
  for(let n=0;n<9;n++){let a=1e9,b=-1e9,c=1e9,d=-1e9;for(const p of pts){const[x,y]=proj([p[0]*k,p[1]*k,p[2]*k],v);a=Math.min(a,x);b=Math.max(b,x);c=Math.min(c,y);d=Math.max(d,y)}
    cx=(a+b)/2;cy=(c+d)/2;if(n<8)k*=mix(1,Math.min(w/(b-a),h/(d-c),maxK/k),.8)}
  return{k,off:[ox-cx,oy-cy],to:(x,y,z)=>[x*k,y*k,z*k]}}
const corners=(x,y,z,s=.5)=>[[-1,-1],[1,-1],[-1,1],[1,1]].flatMap(([i,j])=>[[x+i*s,y-s,z+j*s],[x+i*s,y+s,z+j*s]]);
const turn=(i,m)=>[(rnd(i,4)-.5)*m,rnd(i,5)*6.28,(rnd(i,6)-.5)*m];

/* ---------- 0: the month. A blade of light is "today". ---------- */
const GAP=1.2;
function hero(){const[w,h]=size[0],v=VIEW[0],c=[];for(const x of[-3,3])for(const z of[-2,2])c.push(...corners(x*GAP,.5,z*GAP));
  info.h=fit(c,v,w*(P?1.0:1.12),h*(P?.72:.86),P?0:w*.03,P?-h*.1:-h*.07);for(let d=0;d<35;d++)heroDay(d)}
function heroDay(d){const D=day[d],{k,to}=info.h,col=d%7,row=d/7|0,dead=D.shade,up=D.lift;
  L[0][d]={p:to((col-3)*GAP+(rnd(d,15)-.5)*.16*dead,.5+up,(row-2)*GAP+(rnd(d,16)-.5)*.16*dead),r:[(rnd(d,41)-.5)*.1*dead-up*.5,(rnd(d,42)-.5)*(.12+.5*dead)+up*.9,(rnd(d,43)-.5)*.1*dead+up*.3],s:k*(1+up*.06),glow:D.glow+D.flash,shade:D.shade,delay:(col+row*.6)/11};
  cubes?.set(0,d,L[0][d])}

/* ---------- 1: the heap. Mostly dead, a few alive. ---------- */
const LIT=[[1.35,.68,3.1,1.36],[-3.0,.5,2.0,1],[3.9,.5,1.2,1],[-.7,1.42,-.6,1],[-4.9,.5,-1.8,1],[2.1,1.45,-2.4,1],[6.2,.5,-3,1],[-1.2,2.25,-3.6,1]];
const heap=(()=>{const a=LIT.map(l=>[l[0],l[1],l[2]]);for(let i=0;a.length<COUNT&&i<16000;i++){const q=a.length/COUNT,lay=q<.6?0:q<.88?1:2,rr=[9,5.8,3.4][lay],x=(rnd(i,1)-.5)*2*rr,z=(rnd(i,2)-.5)*2*rr*.95-1.6-lay*.7,y=.5+lay*.9;
  if(lay&&z>1.2)continue;if(Math.hypot(x-1.35,z-3.5)<1.25)continue;if(a.every(p=>!(Math.abs(p[1]-y)<.8&&(p[0]-x)**2+(p[2]-z)**2<1.19)))a.push([x,y,z])}return a})();
function pile(){const[w,h]=size[1],v=VIEW[1],k=P?w/9.2:Math.min(w/19,h/5.6),o=at(0,P?-h*.19:-h*.17,0,v);info.p={k,to:(x,y,z)=>[x*k+o[0],y*k,z*k+o[2]]};
  L[1]=heap.map(([x,y,z],i)=>({p:info.p.to(x,y-(y>.7&&i>7?.04:0),z),r:i?(y>.7&&i>7?turn(i,1.3):[0,rnd(i,5)*6,0]):[0,.62,0],s:k*(i<8?LIT[i][3]:.97),glow:i<8?(i?.85:1.1):0,shade:i<8?0:.25+.5*rnd(i,7),delay:i<8?i/10:rnd(i,3)}))}
const usedAt=()=>heap.slice(8).reduce((a,p)=>{const d=p=>(p[0]+(P?1.3:2.1))**2+(p[2]-4)**2+(p[1]>.7?99:0);return d(p)<d(a)?p:a});

/* ---------- 2: a stair of prices, cheapest in front ---------- */
const ORD=[7,6,4,3,5,1,0,2],tall=j=>.5+(Math.log(N.M[ORD[j]][4])-Math.log(.03))/Math.log(1400)*3.4;
const step=j=>P?[-2.3+j*.62,3.5-j*1.75]:[-5.6+j*1.75,2.2-j*.95];
function stair(){const[w,h]=size[2],v=VIEW[2],c=[];for(let j=0;j<8;j++){const[x,z]=step(j);c.push(...corners(x,tall(j)+.5,z,.6),[x-.9,0,z+.9],[x+.9,0,z+.9])}
  const f=info.s=fit(c,v,w*.98,h*(P?.9:.8),0,P?0:-h*.02);L[2]=[];for(let j=0;j<8;j++){const[x,z]=step(j);L[2][j]={p:f.to(x,tall(j)+.53,z),r:[0,.1+(rnd(j,5)-.5)*.4,0],s:f.k*1.02,glow:j?.72:1.15,shade:0,delay:j*.1}}}

/* ---------- 3: into your app ---------- */
function app(){const[w,h]=size[3],v=VIEW[3],c=[...corners(-1.8,.5,0),...corners(1.8,.5,0),...corners(0,1.1,.9)],f=info.a=fit(c,v,w*(P?.6:.5),h*.46,P?0:w*.02,-h*.24,1.9);
  const top=f.to(0,1.72,0),[tx,ty]=proj(top,v);info.slot=[tx,ty];info.in=[w*.5-f.off[0]+.3,h*.5-f.off[1]+.3];flow(0)}
function flow(t){const[w,h]=size[3],v=VIEW[3],s=info.a.k*.62,[tx,ty]=info.slot;
  for(let j=0;j<8;j++){const f=(j/8+t*.11)%1,g=f*f,x=tx+(P?-w*.42:info.in[0]-tx)*Math.pow(1-f,1.35),y=ty+(info.in[1]-ty)*(1-g)*(1-.25*f)-s*.6*smooth(.93,1,f),k=smooth(0,.09,f)*(1-.25*smooth(.9,1,f))*(1-smooth(.975,1,f));
    const o={p:face(x,y,v,(1-f)*-1.5),r:[f*5,f*3,f*2],s:s*k,glow:1,shade:0,delay:j*.06};
    if(info.last3&&f<info.last3[j])N.arrive();(info.last3||(info.last3=[]))[j]=f;L[3][j]=o;cubes?.set(3,j,o)}}

/* ---------- 4: every $100 as a wall of cubes. Violet stays yours. ---------- */
const hue=new Float32Array(100),hop=new Float32Array(100),hv=new Float32Array(100);let COL=10,ROW=10;
const mine=i=>{const c=i%COL,r=i/COL|0;return c*ROW+(ROW-1-r)<Math.round(COL*ROW*N.M[N.sel][3]/100)};
function wall(){const[w,h]=size[4],v=VIEW[4];COL=P?20:10;ROW=P?5:10;const c=[],e=(COL-1)*.52;for(const x of[-e,e])for(const y of[.5,.5+(ROW-1)*1.04])c.push(...corners(x,y,0));
  info.w=fit(c,v,w*(P?.94:.92),h*(P?.66:.7),0,P?-h*.1:-h*.06);L[4]=[];for(let i=0;i<100;i++){hue[i]=mine(i)?1:0;brick(i)}}
function brick(i){const c=i%COL,r=i/COL|0,o=r<ROW?{p:info.w.to((c-(COL-1)/2)*1.04,.5+r*1.04,hop[i]*.9),r:[hop[i]*-.9,hop[i]*.5,0],s:info.w.k*.98,glow:hue[i]*.74,shade:(1-hue[i])*(.35+.35*rnd(i,7)),delay:c/COL*.7+r*.02}:none();L[4][i]=o;cubes?.set(4,i,o)}

/* ---------- 5: two stacks, one cube is $20 ---------- */
const KEEP=100,val=new Float32Array(164),want=new Float32Array(164),slot=i=>i<KEEP?[1.95+(i%4-1.5)*1.04,.5+Math.floor(i/16)*1.02,(Math.floor(i/4)%4-1.5)*1.04]:[-2.65+((i-KEEP)%3-1)*1.04,.5+Math.floor((i-KEEP)/9)*1.02,(Math.floor((i-KEEP)/3)%3-1)*1.04];
const wants=()=>{const n=Math.round(N.spend/20),k=clamp(Math.round(N.spend*N.M[N.sel][3]/2000),1,99),p=Math.max(1,n-k);for(let i=0;i<164;i++)want[i]=i<KEEP?+(i<k):+(i-KEEP<p);info.k5=k;info.p5=p};
function stacks(){const[w,h]=size[5],v=VIEW[5],c=[];for(const i of[0,3,12,15,80,83,92,95,100,102,106,108])c.push(...corners(...slot(i)));info.m=fit(c,v,w*.96,h*(P?.72:.82),0,P?-h*.09:-h*.03);wants();val.set(want);L[5]=[];for(let i=0;i<Math.min(COUNT,164);i++)coin(i)}
function coin(i){const p=slot(i),v=val[i],k=i<KEEP,o={p:info.m.to(p[0],p[1]+(1-v)*(1-v)*4,p[2]),r:[0,(rnd(i,5)-.5)*.14,0],s:info.m.k*.98*Math.min(1,v*1.6),glow:k?.7:0,shade:k?0:.3+.35*rnd(i,7),delay:.5*rnd(i,3)};L[5][i]=o;cubes?.set(5,i,o)}

/* ---------- 6: the planned pool, 7: a loose drift by the questions, 8: through the knot ---------- */
function rest(){{const[w,h]=size[6],v=VIEW[6],c=[];for(let a=0;a<12;a++)c.push([Math.cos(a*.5236)*4.66,0,Math.sin(a*.5236)*4.66],[Math.cos(a*.5236)*4.5,.52,Math.sin(a*.5236)*4.5]);
    const f=info.r=fit(c,v,w*(P?1.02:.62),h*.8,0,P?-h*.06:-h*.03);
    L[6]=Array.from({length:COUNT},(_,i)=>{const a=i*2.39996,r=.45+Math.sqrt((i+.5)/COUNT)*2.75,l=i<8||rnd(i,2)>.2;return{p:f.to(Math.cos(a)*r,.4+.2*rnd(i,8)+.4*(1-r/3.3),Math.sin(a)*r),r:turn(i,.9),s:f.k*(.3+.27*rnd(i,4)),glow:l?.55+.45*rnd(i,6):0,shade:.3,delay:rnd(i,3)}})}
  {const[w,h]=size[7],v=VIEW[7];L[7]=Array.from({length:COUNT},(_,i)=>{if(i>=(P?14:34))return none();const a=i*2.39996,r=Math.sqrt((i+.5)/(P?14:34));return{p:face(Math.cos(a)*r*w*.47,Math.sin(a)*r*h*.43,v,(rnd(i,3)-.6)*5),r:turn(i,5),s:.28+.95*rnd(i,13)**2.4,glow:rnd(i,6)>.34?1:0,shade:.35+.4*rnd(i,7),delay:rnd(i,2)}})}
  {const[w,h]=size[8],k=info.e=Math.min(w/(P?6.1:6.5),h/(P?5.9:6.2));L[8]=Array.from({length:COUNT},(_,i)=>{const a=rnd(i,1)*6.28,r=Math.sqrt(rnd(i,2))*4.4*k;return i>(P?90:130)&&i>7?none():{p:[Math.cos(a)*r,Math.sin(a)*r*.8,(rnd(i,5)-.5)*3*k],r:turn(i,4),s:k*(.13+.42*rnd(i,4)**2),glow:rnd(i,6)>.2?1.1:0,shade:.2,delay:rnd(i,3)}})}}

/* a cube a layout does not use waits, at size 0, where its next or last place is */
const used=[];
function fill(){for(let a=0;a<NS;a++){used[a]=1;L[a].forEach((o,i)=>{if(o&&(o.s>0||a==4||a==5))used[a]=i+1})}for(let a=0;a<NS;a++)for(let i=0;i<COUNT;i++)if(!L[a][i]||!(L[a][i].s>0)){const n=[a+1,a-1,a+2,a-2].map(b=>L[b]?.[i]).find(o=>o?.s>0),f=L[a][i]||none();L[a][i]={...f,p:n?n.p:[0,0,0],r:n?.r,s:0,glow:n?.glow||0,shade:n?.shade??.4,delay:n?.delay??rnd(i,3)}}}

/* ---------- measuring the page ---------- */
let tops=[],hs=[],box=[],solid=[];
function measure(){const sy=scrollY,rc=r=>[r.left,r.top+sy,r.width,r.height];
  tops=secs.map(s=>s.getBoundingClientRect().top+sy);hs=secs.map(s=>s.offsetHeight);box=stages.map(s=>rc(s.getBoundingClientRect()));
  solid=secs.map((s,i)=>{const c=s.querySelector('.copy'),mid=box[i][1]+box[i][3]/2,A=[],B=[],C=[],put=(l,r)=>{if(r.width>1&&r.height>1)l.push(r)};
    const split=getComputedStyle(c).display=='contents',tw=document.createTreeWalker(s,NodeFilter.SHOW_TEXT),rg=document.createRange();
    for(let n;n=tw.nextNode();){const e=n.parentElement;if(!n.data.trim()||e.closest('.sr,option,.stage'))continue;rg.selectNodeContents(n);const r=rg.getBoundingClientRect();put(e.closest('.copy')?(split&&r.top+sy>mid?B:A):C,r)}
    for(const e of s.querySelectorAll('.btn,.pill,.ca,.row,select,input,.card'))put(e.closest('.copy')?(split&&e.getBoundingClientRect().top+sy>mid?B:A):C,e.getBoundingClientRect());
    return[A,B,C].filter(l=>l.length).map(l=>{const a=Math.min(...l.map(r=>r.left))-12,b=Math.max(...l.map(r=>r.right))+14,t=Math.min(...l.map(r=>r.top))+sy-8,d=Math.max(...l.map(r=>r.bottom))+sy+8;return[(a+b)/2,(t+d)/2,(b-a)/2,(d-t)/2]})});dirty=2}
const sized=()=>{for(let i=0;i<NS;i++)size[i]=[Math.max(40,box[i][2])/U,Math.max(40,box[i][3])/U]};
let key='';
function build(){measure();W=innerWidth;H=cv.clientHeight||innerHeight;const k=W+'x'+H+box.map(b=>b.map(Math.round).join()).join('|');if(k==key)return;key=k; // address bar sliding in and out changes nothing here
  P=phone();VIEW=(P?TALL:WIDE).map(([a,b,d])=>[a*Math.PI/180,b*Math.PI/180,d]);U=P?W/8.4:Math.min(box[0][2]/8.2,H/8);sized();
  hero();pile();stair();app();wall();stacks();rest();fill();
  if(cubes)for(let a=0;a<NS;a++)cubes.setArrangement(a,i=>L[a][i]);
  gov.resize(W,H);dirty=2}
build();

cubes=K.makeGlassCubes({count:COUNT,env,quality:gov.tier,arc:1.7,stagger:.7,wear:.5,flaws:1,halo:.62,floor:{room:true},arrangements:L.map((_,a)=>({bob:[0,0,.015,0,0,0,0,.16,0][a],place:i=>L[a][i]}))});
Object.assign(cubes.push,{force:26,radius:1.5,lift:.3,damp:11,max:.8});
const cu=cubes.uniforms;cu.uFog.value.copy(PAGE);cu.uFogR.value.set(15,40);cu.uGain.value=.62;cu.uGlowCol.value.setRGB(.31,.022,.84);cu.uHot.value.setRGB(.52,.10,.80);cu.uRound.value=.17;
scene.add(cubes.group);

/* ---------- the room: floor, far arches and light shafts in one full-screen pass behind everything ---------- */
const shared={uFlaw:cu.uFlaw,uLights:cu.uLights,uGlowCol:cu.uGlowCol,uWarm:cu.uWarm,uWarmCol:cu.uWarmCol,uBlade:cu.uBlade,uRect:cu.uRect,uView:cu.uView,uTime:{value:0},uPage:{value:PAGE}};
const ru={...shared,uInv:{value:new T.Matrix4()},uEye:{value:V3()},uYaw:{value:new T.Vector2()},uShaft:{value:Array.from({length:4},()=>new T.Vector4())},uHaze:{value:1},uWall:{value:1},uSide:{value:9.5},uWalk:{value:0},uLane:{value:new T.Vector4()},uLaneA:{value:0},uKey:{value:new T.Vector4()}};
const SOFT=`float clear_(vec2 px){float m=1.;for(int j=0;j<6;j++){vec4 R=uRect[j];if(R.z<=0.)continue;vec2 q=abs(px-R.xy)-R.zw;m=min(m,.22+.78*smoothstep(-10.,110.,length(max(q,0.))+min(max(q.x,q.y),0.)));}return m*(.35+.65*smoothstep(30.,130.,px.y));}`;
const room=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({uniforms:ru,depthWrite:false,vertexShader:`varying vec2 v;void main(){v=position.xy;gl_Position=vec4(v,.99999,1.);}`,
 fragmentShader:`uniform sampler2D uFlaw;uniform mat4 uInv;uniform vec3 uEye,uGlowCol,uWarmCol,uPage,uView;uniform vec2 uYaw;uniform vec4 uRect[6],uLights[8],uWarm,uBlade,uShaft[4],uLane,uKey;uniform float uSide,uHaze,uWall,uWalk,uLaneA,uTime;varying vec2 v;
 `+SOFT+`
 void main(){vec4 f4=uInv*vec4(v,1.,1.);vec3 d=normalize(f4.xyz/f4.w-uEye);vec2 px=vec2(v.x*.5+.5,.5-v.y*.5)*uView.xy;float cl=clear_(px);
  vec3 r=vec3(d.x*uYaw.x-d.z*uYaw.y,d.y,-(d.x*uYaw.y+d.z*uYaw.x));                    // the same ray in the room's own frame
  float hz=exp(-max(d.y,0.)*max(d.y,0.)*9.-max(-d.y,0.)*5.)*exp(-r.x*r.x*4.5);
  vec3 air=uPage*.50+vec3(.030,.017,.046)*hz*uHaze,c=air;
  float tf=d.y<-.002?-uEye.y/d.y:1e4,tw=uSide/max(abs(r.x),.001);
  if(tw<tf){ // arches down both sides
    float z=tw*r.z+uWalk,y=uEye.y+tw*r.y,u=abs(fract(z/7.)-.5),e=fwidth(z/7.)*1.2+.004;vec2 a=vec2((.5-u)*7.,y-6.2);
    float pil=smoothstep(.17+e,.17-e,u),arch=step(6.2,y)*smoothstep(-.06-e*7.,.06+e*7.,length(a)-2.45),cap=smoothstep(.20+e,.20-e,u)*(smoothstep(.14,.0,abs(y-6.)-.12)+smoothstep(.14,0.,abs(y-.3)-.3)),s=max(max(pil,arch),cap);
    vec3 t=texture2D(uFlaw,vec2(z,y)*.07).rgb;float rd=mix(1.,.35+.65*smoothstep(.17,.02,u-.03*sign(r.x)),pil*(1.-arch));
    vec3 st=vec3(.125,.082,.160)*(.45+t.g*.8-t.r*.25)*(.22+.78*smoothstep(-1.,11.,y))*rd*s+vec3(.006,.003,.010)*(1.-s);
    c=mix(air,st*uWall+air*.35,exp(-tw*.030)*(.25+.75*cl));}
  else if(tf<1e3){vec3 p=uEye+d*tf,f=texture2D(uFlaw,p.xz*.047).rgb,g=texture2D(uFlaw,p.zx*.17+.4).rgb,h=texture2D(uFlaw,p.xz*.61).rgb;
    float wet=smoothstep(.30,.72,f.g*.75+g.g*.35),fr=pow(1.+d.y,5.);vec3 al=vec3(.20,.18,.21)*(.45+g.g*.5+h.g*.4-g.r*.3),li=vec3(.040,.029,.053);
    vec2 k=p.xz-uKey.xy;li+=vec3(.95,.84,1.)*uKey.w*exp(-dot(k,k)/(uKey.z*uKey.z));
    k=p.xz-uWarm.xz;float w2=dot(k,k);li+=uWarmCol*uWarm.w*(1.5*exp(-w2*.62)+.35*exp(-w2*.16));
    for(int j=0;j<8;j++){vec4 q=uLights[j];if(q.w<=.01)continue;vec3 e=q.xyz-p;float r2=dot(e,e);li+=uGlowCol*q.w*(.15+.85*e.y/sqrt(r2+.01))*1.5/(.5+r2*.6+r2*r2*.14);}
    float bx=abs(p.x-uBlade.x),bz=smoothstep(uBlade.w+1.1,uBlade.w-.1,abs(p.z-uBlade.z));li+=vec3(.80,.62,1.)*uBlade.y*bz*(1.5*exp(-bx*1.5)+.5*exp(-bx*.42));
    c=al*li;c+=vec3(1.,.93,1.)*uBlade.y*bz*(.55*exp(-bx*bx*900.)+.10*wet*exp(-bx*5.)*(.4+h.g));                     // the foot of the blade
    c+=uWarmCol*uWarm.w*wet*.05*exp(-w2*.9)*(.3+h.g);c+=(air*1.3)*fr*wet*(.5+h.g);
    if(uLaneA>.01){vec2 q=(p.xz-uLane.yz)/uLane.x,l=abs(fract(q)-.5);vec2 w=fwidth(q);float ln=1.-min(min((.5-l.x)/w.x,(.5-l.y)/w.y)*.8,1.);c+=(vec3(.055,.036,.075)+li*.05)*ln*uLaneA*exp(-dot(q,q)*.035);}
    c=mix(c*mix(.45,1.,cl),air,1.-exp(-max(tf-13.,0.)*.060));}
  float sh=0.;for(int i=0;i<4;i++){vec4 S=uShaft[i];float s=px.y/max(S.y,1.),x0=S.x+(1.-s)*S.z*.35,hw=S.z*(.34+.66*min(s,1.2));float a=max(1.-abs(px.x-x0)/hw,0.);sh+=pow(a,1.7)*(1.-.62*min(s,1.))*smoothstep(1.32,.75,s)*S.w*(.5+.95*texture2D(uFlaw,vec2((px.x-x0)*.0011+float(i)*.3,px.y*.0006-uTime*.008)).g);}
  c+=vec3(.215,.165,.300)*sh*cl;
  gl_FragColor=vec4(max(c,0.),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`}));room.frustumCulled=false;
/* the room is soft, so it is drawn small and stretched: a quarter of the pixels or less */
const back0=new T.Scene(),rt=new T.WebGLRenderTarget(4,4,{type:T.HalfFloatType,depthBuffer:false,generateMipmaps:false});back0.add(room);
const wallp=new T.Mesh(room.geometry,new T.ShaderMaterial({uniforms:{t:{value:rt.texture}},transparent:true,depthWrite:false,vertexShader:`varying vec2 v;void main(){v=position.xy*.5+.5;gl_Position=vec4(position.xy,.99999,1.);}`,
 fragmentShader:`uniform sampler2D t;varying vec2 v;void main(){vec3 c=texture2D(t,v).rgb+(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5)-.5)*.0016;gl_FragColor=vec4(max(c,0.),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`}));wallp.frustumCulled=false;wallp.renderOrder=-9;scene.add(wallp);
const rtSize=()=>{const k=Math.min(1,(gov.tier>2?.62:.5)*R.getPixelRatio());rt.setSize(Math.ceil(W*k),Math.ceil(H*k))};rtSize();

/* today: a sheet of light standing on the floor */
const bu={...shared,uH:{value:9},uF:{value:0}},blade=new T.Mesh(new T.PlaneGeometry(1,1,1,1).rotateY(Math.PI/2).translate(0,.5,0),new T.ShaderMaterial({uniforms:bu,transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
 vertexShader:`uniform vec4 uBlade;uniform float uH;varying vec2 q;void main(){q=vec2(position.z*2.,position.y*uH);gl_Position=projectionMatrix*viewMatrix*vec4(uBlade.x,q.y,uBlade.z+position.z*2.*(uBlade.w+.25),1.);}`,
 fragmentShader:`uniform sampler2D uFlaw;uniform vec4 uBlade,uRect[6];uniform vec3 uView;uniform float uTime,uF,uH;varying vec2 q;`+SOFT+`
 void main(){float n=texture2D(uFlaw,vec2(q.x*.33+uTime*.012,q.y*.016-uTime*.02)).g,m=texture2D(uFlaw,vec2(q.x*.9-uTime*.02,q.y*.01+.3)).g;
  float e=smoothstep(1.,.90,abs(q.x)),y=q.y,a=(.14+.80*n*n+.5*m*m*m)*exp(-y*.24)*e+1.1*exp(-y*7.)*e+.5*exp(-y*1.9)*e*(.5+n);a+=(exp(-pow((abs(q.x)-.97)*60.,2.)))*.42*exp(-y*.42);
  vec2 px=vec2(gl_FragCoord.x/uF,uView.y-gl_FragCoord.y/uF);float top=max(clear_(px)*1.28-.28,0.);vec3 c=mix(vec3(.50,.24,1.),vec3(1.,.92,1.),clamp(a*1.15,0.,1.));gl_FragColor=vec4(c*a*uBlade.y*.76*top*smoothstep(uH,uH*.55,y),1.);
  #include <colorspace_fragment>
 }`}));blade.frustumCulled=false;blade.renderOrder=4;scene.add(blade);

/* the warm hand light, seen in the air. Flat card, only as big as it needs to be */
const wu={...shared,uA:{value:0},uB:{value:new T.Vector4()}},cone=new T.Mesh(new T.PlaneGeometry(2,1).translate(0,.5,0),new T.ShaderMaterial({uniforms:wu,transparent:true,depthWrite:false,depthTest:false,blending:T.AdditiveBlending,
 vertexShader:`uniform vec4 uB;uniform vec3 uView;varying vec2 q;varying vec2 px;void main(){q=position.xy;px=vec2(uB.x+q.x*uB.z,mix(uB.y+uB.w,-20.,q.y));gl_Position=vec4(px.x/uView.x*2.-1.,1.-px.y/uView.y*2.,0.,1.);}`,
 fragmentShader:`uniform sampler2D uFlaw;uniform vec4 uRect[6];uniform vec3 uView,uWarmCol;uniform float uA,uTime;varying vec2 q,px;`+SOFT+`void main(){float w=mix(1.,.26,q.y),a=pow(max(1.-abs(q.x)/w,0.),1.8)*mix(1.,.30,q.y)*smoothstep(0.,.20,q.y)*(.45+.9*texture2D(uFlaw,vec2(q.x*.12,q.y*.3-uTime*.012)).g);gl_FragColor=vec4(mix(uWarmCol,vec3(.92,.80,1.),.45)*a*uA*.19*clear_(px),1.);
 #include <colorspace_fragment>
 }`}));cone.frustumCulled=false;cone.renderOrder=7;scene.add(cone);
const motes=K.makeMotes({count:gov.tier>1?130:60,box:[8,4.5,7],size:2.4,color:'#cdb9dd'});motes.points.position.y=4;
const words={uRect:cu.uRect,uView:cu.uView,uDpr:bu.uF},hush=m=>{Object.assign(m.uniforms,words);m.fragmentShader=m.fragmentShader.replace('void main(){',`uniform vec4 uRect[6];uniform vec3 uView;uniform float uDpr;${SOFT}void main(){float kw=max(clear_(vec2(gl_FragCoord.x/uDpr,uView.y-gl_FragCoord.y/uDpr))*1.28-.28,0.);`).replace(/,1\.\);(\s*#include|\s*$)/,',1.);gl_FragColor.rgb*=kw;$1')};hush(motes.points.material);scene.add(motes.points);

/* ---------- stone: the price stair, your app, the pool rim ---------- */
function rbox(w,h,d,r,x=0,y=0,z=0){const g=new T.BoxGeometry(1,1,1,5,5,5),p=g.attributes.position,S=[w/2,h/2,d/2],n=[];
  for(let i=0;i<p.count;i++){const q=[p.getX(i),p.getY(i),p.getZ(i)].map((a,j)=>{const s=S[j];return[-s,-s+r*.41,-s+r,s-r,s-r*.41,s][Math.round((a+.5)*5)]}),c=q.map((a,j)=>clamp(a,-S[j]+r,S[j]-r)),e=q.map((a,j)=>a-c[j]),l=Math.hypot(...e)||1;p.setXYZ(i,c[0]+e[0]/l*r+x,c[1]+e[1]/l*r+y,c[2]+e[2]/l*r+z);n.push(...e.map(a=>a/l))}
  g.setAttribute('normal',new T.Float32BufferAttribute(n,3));g.deleteAttribute('uv');return g}
function merge(l){const P=[],n=[],I=[];for(const g of l){const o=P.length/3;P.push(...g.attributes.position.array);n.push(...g.attributes.normal.array);for(const a of g.index.array)I.push(a+o)}const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('normal',new T.Float32BufferAttribute(n,3));g.setIndex(I);return g}
const stone=(o,u={})=>new T.ShaderMaterial({defines:o,uniforms:{...shared,uKey:ru.uKey,...u},
 vertexShader:`varying vec3 w,n,l;void main(){l=position;vec4 p=vec4(position,1.);n=normal;
 #ifdef USE_INSTANCING
 p=instanceMatrix*p;
 #endif
 p=modelMatrix*p;w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`,
 fragmentShader:`uniform sampler2D uFlaw;uniform vec4 uLights[8],uWarm,uKey;uniform vec3 uGlowCol,uWarmCol,uPage;varying vec3 w,n,l;
 #ifdef APP
 uniform float uPow;
 #endif
 void main(){if(w.y<0.)discard;vec3 m=normalize(n),a=abs(m);vec2 uv=a.y>.6?w.xz:a.x>a.z?w.zy:w.xy;vec3 f=texture2D(uFlaw,uv*.21).rgb,g=texture2D(uFlaw,uv*.78+.3).rgb;m=normalize(m+(vec3(f.g,g.g,f.b)-.45)*.16);
  vec3 al=vec3(.27,.245,.285)*(.5+f.g*.55+g.g*.35-f.r*.45+g.b*.25),li=vec3(.085,.062,.108)*(1.+m.y)*(.3+.7*smoothstep(0.,1.6,w.y));
  vec2 k=w.xz-uKey.xy;li+=vec3(.95,.84,1.)*(max(m.y,0.)+.10+.12*max(m.z,0.))*(uKey.w*1.5*exp(-dot(k,k)/(uKey.z*uKey.z))+.16);
  vec3 d=uWarm.xyz-w;li+=uWarmCol*uWarm.w*1.5*exp(-dot(d.xz,d.xz)*.5)*clamp(.25+.75*dot(m,normalize(d)),0.,1.);
  for(int j=0;j<8;j++){vec4 L=uLights[j];if(L.w<=.01)continue;vec3 e=L.xyz-w;float r2=dot(e,e);li+=uGlowCol*L.w*clamp(dot(m,e)/sqrt(r2+.01)*.85+.15,0.,1.)*1.9/(.3+r2*.6+r2*r2*.14);}
  vec3 c=al*li;
  #ifdef APP
  float q=0.;for(int i=0;i<4;i++){float fi=float(i),len=i==0?.9:i==1?1.55:i==2?1.2:.6,x0=-1.5+(i==1||i==2?.3:0.);vec2 b=vec2(max(x0-l.x,l.x-x0-len*mix(.4,1.,clamp(uPow*1.6-fi*.2,0.,1.))),abs(l.y-(1.12-fi*.26))-.042);float s=length(max(b,0.))+min(max(b.x,b.y),0.);q+=smoothstep(.02,-.01,s)+.16*exp(-max(s,0.)*9.);}
  vec2 sq=abs(l.xz)-.50;float sd=abs(length(max(sq,0.))+min(max(sq.x,sq.y),0.)-.12),so=smoothstep(.04,0.,sd)+.3*exp(-sd*6.);
  c+=step(.7,n.z)*q*mix(vec3(.16,.08,.28),vec3(.95,.62,1.25),uPow)*(.25+uPow)+step(.7,n.y)*so*vec3(.7,.35,1.1)*(.5+uPow);
  #endif
  c=mix(uPage*.62,c,smoothstep(-.1,.5,w.y)*.6+.4);gl_FragColor=vec4(mix(uPage*.8,c,exp(-max(length(w-cameraPosition)-15.,0.)*.045)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`});
const plain=stone({}),stairs=new T.InstancedMesh(merge([rbox(1.5,6,1.5,.05,0,-3.2,0),rbox(1.76,.24,1.76,.05,0,-.12,0),rbox(1.62,.12,1.62,.03,0,-.29,0)]),plain,8);stairs.frustumCulled=false;scene.add(stairs);
const pow={value:0},block=new T.Mesh(merge([rbox(3.7,1.45,2.2,.06,0,.72,0),rbox(3.96,.26,2.46,.06,0,1.5,0)]),stone({APP:1},{uPow:pow}));block.frustumCulled=false;scene.add(block);
const rim=new T.Mesh(new T.LatheGeometry([[3.55,-.5],[3.55,.44],[3.62,.52],[4.25,.52],[4.34,.44],[4.34,.16],[4.6,.14],[4.66,.08],[4.66,-.5]].reverse().map(p=>new T.Vector2(...p)),72).toNonIndexed(),plain);rim.geometry.computeVertexNormals();rim.frustumCulled=false;scene.add(rim);

/* behind the knot: a glow, and light trails on the stream */
const add=(u,vs,fs,o={})=>new T.ShaderMaterial({uniforms:u,transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,vertexShader:vs,fragmentShader:fs+'\n#include <colorspace_fragment>\n}',...o});
const su={uA:{value:0}},sun=new T.Mesh(new T.PlaneGeometry(13,13),add(su,`varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,`uniform float uA;varying vec2 v;void main(){float a=max(1.-length(v),0.);gl_FragColor=vec4((vec3(.66,.50,.84)*pow(a,5.)*1.15+vec3(.26,.10,.42)*pow(a,1.9)*.62)*uA,1.);`));sun.renderOrder=3;scene.add(sun);
const TN=gov.tier>1?60:34,tg=new T.InstancedBufferGeometry();tg.setAttribute('position',new T.Float32BufferAttribute([0,-1,0,1,-1,0,1,1,0,0,1,0],3));tg.setIndex([0,1,2,0,2,3]);tg.instanceCount=TN;tg.setAttribute('s',new T.InstancedBufferAttribute(new Float32Array(TN*4).map((_,i)=>rnd(i,3)),4));
const tu={uTime:shared.uTime,uO:cu.uStream,uF:cu.uFlow,uA:{value:0},uK:{value:1}},trail=new T.Mesh(tg,add(tu,
 `attribute vec4 s;uniform float uTime,uK;uniform vec4 uO;uniform vec3 uF;varying vec2 v;varying float a;vec3 at(float t){float k=t*t*.7+t*.3,g=s.x*6.283;return uO.xyz-uF*.22+uF*k*1.25+vec3(cos(g),sin(g)*.8,s.y-.5)*sqrt(s.z)*4.4*uK*(.10+k);}
 void main(){float t=fract(s.w+uTime*(.05+.06*s.y)),l=.05+.09*t;vec4 A=viewMatrix*vec4(at(t),1.),B=viewMatrix*vec4(at(max(t-l,0.)),1.);vec2 d=normalize(A.xy/A.z-B.xy/B.z+1e-5);vec4 m=mix(A,B,position.x);m.xy+=vec2(-d.y,d.x)*position.y*(.015+.045*s.z)*uK;v=position.xy;a=smoothstep(0.,.2,t)*smoothstep(.9,.6,t);gl_Position=projectionMatrix*m;}`,
 `uniform float uA;varying vec2 v;varying float a;void main(){float e=pow(1.-v.x,1.8)*smoothstep(0.,.3,v.x)*1.7*pow(max(1.-abs(v.y),0.),2.);gl_FragColor=vec4(vec3(.50,.20,.95)*e*a*uA*.55,1.);`));hush(trail.material);trail.frustumCulled=false;trail.renderOrder=6;scene.add(trail);

/* ---------- labels ---------- */
const layer=document.getElementById('labels'),labs={};
const lab=(id,html,cls='')=>{let e=labs[id];if(!e){e=labs[id]=document.createElement('div');e.className='lab '+cls;layer.appendChild(e);e._o=0}if(e._h!==html){e.innerHTML=html;e._h=html;e._w=0}return e};
const v3=V3(),screen=p=>{v3.set(...p).project(cam);return[(v3.x*.5+.5)*W,(.5-v3.y*.5)*H]};
function place(e,x,y,o,ax=.5,ay=.5){if(o<.02){if(e._o){e.style.opacity=0;e._o=0}return}e._f=frames;if(!e._w){e._w=e.offsetWidth;e._q=e.offsetHeight}
  x=clamp(x-e._w*ax,10,W-e._w-10);y=clamp(y-e._q*ay,70,innerHeight-e._q-6);e.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;e.style.opacity=o;e._o=o}
const keepOff=(e,y)=>{const r=solid[0][solid[0].length-1];return Math.min(y,r[1]-r[3]-scrollY-(e._q||34)+2)};
const near=(m,k)=>smooth(.24,.05,Math.abs(m-k));
function labels(m){const o=i=>near(m,i);for(const k in labs){const e=labs[k];if(e._o&&e._f!=frames-1){e.style.opacity=0;e._o=0}}
  if(m<.5){const f=info.h,x=lineX,e=lab('today','Today','light'),q=screen(f.to((x-3.5)*GAP,0,2.5*GAP+.25));place(e,q[0],keepOff(e,q[1]+8),o(0)*smooth(-.4,.1,x)*smooth(7.4,7,x),.5,0)}
  if(Math.abs(m-1)<.5){const p=info.p,l=LIT[0],u=usedAt();place(lab('left','Left over','hot'),...screen(p.to(l[0],l[1]+.95,l[2])),o(1),.5,1);place(lab('used','Used'),...screen(p.to(u[0],1.1,u[2])),o(1),.5,1)}
  if(Math.abs(m-2)<.5){const f=info.s;let ly=1e9;ORD.forEach((mi,j)=>{const[x,z]=step(j),q=P?screen(f.to(x+1.05,tall(j)+.5,z)):screen(f.to(x,tall(j)-.3,z+.9));if(P)ly=q[1]=Math.min(q[1],ly-38);place(lab('q'+j,`${P||f.k*U>62?N.ico(N.M[mi][1]):''}${N.money(N.M[mi][4])}`,P?'':'bare'),...q,o(2),P?0:.5,P?.5:0)});
    const[x,z]=step(0);P?place(lab('first','Cheapest first, example prices','hot'),...screen(f.to(x-.9,0,z+.9)),o(2),.1,-.25):place(lab('first','Cheapest first, example prices','hot'),...screen(f.to(x-.8,0,z+.9)),o(2),.0,-.5)}
  if(Math.abs(m-3)<.5)place(lab('app','Your app','light'),...screen(info.a.to(P?1.2:1.35,.62,1.2)),o(3),.5,.5);
  if(Math.abs(m-4)<.5){const f=info.w,[n,,,off]=N.M[N.sel],top=ROW*1.04+.25,b=off/100*COL,X=c=>(c-COL/2)*1.04;
    place(lab('k4',`You keep <b>$${off}</b>`,'hot'),...screen(f.to(X(b/2),top,0)),o(4),.5,1);place(lab('p4',`You pay <b>$${100-off}</b>`),...screen(f.to(X((b+COL)/2),top,0)),o(4),off>80?.35:.5,1);
    if(!P)place(lab('e4',`Every $100 on ${n}, example`),...screen(f.to(0,0,.7)),o(4),.5,-.6)}
  if(Math.abs(m-5)<.5){const f=info.m;const q=screen(f.to(1.95,Math.ceil(info.k5/16)*1.02+.5,0)),r=solid[5][0];if(P)q[1]=Math.max(q[1],r[1]+r[3]-scrollY+34);place(lab('k5',`You keep <b>${N.usd(N.keep)}</b>`,'hot'),...q,o(5),.5,1);place(lab('p5',`New bill <b>${N.usd(N.bill)}</b>`),...screen(f.to(-2.65,Math.ceil(info.p5/9)*1.02+.7,0)),o(5),P?.68:.5,1)}
  if(Math.abs(m-6)<.5)place(lab('pool','Planned pool','hot'),...screen(info.r.to(P?0:3.9,P?.52:.3,P?4.4:2.2)),o(6),P?.5:0,P?.5:0)}

/* ---------- pointer: a pool of warm light that saves what it touches ---------- */
const ptr=K.makePointer(cv),ray=new T.Raycaster(),ndc=new T.Vector2(),plane=new T.Plane(V3(0,1,0),0),hit=V3(),hand=V3(),handV=V3();let lx=null,ly=null,px=0,py=0,on=false,seen=-9,now=0,savedN=0,handI=0;
const ground=(x,y,h)=>{ndc.set(x/W*2-1,1-y/H*2);ray.setFromCamera(ndc,cam);plane.constant=-h;return ray.ray.intersectPlane(plane,hit)&&hit.distanceTo(cam.position)<40};
function sweepAt(x,y){if(!ground(x,y,info.h.k*.5))return;const{k}=info.h,gx=hit.x/k/GAP+3,gz=hit.z/k/GAP+2;
  for(let c=Math.floor(gx);c<gx+1;c++)for(let r=Math.floor(gz);r<gz+1;r++){if(c<0||c>6||r<0||r>4||Math.hypot(c-gx,r-gz)>.66)continue;const D=day[r*7+c];if(!D.saved){D.saved=true;D.v+=2.4;D.flash=.7;savedN++;N.saved(savedN)}}}
const move=e=>{const x=e.clientX,y=e.clientY;if(cur<.4&&frames>2){if(lx==null){lx=x;ly=y}const n=Math.min(30,Math.ceil(Math.hypot(x-lx,y-ly)/16)||1);for(let i=1;i<=n;i++)sweepAt(lx+(x-lx)*i/n,ly+(y-ly)*i/n)}lx=x;ly=y;px=x/W*2-1;py=y/H*2-1;on=true;seen=now;dirty=Math.max(dirty,1)};
addEventListener('pointermove',move,{passive:true});
addEventListener('pointerdown',e=>{lx=ly=null;if(e.target.closest('a,button,input,select,summary,.card,.table,.controls,.qa,header'))return;move(e);if(!calm&&cur>.6&&cubes.hovered>=0)cubes.burst(cubes.position(cubes.hovered),5,2.6)},{passive:true});
for(const ev of['pointerup','pointercancel'])addEventListener(ev,e=>{if(e.pointerType!='mouse'){lx=ly=null;on=false}},{passive:true});
root.addEventListener('pointerleave',()=>{lx=ly=null;on=false});

/* ---------- scroll -> one number ---------- */
let cur=0,vel=0;
const target=()=>{const y=scrollY,vh=innerHeight,M=.2*vh;let k=0;while(k<NS-1){const a=tops[k]+Math.max(0,hs[k]-vh)+(k?M:M*.25),b=Math.max(a+1,tops[k+1]-M);if(y<=a)return k;if(y<b)return k+smooth(0,1,(y-a)/(b-a));k++}return NS-1};

/* today's clock: crosses the first days in a flash, then walks */
let clock=0,lineX=calm?3:-.6,flash=calm?0:1,round=0,ver=-1,first=true;
const LOOP=14.2;
function month(h,t){
  if(!calm){clock+=h;if(clock>LOOP){clock-=LOOP;flash=.75;if(!savedN)first=false;day.forEach((D,d)=>{D.flash=.5;D.v+=1+(d%7)*.2})}
    lineX=clock<1?-.6+2.9*(1-(1-clock)**3):2.3+(clock-1)*.43;flash*=Math.exp(-h*3.2)}
  for(let d=0;d<35;d++){const D=day[d],col=d%7,gone=lineX>col+.5&&!D.saved;if(gone!=D.gone){D.gone=gone;if(gone){D.flash=1.1;D.v-=.6}}
    const e=(lineX-col-.5),warm=Math.max(0,1-Math.hypot(hand.x-L[0][d].p[0],hand.z-L[0][d].p[2])/(1.5*info.h.k))*handI,g=gone?0:D.saved?1.18:.80+.35*Math.exp(-e*e*1.2),s=gone?(rnd(d,21)>.5?.78:.40):0;
    if(calm){D.glow=g;D.shade=s;D.lift=D.saved?.18:0;D.flash=0}
    else{const k=1-Math.exp(-h*(gone?3.4:8));D.glow+=(g-D.glow)*k;D.shade+=(s-D.shade)*k;D.flash*=Math.exp(-h*4.5);const r=(D.saved?.20+.035*Math.sin(t*2+d):0)+warm*(gone?.05:.34);D.v+=((r-D.lift)*90-D.v*11)*h;D.lift=Math.max(-.02,D.lift+D.v*h)}
    heroDay(d)}cubes.flush()}
const leaveHero=()=>{if(savedN){savedN=0;N.saved(0);day.forEach(D=>D.saved=false)}};
let shown=-1,want5=-1,pulse=0;
function animate(dt,t,m){const h=Math.min(dt,.034);
  if(m<1.02)month(h,t);else if(m>1.6)leaveHero();
  if(m>2.05&&m<3.95){flow(calm?2.2:t);cubes.flush()}
  if(m>3&&m<5){let ch=0;if(shown!=N.sel){if(shown>=0&&!calm)for(let i=0;i<COL*ROW;i++)if((hue[i]>.5)!=mine(i))hv[i]+=4+rnd(i,2)*2;shown=N.sel}
    for(let i=0;i<COL*ROW;i++){const g=mine(i)?1:0;if(calm){if(hue[i]!=g){hue[i]=g;brick(i);ch=1}continue}hv[i]+=(-hop[i]*95-hv[i]*10)*h;hop[i]+=hv[i]*h;const u=hue[i]+(g-hue[i])*(1-Math.exp(-h*(5+4*rnd(i,3))));if(Math.abs(u-hue[i])>.0005||Math.abs(hop[i])+Math.abs(hv[i])>.002){hue[i]=u;brick(i);ch=1}}if(ch)cubes.flush()}
  if(want5!=N.version){want5=N.version;wants()}
  if(m>4&&m<6){let ch=0;for(let i=0;i<Math.min(COUNT,164);i++){const d=want[i]-val[i];if(!d)continue;val[i]=calm||Math.abs(d)<.002?want[i]:val[i]+Math.sign(d)*Math.min(Math.abs(d),h*(2.4+Math.abs(d)*3)*(.6+rnd(i,8)));coin(i);ch=1}if(ch)cubes.flush()}
}
N.arrive=()=>{pulse=1;if(cur>2.6&&cur<3.4&&!calm){code.classList.add('hit');clearTimeout(code._t);code._t=setTimeout(()=>code.classList.remove('hit'),120)}};

/* ---------- frame ---------- */
const right=V3(),up=V3(),back=V3(),m4=new T.Matrix4(),PARK=[null,i=>info.p.to(1.35,0,3.1),i=>info.s.to(step(0)[0],0,step(0)[1]),i=>info.a.to(0,0,.3),i=>info.w.to(-3,0,1.4),i=>info.m.to(2.1,0,2.2),i=>info.r.to(0,0,0),i=>[0,0,0],i=>[0,0,0]];
const KEY=[[0,0,6,.12],[1.3,2.2,4.5,.9],[-5,2,3,1.5],[0,0,3,1.5],[0,0,5,.6],[1,0,5,.8],[0,0,4.5,1],[0,0,7,.35],[0,0,7,.5]],LAMP=[.9,.7,.55,.5,.5,.5,.45,.35,.25];
let frames=0,dry=false,lastY=-1,lastV=-1,mx=0,my=0;
function frame(dt,t,ms){
  gov.tick(ms);now=t;const tg=target();
  if(calm){const r=Math.round(tg);if(r!==cur){cur=r;dirty=2;cv.classList.remove('dip');void cv.offsetWidth;cv.classList.add('dip')}
    if(scrollY!=lastY||N.version!=lastV){lastY=scrollY;lastV=N.version;dirty=Math.max(dirty,1)}if(!dirty)return;dirty--;}          // reduced motion: draw only when something changed
  else{const x=cur-tg,e=Math.exp(-9*dt),k=(vel+9*x)*dt;vel=(vel-9*k)*e;cur=tg+(x+k)*e;if(Math.abs(cur-tg)<1e-4&&Math.abs(vel)<1e-3){cur=tg;vel=0}}
  const m=clamp(cur,0,NS-1),a=Math.min(Math.floor(m),NS-2),b=a+1,f=m-a,s=f*f*(3-2*f),A=VIEW[a],B=VIEW[b];
  animate(dt,t,m);cubes.morph=m;

  /* camera: the world origin sits on the middle of the stage, by shifting the lens */
  const k5=1-Math.exp(-dt*4);mx+=((on&&!calm?px:0)-mx)*k5;my+=((on&&!calm?py:0)-my)*k5;
  let el=mix(A[0],B[0],s)-my*.028,az=mix(A[1],B[1],s)+mx*.06,D=mix(A[2],B[2],s);if(!calm&&clock<1.2&&first&&m<1){const q=(1-clock/1.2)**3;D+=q*1.6;el-=q*.05}
  cam.rotation.set(-el,az,0,'YXZ');cam.updateMatrixWorld();back.set(0,0,1).applyQuaternion(cam.quaternion);cam.position.copy(back).multiplyScalar(D);
  const fits=[info.h,0,info.s,info.a,info.w,info.m,info.r],cyc=i=>{const o=fits[i]?.off||[0,0];return[box[i][0]+box[i][2]/2+o[0]*U,box[i][1]-scrollY+box[i][3]/2-o[1]*U]},mid=i=>[box[i][0]+box[i][2]/2,box[i][1]-scrollY+box[i][3]/2],ca=cyc(a),cb=cyc(b),cx=mix(ca[0],cb[0],s),cy=mix(ca[1],cb[1],s);
  cam.aspect=W/H;cam.fov=2*Math.atan(H/2/U/D)*180/Math.PI;cam.updateProjectionMatrix();const e=cam.projectionMatrix.elements;e[8]=-(cx/W*2-1);e[9]=-(1-cy/H*2);cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();cam.updateMatrixWorld();

  /* words on screen now */
  {let n=0;for(const i of[a,b])for(const r of solid[i])if(n<6)cu.uRect.value[n++].set(r[0],r[1]-scrollY,r[2],r[3]);while(n<6)cu.uRect.value[n++].set(0,0,0,0)}
  cu.uVP.value.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);cu.uView.value.set(W,H,e[5]*H/2);cu.uMinY.value=m<6.25?0:-(m-6.25)*30;

  /* light */
  const M=(l)=>mix(l[a],l[b],s),lp=(q,i)=>mix(q[a][i],q[b][i],s);
  cu.uSky.value.setScalar(M([.085,.055,.08,.075,.08,.075,.07,.08,.095])).multiply(TINT);
  {const q=i=>{const k=KEY[i],g=i==1?info.p:i==2?info.s:i==3?info.a:i==4?info.w:i==5?info.m:i==6?info.r:info.h,p=i>6?[0,0,0]:g.to(k[0],0,k[1]);return[p[0],p[2],k[2]*(i>6?1:g.k),k[3]]},x=q(a),y=q(b);ru.uKey.value.set(mix(x[0],y[0],s),mix(x[1],y[1],s),mix(x[2],y[2],s),mix(x[3],y[3],s))}
  for(let i=0;i<4;i++){const q=(j)=>{const S=SHAFT[j][i],c=mid(j),g=box[j];return[c[0]+S[0]*g[2],c[1]-S[1]*g[3],S[2]*Math.max(g[2],W*.45),S[3]]},x=q(a),y=q(b);ru.uShaft.value[i].set(mix(x[0],y[0],s),Math.max(60,mix(x[1],y[1],s)),mix(x[2],y[2],s),mix(x[3],y[3],s)*(P?.8:1)*(1-.45*Math.sin(f*Math.PI)))}
  ru.uInv.value.copy(cu.uVP.value).invert();ru.uEye.value.copy(cam.position);ru.uYaw.value.set(Math.cos(az),Math.sin(az));ru.uHaze.value=M(HAZE);ru.uWall.value=M(WALL);ru.uSide.value=mix(a?9.5:26,9.5,s);ru.uWalk.value=m*9;ru.uLane.value.set(info.h.k*GAP,info.h.k*GAP*.5,info.h.k*GAP*.5,0);ru.uLaneA.value=near(m,0);shared.uTime.value=calm?8:t;
  const bl=smooth(.6,.05,m)*smooth(-.6,-.3,lineX)*smooth(7.6,7,lineX);cu.uBlade.value.set(info.h.to((lineX-3.5)*GAP,0,0)[0],bl*(1+flash*1.6)*(calm?1:.96+.04*Math.sin(t*3.1)),0,info.h.k*GAP*2.5);blade.visible=bl>.01;bu.uH.value=info.h.k*11;bu.uF.value=cv.height/H;
  cu.uGround.value.setRGB(.014+.046*near(m,0),.012+.008*near(m,0),.018+.090*near(m,0));
  cu.uGlow.value=1+flash*.5*smooth(.6,0,m);

  /* the hand */
  const live=on||t-seen<2.5;{const pk=i=>i?PARK[i]():info.h.to(clamp(lineX+1.15,0,5.6)-3+Math.sin(t*.5)*.5,0,(1.1+Math.sin(t*.37)*1.0)*GAP);
    let g=null;if(live&&ground((px+1)/2*W,(py+1)/2*H,.02))g=[clamp(hit.x,-14,14),0,clamp(hit.z,-22,9)];else{const x=pk(a),y=pk(b);g=[mix(x[0],y[0],s),0,mix(x[2],y[2],s)]}
    const q=calm||frames<2?1:1-Math.exp(-dt*(live?12:3));hand.x+=(g[0]-hand.x)*q;hand.z+=(g[2]-hand.z)*q;handI+=((live?1:.8)-handI)*q}
  cu.uWarm.value.set(hand.x,2.4,hand.z,handI*M(LAMP)*(1+flash*.6));
  {const[x,y]=screen([hand.x,0,hand.z]),r=.95*e[5]*H/2/D*1.25;wu.uB.value.set(x,y,r,r*.35);wu.uA.value=handI*M(LAMP)*(m>6.5?smooth(7.4,6.6,m):1);cone.visible=y>40&&wu.uA.value>.02}

  /* stone rises when its scene does */
  {const r=smooth(1.45,1.95,m)*(1-smooth(2.08,2.5,m)),g=info.s;stairs.visible=r>.01;if(stairs.visible){for(let j=0;j<8;j++){const[x,z]=step(j),p=g.to(x,tall(j)*r-.4*(1-r),z);stairs.setMatrixAt(j,m4.makeScale(g.k,g.k,g.k).setPosition(p[0],p[1],p[2]))}stairs.instanceMatrix.needsUpdate=true}}
  {const r=smooth(2.5,2.94,m)*(1-smooth(3.08,3.5,m)),g=info.a,p=g.to(0,-1.75*(1-r),0);block.visible=r>.01;block.scale.setScalar(g.k);block.position.set(...p);pulse*=Math.exp(-dt*3.2);pow.value+=((calm?.6:.18+pulse*.95)-pow.value)*(1-Math.exp(-dt*12))}
  {const r=smooth(5.5,5.95,m)*(1-smooth(6.1,6.5,m)),g=info.r,p=g.to(0,-.6*(1-r),0);rim.visible=r>.01;rim.scale.setScalar(g.k);rim.position.set(...p);cu.uPool.value.set(p[0],0,p[2],6)}

  const LI=[null,[0,1,2,3,4,5,6,7],[0,1,2,3,4,5,6,7],[0,1,2,3,4,5,6,7],[11,14,16,13],[1,3,17,42,22],[0,3,5,7,20,33,50,60],[0,1,3,4,6],[0,1,2,3,4,5,6,7]],j=Math.round(m);
  cubes.lights=j?LI[j]:heroLights();cubes.lightPower=(j==6?.5:j==4||j==5?.55:.85)*(.25+.75*Math.abs(1-2*Math.min(f,1-f)*1));
  /* the end: everything streams through the knot */
  const E=info.e;cu.uStream.value.set(0,0,-.4*E,8);P?cu.uFlow.value.set(-1.1*E,-5.2*E,13*E):cu.uFlow.value.set(2.9*E,-4.6*E,13*E);
  {const k=smooth(7.1,7.95,m);sun.visible=trail.visible=k>.02;sun.scale.setScalar(E);sun.position.set(0,0,-2.4*E);su.uA.value=k;tu.uA.value=smooth(7.5,8,m);tu.uK.value=E;
    if(knot){knot.group.visible=k>.01;if(k>.01){knot.group.scale.setScalar(E*(.7+.3*k));knot.uniforms.uLight.value=k*1.16;knot.update(dt,t,cam,calm?null:ptr)}}}
  cubes.update(dt,t,cam,m>.6&&m<7.5&&!P&&!calm?ptr:null);
  cubes.count(f>0?Math.max(used[a],used[b]):used[a]);{const k=M([1,0,.22,.1,1,1,.6,0,0]),q=M([.85,.8,.8,.8,.8,.8,.6,0,0]);cubes.floor.mirror.visible=gov.tier>0&&k>.01;cubes.floor.mirror.material.uniforms.uA.value=k;cubes.floor.shadows.visible=q>.01;cubes.floor.shadows.material.uniforms.uA.value=q}cu.uCrack.value=m<1?1.7-.7*m:1;motes.update(t);
  if(dry)return;
  labels(m);R.setRenderTarget(rt);R.render(back0,cam);R.setRenderTarget(null);R.render(scene,cam);
  if(++frames==2)root.classList.add('ready');
}
const TINT=new T.Color(1,.95,1.1),heroLights=()=>{const c=clamp(Math.floor(lineX+.5),0,6),o=[];for(let q=c;q<7&&o.length<7;q++)for(const r of[4,2,0])if(o.length<7)o.push(r*7+q);return o};

gov.onResize=()=>{dirty=2;rtSize()};
let rz=0;const again=()=>{clearTimeout(rz);rz=setTimeout(build,120)};
addEventListener('resize',again);addEventListener('load',again);document.fonts?.ready.then(build);new ResizeObserver(again).observe(document.body);
loop=K.makeLoop(cv,(...a)=>{try{frame(...a)}catch(e){console.error(e);N.nogl()}});
const mk=()=>{const q=kq(gov.tier);knot=K.makeKnot({quality:q,low:'#1b0a29',high:'#8a45bd',rim:'#d3a6f2'});knot.q=q;knot.group.visible=false;scene.add(knot.group);dirty=2;R.compileAsync?.(scene,cam)};
setTimeout(()=>(window.requestIdleCallback||(f=>setTimeout(f,300)))(mk,{timeout:2500}),1300);
/* test hook: run the motion forward without drawing */
let st=0;window.__n={get m(){return cur},cubes,gov,R,day,cam,scene,loop,get knot(){return knot},get info(){return info},get saved(){return savedN},step(n=60){loop.stop();dry=true;for(let i=0;i<n;i++)frame(.033,st+=.033,16);dry=false;frame(.001,st,16);frame(.001,st,16)}};
}
