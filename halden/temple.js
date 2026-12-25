'use strict';
/* A classical building drawn from real geometry in flat color. Same code makes the logo, the card, the banner and the homepage. */
const TEMPLE=(()=>{
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],nrm=a=>{const l=Math.hypot(...a);return a.map(x=>x/l)};
const PAL={lit:'#f6faf7',mint:'#8fbfa9',mid:'#5f9a82',deep:'#0a2e24',dark:'#0f3d30',wall:'#17594a',wall2:'#0d3629',pane:'#a9d6c1'};
/* o: {cam,at,fov,cx,cy,sun,pal,down} */
function draw(g,w,h,o){
  const P={...PAL,...o.pal},f=nrm(sub(o.at,o.cam)),r=nrm(cross([0,1,0],f)),u=cross(f,r),k=h/(2*Math.tan(o.fov*Math.PI/360)),X=w*(o.cx??.5),Y=h*(o.cy??.5),N=.25;
  const view=p=>{const d=sub(p,o.cam);return[dot(d,r),dot(d,u),dot(d,f)]};
  const poly=(pts,c)=>{let v=pts.map(view),out=[];for(let i=0;i<v.length;i++){const a=v[i],b=v[(i+1)%v.length];if(a[2]>=N)out.push(a);if((a[2]>=N)!==(b[2]>=N)){const t=(N-a[2])/(b[2]-a[2]);out.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,N])}}if(out.length<3)return;g.beginPath();out.forEach((p,i)=>{const x=X+p[0]/p[2]*k,y=Y-p[1]/p[2]*k;i?g.lineTo(x,y):g.moveTo(x,y)});g.closePath();g.fillStyle=g.strokeStyle=c;g.lineWidth=.7;if(clip)return;g.fill();g.stroke()};
  let clip=false;const D=o.depth??22,H=9,y0=o.down??-8,sun=o.sun??-.75,L=[Math.sin(sun),-Math.cos(sun)];
  const front=(x0,x1,ya,yb,z,c)=>poly([[x0,ya,z],[x1,ya,z],[x1,yb,z],[x0,yb,z]],c),side=(z0,z1,ya,yb,x,c)=>poly([[x,ya,z0],[x,ya,z1],[x,yb,z1],[x,yb,z0]],c),under=(x0,x1,z0,z1,y,c)=>poly([[x0,y,z0],[x1,y,z0],[x1,y,z1],[x0,y,z1]],c);
  const drum=(x,z,ra,rb,ya,yb,lit,sh)=>{const cx=o.cam[0]-x,cz=o.cam[2]-z,d=Math.hypot(cx,cz);if(d<=ra)return;const v=Math.atan2(cz,cx),hv=Math.acos(ra/d),l=Math.atan2(L[1],L[0]);
    const strip=(p,q,c)=>{const lo=[],hi=[],n=22;for(let i=0;i<=n;i++){const t=p+(q-p)*i/n,C=Math.cos(t),S=Math.sin(t);lo.push([x+C*ra,ya,z+S*ra]);hi.unshift([x+C*rb,yb,z+S*rb])}poly(lo.concat(hi),c)};
    strip(v-hv,v+hv,sh);let m=l-v;m-=Math.round(m/6.283185)*6.283185;const p=Math.max(-hv,m-1.39),q=Math.min(hv,m+1.39);if(q>p+.01)strip(v+p,v+q,lit)};
  const ring=(x,z,ra,y,c)=>{const q=[];for(let i=0;i<40;i++){const a=i/40*6.28319;q.push([x+Math.cos(a)*ra,y,z+Math.sin(a)*ra])}poly(q,c)};
  /* inside */
  under(-10,0,0,D,H,P.deep);front(-7.9,-2.4,y0,H,4.2,P.wall);side(4.2,D,y0,H,-2.4,P.wall2);
  /* columns, far to near */
  const C=[];for(const x of[-9,-6.33,-3.67,-1])C.push([x,1]);for(let z=3.67;z<D-1;z+=2.67){if(o.sides!==false)C.push([-1,z]);C.push([-9,z])}
  C.sort((a,b)=>Math.hypot(b[0]-o.cam[0],b[1]-o.cam[2])-Math.hypot(a[0]-o.cam[0],a[1]-o.cam[2]));
  for(const[x,z]of C){const in_=x<-8&&z>1,a=in_?P.mid:P.lit,b=in_?P.wall:P.mint;drum(x,z,.74,.62,y0,H-.62,a,b);ring(x,z,.62,H-.62,b);drum(x,z,.62,.98,H-.62,H-.3,P.mint,P.mid);drum(x,z,.98,.98,H-.3,H,in_?a:P.mint,P.mid)}
  /* beam */
  side(0,D,H,H+.75,0,P.mid);side(0,D,H+.75,H+.95,0,P.dark);side(0,D,H+.95,H+1.75,0,P.mid);
  front(-10,0,H,H+.75,0,P.lit);front(-10,0,H+.75,H+.95,0,P.mint);front(-10,0,H+.95,H+1.75,0,P.lit);
  /* cornice */
  const e=.55,c0=H+1.75,c1=c0+.42,ap=c1+2.75;
  under(-10-e,e,-e,.02,c0,P.deep);under(-.02,e,-e,D,c0,P.deep);side(-e,D,c0,c1,e,P.mint);front(-10-e,e,c0,c1,-e,P.lit);
  /* gable */
  const tri=(i,z,c)=>poly([[-10-e+i*2.45,c1+i*.0+i*.42,z],[e-i*2.45,c1+i*.42,z],[-5,ap-i*.62,z]],c);
  poly([[e,c1,-e],[-5,ap,-e],[-5,ap+.5,-e],[e,c1+.5,-e]],P.lit);
  tri(0,-e,P.lit);tri(.42,-e,P.mint);tri(.56,-e,P.lit);tri(1,-e,P.deep);g.save();clip=true;tri(1,-e,P.deep);clip=false;g.clip();poly([[-12,c1+.62,0],[2,c1+.62,0],[-5,ap+.15,0]],P.pane);g.restore();
  poly([[-10-e,c1,-e],[-5,ap,-e],[-5,ap+.5,-e],[-10-e,c1+.5,-e]],P.lit);
  side(-e,D,c1,c1+.5,e,P.mid);
}
return{draw,PAL}})();
