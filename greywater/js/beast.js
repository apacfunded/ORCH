// Creature engine: sculpts smooth flesh from signed-distance shapes, adds jointed limbs / tentacles,
// skins it all into ONE mesh per creature and animates it procedurally in world space.
import { THREE, G, U, clamp, lerp, damp, rng } from './core.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const col = new THREE.Color();

// ---------- skin material ----------
// skin({a, b: pale and dark colour · freq: pattern scale (about 2 / head radius) · wrinkle · vein · rough · glow, glowI · iris, pupil · fogCap · env,
//   kind: 'flesh' (dead skin) | 'hide' (thick cracked leather) | 'bark' | 'hair' | 'bone' | 'cloth'; left out: rough >= .8 gives hide (bark when b is near black and freq < .2), else flesh,
//   fold, crease, pore: strength of the three detail scales (1) · sss: light bleeding through (0..1) · livor: purple pooling · stain: yellowing / lichen · wet (0..1) · weave (cloth)})
// One program serves every creature; the look is all uniforms. Vertex colour still tints: near-black on a limb is hair, on a sculpted part a matte hole, red is raw meat. Each row: fold scale on sculpted parts · on limbs · [fold, crease, pore, pore freq] · [subsurface, livor, stain, wet]
// · veins · added roughness · livor tint · stain tint · weave.
const KINDS = {
  flesh: [[1, 2.4, 1], [2.3, .32, 2.3], [1, 1, 1, 34], [1, .75, .5, .7], 1, 0, [.64, .5, .7], [1.07, .98, .72], 0],
  hide: [[1.5, 1.7, 1.5], [2, .9, 2], [1.25, 1.9, 1.7, 13], [.15, .3, .35, .4], .2, .12, [.7, .62, .66], [1.05, .95, .74], 0],
  bark: [[3.2, .34, 3.2], [3.2, .3, 3.2], [2.1, 1.5, 1.3, 19], [0, .12, .6, .3], 0, .2, [.7, .7, .66], [.8, .96, .66], 0],
  hair: [[6, .4, 6], [6, .4, 6], [1.2, .9, 0, 40], [0, 0, .15, .9], 0, -.12, [1, 1, 1], [1.1, 1, .8], 0],
  bone: [[1.2, 1, 1.2], [1.6, .5, 1.6], [.16, .55, 1.4, 24], [.4, .06, 1, .3], 0, -.05, [.8, .72, .7], [1.08, .93, .6], 0],
  cloth: [[2.4, .42, 2.4], [2.4, .42, 2.4], [.8, .25, 0, 60], [0, .1, .5, .45], 0, .3, [.7, .68, .66], [.95, .86, .68], 1],
};
export function skin(o = {}) {
  const rough = o.rough ?? .55, A = new THREE.Color(o.a ?? 0x8d8578), B = new THREE.Color(o.b ?? 0x2c2622), hsl = A.getHSL({}), warm = clamp((A.r - A.b) * 7), lumB = (B.r + B.g + B.b) / 3;
  const kind = KINDS[o.kind] ? o.kind : rough >= .8 ? (lumB < .012 && (o.freq ?? 3) < .2 ? 'bark' : 'hide') : 'flesh', K = KINDS[kind], r = rng(A.getHex() * 7 + B.getHex() * 3 + Math.round((o.freq ?? 3) * 100)), v = () => .75 + .5 * r();
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: clamp(rough + K[5], .1, 1), metalness: 0, envMapIntensity: o.env ?? .7 }), f4 = (a, w) => new THREE.Vector4(a[0], a[1], a[2], .22 * w * 2.4 / Math.max(a[0], a[1], a[2]));
  // warm skins yellow and go red-purple, cold grey ones go blue-grey; every creature gets its own pattern and balance
  const livor = o.livor ?? K[3][1] * v() * (kind === 'flesh' ? 1.2 - .5 * warm : 1), stain = o.stain ?? K[3][2] * v() * (kind === 'flesh' ? .5 + warm : 1), lc = K[6].slice(); if (kind === 'flesh') { lc[0] += .1 * warm - .05; lc[2] += .06 - .12 * warm; }
  const u = { uA: { value: A }, uB: { value: B }, uF: { value: o.freq ?? 3 }, uW: { value: o.wrinkle ?? 1 }, uVein: { value: (o.vein ?? .3) * K[4] }, uGlow: { value: new THREE.Color(o.glow ?? 0xffc46b) }, uGI: { value: o.glowI ?? 3 }, uIris: { value: new THREE.Color(o.iris ?? 0x6b5a2a) }, uPup: { value: o.pupil ?? .2 }, uT: U.uT,
    uSeed: { value: new THREE.Vector3(r() * 37, r() * 37, r() * 37) }, uFb: { value: f4(K[0], (o.fold ?? 1) * K[2][0]) }, uFc: { value: f4(K[1], (o.fold ?? 1) * K[2][0]) }, uP1: { value: new THREE.Vector4(1, K[2][1] * (o.crease ?? 1), K[2][2] * (o.pore ?? 1), K[2][3]) }, uP2: { value: new THREE.Vector4(o.sss ?? K[3][0], livor, stain, o.wet ?? K[3][3] * v()) },
    uLc: { value: new THREE.Vector3(...lc) }, uYc: { value: new THREE.Vector3(...K[7]) }, uWv: { value: o.weave ?? K[8] } };
  m.userData.u = u; m.userData.kind = kind;
  if (o.fogCap) m.defines = { ...m.defines, FOGCAP: o.fogCap.toFixed(3) };
  m.customProgramCacheKey = () => 'skin2' + (o.fogCap || '');
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    // aE doubles as a noise-space offset on everything but eyes (limbs are bound far from the origin); aO = baked [occlusion, curvature, part, thinness]
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aE;attribute float aG;attribute vec4 aO;varying vec3 vB;varying vec3 vEy;varying vec3 vBN;varying float vGl;varying vec4 vO;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvB=position+(abs(aG-1.)<.5?vec3(0.):aE-vec3(0.,0.,1.));vEy=aE;vGl=aG;vO=aO;vBN=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', FRAG_PARS).replace('#include <color_fragment>', FRAG_COLOR)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif(rgh>=0.)roughnessFactor=rgh;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if(dot(hg,hg)>0.){vec3 dx=-dVx,dy=-dVy;vec3 r1=cross(dy,normal),r2=cross(normal,dx);float d=dot(dx,r1);vec3 g=sign(d)*(hg.x*r1+hg.y*r2);vec3 nn=abs(d)*normal+g;float nl=dot(nn,nn);if(nl>1e-30)normal=nn*inversesqrt(nl);}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=glowOut;')
      .replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace('reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );\n}', FRAG_LIGHT + '}'))
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor*=gSpec;material.specularF90*=gSpec;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse*=gAo;reflectedLight.indirectSpecular*=gAo;');
  };
  return m;
}
// value noise: sn one value, sn4 four unrelated values for the price of one, snd value + analytic gradient (so a bump needs one sample, not three)
const FRAG_PARS = `#include <common>
varying vec3 vB;varying vec3 vEy;varying vec3 vBN;varying float vGl;varying vec4 vO;
uniform vec3 uA,uB,uGlow,uIris,uSeed,uLc,uYc;uniform vec4 uFb,uFc,uP1,uP2;uniform float uF,uW,uVein,uGI,uPup,uT,uWv;
float gSss=0.,gBead=0.,gAo=1.,gRim=0.,gSpec=1.;vec3 gBack=vec3(0.);
const mat3 bR=mat3(.8,.36,-.48,-.6,.48,-.64,0.,.8,.6);   // turns the noise lattice off the body's axes, or folds come out in steps
float sh(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float sn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(sh(i),sh(i+vec3(1,0,0)),f.x),mix(sh(i+vec3(0,1,0)),sh(i+vec3(1,1,0)),f.x),f.y),mix(mix(sh(i+vec3(0,0,1)),sh(i+vec3(1,0,1)),f.x),mix(sh(i+vec3(0,1,1)),sh(i+vec3(1,1,1)),f.x),f.y),f.z);}
vec4 sh4(vec3 p){vec4 q=fract(p.xyzx*vec4(.1031,.1030,.0973,.1099));q+=dot(q,q.wzxy+33.33);return fract((q.xxyz+q.yzzw)*q.zywx);}
vec4 sn4(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(sh4(i),sh4(i+vec3(1,0,0)),f.x),mix(sh4(i+vec3(0,1,0)),sh4(i+vec3(1,1,0)),f.x),f.y),mix(mix(sh4(i+vec3(0,0,1)),sh4(i+vec3(1,0,1)),f.x),mix(sh4(i+vec3(0,1,1)),sh4(i+vec3(1,1,1)),f.x),f.y),f.z);}
vec4 snd(vec3 x){vec3 i=floor(x),w=fract(x),u=w*w*(3.-2.*w),du=6.*w*(1.-w);float a=sh(i),b=sh(i+vec3(1,0,0)),c=sh(i+vec3(0,1,0)),d=sh(i+vec3(1,1,0)),e=sh(i+vec3(0,0,1)),f=sh(i+vec3(1,0,1)),g=sh(i+vec3(0,1,1)),h=sh(i+vec3(1,1,1));
 float k1=b-a,k2=c-a,k3=e-a,k4=a-b-c+d,k5=a-c-e+g,k6=a-b-e+f,k7=-a+b+c-d+e-f-g+h;
 return vec4(a+k1*u.x+k2*u.y+k3*u.z+k4*u.x*u.y+k5*u.y*u.z+k6*u.z*u.x+k7*u.x*u.y*u.z,du*vec3(k1+k4*u.y+k6*u.z+k7*u.y*u.z,k2+k5*u.z+k4*u.x+k7*u.z*u.x,k3+k6*u.x+k5*u.y+k7*u.x*u.y));}`;
const FRAG_COLOR = `#include <color_fragment>
vec3 sp=vB*uF+uSeed,dsx=dFdx(sp),dsy=dFdy(sp),dEx=dFdx(vEy),dEy=dFdy(vEy),dVx=dFdx(vViewPosition),dVy=dFdy(vViewPosition);float fw=length(abs(dsx)+abs(dsy));
vec2 hg=vec2(0.);vec3 glowOut=vec3(0.);float rgh=-1.,ao=clamp(vO.x,0.,1.),cv=vO.y,prt=vO.z;
if(vGl<.5){
 // ---- skin: height (folds that sag, creases where the surface is concave, pores) ----
 float isC=step(.5,prt)*step(prt,2.5),tl=prt>.5?(prt<2.5?prt-1.:prt-3.):0.,conc=max(cv,0.),conv=max(-cv,0.),thin=vO.w;
 vec4 an=mix(uFb,uFc,isC);float dL=1.-smoothstep(.2,.8,fw),dM=1.-smoothstep(.05,.22,fw),dP=1.-smoothstep(.012,.05,fw);
 vec4 w=snd(sp*.5+7.),Lf=sn4((sp+w.yzw)*.42),Mf=sn4((sp+.5*w.yzw)*2.1+5.);   // slow: pallor, livor, stain, grime · mid: mottle, blotch, capillaries, wet
 float down=clamp(.5-.5*vBN.y,0.,1.)*(1.-isC),line=0.,bead=0.;vec3 g=vec3(0.);
 if(dL>.01){vec3 wd=vec3(.45,-.8,.35),q=sp+wd*w.x;
  float fm=clamp(.08+.8*smoothstep(.36,.7,Lf.x*.6+Mf.y*.4)+.6*down+1.6*conc-1.5*conv+.25*isC,0.,1.3)*uW;
  vec4 a=snd(bR*(q*an.xyz));float s=2.*a.x-1.,r=1.-abs(s),r2=r*r;vec3 gq=6.*r2*sign(s)*(a.yzw*bR)*an.xyz*fm*an.w;line=r2*r2*r2*fm*.7;
  if(dM>.01){vec3 a2=mix(vec3(1.6),an.xyz*vec3(1.,1.35,1.),.55+.45*(1.-isC))*2.9;vec4 b=snd(bR*(q*a2)+3.7);float s2=2.*b.x-1.,t=1.-abs(s2),t2=t*t,cm=uP1.y*uW*(.5*smoothstep(.3,.62,Mf.w*.6+Lf.w*.4)+2.2*conc+.35*fm)*dM*.045;gq+=6.*t2*sign(s2)*(b.yzw*bR)*a2*cm;line=max(line,t2*t2*t2*cm*9.);}
  g=(gq+w.yzw*.5*dot(wd,gq))*dL;line*=dL;}
 if(dP>.01&&uP1.z>0.){vec4 p=snd(sp*uP1.w);g+=p.yzw*(uP1.w*uP1.z*dP*.011);bead=smoothstep(.6,.82,p.x)*dP;}
 if(uWv>0.&&dP>.01){vec3 k=sp*uP1.w*3.;float sx=sin(k.x+k.z),sy=sin(k.y*1.3);g+=uWv*dP*.01*vec3(cos(k.x+k.z)*sy,sx*cos(k.y*1.3)*1.3,cos(k.x+k.z)*sy);line=max(line,.25*uWv*dP*(1.-sx*sy));}
 hg=vec2(dot(g,dsx),dot(g,dsy))/uF;
 // ---- colour, from the inside out ----
 float fl=smoothstep(.1,.45,dot(vColor.rgb,vec3(.334))),raw=clamp((vColor.r-2.*vColor.g)*5.,0.,1.);   // dark tints are hair or holes, red ones raw meat
 vec3 c=mix(uB,uA,clamp(.6+.5*(Lf.x-.5)+.36*(Mf.x-.5)-.3*conc+.1*conv,0.,1.))*.92;
 float lv=smoothstep(.5,.85,Lf.y*.75+.3*down+.38*tl*isC+.25*ao)*uP2.y;c=mix(c,c*uLc+vec3(.012,0.,.016)*uP2.x,lv);
 c*=mix(vec3(1.),uYc,smoothstep(.5,.85,Lf.z+.15*conv)*uP2.z);
 c=mix(c,c*vec3(.84,.62,.55),smoothstep(.62,.85,Mf.y)*.4*uP2.y);
 c=mix(c,c*vec3(1.14,.8,.76),thin*.4*uP2.x);
 if(uVein>0.&&dL>.01){vec4 Vn=sn4(sp*.85+Mf.x*.9+17.);float v1=1.-abs(2.*Vn.x-1.),v2=1.-abs(2.*Vn.y-1.),vb=pow(max(v1,v2*.94),18.)*(.35+.65*Vn.z)*dL,cp=pow(1.-abs(2.*Mf.z-1.),12.)*smoothstep(.45,.7,Lf.y+.3*thin)*dM;
  c=mix(c,c*vec3(.5,.58,.74)+vec3(0.,.004,.014),clamp(vb*uVein*1.6,0.,.85));c=mix(c,vec3(.19,.03,.035),clamp(cp*uVein*.7,0.,.8));}
 float crk=clamp(line*.8+conc*.6,0.,1.);c*=mix(vec3(1.),vec3(.5,.36,.33),crk);
 float gr=smoothstep(.45,.95,ao*.85+Lf.w*.45+conc*.35+.35*tl*tl*isC+.2*down)*(.4+.6*uP2.w)*(1.-.6*uWv);c=mix(c,vec3(.034,.029,.023),gr*.78);
 c=mix(vec3(dot(c,vec3(.3,.5,.2))),c,.82);c*=1.-.4*ao;c=mix(c,c*vec3(1.3,.5,.45),raw*.5);
 vec3 dk=vec3(.45+.9*Mf.x);if(isC>.5&&fl<.9){float sd=sn(sp*vec3(31.,.7,31.));dk*=.5+3.5*sd*sd;} if(uWv>0.)dk=vec3(.84+.16*Mf.x);   // dark limbs are hair: strands catch the light; cloth is dyed evenly
 diffuseColor.rgb*=mix(dk,c,max(fl,raw));
 float wet=clamp(uP2.w*(.3+.55*Mf.w+.45*ao+.5*line)+.6*raw+.35*(1.-fl),0.,1.);rgh=clamp(roughness+.3-.55*wet,.13,1.);
 gBead=bead*wet*1.5;gSss=uP2.x*fl*(1.-gr);gBack=gSss*(.25+.75*thin)*c*vec3(1.5,.2,.1);gRim=.5+.5*gSss+uWv;gAo=1.-.7*ao;gSpec=mix(.1+.9*isC,1.,max(fl,raw));gBead*=gSpec;rgh=mix(1.,rgh,gSpec);
}else if(vGl<1.5){
 // ---- eye: sclera, then an iris lying below the cornea (shifted by the view angle), then the cornea's own bulge ----
 vec3 e=normalize(vEy),Vv=normalize(vViewPosition),n0=normalize(vNormal),vt=Vv-n0*dot(n0,Vv);
 float a11=dot(dVx,dVx),a12=dot(dVx,dVy),a22=dot(dVy,dVy),b1=dot(dVx,vt),b2=dot(dVy,vt),dt=a11*a22-a12*a12;vec2 ab=dt>1e-24?vec2(a22*b1-a12*b2,a11*b2-a12*b1)/dt:vec2(0.);
 vec3 vl=-(dEx*ab.x+dEy*ab.y);float vll=dot(vl,vl);vl=vll>1e-16?vl*inversesqrt(vll)*length(vt):vec3(0.);
 float pr=uPup,ir=pr*2.1+.12,a0=acos(clamp(e.z,-1.,1.));
 vec3 e2=normalize(e-vl*(1.-smoothstep(ir*.9,ir+.14,a0))*.17/max(abs(dot(n0,Vv)),.35));float a=acos(clamp(e2.z,-1.,1.));vec2 rd=e2.xy/max(length(e2.xy),1e-5);
 float vz=sn(e*5.+vec3(0.,0.,a0*2.)),v1=1.-abs(2.*vz-1.),v2=1.-abs(2.*sn(e*12.+vz*2.5)-1.),red=smoothstep(.2,1.25,a0)*(.55+.9*abs(e.x));
 vec3 w=mix(vec3(.64,.6,.49),vec3(.46,.12,.08),clamp((pow(v1,7.)+.7*pow(v2,9.))*red,0.,1.));w=mix(w,vec3(.52,.3,.23),.3*smoothstep(.8,1.55,a0));
 w*=mix(1.,.4,smoothstep(1.,1.7,a0));w=mix(w,vec3(.2,.035,.03),.6*smoothstep(.5,.95,ao));w*=1.-.55*smoothstep(.3,.9,ao);
 float fib=sn(vec3(rd*6.,a*9.))*.6+sn(vec3(rd*17.,a*4.+3.))*.4,ui=clamp((a-pr)/max(ir-pr,.01),0.,1.);
 vec3 ic=uIris*(.4+1.2*fib);ic=mix(ic*1.6+uIris*.25,ic,smoothstep(0.,.4,ui));ic*=(1.-.8*smoothstep(.6,1.,ui))*(.75+.5*smoothstep(-.7,.7,dot(rd,vec2(.45,-.9))));ic=mix(ic,vec3(.3,.34,.36),.13);
 vec3 c=mix(ic,w,smoothstep(ir-.02,ir+.045,a));c=mix(vec3(.003),c,smoothstep(pr-.035,pr+.015,a));
 diffuseColor.rgb=c*vColor.rgb;glowOut=c*vColor.rgb*.11;rgh=.06;gAo=1.-.5*ao;
 float rr=length(dVx)/max(length(dEx),1e-7),xc=a0/(ir+.16);if(xc<1.)hg=rr*.42*xc*(1.-xc*xc)/(ir+.16)*vec2(dEx.z,dEy.z)/max(sqrt(max(1.-e.z*e.z,0.)),.03);
}else if(vGl<2.5){diffuseColor.rgb=vec3(.05);glowOut=uGlow*uGI*vColor.rgb*(.92+.08*sin(uT*31.));}
else if(prt>4.5){diffuseColor.rgb*=(.75+.4*sn(vB*9.))*(1.-.3*ao);gAo=1.-.5*ao;}   // painted hard surface
else{
 // ---- tooth, nail, claw: stained root sunk in the gum, ivory middle, worn paler tip ----
 float tb=step(2.5,prt),tl=prt-3.,root=clamp(tb*(1.-smoothstep(0.,.5,tl))*.95+ao*(.12+.7*(1.-tb)),0.,1.),st=sn(sp*vec3(9.,2.5,9.)+3.);
 vec3 c=mix(vec3(1.06,1.03,.97),vec3(.56,.43,.27),smoothstep(.2,.9,root+.35*(st-.5)));c=mix(c,vec3(.15,.035,.03),smoothstep(.82,1.,root));
 c*=.86+.28*sn(sp*vec3(23.,4.,23.));c=mix(c,c*vec3(.86,.93,1.02),tb*smoothstep(.7,1.,tl)*.5);
 diffuseColor.rgb*=c;rgh=mix(.15,.55,root);gSss=.6;gBack=.2*c*vColor.rgb;gAo=1.-.25*ao;gBead=.2*(1.-root);
}`;
// per light: wrapped diffuse that reddens in the terminator, light leaking through thin parts, a second tight highlight for water beads, a faint rim
const FRAG_LIGHT = `float bwr=.5*gSss,bnl=saturate((dot(geometryNormal,directLight.direction)+bwr)/(1.+bwr));vec3 bhv=directLight.direction+geometryViewDir;float bhl=dot(bhv,bhv),bnh=bhl>1e-8?saturate(dot(geometryNormal,bhv)*inversesqrt(bhl)):0.,bfr=1.-saturate(dot(geometryNormal,geometryViewDir));bfr*=bfr;
	reflectedLight.directSpecular+=irradiance*gBead*pow(bnh,240.)*2.5;
	reflectedLight.directDiffuse+=directLight.color*(vec3(dotNL)+(bnl-dotNL)*vec3(1.,.5,.4))*BRDF_Lambert(material.diffuseColor);
	reflectedLight.directDiffuse+=directLight.color*RECIPROCAL_PI*(gBack*pow(saturate(dot(geometryViewDir,-directLight.direction)),2.5)+bnl*bfr*bfr*gRim*.5*mix(material.diffuseColor,vec3(.18),.5));
`;

// ---------- SDF sculpting ----------
// Shapes: ['s',x,y,z,r,k] sphere · ['e',x,y,z,rx,ry,rz,k] ellipsoid · ['c',x1,y1,z1,x2,y2,z2,r1,r2,k] tapered capsule.
// Prefix '-' carves and tints the cavity black, '~' carves and tints it raw red, '_' carves without tint (hollows, grooves). k = blend softness in metres.
function shape(a, x, y, z) {
  const t = a.t;
  if (t === 's') { const X = x - a[1], Y = y - a[2], Z = z - a[3]; return Math.sqrt(X * X + Y * Y + Z * Z) - a[4]; }
  if (t === 'e') { const X = (x - a[1]) / a[4], Y = (y - a[2]) / a[5], Z = (z - a[3]) / a[6], k0 = Math.sqrt(X * X + Y * Y + Z * Z), q = X / a[4], w = Y / a[5], e = Z / a[6], k1 = Math.sqrt(q * q + w * w + e * e); return k1 < 1e-9 ? -Math.min(a[4], a[5], a[6]) : k0 * (k0 - 1) / k1; }
  const ax = a[4] - a[1], ay = a[5] - a[2], az = a[6] - a[3], px = x - a[1], py = y - a[2], pz = z - a[3], h = clamp((px * ax + py * ay + pz * az) / (ax * ax + ay * ay + az * az || 1)), X = px - ax * h, Y = py - ay * h, Z = pz - az * h; return Math.sqrt(X * X + Y * Y + Z * Z) - lerp(a[7], a[8], h);
}
let tintAmt = 0, tintRed = 0;
function field(pr, noise, x, y, z) {
  let d = 1e9; tintAmt = 0; tintRed = 0;
  for (const a of pr) { const k = a.k, X = x - a.cx, Y = y - a.cy, Z = z - a.cz, D2 = X * X + Y * Y + Z * Z;
    // too far away to change anything (a.q allows for the ellipsoid distance being an estimate): skip the exact shape
    if (a.cut) { const lim = Math.max(k - d, a.soft) * a.q + a.rb; if (D2 > lim * lim) continue; } else if (d < 1e8) { const lim = (d + k) * a.q + a.rb; if (lim <= 0 || D2 > lim * lim) continue; }
    const s = shape(a, x, y, z);
    if (!a.cut) { if (d > 1e8) d = s; else { const h = clamp(.5 + .5 * (s - d) / k); d = lerp(s, d, h) - k * h * (1 - h); } }
    else { const m = -s, h = clamp(.5 - .5 * (m - d) / k); const nd = lerp(m, d, h) + k * h * (1 - h); const t = clamp(1 - s / (a.soft)); if (a.cut < 3 && t > tintAmt) { tintAmt = t; tintRed = a.cut === 2 ? 1 : 0; } d = nd; } }
  return noise ? d + noise(x, y, z) : d;
}
function sculpt(list, res, noise) {
  const pr = list.map(a => { const b = a.slice(); let t = a[0]; b.cut = t[0] === '-' ? 1 : t[0] === '~' ? 2 : t[0] === '_' ? 3 : 0; b.t = b.cut ? t[1] : t; b.k = Math.max(b[{ s: 5, e: 7, c: 9 }[b.t]] ?? .05, 1e-4); b.soft = Math.max(b.k * 1.2, .25 * (b.t === 's' ? b[4] : b.t === 'e' ? Math.min(b[4], b[5], b[6]) : Math.min(b[7], b[8])));
    if (b.t === 'c') { b.cx = (b[1] + b[4]) / 2; b.cy = (b[2] + b[5]) / 2; b.cz = (b[3] + b[6]) / 2; b.rb = Math.sqrt((b[4] - b[1]) ** 2 + (b[5] - b[2]) ** 2 + (b[6] - b[3]) ** 2) / 2 + Math.max(b[7], b[8]); b.q = 1; }
    else { b.cx = b[1]; b.cy = b[2]; b.cz = b[3]; b.rb = b.t === 's' ? b[4] : Math.max(b[4], b[5], b[6]); b.q = b.t === 's' ? 1 : (b.rb / Math.min(b[4], b[5], b[6])) ** 2; } return b; });
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const a of pr) if (!a.cut) for (let i = 0; i < 3; i++) { const r = a.t === 's' ? a[4] : a.t === 'e' ? a[4 + i] : 0; if (a.t === 'c') { lo[i] = Math.min(lo[i], a[1 + i] - a[7], a[4 + i] - a[8]); hi[i] = Math.max(hi[i], a[1 + i] + a[7], a[4 + i] + a[8]); } else { lo[i] = Math.min(lo[i], a[1 + i] - r); hi[i] = Math.max(hi[i], a[1 + i] + r); } }
  const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), c = ext / res, n = [0, 0, 0]; for (let i = 0; i < 3; i++) { lo[i] -= c * 2.5; n[i] = Math.ceil((hi[i] + c * 2.5 - lo[i]) / c) + 1; }
  // The field is only worked out near the surface: every second node first, then the 27 nodes round it unless it is clearly far away (those just get its sign).
  const [nx, ny, nz] = n, f = new Float32Array(nx * ny * nz), st = new Uint8Array(nx * ny * nz), sy = nx, sz = nx * ny, tinted = pr.some(a => a.cut === 1 || a.cut === 2); let nm = 0;
  for (let k = 1; k < nz; k += 2) for (let j = 1; j < ny; j += 2) for (let i = 1; i < nx; i += 2) { const b = i + j * sy + k * sz, x = lo[0] + i * c, y = lo[1] + j * c, z = lo[2] + k * c, nv = noise ? noise(x, y, z) : 0; f[b] = field(pr, null, x, y, z) + nv; st[b] = 2; if (nv > nm) nm = nv; else if (-nv > nm) nm = -nv; }
  const mg = c * 3.5 + nm * 2.5;
  for (let k = 1; k < nz; k += 2) for (let j = 1; j < ny; j += 2) for (let i = 1; i < nx; i += 2) { const d = f[i + j * sy + k * sz], far = Math.abs(d) > mg;
    for (let w = k - 1; w <= k + 1 && w < nz; w++) for (let v = j - 1; v <= j + 1 && v < ny; v++) for (let u = i - 1; u <= i + 1 && u < nx; u++) { const q = u + v * sy + w * sz; if (st[q] === 2) continue; if (far) { if (!st[q]) { f[q] = d; st[q] = 1; } } else { f[q] = field(pr, noise, lo[0] + u * c, lo[1] + v * c, lo[2] + w * c); st[q] = 2; } } }
  const id = new Int32Array(nx * ny * nz).fill(-1), P = [], N = [], C = [], I = [], off = [0, 1, sy, sy + 1, sz, sz + 1, sz + sy, sz + sy + 1];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const b = i + j * sy + k * sz; let m = 0; for (let q = 0; q < 8; q++) if (f[b + off[q]] < 0) m |= 1 << q; if (m === 0 || m === 255) continue;
    let x = 0, y = 0, z = 0, cnt = 0; for (const [p, q] of E) { const A = f[b + off[p]], B = f[b + off[q]]; if (A < 0 === B < 0) continue; const t = A / (A - B); x += lerp(p & 1, q & 1, t); y += lerp(p >> 1 & 1, q >> 1 & 1, t); z += lerp(p >> 2, q >> 2, t); cnt++; }
    x = lo[0] + (i + x / cnt) * c; y = lo[1] + (j + y / cnt) * c; z = lo[2] + (k + z / cnt) * c; id[b] = P.length / 3; P.push(x, y, z);
    const f0 = f[b], f1 = f[b + 1], f2 = f[b + sy], f3 = f[b + sy + 1], f4 = f[b + sz], f5 = f[b + sz + 1], f6 = f[b + sz + sy], f7 = f[b + sz + sy + 1]; let gx = f1 - f0 + f3 - f2 + f5 - f4 + f7 - f6, gy = f2 - f0 + f3 - f1 + f6 - f4 + f7 - f5, gz = f4 - f0 + f5 - f1 + f6 - f2 + f7 - f3; const l = Math.hypot(gx, gy, gz) || 1; N.push(gx / l, gy / l, gz / l);
    if (tinted) field(pr, noise, x, y, z); const t = tinted ? tintAmt : 0; C.push(lerp(1, tintRed ? .42 : .012, t), lerp(1, tintRed ? .035 : .01, t), lerp(1, tintRed ? .04 : .01, t)); }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const b = i + j * sy + k * sz, s = f[b] < 0; for (let d = 0; d < 3; d++) { const st = [1, sy, sz][d]; if (s === f[b + st] < 0) continue; const u = [sy, sz, 1][d], v = [sz, 1, sy][d], q = [id[b], id[b - u], id[b - u - v], id[b - v]]; if (q.some(w => w < 0)) continue; if (s) I.push(q[0], q[1], q[2], q[0], q[2], q[3]); else I.push(q[0], q[2], q[1], q[0], q[3], q[2]); } }
  return { P, N, C, I };
}

// ---------- template: one per creature design, shared by every instance ----------
export class Tpl {
  constructor(seed = 1) { this.items = []; this.nb = 0; this.binds = []; this.soft = []; this.P = []; this.N = []; this.C = []; this.E = []; this.Gl = []; this.O = []; this.pz = 0; this.pw = 0; this.bo = []; this.faces = []; this.SI = []; this.SW = []; this.I = []; this.r = rng(seed); this.headR = .2; this.head = -1; this.H = 2; }
  vert(x, y, z, nx, ny, nz, r, g, b, gl, e, i0, i1, w1) { this.P.push(x, y, z); this.N.push(nx, ny, nz); this.C.push(r, g, b); this.Gl.push(gl); this.O.push(0, 0, this.pz, this.pw); e = e || this.bo[i0]; this.E.push(e ? e[0] : 0, e ? e[1] : 0, e ? e[2] : 1); this.SI.push(i0, i1, 0, 0); this.SW.push(1 - w1, w1, 0, 0); }
  // Rigid bone. parent: bone index or -1 (root). at: absolute bind position [x,y,z] (y up, +z forward, metres).
  // opts: {rx,ry,rz base rotation · look:0..1 follows target · maxYaw,maxPitch · sway:amp · swayF:hz · twitch:0..1 · tag}
  bone(parent, at, opts = {}) { const i = this.nb++; this.binds.push(at); this.items.push({ k: 'b', i, parent, off: parent >= 0 ? at.map((v, n) => v - this.binds[parent][n]) : at.slice(), o: opts, ph: this.r() * 9 }); return i; }
  // Smooth sculpted flesh in absolute bind space. bones: index or array (vertices follow the two nearest). res: grid cells along the longest side (24..64).
  blob(bones, shapes, { res = 40, noise = null, tint = null } = {}) {
    const g = sculpt(shapes, res, noise), o = this.P.length / 3, soft = this.soft, bs = Array.isArray(bones) ? bones : [bones]; col.set(tint ?? 0xffffff);
    for (let v = 0; v < g.P.length; v += 3) { const x = g.P[v], y = g.P[v + 1], z = g.P[v + 2]; let a = bs[0], b = bs[0], w = 0;
      if (bs.length > 1) { let d1 = 1e9, d2 = 1e9; for (const q of bs) { const B = this.binds[q], d = Math.hypot(x - B[0], y - B[1], z - B[2]); if (d < d1) { d2 = d1; b = a; d1 = d; a = q; } else if (d < d2) { d2 = d; b = q; } } w = d1 ** 3 / (d1 ** 3 + d2 ** 3 || 1); }
      soft.push(this.P.length / 3); this.vert(x, y, z, g.N[v], g.N[v + 1], g.N[v + 2], g.C[v] * col.r, g.C[v + 1] * col.g, g.C[v + 2] * col.b, 0, null, a, b, w); }
    for (const i of g.I) this.I.push(o + i);
  }
  // Static tube through absolute bind points, glued to one bone: fingers, horns, antlers, ribs, toes.
  tube(bone, pts, r0, r1, { sides = 6, tint = 0xffffff, gl = 0, seg = 0, profile = null } = {}) {
    const p = pts.map(a => V(...a)), c = p.length > 2 ? new THREE.CatmullRomCurve3(p) : new THREE.LineCurve3(p[0], p[1]), n = seg || (p.length > 2 ? p.length * 2 : 1), o = this.P.length / 3, X = V(), Z = V(), T = V(), Q = V(); col.set(tint); X.set(1, .13, .07);
    for (let i = 0; i <= n; i++) { const t = i / n; c.getPoint(t, Q); c.getTangent(t, T); X.addScaledVector(T, -X.dot(T)); if (X.lengthSq() < 1e-4) X.set(0, .3, 1).addScaledVector(T, -T.z); X.normalize(); Z.crossVectors(X, T); const r = Math.max(profile ? profile(t) : lerp(r0, r1, t), .0005); this.pz = 3 + t; this.pw = r; for (let s = 0; s < sides; s++) { const a = s / sides * 6.2832, cs = Math.cos(a), sn = Math.sin(a), nx = X.x * cs + Z.x * sn, ny = X.y * cs + Z.y * sn, nz = X.z * cs + Z.z * sn; this.vert(Q.x + nx * r, Q.y + ny * r, Q.z + nz * r, nx, ny, nz, col.r, col.g, col.b, gl, null, bone, bone, 0); } }
    for (let i = 0; i < n; i++) for (let s = 0; s < sides; s++) { const a = o + i * sides + s, b = o + i * sides + (s + 1) % sides; this.I.push(a, b, a + sides, b, b + sides, a + sides); }
    const cap = (i, q, d) => { const e = this.P.length / 3; this.pz = 3 + q; this.pw = Math.abs(d); c.getTangent(q, T); c.getPoint(q, Q); this.vert(Q.x + T.x * d, Q.y + T.y * d, Q.z + T.z * d, T.x * Math.sign(d), T.y * Math.sign(d), T.z * Math.sign(d), col.r, col.g, col.b, gl, null, bone, bone, 0); for (let s = 0; s < sides; s++) { const a = o + i * sides + s, b = o + i * sides + (s + 1) % sides; d > 0 ? this.I.push(a, b, e) : this.I.push(b, a, e); } }; cap(n, 1, r1 * .6 + .0005); cap(0, 0, -r0 * .4 - .0005); this.pz = this.pw = 0;
  }
  // Tooth / claw / spike: cone from base point along dir.
  spike(bone, at, dir, len, r, tint = 0xb8a98a) { const d = V(...dir).normalize().multiplyScalar(len); this.tube(bone, [at, [at[0] + d.x, at[1] + d.y, at[2] + d.z]], r, r * .05, { sides: 5, tint, gl: 3 }); }
  // Eyeball that always tracks the target. style 'eye' (wet, veined, pupil) or 'glow' (light source). fixed:true keeps it staring straight.
  eye(parent, at, r, { style = 'eye', tint = 0xffffff, fixed = false, jitter = .4 } = {}) {
    const b = this.bone(parent, at, { eye: !fixed, jitter }), g = new THREE.SphereGeometry(1, style === 'glow' ? 12 : 20, style === 'glow' ? 8 : 14), p = g.attributes.position, o = this.P.length / 3; col.set(tint);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); this.vert(at[0] + x * r, at[1] + y * r, at[2] + z * r, x, y, z, col.r, col.g, col.b, style === 'glow' ? 2 : 1, [x, y, z], b, b, 0); } for (let i = 0; i < g.index.count; i++) this.I.push(o + g.index.getX(i)); return b;
  }
  // Any THREE geometry glued to a bone (hard surfaces: car panels, lamp heads). m: Matrix4 in bind space. gl 3 = painted/hard, 2 = glowing, 0 = flesh.
  geo(bone, g, m, tint = 0xffffff, gl = 3) { const p = g.attributes.position, n = g.attributes.normal, nm = new THREE.Matrix3().getNormalMatrix(m), v = V(), o = this.P.length / 3; col.set(tint); this.pz = 5; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); const { x, y, z } = v; v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); this.vert(x, y, z, v.x, v.y, v.z, col.r, col.g, col.b, gl, null, bone, bone, 0); } if (g.index) for (let i = 0; i < g.index.count; i++) this.I.push(o + g.index.getX(i)); else for (let i = 0; i < p.count; i++) this.I.push(o + i); this.pz = 0; }
  // Flexible limb of n points and total length len. Returns the chain record; chain.ids[i] are bone indices you can glue tubes/spikes/blobs to (bind position this.binds[id], +y runs toward the tip).
  // mode 'leg'  : {rest:[x,y,z] foot rest rel. to root, pole:[x,y,z] knee direction, bend:'joint'|'curve', stride, lift, stepT, group:0|1} plants feet and steps
  // mode 'arm'  : {hand:[x,y,z] rel. to root, pole, bend, reach:true follows target by beast.reach, swing:metres}
  // mode 'wave' : {dir:[x,y,z] rel. to root, amp, freq, curl, drag} hanging hair, tentacles, tongues
  // mode 'free' : you fill beast.chain(c).pts yourself every frame (world space)
  // muscle: 0..1.5 anatomy strength (default 1 for jointed arms/legs, .45 for curved and free limbs, 0 for hair-thin ones; 0 = plain round pipe)
  // r: t=>radius (0 root, 1 tip). b: parent bone. at: absolute bind anchor.
  chain(b, at, n, len, r, opts = {}) {
    const c = { k: 'c', b, off: at.map((v, i) => v - this.binds[b][i]), n, len, o: { mode: 'wave', sides: 7, tint: 0xffffff, ...opts }, ids: [], idx: this.items.filter(i => i.k === 'c').length, ph: this.r() * 20 }, seg = len / (n - 1), bx = 40 + c.idx * 1.7, sub = opts.sub ?? 2, sides = c.o.sides, o = this.P.length / 3; col.set(c.o.tint);
    const eo = c.eo = [(c.idx % 11) * 2.9 - bx, 0, 1]; for (let i = 0; i < n; i++) { c.ids.push(this.nb++); this.binds.push([bx, i * seg, 0]); this.bo[c.ids[i]] = eo; }
    // Anatomy instead of a plain pipe. Jointed arms and legs get a bony knee/elbow on the pole side, a muscle belly above it, a calf/forearm belly behind, a tendon narrowing and wrist bones;
    // curved and free limbs get an uneven oval section. opts.muscle scales it (0 = round, as before); hair-thin chains stay round.
    const O = c.o, jointed = (O.mode === 'leg' || O.mode === 'arm') && O.bend !== 'curve', mus = O.muscle ?? (r(0) / len < .012 ? 0 : jointed ? 1 : .45), ts = O.split ?? .5, pl = O.pole ?? [0, 0, 1], ak = Math.atan2(-pl[2], pl[0]), ph = c.ph, bp = x => Math.exp(-x * x);
    const RR = (t, a) => { let m = 1; if (mus) { if (jointed) { const f = .5 + .5 * Math.cos(a - ak), l2 = 1 - ts; m += mus * (.2 * bp((t - .42 * ts) / (.27 * ts)) * (.3 + .7 * f) + .26 * bp((t - ts - .25 * l2) / (.2 * l2)) * (1 - .75 * f) + .3 * bp((t - ts) / .032) * (.4 + .6 * f) + .18 * bp((t - .965) / .035) * (.5 + .5 * Math.cos(2 * (a - ak))) - .12 * bp((t - ts - .72 * l2) / (.15 * l2)) - .06 * bp((t - .12 * ts) / (.1 * ts)) + .07 * Math.cos(2 * (a - ak) + t * 2)); }
      else m += mus * (.16 * Math.sin(t * 11 + ph) * Math.cos(a + t * 3 + ph) + .14 * Math.cos(2 * a + t * 5 + ph * 2)); } return Math.max(r(t) * m, .0008); };
    const R = (n - 1) * sub, rad = new Float32Array((R + 1) * sides), da = 12.5664 / sides; for (let i = 0; i <= R; i++) for (let s = 0; s < sides; s++) rad[i * sides + s] = RR(i / R, s / sides * 6.2832);
    for (let i = 0; i <= R; i++) { const t = i / R, q = t * (n - 1), i0 = Math.min(Math.floor(q), n - 2), w = q - i0, y = t * len, iu = Math.min(i + 1, R), id = Math.max(i - 1, 0); this.pz = 1 + t;
      for (let s = 0; s < sides; s++) { const a = s / sides * 6.2832, x = Math.cos(a), z = Math.sin(a), rr = rad[i * sides + s], ra = (rad[i * sides + (s + 1) % sides] - rad[i * sides + (s + sides - 1) % sides]) / da, ry = (rad[iu * sides + s] - rad[id * sides + s]) / ((iu - id) * len / R); let nx = rr * x + ra * z, ny = -rr * ry, nz = rr * z - ra * x; const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; this.pw = rr; this.vert(bx + x * rr, y, z * rr, nx / l, ny / l, nz / l, col.r, col.g, col.b, c.o.gl || 0, null, c.ids[i0], c.ids[i0 + 1], w); } }
    const rc = s => rad[R * sides + s]; this.pz = 2;
    for (let i = 0; i < R; i++) for (let s = 0; s < sides; s++) { const a = o + i * sides + s, d = o + i * sides + (s + 1) % sides; this.I.push(a, a + sides, d, d, a + sides, d + sides); }
    const r0c = Math.max(r(0), .0008), e = this.P.length / 3, last = c.ids[n - 1]; this.pw = r(1); this.vert(bx, len + r(1) * .7, 0, 0, 1, 0, col.r, col.g, col.b, c.o.gl || 0, null, last, last, 0); for (let s = 0; s < sides; s++) this.I.push(o + R * sides + s, e, o + R * sides + (s + 1) % sides); this.pz = 1; this.pw = r0c;
    // rounded root, so the joint never shows a hole
    const r0 = Math.max(r(0), .0008), k0 = this.P.length / 3, f0 = c.ids[0]; for (let s = 0; s < sides; s++) { const a = s / sides * 6.2832, x = Math.cos(a), z = Math.sin(a); this.vert(bx + x * r0 * .8, -r0 * .7, z * r0 * .8, x * .7, -.7, z * .7, col.r, col.g, col.b, c.o.gl || 0, null, f0, f0, 0); } this.vert(bx, -r0 * 1.15, 0, 0, -1, 0, col.r, col.g, col.b, c.o.gl || 0, null, f0, f0, 0);
    for (let s = 0; s < sides; s++) { const d = (s + 1) % sides; this.I.push(o + s, o + d, k0 + s, o + d, k0 + d, k0 + s, k0 + s, k0 + d, k0 + sides); }
    this.pz = this.pw = 0; this.items.push(c); return c;
  }
  // Long fingers / claws on the end of a chain.
  hand(c, { n = 4, len = .25, r = .015, spread = .5, tint, nails = true, curl = .35 } = {}) { const id = c.ids[c.n - 1], [x, y] = this.binds[id]; for (let i = 0; i < n; i++) { const a = (n > 1 ? i / (n - 1) - .5 : 0) * 2 * spread, l = len * (1 - .25 * Math.abs(a)), sx = Math.sin(a), cy = Math.cos(a); this.tube(id, [[x + sx * l * .1, y, 0], [x + sx * l * .45, y + cy * l * .45, curl * l * .22], [x + sx * l * .85, y + cy * l * .8, curl * l * .1], [x + sx * l, y + cy * l, -curl * l * .25]], r, r * .6, { sides: 5, tint: tint ?? c.o.tint, seg: 6, profile: t => r * (1 - .38 * t + .3 * Math.exp(-((t - .34) ** 2) * 170) + .26 * Math.exp(-((t - .67) ** 2) * 190) + .16 * Math.exp(-t * t * 40)) }); if (nails) this.spike(id, [x + sx * l * .98, y + cy * l * .98, -curl * l * .23], [sx, cy, -curl * .8], len * .22, r * .7, 0x1c1713); } }
  // Shared shaped head. Creates a 'look' bone, records it as the creature's head (used by the death camera) and returns its index. Face points +z.
  // type: hollow | grin | split | sucker | blank | weep · opts: {res, sx, tint, tooth, noEyes, main, bone, extra:[shapes in head radii], skull:false for the plain egg}
  face(type, parent, at, R, opts = {}) {
    const b = this.bone(parent, at, { look: .8, maxYaw: 1.5, maxPitch: .9, ...opts.bone }); if (this.head < 0 || opts.main) { this.head = b; this.headR = R; }
    const [X, Y, Z] = at, S = (t, x, y, z, a, c, d, k) => [t, X + x * R, Y + y * R, Z + z * R, a * R, c * R, d * R, k * R], res = opts.res ?? 44; let s, sx = opts.sx ?? 1; this.faces.push([X, Y, Z, R]);
    const Cp = (t, x1, y1, z1, x2, y2, z2, r1, r2, k) => [t, X + x1 * R, Y + y1 * R, Z + z1 * R, X + x2 * R, Y + y2 * R, Z + z2 * R, r1 * R, r2 * R, k * R], two = f => [f(1), f(-1)];
    const base = [S('e', 0, .22, -.08, .8 * sx, .86, .9, .1), S('e', 0, -.45, .12, .52 * sx, .62, .62, .3)];
    // the skull under the skin: cheekbones, temple hollows, jaw corners, chin, brow; then orbital rims, nose-to-mouth folds and lips where the type has them (opts.skull:false = the old smooth egg, which is also what heads coarser than res 22 get: they cannot show it)
    if (opts.skull ?? res >= 22) { base.push(...two(q => S('e', q * .5 * sx, -.1, .42, .2, .13, .24, .14)), ...two(q => S('_e', q * .8 * sx, .28, .3, .14, .26, .3, .16)), ...two(q => S('e', q * .42 * sx, -.62, 0, .12, .18, .2, .16)), S('e', 0, -.98, .44, .2, .13, .15, .14));
      if (type !== 'hollow') base.push(Cp('c', -.34 * sx, .38, .7, .34 * sx, .38, .7, .12, .12, .12));
      const rim = { hollow: [.31, .06, .74, .27, .32], grin: [.3, .2, .76, .16, .15], weep: [.31, .1, .74, .28, .23] }[type], lip = { weep: [-.55, -.78, .7, .2], blank: [-.46, -.66, .74, .23] }[type]; if (rim) base.push(...two(q => S('e', q * rim[0], rim[1], rim[2], rim[3], rim[4], .13, .08)));
      if (type === 'hollow' || type === 'blank' && !opts.extra) base.push(...two(q => Cp('_c', q * .17, -.2, .86, q * .37, -.56, .68, .06, .05, .1)));
      if (lip && !opts.extra) base.push(Cp('c', -lip[3], lip[0], lip[2], lip[3], lip[0], lip[2], .055, .055, .07), Cp('c', -lip[3] * .9, lip[1], lip[2] - .03, lip[3] * .9, lip[1], lip[2] - .03, .06, .06, .07)); }
    const tooth = (x, y, z, dx, dy, dz, l, r) => this.spike(b, [X + x * R, Y + y * R, Z + z * R], [dx, dy, dz], l * R, r * R, opts.tooth ?? 0xa89878);
    if (type === 'hollow') { s = [...base, S('e', 0, .3, .7, .6, .12, .16, .15), S('e', .42, -.12, .52, .2, .14, .2, .16), S('e', -.42, -.12, .52, .2, .14, .2, .16), S('-e', .31, .06, .84, .2, .25, .3, .07), S('-e', -.31, .06, .84, .2, .25, .3, .07), S('-e', 0, -.22, .86, .08, .12, .14, .05), S('-e', 0, -.68, .66, .24, .4, .4, .08)]; }
    else if (type === 'grin') { s = [...base, S('e', 0, -.02, .8, .1, .2, .14, .12), S('-e', .3, .2, .84, .1, .1, .22, .05), S('-e', -.3, .2, .84, .1, .1, .22, .05)]; for (let i = -6; i <= 6; i++) { const a = i / 6; s.push(S('~e', a * .58, -.5 + a * a * .42, .68 - a * a * .32, .1, .15, .24, .03)); } for (let i = -7; i <= 7; i++) { const a = i / 7, x = a * .56, y = -.5 + a * a * .42, z = .74 - a * a * .36; tooth(x, y + .15, z, 0, -1, .1, .17, .05); tooth(x + .03, y - .15, z - .02, 0, 1, .1, .16, .045); } if (!opts.noEyes) { this.eye(b, [X + .3 * R, Y + .2 * R, Z + .7 * R], R * .07, { style: 'glow', tint: 0xffffff }); this.eye(b, [X - .3 * R, Y + .2 * R, Z + .7 * R], R * .07, { style: 'glow' }); } }
    else if (type === 'split') { s = [...base, S('~e', 0, -.05, .75, .26, .92, .62, .06)]; for (let i = 0; i < 11; i++) for (const q of [-1, 1]) { const a = i / 10 * 2 - 1, y = -.05 + a * .78, w = .25 * Math.sqrt(1 - a * a * .8); tooth(q * w, y, .72 - a * a * .22 - (a < 0 ? .06 : 0), -q, -a * .2, .25, .26, .045); } }
    else if (type === 'sucker') { s = [...base, S('e', 0, -.2, .7, .42, .42, .3, .2), S('~e', 0, -.2, .95, .3, .3, .5, .06)]; for (let k = 0; k < 2; k++) for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283 + k * .26, r = .29 - k * .07; tooth(Math.cos(a) * r, -.2 + Math.sin(a) * r, .93 - k * .16, -Math.cos(a), -Math.sin(a), .35, .15, .035); } }
    else if (type === 'weep') { s = [...base, S('e', 0, -.02, .8, .11, .2, .14, .12), S('-c', .3, .12, .8, .34, -.9, .62, .05)]; s = [...base, S('e', 0, 0, .8, .11, .2, .14, .12), S('-e', .31, .1, .82, .22, .17, .26, .06), S('-e', -.31, .1, .82, .22, .17, .26, .06), S('-e', .33, -.35, .74, .045, .42, .12, .03), S('-e', -.33, -.35, .74, .045, .42, .12, .03), S('-e', 0, -.66, .7, .28, .1, .22, .05)]; }
    else s = [...base, S('e', 0, 0, .78, .12, .24, .14, .2), S('-e', .3, .1, .96, .2, .13, .14, .2), S('-e', -.3, .1, .96, .2, .13, .14, .2), S('-e', 0, -.55, .82, .3, .05, .1, .1)];
    if (opts.extra) s.push(...opts.extra.map(a => { const q = a.slice(), m = { s: 1, e: 1, c: 2 }[a[0].replace(/[-~]/, '')]; for (let i = 1; i < q.length; i++) q[i] *= R; q[1] += X; q[2] += Y; q[3] += Z; if (m === 2) { q[4] += X; q[5] += Y; q[6] += Z; } return q; }));
    this.blob(b, s, { res, tint: opts.tint }); return b;
  }
  // Every triangle must face the way its vertex normals point.
  orient() { const { P, N, I } = this; for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]; if ((uy * vz - uz * vy) * (N[a] + N[b] + N[c]) + (uz * vx - ux * vz) * (N[a + 1] + N[b + 1] + N[c + 1]) + (ux * vy - uy * vx) * (N[a + 2] + N[b + 2] + N[c + 2]) < 0) { const q = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = q; } } }
  // Lighter index list for far away: merges nearby vertices of the sculpted parts, keeps limbs as they are.
  reduce() { const { P, SI, I } = this, n = P.length / 3, map = new Int32Array(n), cell = new Map(), soft = new Set(this.soft); let lo = 1e9, hi = -1e9; for (const i of this.soft) for (let k = 0; k < 3; k++) { lo = Math.min(lo, P[i * 3 + k]); hi = Math.max(hi, P[i * 3 + k]); } const s = Math.max(this.soft.length ? (hi - lo) / 62 : 1, .012), f = v => Math.round(v / s) + 500; for (let i = 0; i < n; i++) { if (!soft.has(i)) { map[i] = i; continue; } const k = ((f(P[i * 3]) * 1009 + f(P[i * 3 + 1])) * 1013 + f(P[i * 3 + 2])) * 160 + SI[i * 4]; const r = cell.get(k); if (r === undefined) { cell.set(k, i); map[i] = i; } else map[i] = r; } const out = []; for (let t = 0; t < I.length; t += 3) { const a = map[I[t]], b = map[I[t + 1]], c = map[I[t + 2]]; if (a !== b && b !== c && a !== c) out.push(a, b, c); } return out; }
  // Baked per vertex, read by the skin shader as aO: x = occlusion (how buried the point is), y = curvature (+ crease, - bulge), z = part (0 sculpted, 1..2 limb root→tip, 3..4 tube, 5 hard), w = thinness.
  bake() {
    const { P, N, I, O, Gl } = this, n = P.length / 3; while (O.length < n * 4) O.push(0, 0, 0, 0);
    const cv = new Float32Array(n), cs = new Float32Array(n), ao = new Float32Array(n), cnt = new Float32Array(n), el = new Float32Array(n), sx = new Float32Array(n * 3), tmp = new Float32Array(n);
    for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = I[t + e], b = I[t + (e + 1) % 3], a3 = a * 3, b3 = b * 3, d = Math.sqrt((P[a3] - P[b3]) ** 2 + (P[a3 + 1] - P[b3 + 1]) ** 2 + (P[a3 + 2] - P[b3 + 2]) ** 2); sx[a3] += P[b3]; sx[a3 + 1] += P[b3 + 1]; sx[a3 + 2] += P[b3 + 2]; sx[b3] += P[a3]; sx[b3 + 1] += P[a3 + 1]; sx[b3 + 2] += P[a3 + 2]; cnt[a]++; cnt[b]++; el[a] += d; el[b] += d; }
    for (let i = 0; i < n; i++) if (cnt[i]) { const k = 1 / cnt[i], i3 = i * 3; cv[i] = ((sx[i3] * k - P[i3]) * N[i3] + (sx[i3 + 1] * k - P[i3 + 1]) * N[i3 + 1] + (sx[i3 + 2] * k - P[i3 + 2]) * N[i3 + 2]) / (el[i] * k || 1); }
    const smooth = (v, it) => { for (let q = 0; q < it; q++) { tmp.fill(0); for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t + 1], c = I[t + 2]; tmp[a] += v[b] + v[c]; tmp[b] += v[a] + v[c]; tmp[c] += v[a] + v[b]; } for (let i = 0; i < n; i++) if (cnt[i]) v[i] = .35 * v[i] + .65 * tmp[i] / cnt[i]; } };
    smooth(cv, 2); cs.set(cv); smooth(cs, 2);
    // occlusion: mark the cells the surface passes through, then look outward from every vertex for something in the way. One coarse grid for the body, a fine one round each face.
    const SI = this.SI, bo = this.bo, body = i => { const z = O[i * 4 + 2]; return (z < .5 || z > 2.5) && !bo[SI[i * 4]]; }, grid = (x0, y0, z0, x1, y1, z1, res) => { const c = Math.max(x1 - x0, y1 - y0, z1 - z0, 1e-4) / res, nx = Math.ceil((x1 - x0) / c) + 1, ny = Math.ceil((y1 - y0) / c) + 1, nz = Math.ceil((z1 - z0) / c) + 1; return { x0, y0, z0, x1: x0 + c * (nx - 1), y1: y0 + c * (ny - 1), z1: z0 + c * (nz - 1), c, nx, ny, nz, g: new Uint8Array(nx * ny * nz) }; };
    let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], any = false; for (let i = 0; i < n; i++) if (body(i)) { any = true; for (let k = 0; k < 3; k++) { const v = P[i * 3 + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } }
    if (any) {
      const gs = [grid(lo[0], lo[1], lo[2], hi[0], hi[1], hi[2], 56), ...this.faces.slice(0, 8).map(([x, y, z, R]) => grid(x - 1.5 * R, y - 1.8 * R, z - 1.5 * R, x + 1.5 * R, y + 1.4 * R, z + 1.5 * R, 44))];
      const ng = gs.length, mark = (x, y, z) => { for (let q = 0; q < ng; q++) { const G = gs[q]; if (x < G.x0 || y < G.y0 || z < G.z0 || x > G.x1 || y > G.y1 || z > G.z1) continue; G.g[((x - G.x0) / G.c | 0) + (((y - G.y0) / G.c | 0) + ((z - G.z0) / G.c | 0) * G.ny) * G.nx] = 1; } };
      for (let i = 0; i < n; i++) if (body(i)) mark(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
      for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3; if (body(I[t])) mark((P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3); }
      const D = [2.2, 3.6, 5.5, 8.5], W = [1, .8, .55, .35], probe = (G, x, y, z, dx, dy, dz) => { const g = G.g, nx = G.nx, ny = G.ny, nz = G.nz; for (let q = 0; q < 4; q++) { const s = D[q], fx = x + dx * s, fy = y + dy * s, fz = z + dz * s; if (fx < 0 || fy < 0 || fz < 0 || fx >= nx || fy >= ny || fz >= nz) return 0; if (g[(fx | 0) + ((fy | 0) + (fz | 0) * ny) * nx]) return W[q]; } return 0; };
      for (let i = 0; i < n; i++) { if (!body(i)) continue; const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2]; let tx, ty, tz; if (Math.abs(ny) < .9) { tx = nz; ty = 0; tz = -nx; } else { tx = 0; ty = -nz; tz = ny; } const l = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1; tx /= l; ty /= l; tz /= l; const ux = ny * tz - nz * ty, uy = nz * tx - nx * tz, uz = nx * ty - ny * tx; let best = 0;
        for (let g = 0; g < ng; g++) { const G = gs[g]; if (g && (x < G.x0 || y < G.y0 || z < G.z0 || x > G.x1 || y > G.y1 || z > G.z1)) continue; const fx = (x - G.x0) / G.c, fy = (y - G.y0) / G.c, fz = (z - G.z0) / G.c; let s = probe(G, fx, fy, fz, nx, ny, nz); for (let q = 0; q < 4; q++) { const k = q < 2 ? .62 : -.62, ax = q & 1 ? tx : ux, ay = q & 1 ? ty : uy, az = q & 1 ? tz : uz; s += probe(G, fx, fy, fz, nx * .78 + ax * k, ny * .78 + ay * k, nz * .78 + az * k); } s *= g ? .3 : .24; if (s > best) best = s; }
        ao[i] = best; }
      smooth(ao, 1);
    }
    // teeth and claws made vertex by vertex: every small hard piece gets a root→tip coordinate like a tube (its tip is the point farthest from its middle)
    const par = new Int32Array(n), find = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }, hard = i => Gl[i] > 2.5 && O[i * 4 + 2] < .5; for (let i = 0; i < n; i++) par[i] = i;
    for (let t = 0; t < I.length; t += 3) if (hard(I[t])) { const a = find(I[t]), b = find(I[t + 1]), c = find(I[t + 2]); par[b] = a; par[c] = a; }
    const cm = new Map(); for (let i = 0; i < n; i++) if (hard(i)) { const k = find(i); let m = cm.get(k); if (!m) cm.set(k, m = []); m.push(i); }
    for (const m of cm.values()) { if (m.length < 4 || m.length > 40) continue; let cx = 0, cy = 0, cz = 0, tip = m[0], bd = -1; for (const i of m) { cx += P[i * 3]; cy += P[i * 3 + 1]; cz += P[i * 3 + 2]; } cx /= m.length; cy /= m.length; cz /= m.length;
      for (const i of m) { const d = Math.hypot(P[i * 3] - cx, P[i * 3 + 1] - cy, P[i * 3 + 2] - cz); if (d > bd) { bd = d; tip = i; } } const k = m.length / (m.length - 1), ax = (P[tip * 3] - cx) * k, ay = (P[tip * 3 + 1] - cy) * k, az = (P[tip * 3 + 2] - cz) * k, L2 = ax * ax + ay * ay + az * az || 1;
      for (const i of m) O[i * 4 + 2] = 3 + clamp(1 + ((P[i * 3] - P[tip * 3]) * ax + (P[i * 3 + 1] - P[tip * 3 + 1]) * ay + (P[i * 3 + 2] - P[tip * 3 + 2]) * az) / L2); }
    const H = this.H || 2;
    for (let i = 0; i < n; i++) { const z = O[i * 4 + 2], limb = z > .5 && z < 4.5; O[i * 4] = z > .5 && z < 2.5 ? clamp(.55 * (1 - (z - 1) / .07)) : clamp(ao[i] * 1.5); O[i * 4 + 1] = limb ? clamp((cv[i] - cs[i]) * 9, -1, 1) : clamp(cv[i] * 5, -1, 1); O[i * 4 + 3] = limb ? clamp(1.25 - O[i * 4 + 3] / (.018 * H)) : clamp(-cs[i] * 7 - .2) * (1 - clamp(ao[i] * 1.5)); }
  }
  finish(material) { this.orient(); this.bake(); const low = this.reduce(); const g = new THREE.BufferGeometry(), F = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); F('position', this.P, 3); F('normal', this.N, 3); F('color', this.C, 3); F('aE', this.E, 3); F('aG', this.Gl, 1); F('aO', this.O, 4); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.SI, 4)); F('skinWeight', this.SW, 4); g.setIndex(this.I); this.geom = g; const l = this.low = new THREE.BufferGeometry(); for (const n in g.attributes) l.setAttribute(n, g.attributes[n]); l.setIndex(low); this.mat = material; this.inv = this.binds.map(b => new THREE.Matrix4().makeTranslation(-b[0], -b[1], -b[2])); this.tris = this.I.length / 3; this.P = this.N = this.C = this.E = this.Gl = this.O = this.SI = this.SW = this.I = null; return this; }
}

// ---------- live instance ----------
const tipV = V(), Y = V(0, 1, 0), a = V(), b = V(), c = V(), d = V(), e = V(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), qi = new THREE.Quaternion(), eu = new THREE.Euler(), m4 = new THREE.Matrix4(), X = V(), Z = V(), T = V();
export class Beast {
  constructor(tpl, def) {
    this.tpl = tpl; this.def = def; this.pos = V(); this.yaw = 0; this.up = V(0, 1, 0); // up = surface normal (wall crawlers set it sideways)
    this.pitch = 0; this.roll = 0; this.hOff = 0; this.quat = new THREE.Quaternion(); this.vel = V(); this.target = V(); this.reach = 0; this.scale = 1; this.t = Math.random() * 50; this.mem = {}; this.visible = true; this.timeScale = 1;
    this.bones = []; for (let i = 0; i < tpl.nb; i++) { const o = new THREE.Bone(); o.matrixAutoUpdate = false; o.matrixWorldAutoUpdate = false; this.bones.push(o); }
    this.skel = new THREE.Skeleton(this.bones, tpl.inv); this.mesh = new THREE.SkinnedMesh(tpl.geom, tpl.mat); this.mesh.bind(this.skel, new THREE.Matrix4()); this.mesh.boundingSphere = new THREE.Sphere(V(), 1); this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.userData.beast = this;
    this.bp = []; this.bq = []; this.st = []; for (let i = 0; i < tpl.nb; i++) { this.bp.push(V()); this.bq.push(new THREE.Quaternion()); this.st.push(null); }
    this.chains = tpl.items.filter(i => i.k === 'c').map(c => ({ c, pts: Array.from({ length: c.n }, () => V()), foot: V(), from: V(), to: V(), step: -1, init: false })); this.ready = false; G.scene.add(this.mesh);
  }
  chain(c) { return this.chains[c.idx]; }
  headPos(o = V()) { return o.copy(this.bp[this.tpl.head >= 0 ? this.tpl.head : 0]); }
  headDir(o = V()) { return o.set(0, 0, 1).applyQuaternion(this.bq[this.tpl.head >= 0 ? this.tpl.head : 0]); }
  toWorld(x, y, z, o = V()) { return o.set(x, y, z).multiplyScalar(this.scale).applyQuaternion(this.quat).add(this.pos); }
  // Call after moving: snaps feet to the new place (use when teleporting).
  place(x, y, z) { this.pos.set(x, y, z); for (const k of this.chains) k.init = false; this.ready = false; }
  setVisible(v) { this.visible = v; this.mesh.visible = v; }
  basis() { if (this.up.y > .999) this.quat.setFromAxisAngle(Y, this.yaw); else { q.setFromUnitVectors(Y, this.up); this.quat.setFromAxisAngle(Y, this.yaw).premultiply(q); } }
  // Advance animation. Set pos/yaw/up/vel/target/reach first. vel is world velocity, used to lead footsteps and drag hair.
  pose(dt) {
    dt = Math.min(dt, .05) * this.timeScale; this.t += dt; const t = this.t, s = this.scale, tp = this.tpl; this.basis();
    const rootQ = this._rq || (this._rq = new THREE.Quaternion()); rootQ.copy(this.quat).multiply(q.setFromEuler(eu.set(this.pitch, 0, this.roll, 'YXZ'))); qi.copy(this.quat).invert(); const rootY = this.hOff;
    for (const it of tp.items) {
      if (it.k === 'b') { const P = this.bp[it.i], Q = this.bq[it.i], o = it.o;
        if (it.parent < 0) { P.fromArray(it.off); P.y += rootY; P.multiplyScalar(s).applyQuaternion(this.quat).add(this.pos); Q.copy(rootQ); } else { P.fromArray(it.off).multiplyScalar(s).applyQuaternion(this.bq[it.parent]).add(this.bp[it.parent]); Q.copy(this.bq[it.parent]); }
        const sw = (o.sway || 0), f = (o.swayF || .25) * 6.283; let rx = (o.rx || 0) + sw * Math.sin(t * f + it.ph), ry = (o.ry || 0) + sw * .8 * Math.sin(t * f * .73 + it.ph * 2), rz = (o.rz || 0) + sw * .7 * Math.sin(t * f * .87 + it.ph * 3);
        if (o.twitch) { const S = this.st[it.i] || (this.st[it.i] = { n: 0, x: 0, y: 0, z: 0 }); if (t > S.n) { const on = Math.random() < .55; S.x = on ? (Math.random() - .5) * 2 * o.twitch : 0; S.y = on ? (Math.random() - .5) * 2 * o.twitch : 0; S.z = on ? (Math.random() - .5) * 2.4 * o.twitch : 0; S.n = t + (on ? .05 + Math.random() * .12 : .3 + Math.random() * 1.8); } rx += S.x; ry += S.y; rz += S.z; }
        const ex = this.mem.pose && this.mem.pose[it.i]; if (ex) { rx += ex[0]; ry += ex[1]; rz += ex[2]; } // per-instance extra rotation: beast.mem.pose = {boneIndex:[rx,ry,rz]}
        if (rx || ry || rz) Q.multiply(q.setFromEuler(eu.set(rx, ry, rz, 'YXZ')));
        if (o.look || o.eye) { const S = this.st[it.i + .5] || (this.st[it.i + .5] = { y: 0, p: 0, n: 0, jx: 0, jy: 0 }); a.copy(this.target).sub(P).applyQuaternion(q2.copy(Q).invert()); let yw = Math.atan2(a.x, a.z), pt = -Math.atan2(a.y, Math.hypot(a.x, a.z)); if (o.eye) { if (t > S.n) { S.n = t + .15 + Math.random() * 1.6; S.jx = (Math.random() - .5) * .3 * o.jitter; S.jy = (Math.random() - .5) * .3 * o.jitter; } yw = clamp(yw, -1.1, 1.1) + S.jx; pt = clamp(pt, -.9, .9) + S.jy; S.y = yw; S.p = pt; } else { const my = o.maxYaw ?? 1.2, mp = o.maxPitch ?? .8, k = o.lookK ?? 3; S.y = damp(S.y, clamp(yw, -my, my) * o.look, k, dt); S.p = damp(S.p, clamp(pt, -mp, mp) * o.look, k, dt); } Q.multiply(q.setFromEuler(eu.set(S.p, S.y, 0, 'YXZ'))); }
        this.bones[it.i].matrixWorld.compose(P, Q, e.setScalar(s));
      } else this.solve(it, this.chains[it.idx], dt, t, s);
    }
    const r = (tp.H * 1.25 + 1) * s; this.mesh.boundingSphere.center.copy(this.bp[0]); this.mesh.boundingSphere.radius = r; this.ready = true;
  }
  solve(it, k, dt, t, s) {
    const o = it.o, n = it.n, len = it.len * s, p = k.pts, A = p[0]; A.fromArray(it.off).multiplyScalar(s).applyQuaternion(this.bq[it.b]).add(this.bp[it.b]);
    if (o.mode === 'leg') {
      const ph = this.stepping || 0, stride = (o.stride ?? len * .3), stT = o.stepT ?? .35; d.fromArray(o.rest).multiplyScalar(s).applyQuaternion(this.quat).add(this.pos);
      if (!k.init) { k.foot.copy(d); k.init = true; k.step = -1; }
      if (k.step < 0) { const g = o.group ?? 0; e.copy(this.vel).multiplyScalar(stT * .9); const dist = a.copy(d).add(e).distanceTo(k.foot); const busy = this.chains.some(z => z.step >= 0 && z.step < .7 && (z.c.o.group ?? 0) !== g); if (dist > stride * s && !busy || dist > stride * s * 2.6) { k.step = 0; k.from.copy(k.foot); } }
      if (k.step >= 0) { k.step += dt / stT; k.to.copy(d).addScaledVector(this.vel, stT * .7); const u = clamp(k.step), w = u * u * (3 - 2 * u); k.foot.lerpVectors(k.from, k.to, w).addScaledVector(this.up, Math.sin(u * Math.PI) * (o.lift ?? len * .12)); if (k.step >= 1) { k.step = -1; k.foot.copy(k.to); if (this.onStep) this.onStep(k.foot, it); } }
      this.limb(A, k.foot, len, p, n, o, t, it);
    } else if (o.mode === 'arm') {
      d.fromArray(o.hand).multiplyScalar(s).applyQuaternion(this.quat).add(this.pos); d.y += this.hOff * s * .6; const sp = Math.min(this.vel.length() * .25, 1), sw = (o.swing ?? len * .12); a.set(0, 0, 1).applyQuaternion(this.quat); d.addScaledVector(a, Math.sin(t * (o.swingF ?? 4) + it.ph) * sw * (.15 + sp)); a.set(1, 0, 0).applyQuaternion(this.quat); d.addScaledVector(a, Math.sin(t * .9 + it.ph) * sw * .15);
      if (o.reach && this.reach > .001) { e.copy(this.target).sub(A); const L = e.length(); e.multiplyScalar(Math.min(L, len * .98) / (L || 1)).add(A); e.x += Math.sin(t * 13 + it.ph) * .03 * len; e.y += Math.cos(t * 11 + it.ph) * .03 * len; d.lerp(e, this.reach); }
      if (!k.init) { k.foot.copy(d); k.init = true; } k.foot.lerp(d, 1 - Math.exp(-(o.follow ?? 9) * dt)); if (k.foot.distanceToSquared(d) > len * len * 4) k.foot.copy(d); this.limb(A, k.foot, len, p, n, o, t, it);
    } else if (o.mode === 'wave') {
      const sg = len / (n - 1), f = (o.freq ?? .4) * 6.283, am = (o.amp ?? .15), dr = o.drag ?? .06; a.fromArray(o.dir ?? [0, -1, 0]).normalize().applyQuaternion(o.local ? this.bq[it.b] : this.quat); b.set(a.z, a.x, -a.y).cross(a).normalize(); c.crossVectors(a, b); const cu = (o.curl ?? 0);
      for (let i = 1; i < n; i++) { const u = i / (n - 1), w = am * (.3 + u) * 1.2, x = Math.sin(t * f - i * .55 + it.ph) * w + cu * u, z = Math.cos(t * f * .77 - i * .5 + it.ph * 1.7) * w; T.copy(a).addScaledVector(b, x).addScaledVector(c, z).addScaledVector(this.vel, -dr * u).normalize(); p[i].copy(p[i - 1]).addScaledVector(T, sg); if (o.floor !== undefined && p[i].y < o.floor) p[i].y = o.floor; }
    }
    this.frames(it, p, n, s);
  }
  limb(A, F, len, p, n, o, t, it) {
    a.copy(F).sub(A); let D = a.length(); if (D > len * .995) { F = tipV.copy(A).addScaledVector(a, len * .995 / D); D = len * .995; } a.divideScalar(D || 1); b.fromArray(o.pole ?? [0, 0, 1]).applyQuaternion(this.quat); b.addScaledVector(a, -b.dot(a)); if (b.lengthSq() < 1e-5) b.set(a.z, 0, -a.x); b.normalize();
    const r1 = (o.split ?? .5), l1 = len * r1, l2 = len - l1, x = clamp((l1 * l1 - l2 * l2 + D * D) / (2 * D), -l1, l1), h = Math.sqrt(Math.max(l1 * l1 - x * x, 0)); c.copy(A).addScaledVector(a, x).addScaledVector(b, h);
    if (o.bend === 'curve') { d.copy(c).addScaledVector(b, h * .6); const w = (o.wob ?? .03) * len; for (let i = 1; i < n; i++) { const u = i / (n - 1), v = 1 - u; p[i].set(0, 0, 0).addScaledVector(A, v * v).addScaledVector(d, 2 * u * v).addScaledVector(F, u * u).addScaledVector(b, Math.sin(u * 9 + t * 1.6 + it.ph) * w * u * v * 4); } }
    else { const sg = len / (n - 1); e.copy(F); for (let i = 1; i < n; i++) { const y = i * sg; if (y <= l1) p[i].lerpVectors(A, c, y / l1); else p[i].lerpVectors(c, e, (y - l1) / l2); } }
  }
  frames(it, p, n, s) {
    X.set(1, 0, 0).applyQuaternion(this.quat);
    for (let i = 0; i < n; i++) { T.copy(p[Math.min(i + 1, n - 1)]).sub(p[Math.max(i - 1, 0)]); if (T.lengthSq() < 1e-10) T.set(0, 1, 0); T.normalize(); X.addScaledVector(T, -X.dot(T)); if (X.lengthSq() < 1e-4) { X.set(0, 0, 1).applyQuaternion(this.quat); X.addScaledVector(T, -X.dot(T)); } X.normalize(); Z.crossVectors(X, T); const I = it.ids[i], w = this.bones[I].matrixWorld; this.bp[I].copy(p[i]); m4.makeBasis(X, T, Z); this.bq[I].setFromRotationMatrix(m4); w.copy(m4); const E = w.elements; for (let j = 0; j < 12; j++) if (j % 4 !== 3) E[j] *= s; w.setPosition(p[i]); }
  }
  dispose() { G.scene.remove(this.mesh); this.skel.dispose(); }
}
