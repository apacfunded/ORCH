// Smoke-fog, sky, light, weather and the final film grade. The mood of the whole game sits here.
import { THREE, G, U, clamp, damp, smooth, lerp } from './core.js';

const NL = 6;                                  // pooled point lights
const SMOKE = [26, 44, 64], RAIN = [260, 620, 900], ASH = [50, 110, 160]; // instance counts per quality
const v = new THREE.Vector3(), fwd = new THREE.Vector3();

// ---------------------------------------------------------------- shared GLSL
// skyBase(dir, night): colour the air has in a direction. Fog and sky dome both use it, so far things melt into the sky.
// fgNoise(p): cheap 3D value noise. fgFog(cam, p, density, time): 0..1 fog amount between two world points.
export const fogGLSL = /* glsl */`
#ifndef FOG_GLSL
#define FOG_GLSL
float fgNoise(vec3 p){
  vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  vec4 n=i.x+i.y*57.+i.z*113.+vec4(0.,1.,57.,58.);
  vec4 a=mix(fract(sin(n)*43758.5453),fract(sin(n+113.)*43758.5453),f.z);
  vec2 b=mix(a.xy,a.zw,f.y);return mix(b.x,b.y,f.x);
}
vec3 skyBase(vec3 d,float night){
  // indoors scene.fog carries night = -1 house, -2 shelter, -3 tent, -4 pitch black air
  if(night<-.5)return night>-1.5?vec3(.0075,.0062,.0046):night>-2.5?vec3(.0042,.0066,.0058):night>-3.5?vec3(.0066,.0084,.0064):vec3(.0012);
  float h=max(d.y,0.),k=abs(d.y);
  float az=dot(d.xz,vec2(-.5524,-.8336))/max(length(d.xz),.001)*.5+.5;
  vec3 day=mix(vec3(.118,.13,.124),vec3(.036,.044,.046),smoothstep(0.,.7,h));
  day+=vec3(.085,.058,.03)*pow(az,8.)*exp(-k*4.6)+vec3(.022,.016,.008)*az*az*exp(-k*3.);
  vec3 dark=mix(vec3(.0175,.041,.044),vec3(.004,.0095,.0125),smoothstep(0.,.55,h));
  dark+=vec3(.007,.017,.017)*pow(az,3.)*exp(-k*5.);
  return mix(day,dark,smoothstep(0.,1.,night));
}
vec3 skyFlash(vec3 d,float f){return f*vec3(.2,.26,.29)*(.45+.55*exp(-abs(d.y)*2.5));}
float fgBank(vec3 p,float t){
  float n=fgNoise(p*vec3(.019,.034,.019)+vec3(t*.021,-t*.006,t*.013))*.62+fgNoise(p*vec3(.06,.1,.06)+vec3(t*.05,-t*.02,-t*.03))*.38;
  return mix(.42,2.15,smoothstep(.24,.76,n));
}
float fgFog(vec3 cam,vec3 p,float density,float t){
  vec3 q=p-cam;float d=length(q),y0=max(cam.y,0.)/55.,dy=max(p.y,0.)/55.-y0;
  float h=exp(-y0)*(abs(dy)<.002?1.:(1.-exp(-dy))/dy);
  float k=.45*fgBank(cam+q*min(1.,26./max(d,.01)),t)+.55*fgBank(cam+q*min(1.,120./max(d,.01)),t);
  return 1.-exp(-density*h*k*max(d-2.5,0.));
}
#endif
`;

// Built-in materials cannot be given new uniforms easily, so scene.fog.color carries data: r = night, g = time, b = flash.
export function installFog() {
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFW;\n#endif';
  // the view matrix is rigid, so its transpose takes the view-space point back to the world (works for skinned, instanced and sprite vertices alike)
  C.fog_vertex = '#ifdef USE_FOG\nvFW=mvPosition.xyz*mat3(viewMatrix)+cameraPosition;\n#endif';
  C.fog_pars_fragment = '#ifdef USE_FOG\nuniform vec3 fogColor;uniform float fogDensity;varying vec3 vFW;\n' + fogGLSL + '\n#endif';
  C.fog_fragment = /* glsl */`
#ifdef USE_FOG
  // one broken pixel would spread through the bloom mips and black out the whole frame
  if(any(isnan(gl_FragColor.rgb))||any(isinf(gl_FragColor.rgb)))gl_FragColor.rgb=vec3(0.);gl_FragColor.rgb=clamp(gl_FragColor.rgb,vec3(0.),vec3(60.));
  float fogFactor=fgFog(cameraPosition,vFW,fogDensity,fogColor.g);
  #ifdef FOGCAP
    fogFactor=min(1.-pow(1.-fogFactor,.42),float(FOGCAP)); // big shapes stay dark longer, then stop fading
  #endif
  #ifdef FOGADD
    gl_FragColor.rgb*=1.-fogFactor; // for additive glows: fade out, never add fog colour
  #else
    vec3 fgDir=normalize(vFW-cameraPosition);
    gl_FragColor.rgb=mix(gl_FragColor.rgb,skyBase(fgDir,fogColor.r)+skyFlash(fgDir,fogColor.b),fogFactor);
  #endif
#endif`;
  // Lamps and torches up close: a real beam is a wide cone, not a point, so near things must not burn to white.
  C.lights_pars_begin = C.lights_pars_begin.replace('light.color *= getDistanceAttenuation( lightDistance, spotLight.distance, spotLight.decay );',
    'float nf=pow(lightDistance,spotLight.decay);light.color*=getDistanceAttenuation(lightDistance,spotLight.distance,spotLight.decay)*nf/(nf+(spotLight.decay<1.6?16.:0.));')
    .replace('light.color *= getDistanceAttenuation( lightDistance, pointLight.distance, pointLight.decay );', 'light.color*=getDistanceAttenuation(lightDistance,pointLight.distance,pointLight.decay);light.color*=lightDistance*lightDistance/(lightDistance*lightDistance+.5);');
  G.scene.fog = new THREE.FogExp2(0x000000, .02);
}
// Indoor air, set by sets.js through G.indoor = {air:1..4, dens, amb:0xRRGGBB, ambI, exp, haze}; null outdoors.
const indoor = { value: 0 }, haze = { value: 1 }, expo = { value: 0 };

// ---------------------------------------------------------------- shared uniforms of the weather and air shaders
const LP = Array.from({ length: NL }, () => new THREE.Vector4(0, -99, 0, 1)), LC = Array.from({ length: NL }, () => new THREE.Vector3());
const A = {
  uT: U.uT, uN: U.uN, uFlash: { value: 0 }, uLP: { value: LP }, uLC: { value: LC },
  uFwd: { value: fwd }, uBeam: { value: 0 }, uDens: { value: .02 },
  tDepth: { value: null }, uNF: { value: new THREE.Vector2(.08, 1100) }, uInv: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2(1, 1) },
};
const litGLSL = /* glsl */`
uniform float uT,uN,uFlash,uBeam;uniform vec3 uFwd;uniform vec4 uLP[${NL}];uniform vec3 uLC[${NL}];
vec3 lit(vec3 p){vec3 s=vec3(0.);for(int i=0;i<${NL};i++){vec3 q=uLP[i].xyz-p;float r=dot(q,q);s+=uLC[i]*max(0.,1.-r/(uLP[i].w*uLP[i].w))/(r+1.2);}
  vec3 q=p-cameraPosition;float d=length(q);return s*.55+uBeam*vec3(1.,.93,.8)*smoothstep(.86,.985,dot(q/max(d,.01),uFwd))/(1.+d*d*.04);}
`;

let sky, hemi, fill, pmrem, envRT, envScene, envNight = -9, rain, ash, smoke, airScene, rt, air, post, postScene, postCam, W = 640, H = 360, built = false;
const slots = [];

// ---------------------------------------------------------------- sky
function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uT: U.uT, uN: U.uN, uFlash: A.uFlash, uEnv: { value: 0 } },
    vertexShader: 'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position*400.,1.);gl_Position.z=gl_Position.w*.999999;}',
    fragmentShader: fogGLSL + /* glsl */`
varying vec3 vD;uniform float uT,uN,uFlash,uEnv;
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*fgNoise(p);p=p*2.13+vec3(7.1,1.7,3.3);a*=.5;}return s/.9375;}
void main(){
  vec3 d=normalize(vD);
  if(uEnv>.5&&d.y<0.){gl_FragColor=vec4(skyBase(vec3(d.x,0.,d.z),uN)*mix(.5,.1,smoothstep(0.,.35,-d.y)),1.);return;}
  vec3 base=skyBase(d,uN),col=base;
  float up=smoothstep(.03,.32,d.y);
  if(up>0.){
    vec2 c=d.xz/(d.y+.16)*1.25;
    vec3 p=vec3(c+uT*vec2(.011,.017),uT*.008);
    vec2 w=vec2(fgNoise(p*1.1+4.),fgNoise(p*1.1+19.))-.5;
    float n=fbm(vec3(p.xy+w*1.5,p.z)),n2=fbm(vec3(p.xy*.45+w*.7+.35,p.z+5.));
    float cl=smoothstep(.28,.74,n*.62+n2*.38),edge=clamp((n-n2)*1.8+.5,0.,1.);
    float az=dot(d.xz,vec2(-.5524,-.8336))*.5+.5;
    // dusk: bruised bellies, dirty light leaking between them
    vec3 day=mix(base*1.32+vec3(.045,.028,.008)*az,base*vec3(.4,.43,.47),cl)*mix(.82,1.14,edge);
    // night: black cloud, a veiled moon and a few stars in the gaps
    vec3 md=normalize(vec3(.42,.44,-.79));float m=max(dot(d,md),0.),gap=1.-smoothstep(.2,.62,cl);
    vec3 dark=mix(base*1.5,base*.42,cl)*mix(.75,1.3,edge);
    dark+=vec3(.03,.052,.055)*pow(m,14.)*(.35+.9*gap)+vec3(.075,.11,.115)*pow(m,140.)*(.35+gap);
    dark+=vec3(.5,.62,.6)*smoothstep(.99935,.9996,m)*(.14+.6*gap)*(.7+.5*fgNoise(d*70.));
    vec3 sp=d*85.,si=floor(sp);float sh=fract(sin(dot(si,vec3(12.99,78.23,37.72)))*43758.5);
    vec3 so=fract(sp)-.5;if(sh>.975)dark+=vec3(.42,.55,.55)*smoothstep(.16,.02,length(so-(vec3(fract(sh*91.),fract(sh*533.),fract(sh*917.))-.5)*.55))*gap*(.6+.4*sin(uT*2.+sh*900.))*fract(sh*3571.);
    col=mix(base,mix(day,dark,smoothstep(0.,1.,uN)),up);
    col+=uFlash*vec3(.16,.2,.24)*up*(1.-.75*cl)*edge; // lightning shows the structure of the cloud
  }
  gl_FragColor=vec4(col+skyFlash(d,uFlash),1.);
}` });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), mat); m.frustumCulled = false; m.renderOrder = 50; m.matrixAutoUpdate = false; return m;
}
function refreshEnv() {
  const f = A.uFlash.value; A.uFlash.value = 0; const old = envRT; envRT = pmrem.fromScene(envScene, .02, .1, 1000); G.scene.environment = envRT.texture; old?.dispose(); A.uFlash.value = f; envNight = G.night;
}

// ---------------------------------------------------------------- particles that wrap around the camera (all motion on the GPU)
function seeds(geo, n) { const g = new THREE.InstancedBufferGeometry(); g.index = geo.index; g.setAttribute('position', geo.attributes.position); g.setAttribute('uv', geo.attributes.uv); const a = new Float32Array(n * 4); for (let i = 0; i < a.length; i++) a[i] = Math.random(); g.setAttribute('seed', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n; return g; }
function makeFall(n, isAsh) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, defines: isAsh ? { ASH: 1 } : {}, uniforms: { uT: A.uT, uN: A.uN, uFlash: A.uFlash, uLP: A.uLP, uLC: A.uLC, uFwd: A.uFwd, uBeam: A.uBeam, uOff: { value: new THREE.Vector3() }, uIn: indoor },
    vertexShader: fogGLSL + litGLSL + /* glsl */`
attribute vec4 seed;uniform vec3 uOff;uniform float uIn;varying vec2 vQ;varying vec4 vC;
void main(){vQ=uv*2.-1.;
#ifdef ASH
  vec3 B=vec3(26.,13.,26.);vec3 c=mod(seed.xyz*B+uOff-cameraPosition,B)-B*.5;float a=uT*(.3+seed.w)+seed.x*40.;
  c+=vec3(sin(a),.4*sin(a*1.7),cos(a*.8))*.45;
  vec3 R=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),T=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
  float s=(.009+.026*seed.w*seed.w)*(1.+.05*length(c))*mix(1.,.2,uIn),r=a*2.;vec2 k=mat2(cos(r),sin(r),-sin(r),cos(r))*(position.xy*2.*vec2(1.,.35+.6*abs(sin(a*2.3))));
  vec3 p=cameraPosition+c+(R*k.x+T*k.y)*s;float al=mix(.75,.5,uIn);vec3 col=mix(skyBase(vec3(0.,0.,-1.),uN)*.3,vec3(.002),uIn);
#else
  vec3 B=vec3(17.,11.,17.);vec3 c=mod(seed.xyz*B+uOff*(1.)-cameraPosition,B)-B*.5;
  vec3 fall=normalize(vec3(.13,-1.,.07)),sd=normalize(cross(fall,c)+1e-4);float L=length(c);
  vec3 p=cameraPosition+c+fall*position.y*(.28+.3*seed.w)+sd*position.x*(.003+.0011*L)*2.;float al=.2+.13*seed.w;vec3 col=skyBase(vec3(0.,.1,-1.),uN)*1.9+.006;
#endif
  float d=length(c);al*=smoothstep(.9,2.4,d)*(1.-smoothstep(B.x*.36,B.x*.5,d))*step(.02,p.y);
  col+=lit(p)*mix(.05,.16,uIn)+uFlash*.12*(1.-uIn);vC=vec4(col,al);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: 'varying vec2 vQ;varying vec4 vC;void main(){\n#ifdef ASH\nfloat a=smoothstep(1.,.5,length(vQ));\n#else\nfloat a=(1.-vQ.x*vQ.x)*(1.-vQ.y*vQ.y);\n#endif\ngl_FragColor=vec4(vC.rgb,vC.a*a);}' });
  const m = new THREE.Mesh(seeds(new THREE.PlaneGeometry(1, 1), n), mat); m.frustumCulled = false; m.renderOrder = 60; G.scene.add(m); return m;
}
// Tileable soft noise for the smoke puffs
function puffTexture() {
  const S = 128, d = new Uint8Array(S * S), L = [4, 8, 16, 32].map(n => ({ n, g: Float32Array.from({ length: n * n }, () => Math.random()) }));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let s = 0, a = .5; for (const { n, g } of L) { const u = x / S * n, w = y / S * n, i = u | 0, j = w | 0; let f = u - i, h = w - j; f = f * f * (3 - 2 * f); h = h * h * (3 - 2 * h); const I = (i + 1) % n, J = (j + 1) % n; s += a * lerp(lerp(g[j * n + i], g[j * n + I], f), lerp(g[J * n + i], g[J * n + I], f), h); a *= .55; } d[y * S + x] = clamp(s / 1.01) * 255; }
  const t = new THREE.DataTexture(d, S, S, THREE.RedFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
const depthGLSL = /* glsl */`
uniform sampler2D tDepth;uniform vec2 uNF,uRes;
float sceneZ(vec2 uv){float z=texture2D(tDepth,uv).x*2.-1.;return 2.*uNF.x*uNF.y/(uNF.y+uNF.x-z*(uNF.y-uNF.x));}
`;
// The air pass runs at reduced size with the finished depth buffer: rolling smoke with truly soft edges + light glowing inside the smoke.
function makeAir() {
  airScene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { ...A, tPuff: { value: puffTexture() } },
    vertexShader: fogGLSL + litGLSL + /* glsl */`
attribute vec4 seed;varying vec2 vQ;varying vec3 vW,vL;varying float vZ,vA,vS;
void main(){
  const float B=150.;vec2 w=vec2(1.5,.9)*uT*(.5+seed.w*.7);
  vec2 c=mod(seed.xy*B+w-cameraPosition.xz,B)-B*.5;float s=mix(13.,34.,seed.z),y=s*.16+seed.w*seed.w*13.+sin(uT*.13+seed.x*30.)*1.2;
  vec3 o=vec3(c.x+cameraPosition.x,y,c.y+cameraPosition.z);float d=length(c);
  vec2 r=normalize(vec2(-c.y,c.x)+1e-4);
  vQ=position.xy*2.;vec3 p=o+vec3(r.x,0.,r.y)*position.x*s*1.5+vec3(0.,position.y*s*.62,0.);
  vec4 m=viewMatrix*vec4(p,1.);vZ=-m.z;vW=p;vS=seed.x*17.+seed.y*5.;
  vA=(1.-smoothstep(48.,74.,d))*smoothstep(5.,17.,d);vL=lit(mix(o,p,.6))*mix(.028,.013,uN);
  gl_Position=projectionMatrix*m;if(vA<.004)gl_Position=vec4(2.,2.,2.,1.);}`,
    fragmentShader: fogGLSL + depthGLSL + /* glsl */`
uniform sampler2D tPuff;uniform float uT,uN,uFlash;varying vec2 vQ;varying vec3 vW,vL;varying float vZ,vA,vS;
void main(){
  float r=dot(vQ,vQ);if(r>1.)discard;
  vec2 q=vQ*vec2(.3,.2)+vS;float t=uT*.012;
  float n=texture2D(tPuff,q+vec2(t,-t*.7)).r;n=n*.6+.4*texture2D(tPuff,q*2.1+vec2(-t*1.6,t)+n*.22).r;
  float a=smoothstep(.3,.72,n)*(1.-r)*(1.-r)*1.5;
  float soft=clamp((sceneZ(gl_FragCoord.xy/uRes)-vZ)/7.,0.,1.);
  a*=vA*soft*smoothstep(.1,3.2,vW.y)*smoothstep(3.,14.,vZ)*mix(.42,.36,uN)*(1.-.5*min(uFlash,1.));
  vec3 d=normalize(vW-cameraPosition);
  vec3 c=(skyBase(d,uN)+skyFlash(d,uFlash))*mix(.66,1.3,smoothstep(.3,.75,n+.14*vQ.y))+vL;
  gl_FragColor=vec4(c*a,a);}` });
  smoke = new THREE.Mesh(seeds(new THREE.PlaneGeometry(1, 1), SMOKE[2]), mat); smoke.frustumCulled = false; airScene.add(smoke);
  // light scattered by the haze between the eye and each lamp, solved analytically
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { ...A, uHz: haze },
    vertexShader: 'uniform mat4 uInv;varying vec3 vR;void main(){vec4 f=uInv*vec4(position.xy,1.,1.);vR=f.xyz/f.w-cameraPosition;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: fogGLSL + litGLSL.replace(/vec3 lit[\s\S]*/, '') + depthGLSL + /* glsl */`
varying vec3 vR;uniform float uHz;
void main(){
  vec3 d=normalize(vR);float fz=dot(d,uFwd),t=min(sceneZ(gl_FragCoord.xy/uRes)/fz,260.);vec3 s=vec3(0.);
  float n=.7+.6*fgNoise(cameraPosition*.1+d*7.+vec3(uT*.11,-uT*.16,uT*.07))*(.6+.6*fgNoise(d*15.+uT*.13));
  for(int i=0;i<${NL};i++){vec3 q=cameraPosition-uLP[i].xyz;float b=dot(d,q),c=dot(q,q),k=1./sqrt(max(c-b*b,0.)+.22);
    s+=uLC[i]*k*(atan((t+b)*k)-atan(b*k))*exp(-sqrt(c)*.011);}
  s*=.0052*n*uHz;
  s+=uBeam*vec3(1.,.95,.85)*.0042*smoothstep(.84,1.,fz)*(1.-exp(-t*.07))*(.6+.8*n);
  gl_FragColor=vec4(s,0.);}` })); glow.frustumCulled = false; glow.renderOrder = 2; airScene.add(glow);
}

// ---------------------------------------------------------------- final pass
function makePost() {
  post = new THREE.ShaderMaterial({
    depthWrite: false, depthTest: false, defines: { Q: G.quality },
    uniforms: { tS: { value: null }, tAir: { value: null }, tDepth: A.tDepth, uNF: A.uNF, uAir: A.uRes, uLow: A.uRes, uRes: { value: new THREE.Vector2() }, uT: U.uT, uN: expo, uStatic: { value: 0 }, uHurt: { value: 0 }, uFear: { value: 0 }, uBeat: { value: 0 }, uFlash: A.uFlash },
    vertexShader: 'varying vec2 vUv;void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: fogGLSL + /* glsl */`
varying vec2 vUv;uniform sampler2D tS,tAir;uniform vec2 uAir;
#define uRes uLow
${depthGLSL}#undef uRes
uniform vec2 uRes;uniform float uT,uN,uStatic,uHurt,uFear,uBeat,uFlash;
float h1(float n){return fract(sin(n*12.9898)*43758.5453);}
float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 ok(vec3 c){return min(max(c,0.),40.);}
vec3 blur(vec2 uv,float l){vec2 e=exp2(l)*.6/uRes;return ok(textureLod(tS,uv+vec2(e.x,e.y*.4),l).rgb+textureLod(tS,uv+vec2(-e.x*.4,e.y),l).rgb+textureLod(tS,uv+vec2(-e.x,-e.y*.4),l).rgb+textureLod(tS,uv+vec2(e.x*.4,-e.y),l).rgb)*.25;}
void main(){
  vec2 uv=vUv,p=vUv*2.-1.;float asp=uRes.x/uRes.y,rr=dot(p,p)*.5;
  // analogue tearing
  float fr=floor(uT*24.),st=clamp(uStatic,0.,1.),band=0.;
  if(st>.01){float y=floor(uv.y*46.);band=step(1.-st*.42,h1(y*1.7+fr*.37));uv.x+=band*(h1(y+fr)-.5)*.11*st+(h1(floor(uv.y*uRes.y*.5)+fr*3.)-.5)*.007*st;
    float roll=fract(uT*.43);uv.x+=.035*st*exp(-abs(uv.y-roll)*34.);uv=clamp(uv,0.,1.);}
  vec2 ca=p*rr*(.0021+.007*st+.0024*uFear);
  vec3 c=vec3(texture2D(tS,uv-ca).r,texture2D(tS,uv).g,texture2D(tS,uv+ca).b);c=ok(c);
  
#if Q>0
  // depth-aware upsample keeps silhouettes clean against the low-resolution smoke
  vec2 ap=uv*uAir-.5,af=fract(ap),ab=(floor(ap)+.5)/uAir,ae=1./uAir;float z0=sceneZ(uv),ws=0.;vec4 ar=vec4(0.);
  for(int i=0;i<4;i++){vec2 o=vec2(float(i&1),float(i>>1)),q=ab+o*ae,bw=mix(1.-af,af,o);float w=(bw.x*bw.y+.02)/(.03+abs(sceneZ(q)-z0)/z0);ar+=texture2D(tAir,q)*w;ws+=w;}
  ar/=ws;
#else
  vec4 ar=texture2D(tAir,uv);
#endif
  c=c*(1.-ar.a)+ar.rgb;
  // lens haze: wide, soft, mostly from bright things
#if Q>0
  vec3 b1=blur(uv,2.),b2=blur(uv,4.),b3=blur(uv,6.);vec3 b=b1*.3+b2*.35+b3*.35;
#else
  vec3 b2=blur(uv,4.);vec3 b=b2;
#endif
  c=mix(c,b,.07)+max(b-mix(.3,.06,uN)-uFlash*.3,0.)*.24;
  // exposure + filmic curve
  c*=mix(1.42,3.,uN);c+=vec3(.0042,.0062,.0068);
  // shoulder: bright things bend towards a soft ceiling and keep their colour instead of clipping
  float hi=max(c.r,max(c.g,c.b));if(hi>.7)c*=(.7+(hi-.7)/(1.+(hi-.7)*.62))/hi;
  c=clamp(c*(2.51*c+.03)/(c*(2.43*c+.59)+.14),0.,1.);
  c=mix(c,c*c*(3.-2.*c),.35);
  // cold, drained grade that leaves reds and lamp light alive
  float l=dot(c,vec3(.25,.65,.1)),hot=clamp((c.r-max(c.g,c.b))*3.2,0.,1.);
  c=mix(vec3(l),c,mix(mix(.58,.8,uN),1.06,hot));
  c*=mix(mix(vec3(.9,1.01,1.05),vec3(.86,1.03,1.06),uN),vec3(1.05,1.,.92),smoothstep(.03,.5,l+hot*.5));
  // fear closes the frame, in time with the heart
  float vr=length(p*vec2(mix(1.,asp,.35),1.))*.74,tight=uFear*(.34+.16*uBeat);
  c*=mix(1.,smoothstep(1.34-tight,.36-tight*.7,vr),.66+.24*uFear);
  // hurt: dark red veins creep in from the edge
  if(uHurt>.01){float hu=clamp(uHurt,0.,1.);vec2 q=p*vec2(asp,1.);float an=atan(q.y,q.x),ed=length(p)*.86;
    // stretched along the radius so they run inward, warped so they branch and wander
    vec2 dr=q/max(length(q),.01);vec3 k=vec3(dr*4.2,ed*1.5);k+=.9*(vec3(fgNoise(k*1.3+5.),fgNoise(k*1.3+21.),fgNoise(k*1.3+40.))-.5);
    float vn=1.-abs(2.*fgNoise(k)-1.),v2=1.-abs(2.*fgNoise(k*2.3+vec3(3.,7.,1.))-1.);
    float in1=smoothstep(1.3-hu*.75,1.6-hu*.5,ed+.16*fgNoise(k*.8)),vs=max(pow(vn,22.),.7*pow(v2,26.))*smoothstep(1.-hu*.75,1.3-hu*.5,ed);
    c=mix(c,vec3(.035,.002,.003)*(.5+l),in1*.9);c=mix(c,vec3(.085,.003,.006),clamp(vs*1.3,0.,.92));c*=1.-.3*hu*vec3(.1,1.,1.);}
  // linear to sRGB
  c=mix(c*12.92,1.055*pow(max(c,1e-5),vec3(.41666))-.055,step(.0031308,c));
  float g=h2(gl_FragCoord.xy+vec2(fr*17.3,fr*9.1))-.5;c+=g*(.05+.02*uN)*(1.-.6*l);
  if(st>.01){float sn=h2(floor(gl_FragCoord.xy*vec2(.45,.9))+fr*31.);c=mix(c,vec3(sn*.78)*vec3(.92,1.,1.),clamp(st*.26+band*st*.5,0.,.85));c*=1.-.22*st*step(.5,fract(gl_FragCoord.y*.25));}
  gl_FragColor=vec4(c,1.);}` });
  postScene = new THREE.Scene(); postCam = new THREE.Camera(); const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), post); q.frustumCulled = false; postScene.add(q);
}
function makeTargets() {
  rt?.depthTexture?.dispose(); rt?.dispose(); air?.dispose(); const q = G.quality;
  rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: [0, 2, 4][q], generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthTexture: new THREE.DepthTexture(W, H, THREE.UnsignedIntType) });
  const k = [.25, .4, .5][q], w = Math.max(2, Math.round(W * k)), h = Math.max(2, Math.round(H * k));
  air = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false }); A.uRes.value.set(w, h); A.tDepth.value = rt.depthTexture;
  post.uniforms.tS.value = rt.texture; post.uniforms.tAir.value = air.texture; post.uniforms.uRes.value.set(W, H);
}

// ---------------------------------------------------------------- build
export function buildAtmosphere() {
  if (G.touch && G.quality > 1) G.quality = 1;
  if (!G.scene.fog) installFog();
  sky = makeSky(); G.scene.add(sky);
  envScene = new THREE.Scene(); const es = new THREE.Mesh(sky.geometry, sky.material.clone()); es.material.uniforms = { uT: U.uT, uN: U.uN, uFlash: A.uFlash, uEnv: { value: 1 } }; es.frustumCulled = false; envScene.add(es);
  pmrem = new THREE.PMREMGenerator(G.renderer); U.uN.value = G.night; refreshEnv();
  hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 1); fill = new THREE.DirectionalLight(0xffffff, 1); fill.castShadow = false; G.scene.add(hemi, fill, fill.target);
  for (let i = 0; i < NL; i++) { const l = new THREE.PointLight(0xffffff, 0, 30, 1.7); l.position.y = -50; G.scene.add(l); slots.push({ l, src: null, k: 0, next: null }); }
  rain = makeFall(RAIN[2], false); ash = makeFall(ASH[2], true); makeAir(); makePost(); makeTargets(); counts(); built = true;
  G.renderer.info.autoReset = false; // so the numbers cover every pass of a frame
}
function counts() { const q = G.quality; smoke.geometry.instanceCount = SMOKE[q]; rain.geometry.instanceCount = RAIN[q]; ash.geometry.instanceCount = ASH[q]; }

// ---------------------------------------------------------------- light pool
export const SK = new Float32Array(NL).fill(1); // 0 where a slot holds an interior lamp: interior surfaces light those themselves (sets.js)
const best = new Array(NL).fill(null), bestD = new Float32Array(NL); let pick = 0;
const held = s => { for (const k of slots) if (k.src === s) return true; return false; }; // a blinking lamp keeps its slot while dark
function pickLights() {
  best.fill(null); bestD.fill(1e9); const c = G.camera.position;
  for (const s of G.lights) { if (s.on === false || !(s.power > 0) && !held(s)) continue; const x = s.pos.x - c.x, y = s.pos.y - c.y, z = s.pos.z - c.z; let d = Math.sqrt(x * x + y * y + z * z); if (d > 130) continue; if (x * fwd.x + z * fwd.z < -4) d = d * 1.6 + 4; d /= 1 + Math.min(s.power, 120) * .006;
    for (let i = 0; i < NL; i++) if (d < bestD[i]) { for (let j = NL - 1; j > i; j--) { bestD[j] = bestD[j - 1]; best[j] = best[j - 1]; } bestD[i] = d; best[i] = s; break; } }
  for (const s of slots) { s.keep = false; for (let i = 0; i < NL; i++) if (best[i] && best[i] === s.src) { best[i] = null; s.keep = true; } }
  let j = 0; for (const s of slots) { if (s.keep) { s.next = s.src; continue; } while (j < NL && !best[j]) j++; s.next = j < NL ? best[j++] : null; }
}
function updateLights(dt) {
  if ((pick -= dt) <= 0) { pick = .2; pickLights(); }
  for (let i = 0; i < NL; i++) { const s = slots[i];
    if (s.src !== s.next) { s.k -= dt * 5; if (s.k <= 0 || !s.src) { s.k = 0; s.src = s.next; } } else if (s.src) s.k = Math.min(1, s.k + dt * 4);
    const q = s.src; if (!q || q.on === false) { s.l.intensity = 0; LC[i].set(0, 0, 0); if (q) s.k = 0; continue; }
    let f = 1; if (q.flicker && G.calm) f = .86 + .1 * Math.sin(G.t * .9 + i * 2.1); else if (q.flicker) { const a = typeof q.flicker === 'number' ? q.flicker : .5, t = G.t * 9 + i * 37; f = 1 - a * .45 * (.5 + .5 * Math.sin(t) * Math.sin(t * 2.3 + 1)) - a * .3 * Math.random(); if (a > .6 && Math.sin(G.t * 1.7 + i * 5) * Math.sin(G.t * .61 + i) > .62) f *= .12; }
    const I = q.power * s.k * f; s.l.position.copy(q.pos); s.l.color.set(q.color); s.l.intensity = I; s.l.distance = q.dist || 30;
    SK[i] = q.set ? 0 : 1; LP[i].set(q.pos.x, q.pos.y, q.pos.z, q.dist || 30); const g = Math.min(I, 90); LC[i].set(s.l.color.r * g, s.l.color.g * g, s.l.color.b * g);
  }
}

// ---------------------------------------------------------------- every frame
let torch, nextBolt = 24, bolt = -1, pulses = [], thunder = -1, beat = 0;
const dSky = new THREE.Color(.78, .8, .76), nSky = new THREE.Color(.34, .62, .68), dGr = new THREE.Color(.24, .21, .17), nGr = new THREE.Color(.05, .085, .09), dSun = new THREE.Color(1, .72, .42), nSun = new THREE.Color(.45, .78, .85);
// Silent lightning far away. Call G.lightning() to force one.
function strike() { bolt = 0; pulses = [[0, .55 + Math.random() * .3], [.13 + Math.random() * .08, .3], [.34 + Math.random() * .2, .75 + Math.random() * .25]]; thunder = 2.5 + Math.random() * 3.5; }
G.lightning = strike;
export function updateAtmosphere(dt) {
  if (!built) return;
  const n = smooth(0, 1, G.night), t = G.t; G.camera.getWorldDirection(fwd);
  if (G.state !== 'paused') {
    if (!G.indoor && (nextBolt -= dt) < 0) { strike(); nextBolt = lerp(50, 28, G.night) + Math.random() * 45; }
    if (bolt >= 0) { bolt += dt; while (pulses.length && bolt >= pulses[0][0]) G.flash = Math.max(G.flash, pulses.shift()[1]); if (!pulses.length) bolt = -1; }
    if (thunder > 0 && (thunder -= dt) <= 0) { try { G.sfx('thunder', null, { loud: .6 }); } catch { } }
  }
  const I = G.indoor, fl = clamp(G.flash, 0, 1.5) * (I ? .25 : 1); A.uFlash.value = fl;
  // the smoke breathes; a flash thins it for a moment so shapes far away show
  const dens = (.0158 + .0036 * Math.sin(t * .043) + .0022 * Math.sin(t * .117 + 2)) * lerp(1, .92, n) * (1 - .62 * Math.min(fl, 1)); A.uDens.value = dens;
  const f = G.scene.fog; f.color.setRGB(G.night, t % 5000, fl); f.density = dens;
  hemi.color.lerpColors(dSky, nSky, n); hemi.groundColor.lerpColors(dGr, nGr, n); hemi.intensity = lerp(1.7, .7, n) + fl * .35;
  fill.color.lerpColors(dSun, nSun, n); fill.intensity = lerp(.4, .2, n) + fl * .3; v.set(lerp(-.55, .42, n), lerp(1.1, 1.2, n), -.79); fill.position.copy(G.camera.position).addScaledVector(v, 50); fill.target.position.copy(G.camera.position);
  G.scene.environmentIntensity = 1;
  indoor.value = I ? 1 : 0; haze.value = I ? I.haze ?? .5 : 1; expo.value = I ? I.exp ?? .8 : G.night; sky.visible = rain.visible = smoke.visible = !I;
  if (I) { f.color.setRGB(-(I.air || 1), t % 5000, 0); f.density = A.uDens.value = I.dens ?? .02; hemi.color.set(I.amb ?? 0x8a9088); hemi.groundColor.copy(hemi.color).multiplyScalar(.45); hemi.intensity = (I.ambI ?? .12) + fl * .2; fill.intensity = 0; G.scene.environmentIntensity = I.env ?? .03; }
  if (Math.abs(G.night - envNight) > .14 || (G.night === 1 && envNight < .97)) refreshEnv();
  updateLights(dt);
  // the death camera sets its own brightness at arm's length, so it skips the close-range falloff
  torch ??= G.scene.children.find(o => o.isSpotLight && o.castShadow); if (torch) torch.decay = G.state === 'dying' ? 1.61 : 1.55;
  const p = G.player; A.uBeam.value = damp(A.uBeam.value, p.light && !p.hidden && !p.car && G.state === 'play' ? lerp(1.2, 3, n) : 0, 14, dt);
  rain.material.uniforms.uOff.value.set((t * 1.5) % 17, -((t * 11.5) % 11), (t * .8) % 17); if (I) ash.material.uniforms.uOff.value.set((t * .05) % 26, -((t * .035) % 13), (t * .03) % 26); else ash.material.uniforms.uOff.value.set((t * .9) % 26, -((t * .42) % 13), (t * .55) % 26);
  const u = post.uniforms; beat = (beat + dt * (1 + G.fear * 1.1)) % 1; u.uBeat.value = Math.exp(-beat * 7) + .7 * Math.exp(-Math.abs(beat - .28) * 14);
  u.uStatic.value = G.staticFx; u.uHurt.value = G.hurtFx; u.uFear.value = damp(u.uFear.value, clamp(G.fear), 4, dt);
}

export function render() {
  const r = G.renderer, cam = G.camera; if (!built) { r.render(G.scene, cam); return; }
  r.info.reset(); if (!G.indoor) { rain.visible = ash.visible = false; G.renderReflection?.(); rain.visible = true; } ash.visible = true;
  r.setRenderTarget(rt); r.render(G.scene, cam);
  A.uNF.value.set(cam.near, cam.far); A.uInv.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse);
  r.setRenderTarget(air); const ca = r.getClearAlpha(); r.setClearAlpha(0); r.render(airScene, cam); r.setClearAlpha(ca);
  r.setRenderTarget(null); r.render(postScene, postCam);
}
export function resize(w, h) { w = Math.max(2, w | 0); h = Math.max(2, h | 0); if (w === W && h === H && rt) return; W = w; H = h; if (built) makeTargets(); }
export function setQuality(q) { G.quality = q; if (!built) return; post.defines.Q = q; post.needsUpdate = true; counts(); makeTargets(); }
