/* Nulo WebGL kit. One import: 'three' (importmap -> ./three/three.module.min.js). No addons needed.

  const gl = canWebGL();                       // {ok, soft}; !ok -> show the picture, skip everything below
  const R = makeRenderer(canvas);              // colour, tone curve, context-loss handling set up
  const gov = makeGovernor(R,{soft:gl.soft,onTier:q=>{...}});   // gov.tier 0..3, gov.resize(w,h), gov.tick(ms)
  const env = makeEnv(R);                      // call once; share between all makeGlassCubes()
  const cubes = makeGlassCubes({count:1000, env, quality:gov.tier, arrangements:[
     {bob:.05, place:i=>({p:[x,y,z], r:[rx,ry,rz], s:1, glow:0..1, shade:0..1, delay:0..1})}, ... ]});
  scene.add(cubes.group);                      // move / turn / scale the group freely (uniform scale only)
  cubes.lights = [3,17];                       // up to 8 cube numbers that throw violet light on neighbours + floor
  const knot = makeKnot({quality:gov.tier}); scene.add(knot.group);
  const ptr = makePointer(canvas);             // ptr.ndc, ptr.speed, ptr.on
  const scroll = makeScroll([...document.querySelectorAll('[data-scene]')]); // 0 at 1st section, 1 at 2nd...
  makeLoop(canvas,(dt,t,ms)=>{ gov.tick(ms); const s=scroll.tick(dt);
     cubes.morph=s; cubes.update(dt,t,camera,ptr); knot.update(dt,t,camera,ptr); R.render(scene,camera); });
*/
import * as T from 'three';
export const C = { ink:'#23122b', plum:'#2b1632', violet:'#7b2fd0', lilac:'#b083f5', pale:'#eeebf2' };
export const calm = typeof matchMedia!='undefined' && matchMedia('(prefers-reduced-motion:reduce)').matches;
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)), smooth=(a,b,x)=>{x=clamp((x-a)/(b-a));return x*x*(3-2*x)};
export const rnd=(i,k=1)=>{const s=Math.sin(i*127.1+k*311.7)*43758.5453;return s-Math.floor(s)};
export { smooth, clamp };

/* Our own tone curve: colours stay exact up to .7, hot violet rolls to pink-white. (Three's Neutral crushes dark purples.) */
T.ShaderChunk.tonemapping_pars_fragment=T.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }',
 `vec3 CustomToneMapping(vec3 c){c*=toneMappingExposure;float p=max(c.r,max(c.g,c.b));if(p<.7)return c;float n=1.-.09/(p-.4);c*=n/p;return mix(c,vec3(n),1.-1./(.15*(p-n)+1.));}`);

/* ---------- setup ---------- */
export function canWebGL(){
  try{const g=document.createElement('canvas').getContext('webgl2');if(!g)return{ok:false,soft:false};
    const e=g.getExtension('WEBGL_debug_renderer_info'),n=e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):'';
    const ok=!!(g.getExtension('EXT_color_buffer_float')||g.getExtension('EXT_color_buffer_half_float'));
    g.getExtension('WEBGL_lose_context')?.loseContext();
    return{ok,soft:/swiftshader|llvmpipe|software|basic render/i.test(n)}}catch{return{ok:false,soft:false}}
}
export function makeRenderer(canvas,{alpha=false,antialias=true}={}){
  const R=new T.WebGLRenderer({canvas,alpha,antialias,powerPreference:'high-performance',stencil:false});
  R.toneMapping=T.CustomToneMapping;R.toneMappingExposure=1;
  canvas.addEventListener('webglcontextlost',()=>{ // GPU reset: show the picture until reload
    document.documentElement.classList.add('nogl')});
  return R;
}
/* Quality governor. Reads the middle frame time twice a second. When frames are late it tries a clearly smaller picture once;
   if that does not help, the wait is not ours (30fps low-power mode, a slow display, a busy CPU), so it puts the picture back and accepts that pace.
   Tier: 3 desktop, 2 default laptop, 1 phone, 0 very slow. Force with ?q=0..3 */
export function makeGovernor(R,{soft=false,onTier=()=>{},target=60}={}){
  const force=new URLSearchParams(location.search).get('q'),phone=matchMedia('(pointer:coarse)').matches||innerWidth<760;
  const caps=[1,1.5,1.5,1.75],base=1000/target;let w=innerWidth,h=innerHeight,buf=[],span=0,skip=.5,pace=base,trial=null,good=0,raised=false;
  document.addEventListener('visibilitychange',()=>{skip=.5;buf=[];span=0});
  const g={tier:force!=null?+force:soft?0:phone?1:(navigator.hardwareConcurrency||4)>=8?3:2,scale:1,fps:0,
    resize(a=w,b=h){w=a;h=b;R.setPixelRatio(Math.min(devicePixelRatio||1,caps[g.tier])*g.scale);R.setSize(w,h,false);g.onResize?.(w,h)},
    onResize:null,
    set(t,s){const c=t!=g.tier;g.tier=t;g.scale=s;if(c)onTier(t);g.resize();skip=c?.35:.15},
    tick(ms){ // ms = real time between frames
      if(force!=null||soft)return;if(skip>0){skip-=ms/1000;return}
      buf.push(ms);span+=ms;if(span<500||buf.length<3)return;
      const a=buf.sort((x,y)=>x-y)[buf.length>>1];buf=[];span=0;g.fps=1000/a;
      if(trial){const t=trial;trial=null;
        if(a>t.ms*.85){pace=t.ms;g.set(t.tier,t.scale)}            // no gain: not the picture. Put it back, accept the pace
        return}
      if(a>pace*1.3){good=0;const t={ms:a,tier:g.tier,scale:g.scale};
        if(g.scale>.75){trial=t;g.set(g.tier,.68)}else if(g.tier>0){trial=t;g.set(g.tier-1,.8)}}
      else if(g.scale<.8&&!raised&&a<pace*1.1&&++good>6){raised=true;g.set(g.tier,.84)}   // spare time: sharpen a little, once
    }};
  return g;
}
/* One rAF for the page. Stops when the canvas is off screen or the tab is hidden. dt is capped, so no jumps. */
export function makeLoop(el,fn){
  let id=0,last=0,t=0,see=true,stopped=false;
  const f=now=>{id=requestAnimationFrame(f);const ms=now-last;last=now;const dt=Math.min(.05,ms/1000);t+=dt;fn(dt,t,ms)};
  const sync=()=>{const go=see&&!document.hidden&&!stopped;if(go&&!id){last=performance.now();id=requestAnimationFrame(f)}else if(!go&&id){cancelAnimationFrame(id);id=0}};
  new IntersectionObserver(e=>{see=e[e.length-1].isIntersecting;sync()},{rootMargin:'80px'}).observe(el);
  document.addEventListener('visibilitychange',sync);sync();
  return{stop(){stopped=true;sync()},start(){stopped=false;sync()}};
}
/* Native scroll stays native. Only the 3D follows late, on a critically damped spring.
   Each section holds still for the middle `hold` part, then moves to the next. */
export function makeScroll(sections,{hold=.35,speed=9}={}){
  let tops=[],ends=[],v=0,s={value:0,target:0,velocity:0};
  const measure=()=>{tops=sections.map(e=>{const r=e.getBoundingClientRect();return r.top+scrollY});ends=sections.map((e,i)=>tops[i]+Math.max(0,e.offsetHeight-innerHeight))};s.goto=i=>{measure();const a=Math.min(Math.floor(i),tops.length-2);return ends[a]*(i>a)+tops[a]*(i<=a)+(tops[a+1]-ends[a])*(i-a)};
  const read=()=>{let i=0;while(i<tops.length-1&&scrollY>=tops[i+1])i++;if(i>=tops.length-1)return tops.length-1;
    return i+smooth(hold/2,1-hold/2,(scrollY-ends[i])/((tops[i+1]-ends[i])||1))};
  measure();s.value=s.target=read();addEventListener('resize',measure);addEventListener('load',measure);document.fonts?.ready.then(measure);
  new ResizeObserver(measure).observe(document.body);
  s.measure=measure;s.tick=dt=>{s.target=read();if(calm){s.value=Math.round(s.target);return s.value}
    const x=s.value-s.target,e=Math.exp(-speed*dt),k=(v+speed*x)*dt;v=(v-speed*k)*e;s.value=s.target+(x+k)*e;s.velocity=v;
    if(Math.abs(s.value-s.target)<1e-4&&Math.abs(v)<1e-3){s.value=s.target;v=0}return s.value};
  return s;
}
export function makePointer(el=window){ // el is only used for its box, listening is on window so text on top is fine
  const p={ndc:new T.Vector2(9,9),on:false,speed:0,tap:false};let lx=0,ly=0,lt=0;
  const set=e=>{const b=el.getBoundingClientRect?el.getBoundingClientRect():{left:0,top:0,width:innerWidth,height:innerHeight};
    const x=(e.clientX-b.left)/b.width*2-1,y=1-(e.clientY-b.top)/b.height*2,now=e.timeStamp;
    p.speed=Math.min(4,p.speed*.6+.4*Math.hypot(x-lx,y-ly)/Math.max(.004,(now-lt)/1000));lx=x;ly=y;lt=now;p.ndc.set(x,y);p.on=Math.abs(x)<=1&&Math.abs(y)<=1};
  addEventListener('pointermove',set,{passive:true});
  addEventListener('pointerdown',e=>{set(e);p.speed=0;p.tap=p.on},{passive:true});
  const off=()=>{p.on=false;p.speed=0};
  addEventListener('pointerup',e=>{if(e.pointerType!='mouse')off()},{passive:true});
  addEventListener('pointercancel',off);document.documentElement.addEventListener('pointerleave',off);
  return p;
}

/* ---------- shared light and textures, made in code ---------- */
/* Softboxes in rgb, coverage in alpha. The empty part is filled by uSky/uGround, so one map works on any backdrop. */
export function makeEnv(R,size=128){
  const rt=new T.WebGLCubeRenderTarget(size,{type:T.HalfFloatType,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
  const m=new T.ShaderMaterial({side:T.BackSide,blending:T.NoBlending,toneMapped:false,vertexShader:`varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec3 v;
  float bx(vec3 d,vec3 c,vec2 s,float e){c=normalize(c);vec3 x=normalize(cross(c,abs(c.y)>.9?vec3(0,0,1):vec3(0,1,0))),y=cross(x,c);float w=dot(d,c);if(w<.05)return 0.;vec2 p=abs(vec2(dot(d,x),dot(d,y))/w)-s;return smoothstep(e,-e,max(p.x,p.y));}
  void main(){vec3 d=normalize(v),c=vec3(0);float a=0.,k;
  k=bx(d,vec3(-.25,1.,.1),vec2(.62,.42),.07);k*=.55+.45*smoothstep(-.6,.5,d.x);c+=k*vec3(4.2,4.1,4.4);a=max(a,k);      // big top light
  k=bx(d,vec3(-1.,.32,.35),vec2(.16,.62),.05);c+=k*vec3(2.1,2.0,2.3);a=max(a,k);      // tall strip left
  k=bx(d,vec3(1.,.15,-.25),vec2(.24,.5),.1);c+=k*vec3(1.1,.95,1.5);a=max(a,k);       // soft right
  k=bx(d,vec3(.35,.25,-1.),vec2(.5,.16),.12);c+=k*vec3(1.5,1.4,1.75);a=max(a,k);     // back window
  k=bx(d,vec3(-.55,-.1,-1.),vec2(.1,.3),.06);c+=k*vec3(1.2,1.15,1.35);a=max(a,k);
  k=bx(d,vec3(.3,-.6,1.),vec2(.5,.1),.15);c+=k*vec3(.55,.5,.65);a=max(a,k);
  gl_FragColor=vec4(c,a);}`});
  const s=new T.Scene(),b=new T.Mesh(new T.SphereGeometry(5,48,24),m);s.add(b);new T.CubeCamera(.1,20,rt).update(R,s);b.geometry.dispose();m.dispose();
  return rt.texture;
}
/* 512 tile: r = cracks, g = soft clouds, b = scratches and dust */
let flawTex;export function flaws(){ if(flawTex)return flawTex;const n=512,c=document.createElement('canvas');c.width=c.height=n;const x=c.getContext('2d',{willReadFrequently:true});let s=7;const r=()=>{s=(s*16807)%2147483647;return s/2147483647};
  const wrap=f=>{for(const a of[-n,0,n])for(const b of[-n,0,n]){x.save();x.translate(a,b);f();x.restore()}};
  const grab=()=>{const d=x.getImageData(0,0,n,n).data,o=new Uint8Array(n*n);for(let i=0;i<o.length;i++)o[i]=d[i*4];x.fillStyle='#000';x.globalAlpha=1;x.fillRect(0,0,n,n);return o};
  x.fillStyle='#000';x.fillRect(0,0,n,n);x.lineCap=x.lineJoin='round';
  for(let i=0;i<4;i++){const walk=(px,py,a,l,w)=>{const pts=[[px,py]];for(let j=0;j<l;j++){a+=(r()-.5)*.75;px+=Math.cos(a)*11;py+=Math.sin(a)*11;pts.push([px,py]);if(w>.8&&r()<.16)walk(px,py,a+(r()<.5?1:-1)*(.6+r()*.6),l*.45|0,w*.6)}
    for(const[W,A]of[[w*9,.05],[w*3,.13],[w*.8,.85]]){wrap(()=>{x.strokeStyle='#fff';x.globalAlpha=A;x.lineWidth=W;x.beginPath();pts.forEach((p,j)=>j?x.lineTo(...p):x.moveTo(...p));x.stroke()})}};walk(r()*n,r()*n,r()*6.3,22,1.5)}
  const A=grab();
  for(let i=0;i<70;i++){const px=r()*n,py=r()*n,q=25+r()*85,l=r()<.55?255:0,al=.28;wrap(()=>{const g=x.createRadialGradient(px,py,0,px,py,q);g.addColorStop(0,`rgba(${l},${l},${l},${al})`);g.addColorStop(1,`rgba(${l},${l},${l},0)`);x.fillStyle=g;x.fillRect(px-q,py-q,2*q,2*q)})}
  const B=grab();{const h=new Float64Array(256);for(const v of B)h[v]++;for(let i=1;i<256;i++)h[i]+=h[i-1];for(let i=0;i<B.length;i++)B[i]=h[B[i]]/B.length*255} // even spread, so thresholds below mean what they say
  for(let i=0;i<900;i++){const px=r()*n,py=r()*n,q=r()**4*3.6+.5;wrap(()=>{x.globalAlpha=.15+r()*.5;x.fillStyle='#fff';x.beginPath();x.arc(px,py,q,0,7);x.fill()})}
  for(let i=0;i<60;i++){const px=r()*n,py=r()*n,a=r()*7,l=20+r()*70;wrap(()=>{x.globalAlpha=.22;x.strokeStyle='#fff';x.lineWidth=.8;x.beginPath();x.moveTo(px,py);x.lineTo(px+Math.cos(a)*l,py+Math.sin(a)*l);x.stroke()})}
  const D=grab(),o=new Uint8Array(n*n*4);for(let i=0;i<n*n;i++){o[i*4]=A[i];o[i*4+1]=B[i];o[i*4+2]=D[i];o[i*4+3]=255}
  const t=flawTex=new T.DataTexture(o,n,n);t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=4;t.needsUpdate=true;return t}

/* ---------- glass cubes ---------- */
/* Every cube's place in every arrangement sits in one float texture. The vertex shader reads two rows and blends.
   Adding an arrangement costs no frame time. Mirrored in JS (rest()) for the pointer and for labels. */
const MOTION=`
precision highp sampler2D;
uniform sampler2D uData;uniform float uMorph,uTime,uArc,uStagger,uMinY;uniform vec2 uBob;
uniform mat4 uVP;uniform vec3 uView;uniform vec4 uRect[6];   // uView = canvas w,h in px, px per world unit at depth 1. uRect = text boxes: centre, half size
attribute vec4 iOff;
uniform vec4 uPool,uStream;uniform vec3 uFlow;   // xyz centre, w row number; uFlow = stream direction
void live(int r,inout vec4 A,float sd){
  if(float(r)==uPool.w){vec2 d=A.xz-uPool.xz;float a=-uTime*.5/(.7+length(d)*.35),c=cos(a),s=sin(a);A.xz=uPool.xz+vec2(d.x*c-d.y*s,d.x*s+d.y*c);}
  else if(float(r)==uStream.w){float t=fract(sd*7.7+uTime*(.035+.05*fract(sd*13.)));float k=t*t*.7+t*.3;A.xyz=uStream.xyz-uFlow*.22+uFlow*k*1.25+A.xyz*(.10+k);A.w*=smoothstep(0.,.12,t)*smoothstep(1.,.93,t);}
}
vec4 qm(vec4 a,vec4 b){return vec4(a.w*b.xyz+b.w*a.xyz+cross(a.xyz,b.xyz),a.w*b.w-dot(a.xyz,b.xyz));}
vec3 qr(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
vec4 qa(vec3 a,float t){return vec4(a*sin(t*.5),cos(t*.5));}
void inst(out vec3 P,out vec4 Q,out float S,out vec3 st){
  int i=gl_InstanceID,a=int(floor(uMorph)),b=min(a+1,textureSize(uData,0).y/3-1);
  vec4 A=texelFetch(uData,ivec2(i,a*3),0),B=texelFetch(uData,ivec2(i,b*3),0),qA=texelFetch(uData,ivec2(i,a*3+1),0),qB=texelFetch(uData,ivec2(i,b*3+1),0),sA=texelFetch(uData,ivec2(i,a*3+2),0),sB=texelFetch(uData,ivec2(i,b*3+2),0);
  live(a,A,sA.z);live(b,B,sB.z);
  float k=clamp(fract(uMorph)*(1.+uStagger)-sA.w*uStagger,0.,1.);k=k*k*k*(k*(k*6.-15.)+10.);
  float sd=sA.z,up=sin(k*3.14159);
  P=mix(A.xyz,B.xyz,k);P.y+=up*uArc*(.35+sd)+sin(uTime*(.7+sd*.6)+sd*40.)*mix(uBob.x,uBob.y,k);
  if(dot(qA,qB)<0.)qB=-qB;Q=normalize(mix(qA,qB,k));
  vec3 ax=normalize(vec3(sd-.5,.6,fract(sd*7.3)-.5));Q=qm(qa(ax,k*6.28318*step(.001,uArc)),Q);   // one full turn in flight
  float l=length(iOff.xz);if(l>1e-4)Q=qm(qa(normalize(vec3(iOff.z,.001,-iOff.x)+1e-5),min(l*.9,1.4)),Q); // lean with the push
  if(abs(iOff.y)>1e-4)Q=qm(qm(qa(vec3(0,1,0),iOff.y*.75),qa(normalize(vec3(.6,0,.8)),clamp(iOff.y,0.,1.4)*.42)),Q); // turn as it lifts
  P+=iOff.xyz;S=mix(A.w,B.w,k);P.y=max(P.y,uMinY+S*.5);
  vec4 c=uVP*vec4(P,1.);if(c.w>.2){vec2 px=(vec2(c.x,-c.y)/c.w*.5+.5)*uView.xy;float r=S*uView.z/c.w*.85+10.,g=1.;  // a cube that comes near words shrinks away, so nothing is ever behind text
    for(int j=0;j<6;j++){vec4 R=uRect[j];if(R.z<=0.)continue;vec2 q=abs(px-R.xy)-R.zw;g=min(g,smoothstep(0.,r,length(max(q,0.))+min(max(q.x,q.y),0.)));}S*=g;}
  st=vec3(clamp(mix(sA.x,sB.x,k)+iOff.w,0.,1.6),mix(sA.y,sB.y,k),sd);
}`;
const GLASS_V=MOTION+`
uniform vec3 uCam;uniform vec4 uLights[8],uWarm,uBlade;uniform vec3 uGlowCol,uWarmCol;
varying vec3 vP,vC,vLit;varying float vZ;flat varying vec4 vQ;flat varying vec3 vS;
void main(){vec3 P,st;vec4 Q;float S;inst(P,Q,S,st);
  vP=position;vec3 w=qr(Q,position)*S+P,n=qr(Q,normalize(position));
  vec4 qi=vec4(-Q.xyz,Q.w);vC=qr(qi,uCam-P)/max(S,1e-4);vQ=Q;vS=st;
  vLit=vec3(0);for(int j=0;j<8;j++){vec4 L=uLights[j];if(L.w<=0.)continue;vec3 d=L.xyz-w;float r2=dot(d,d),f=clamp(dot(n,d)/sqrt(r2+.01)*.75+.3,0.,1.);f*=step(.3,length(L.xyz-P));vLit+=uGlowCol*(L.w*f*.9/(.5+r2*.4+r2*r2*.22));}
  {vec3 d=uWarm.xyz-w;float r=length(d.xz);vLit+=uWarmCol*uWarm.w*exp(-r*r*.42)*clamp(.35+.65*dot(n,normalize(d)),0.,1.);}
  {float d=uBlade.x-w.x;vLit+=vec3(.86,.70,1.)*uBlade.y*exp(-abs(d)*1.15)*clamp(.3+.8*n.x*sign(d)+.25*n.y,0.,1.)*smoothstep(uBlade.w+1.2,uBlade.w,abs(w.z-uBlade.z));}
  vec4 mv=modelViewMatrix*vec4(w,1.);vZ=-mv.z;gl_Position=projectionMatrix*mv;}`;
/* Each cube is opaque. Inside the pixel we bend the ray, walk it to the far wall of a perfect box (no marching),
   bounce once more if it cannot get out, and look up the softboxes there. Reads as real glass, costs like a plain lit mesh. */
const GLASS_F=`
precision highp samplerCube;
uniform samplerCube uEnv;uniform sampler2D uFlaw;uniform vec3 uSky,uGround,uGlowCol,uHot,uFog;uniform vec2 uFogR;uniform float uTime,uGlow,uGain,uFlaws,uWear,uRound,uCrack;uniform mat3 uRot;
varying vec3 vP,vC,vLit;varying float vZ;flat varying vec4 vQ;flat varying vec3 vS;
vec3 qr(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
vec2 yaw;vec3 env(vec3 d,float l){d=uRot*qr(vQ,d);d.xz=vec2(d.x*yaw.x-d.z*yaw.y,d.x*yaw.y+d.z*yaw.x);vec4 e=textureLod(uEnv,d,l);return e.rgb*uGain+(1.-e.a)*mix(uGround,uSky,smoothstep(-.7,.8,d.y));}
vec3 rn(vec3 p,float r){vec3 c=p-clamp(p,-(.5-r),.5-r);return normalize(c+1e-6);}
vec2 fuv(vec3 p){vec3 a=abs(p);return a.x>a.y&&a.x>a.z?p.yz:a.y>a.z?p.xz+.37:p.xy+.71;}
float wall(vec3 p,vec3 d){vec3 t=(sign(d)*.5-p)/(d+vec3(equal(d,vec3(0.)))*1e-5);return max(min(t.x,min(t.y,t.z)),0.);}
float edge(vec3 q){vec3 a=abs(q);float m=max(a.x,max(a.y,a.z)),n=a.x+a.y+a.z-m-min(a.x,min(a.y,a.z));return n*2.;}
void main(){
  float glow=vS.x*uGlow,sd=vS.z;yaw=vec2(cos(sd*.9-.45),sin(sd*.9-.45)); // small turn of the lights per cube, so a grid does not repeat
  vec3 rd=normalize(vP-vC),n=normalize(rn(vP,uRound)+vP*.42),p=vP;      // faces bulge a little, like poured glass
  vec2 so=vec2(sd*13.7,sd*7.1);vec2 su=fuv(p);
  vec3 fl=texture2D(uFlaw,su*.55+so).rgb;
  #ifdef RICH
  n=normalize(n+(vec3(texture2D(uFlaw,su*.35+so.yx).g,texture2D(uFlaw,su.yx*.35+so).g,.5)-.5)*.16);
  #endif
  float nv=clamp(-dot(n,rd),0.,1.),F=.045+.955*pow(1.-nv,5.);
  vec3 refl=env(reflect(rd,n),1.2+fl.b*3.);
  // in
  vec3 T=refract(rd,n,.735);float t1=wall(p,T);vec3 q=p+T*t1,m=-normalize(rn(q,uRound*1.5)+q*.75);
  float ed=edge(q);vec3 c1=texture2D(uFlaw,fuv(q)*.6+so.yx).rgb;
  m=normalize(m+(c1.g-.5)*.35);
  float cm=dot(T,m),len=t1,tir=smoothstep(.24,0.,1.-1.85*(1.-cm*cm));  // 0 light gets out here, 1 it bounces. Soft, so no jagged seams
  vec3 back=vec3(0),T2=T,qe=q;
  if(tir<1.)back=env(refract(T,m,1.36),1.+c1.g*1.5)*(1.-tir);
  if(tir>0.){T2=reflect(T,m);vec3 q0=q*.998;float t2=wall(q0,T2);qe=q0+T2*t2;vec3 m2=-normalize(rn(qe,uRound*1.5)+qe*.75),o=refract(T2,m2,1.36);if(dot(o,o)<.01)o=reflect(T2,m2);
    back+=env(o,1.+c1.g*1.5)*tir;len+=t2*tir;ed=max(ed,edge(qe)*.9*tir);qe=mix(q,qe,tir);}
  // one crack sheet hanging inside
  vec3 pn=normalize(vec3(sd-.5,fract(sd*5.7)-.4,fract(sd*9.1)-.5)+1e-4);float tc=-dot(p-pn*.06,pn)/(dot(T,pn)+1e-4);
  float cr=0.;if(tc>0.&&tc<t1){vec3 h=p+T*tc;vec3 cx=normalize(cross(pn,vec3(.31,.87,.38)));cr=texture2D(uFlaw,vec2(dot(h,cx),dot(h,cross(pn,cx)))*.5+so).r*smoothstep(.55,.3,length(h));}
  float crack=(cr*.9+c1.r*.5*(1.-.85*tir)+fl.r*.22)*uFlaws;
  float rim=smoothstep(.62,.97,ed);                                 // far edges seen through the body
  vec3 tint=mix(vec3(.93,.93,.95),vec3(.16,.15,.18),vS.y);           // shade 0 clear .. 1 dead black
  vec3 body=back*exp(-len*(1.-tint)*1.9)*(1.-.45*rim)*.8;
  float hy=(uRot*qr(vQ,qe)).y,milk=1.-exp(-len*(.30+.5*c1.g));        // cloudy body, brighter toward the top light
  body+=milk*(uSky*.9+uGround)*(.55+.55*hy+.5*c1.g*c1.g)*mix(.9,.25,vS.y);
  body+=smoothstep(.80,.97,ed)*smoothstep(1.08,.97,ed)*uSky*.55*(1.-.5*vS.y);
  body+=crack*(.16+.5*dot(uSky,vec3(.33))+.25*dot(back,vec3(.33)))*(1.-.6*vS.y);
  body+=vLit*(.22+.9*rim*.6+crack*1.6+c1.g*c1.g*1.1);                 // neighbour's violet caught inside
  // the light in the middle: closed form fog integral round the centre
  if(glow>.004){
    float b=dot(p,T),d2=max(dot(p,p)-b*b,0.),a=sqrt(d2+.035),I=(atan((t1+b)/a)-atan(b/a))/a;
    float I2=0.;if(tir>0.){float b2=dot(q,T2),a2=sqrt(max(dot(q,q)-b2*b2,0.)+.05);I2=(atan((len-t1+b2)/a2)-atan(b2/a2))/a2*tir;}
    vec2 dr=vec2(.012*sin(uTime*.6+sd*30.),uTime*.006);
    float n2=texture2D(uFlaw,fuv(q)*.42+so.yx+dr).g,n3=texture2D(uFlaw,vec2(p.x+p.z*.7,p.y-p.z*.45)*.42+T.xy*.2+so-dr).g;
    float ca=smoothstep(.50,.96,n2),cb=smoothstep(.55,.98,n3),line=smoothstep(.70,.95,ed)*smoothstep(1.12,.95,ed);
    float e=min(I*.11+I2*.05,1.3),L=e*(.05+.85*ca+.75*cb+1.3*ca*cb)+line*(.06+.7*n3*n3)+crack*.6+.02+.22*dot(back,vec3(.33));
    vec3 g=uGlowCol*(.05+.035*I+L*2.5+L*L*.8)+uHot*pow(max(L-.34,0.),1.3)*2.3+mix(uGlowCol,uHot,.6)*back*.55;
    body=mix(body,g,min(glow,1.)*.94)+g*max(glow-1.,0.);
  }
  {float k=vS.y*uCrack,w=max(fl.r,cr*.8);body+=k*w*(uSky*3.2+vLit*1.3)*(1.-min(glow,1.));body*=1.-k*.30*smoothstep(.5,.9,fl.g);} // expired glass: cracked through
  // dust and wear sits on the outside, mostly on top
  float top=smoothstep(.2,.9,(uRot*qr(vQ,n)).y),dust=fl.b*uWear*(.35+.65*top);
  vec3 col=body*(1.-F)+refl*(F*1.15+.035);
  col+=top*uWear*.10*(.3+fl.g+fl.b)*(refl+.4);col=mix(col,col*.45+vec3(.02),dust*.8);
  col+=vLit*F*.8;
  col=mix(col,uFog,smoothstep(uFogR.x,uFogR.y,vZ));
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
function cubeGeo(r){const g=new T.BoxGeometry(1,1,1,5,5,5),p=g.attributes.position,k=.5-r,map=[-.5,-.5+r*.41,-k,k,.5-r*.41,.5],seen=new Map(),out=[],ix=[],re=[];
  for(let i=0;i<p.count;i++){const v=[p.getX(i),p.getY(i),p.getZ(i)].map(a=>map[Math.round((a+.5)*5)]),key=v.map(a=>a.toFixed(4)).join();
    if(!seen.has(key)){seen.set(key,out.length/3);const c=v.map(a=>clamp(a,-k,k)),d=v.map((a,j)=>a-c[j]),l=Math.hypot(...d);out.push(...c.map((a,j)=>a+d[j]/l*r))}re[i]=seen.get(key)}
  for(const i of g.index.array)ix.push(re[i]);const o=new T.InstancedBufferGeometry();o.setAttribute('position',new T.Float32BufferAttribute(out,3));o.setIndex(ix);return o} // 152 points, 300 triangles

export function makeGlassCubes({count,arrangements,env,quality=2,round=.17,arc=1.6,stagger=.7,halo=1,floor=null,wear=.6,flaws:fw=1}){
  const N=count,A=arrangements.length,lit=[],data=new Float32Array(N*A*3*4),q=new T.Quaternion(),e=new T.Euler();
  const write=(a,place)=>{lit[a]=0;for(let i=0;i<N;i++){const o=place(i)||{p:[0,-50,0],s:0},r=o.r||[0,0,0];q.setFromEuler(e.set(r[0],r[1],r[2]));
    const s=o.s??1;lit[a]+=s>.01?o.glow||0:0;data.set([...o.p,s],(a*3*N+i)*4);data.set([q.x,q.y,q.z,q.w],((a*3+1)*N+i)*4);data.set([o.glow||0,o.shade||0,rnd(i,9),o.delay??rnd(i,3)],((a*3+2)*N+i)*4)}};
  arrangements.forEach((a,i)=>write(i,a.place));
  const tex=new T.DataTexture(data,N,A*3,T.RGBAFormat,T.FloatType);tex.needsUpdate=true;
  const gpu=new Float32Array(N*4),boost=new Float32Array(N),lift=new Float32Array(N),off=new Float32Array(N*4),vel=new Float32Array(N*4),pos=new Float32Array(N*3),iOff=new T.InstancedBufferAttribute(gpu,4).setUsage(T.DynamicDrawUsage);
  const L=Array.from({length:8},()=>new T.Vector4());
  const motion={uData:{value:tex},uMorph:{value:0},uTime:{value:0},uArc:{value:arc},uStagger:{value:stagger},uBob:{value:new T.Vector2()},uVP:{value:new T.Matrix4()},uView:{value:new T.Vector3(1,1,1)},uMinY:{value:-1e3},uRect:{value:Array.from({length:6},()=>new T.Vector4())},uPool:{value:new T.Vector4(0,0,0,-9)},uStream:{value:new T.Vector4(0,0,0,-9)},uFlow:{value:new T.Vector3()}};
  const u={...motion,uCam:{value:new T.Vector3()},uRot:{value:new T.Matrix3()},uLights:{value:L},uEnv:{value:env},uFlaw:{value:flaws()},
    uSky:{value:new T.Color(.20,.196,.215)},uGround:{value:new T.Color(.014,.012,.018)},uGlowCol:{value:new T.Color(.47,.045,1.)},uHot:{value:new T.Color(1.,.36,.92)},
    uFog:{value:new T.Color('#120819')},uFogR:{value:new T.Vector2(60,120)},uGlow:{value:1},uGain:{value:1},uFlaws:{value:fw},uWear:{value:wear},uRound:{value:round},uCrack:{value:1},uWarm:{value:new T.Vector4()},uWarmCol:{value:new T.Color('#ffe9d2')},uBlade:{value:new T.Vector4(0,0,0,1)}};
  const mat=new T.ShaderMaterial({uniforms:u,vertexShader:GLASS_V,fragmentShader:GLASS_F,defines:quality>1?{RICH:1}:{}});
  const geo=cubeGeo(round);geo.instanceCount=N;geo.setAttribute('iOff',iOff);
  const group=new T.Group(),mesh=new T.Mesh(geo,mat);mesh.frustumCulled=false;group.add(mesh);
  const inv=new T.Matrix4(),rq=new T.Quaternion(),rm=new T.Matrix4(),v3=new T.Vector3();
  mesh.onBeforeRender=(r,s,cam)=>{inv.copy(mesh.matrixWorld).invert();u.uCam.value.setFromMatrixPosition(cam.matrixWorld).applyMatrix4(inv);mesh.matrixWorld.decompose(v3,rq,new T.Vector3());u.uRot.value.setFromMatrix4(rm.makeRotationFromQuaternion(rq));mat.uniformsNeedUpdate=true};
  // fake bloom: one soft additive card per glowing cube, unlit cubes collapse to nothing
  const quad=()=>{const g=new T.InstancedBufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));g.setIndex([0,1,2,0,2,3]);g.instanceCount=N;g.setAttribute('iOff',iOff);return g};
  const hm=new T.ShaderMaterial({uniforms:{...motion,uGlowCol:u.uGlowCol,uHalo:{value:halo},uHaloK:{value:new T.Vector2(1,1)},uFloorY:{value:floor?(floor.y??-.5):-1e4}},transparent:true,depthWrite:false,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcColorFactor, // screen: many halos never clip
    vertexShader:MOTION+`uniform float uHalo,uFloorY;uniform vec2 uHaloK;varying vec2 v;varying float g,vy;void main(){vec3 P,st;vec4 Q;float S;inst(P,Q,S,st);g=min(st.x,1.2)*uHalo*mix(uHaloK.x,uHaloK.y,fract(uMorph));v=position.xy;vy=P.y+position.y*S*2.5-uFloorY;vec4 m=modelViewMatrix*vec4(P,1.);float z=S*length(modelMatrix[0].xyz);m.xy+=position.xy*z*2.5*step(.02,st.x);m.z+=z*.05;gl_Position=projectionMatrix*m;}`,
    fragmentShader:`uniform vec3 uGlowCol;varying vec2 v;varying float g,vy;void main(){float r=length(v);if(r>1.)discard;float a=pow(1.-r,2.6)*.34+pow(1.-r,7.)*.25;gl_FragColor=vec4(uGlowCol*vec3(.72,1.,1.)*a*g*smoothstep(0.,.9,vy),1.);
    #include <colorspace_fragment>
    }`});
  const halos=new T.Mesh(quad(),hm);halos.frustumCulled=false;halos.renderOrder=5;halos.visible=halo>0;group.add(halos);
  // floor: soft contact shadows + pools of violet. floor:{y,color,size,fade}
  let fl=null;if(floor&&floor.room){const add={transparent:true,depthWrite:false,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor};
    const sm=new T.ShaderMaterial({...add,uniforms:{...motion,uGlowCol:u.uGlowCol,uFlaw:u.uFlaw,uA:{value:1}},
      vertexShader:MOTION+`varying vec2 v,w;varying float a,g;void main(){vec3 P,st;vec4 Q;float S;inst(P,Q,S,st);float h=max(P.y-S*.5,0.),k=mix(1.05,2.1,min(st.x,1.))+h*.5;a=.86/(1.+h*2.4)*(1.-.55*min(st.x,1.))*step(.02,S);g=min(st.x,1.4)/(1.+h*.9)*step(.02,S);v=position.xy*k;w=P.xz+vec2(v.x,-v.y)*S;gl_Position=projectionMatrix*modelViewMatrix*vec4(w.x,.006,w.y,1.);}`,
      fragmentShader:`uniform sampler2D uFlaw;uniform vec3 uGlowCol;uniform float uA;varying vec2 v,w;varying float a,g;void main(){vec2 q=max(abs(v)-.34,0.);float l=length(q),s=pow(max(1.-l/.7,0.),1.8),p=pow(max(1.-l/1.75,0.),2.6);vec3 f=texture2D(uFlaw,w*.17).rgb;
        gl_FragColor=vec4(uGlowCol*g*p*(.10+.5*f.g*f.g+.25*f.b)*uA,a*s*uA);
        #include <colorspace_fragment>
        }`});
    const sh=new T.Mesh(quad(),sm);sh.frustumCulled=false;sh.renderOrder=-1;group.add(sh);
    const rm_=new T.ShaderMaterial({...add,blendDst:T.OneFactor,side:T.BackSide,uniforms:{...motion,uGlowCol:u.uGlowCol,uHot:u.uHot,uFlaw:u.uFlaw,uA:{value:1}},
      vertexShader:MOTION+`varying vec3 w,n,p;varying float g,h;void main(){vec3 P,st;vec4 Q;float S;inst(P,Q,S,st);p=position;w=qr(Q,position)*S+P;h=w.y;n=qr(Q,normalize(position));w.y=-w.y;g=st.x*step(.02,S);gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
      fragmentShader:`uniform sampler2D uFlaw;uniform vec3 uGlowCol,uHot;uniform float uA;varying vec3 w,n,p;varying float g,h;void main(){if(h<0.)discard;vec3 e=cameraPosition,d=w-e;vec2 f=(e+d*(e.y/(e.y-w.y))).xz;   // where this ray meets the floor
        vec3 a=texture2D(uFlaw,f*.047).rgb,b=texture2D(uFlaw,f.yx*.23+.4).rgb;float wet=smoothstep(.22,.70,a.g*.7+b.g*.4);
        vec3 q=abs(p+(b-.5)*.5);float in_=max(q.x,max(q.y,q.z)),ed=smoothstep(.36,.5,q.x+q.y+q.z-in_-min(q.x,min(q.y,q.z))),k=exp(-h*1.35)*(.12+.88*wet*wet)*uA*smoothstep(.15,.55,b.b*.35+texture2D(uFlaw,vec2(f.x*.6,f.y*.05)).g*.8);
        float m=texture2D(uFlaw,p.xy*.5+p.z*.3+b.rg*.3+g).g;
        vec3 c=(uGlowCol*(.30+.9*m*m)+uHot*m*m*m*.45)*min(g,1.3)+vec3(.05,.045,.06)*(.25+ed)*(1.-min(g,1.));gl_FragColor=vec4(c*k*(.55+.45*ed),0.);
        #include <colorspace_fragment>
        }`});
    const mi=new T.Mesh(geo,rm_);mi.frustumCulled=false;mi.renderOrder=-2;group.add(mi);fl={shadows:sh,mirror:mi}}
  else if(floor){const f={y:-.5,color:'#1a0f20',size:60,fade:16,...floor};
    const fm=new T.ShaderMaterial({uniforms:{uLights:u.uLights,uGlowCol:u.uGlowCol,uFog:u.uFog,uCol:{value:new T.Color(f.color)},uFade:{value:f.fade},uFlaw:u.uFlaw},
      vertexShader:`varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`uniform vec4 uLights[8];uniform vec3 uGlowCol,uFog,uCol;uniform float uFade;uniform sampler2D uFlaw;varying vec3 v;void main(){vec3 f=texture2D(uFlaw,v.xz*.13).rgb;float g=texture2D(uFlaw,v.zx*.41).g;vec3 c=uCol*(.55+f.g*.5+g*.35);
      for(int j=0;j<8;j++){vec4 L=uLights[j];if(L.w<=0.)continue;vec3 d=L.xyz-v;float r=dot(d,d);c+=uGlowCol*L.w*(.35+g*.9+f.b*.5)*.9/(.35+r*.7+r*r*.35);}
      gl_FragColor=vec4(mix(c,uFog,smoothstep(uFade*.35,uFade,length(v.xz))),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`});
    const pg=new T.PlaneGeometry(f.size,f.size).rotateX(-Math.PI/2).translate(0,f.y,0);fl=new T.Mesh(pg,fm);fl.renderOrder=-2;group.add(fl);
    const sm=new T.ShaderMaterial({uniforms:{...motion,uY:{value:f.y+.012}},transparent:true,depthWrite:false,
      vertexShader:MOTION+`uniform float uY;varying vec2 v;varying float a;void main(){vec3 P,st;vec4 Q;float S;inst(P,Q,S,st);float h=max(P.y-uY-S*.5,0.);a=.8/(1.+h*2.2)*(1.-.75*min(st.x,1.))*step(.01,S);v=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(P.x+position.x*S*(1.+h*.3),uY,P.z-position.y*S*(1.+h*.3),1.);}`,
      fragmentShader:`varying vec2 v;varying float a;void main(){vec2 q=max(abs(v)-.28,0.)/.72;gl_FragColor=vec4(0,0,0,a*pow(max(1.-length(q),0.),1.6));}`});
    const sh=new T.Mesh(quad(),sm);sh.frustumCulled=false;sh.renderOrder=-1;group.add(sh);fl.shadows=sh}

  const fr=x=>x-Math.floor(x),LA=[0,0,0,0],LB=[0,0,0,0];
  const live=(r,o,A,sd)=>{const t=motion.uTime.value,p=motion.uPool.value,w=motion.uStream.value,f=motion.uFlow.value;A[0]=data[o];A[1]=data[o+1];A[2]=data[o+2];A[3]=data[o+3];
    if(r===p.w){const x=A[0]-p.x,z=A[2]-p.z,a=-t*.5/(.7+Math.hypot(x,z)*.35),c=Math.cos(a),s=Math.sin(a);A[0]=p.x+x*c-z*s;A[2]=p.z+x*s+z*c}
    else if(r===w.w){const q=fr(sd*7.7+t*(.035+.05*fr(sd*13))),k=q*q*.7+q*.3,e=k*1.25-.22;A[0]=w.x+f.x*e+A[0]*(.1+k);A[1]=w.y+f.y*e+A[1]*(.1+k);A[2]=w.z+f.z*e+A[2]*(.1+k);A[3]*=smooth(0,.12,q)*(1-smooth(.93,1,q))}};
  const place=i=>{const m=clamp(k.morph,0,A-1),a=Math.min(Math.floor(m),A-1),b=Math.min(a+1,A-1),s=((a*3+2)*N+i)*4,sd=data[s+2];
    live(a,(a*3*N+i)*4,LA,sd);live(b,(b*3*N+i)*4,LB,sd);
    let x=clamp((m-a)*(1+stagger)-data[s+3]*stagger);x=x*x*x*(x*(x*6-15)+10);const bob=motion.uBob.value;
    pos[i*3]=LA[0]+(LB[0]-LA[0])*x;pos[i*3+2]=LA[2]+(LB[2]-LA[2])*x;
    pos[i*3+1]=lift[i]+LA[1]+(LB[1]-LA[1])*x+Math.sin(x*3.14159)*motion.uArc.value*(.35+sd)+Math.sin(motion.uTime.value*(.7+sd*.6)+sd*40)*(bob.x+(bob.y-bob.x)*x);
    return LA[3]+(LB[3]-LA[3])*x};
  const ray=new T.Raycaster(),ro=new T.Vector3(),rd=new T.Vector3();let awake=false,nd=new T.Vector2(9,9);
  const k={group,mesh,halos,floor:fl,uniforms:u,morph:0,lights:[],lightPower:1,
    push:{radius:1.9,force:46,lift:.5,heat:.55,spring:70,damp:9,max:1.5},hovered:-1,
    boost,lift,                     // per cube: extra light 0..1, extra height. Set them any time
    patch(a,i,o){const s=o.s??1,j=(a*3*N+i)*4,g=((a*3+2)*N+i)*4;data.set([...o.p,s],j);if(o.glow!=null)data[g]=o.glow;if(o.shade!=null)data[g+1]=o.shade;tex.needsUpdate=true},
    /* cheap per-frame writes: set() many cubes, then flush() once */
    set(a,i,o){const r=o.r||[0,0,0];q.setFromEuler(e.set(r[0],r[1],r[2]));const p=(a*3*N+i)*4,p1=p+N*4,p2=p1+N*4;
      data[p]=o.p[0];data[p+1]=o.p[1];data[p+2]=o.p[2];data[p+3]=o.s??1;data[p1]=q.x;data[p1+1]=q.y;data[p1+2]=q.z;data[p1+3]=q.w;data[p2]=o.glow||0;data[p2+1]=o.shade||0;if(o.delay!=null)data[p2+3]=o.delay},
    count(n){n=Math.min(N,n);if(n!=geo.instanceCount)group.traverse(o=>{if(o.geometry?.isInstancedBufferGeometry)o.geometry.instanceCount=n})},   /* skip cubes no layout is using */
    flush(){tex.needsUpdate=true},
    /* swap in a new layout: cubes.setArrangement(2, i=>({...})) */
    setArrangement(a,fn){write(a,fn);tex.needsUpdate=true},
    /* where cube i is now, in world space. For HTML labels and lines. */
    position(i,out=new T.Vector3()){place(i);return out.set(pos[i*3]+off[i*4],pos[i*3+1]+off[i*4+1],pos[i*3+2]+off[i*4+2]).applyMatrix4(group.matrixWorld)},
    /* kick everything near a world point. cubes.burst(cubes.position(3), 9) */
    burst(p,power=8,radius=4){const c=group.worldToLocal(p.clone());for(let i=0;i<N;i++){place(i);const x=pos[i*3]-c.x,y=pos[i*3+1]-c.y,z=pos[i*3+2]-c.z,d=Math.hypot(x,y,z);if(d<radius){const f=power*(1-d/radius)**2/(d+.25);vel[i*4]+=x*f;vel[i*4+1]+=y*f+power*.25*(1-d/radius);vel[i*4+2]+=z*f;off[i*4+3]=Math.min(1,off[i*4+3]+(1-d/radius)*.6)}}awake=true},
    update(dt,t,cam,ptr){
      const m=motion,M=clamp(k.morph,0,A-1),a=Math.floor(M),b=Math.min(a+1,A-1);m.uMorph.value=M;m.uTime.value=calm?0:t;m.uArc.value=calm?0:arc;
      m.uBob.value.set(calm?0:arrangements[a].bob||0,calm?0:arrangements[b].bob||0);
      hm.uniforms.uHaloK.value.set(...[a,b].map(i=>Math.min(1,Math.pow(6/Math.max(lit[i],1),.62)))); // more lit cubes, softer halo each
      const on=ptr&&ptr.on&&cam,P=k.push;
      if(on||awake){if(on){group.updateWorldMatrix(true,false);ray.setFromCamera(ptr.ndc,cam);inv.copy(group.matrixWorld).invert();ro.copy(ray.ray.origin).applyMatrix4(inv);rd.copy(ray.ray.direction).transformDirection(inv)}
        // 1) front cube under the pointer 2) push cubes near that point, harder when the hand moves fast
        let best=1e9,hit=-1;if(on)for(let i=0;i<N;i++){const s=place(i);if(s<.05)continue;const x=pos[i*3]-ro.x,y=pos[i*3+1]-ro.y,z=pos[i*3+2]-ro.z,l=x*rd.x+y*rd.y+z*rd.z,d=x*x+y*y+z*z-l*l;if(l>0&&l<best&&d<s*s*.42){best=l;hit=i}}
        k.hovered=hit;if(hit>=0)k._d=best;const D=hit>=0?best:k._d,F=on&&D?P.force*(.35+Math.min(1.4,ptr.speed*.8)):0,r=P.radius,h=Math.min(dt,.033);
        const hx=ro.x+rd.x*(D||0),hy=ro.y+rd.y*(D||0),hz=ro.z+rd.z*(D||0);let busy=0;
        for(let i=0;i<N;i++){const j=i*4;let heat=0;
          if(F){const x=pos[i*3]+off[j]-hx,y=pos[i*3+1]+off[j+1]-hy,z=pos[i*3+2]+off[j+2]-hz,d=Math.sqrt(x*x+y*y+z*z);if(d<r){const w=(1-d/r)**2,f=F*w/(d+.3)*h;vel[j]+=x*f;vel[j+1]+=y*f+F*w*P.lift*h;vel[j+2]+=z*f;heat=w*P.heat}}
          const dm=Math.exp(-P.damp*h);for(let c=0;c<3;c++){vel[j+c]=(vel[j+c]-P.spring*off[j+c]*h)*dm;off[j+c]=clamp(off[j+c]+vel[j+c]*h,-P.max,P.max)}
          off[j+3]+=(heat-off[j+3])*(1-Math.exp(-h*(heat>off[j+3]?14:2.2)));
          if(Math.abs(off[j])+Math.abs(off[j+1])+Math.abs(off[j+2])+off[j+3]+Math.abs(vel[j+1])*.1>.002)busy=1;else if(!F){off[j]=off[j+1]=off[j+2]=off[j+3]=0}}
        awake=!!busy;ptr&&(ptr.speed*=Math.exp(-dt*6))}
      for(let i=0;i<N;i++){const j=i*4;gpu[j]=off[j];gpu[j+1]=off[j+1]+lift[i];gpu[j+2]=off[j+2];gpu[j+3]=off[j+3]+boost[i]}iOff.needsUpdate=true;
      for(let j=0;j<8;j++){const i=k.lights[j];if(i==null){L[j].w=0;continue}place(i);const mix=M-a,ga=data[((a*3+2)*N+i)*4],gb=data[((b*3+2)*N+i)*4];L[j].set(pos[i*3]+off[i*4],pos[i*3+1]+off[i*4+1],pos[i*3+2]+off[i*4+2],(ga+(gb-ga)*mix+off[i*4+3]+boost[i])*k.lightPower*u.uGlow.value)}
    },
    setQuality(q){const r=q>1;if(!!mat.defines.RICH!=r){r?mat.defines.RICH=1:delete mat.defines.RICH;mat.needsUpdate=true}},
    dispose(){geo.dispose();mat.dispose();tex.dispose();group.traverse(o=>{o.geometry?.dispose();o.material?.dispose()})}};
  return k;
}

/* ---------- fuzzy knot ---------- */
/* r = hair tips (tapered dots), g,b = slow swirl used to comb the hair */
function furTex(){const n=512,cell=4,o=new Uint8Array(n*n*4),m=n/cell;let s=11;const r=()=>{s=(s*16807)%2147483647;return s/2147483647};
  const put=(x,y,v)=>{const i=(((y+n)%n)*n+(x+n)%n)*4;if(v>o[i])o[i]=v};
  for(let y=0;y<m;y++)for(let x=0;x<m;x++){const cx=(x+.2+r()*.6)*cell,cy=(y+.2+r()*.6)*cell,h=90+165*Math.pow(r(),.6);for(let a=-3;a<=3;a++)for(let b=-3;b<=3;b++){const px=Math.floor(cx)+a,py=Math.floor(cy)+b,d=Math.sqrt((px+.5-cx)**2+(py+.5-cy)**2);if(d<3)put(px,py,h*Math.max(0,1-d/3))}}
  const w=(x,y,k)=>{let v=0;for(const[a,b,p,g]of k)v+=Math.sin((a*x+b*y)/n*6.28318+p)*g;return v},K=[0,1].map(()=>Array.from({length:12},(_,i)=>{const f=i<5?3:i<9?7:13;return[Math.round((r()-.5)*2*f),Math.round((r()-.5)*2*f),r()*6.3,1/Math.sqrt(1+i*.5)]}));
  const g=n/4,lo=K.map(k=>{const v=new Float32Array(g*g);for(let y=0;y<g;y++)for(let x=0;x<g;x++)v[y*g+x]=clamp(.5+w(x*4,y*4,k)*.13)*255;return v}); // quarter size, then smoothed up: fast start
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){const i=(y*n+x)*4,a=x>>2,b=y>>2,c=(a+1)%g,d=(b+1)%g,fx=(x&3)/4,fy=(y&3)/4;for(let j=0;j<2;j++){const v=lo[j];o[i+1+j]=(v[b*g+a]*(1-fx)+v[b*g+c]*fx)*(1-fy)+(v[d*g+a]*(1-fx)+v[d*g+c]*fx)*fy}o[i+3]=255}
  const t=new T.DataTexture(o,n,n);t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=8;t.needsUpdate=true;return t}
/* The logo: two long linked loops. Over/under at the 4 crossings is solved below, so the tubes never cut into each other. */
function loops(){
  const def=[{t:50.5*Math.PI/180,a:2.68,b:1.10,x:.02,y:0},{t:-32*Math.PI/180,a:2.56,b:1.02,x:.0,y:-.12}];
  const pt=(d,s)=>{const x=d.a*Math.cos(s),y=d.b*Math.sin(s);return[d.x+x*Math.cos(d.t)-y*Math.sin(d.t),d.y+x*Math.sin(d.t)+y*Math.cos(d.t)]};
  const X=[],n=360;for(let i=0;i<n;i++)for(let j=0;j<n;j++){const a=i/n*6.28318,b=j/n*6.28318,P=pc(0,i),Q=pc(1,j),d=(P[0]-Q[0])**2+(P[1]-Q[1])**2;if(d<.0016&&!X.some(c=>Math.abs(c.a-a)+Math.abs(c.b-b)<.2))X.push({a,b})}
  function pc(l,i){const c=pc['c'+l]||(pc['c'+l]=Array.from({length:n},(_,k)=>pt(def[l],k/n*6.28318)));return c[i]}
  const basis=s=>[Math.cos(s),Math.sin(s),Math.cos(2*s)*.6,Math.sin(2*s)*.6];
  // loop 1 (up-right) is in front except where loop 2 crosses over it at upper left
  const top=X.map(c=>{const p=pt(def[0],c.a);return p[1]-p[0]}),hi=top.indexOf(Math.max(...top)),GAP=1.36;
  const rows=X.map((c,i)=>[...basis(c.a),...basis(c.b).map(v=>-v)]),rhs=X.map((c,i)=>i==hi?-GAP:GAP);
  // smallest wobble that satisfies all crossings: z = At (A At)^-1 b
  const m=rows.length,G=rows.map((r,i)=>[...rows.map(q=>r.reduce((s,v,k)=>s+v*q[k],0)),rhs[i]]);
  for(let i=0;i<m;i++){G[i][i]+=1e-6;const p=G[i][i];for(let j=i;j<=m;j++)G[i][j]/=p;for(let k=0;k<m;k++)if(k!=i){const f=G[k][i];for(let j=i;j<=m;j++)G[k][j]-=f*G[i][j]}}
  const z=Array.from({length:8},(_,k)=>rows.reduce((s,r,i)=>s+r[k]*G[i][m],0));
  return def.map((d,l)=>{const pts=[];for(let i=0;i<72;i++){const s=i/72*6.28318,b=basis(s),p=pt(d,s);pts.push(new T.Vector3(p[0],p[1],b.reduce((q,v,k)=>q+v*z[l*4+k],0)))}return new T.CatmullRomCurve3(pts,true)});
}
export function makeKnot({quality=2,radius=.53,fur=.145,low='#30143f',high='#a25fba',rim='#dcb0e6'}={}){
  const seg=[110,150,180,210][quality],rad=[14,16,20,22][quality],cs=loops(),samp=cs.map(c=>c.getSpacedPoints(160));
  const P=[],Nn=[],Tn=[],U=[],O=[],ix=[];
  cs.forEach((c,l)=>{const g=new T.TubeGeometry(c,seg,1,rad,true),n=g.attributes.normal,base=P.length/3,fr=c.getPointAt.bind(c),oth=samp[1-l];
    for(let i=0;i<=seg;i++){const o=fr(i/seg%1),tg=c.getTangentAt(i/seg%1);for(let j=0;j<=rad;j++){const q=i*(rad+1)+j,nx=n.getX(q),ny=n.getY(q),nz=n.getZ(q),px=o.x+nx*radius,py=o.y+ny*radius,pz=o.z+nz*radius;
      P.push(px,py,pz);Nn.push(nx,ny,nz);Tn.push(tg.x,tg.y,tg.z);U.push(i/seg*6,j/rad*2);
      let oc=0;for(const s of oth){const x=s.x-px,y=s.y-py,z=s.z-pz,q2=x*x+y*y+z*z;if(q2>3.1)continue;const d=Math.sqrt(q2),f=(x*nx+y*ny+z*nz)/d;if(f>0)oc=Math.max(oc,f*smooth(1.75,.5,d))}O.push(1-oc*.92)}}
    for(const i of g.index.array)ix.push(i+base);g.dispose()});
  const g=new T.InstancedBufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('normal',new T.Float32BufferAttribute(Nn,3));g.setAttribute('tan',new T.Float32BufferAttribute(Tn,3));g.setAttribute('uv',new T.Float32BufferAttribute(U,2));g.setAttribute('ao',new T.Float32BufferAttribute(O,1));g.setIndex(ix);
  const shells=[10,16,28,40][quality];g.instanceCount=shells+1;
  const u={uShells:{value:shells},uFur:{value:fur},uTex:{value:furTex()},uTime:{value:0},uLow:{value:new T.Color(low)},uHigh:{value:new T.Color(high)},uRim:{value:new T.Color(rim)},uBrush:{value:new T.Vector4(0,0,0,0)},uSwing:{value:new T.Vector3()},uLight:{value:1},uGlow:{value:0}};
  const mat=new T.ShaderMaterial({uniforms:u,vertexShader:`
    uniform float uShells,uFur,uTime;uniform vec4 uBrush;uniform vec3 uSwing;attribute vec3 tan;attribute float ao;
    varying vec2 vU;varying vec3 vN,vV,vT,vB;varying float vK,vA;
    void main(){float k=1.-float(gl_InstanceID)/uShells;vK=k;vU=uv;vA=ao;            // outside shell first, so hidden hair is skipped early
      vec3 b=cross(normal,tan),p=position+normal*uFur*k;
      vec3 bend=uSwing+vec3(0,-.16,0)+.05*sin(uTime*.9+position.yzx*1.7);
      vec3 d=position-uBrush.xyz;float w=uBrush.w*exp(-dot(d,d)*2.6);bend+=normalize(d+1e-4)*w*1.1;p-=normal*uFur*k*w*.45;
      bend-=normal*dot(bend,normal);p+=bend*uFur*k*k;
      vN=normalize(normalMatrix*normal);vT=normalize(normalMatrix*tan);vB=normalize(normalMatrix*b);vec4 m=modelViewMatrix*vec4(p,1.);vV=normalize(-m.xyz);gl_Position=projectionMatrix*m;}`,
   fragmentShader:`
    uniform sampler2D uTex;uniform vec3 uLow,uHigh,uRim;uniform float uLight,uGlow;
    varying vec2 vU;varying vec3 vN,vV,vT,vB;varying float vK,vA;
    void main(){vec2 f=texture2D(uTex,vU*.5).gb-.5,f2=texture2D(uTex,vU+.37).gb-.5;vec2 comb=(f*1.1+f2*.8);
      vec2 uv=vU-(comb*.12+vec2(.03,-.012))*vK*vK;float h=texture2D(uTex,uv).r,th=.06+vK*.80,al=clamp((h-th)/max(fwidth(h)*1.2,.02)+.5,0.,1.);if(vK<.02)al=1.;
      if(al<.06)discard;
      vec3 n=normalize(vN+(vT*comb.x+vB*comb.y)*.85*(.35+.65*vK)),v=normalize(vV);
      float fr=1.-clamp(dot(normalize(vN),v),0.,1.);
      float key=clamp(dot(n,normalize(vec3(-.25,.9,.38)))*.58+.42,0.,1.),low=clamp(dot(n,normalize(vec3(.45,-.7,.3))),0.,1.);
      float vel=pow(fr,1.5);                                         // velvet: hair seen side-on catches light, hair seen end-on goes dark
      float root=mix(.20,1.,smoothstep(0.,.9,vK)),tip=smoothstep(.2,.95,h);
      float l=(.20+key*.50+vel*(.72+.60*key+.40*low))*root*mix(.35+1.05*tip,.85+.3*tip,vel);
      l*=.80+.55*clamp(f.x+f.y*.5+.35,0.,1.);
      vec3 c=mix(uLow,uHigh,smoothstep(.03,.75,l))*(.25+l*1.3);
      c+=uRim*pow(fr,3.5)*root*(.10+.50*key+.16*low);
      c*=mix(.10,1.,vA*vA)*uLight;c+=uHigh*uGlow*root*(.2+fr);
      gl_FragColor=vec4(c,al);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`});
  mat.alphaToCoverage=true;                                         // soft hair tips from the MSAA we already pay for
  const mesh=new T.Mesh(g,mat),group=new T.Group(),spin=new T.Group();spin.add(mesh);group.add(spin);
  const ray=new T.Raycaster(),inv=new T.Matrix4(),o=new T.Vector3(),d=new T.Vector3(),hit=new T.Vector3(),pts=samp.flat(),sv=new T.Vector3(),rot=new T.Vector2(),rv=new T.Vector2();let push=0;
  const k={group,mesh,uniforms:u,sway:1,/* pets like fur, turns toward the pointer, hair swings when it turns */
    update(dt,t,cam,ptr){const tm=calm?0:t;u.uTime.value=tm;
      const gx=(Math.sin(tm*.45)*.10)*k.sway+(ptr?.on?-ptr.ndc.y*.22:0),gy=(Math.sin(tm*.36)*.22)*k.sway+(ptr?.on?ptr.ndc.x*.38:0);
      if(calm)rot.set(0,0);else{rv.x+=((gx-rot.x)*26-rv.x*7)*dt;rv.y+=((gy-rot.y)*26-rv.y*7)*dt;rot.x+=rv.x*dt;rot.y+=rv.y*dt}
      spin.rotation.set(rot.x,rot.y,0);sv.set(-rv.y*.9,rv.x*.9,0);u.uSwing.value.lerp(sv,1-Math.exp(-dt*6));
      let on=0;if(ptr?.on&&cam){mesh.updateWorldMatrix(true,false);ray.setFromCamera(ptr.ndc,cam);inv.copy(mesh.matrixWorld).invert();o.copy(ray.ray.origin).applyMatrix4(inv);d.copy(ray.ray.direction).transformDirection(inv);
        let b=1e9;for(const p of pts){const x=p.x-o.x,y=p.y-o.y,z=p.z-o.z,l=x*d.x+y*d.y+z*d.z,q=x*x+y*y+z*z-l*l;if(q<.46&&l<b){b=l;on=1}}
        if(on){hit.copy(o).addScaledVector(d,b-.5);const w=u.uBrush.value;const e=push<.05?1:1-Math.exp(-dt*12);w.x+=(hit.x-w.x)*e;w.y+=(hit.y-w.y)*e;w.z+=(hit.z-w.z)*e}}
      push+=(on-push)*(1-Math.exp(-dt*(on?10:2.5)));u.uBrush.value.w=push},
    setQuality(q){const s=[10,16,28,40][q];u.uShells.value=s;g.instanceCount=s+1},
    dispose(){g.dispose();mat.dispose();u.uTex.value.dispose()}};
  return k;
}

/* ---------- extras ---------- */
/* Slow sparks. One draw call. box = [x,y,z] half size */
export function makeMotes({count=160,box=[7,4,5],size=5,color=C.lilac}={}){const p=new Float32Array(count*3).map((_,i)=>rnd(i,5)),g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(p,3));
  const u={uTime:{value:0},uBox:{value:new T.Vector3(...box)},uSize:{value:size},uCol:{value:new T.Color(color)},uAmount:{value:1}};
  const m=new T.Points(g,new T.ShaderMaterial({uniforms:u,transparent:true,depthWrite:false,blending:T.AdditiveBlending,vertexShader:`uniform float uTime,uSize;uniform vec3 uBox;varying float a;void main(){vec3 s=position,p=s;p.y=fract(s.y+uTime*(.012+.03*s.x));p.x+=.03*sin(uTime*.5+s.z*40.);a=smoothstep(0.,.15,p.y)*smoothstep(1.,.7,p.y)*(.35+.65*pow(fract(s.z*17.),3.))*(.7+.3*sin(uTime*2.+s.x*60.));vec4 v=modelViewMatrix*vec4((p*2.-1.)*uBox,1.);gl_PointSize=max(1.5,uSize*(.4+fract(s.x*9.))*12./-v.z);gl_Position=projectionMatrix*v;}`,
  fragmentShader:`uniform vec3 uCol;uniform float uAmount;varying float a;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(uCol*a*uAmount*pow(max(1.-r,0.),1.6)*1.6,1.);
  #include <colorspace_fragment>
  }`}));m.frustumCulled=false;m.renderOrder=6;return{points:m,uniforms:u,update(t){u.uTime.value=calm?20:t+20}}}

/* Real bloom for tier 3 only. Quarter size and down, 7 small passes. bloom.render(scene,camera) replaces R.render.
   Call bloom.setSize() from gov.onResize. */
export function makeBloom(R,{strength=.35,threshold=.75,samples=4}={}){
  const rt=(s=0)=>new T.WebGLRenderTarget(4,4,{type:T.HalfFloatType,depthBuffer:!!s,samples:s}),main=rt(samples),L=[0,1,2,3].map(()=>rt());
  const cam=new T.OrthographicCamera(-1,1,1,-1,0,1),g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  const V='varying vec2 v;void main(){v=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}',u={t:{value:null},b:{value:null},px:{value:new T.Vector2()},th:{value:threshold},k:{value:strength}};
  const mk=(f,o={})=>new T.ShaderMaterial({uniforms:u,vertexShader:V,fragmentShader:'uniform sampler2D t,b;uniform vec2 px;uniform float th,k;varying vec2 v;'+f,depthTest:false,depthWrite:false,...o});
  const s4='vec3 s(float r){return(texture2D(t,v+px*vec2(r,r)).rgb+texture2D(t,v+px*vec2(-r,r)).rgb+texture2D(t,v+px*vec2(r,-r)).rgb+texture2D(t,v+px*vec2(-r,-r)).rgb)*.25;}';
  const first=mk(s4+'void main(){vec3 c=min(s(1.),vec3(6.));float m=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*max(m-th,0.)/max(m,1e-3),1.);}',{toneMapped:false}),down=mk(s4+'void main(){gl_FragColor=vec4(s(1.)*.5+s(2.)*.5,1.);}',{toneMapped:false}),
    up=mk(s4+'void main(){gl_FragColor=vec4((s(.5)+s(1.3))*.5,1.);}',{blending:T.AdditiveBlending,transparent:true,toneMapped:false}),end=mk('void main(){gl_FragColor=vec4(texture2D(t,v).rgb+texture2D(b,v).rgb*k,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}');
  const q=new T.Mesh(g,end),S=new T.Scene();q.frustumCulled=false;S.add(q);const sz=new T.Vector2();
  const pass=(m,src,dst)=>{q.material=m;u.t.value=src.texture;u.px.value.set(1/src.width,1/src.height);R.setRenderTarget(dst);R.render(S,cam)};
  return{uniforms:u,setSize(){R.getDrawingBufferSize(sz);main.setSize(sz.x,sz.y);L.forEach((l,i)=>l.setSize(Math.max(2,sz.x>>(i+2)),Math.max(2,sz.y>>(i+2))))},
    render(sc,c){const ac=R.autoClear;R.setRenderTarget(main);R.autoClear=true;R.render(sc,c);pass(first,main,L[0]);for(let i=1;i<4;i++)pass(down,L[i-1],L[i]);R.autoClear=false;for(let i=3;i>0;i--)pass(up,L[i],L[i-1]);u.b.value=L[0].texture;R.autoClear=ac;pass(end,main,null)},
    dispose(){main.dispose();L.forEach(l=>l.dispose())}};
}
