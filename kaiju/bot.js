window.BOT=(skill)=>{const L=[];let t=0,deaths=0,l5=0,fs=0,ft=[];const go=(x,z)=>{G.setYaw(Math.atan2(x-G.P.x,z-G.P.z));G.keys.KeyW=true};
for(let i=0;i<60*60*25;i++){t+=1/60;const S=G.S,P=G.P;
 if(G.mode==='level'){document.querySelector('#perks button').click();continue}
 if(G.mode==='dead'){deaths++;if(G.boss.on)L.push('died to boss at '+(G.boss.hp/G.boss.max).toFixed(2)+' lvl'+S.lvl);document.querySelectorAll('.panel').forEach(p=>p.classList.remove('on'));P.x=0;P.z=84;P.hp=100+14*(S.lvl-1)+30*S.vit;G.mode='play';G.resetBoss();continue}
 if(G.mode==='win'){return {mins:(t/60).toFixed(1),l5,deaths,lvl:S.lvl,weapon:S.weapon,armor:S.armor,fight:(t-fs).toFixed(0),L}}
 if(S.lvl>=5&&!l5)l5=(t/60).toFixed(1);
 G.keys.KeyW=G.keys.KeyA=G.keys.KeyD=false;
 if(i%600===0&&!G.boss.on){G.shop();for(const id of ['hammer','spear','fangs']){const b=document.querySelector(`#shop [data-w=${id}]`);if(b&&!b.disabled&&!(id!=='hammer'&&S.owned.includes('hammer'))&&!(id==='fangs'&&S.owned.includes('spear')))b.click()}const a=document.querySelector('#shop [data-a]');if(a&&!a.disabled&&S.owned.includes('hammer'))a.click();G.close()}
 if(P.hp<(100+14*S.lvl)*.4)G.potion();
 const b=G.boss,ready=S.lvl>=7&&S.owned.length>1;
 if(ready){if(!b.on&&!b.dead){go(0,-46);fs=t;G.step(1/60);continue} if(b.dead){G.step(1/60);continue}const d=Math.hypot(b.x-P.x,b.z-P.z);
  if(P.burst>=100&&d<11)G.burst();
  const danger=(b.st==='slam'&&b.t>b.T-.35&&b.t<b.T)||(b.st==='beam'&&b.t>b.T-.35&&b.t<b.T+.1)||(b.st==='wave'&&b.t>b.T+.1&&i%25===0)||(b.st==='meteor'&&i%45===0);
  if(danger&&Math.random()<skill){G.setYaw(Math.atan2(b.x-P.x,b.z-P.z)+1.5);G.keys.KeyW=true;G.dodge()}
  else{G.setYaw(Math.atan2(b.x-P.x,b.z-P.z));if(d>8.2)G.keys.KeyW=true;G.attack()}}
 else{let m=null,q=1e9;for(const o of G.mobs)if(!o.dead&&!(S.lvl<3&&o.kind==='brute')){const d=Math.hypot(o.x-P.x,o.z-P.z);if(d<q){q=d;m=o}}if(m){G.setYaw(Math.atan2(m.x-P.x,m.z-P.z));if(q>2.2)G.keys.KeyW=true;if(q<4)G.attack()}}
 if(P.hp<=0&&G.mode==='play')G.mode='dead';
 G.step(1/60)}
return {timeout:1,deaths,lvl:G.S.lvl,gold:G.S.gold,z:G.P.z,x:G.P.x,mode:G.mode,hp:G.P.hp,own:G.S.owned,ups:document.querySelector('#perks').innerHTML.length,slain:G.S.slain,bs:G.boss.st,goal:document.querySelector('#goal').textContent,L}}