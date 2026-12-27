'use strict';
/* Practice shows: a hand-held camera over a table, drawn on canvas */
const IMG={};const img=n=>IMG[n]??=Object.assign(new Image,{src:'img/'+n+'.webp'});
const noise=(()=>{const c=document.createElement('canvas');c.width=c.height=160;const x=c.getContext('2d'),d=x.createImageData(160,160);for(let i=0;i<d.data.length;i+=4){const v=Math.random()*255;d.data[i]=d.data[i+1]=d.data[i+2]=v;d.data[i+3]=22}x.putImageData(d,0,0);return c})();
const TABLE={felt:['#2f6a52','#0c2a1f'],slate:['#6b7480','#1b2026'],wood:['#a8683a','#3a1d0d'],blue:['#3b63b8','#0f1d44'],rose:['#c98a8a','#4a2226'],bone:['#e2d8c6','#7d7160']};
const glow=document.createElement('canvas');
function slab(x,im,w,h){const r=w*.05;x.beginPath();x.roundRect(-w/2,-h/2,w,h,r);x.fillStyle='rgba(235,242,246,.93)';x.fill();x.lineWidth=w*.012;x.strokeStyle='rgba(255,255,255,.95)';x.stroke();
  x.fillStyle='#ff4b1f';x.fillRect(-w*.42,-h*.455,w*.84,h*.115);x.fillStyle='#0e0e0e';x.font=`600 ${w*.105}px BS,Impact`;x.textBaseline='middle';x.textAlign='left';x.fillText('GEM MINT',-w*.38,-h*.394);x.textAlign='right';x.fillText('10',w*.38,-h*.394);
  const cw=w*.84,ch=cw*im.height/im.width;x.save();x.beginPath();x.roundRect(-cw/2,-h*.31,cw,ch,w*.03);x.clip();x.drawImage(im,-cw/2,-h*.31,cw,ch);x.restore()}
function paint(cv,t,item,table,born=0){
  const b=cv.getBoundingClientRect();if(!b.width)return;const s=Math.min(devicePixelRatio||1,1.5),w=cv.width!==Math.round(b.width*s)?(cv.width=Math.round(b.width*s)):cv.width,h=cv.height!==Math.round(b.height*s)?(cv.height=Math.round(b.height*s)):cv.height;
  const x=cv.getContext('2d'),[a,z]=TABLE[table]||TABLE.slate;
  const sx=(Math.sin(t*.7)+Math.sin(t*1.9)*.35)*w*.016,sy=(Math.cos(t*.6)+Math.sin(t*2.3)*.3)*w*.014,zoom=1+Math.sin(t*.35)*.045,rot=Math.sin(t*.5)*.05;
  const g=x.createRadialGradient(w*.4+sx*2,h*.3+sy*2,0,w*.45,h*.42,h*.75);g.addColorStop(0,a);g.addColorStop(1,z);x.fillStyle=g;x.fillRect(0,0,w,h);
  x.save();x.translate(sx*1.6,sy*1.6);x.fillStyle=x.createPattern(noise,'repeat');x.fillRect(-20,-20,w+80,h+80);x.restore();
  const im=img(item);if(!im.complete||!im.naturalWidth)return;
  const card=item.startsWith('card'),k=Math.min(1,(t-born)/.55),e=1-Math.pow(1-k,3);
  let iw=card?w*.6:w*.9,ih=card?iw*1.66:iw*im.height/im.width;const f=Math.min(1,h*.62/ih);iw*=f;ih*=f;
  x.save();x.translate(w/2+sx,h*.40+sy-(1-e)*h*.7);x.rotate(rot+(1-e)*.5+(card?-.05:.06));x.scale(zoom,zoom);
  x.save();x.filter=`blur(${w*.03}px)`;x.fillStyle='rgba(0,0,0,.5)';x.beginPath();x.ellipse(w*.035,ih*.05,iw*(card?.5:.27),ih*.47,0,0,7);x.fill();x.restore();
  if(card)slab(x,im,iw,ih);else x.drawImage(im,-iw/2,-ih/2,iw,ih);
  /* light sweeping across the item */
  const gw=glow.width=Math.max(2,iw/3|0),gh=glow.height=Math.max(2,ih/3|0),q=glow.getContext('2d');q.clearRect(0,0,gw,gh);
  if(card){q.fillStyle='#000';q.fillRect(0,0,gw,gh)}else q.drawImage(im,0,0,gw,gh);q.globalCompositeOperation='source-in';
  const p=((t*.28+born)%1.6-.3)*gw*1.6,l=q.createLinearGradient(p,0,p+gw*.35,gh*.3);l.addColorStop(0,'#fff0');l.addColorStop(.5,'#fff8');l.addColorStop(1,'#fff0');q.fillStyle=l;q.fillRect(0,0,gw,gh);
  x.globalCompositeOperation='screen';x.drawImage(glow,-iw/2,-ih/2,iw,ih);x.restore()}
