// Animated background, 3D $SHIFT coins and the job ticker. Everything pauses off screen and for reduced motion.
(()=>{
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches,$=s=>document.querySelector(s);

// ---- slow silk background --------------------------------------------------
{const c=$('#bg'),gl=c.getContext('webgl',{antialias:false,alpha:false,powerPreference:'low-power'});if(gl){
const fs=`precision mediump float;uniform vec2 r;uniform float t,s;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
float f(vec2 p){return n(p)*.6+n(p*2.03+7.1)*.28+n(p*4.1+3.7)*.12;}
void main(){vec2 u=gl_FragCoord.xy/r.y;u.y+=s*.35;vec2 q=vec2(f(u*1.3+t*.05),f(u*1.3+vec2(5.2,1.3)-t*.04));float w=f(u*1.1+q*1.9+t*.03);
vec3 c=mix(vec3(1.),vec3(.80,.94,.86),smoothstep(.36,.74,w));c=mix(c,vec3(1.,.93,.74),smoothstep(.52,.80,q.x)*.75);
float l=abs(fract(w*7.)-.5);c=mix(c,vec3(1.),smoothstep(.07,.0,l)*.55);
c+=(h(gl_FragCoord.xy)-.5)/160.;gl_FragColor=vec4(c,1.);}`;
const sh=(k,x)=>{const o=gl.createShader(k);gl.shaderSource(o,x);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))console.error(gl.getShaderInfoLog(o));return o},p=gl.createProgram();
gl.attachShader(p,sh(gl.VERTEX_SHADER,'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,fs));gl.linkProgram(p);gl.useProgram(p);
gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.bindAttribLocation(p,0,'a');gl.vertexAttribPointer(gl.getAttribLocation(p,'a'),2,gl.FLOAT,false,0,0);
const U=k=>gl.getUniformLocation(p,k),R=U('r'),T=U('t'),S=U('s');let last=-99,s=0;
const size=()=>{const k=Math.min(.6,900/Math.max(innerWidth,innerHeight));c.width=innerWidth*k;c.height=innerHeight*k;gl.viewport(0,0,c.width,c.height)};
const draw=n=>{s+=(scrollY/innerHeight-s)*(calm?1:.1);gl.uniform2f(R,c.width,c.height);gl.uniform1f(T,n/1000);gl.uniform1f(S,s);gl.drawArrays(gl.TRIANGLES,0,3)};
size();let w0=innerWidth;addEventListener('resize',()=>{if(innerWidth!==w0||calm){w0=innerWidth;size();draw(last)}});
if(calm)draw(9000);else requestAnimationFrame(function go(n){requestAnimationFrame(go);if(document.hidden||n-last<33)return;last=n;draw(n)})}}

// ---- ticker ----------------------------------------------------------------
{const t=$('#tick'),one=window.ROLES.map(x=>`<a href="#job-${x.id}" tabindex="-1">${x.t} <b>$${x.pay}/hr</b></a>`).join('');t.innerHTML=`<div>${one}</div><div>${one}</div>`}

// ---- 3D coins --------------------------------------------------------------
if(!window.THREE)return;const V=THREE;
const face=bump=>{const c=document.createElement('canvas');c.width=c.height=1024;const g=c.getContext('2d');g.fillStyle=bump?'#555':'#0d7a57';g.fillRect(0,0,1024,1024);
 const hi=bump?'#fff':'#ffd566';g.strokeStyle=hi;g.lineWidth=16;g.beginPath();g.arc(512,512,418,0,7);g.stroke();
 if(!bump){const d=g.createRadialGradient(512,512,60,512,512,430);d.addColorStop(0,'rgba(60,200,145,.55)');d.addColorStop(1,'rgba(4,60,42,.35)');g.fillStyle=d;g.beginPath();g.arc(512,512,410,0,7);g.fill()}
 g.fillStyle=hi;g.font='700 74px Gabarito,sans-serif';g.textAlign='center';g.textBaseline='middle';const s='SHIFT • PAYDAY • SHIFT • PAYDAY • ';for(let i=0;i<s.length;i++){g.save();g.translate(512,512);g.rotate(i/s.length*Math.PI*2);g.fillText(s[i],0,-356);g.restore()}
 g.lineWidth=62;g.lineCap=g.lineJoin='round';g.beginPath();g.moveTo(330,430);g.lineTo(650,430);g.moveTo(330,620);g.lineTo(694,620);g.moveTo(578,322);g.lineTo(698,430);g.lineTo(578,538);g.stroke();
 const x=new V.CanvasTexture(c);x.anisotropy=8;if(!bump)x.encoding=V.sRGBEncoding;x.center.set(.5,.5);return x};
const env=r=>{const c=document.createElement('canvas');c.width=512;c.height=256;const g=c.getContext('2d'),d=g.createLinearGradient(0,0,0,256);d.addColorStop(0,'#fff');d.addColorStop(.42,'#dfeee6');d.addColorStop(.52,'#8fa89b');d.addColorStop(1,'#3c4a43');g.fillStyle=d;g.fillRect(0,0,512,256);g.fillStyle='#fff';g.fillRect(40,30,90,80);g.fillRect(300,18,150,50);g.fillStyle='#26332d';g.fillRect(170,60,60,120);g.fillRect(470,70,30,110);const t=new V.CanvasTexture(c);t.mapping=V.EquirectangularReflectionMapping;t.encoding=V.sRGBEncoding;return new V.PMREMGenerator(r).fromEquirectangular(t).texture};
const parts=()=>{const P=[[0,.10],[.86,.10],[.88,.145],[.96,.15],[1,.115],[1,-.115],[.96,-.15],[.88,-.145],[.86,-.10],[0,-.10]].map(p=>new V.Vector2(p[0],-p[1]));const rim=new V.LatheGeometry(P,96).toNonIndexed();rim.computeVertexNormals();
 const reeds=new V.CylinderGeometry(1.008,1.008,.2,180,1,true),a=reeds.attributes.position;for(let i=0;i<a.count;i++){const k=i%2?1:.984;a.setX(i,a.getX(i)*k);a.setZ(i,a.getZ(i)*k)}reeds.computeVertexNormals();
 return{rim:new V.LatheGeometry(P,128),reeds,disc:new V.CircleGeometry(.868,96)}};
const stage=(cv,setup)=>{const r=new V.WebGLRenderer({canvas:cv,alpha:true,antialias:true,powerPreference:'low-power'});r.outputEncoding=V.sRGBEncoding;r.toneMapping=V.ACESFilmicToneMapping;r.toneMappingExposure=1.15;
 const sc=new V.Scene();sc.environment=env(r);const key=new V.DirectionalLight(0xfff2d8,1.5);key.position.set(3,5,6);sc.add(key);const cam=new V.PerspectiveCamera(28,1,.1,100);cam.position.z=20;
 const g=parts(),gold=new V.MeshStandardMaterial({color:0xf5b93c,metalness:1,roughness:.24,side:V.DoubleSide}),edge=new V.MeshStandardMaterial({color:0xe5a62c,metalness:1,roughness:.34,flatShading:true}),en=new V.MeshStandardMaterial({map:face(),bumpMap:face(1),bumpScale:.02,metalness:.45,roughness:.3});
 const coin=()=>{const o=new V.Group(),b=new V.Mesh(g.rim,gold),e=new V.Mesh(g.reeds,edge);b.rotation.x=e.rotation.x=Math.PI/2;o.add(b,e);for(const s of[1,-1]){const f=new V.Mesh(g.disc,en);f.position.z=.106*s;if(s<0)f.rotation.y=Math.PI;o.add(f)}sc.add(o);return o};
 const v={w:1,h:1};let step;const fit=()=>{const b=cv.getBoundingClientRect();if(!b.width)return;r.setPixelRatio(Math.min(devicePixelRatio,2));r.setSize(b.width,b.height,false);cam.aspect=b.width/b.height;cam.updateProjectionMatrix();v.h=2*20*Math.tan(14*Math.PI/180);v.w=v.h*cam.aspect;if(calm&&step){step(3);r.render(sc,cam)}};
 fit();step=setup(coin,v);new ResizeObserver(fit).observe(cv);let on=false;const go=n=>{if(!on)return;requestAnimationFrame(go);if(document.hidden)return;step(n/1000);r.render(sc,cam)};
 if(calm){step(3);r.render(sc,cam)}else new IntersectionObserver(e=>{const was=on;on=e[e.length-1].isIntersecting;if(on&&!was)requestAnimationFrame(go)}).observe(cv)};
const start=()=>{let mx=0,my=0,sx=0,sy=0;addEventListener('pointermove',e=>{mx=e.clientX/innerWidth-.5;my=e.clientY/innerHeight-.5},{passive:true});
 // hero: one big coin on the photo corner, a few small ones drifting round it. x,y are fractions of the canvas.
 stage($('#c1'),(coin,v)=>{const L=[[.21,.80,.150,.45,0],[.90,.13,.075,.6,2],[.95,.62,.045,.8,4],[.55,.94,.05,.7,1],[.10,.12,.04,.9,3]].map(a=>({o:coin(),a}));
  return t=>{sx+=(mx-sx)*.05;sy+=(my-sy)*.05;L.forEach(({o,a:[x,y,s,k,p]},i)=>{const z=s*v.h;o.scale.setScalar(z);o.position.set((x-.5)*v.w+sx*(i?1.1:.5)*(i%2?-1:1),(.5-y)*v.h+Math.sin(t*k+p)*.14-sy*.5,i?0:1);
   if(i){o.rotation.set(.5+Math.sin(t*.4+p)*.5,t*k+p,.3)}else{o.rotation.set(.12+sy*.7,Math.sin(t*.55)*.55+sx*1.2,-.12)}})}});
 // coin section: payday rain
 stage($('#c2'),(coin,v)=>{const L=Array.from({length:innerWidth<800?9:16},(_,i)=>({o:coin(),x:(i*.618+.1)%1,y:(i*.2954+.05)%1,s:.045+((i*.71)%1)*.075,k:.3+((i*.43)%1)*.5}));
  return t=>L.forEach((c,i)=>{const y=(c.y+t*.018*(1+c.s*8))%1;c.o.scale.setScalar(c.s*v.h);c.o.position.set((c.x-.5)*v.w*.94+Math.sin(t*.3+i)*.15,(.62-y*1.24)*v.h,(c.s-.08)*20);c.o.rotation.set(t*c.k*.6+i,t*c.k+i*2,i)})})};
(document.fonts?document.fonts.load('700 74px Gabarito').catch(()=>{}):Promise.resolve()).then(start);
})();
