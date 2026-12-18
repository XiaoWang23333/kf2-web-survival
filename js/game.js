/* KILLING FLOOR 2 — WEB EDITION / game: state, input, AI, waves, trader, HUD */
(function(){
'use strict';
const KF=window.KF,U=KF.util,T=THREE,W=KF.world,P=KF.post,A=KF.audio;
const $=U.el;
/* Logical viewport size. In portrait touch mode KF_VIEW swaps width/height
   because #app is CSS-rotated into a landscape frame. */
function VW(){return window.KF_VIEW?KF_VIEW.w():window.innerWidth;}
function VH(){return window.KF_VIEW?KF_VIEW.h():window.innerHeight;}
const TOUCH=!!(window.KF_VIEW&&KF_VIEW.touch);
/* ?mobile=1 is a desktop preview of the phone layout, so keep the mouse alive;
   real touch devices are driven exclusively by js/mobile.js. */
const TOUCH_REAL=TOUCH&&!(window.KF_VIEW&&KF_VIEW.forced);

/* global error surface */
window.addEventListener('error',ev=>{
  let box=$('err');
  if(!box){box=document.createElement('div');box.id='err';document.body.appendChild(box);}
  box.textContent='ERROR: '+(ev.message||ev.error)+'\n'+(ev.error&&ev.error.stack||'');
});

/* ============================== STATE ============================== */
const S={
  mode:'loading',            // loading | menu | playing | trader | paused | end
  t:0, realT:0, gameT:0,
  wave:0, maxWave:10,
  queue:[], spawnTimer:0, waveActive:false, traderTimer:0, traderOpenAt:0,
  zeds:[], zedRoots:[], hitMeshes:[], projectiles:[], grenades:[],
  allies:[], tracers:[], pTracers:[], squadYaw:0, squadKills:0, squadCache:'',
  reviveT:0, reviveTarget:null,
  dosh:120, kills:0, headshots:0, totalDosh:0, pointBlankHits:0,
  ztCharge:0, ztActive:0, ztCooldown:0,
  /* zed-time squad abilities: scan marks, bulwark shield, periodic triage */
  ztAb:{active:false,shield:0,ripple:0,healT:0,rings:[],marks:new Map(),dome:null},
  bannerTimer:0,
  damageFlash:0, hurtChain:0, healFlash:0, hitmarkerT:0, hitmarkerHead:false,
  recoil:0, recoilPitch:0, kick:0, bob:0, swayX:0, swayY:0, shake:0,
  ads:false, firing:false,
  dmgMul:1, speedMul:1, medCdMul:1,
  grenadesLeft:3, medCd:0, flashOn:false,
  keys:{}, mouse:{down:false,right:false}, freeX:0, freeY:0,
  /* touch input channel: analog move + hold flags, merged with keyboard */
  touch:{mx:0,my:0,fire:false,ads:false,sprint:false},
  pointerX:0, pointerY:0, hadLock:false, lockFailed:false,
  hitStop:0, dirT:0, dirSide:'',
  nextFire:0, reloadEnd:0, reloading:false,
  fireLight:null,
  bannerQueue:[],
  endWin:false,
  /* first-person camera language */
  adsK:0, roll:0, landKick:0, viewKick:0, kickYaw:0, kickPitch:0,
  shoulder:false, shK:0, swayVX:0, swayVY:0, camSpeed:0, lowBreath:0
};
const player={pos:new T.Vector3(0,1.7,22),vel:new T.Vector3(),vy:0,
  yaw:0,pitch:0,hp:100,armor:75,grounded:true};
S.player=player;

/* One zed-time signature ability per squadmate. */
/* Saturated dark tones survive the cold Zed-Time grade; pale pastels turn
   into the same white ring once bloom and filmic grade are applied. */
const ABIL={
  commando:{name:'TACTICAL SCAN',tag:'SCAN',   color:0x27c46a,css:'#7fe0a0'},
  support :{name:'BULWARK SHIELD',tag:'BULWARK',color:0x2f86ea,css:'#8fd0ff'},
  medic   :{name:'FIELD TRIAGE',tag:'TRIAGE', color:0xe8ac38,css:'#ffe3a0'}
};

/* ============================== RENDERER ============================== */
const app=$('app');
const canvas=document.createElement('canvas');
app.insertBefore(canvas,app.firstChild);
let renderer;
try{
  renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',alpha:false});
}catch(e){
  document.body.innerHTML='<div style="padding:40px;color:#fff;font:14px monospace">WebGL 不可用：'+e.message+'</div>';return;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.6));
renderer.setSize(VW(),VH());
renderer.shadowMap.enabled=true; renderer.shadowMap.type=T.PCFSoftShadowMap;
renderer.toneMapping=T.NoToneMapping;
renderer.outputEncoding=T.LinearEncoding;
renderer.autoClear=true;

const scene=new T.Scene();
const camera=new T.PerspectiveCamera(76,VW()/VH(),.04,320);
camera.rotation.order='YXZ'; scene.add(camera);
W.build(scene);
KF.fx.init(scene);
KF.dest.init(scene);
P.init(renderer,scene,camera);

/* weapon view models */
S.view=KF.WEAPONS.map(w=>{
  const v=KF.buildViewWeapon(w.id);camera.add(v.group);v.group.visible=false;return v;
});
S.wpn=makeWeapons();
S.cur=0;
S.view[0].group.visible=true;
function makeWeapons(){return KF.WEAPONS.map(w=>Object.assign({},w,{ammo:w.mag,unlocked:w.price===0}));}
window.KF.debugSpawn=(type,x,z)=>{
  const e=spawnZed(type||'clot');
  e.pos.set(x===undefined?player.pos.x-2:x,0,z===undefined?player.pos.z-9:z);
  e.root.position.copy(e.pos);
  e.root.rotation.y=Math.atan2(player.pos.x-e.pos.x,player.pos.z-e.pos.z);
  return e.type;
};
window.KF.debugKill=()=>{
  const z=S.zeds.find(z=>!z.dead);
  if(z)killZed(z,true,z.pos.clone().setY(1.2));
  return S.zeds.filter(z=>z.dead).length;
};
window.KF.debugZedTime=()=>{S.ztCharge=100;tryZedTime();return S.ztActive;};
window.KF.debugPeek=()=>S.zeds[S.zeds.length-1];
window.KF.debugZeds=()=>S.zeds;
window.KF.debugWpn=()=>({cur:S.cur,views:S.view.length,proj:S.projectiles.length,
  wpn:S.wpn.map(w=>({id:w.id,ammo:w.ammo,reserve:w.reserve,unlocked:w.unlocked,kind:w.kind}))});
window.KF.debugFire=(force)=>{if(force)S.nextFire=0;fire();
  return {id:curW().id,ammo:curW().ammo,proj:S.projectiles.length,
    ptracers:S.pTracers.length};};
window.KF.debugStep=(n)=>{for(let i=0;i<(n||1);i++)updateProjectiles(.05);return S.projectiles.length;};
window.KF.debugRefill=()=>{S.wpn.forEach(w=>{w.ammo=w.mag;w.reserve=w.maxReserve;});
  S.reloading=false;S.nextFire=0;return true;};
window.KF.debugKillZed=(e)=>{killZed(e,false,e.pos.clone().setY(1));return true;};
window.KF.debugStepZeds=(n)=>{for(let i=0;i<(n||1);i++)updateZeds(.05,.05);return S.zeds.length;};
window.KF.debugContact=()=>{
  const ds=S.zeds.filter(z=>!z.dead).map(z=>({type:z.type,
    d:+Math.hypot(z.pos.x-player.pos.x,z.pos.z-player.pos.z).toFixed(3),
    gap:+zedGap(z).toFixed(3),hp:+z.hp.toFixed(1)}));
  ds.sort((a,b)=>a.d-b.d);
  return {nearest:ds[0]||null,overlaps:ds.filter(o=>o.d<1.0).length,
    insideGap:ds.filter(o=>o.d<o.gap-.02).length,
    pointBlankHits:S.pointBlankHits,zeds:ds.length};
};
window.KF.debugPlaceZed=(e,x,z)=>{e.pos.set(x,0,z);e.root.position.copy(e.pos);
  camera.updateMatrixWorld(true);return [x,z];};
window.KF.debugPointBlank=()=>{const p=pointBlankZed();
  return p?{type:p.z.type,d:+camera.position.distanceTo(p.point).toFixed(3)}:null;};
window.KF.debugDisableHits=()=>{S.hitMeshes.length=0;return 0;};
window.KF.debugClearProjectiles=()=>{
  S.projectiles.slice().forEach(p=>scene.remove(p.mesh));S.projectiles=[];return 0;
};
window.KF.debugZedAttack=(e)=>{zedAttack(e);return S.projectiles.map(p=>p.kind);};
window.KF.debugWave=(n)=>waveComposition(n);
window.KF.debugMul=(key,head)=>zedMul({def:KF.ZTYPES[key]},head);
window.KF.debugAllies=()=>S.allies.map(a=>({key:a.key,name:a.name,perk:a.perk,
  hp:+a.hp.toFixed(1),maxHp:a.maxHp,down:a.down,downT:+a.downT.toFixed(2),
  ammo:a.ammo,reloading:a.reloading,kills:a.kills,medic:!!a.def.medic,
  target:a.target&&!a.target.dead?a.target.type:null,
  moving:a.moving,pos:[+a.pos.x.toFixed(2),+a.pos.z.toFixed(2)]}));
window.KF.debugStepAllies=(n)=>{for(let i=0;i<(n||1);i++)updateAllies(.05);return S.allies.length;};
window.KF.debugDownAlly=(i)=>{downAlly(S.allies[i||0]);return true;};
window.KF.debugRevive=(i)=>{reviveAlly(S.allies[i||0]);return true;};
window.KF.debugHurtAlly=(i,d)=>{hurtAlly(S.allies[i||0],d===undefined?20:d,null);return S.allies[i||0].hp;};
window.KF.debugAllyFire=(i)=>{const a=S.allies[i||0],z=allyTarget(a);
  if(z)allyFire(a,z,true);return {fired:!!z,ammo:a.ammo,hp:z?z.hp:null};};
window.KF.debugSquad=()=>({allies:S.allies.length,squadKills:S.squadKills,
  down:S.allies.filter(a=>a.down).length,tracers:S.tracers.length,
  reviveTarget:S.reviveTarget?S.reviveTarget.name:null,
  squadHtml:document.getElementById('squadBox')?document.getElementById('squadBox').children.length:0,
  downRows:document.querySelectorAll('#squadBox .sqDown').length});
window.KF.debugPlayerPos=(x,z)=>{player.pos.x=x;player.pos.z=z;return [x,z];};
window.KF.debugFreezeWaves=()=>{S.waveActive=false;S.queue=[];S.traderOpenAt=0;return true;};
window.KF.debugClearZeds=()=>{
  S.zeds.slice().forEach(e=>scene.remove(e.root));
  KF.dest.reset();
  S.zeds=[];rebuildHits();return 0;
};
window.KF.debugDest=()=>KF.dest.debug();
window.KF.debugDestStep=(n,dt)=>KF.dest.step(n,dt);
window.KF.debugDestHit=(i,key,dmg,point)=>{
  const z=S.zeds[i];if(!z||!z.vis.dest)return null;
  /* torso has no durability part but must still be reachable for chip tests */
  const mesh=z.vis.hits.find(m=>m.userData.limb===key)||
    (key==='head'?z.vis.hits.find(m=>m.userData.part==='head'):null)||z.vis.hits[0];
  return KF.dest.hit(z,mesh,point||z.pos.clone().setY(1.15),dmg===undefined?30:dmg,key==='head');
};
window.KF.debugDestParts=(i)=>{
  const z=S.zeds[i];if(!z||!z.vis.dest)return [];
  return z.vis.dest.parts.map(p=>({key:p.key,hp:+p.hp.toFixed(1),max:+p.max.toFixed(1),gone:p.gone}));
};
window.KF.debugResquad=()=>{spawnSquad();return S.allies.length;};
window.KF.debugAllyRefs=()=>S.allies;
window.KF.debugSetZt=(v)=>{S.ztCharge=v;return v;};
window.KF.debugPlayerHp=(v)=>{player.hp=v;return v;};
window.KF.debugZedHp=(e,v)=>{e.hp=v;e.maxHp=Math.max(e.maxHp,v);return e.hp;};
window.KF.debugTrader=()=>{openTrader();return S.mode;};
window.KF.debugStepTracers=(n)=>{for(let i=0;i<(n||1);i++)updateTracers(.05);return S.tracers.length;};
window.KF.debugTracers=()=>({ally:S.tracers.length,player:S.pTracers.length,
  meshes:S.pTracers.reduce((n,t)=>n+(t.core?2:1),0)});
window.KF.debugStepPlayerTracers=(n)=>{for(let i=0;i<(n||1);i++)updateTracers(.05);return S.pTracers.length;};
window.KF.debugPlayerTracers=()=>S.pTracers.map(t=>({life:+t.life.toFixed(3),
  len:+t.len.toFixed(2),color:'#'+t.core.material.color.getHexString()}));
window.KF.debugHoldTracers=(s)=>{S.pTracers.forEach(t=>{t.life=t.maxLife=s||1.2;});
  return S.pTracers.length;};
window.KF.debugResetAim=()=>{
  S.recoilPitch=0;S.recoil=0;S.kick=0;S.swayX=0;S.swayY=0;S.shake=0;S.bob=0;
  S.adsK=0;S.roll=0;S.landKick=0;S.viewKick=0;S.kickYaw=0;S.kickPitch=0;
  S.shoulder=false;S.shK=0;S.swayVX=0;S.swayVY=0;S.camSpeed=0;
  player.yaw=0;player.pitch=0;player.pos.set(0,1.7,22);
  camera.position.copy(player.pos);camera.rotation.set(0,0,0);
  camera.fov=76;camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);return true;
};
/* 第一人称镜头系统回归探针 */
window.KF.debugAllyGap=()=>S.allies.map(a=>({
  name:a.name,d:+Math.hypot(a.pos.x-player.pos.x,a.pos.z-player.pos.z).toFixed(3),
  visible:a.root.visible,gap:ALLY_GAP}));
/* read-only probe for near-camera cover-prop fades */
window.KF.debugOccluders=()=>{
  const dir=camera.getWorldDirection(new T.Vector3());
  return W.occluders.map(o=>{
    const nx=U.clamp(camera.position.x,o.minX,o.maxX),nz=U.clamp(camera.position.z,o.minZ,o.maxZ);
    const dx=nx-camera.position.x,dz=nz-camera.position.z,d=Math.hypot(dx,dz)||.001;
    return {a:+o.a.toFixed(3),d:+d.toFixed(3),dot:+((dx*dir.x+dz*dir.z)/d).toFixed(3)};
  });
};
/* number of squadmates whose torso sits on the crosshair corridor */
window.KF.debugAimCorridor=()=>{
  const fx=-Math.sin(player.yaw),fz=-Math.cos(player.yaw);
  const rx=Math.cos(player.yaw),rz=-Math.sin(player.yaw),out=[];
  for(const a of S.allies){
    if(a.down)continue;
    const dx=a.pos.x-player.pos.x,dz=a.pos.z-player.pos.z;
    const fwd=dx*fx+dz*fz,side=dx*rx+dz*rz;
    if(fwd>2&&fwd<9&&Math.abs(side)<1.0)out.push(a.name);
  }
  return out;
};
/* read-only probe for the near-camera squadmate fade */
window.KF.debugAllyFade=()=>{
  const fx=-Math.sin(player.yaw),fz=-Math.cos(player.yaw);
  return S.allies.map(a=>({
    name:a.name,d:+Math.hypot(a.pos.x-player.pos.x,a.pos.z-player.pos.z).toFixed(3),
    dep:+((a.pos.x-camera.position.x)*fx+(a.pos.z-camera.position.z)*fz).toFixed(3),
    a:+(a.vis.mats[0].opacity||0).toFixed(3),visible:a.root.visible}));
};
/* read-only probe: distance / opacity of the long hand-held blades */
window.KF.debugBladeFade=()=>{
  const out=[];
  for(const e of S.zeds){
    if(!e.vis.bladeMeshes)continue;
    for(const o of e.vis.bladeMeshes){
      o.getWorldPosition(_bladeP);
      out.push({type:e.type,d:+_bladeP.distanceTo(camera.position).toFixed(3),
        a:+(o.material.opacity||0).toFixed(3)});
    }
  }
  return out;
};
window.KF.debugView=()=>{
  const v=curV();
  return {fov:+camera.fov.toFixed(2),near:camera.near,
    roll:+camera.rotation.z.toFixed(4),adsK:+S.adsK.toFixed(3),
    shoulder:S.shoulder,shK:+S.shK.toFixed(3),
    cam:[+camera.position.x.toFixed(3),+camera.position.y.toFixed(3),+camera.position.z.toFixed(3)],
    gun:{pos:[+v.group.position.x.toFixed(3),+v.group.position.y.toFixed(3),+v.group.position.z.toFixed(3)],
         rot:[+v.group.rotation.x.toFixed(3),+v.group.rotation.y.toFixed(3),+v.group.rotation.z.toFixed(3)],
         rigY:+v.rig.rotation.y.toFixed(3),
         muzzleWorld:v.muzzle.getWorldPosition(new T.Vector3()).toArray().map(n=>+n.toFixed(3))},
    post:{ads:P.params.ads,speed:P.params.speed,lens:P.params.lens},
    landKick:+S.landKick.toFixed(3),viewKick:+S.viewKick.toFixed(3),
    shake:+S.shake.toFixed(3),kickYaw:+S.kickYaw.toFixed(4),
    kickPitch:+S.kickPitch.toFixed(4),recoilPitch:+S.recoilPitch.toFixed(4),
    sway:[+S.swayVX.toFixed(4),+S.swayVY.toFixed(4)]};
};
/* how much of the central viewing band the held view weapon actually covers:
   35 rays through the band, hit-tested against the real viewmodel meshes */
window.KF.debugViewAim=()=>{
  camera.updateMatrixWorld(true);
  const v=S.view.find(o=>o.group.visible);
  if(!v)return 0;
  const ray=new T.Raycaster(),ndc=new T.Vector2();
  let hit=0,total=0;
  for(let i=0;i<7;i++)for(let j=0;j<5;j++){
    ndc.set((.35+(i+.5)/7*.35)*2-1,1-(.20+(j+.5)/5*.50)*2);
    ray.setFromCamera(ndc,camera);
    if(ray.intersectObject(v.group,true).length)hit++;
    total++;
  }
  return +(hit/total).toFixed(3);
};
/* --- squad UI / wave transition / zed-time ability probes --- */
window.KF.debugTagInfo=()=>S.allies.map(a=>({
  name:a.name,text:!!a.vis.tag.sprite.userData.text,
  scale:[+a.vis.tag.sprite.scale.x.toFixed(2),+a.vis.tag.sprite.scale.y.toFixed(2)],
  canvas:[a.vis.tag.sprite.material.map.image.width,a.vis.tag.sprite.material.map.image.height],
  sprites:(function(){let n=0;a.root.traverse(o=>{if(o.isSprite)n++;});return n;})()
}));
window.KF.debugZtAb=()=>({
  active:S.ztAb.active,shield:+S.ztAb.shield.toFixed(1),
  rings:S.ztAb.rings.length,marks:S.ztAb.marks.size,
  markedZeds:S.zeds.filter(z=>z.marked).length,
  dome:!!S.ztAb.dome,domeMeshes:S.ztAb.dome?S.ztAb.dome.children.length:0,
  abilityPanel:!!(D.ztAbilities&&D.ztAbilities.classList.contains('on')),
  hud:document.getElementById('squadBox').textContent
});
window.KF.debugEndZt=()=>{S.ztActive=0;S.ztCooldown=0;endZtAbilities();
  D.ztOverlay.classList.remove('on');P.params.zed=0;return S.ztAb.active;};
window.KF.debugHurtPlayer=(d)=>{hurtPlayer(d,new T.Vector3(0,0,10));
  return {hp:+player.hp.toFixed(1),armor:+player.armor.toFixed(1),shield:+S.ztAb.shield.toFixed(1)};};
window.KF.debugClearWave=()=>{
  S.zeds.slice().forEach(e=>scene.remove(e.root));S.zeds=[];rebuildHits();
  S.wave=Math.max(1,S.wave);S.waveActive=true;S.queue=[];
  updateWave(.05);
  return {mode:S.mode,traderOpenAt:+S.traderOpenAt.toFixed(2),
    waveClear:!!(D.waveClear&&D.waveClear.classList.contains('on'))};
};
window.KF.debugTickTrader=(sec)=>{
  S.t+=sec;updateWave(.05);
  return {mode:S.mode,traderOpenAt:+S.traderOpenAt.toFixed(2),
    waveClear:!!(D.waveClear&&D.waveClear.classList.contains('on')),
    wcSec:document.getElementById('wcSec')?document.getElementById('wcSec').textContent:''};
};
window.KF.debugStepZtAb=(n)=>{for(let i=0;i<(n||1);i++)updateZtAbilities(.05);
  return {rings:S.ztAb.rings.length,marks:S.ztAb.marks.size,
    shield:+S.ztAb.shield.toFixed(1),healT:+S.ztAb.healT.toFixed(2)};};
window.KF.debugMarkMul=()=>S.zeds.filter(z=>!z.dead).map(z=>({
  type:z.type,marked:!!z.marked,mul:+markMul(z).toFixed(2)}));
window.KF.debugFreezeZtFx=(k)=>{
  const ab=S.ztAb;ab.freeze=true;
  ab.rings.forEach(r=>{r.life=r.maxLife*(1-U.clamp(k===undefined?.62:k,0,1));});
  return ab.rings.length;
};
window.KF.debugAllyProfiles=()=>S.allies.map(a=>({name:a.name,react:a.def.react,
  aim:a.def.aim,tempo:a.def.tempo,stride:+a.speed.toFixed(2),acc:a.def.acc,
  think:+a.think.toFixed(3),fireCd:+a.fireCd.toFixed(3),dps:+(a.def.dmg*a.def.rate*a.def.acc).toFixed(1),
  yaw:+a.root.rotation.y.toFixed(3),moving:a.moving}));
window.KF.debugZt=()=>({charge:S.ztCharge,active:S.ztActive});
window.KF.debugHint=()=>({text:document.getElementById('squadHint').textContent,
  opacity:document.getElementById('squadHint').style.opacity});
window.KF.debug=()=>({mode:S.mode,wave:S.wave,queue:S.queue.length,zeds:S.zeds.length,
  allies:S.allies.length,squadKills:S.squadKills,down:S.allies.filter(a=>a.down).length,
  alive:S.zeds.filter(z=>!z.dead).length,ammo:curW().ammo,hp:player.hp,armor:player.armor,dosh:S.dosh,
  yaw:player.yaw,pitch:player.pitch,locked:document.pointerLockElement===canvas,
  pointerX:S.pointerX,hadLock:S.hadLock,lockFailed:S.lockFailed,
  firing:S.mouse.down,ads:S.mouse.right,wpn:curW().id,reloading:S.reloading,
  damageFlash:+S.damageFlash.toFixed(3),hurtChain:+S.hurtChain.toFixed(2),
  keys:Object.keys(S.keys).filter(k=>S.keys[k])});

/* muzzle light */
const muzzleLight=new T.PointLight(0xffb765,0,8,2);camera.add(muzzleLight);S.muzzleLight=muzzleLight;
/* 视图武器专用冷补光：让枪身金属层次在夜景里读得出来，同时照亮贴脸的 Zed */
const viewLight=new T.PointLight(0xbcd6f0,1.15,3.4,2);
viewLight.position.set(.38,-.12,-.55);camera.add(viewLight);
const flashLight=new T.SpotLight(0xdfe9f0,0,42,Math.PI/7,.45,1.4);
flashLight.position.set(0,0,0);flashLight.target.position.set(0,0,-10);
camera.add(flashLight);camera.add(flashLight.target);S.flashLight=flashLight;

/* ============================== DOM ============================== */
const D={
  loading:$('loading'),menu:$('menu'),hud:$('hud'),trader:$('trader'),pause:$('pause'),end:$('end'),
  hpFill:$('hpFill'),armorFill:$('armorFill'),hpNum:$('hpNum'),
  wpnName:$('wpnName'),ammoMag:$('ammoMag'),ammoReserve:$('ammoReserve'),wpnStrip:$('wpnStrip'),
  waveNum:$('waveNum'),waveBar:$('waveBar'),zedsLeft:$('zedsLeft'),dosh:$('dosh'),
  ztBar:$('ztBar'),ztBox:$('ztBox'),killfeed:$('killfeed'),
  crosshair:$('crosshair'),hitmarker:$('hitmarker'),flashDmg:$('flashDmg'),flashHeal:$('flashHeal'),
  bossBox:$('bossBox'),bossFill:$('bossFill'),bossName:$('bossName'),
  banner:$('banner'),bannerBig:$('bannerBig'),bannerSmall:$('bannerSmall'),
  ztOverlay:$('ztOverlay'),interact:$('interact'),
  traderItems:$('traderItems'),traderDosh:$('traderDosh'),traderTimer:$('traderTimer'),
  endTitle:$('endTitle'),endStats:$('endStats'),btnPopout:$('btnPopout'),dmgDirs:$('dmgDirs'),
  squad:$('squadBox'),squadHint:$('squadHint'),
  waveClear:$('waveClear'),wcSec:$('wcSec'),ztAbilities:$('ztAbilities'),mc:$('mc')
};
function show(el,on){ el.classList.toggle('hidden',!on); }

/* ============================== INPUT ============================== */
const SENS=.0021;
/* single place to wipe every transient input state */
function clearInput(){
  S.mouse.down=false;S.mouse.right=false;S.mouse.pressed=false;
  S.keys={};S.lastMX=undefined;S.lastMY=undefined;
  S.pointerX=0;S.pointerY=0;S.freeX=0;S.freeY=0;
  S.touch.mx=0;S.touch.my=0;S.touch.fire=false;S.touch.ads=false;S.touch.sprint=false;
  if(D.squadHint)D.squadHint.style.opacity=0;
}
/* unified action + aim state so keyboard, mouse and touch share one path */
function firing(){return S.mouse.down||S.touch.fire;}
function adsing(){return S.mouse.right||S.touch.ads;}
function applyLook(dx,dy){
  const s=SENS*(S.ads?.62:1);
  player.yaw-=dx*s;
  player.pitch=U.clamp(player.pitch-dy*s,-1.42,1.42);
  S.swayX=U.clamp(S.swayX-dx*.00055,-.045,.045);
  S.swayY=U.clamp(S.swayY+dy*.00045,-.04,.04);
}
document.addEventListener('mousemove',e=>{
  /* real touch devices are driven by js/mobile.js; ignore synthesized mouse
     events so a tap cannot produce a fake look delta or pointer-lock call */
  if(S.mode!=='playing'||TOUCH_REAL)return;
  const dx=e.movementX||0,dy=e.movementY||0;
  if(document.pointerLockElement===canvas){applyLook(dx,dy);return;}
  /* pointer lock unavailable: turn ONLY on genuine mouse motion; no idle drift.
     Arrow keys below provide unlimited turning once the cursor hits the edge. */
  let ddx=dx,ddy=dy;
  if(S.lastMX!==undefined){
    const cx=e.clientX-S.lastMX,cy=e.clientY-S.lastMY;
    if(Math.abs(cx)<160&&Math.abs(cy)<160){ddx=cx;ddy=cy;}
  }
  S.lastMX=e.clientX;S.lastMY=e.clientY;
  const r=canvas.getBoundingClientRect();
  S.pointerX=U.clamp(((e.clientX-r.left)/r.width-.5)*2,-1,1);
  S.pointerY=U.clamp(((e.clientY-r.top)/r.height-.5)*2,-1,1);
  applyLook(U.clamp(ddx,-120,120)*.85,U.clamp(ddy,-120,120)*.85);
});
document.addEventListener('mouseleave',()=>{S.lastMX=undefined;S.lastMY=undefined;});
canvas.addEventListener('mouseleave',()=>{
  S.mouse.down=false;S.mouse.right=false;S.mouse.pressed=false;
});
window.addEventListener('blur',clearInput);
document.addEventListener('visibilitychange',()=>{if(document.hidden)clearInput();});
canvas.addEventListener('mousedown',e=>{
  if(S.mode!=='playing'||TOUCH_REAL)return;
  if(document.pointerLockElement!==canvas){
    lock();
    /* The click that only restores mouse look must not spend a round or
       trigger ADS: a player who just resumed would otherwise "shoot to aim". */
    if(S.hadLock)return;
  }
  if(e.button===0){S.mouse.down=true;S.mouse.pressed=true;}
  if(e.button===2)S.mouse.right=true;
});
document.addEventListener('mouseup',e=>{
  if(e.button===0){S.mouse.down=false;S.mouse.pressed=false;}
  if(e.button===2)S.mouse.right=false;
});
document.addEventListener('pointercancel',()=>{S.mouse.down=false;S.mouse.right=false;S.mouse.pressed=false;});
canvas.addEventListener('contextmenu',e=>e.preventDefault());
document.addEventListener('keydown',e=>{
  const k=e.code;
  if(S.mode==='playing')S.keys[k]=true;   /* never retain keys outside play */
  /* a quick ESC -> ESC resume can land inside the browser's post-unlock
     cooldown; the next key press is another clean chance to regain mouse look */
  if(S.mode==='playing'&&S.hadLock&&document.pointerLockElement!==canvas)lock();
  if(S.mode==='playing'&&['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Tab'].includes(k))e.preventDefault();
  if(S.mode==='trader'&&(k==='Enter'||k==='NumpadEnter')){closeTrader();return;}
  if(k==='Escape'){
    if(S.mode==='playing')pauseGame();
    else if(S.mode==='paused')resume();
    return;
  }
  if(S.mode!=='playing')return;
  if(/^Digit[0-9]$/.test(k))switchWeapon(k==='Digit0'?9:(+k.slice(5))-1);
  if(k==='KeyR')startReload();
  if(k==='KeyQ')useMed();
  if(k==='KeyG')throwGrenade();
  if(k==='KeyF')toggleFlash();
  if(k==='KeyV'&&!e.repeat){S.shoulder=!S.shoulder;A.switchW();}
  /* E is shared: near a downed squadmate it is hold-to-revive, otherwise Zed-Time */
  if(k==='KeyE'&&!S.reviveTarget)tryZedTime();
});
document.addEventListener('keyup',e=>{S.keys[e.code]=false;});
/* mouse wheel cycles through unlocked weapons only */
document.addEventListener('wheel',e=>{
  if(S.mode!=='playing')return;
  e.preventDefault();
  const slots=S.wpn.map((w,i)=>w.unlocked?i:-1).filter(i=>i>=0);
  if(slots.length<2)return;
  let at=slots.indexOf(S.cur);if(at<0)at=0;
  switchWeapon(slots[(at+(e.deltaY>0?1:-1)+slots.length)%slots.length]);
},{passive:false});
function pauseGame(){
  if(S.mode!=='playing')return;
  S.mode='paused';show(D.pause,true);clearInput();
  if(document.pointerLockElement===canvas)document.exitPointerLock();
}
let wasLocked=false;
document.addEventListener('pointerlockchange',()=>{
  const locked=document.pointerLockElement===canvas;
  if(locked){S.hadLock=true;S.lockFailed=false;clearRelock();}
  /* Chrome also emits an "unlocked" change while a re-lock attempt is refused.
     Only a real locked -> unlocked transition means the player pressed ESC;
     otherwise a failed retry would silently throw the game into pause. */
  else if(wasLocked&&S.mode==='playing'&&S.hadLock)pauseGame();
  wasLocked=locked;
});
function onLockFail(){
  S.lockFailed=true;
  /* only players who already had mouse look need a recovery path; the pure
     embedded-preview fallback (hadLock=false) keeps its own hints/controls */
  if(!relockTimers.length&&S.hadLock&&S.mode==='playing')relock();
}
document.addEventListener('pointerlockerror',onLockFail);
function resizeView(){
  camera.aspect=VW()/VH();camera.updateProjectionMatrix();
  renderer.setSize(VW(),VH());
  if(P.resize)P.resize();
}
window.addEventListener('resize',resizeView);
function key(k){return !!S.keys[k];}
function lock(){
  if(TOUCH_REAL)return;
  try{
    const p=canvas.requestPointerLock();
    if(p&&typeof p.catch==='function')p.catch(onLockFail);
  }catch(e){onLockFail();}
}
/* Chrome refuses requestPointerLock for roughly a second after an unlock, so
   the single attempt in resume() fails when ESC is tapped twice quickly. Retry
   a few times instead of leaving the game in play with the fallback look
   handler (where the cursor stops turning at the screen edge). */
let relockTimers=[];
function clearRelock(){relockTimers.forEach(clearTimeout);relockTimers=[];}
function relock(){
  clearRelock();
  if(TOUCH_REAL||S.mode!=='playing'||document.pointerLockElement===canvas)return;
  [220,560,1000,1500,2000].forEach(ms=>{
    relockTimers.push(setTimeout(()=>{
      if(S.mode==='playing'&&!TOUCH_REAL&&document.pointerLockElement!==canvas)lock();
    },ms));
  });
}

/* ======================= TOUCH BRIDGE (js/mobile.js) =======================
   All phone input funnels through here so keyboard/mouse and touch share the
   exact same combat code paths (fire, reload, Zed-Time, revive, weapons). */
window.KF.mobile={
  enabled:TOUCH,
  mode:()=>S.mode,
  resize:resizeView,
  look:(dx,dy)=>{if(S.mode==='playing')applyLook(dx,dy);},
  setMove:(x,y)=>{S.touch.mx=U.clamp(x,-1,1);S.touch.my=U.clamp(y,-1,1);},
  setFire:(on)=>{S.touch.fire=!!on;if(on)S.mouse.pressed=true;},
  setAds:(on)=>{S.touch.ads=!!on;},
  setSprint:(on)=>{S.touch.sprint=!!on;},
  /* one-shot resync used by mobile.js every frame (also survives clearInput) */
  hold:(o)=>{
    S.touch.mx=o.mx||0;S.touch.my=o.my||0;
    S.touch.fire=!!o.fire;S.touch.ads=!!o.ads;S.touch.sprint=!!o.sprint;
  },
  key:(code,down)=>document.dispatchEvent(
    new KeyboardEvent(down?'keydown':'keyup',{code,bubbles:true})),
  cycleWeapon:(dir)=>{
    const slots=S.wpn.map((w,i)=>w.unlocked?i:-1).filter(i=>i>=0);
    if(slots.length<2)return S.cur;
    let at=slots.indexOf(S.cur);if(at<0)at=0;
    const next=slots[(at+dir+slots.length*4)%slots.length];
    switchWeapon(next);return S.cur;
  },
  state:()=>{
    const rs=renderer.getSize(new T.Vector2());
    return {mode:S.mode,touch:TOUCH,real:TOUCH_REAL,
      portrait:!!(window.KF_VIEW&&KF_VIEW.isPortrait()),
      rotated:document.documentElement.classList.contains('force-landscape'),
      w:VW(),h:VH(),renderer:[rs.x,rs.y],aspect:+camera.aspect.toFixed(4),
      move:[+S.touch.mx.toFixed(3),+S.touch.my.toFixed(3)],
      fire:S.touch.fire,ads:S.touch.ads,sprint:S.touch.sprint,
      yaw:+player.yaw.toFixed(4),pitch:+player.pitch.toFixed(4),
      ammo:curW().ammo,wpn:curW().id,
      mcVisible:!!(D.mc&&!D.mc.classList.contains('hidden'))};
  }
};
window.KF.debugMobile=()=>window.KF.mobile.state();

/* ============================== HELPERS ============================== */
function curW(){return S.wpn[S.cur];}
function curV(){return S.view[S.cur];}
/* armoured zeds soak body shots; the head stays the weak spot */
function zedMul(z,head){return head?1:(1-(z.def.armor||0));}
/* pick a representative hit surface for damage sources without a ray hit */
function destMesh(z,wantHead){
  const hs=z.vis.hits;
  return hs.find(m=>!m.userData.detached&&
    (wantHead?m.userData.part==='head':m.userData.limb&&m.userData.limb!=='torso'))||hs[0];
}
function forwardVec(out){return out.set(-Math.sin(player.yaw),0,-Math.cos(player.yaw));}
function rightVec(out){return out.set(Math.cos(player.yaw),0,-Math.sin(player.yaw));}
const _f=new T.Vector3(),_r=new T.Vector3(),_tmp=new T.Vector3(),_v2=new T.Vector2();
const ray=new T.Raycaster();

function banner(big,small,color){
  D.bannerBig.innerHTML=big;D.bannerSmall.textContent=small||'';
  if(color)D.bannerBig.style.color=color;else D.bannerBig.style.color='';
  D.banner.classList.remove('show');void D.banner.offsetWidth;D.banner.classList.add('show');
}
function feed(text,cls){
  const d=document.createElement('div');d.innerHTML=text;if(cls)d.className=cls;
  D.killfeed.appendChild(d);
  setTimeout(()=>{if(d.parentNode)d.parentNode.removeChild(d);},3500);
  while(D.killfeed.children.length>7)D.killfeed.removeChild(D.killfeed.firstChild);
}
function hitmarker(head){
  S.hitmarkerT=.18;S.hitmarkerHead=head;
  D.hitmarker.classList.toggle('head',head);
}
function rebuildHits(){
  S.hitMeshes.length=0;
  /* detached limbs are still in vis.hits but must not be shootable any more */
  for(const z of S.zeds)if(!z.dead)for(const m of z.vis.hits)
    if(!m.userData.detached)S.hitMeshes.push(m);
}

/* A zed that reaches the camera has its hit boxes wrapped around the ray
   origin. Front-face culling then makes the hitscan leave without any
   intersection, while the zed's own distance check still hurts the player.
   Two guards fix this as a pair:
     - separateFromPlayer() keeps a hard minimum horizontal gap every frame
     - pointBlankZed() gives hitscan a short forward cone as a fallback    */
function zedGap(e){return U.clamp(1.02+e.vis.radius*.55,1.25,1.75);}
function separateFromPlayer(e){
  const dx=e.pos.x-player.pos.x,dz=e.pos.z-player.pos.z;
  let d=Math.hypot(dx,dz);
  const gap=zedGap(e);
  if(d>=gap)return;
  if(d<.001){
    /* exactly on top of the player: pick a stable side from its facing */
    const a=e.root.rotation.y;
    e.pos.x=player.pos.x+Math.sin(a)*gap;
    e.pos.z=player.pos.z+Math.cos(a)*gap;
  }else{
    const k=gap/d;
    e.pos.x=player.pos.x+dx*k;
    e.pos.z=player.pos.z+dz*k;
  }
  W.resolveCircle(e.pos,e.vis.radius*.72);
  /* a wall may push it back inside the gap; clamp to the FULL gap once more.
     The camera staying clear outranks strict wall collision here — a zed
     overlapping the player can hurt them while being unshootable. */
  const nx=e.pos.x-player.pos.x,nz=e.pos.z-player.pos.z,nd=Math.hypot(nx,nz);
  if(nd<gap&&nd>.001){
    e.pos.x=player.pos.x+nx/nd*gap;
    e.pos.z=player.pos.z+nz/nd*gap;
  }
  e.root.position.copy(e.pos);
}
/* A zed pinned at the 1.25m contact gap is an opaque wall across the crosshair:
   it hides the Zeds behind it and the point of aim itself. Fade only zeds that
   are BOTH close and in front of the camera, reusing the per-instance setAlpha()
   that stealth/death fades already use. Gap, hit boxes, damage and AI are
   untouched, so close-range combat plays exactly the same. */
const _fadeDir=new T.Vector3(),_bladeP=new T.Vector3();
/* A slasher / scrake / gorefast standing 2-3 m out still holds a ~1.2 m steel
   blade almost against the lens. cameraFade() measures distance from the ROOT,
   so those blades stay bright and lay a white/orange plank across the aim area
   (see the round-17 deterministic probe). Fade just the blade MATERIALS by
   their own distance to the eye, multiplied by the body's current alpha.
   Purely render-side: geometry, scale, hit boxes, damage and AI unchanged. */
function bladeFade(e,alpha){
  const list=e.vis.bladeMeshes;
  if(!list||!list.length)return;
  const k=U.clamp(alpha,0,1);
  for(const o of list){
    const m=o.material;
    if(o.userData.bladeBase===undefined){
      o.userData.bladeBase=m.opacity===undefined?1:m.opacity;
      o.userData.bladeWasTransparent=!!m.transparent;
    }
    o.getWorldPosition(_bladeP);
    const dd=_bladeP.distanceTo(camera.position);
    const b=U.clamp((dd-1.25)/1.45,0,1);
    m.opacity=o.userData.bladeBase*b*b*k;
    m.transparent=o.userData.bladeWasTransparent||m.opacity<.999;
  }
}
function zedBaseAlpha(e){
  if(!e.def.stealth)return 1;
  return U.clamp((e.bossCloaked?.10:(e.stealthAlpha===undefined?.42:e.stealthAlpha))
    +Math.sin(S.gameT*2.2+e.seed)*.06,0,1);
}
function cameraFade(e){
  camera.getWorldDirection(_fadeDir);
  const dx=e.pos.x-camera.position.x,dz=e.pos.z-camera.position.z;
  const d=Math.hypot(dx,dz)||.001;
  const dot=(dx*_fadeDir.x+dz*_fadeDir.z)/d;
  const align=U.clamp((dot-.15)/.40,0,1);
  /* At the 1.25m contact gap a zed's body + arms span nearly the whole FOV.
     Even a .18 floor stacked several translucent panels into a red plate; and
     gating the fade on how well the zed aligns with the aim direction was not
     enough either — a zed 75deg off-axis still sweeps a torso across the
     centre of the screen at that range. Distance therefore owns the fade now,
     with only a small alignment bias. A linear ramp still left .27-.47 alpha
     at 1.4-1.6m, where a torso already covers most of the screen, so the
     ramp is eased: hidden through ~1.6m, back to solid at ~2.05m. Alpha stays
     continuous so there is no pop; gap, hit boxes, damage and AI are
     untouched (Raycaster uses the explicit S.hitMeshes list). */
  const near=U.clamp((d-1.20)/.85,0,1);
  const a=U.clamp(Math.pow(near,2.6)*(1-(1-align)*.15),0,1);
  const hidden=a<=.12;
  if(hidden!==!!e.camHidden){e.camHidden=hidden;e.vis.root.visible=!hidden;}
  if(e.dead){
    /* A zed killed at the contact gap used to pop straight from an invisible
       ghost to a fully opaque corpse: the dead branch handed alpha back to
       zedBaseAlpha() on the very next frame, and the fallen torso stayed on
       screen for 3.2s as a red plate. Keep the same distance fade for corpses
       and multiply it by the existing death fade (animateZed owns alpha from
       deadT 1.7s). At normal range nothing changes: death fade still owns it. */
    if(a>=.999){e.fadeA=undefined;bladeFade(e,1);return;}
    e.fadeA=a;
    const death=e.deadT>1.7?U.clamp(1-(e.deadT-1.7)/1.3,0,1):1;
    const alpha=zedBaseAlpha(e)*death*a;
    e.vis.setAlpha(alpha);
    e.vis.shadow.material.opacity=.42*death*a;
    bladeFade(e,alpha);
    return;
  }
  if(a>=.999&&e.fadeA===undefined){bladeFade(e,1);return;}
  e.fadeA=a>=.999?undefined:a;
  const alpha=zedBaseAlpha(e)*a;
  e.vis.setAlpha(alpha);
  bladeFade(e,alpha);
}
const _pbDir=new T.Vector3(),_pbTo=new T.Vector3(),_pbP=new T.Vector3();
function pointBlankZed(){
  camera.getWorldDirection(_pbDir);
  let best=null,bestDot=.30;
  for(const z of S.zeds){
    if(z.dead)continue;
    _pbP.set(z.pos.x,1.15,z.pos.z);
    _pbTo.copy(_pbP).sub(camera.position);
    const d=_pbTo.length();
    if(d<.04||d>2.8)continue;
    const dot=_pbTo.dot(_pbDir)/d;
    if(dot>bestDot){bestDot=dot;best={z:z,point:_pbP.clone()};}
  }
  return best;
}

/* ============================== WEAPONS ============================== */
function switchWeapon(i){
  if(i<0||i>=S.wpn.length||i===S.cur||S.mode!=='playing')return;
  if(!S.wpn[i].unlocked){feed('<span style="color:#ff6a4a">武器未解锁 — 到商人处购买</span>');return;}
  S.view[S.cur].group.visible=false;S.cur=i;S.view[i].group.visible=true;
  S.reloading=false;S.reloadEnd=0;S.mouse.pressed=false;S.recoil=0;S.kick=0;A.switchW();updateAmmoHUD();
}
function startReload(){
  const w=curW();if(w.kind==='melee'||S.reloading)return;
  if(w.ammo>=w.mag||w.reserve<=0)return;
  S.reloading=true;S.reloadEnd=S.t+w.reload;A.reload();
}
function finishReload(){
  const w=curW(),need=w.mag-w.ammo,take=Math.min(need,w.reserve);
  w.ammo+=take;w.reserve-=take;S.reloading=false;updateAmmoHUD();
}
function useMed(){
  if(S.medCd>0||player.hp>=100)return;
  S.medCd=9*S.medCdMul;player.hp=Math.min(100,player.hp+42);
  S.healFlash=1;A.heal();feed('<span style="color:#7fe0a0">+ 治疗针 / HEAL</span>');
}
function toggleFlash(){
  S.flashOn=!S.flashOn;S.flashLight.intensity=S.flashOn?3.6:0;A.dryFire();
}
function throwGrenade(){
  if(S.grenadesLeft<=0||S.t<S.nextFire)return;
  S.grenadesLeft--;S.nextFire=S.t+.55;
  const g=KF.makeProjectile('grenade');
  const p=player.pos.clone().addScaledVector(forwardVec(_f),.7);p.y-= .12;
  g.position.copy(p);scene.add(g);
  const v=forwardVec(_f).clone().multiplyScalar(19);v.y=7.5;
  S.grenades.push({mesh:g,vel:v,fuse:2.35});
  A.slash();
}
function tryZedTime(){
  if(S.ztCharge<100||S.ztActive>0)return;
  S.ztCharge=0;S.ztActive=5.5;S.ztCooldown=8;A.zedTime(true);
  D.ztOverlay.classList.add('on');
  activateZtAbilities();
  feed('<span style="color:#8fd0ff">ZED-TIME 激活 · 小队能力展开</span>');
}
function addZt(v){
  if(S.ztActive>0||S.ztCooldown>0)return;
  S.ztCharge=U.clamp(S.ztCharge+v,0,100);
  if(S.ztCharge>=100)tryZedTime();
}

function muzzleFlash(strength){
  const v=curV();
  v.flashCore.material.opacity=U.rand(.85,1);v.flashStar.material.opacity=U.rand(.7,1);
  v.muzzle.rotation.z=Math.random()*6.28;
  v.muzzle.scale.setScalar(U.rand(.85,1.25)*strength);
  S.flashT=.055;
  /* muzzle now lives under the 180deg rig: its local position is NOT camera
     space. Convert the real world muzzle back into camera local coordinates. */
  camera.updateMatrixWorld(true);
  v.muzzle.getWorldPosition(viewTmp);camera.worldToLocal(viewTmp);
  muzzleLight.position.copy(viewTmp);
  muzzleLight.intensity=3.4*strength;
}
function fire(){
  const w=curW();
  if(S.reloading||S.t<S.nextFire)return;
  if(w.kind==='melee'){
    S.nextFire=S.t+1/w.rate;S.recoil+=w.recoil;S.kick+=.5;A.slash();
    meleeSwing();return;
  }
  if(w.ammo<=0){A.dryFire();S.nextFire=S.t+.3;startReload();return;}
  w.ammo--;S.nextFire=S.t+1/w.rate;
  const k=Math.random()<.5?1:-1;
  S.recoil+=w.recoil;S.kick+=w.recoil*5;S.shake+=w.recoil*1.6;
  S.recoilPitch=U.clamp(S.recoilPitch+w.recoil*.13,0,.32);
  S.swayY+=w.recoil*.10;
  muzzleFlash(w.kind==='shotgun'?1.45:(w.kind==='flame'?.35:(w.kind==='explosive'?1.8:1)));
  A.shot(w.kind);
  updateAmmoHUD();

  /* special weapons bypass the hitscan loop entirely */
  if(w.kind==='explosive'){launchRocket(w);return;}
  if(w.kind==='flame'){flameCone(w);return;}

  camera.updateMatrixWorld(true);
  /* The view model sits almost on top of the camera in world space, so a
     tracer starting there projects onto the crosshair as a dot. Use the
     on-screen muzzle position in camera space instead: a real visible streak
     runs from the lower-right gun up to the point of aim. */
  const muzzleWorld=new T.Vector3(.85,-.50,-1.1);
  camera.localToWorld(muzzleWorld);
  for(const z of S.zeds)if(!z.dead)z.root.updateMatrixWorld(true);
  const isAds=S.ads||adsing();
  const spread=w.spread*(isAds?.42:1)*(1+Math.min(S.recoil*2.2,.9));
  const dmgScale=S.dmgMul*(S.ztActive>0?1.35:1);
  const tracerLen=Math.min(w.range,34);
  let anyHead=false,anyHit=false,anySever=false;
  for(let i=0;i<w.pellets;i++){
    const ox=(Math.random()-.5)*spread*2,oy=(Math.random()-.5)*spread*2;
    ray.setFromCamera(_v2.set(ox,oy),camera);
    ray.far=w.range;
    const hits=ray.intersectObjects(S.hitMeshes,false);
    let target=null,point=null;
    for(const h of hits){
      if(h.distance>w.range)break;
      target=h.object;point=h.point;break;
    }
    /* point-blank fallback: the camera is inside the zed's hit boxes, so
       front-face culling produced no ray hit at all */
    if(!target){
      const pb=pointBlankZed();
      if(pb){
        const body=pb.z.vis.hits.find(h=>h.userData.part!=='head')||pb.z.vis.hits[0];
        if(body){target=body;point=pb.point;S.pointBlankHits++;}
      }
    }
    /* a visible round leaves the view-model muzzle and ends at the impact */
    if(i<3){
      const end=point?point.clone():ray.ray.origin.clone()
        .addScaledVector(ray.ray.direction,tracerLen);
      /* cap the streak: a 100 m line reads as a laser beam, not a bullet */
      if(muzzleWorld.distanceTo(end)>tracerLen)
        end.copy(muzzleWorld).addScaledVector(ray.ray.direction,tracerLen);
      addPlayerTracer(muzzleWorld,end,w.kind);
    }
    if(!target)continue;
    const z=target.userData.zed;
    if(!z||z.dead)continue;
    const head=target.userData.part==='head';
    let dmg=w.dmg*dmgScale*(head?w.headMul:1)*zedMul(z,head)*markMul(z);
    if(z.def.boss)dmg*=.82;
    if(head){anyHead=true;z.vis.setFlash(1);A.headshot();addZt(11);S.headshots++;
      P.params.hit=1;S.shake+=.17;}
    else {z.vis.setFlash(.55);A.hit();}
    anyHit=true;
    z.hp-=dmg;
    /* voxel destruction: chip the exact struck region, then sever the limb
       when that region's own durability is gone */
    const broke=KF.dest.hit(z,target,point,dmg,head,i<4);
    if(broke&&broke.detached){anySever=true;addZt(4);
      feed('<span style="color:#ff8a4a">肢体断裂 / LIMB SEVERED</span>');}
    z.flash=.16;z.stagger=Math.max(z.stagger,head?.16:.07);
    const armored=!head&&!!z.def.armor;
    KF.fx.burst(point,head?16:(armored?10:8),head?0xb0140c:(armored?0xa8c8dc:0x7d0b08),
      head?3.4:2.2,head?.13:.085,head?1.0:.65);
    if(head)W.addBloodDecal(point.x+U.rand(-.5,.5),point.z+U.rand(-.5,.5),U.rand(.8,1.5));
    if(z.hp<=0)killZed(z,head,point);
  }
  if(anyHit){hitmarker(anyHead||anySever);rebuildHits();}
  if(anyHead)feed('<b>爆头 / HEADSHOT</b>','hs');
}
function meleeSwing(){
  const w=curW(),reach=w.range||2.7,origin=player.pos,scale=S.dmgMul*(S.ztActive>0?1.35:1);
  S.swingT=.30;
  let touched=false,anyHead=false;
  for(const z of S.zeds){
    /* horizontal distance only — player.pos.y is eye height, zed pos.y is floor */
    if(z.dead||Math.hypot(z.pos.x-origin.x,z.pos.z-origin.z)>reach)continue;
    const head=z.hp<z.maxHp*.4;
    const md=w.dmg*scale*(head?w.headMul:1)*zedMul(z,head)*markMul(z);
    z.hp-=md;
    KF.dest.hit(z,destMesh(z,head),z.pos.clone().setY(1.15),md,head);
    z.flash=.2;z.stagger=.25;z.vis.setFlash(.8);
    KF.fx.burst(z.pos.clone().setY(1.2),14,0xa01008,2.8,.11,.8);
    touched=true;if(head)anyHead=true;
    if(z.hp<=0)killZed(z,head,z.pos.clone().setY(1.2));
  }
  if(touched){hitmarker(anyHead);A.hit();addZt(anyHead?10:4);rebuildHits();}
}

/* ---------- special weapons: rocket + flamethrower ---------- */
function launchRocket(w){
  camera.updateMatrixWorld(true);
  const dir=new T.Vector3();camera.getWorldDirection(dir);
  const g=KF.makeProjectile('rpg');
  const start=camera.position.clone().addScaledVector(dir,1.6);
  g.position.copy(start);scene.add(g);
  const vel=dir.clone().multiplyScalar(30);vel.y+=1.2;
  S.projectiles.push({mesh:g,vel,dmg:w.dmg,blast:w.blast||6.5,kind:'rpg',owner:'player',life:3.2});
}
function blastZeds(pos,radius,dmg){
  let touched=false;
  for(const z of S.zeds){
    if(z.dead)continue;
    const d=Math.hypot(z.pos.x-pos.x,z.pos.z-pos.z);
    if(d>radius)continue;
    const falloff=1-U.clamp(d/radius,0,1)*.62;
    const bd=dmg*falloff*S.dmgMul*zedMul(z,false)*markMul(z);
    z.hp-=bd;
    KF.dest.hit(z,destMesh(z,false),z.pos.clone().setY(1.1),bd,false);
    z.flash=.3;z.stagger=.32;z.vis.setFlash(.9);
    KF.fx.burst(z.pos.clone().setY(1.0),12,0xff8a20,3.2,.10,.75);
    touched=true;
    if(z.hp<=0)killZed(z,false,z.pos.clone().setY(1));
  }
  if(touched){hitmarker(false);rebuildHits();}
}
function flameCone(w){
  camera.updateMatrixWorld(true);
  const dir=new T.Vector3();camera.getWorldDirection(dir);dir.y=0;dir.normalize();
  const origin=camera.position.clone(),cosLim=Math.cos(.46);
  const scale=S.dmgMul*(S.ztActive>0?1.35:1);
  let touched=false;
  for(const z of S.zeds){
    if(z.dead)continue;
    const to=z.pos.clone().sub(origin);to.y=0;
    const d=to.length();
    if(d>w.range||d<.01)continue;
    to.divideScalar(d);
    if(to.dot(dir)<cosLim)continue;
    const fd=w.dmg*scale*zedMul(z,false)*markMul(z);
    z.hp-=fd;
    KF.dest.hit(z,destMesh(z,false),z.pos.clone().setY(1.1),fd*.5,false);
    z.burn=Math.max(z.burn||0,w.burn||2.2);
    z.flash=.15;z.stagger=Math.max(z.stagger,.05);z.vis.setFlash(.45);
    KF.fx.burst(z.pos.clone().setY(1.0),3,0xff8a20,2.2,.09,.55);
    touched=true;
    if(z.hp<=0)killZed(z,false,z.pos.clone().setY(1));
  }
  if(touched){hitmarker(false);rebuildHits();}
  const jet=origin.clone().addScaledVector(dir,1.6);jet.y-=.35;
  KF.fx.burst(jet,10,0xff9a30,5.5,.10,.85,.55);
  /* short visible fire jets so the flamethrower reads as a stream too */
  camera.updateMatrixWorld(true);
  const mw=new T.Vector3(.85,-.50,-1.1);camera.localToWorld(mw);
  for(let i=0;i<3;i++){
    const d=dir.clone().applyAxisAngle(new T.Vector3(0,1,0),U.rand(-.28,.28));
    const end=origin.clone().addScaledVector(d,U.rand(4,w.range));
    end.y=origin.y-U.rand(.2,.8);
    addPlayerTracer(mw,end,'flame');
  }
}

/* ============================== ZEDS ============================== */
function pickSpawn(){
  const fx=-Math.sin(player.yaw),fz=-Math.cos(player.yaw);
  const facing=(x,z)=>{
    const dx=x-player.pos.x,dz=z-player.pos.z,d=Math.hypot(dx,dz)||1;
    return (dx*fx+dz*fz)/d>.12;
  };
  const cands=W.spawnPoints.filter(p=>{
    const d=Math.hypot(p.x-player.pos.x,p.z-player.pos.z);
    return d>12&&d<30&&facing(p.x,p.z);
  });
  if(cands.length&&Math.random()<.55)return U.pick(cands).clone();
  const dir=new T.Vector3(fx,0,fz).applyAxisAngle(new T.Vector3(0,1,0),(Math.random()-.5)*2.3);
  const r=U.rand(14,21);
  return new T.Vector3(U.clamp(player.pos.x+dir.x*r,-33,33),0,
                       U.clamp(player.pos.z+dir.z*r,-33,33));
}
function spawnZed(typeKey){
  const def=KF.ZTYPES[typeKey];
  const sp=pickSpawn();
  const vis=KF.buildZed(typeKey);
  const pos=new T.Vector3(sp.x+U.rand(-1.4,1.4),0,sp.z+U.rand(-1.4,1.4));
  vis.root.position.copy(pos);
  vis.root.rotation.y=Math.atan2(player.pos.x-pos.x,player.pos.z-pos.z);
  scene.add(vis.root);
  const hpMul=1+Math.pow(Math.max(0,S.wave-1),1.22)*.070;
  const e={
    type:typeKey,def,vis,pos,root:vis.root,
    hp:Math.round(def.hp*hpMul),maxHp:Math.round(def.hp*hpMul),
    speed:def.speed,dmg:def.dmg,dead:false,deadT:0,moving:true,seed:U.rand(0,100),burn:0,
    attackT:0,attackCd:U.rand(0,.7),flash:0,stagger:0,rage:false,rageTriggered:false,
    slowFactor:1,stealthAlpha:def.boss?1:(def.stealth?.42:1),bossCloaked:false,cloakTimer:U.rand(6,11),
    voiceCd:U.rand(1,7),strafe:Math.random()<.5?1:-1,dodgeT:0
  };
  for(const m of vis.hits)m.userData.zed=e;
  KF.dest.register(vis,e);
  S.zeds.push(e);
  rebuildHits();
  if(def.boss){show(D.bossBox,true);D.bossName.textContent=def.name;}
  if(S.zeds.filter(z=>!z.dead).length%7===0)A.monster(def.voice);
  return e;
}
function killZed(e,head,point,killer){
  if(e.dead)return;
  e.dead=true;e.deadT=0;e.moving=false;S.kills++;S.hitStop=.055;
  /* the final kill of a wave gets a longer freeze so the clear reads as a beat */
  if(S.waveActive&&S.queue.length===0&&S.zeds.filter(z=>!z.dead).length===0){
    S.hitStop=Math.max(S.hitStop,.22);
    P.params.hit=Math.max(P.params.hit,.55);
  }
  const dosh=Math.round(e.def.dosh*(head?1.25:1));
  S.dosh+=dosh;S.totalDosh+=dosh;
  A.kill();addZt(head?13:6);
  KF.fx.burst((point||e.pos).clone().setY(1.0),head?26:14,0x8c0c08,head?4.2:2.8,head?.15:.1,1.3);
  W.addBloodDecal(e.pos.x,e.pos.z,U.rand(1.1,2.4)*(e.def.scale||1));
  if(killer){killer.kills++;S.squadKills++;}
  feed('<b>+ £'+dosh+'</b> &nbsp;'+
    (killer?'<span style="color:'+killer.def.css+'">'+killer.name+'</span> → ':'')+
    e.def.name+(head?' <span style="color:#ff5b45">☠</span>':''));
  if(head)feed('<span style="color:#ff6a4a">DECAPITATION</span>','hs');
  if(e.def.bloat)poisonCloud(e.pos);
  /* cyst / gas crawler burst on death */
  if(e.def.deathBurst){
    const b=e.def.deathBurst;
    KF.fx.burst(e.pos.clone().setY(.8),b.count||34,b.color||0x9fc23a,2.6,.22,1.5,1.0);
    if(Math.hypot(e.pos.x-player.pos.x,e.pos.z-player.pos.z)<(b.radius||3.8))
      hurtPlayer(b.dmg||16,e.pos);
    A.hurt();
  }
  if(e.def.boss){show(D.bossBox,false);banner('BOSS <span>DOWN</span>',e.def.name+' HAS FALLEN');}
  rebuildHits();updateHUD();
}
function poisonCloud(pos){
  KF.fx.burst(pos.clone().setY(.7),34,0x8fae3a,2.0,.24,2.0,1.2);
  if(pos.distanceTo(player.pos)<4.2)hurtPlayer(14,pos);
  A.hurt();
}
function hurtPlayer(amount,from){
  if(S.mode!=='playing')return;
  /* FOSTER's bulwark soaks damage before armour during Zed-Time */
  if(S.ztAb.active&&S.ztAb.shield>0){
    const soak=Math.min(S.ztAb.shield,amount);
    S.ztAb.shield-=soak;amount-=soak;
    S.ztAb.ripple=1;
    KF.fx.burst(player.pos.clone().setY(1.2),10,0x8fd0ff,2.2,.09,.8);
    if(S.ztAb.shield<=0){
      ztAddRing(player.pos,0x8fd0ff,'shieldBreak');
      feed('<span style="color:#8fd0ff">护罩破碎 / BULWARK DOWN</span>');
    }
    if(amount<=0){updateHUD();return;}
  }
  const absorbed=Math.min(player.armor,amount*.75);
  player.armor-=absorbed;player.hp-=amount-absorbed;
  /* Damage veil must not stack: chain melee hits used to pin it at 1.4 and
     wash the whole screen red, hiding the zed that is actually hitting you.
     One hit sets a readable level, repeat hits only refresh it.
     Refreshing that same level on every hit is still too much: while swarmed,
     #flashDmg sits near .42 alpha for seconds and the directional wedge near
     .85, so the whole view stays red exactly while you must aim and escape.
     Fatigue by recent hit density instead: first hit keeps the full cue, a
     chain quickly settles to a short tint, and ~.6s without hits restores it.
     Damage / armour / camera punch / attack timing unchanged. */
  const chain=S.hurtChain;
  S.hurtChain=Math.min(3,chain+1);
  S.damageFlash=.62/(1+chain*.65);
  S.shake=Math.min(.85,S.shake+.22);A.hurt();
  /* 受击镜头冲击：短促的偏航/俯仰与回弹，让伤害有"被打歪"的体感。
     被一群 Zed 连击时不能把冲击累加：viewKick 曾冲到 1.5，41Hz 的镜头
     抖动、FOV 脉冲与后处理径向模糊叠在红晕上，准星根本稳不住。单次受击
     保持原来的手感，连续受击只刷新冲击，各通道原有衰减不变。 */
  S.viewKick=Math.max(S.viewKick,.65);
  S.kickYaw=U.rand(-.035,.035);S.kickPitch=U.rand(-.028,.028);
  S.roll=U.clamp(S.roll+U.rand(-.012,.012),-.045,.045);
  /* directional damage indicator */
  const fx=-Math.sin(player.yaw),fz=-Math.cos(player.yaw);
  const rx=Math.cos(player.yaw),rz=-Math.sin(player.yaw);
  const dx=from?from.x-player.pos.x:fx,dz=from?from.z-player.pos.z:fz;
  const fdot=dx*fx+dz*fz,rdot=dx*rx+dz*rz;
  S.dirSide=Math.abs(rdot)>Math.abs(fdot)?(rdot>0?'dr':'dl'):(fdot>0?'df':'db');
  S.dirT=chain>0?Math.min(S.dirT,.45):1;
  if(player.hp<=0){player.hp=0;endGame(false);}
}
/* melee reach is a horizontal distance: player.pos.y is eye height, so a
   3D distance would silently add 1.7 m to every zed's reach */
function zedMeleeRange(e){return Math.hypot(e.pos.x-player.pos.x,e.pos.z-player.pos.z);}
function zedAttack(e,victim){
  e.attackCd=e.def.cd*U.rand(.85,1.2);e.attackT=.42;
  if(e.def.scream){
    KF.fx.burst(player.pos.clone().setY(1.4),12,0xd05a9a,2,.14,.9,1);
    if(zedMeleeRange(e)<e.def.range)hurtPlayer(e.dmg,e.pos);
    S.shake+=.2;A.monster(2.1);return;
  }
  if(e.def.ranged){
    const kind=e.def.projectile||(e.def.boss?'rocket':'fireball');
    const g=KF.makeProjectile(kind);
    const from=e.pos.clone().setY(e.def.boss?1.9:1.45);
    from.addScaledVector(_tmp.set(player.pos.x-from.x,0,player.pos.z-from.z).normalize(),.8);
    g.position.copy(from);scene.add(g);
    const to=player.pos.clone().setY(1.25);
    const vel=to.sub(from).normalize().multiplyScalar(e.def.boss?25:17);
    S.projectiles.push({mesh:g,vel,dmg:e.dmg,kind,life:5});
    if(e.def.boss)A.shot('boss');else A.monster(.8);
    return;
  }
  /* a squadmate standing between the zed and the player takes the hit instead */
  if(victim&&!victim.down){
    hurtAlly(victim,e.dmg*(e.rage?1.55:1),e.pos);
    return;
  }
  if(zedMeleeRange(e)<e.def.range+.35){
    const mult=e.rage?1.55:1;
    hurtPlayer(e.dmg*mult,e.pos);
  }
}
function updateZeds(dt,rt){
  const pv=player.pos;
  for(let i=S.zeds.length-1;i>=0;i--){
    const e=S.zeds[i];
    if(e.dead){
      KF.animateZed(e,dt,S.gameT);
      cameraFade(e);
      if(e.deadT>3.2){scene.remove(e.root);S.zeds.splice(i,1);rebuildHits();}
      continue;
    }
    e.flash=Math.max(0,e.flash-rt*4);
    if(!e.rage)e.vis.setFlash(e.flash);
    /* flamethrower damage-over-time */
    if(e.burn>0){
      e.burn-=dt;e.hp-=13*dt*S.dmgMul;
      if(Math.random()<dt*7)KF.fx.burst(e.pos.clone().setY(1.1),3,0xff7a20,1.8,.08,.5);
      if(e.hp<=0){killZed(e,false,e.pos.clone().setY(1));continue;}
    }
    e.attackCd-=dt;e.attackT=Math.max(0,e.attackT-dt*2.6);
    e.stagger=Math.max(0,e.stagger-dt);
    e.voiceCd-=dt;
    if(e.voiceCd<=0){e.voiceCd=U.rand(7,16);if(Math.random()<.5)A.monster(e.def.voice);}

    const dx=pv.x-e.pos.x,dz=pv.z-e.pos.z;
    const dist=Math.hypot(dx,dz)||.001;
    const nx=dx/dist,nz=dz/dist;
    e.root.rotation.y=U.damp(e.root.rotation.y,Math.atan2(nx,nz),8,dt);

    /* rage */
    if(e.def.rage&&!e.rageTriggered&&e.hp<e.maxHp*(e.def.rageAt||.55)){
      e.rageTriggered=true;e.rage=true;e.speed=e.def.speed*2.25;
      A.monster(.4);feed('<span style="color:#ff5538">'+e.def.name+' 狂暴 / RAGE!</span>');
      KF.fx.burst(e.pos.clone().setY(1.4),22,0xff3a14,3,.14,1.1,1);
    }
    /* boss cloak cycle (Patriarch only; Hans stays visible) */
    if(e.def.boss&&e.def.stealth){
      e.cloakTimer-=dt;
      if(e.cloakTimer<=0){e.bossCloaked=!e.bossCloaked;e.cloakTimer=e.bossCloaked?4.5:11;}
    }

    /* squadmates form a real front line: melee zeds will stop and attack the
       nearest one instead of tunnelling through to the player */
    const near=nearestAlly(e.pos,e.def.range+1.0);
    const meleeDist=near?Math.min(dist,near.dist):dist;
    const victim=near&&near.dist<dist-.25?near.ally:null;
    let wantMove=true;
    if(e.def.ranged){
      const pref=e.def.boss?13:11;
      if(dist<pref-2)wantMove=false;
      if(dist>e.def.range*.95)wantMove=true;
      if(e.attackCd<=0&&dist<e.def.range&&dist>2){zedAttack(e);wantMove=false;}
    }
    if(!e.def.ranged&&e.attackCd<=0&&meleeDist<e.def.range){
      zedAttack(e,victim);wantMove=false;
    }

    e.moving=wantMove&&e.stagger<=0;
    if(e.moving){
      let sp=e.speed*e.slowFactor*(1+(S.wave-1)*.012);
      if(e.def.ranged&&dist<8)sp*=.35;
      const step=sp*dt;
      const before=e.pos.clone();
      e.pos.x+=nx*step;e.pos.z+=nz*step;
      /* slasher zig-zags, making it hard to track with hitscan weapons */
      if(e.def.dodge){
        e.dodgeT-=dt;
        if(e.dodgeT<=0){e.dodgeT=U.rand(.8,1.7);e.strafe*=-1;}
        const side=step*e.strafe*.9;
        e.pos.x+=(-nz)*side;e.pos.z+=nx*side;
      }
      W.resolveCircle(e.pos,e.vis.radius*.72);
      /* steer around obstacles */
      if(e.pos.distanceTo(before)<step*.45){
        e.pos.x+=(-nz)*step*e.strafe*1.4;e.pos.z+=nx*step*e.strafe*1.4;
        W.resolveCircle(e.pos,e.vis.radius*.72);
        if(Math.random()<.02)e.strafe*=-1;
      }
      /* separate from neighbours */
      for(let j=i-1;j>=0;j--){
        const o=S.zeds[j];if(o.dead)continue;
        const ox=e.pos.x-o.pos.x,oz=e.pos.z-o.pos.z,od=Math.hypot(ox,oz);
        const min=(e.vis.radius+o.vis.radius)*.78;
        if(od<min&&od>.001){const push=(min-od)*.5;e.pos.x+=ox/od*push;e.pos.z+=oz/od*push;}
      }
      e.root.position.copy(e.pos);
    }else{
      e.root.position.copy(e.pos);
    }
    /* hard separation LAST: attack-cooldown pushing, dodge strafing, neighbour
       separation and the player's own movement can all shove a zed into the
       camera within a single frame */
    separateFromPlayer(e);
    KF.animateZed(e,dt,S.gameT);
    cameraFade(e);
  }
  /* boss bar */
  const boss=S.zeds.find(z=>z.def.boss&&!z.dead);
  if(boss)D.bossFill.style.width=U.clamp(boss.hp/boss.maxHp*100,0,100)+'%';
}

/* ============================== AI SQUADMATES ============================== */
/* Three perk-based teammates: formation following, autonomous target selection,
   suppressive fire, medic healing, zed aggro, downed state and hold-E revive.
   Deliberately self-contained: it never rewrites the player's combat loop. */
function formationPos(slot,a){
  const c=Math.cos(S.squadYaw),s=Math.sin(S.squadYaw);
  let lx=slot[0],lz=slot[1];
  /* each mate drifts around their slot on their own slow phase, so the three
     never slide into the same place at the same instant */
  if(a){
    const ph=S.gameT*.55+a.sway;
    lx+=Math.sin(ph)*.55;lz+=Math.cos(ph*.73+a.sway)*.45;
  }
  return new T.Vector3(player.pos.x+lx*c+lz*s,0,player.pos.z-lx*s+lz*c);
}
function nearestAlly(pos,maxDist){
  let best=null,bd=maxDist;
  for(const a of S.allies){
    if(a.down)continue;
    const d=Math.hypot(a.pos.x-pos.x,a.pos.z-pos.z);
    if(d<bd){bd=d;best=a;}
  }
  return best?{ally:best,dist:bd}:null;
}
function spawnSquad(){
  S.allies.forEach(a=>scene.remove(a.root));
  S.tracers.forEach(t=>{scene.remove(t.line);t.line.geometry.dispose();t.line.material.dispose();});
  S.pTracers.forEach(disposePlayerTracer);
  S.allies=[];S.tracers=[];S.pTracers=[];S.squadKills=0;S.squadYaw=player.yaw;
  S.reviveT=0;S.reviveTarget=null;
  KF.ALLY_TYPES.forEach((def,i)=>{
    const vis=KF.buildAlly(def.key),p=formationPos(def.slot);
    const a={key:def.key,name:def.name,perk:def.perk,def,vis,root:vis.root,pos:p,
      hp:def.hp,maxHp:def.hp,down:false,downT:0,seed:U.rand(0,50),
      speed:def.stride*U.rand(.92,1.08),sway:U.rand(0,6.28),
      think:[0,.025,.05][i],lastTarget:null,
      moving:false,target:null,fireCd:def.react+U.rand(.25,.9),
      ammo:def.mag,reloading:false,reloadT:0,kills:0,healCd:U.rand(3,6)};
    vis.root.position.copy(p);
    vis.root.rotation.y=Math.PI;                 /* face -z, where zeds come from */
    scene.add(vis.root);S.allies.push(a);
  });
  S.squadCache='';renderSquad();
}
function renderSquad(){
  if(!D.squad)return;
  const sig=S.allies.map(a=>a.name+':'+Math.round(a.hp)+':'+
    (a.down?'D':(a.reloading?'R':'O'))+':'+(S.reviveTarget===a?'V':'')+
    ':'+(S.ztAb.active?'A':'')).join('|');
  if(sig===S.squadCache)return;
  S.squadCache=sig;
  D.squad.innerHTML=S.allies.map(a=>{
    const f=U.clamp(a.hp/a.maxHp,0,1);
    const ab=S.ztAb.active?ABIL[a.key]:null;
    const st=a.down?'DOWN':(S.reviveTarget===a?'REVIVE':(ab?ab.tag:(a.reloading?'RELOAD':'READY')));
    return '<div class="sq '+(a.down?'sqDown':(f<.35?'sqLow':''))+'"'+
      (ab?' style="border-left-color:'+ab.css+';box-shadow:0 0 14px '+ab.css+'44"':'')+'>'+
      '<div class="sqRow"><span class="sqDot" style="background:'+a.def.css+'"></span>'+
      '<span class="sqName">'+a.name+'</span><span class="sqPerk">'+a.perk+'</span>'+
      '<span class="sqSt"'+(ab?' style="color:'+ab.css+'"':'')+'>'+st+'</span></div>'+
      '<div class="sqBar"><i style="width:'+(f*100).toFixed(0)+'%;background:'+a.def.css+'"></i></div></div>';
  }).join('');
}
function hurtAlly(a,amount,from){
  if(!a||a.down||S.mode!=='playing')return;
  a.hp-=amount;
  KF.fx.burst(a.pos.clone().setY(1.2),6,0xa8201c,2,.07,.5);
  if(a.hp<=0){a.hp=0;downAlly(a);}
  else renderSquad();
}
function downAlly(a){
  if(!a||a.down)return;
  a.down=true;a.downT=0;a.target=null;a.moving=false;
  a.ammo=a.def.mag;a.reloading=false;
  a.vis.tag.draw(0,'DOWN');
  feed('<span style="color:#ff6a52">'+a.name+' 倒地 / DOWN — 靠近按住 <b>E</b> 救起</span>');
  A.hurt();renderSquad();
}
function reviveAlly(a,auto){
  if(!a||!a.down)return;
  a.down=false;a.downT=0;a.hp=Math.round(a.maxHp*(auto?.5:.62));
  a.fireCd=.6;a.healCd=3;a.ammo=a.def.mag;a.reloading=false;
  feed('<span style="color:#7fe0a0">'+a.name+
    (auto?' 自行归队 / BACK IN FIGHT':' 已救起 / REVIVED')+'</span>');
  A.heal();KF.fx.burst(a.pos.clone().setY(1.0),18,0x7ff0a0,2.5,.1,1.0);
  renderSquad();
}
function medicPulse(a){
  const cand=[];
  if(player.hp<95)cand.push({ally:null,hp:player.hp,max:100,pos:player.pos});
  for(const b of S.allies)if(!b.down&&b.hp<b.maxHp*.92)
    cand.push({ally:b,hp:b.hp,max:b.maxHp,pos:b.pos});
  if(!cand.length)return;
  cand.sort((x,y)=>x.hp/x.max-y.hp/y.max);
  const t=cand[0];
  if(t.pos.distanceTo(a.pos)>13)return;
  const heal=24;
  if(t.ally)t.ally.hp=Math.min(t.ally.maxHp,t.ally.hp+heal);
  else{player.hp=Math.min(100,player.hp+heal);S.healFlash=Math.max(S.healFlash,.55);}
  KF.fx.burst(t.pos.clone().setY(1.2),16,0x7ff0a0,2.0,.1,1.0);
  KF.fx.burst(a.pos.clone().setY(1.4),8,0x7ff0a0,1.2,.08,.7);
  A.heal();
  feed('<span style="color:#7fe0a0">'+a.name+' 治疗 '+(t.ally?t.ally.name:'你')+' +'+heal+'</span>');
  renderSquad();
}
function allyTarget(a){
  let best=null,score=1e9;
  for(const z of S.zeds){
    if(z.dead)continue;
    const d=Math.hypot(z.pos.x-a.pos.x,z.pos.z-a.pos.z);
    if(d>a.def.range)continue;
    const dp=Math.hypot(z.pos.x-player.pos.x,z.pos.z-player.pos.z);
    const v=d+(z.def.boss?-8:0)+(dp<7?-5:0);      /* protect the player first */
    if(v<score){score=v;best=z;}
  }
  return best;
}
const _av=new T.Vector3();

/* ---- PLAYER BULLET TRACERS ----
   Squad tracers are 1px GL lines, effectively invisible from the first-person
   camera. Player rounds get a real additive cylinder instead: the radius grows
   with travel distance so a 40 m shot stays readable, plus a soft outer glow. */
const _tUp=new T.Vector3(0,1,0);
const TRACER_COLOR={rifle:0xffcf7a,pistol:0xffe6a8,shotgun:0xffa347,
  smg:0xffd98a,dmr:0xfff2c8,flame:0xff7b22};
function disposePlayerTracer(t){
  [t.glow,t.core].forEach(m=>{scene.remove(m);m.geometry.dispose();m.material.dispose();});
}
function addPlayerTracer(from,to,kind){
  let v=to.clone().sub(from),len0=v.length();
  if(len0<1.2)return;
  const dir=v.clone().normalize();
  /* Start far enough downrange that no part of the beam sits near the eye.
     A point-blank hit used to begin ~0.4 m out, where even a 2 cm cone becomes
     a screen-wide white pillar once perspective is applied. */
  const dFrom=from.distanceTo(camera.position);
  const skip=U.clamp(Math.max(2.4-dFrom,Math.min(len0*.12,.9)),0,len0*.30);
  const start=from.clone().addScaledVector(dir,skip);
  v=to.clone().sub(start);let len=v.length();
  if(len<.6)return;
  const zt=S.ztActive>0;
  const col=zt?0x9fd8ff:(TRACER_COLOR[kind]||0xffcf7a);
  const life=zt?.24:.13;
  /* Taper by ACTUAL camera distance, not a hardcoded 3 m: this keeps the
     angular (screen-space) width constant over the whole beam. A fixed near
     radius turns close shots into a giant white wedge. */
  const nearDist=Math.max(.5,start.distanceTo(camera.position));
  const rNear=U.clamp(nearDist*.0048,.008,.040);
  const rFar=U.clamp(rNear*(nearDist+len)/nearDist,.008,.42);
  const mk=(scale,opacity,additive,depth)=>{
    const geo=new T.CylinderGeometry(rFar*scale,rNear*scale,len,6,1,true);
    const mat=new T.MeshBasicMaterial({color:col,transparent:true,opacity,
      blending:additive?T.AdditiveBlending:T.NormalBlending,
      depthWrite:false,depthTest:depth,side:T.DoubleSide,fog:false});
    const mesh=new T.Mesh(geo,mat);
    mesh.position.copy(start).addScaledVector(v,.5);
    mesh.quaternion.setFromUnitVectors(_tUp,v.clone().normalize());
    mesh.frustumCulled=false;mesh.renderOrder=4;scene.add(mesh);
    return mesh;
  };
  const glow=mk(2.2,.13,false,true),core=mk(1,.74,true,false);
  S.pTracers.push({glow,core,life,maxLife:life,len});
  while(S.pTracers.length>48){disposePlayerTracer(S.pTracers.shift());}
}
function addTracer(from,to,css){
  const g=new T.BufferGeometry().setFromPoints([from,to]);
  const m=new T.LineBasicMaterial({color:new T.Color(css),transparent:true,opacity:.85,
    fog:false,depthWrite:false});
  const l=new T.Line(g,m);l.frustumCulled=false;scene.add(l);
  S.tracers.push({line:l,life:.075});
  while(S.tracers.length>40){
    const old=S.tracers.shift();scene.remove(old.line);
    old.line.geometry.dispose();old.line.material.dispose();
  }
}
function updateTracers(dt){
  for(let i=S.tracers.length-1;i>=0;i--){
    const t=S.tracers[i];t.life-=dt;
    if(t.life<=0){
      scene.remove(t.line);t.line.geometry.dispose();t.line.material.dispose();
      S.tracers.splice(i,1);
    }else t.line.material.opacity=U.clamp(t.life/.075,0,1)*.85;
  }
  for(let i=S.pTracers.length-1;i>=0;i--){
    const t=S.pTracers[i];t.life-=dt;
    if(t.life<=0){disposePlayerTracer(t);S.pTracers.splice(i,1);continue;}
    const k=U.clamp(t.life/t.maxLife,0,1),s=.35+.65*k;
    t.core.material.opacity=.74*k;t.glow.material.opacity=.13*k;
    t.core.scale.set(s,1,s);t.glow.scale.set(s,1,s);
  }
}
function allyFire(a,z,forceHit){
  if(a.ammo<=0){a.reloading=true;a.reloadT=a.def.reload;a.fireCd=a.def.reload;return;}
  a.ammo--;a.fireCd=(1/a.def.rate)*U.rand(.78,1.42)/a.def.tempo;
  a.vis.flashT=.07;
  A.allyShot(a.def.voice);
  a.root.updateMatrixWorld(true);
  const from=new T.Vector3();a.vis.muzzleTip.getWorldPosition(from);
  const hit=!!forceHit||Math.random()<a.def.acc;
  const to=z.pos.clone().setY(U.rand(1.0,1.7));
  if(!hit){to.x+=U.rand(-1.5,1.5);to.z+=U.rand(-1.2,1.2);to.y+=U.rand(.3,1.2);}
  addTracer(from,to,a.def.css);
  if(hit){
    const head=Math.random()<.08;
    const dmg=a.def.dmg*S.dmgMul*(S.ztActive>0?1.35:1)*(head?1.5:1)*
      zedMul(z,head)*(z.def.boss?.82:1)*markMul(z);
    z.hp-=dmg;
    /* squad fire still wears down / severs limbs, but only the player's own
       hits spray voxel chips — three autonomous teammates otherwise saturate
       the debris pool on every volley */
    const broke=KF.dest.hit(z,destMesh(z,head),to,dmg,head,false);
    if(broke&&(broke.detached||broke.shed))rebuildHits();
    z.flash=.14;z.stagger=Math.max(z.stagger,.06);
    z.vis.setFlash(head?1:.45);
    KF.fx.burst(to,head?14:7,head?0xb0140c:0x7d0b08,2.2,.085,.6);
    if(z.hp<=0)killZed(z,head,to,a);
  }
  if(a.ammo<=0){a.reloading=true;a.reloadT=a.def.reload;}
}
function updateSquadHint(){
  if(!D.squadHint)return;
  const a=S.reviveTarget;
  if(!a||S.mode!=='playing'){D.squadHint.style.opacity=0;return;}
  const pct=Math.round(U.clamp(S.reviveT/1.1,0,1)*100);
  D.squadHint.innerHTML=key('KeyE')
    ? '救起 <b>'+a.name+'</b> … '+pct+'%'
    : '按住 <b>E</b> 救起 '+a.name+' / DOWN';
  D.squadHint.style.opacity=1;
}
/* A first-person camera is only ~1.7 m off the floor and its near plane is
   4 cm: a teammate walking through the player fills the whole screen with
   inside-out torso polygons. Sprint (7.4 m/s) is faster than the mates'
   follow speed, and wall resolution can shove them back in, so clamp the
   horizontal gap every frame with the player as the highest priority —
   the same rule that keeps zeds out of the eye. Applies to downed mates too. */
const ALLY_GAP=1.95;
/* The medic's formation slot sits on the aim line 5.6 m ahead, so its torso
   permanently covers the crosshair and the zed behind it. Ally bodies are not
   in the hitscan list: the player would be firing at an opaque silhouette.
   Clear a narrow corridor in front of the camera with a purely lateral nudge —
   same priority as the radial gap, no change to formation, damage, AI or range. */
const AIM_CORRIDOR=1.30;
function clearAimCorridor(a){
  const fx=-Math.sin(player.yaw),fz=-Math.cos(player.yaw);
  const rx=Math.cos(player.yaw),rz=-Math.sin(player.yaw);
  const dx=a.pos.x-player.pos.x,dz=a.pos.z-player.pos.z;
  const fwd=dx*fx+dz*fz;
  if(fwd<2||fwd>9)return;
  const side=dx*rx+dz*rz;
  if(Math.abs(side)>=AIM_CORRIDOR)return;
  const shift=(side>=0?1:-1)*AIM_CORRIDOR-side;
  a.pos.x+=rx*shift;a.pos.z+=rz*shift;
  W.resolveCircle(a.pos,.40);
}
function keepAllyOutOfCamera(a){
  const apx=a.pos.x-player.pos.x,apz=a.pos.z-player.pos.z;
  let apd=Math.hypot(apx,apz);
  if(apd<ALLY_GAP){
    if(apd<.001){a.pos.x=player.pos.x+ALLY_GAP;a.pos.z=player.pos.z;}
    else{const k=ALLY_GAP/apd;
      a.pos.x=player.pos.x+apx*k;a.pos.z=player.pos.z+apz*k;}
    W.resolveCircle(a.pos,.40);
    const nx=a.pos.x-player.pos.x,nz=a.pos.z-player.pos.z,nd=Math.hypot(nx,nz);
    if(nd<ALLY_GAP&&nd>.001){
      a.pos.x=player.pos.x+nx/nd*ALLY_GAP;
      a.pos.z=player.pos.z+nz/nd*ALLY_GAP;
    }
  }
  clearAimCorridor(a);
  /* At the 1.95 m radial gap a mate's torso and held rifle still cover up to a
     third of the screen and hide zeds on that flank. Fade the near-camera body
     smoothly back in by 5.4 m, leaving the gap, formation, AI, combat and
     near-plane visibility guard untouched.
     Radial distance is the wrong ruler for screen coverage: the two flank slots
     (±3.0, -3.4) are 4.53 m away radially but only 3.4 m deep in view space,
     so they used to sit fully opaque over ~20% of each screen edge and hide
     zeds flanking the player. Fade on camera-forward depth instead; the medic
     and any mate well ahead of the eye stay solid. Cubic ease-in keeps dozens of
     stacked translucent body panels from reading as one opaque slab.
     Start the ramp at the radial gap itself: when the player backpedals the
     flank slots drift to 4.0-4.6 m of depth, where the old 4.6 m ramp already
     returned ~.58-.88 alpha — still a solid slab on each edge. Widening the
     ramp to 5.4 m keeps those mates see-through while the medic at 5.6 m and
     anything further stays fully opaque. */
  const nd=Math.hypot(a.pos.x-player.pos.x,a.pos.z-player.pos.z);
  const fx=-Math.sin(player.yaw),fz=-Math.cos(player.yaw);
  const depth=(a.pos.x-camera.position.x)*fx+(a.pos.z-camera.position.z)*fz;
  const k=U.clamp((depth-ALLY_GAP)/3.45,0,1);
  a.vis.setAlpha(k*k*k);
  a.root.visible=nd>1.05;
  a.root.position.copy(a.pos);
}
function updateAllies(dt){
  /* formation heading eases toward the player's aim instead of snapping */
  let dy=player.yaw-S.squadYaw;
  while(dy>Math.PI)dy-=Math.PI*2;
  while(dy<-Math.PI)dy+=Math.PI*2;
  S.squadYaw+=dy*Math.min(1,dt*1.2);

  /* hold E within 2.9m to revive a downed squadmate */
  const near=S.allies.find(a=>a.down&&
    Math.hypot(a.pos.x-player.pos.x,a.pos.z-player.pos.z)<2.9);
  if(near&&S.reviveTarget!==near)S.reviveT=0;
  S.reviveTarget=near||null;
  if(near&&key('KeyE')){
    S.reviveT+=dt;
    if(S.reviveT>=1.1){reviveAlly(near);S.reviveT=0;}
  }else S.reviveT=0;
  updateSquadHint();

  for(let i=0;i<S.allies.length;i++){
    const a=S.allies[i];
    keepAllyOutOfCamera(a);
    if(a.down){
      a.downT+=dt;
      a.vis.tag.draw(0,'DOWN');
      if(a.downT>22)reviveAlly(a,true);          /* never permanently lose a mate */
      KF.animateAlly(a,dt,S.gameT);
      continue;
    }
    a.vis.tag.draw(U.clamp(a.hp/a.maxHp,0,1),
      a.reloading?'RELOAD':'');
    if(a.def.medic){a.healCd-=dt;if(a.healCd<=0){a.healCd=6.5;medicPulse(a);}}
    if(a.reloading){
      a.reloadT-=dt;
      if(a.reloadT<=0){a.ammo=a.def.mag;a.reloading=false;a.fireCd=.15;}
    }
    a.fireCd-=dt;

    const want=formationPos(a.def.slot,a);
    const dx=want.x-a.pos.x,dz=want.z-a.pos.z,d=Math.hypot(dx,dz)||.001;
    a.moving=d>a.def.hold;
    if(a.moving){
      const step=(d>8?6.0:a.speed)*Math.min(1,d/1.2)*dt;
      a.pos.x+=dx/d*step;a.pos.z+=dz/d*step;
      W.resolveCircle(a.pos,.40);
      for(let j=0;j<i;j++){
        const o=S.allies[j];if(o.down)continue;
        const ox=a.pos.x-o.pos.x,oz=a.pos.z-o.pos.z,od=Math.hypot(ox,oz);
        if(od<.85&&od>.001){
          a.pos.x+=ox/od*(.85-od)*.55;a.pos.z+=oz/od*(.85-od)*.55;
        }
      }
    }
    keepAllyOutOfCamera(a);   /* re-clamp after movement / wall resolution */
    /* staggered thinking: each mate re-evaluates its target on its own reaction
       clock, and a fresh target costs a short acquire delay. No shared tick. */
    a.think-=dt;
    if(a.think<=0){
      a.think=a.def.react*U.rand(.85,1.45);
      const next=allyTarget(a);
      if(next!==a.lastTarget){
        a.lastTarget=next;
        if(next)a.fireCd=Math.max(a.fireCd,a.def.react*U.rand(.7,1.2));
      }
      a.target=next;
    }
    const z=a.target&&!a.target.dead?a.target:null;
    const idleYaw=Math.atan2(-Math.sin(player.yaw),-Math.cos(player.yaw))+
      Math.sin(S.gameT*.42+a.sway)*a.def.scan;
    const aim=z?Math.atan2(z.pos.x-a.pos.x,z.pos.z-a.pos.z):idleYaw;
    let ad=aim-a.root.rotation.y;
    while(ad>Math.PI)ad-=Math.PI*2;
    while(ad<-Math.PI)ad+=Math.PI*2;
    a.root.rotation.y+=ad*Math.min(1,dt*(z?a.def.aim:a.def.aim*.35));
    if(z&&a.fireCd<=0&&!a.reloading&&
       Math.hypot(z.pos.x-a.pos.x,z.pos.z-a.pos.z)<=a.def.range)allyFire(a,z);
    KF.animateAlly(a,dt,S.gameT);
  }
  renderSquad();
}

/* ============================== ZED-TIME SQUAD ABILITIES ============================== */
/* One world-space light effect per perk. Everything is created on activation
   and disposed on teardown, so no ability mesh ever survives the slow-mo. */
function ztRing(color){
  /* normal blending keeps each perk colour readable; additive stacking of
     three overlapping rings just blew out into a white disc */
  const mesh=new T.Mesh(new T.RingGeometry(.82,1.0,48),
    new T.MeshBasicMaterial({color,transparent:true,opacity:.82,side:T.DoubleSide,
      depthWrite:false,fog:false}));
  mesh.rotation.x=-Math.PI/2;mesh.frustumCulled=false;return mesh;
}
function ztDispose(m){
  if(!m)return;
  if(m.isMesh){scene.remove(m);m.geometry.dispose();m.material.dispose();}
  else{m.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose();}});scene.remove(m);}
}
function ztAddRing(pos,color,kind){
  const mesh=ztRing(color);mesh.position.copy(pos).setY(.14);scene.add(mesh);
  S.ztAb.rings.push({mesh,kind,life:.95,maxLife:.95});
}
function ztMakeMark(){
  const mesh=new T.Mesh(new T.OctahedronGeometry(.17,0),
    new T.MeshBasicMaterial({color:0x25c96f,transparent:true,opacity:.92,
      depthWrite:false,depthTest:false,fog:false}));
  mesh.frustumCulled=false;mesh.renderOrder=20;return mesh;
}
function ztMakeDome(){
  const grp=new T.Group();
  /* BackSide only: seen from inside as a soft blue shell, invisible from
     outside. A wire hemisphere from the inside covered the screen in lines. */
  const dome=new T.Mesh(new T.SphereGeometry(3.0,28,14,0,Math.PI*2,0,Math.PI/2),
    new T.MeshBasicMaterial({color:0x3f9be8,transparent:true,opacity:.13,side:T.BackSide,
      depthWrite:false,fog:false}));
  const base=ztRing(0x8fd0ff);base.scale.setScalar(2.85);base.position.y=.05;
  const halo=ztRing(0xbfe8ff);halo.scale.setScalar(2.94);halo.position.y=.10;
  grp.add(dome,base,halo);grp.userData={dome,base,halo};
  grp.frustumCulled=false;scene.add(grp);return grp;
}
function ztHeal(amount,visual){
  let any=false;
  if(player.hp<100){player.hp=Math.min(100,player.hp+amount);any=true;}
  S.allies.forEach(a=>{if(!a.down&&a.hp<a.maxHp){a.hp=Math.min(a.maxHp,a.hp+amount);any=true;}});
  if(!any)return false;
  S.healFlash=Math.max(S.healFlash,.45);A.heal();
  if(visual)S.allies.forEach(a=>KF.fx.burst(a.pos.clone().setY(1.2),12,0xffe3a0,1.8,.10,.9));
  S.squadCache='';renderSquad();updateHUD();
  return true;
}
function markMul(z){return (S.ztActive>0&&z&&z.marked)?1.30:1;}
function activateZtAbilities(){
  const ab=S.ztAb;
  if(ab.active)endZtAbilities();
  ab.active=true;ab.shield=48;ab.ripple=0;ab.healT=1.15;
  S.allies.forEach(a=>ztAddRing(a.pos,(ABIL[a.key]||ABIL.commando).color,a.key));
  ab.dome=ztMakeDome();
  ztHeal(28,true);
  if(D.ztAbilities)D.ztAbilities.classList.add('on');
  feed('<span style="color:#7fe0a0">REYES · 战术扫描 — 标记 Zed，命中伤害 +30%</span>');
  feed('<span style="color:#8fd0ff">FOSTER · 压制护罩 — 蓝色能量罩吸收 48 点伤害</span>');
  feed('<span style="color:#ffe3a0">TANAKA · 战地急救 — 全队立即治疗并持续回血</span>');
  S.squadCache='';renderSquad();
}
function updateZtAbilities(rt){
  const ab=S.ztAb;
  if(!ab.active)return;
  for(let i=ab.rings.length-1;i>=0;i--){
    const r=ab.rings[i];if(!ab.freeze)r.life-=rt;
    const k=1-U.clamp(r.life/r.maxLife,0,1);
    r.mesh.scale.setScalar(.5+k*8.0);r.mesh.material.opacity=.82*(1-k);
    if(r.life<=0){ztDispose(r.mesh);ab.rings.splice(i,1);}
  }
  if(ab.dome){
    const fx=-Math.sin(player.yaw),fz=-Math.cos(player.yaw);
    ab.dome.position.set(player.pos.x+fx*1.2,0,player.pos.z+fz*1.2);
    ab.dome.rotation.y+=rt*.32;
    ab.ripple=Math.max(0,ab.ripple-rt*2.0);
    const k=U.clamp(ab.shield/48,0,1);
    ab.dome.userData.dome.material.opacity=(.17+Math.sin(S.realT*3)*.025+ab.ripple*.26)*k;
    ab.dome.userData.base.material.opacity=(.32+ab.ripple*.30)*k;
    ab.dome.userData.halo.material.opacity=(.16+ab.ripple*.35)*k;
    ab.dome.scale.setScalar(1+ab.ripple*.05);
  }
  for(const z of S.zeds){
    if(z.dead){const old=ab.marks.get(z);if(old){ztDispose(old);ab.marks.delete(z);}z.marked=false;continue;}
    if(Math.hypot(z.pos.x-player.pos.x,z.pos.z-player.pos.z)>32){z.marked=false;continue;}
    let m=ab.marks.get(z);
    if(!m){m=ztMakeMark();scene.add(m);ab.marks.set(z,m);}
    m.position.set(z.pos.x,(z.def.scale||1)*2.30+.40+Math.sin(S.realT*4+z.seed)*.09,z.pos.z);
    m.rotation.y+=rt*2.4;m.rotation.z+=rt*1.1;
    m.material.opacity=.62+Math.sin(S.realT*6+z.seed)*.24;
    z.marked=true;
  }
  ab.healT-=rt;
  if(ab.healT<=0){
    ab.healT=1.15;
    if(ztHeal(7,false)){
      const med=S.allies.find(a=>a.key==='medic');
      if(med)ztAddRing(med.pos,0xffe3a0,'triage');
    }
  }
}
function endZtAbilities(){
  const ab=S.ztAb;
  ab.rings.forEach(r=>ztDispose(r.mesh));ab.rings.length=0;
  ab.marks.forEach(m=>ztDispose(m));ab.marks.clear();
  if(ab.dome){ztDispose(ab.dome);ab.dome=null;}
  S.zeds.forEach(z=>{z.marked=false;});
  ab.active=false;ab.shield=0;ab.ripple=0;ab.healT=0;ab.freeze=false;
  if(D.ztAbilities)D.ztAbilities.classList.remove('on');
  S.squadCache='';renderSquad();
}

/* ============================== PROJECTILES ============================== */
function updateProjectiles(dt){
  for(let i=S.projectiles.length-1;i>=0;i--){
    const p=S.projectiles[i];p.life-=dt;
    const own=!!p.owner;
    if(own)p.vel.y-=3.0*dt;                         /* slight rocket drop */
    p.mesh.position.addScaledVector(p.vel,dt);
    if(p.mesh.userData.halo)p.mesh.userData.halo.scale.setScalar(1+Math.sin(S.t*22)*.18);
    p.mesh.lookAt(_tmp.copy(p.mesh.position).add(p.vel));
    const toP=p.mesh.position.distanceTo(player.pos);
    let hitZed=false;
    if(own){
      for(const z of S.zeds){
        if(z.dead)continue;
        if(p.mesh.position.distanceTo(_tmp.copy(z.pos).setY(1.2))<1.6){hitZed=true;break;}
      }
    }
    /* enemy projectiles can also hit a squadmate caught in the flight path */
    let hitAlly=null;
    if(!own){
      for(const a of S.allies){
        if(a.down)continue;
        if(p.mesh.position.distanceTo(_av.copy(a.pos).setY(1.2))<1.05){hitAlly=a;break;}
      }
    }
    if((!own&&(toP<1.15||hitAlly))||p.mesh.position.y<.15||p.life<=0||hitZed){
      if(hitAlly)hurtAlly(hitAlly,p.dmg||14,p.mesh.position);
      if(own){
        explode(p.mesh.position,p.blast||6.5,0,0xff8a30,false);
        blastZeds(p.mesh.position,p.blast||6.5,p.dmg);
      }else{
        const rad=p.kind==='rocket'?7.5:(p.kind==='toxic'?5.5:4.5);
        const col=p.kind==='rocket'?0xff7a20:(p.kind==='toxic'?0x9fe04a:0xffa32a);
        explode(p.mesh.position,rad,p.dmg,col);
      }
      scene.remove(p.mesh);S.projectiles.splice(i,1);
    }
  }
  for(let i=S.grenades.length-1;i>=0;i--){
    const g=S.grenades[i];g.fuse-=dt;
    g.vel.y-=19*dt;g.mesh.position.addScaledVector(g.vel,dt);
    g.mesh.rotation.x+=dt*7;g.mesh.rotation.z+=dt*4;
    if(g.mesh.position.y<.14){g.mesh.position.y=.14;g.vel.y*=-.38;g.vel.x*=.72;g.vel.z*=.72;}
    W.resolveCircle(g.mesh.position,.1);
    if(g.fuse<=0){
      explode(g.mesh.position,8.0,45,0xffb43c);
      for(const z of S.zeds){if(z.dead)continue;
        if(z.pos.distanceTo(g.mesh.position)<8){
          z.hp-=260;z.flash=.3;if(z.hp<=0)killZed(z,false,z.pos.clone().setY(1));
        }}
      rebuildHits();
      scene.remove(g.mesh);S.grenades.splice(i,1);
    }
  }
}
function explode(pos,radius,dmg,fxColor,selfDmg){
  KF.fx.burst(pos.clone().setY(Math.max(.5,pos.y)),Math.min(60,Math.round(radius*5)),
    fxColor||0xff8a24,7,.17,1.1,3.5);
  KF.fx.burst(pos.clone(),20,0x2a2a2a,4,.32,1.6,.6);
  S.shake+=.3;A.boom();
  if(selfDmg!==false&&pos.distanceTo(player.pos)<radius)hurtPlayer(dmg,pos);
  const l=new T.PointLight(0xff8a30,7,18,2);l.position.copy(pos);scene.add(l);
  setTimeout(()=>scene.remove(l),110);
}

/* ============================== WAVES ============================== */
function waveComposition(n){
  const q=[];
  const add=(k,c)=>{for(let i=0;i<c;i++)q.push(k);};
  add('clot',6+n*2);
  if(n>=1)add('crawler',2+Math.floor(n*1.2));
  if(n>=1)add('slasher',1+Math.floor(n*.5));
  if(n>=2)add('cyst',2+Math.floor(n*.6));
  if(n>=2)add('rioter',1+Math.floor(n*.35));
  if(n>=3)add('gorefast',1+Math.floor((n-2)*.9));
  if(n>=3)add('stalker',1+Math.floor(n*.6));
  if(n>=3)add('bloat',Math.floor(n*.5));
  if(n>=4)add('gascrawler',1+Math.floor((n-3)*.55));
  if(n>=4)add('husk',Math.floor(n*.55));
  if(n>=5)add('siren',Math.floor(n*.35));
  if(n>=5)add('scrake',Math.max(1,Math.floor((n-4)*.7)));
  if(n>=6)add('quarterpound',1+Math.floor((n-5)*.5));
  if(n>=7)add('fleshpound',Math.floor((n-6)*.8)+1);
  if(n===8)add('hans',1);
  if(n>=9)add('patriarch',1);
  /* shuffle */
  for(let i=q.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[q[i],q[j]]=[q[j],q[i]];}
  return q;
}
function startWave(n){
  S.wave=n;S.queue=waveComposition(n);S.waveActive=true;S.spawnTimer=.55;
  S.waveTotal=S.queue.length;S.waveKilled=0;
  A.wave();
  if(n===S.maxWave)banner('BOSS <span>WAVE</span>','THE PATRIARCH APPROACHES','#ff5a48');
  else if(n===8)banner('MID <span>BOSS</span>','HANS VOLTER HAS ARRIVED','#9fd8ff');
  else banner('WAVE <span>'+n+'</span>','SPECIMENS INBOUND');
  feed('<span style="color:#e8c56a">— WAVE '+n+' / '+S.maxWave+' —</span>');
  updateHUD();
}
function updateWave(dt){
  /* after the last zed falls, hold the arena for a beat before the shop
     covers the screen; S.t is real time so Zed-Time cannot stretch it */
  if(S.traderOpenAt>0){
    const left=Math.max(0,S.traderOpenAt-S.t);
    if(D.wcSec)D.wcSec.textContent=Math.ceil(left);
    D.zedsLeft.textContent='补给 '+Math.ceil(left)+'s';
    if(left<=0){
      S.traderOpenAt=0;
      if(D.waveClear)D.waveClear.classList.remove('on');
      openTrader();
    }
    return;
  }
  if(!S.waveActive)return;
  const alive=S.zeds.filter(z=>!z.dead).length;
  if(S.queue.length>0){
    S.spawnTimer-=dt;
    if(S.spawnTimer<=0&&alive<24){
      const batch=Math.min(S.queue.length,U.randInt(1,2)+(S.wave>5?1:0));
      for(let i=0;i<batch;i++)spawnZed(S.queue.shift());
      S.spawnTimer=U.rand(.55,1.15)*(S.ztActive>0?2:1);
    }
  }else if(alive===0){
    S.waveActive=false;
    if(S.wave>=S.maxWave){endGame(true);return;}
    S.traderOpenAt=S.t+3.4;
    if(D.waveClear)D.waveClear.classList.add('on');
    banner('WAVE <span>CLEAR</span>','最后一具标本已倒下 · 补给站即将开启','#8fe0a0');
    feed('<span style="color:#8fe0a0">WAVE '+S.wave+' 清空 · 3 秒后开启补给站</span>');
  }
  D.waveBar.style.width=U.clamp((S.queue.length+alive)/Math.max(1,S.waveTotal)*100,0,100)+'%';
  D.zedsLeft.textContent=S.queue.length+alive;
}

/* ============================== TRADER ============================== */
const HEAVY_IDS=['aa12','m14','rpg','flamer'];
function heavyFull(){return S.wpn.filter(w=>HEAVY_IDS.includes(w.id))
  .every(w=>w.ammo>=w.mag&&w.reserve>=w.maxReserve);}
const SHOP=[
  {id:'ammo1',icon:'▮',name:'补充当前武器弹药',desc:'把当前弹匣与备弹补满',cost:110,act:()=>{
    const w=curW();if(w.kind==='melee')return false;w.ammo=w.mag;w.reserve=Math.min(w.maxReserve,w.reserve+Math.round(w.mag*3));return true;}},
  {id:'ammoAll',icon:'▮▮',name:'全武器弹药补给',desc:'所有枪械备弹补满',cost:250,act:()=>{
    S.wpn.forEach(w=>{if(w.kind!=='melee'){w.ammo=w.mag;w.reserve=Math.min(w.maxReserve,w.reserve+Math.round(w.mag*4));}});return true;}},
  {id:'heavy',icon:'▣',name:'重型弹药箱',desc:'AA-12 / M14 / RPG / 火焰喷射器 备弹全满',cost:380,act:()=>{
    if(heavyFull())return false;
    S.wpn.forEach(w=>{if(HEAVY_IDS.includes(w.id)){w.ammo=w.mag;w.reserve=w.maxReserve;}});return true;}},
  {id:'armor',icon:'◈',name:'防弹衣 +50',desc:'护甲上限 100，先于生命承伤',cost:170,act:()=>{
    if(player.armor>=100)return false;player.armor=Math.min(100,player.armor+50);return true;}},
  {id:'heal',icon:'✚',name:'医疗补给',desc:'生命恢复至 100',cost:90,act:()=>{
    if(player.hp>=100)return false;player.hp=100;return true;}},
  {id:'nade',icon:'✹',name:'破片手雷 ×2',desc:'G 投掷 · 范围爆炸',cost:120,act:()=>{
    if(S.grenadesLeft>=8)return false;S.grenadesLeft=Math.min(8,S.grenadesLeft+2);return true;}},
  {id:'zt',icon:'◷',name:'ZED-TIME 充能器',desc:'立刻蓄满 Zed-Time 槽 · 按 E 释放',cost:300,act:()=>{
    if(S.ztCharge>=100)return false;S.ztCharge=100;return true;}},
  {id:'dmg',icon:'▲',name:'武器伤害强化',desc:'全部武器伤害 +15%（可叠加）',cost:420,act:()=>{S.dmgMul+=.15;return true;}},
  {id:'med',icon:'✚',name:'肾上腺素',desc:'治疗针冷却缩短 25%',cost:280,act:()=>{
    if(S.medCdMul<=.4)return false;S.medCdMul*=.75;return true;}},
  {id:'speed',icon:'»',name:'轻装步伐',desc:'移动速度 +12%',cost:300,act:()=>{
    if(S.speedMul>=1.4)return false;S.speedMul+=.12;return true;}}
];
function renderShop(){
  D.traderDosh.textContent='£ '+U.fmt(S.dosh);
  D.traderItems.innerHTML='';
  SHOP.forEach(it=>{
    const locked=S.dosh<it.cost||(it.id==='zt'&&S.ztCharge>=100)||
      (it.id==='armor'&&player.armor>=100)||(it.id==='heal'&&player.hp>=100)||
      (it.id==='heavy'&&heavyFull())||(it.id==='nade'&&S.grenadesLeft>=8);
    const d=document.createElement('div');
    d.className='item'+(locked?' locked':'');
    d.innerHTML='<div class="ic">'+it.icon+'</div><div class="pr">£'+it.cost+'</div>'+
      '<div class="nm">'+it.name+'</div><div class="ds">'+it.desc+'</div>';
    if(!locked)d.onclick=()=>{
      if(S.dosh<it.cost)return;
      if(it.act()===false)return;
      S.dosh-=it.cost;A.coin();renderShop();updateHUD();
    };
    D.traderItems.appendChild(d);
  });
}
function openTrader(){
  S.mode='trader';S.traderTimer=16;S.traderOpenAt=0;clearInput();
  if(D.waveClear)D.waveClear.classList.remove('on');
  /* the squad patches itself up and rearms between waves */
  S.allies.forEach(a=>{a.hp=a.maxHp;a.down=false;a.downT=0;a.target=null;
    a.ammo=a.def.mag;a.reloading=false;a.reloadT=0;});
  S.reviveT=0;S.reviveTarget=null;S.squadCache='';renderSquad();
  if(document.pointerLockElement===canvas)document.exitPointerLock();
  show(D.trader,true);renderShop();
  banner('TRADER <span>OPEN</span>','补给站已开启 · 16 秒','#e8c56a');
  A.coin();
}
function closeTrader(){
  if(S.mode!=='trader')return;
  show(D.trader,false);S.mode='playing';clearInput();
  lock();
  startWave(S.wave+1);
}

/* ============================== HUD ============================== */
let stripCache='';
function renderWeaponStrip(){
  const html=S.wpn.map((w,i)=>{
    const cls=i===S.cur?'on':(w.unlocked?'':'off');
    return '<div class="ws '+cls+'" data-i="'+i+'" title="'+w.name+'"><b>'+(i===9?'0':i+1)+
      '</b><span>'+w.name.split(' ')[0]+'</span></div>';
  }).join('');
  if(html!==stripCache){stripCache=html;D.wpnStrip.innerHTML=html;}
}
D.wpnStrip.addEventListener('click',e=>{
  const el=e.target.closest('.ws');
  if(el&&S.mode==='playing')switchWeapon(+el.dataset.i);
});
function updateAmmoHUD(){
  const w=curW();
  D.wpnName.textContent=w.name;
  renderWeaponStrip();
  if(w.kind==='melee'){D.ammoMag.textContent='∞';D.ammoMag.classList.remove('low');D.ammoReserve.textContent='/ 近战';}
  else{
    D.ammoMag.textContent=w.ammo;D.ammoMag.classList.toggle('low',w.ammo<=Math.max(3,w.mag*.2));
    D.ammoReserve.textContent='/ '+w.reserve;
  }
}
function updateHUD(){
  D.hpFill.style.width=U.clamp(player.hp,0,100)+'%';
  D.armorFill.style.width=U.clamp(player.armor,0,100)+'%';
  D.hpNum.textContent=Math.ceil(player.hp);
  D.dosh.textContent='£ '+U.fmt(S.dosh);
  D.waveNum.textContent=S.wave||1;
  D.ztBar.style.width=S.ztCharge+'%';
  D.ztBox.classList.toggle('ready',S.ztCharge>=100);
  updateAmmoHUD();
}
let hudTick=0;
function hudFrame(dt){
  hudTick+=dt;if(hudTick<.07)return;hudTick=0;
  updateHUD();
  const sp=adsing()||S.ads?16:32;
  const spread=U.clamp(sp+S.recoil*420,16,86);
  D.crosshair.style.transform='translate(-50%,-50%) scale('+(spread/32)+')';
  D.crosshair.style.opacity=(adsing()||S.ads)?'.35':'1';
  D.hitmarker.style.opacity=S.hitmarkerT>0?1:0;
  const f=D.flashDmg;f.style.opacity=U.clamp(S.damageFlash*.68,0,1);
  D.flashHeal.style.opacity=U.clamp(S.healFlash*.7,0,1);
  P.params.damage=U.clamp(S.damageFlash*.40,0,1);
  P.params.lowhp=player.hp<35?(1-player.hp/35)*(.55+Math.sin(S.realT*4)*.18):0;
  const da=S.dirT>0?U.clamp(S.dirT,0,1)*.85:0,dirs=D.dmgDirs.children;
  for(let i=0;i<dirs.length;i++)dirs[i].style.opacity=(dirs[i].className===S.dirSide?da:0);
  const locked=document.pointerLockElement===canvas;
  const relocking=S.mode==='playing'&&!locked&&!TOUCH&&S.hadLock;
  canvas.style.cursor=(S.mode==='playing'&&!locked&&!TOUCH)?'crosshair':'';
  show(D.btnPopout,S.mode==='playing'&&!locked&&!TOUCH&&!S.hadLock);
  if(relocking){
    D.interact.innerHTML='鼠标控制恢复中 · <b>点击画面立即恢复</b>（不消耗弹药）';
    D.interact.style.opacity=.92;
  }else if(S.mode==='playing'&&!locked&&!TOUCH){
    const edge=Math.abs(S.pointerX)>.82;
    D.interact.innerHTML=edge
      ? '鼠标已到边界 · <b>按住 ← → 继续转向</b> · 或点右上「新窗口打开」获得完整鼠标控制'
      : '预览模式 · 鼠标移动转向，停下即停 · <b>← → 持续转向</b> · ESC 暂停';
    D.interact.style.opacity=edge?1:.92;
  }else{
    D.interact.textContent='手雷 ×'+S.grenadesLeft+'  ·  治疗针 '+(S.medCd>0?Math.ceil(S.medCd)+'s':'就绪');
    D.interact.style.opacity=S.mode==='playing'?.5:0;
  }
  if(S.mode!=='playing'&&D.squadHint)D.squadHint.style.opacity=0;
}

/* ============================== GAME FLOW ============================== */
function startGame(){
  /* reset */
  endZtAbilities();
  KF.dest.reset();
  S.traderOpenAt=0;
  if(D.waveClear)D.waveClear.classList.remove('on');
  if(D.ztAbilities)D.ztAbilities.classList.remove('on');
  S.zeds.forEach(z=>scene.remove(z.root));
  S.projectiles.forEach(p=>scene.remove(p.mesh));S.grenades.forEach(g=>scene.remove(g.mesh));
  S.zeds=[];S.projectiles=[];S.grenades=[];rebuildHits();
  S.wave=0;S.queue=[];S.waveActive=false;S.dosh=120;S.kills=0;S.headshots=0;S.totalDosh=0;
  S.squadKills=0;S.reviveT=0;S.reviveTarget=null;
  S.ztCharge=0;S.ztActive=0;S.ztCooldown=0;S.damageFlash=0;S.hurtChain=0;S.healFlash=0;
  S.dmgMul=1;S.speedMul=1;S.medCdMul=1;S.grenadesLeft=3;S.medCd=0;S.recoil=0;S.recoilPitch=0;S.kick=0;
  S.wpn=makeWeapons();
  S.cur=0;S.view.forEach((v,i)=>v.group.visible=i===0);
  player.pos.set(0,1.7,22);player.vel.set(0,0,0);player.vy=0;
  player.yaw=0;player.pitch=0;player.hp=100;player.armor=75;player.grounded=true;
  spawnSquad();
  D.killfeed.innerHTML='';show(D.bossBox,false);
  D.ztOverlay.classList.remove('on');
  show(D.menu,false);show(D.end,false);show(D.pause,false);show(D.trader,false);show(D.hud,true);
  S.mode='playing';S.t=0;S.gameT=0;S.nextFire=0;S.reloadEnd=0;S.reloading=false;
  S.flashT=0;S.swingT=0;S.shake=0;S.swayX=0;S.swayY=0;S.ztActive=0;
  S.adsK=0;S.roll=0;S.landKick=0;S.viewKick=0;S.kickYaw=0;S.kickPitch=0;
  S.shoulder=false;S.shK=0;S.swayVX=0;S.swayVY=0;S.camSpeed=0;S.lowBreath=0;
  camera.rotation.z=0;camera.fov=76;camera.updateProjectionMatrix();
  P.params.ads=0;P.params.speed=0;P.params.lens=.55;
  clearInput();clearRelock();S.hadLock=false;S.lockFailed=false;
  S.hitStop=0;S.dirT=0;S.dirSide='';P.params.hit=0;
  D.ztOverlay.classList.remove('on');P.params.zed=0;
  A.init();A.resume();
  updateHUD();startWave(1);
}
function endGame(win){
  S.mode='end';S.endWin=win;endZtAbilities();S.traderOpenAt=0;
  if(D.waveClear)D.waveClear.classList.remove('on');
  P.params.damage=0;P.params.lowhp=0;P.params.zed=0;P.params.flash=0;P.params.hit=0;
  S.dirT=0;S.hitStop=0;
  D.ztOverlay.classList.remove('on');clearInput();
  if(document.pointerLockElement===canvas)document.exitPointerLock();
  show(D.hud,false);show(D.end,true);show(D.bossBox,false);
  D.endTitle.className='kf-title '+(win?'win':'dead');
  D.endTitle.innerHTML=win?'YOU <span>SURVIVED</span>':'YOU <span>DIED</span>';
  D.endStats.innerHTML=
    '<div><div class="v">'+S.wave+'</div><div class="k">抵达波次</div></div>'+
    '<div><div class="v">'+S.kills+'</div><div class="k">总击杀 ZED</div></div>'+
    '<div><div class="v">'+S.headshots+'</div><div class="k">爆头</div></div>'+
    '<div><div class="v">£'+U.fmt(S.totalDosh)+'</div><div class="k">累计 DOSH</div></div>'+
    '<div><div class="v">'+S.squadKills+'</div><div class="k">队友击杀</div></div>';
  A.wave();
}
function resume(){
  if(S.mode!=='paused')return;
  S.mode='playing';show(D.pause,false);clearInput();lock();relock();
}

/* ============================== PLAYER UPDATE ============================== */
const tmpDir=new T.Vector3(),tmpMove=new T.Vector3(),viewTmp=new T.Vector3();
function updatePlayer(dt,rt){
  /* keyboard turn: unlimited, held-key only, works without pointer lock */
  let turn=0;
  if(key('ArrowLeft'))turn+=1;
  if(key('ArrowRight'))turn-=1;
  if(turn)player.yaw+=turn*2.0*rt;
  S.recoilPitch=U.damp(S.recoilPitch,0,4.5,rt);
  camera.rotation.y=player.yaw;camera.rotation.x=player.pitch+S.recoilPitch;
  /* movement */
  const f=forwardVec(_f),r=rightVec(_r);
  tmpMove.set(0,0,0);
  if(key('KeyW')||key('ArrowUp'))tmpMove.add(f);
  if(key('KeyS')||key('ArrowDown'))tmpMove.sub(f);
  if(key('KeyD'))tmpMove.add(r);
  if(key('KeyA'))tmpMove.sub(r);
  /* analog stick: +my = forward, +mx = strafe right */
  if(S.touch.my)tmpMove.addScaledVector(f,S.touch.my);
  if(S.touch.mx)tmpMove.addScaledVector(r,S.touch.mx);
  const moving=tmpMove.lengthSq()>.001;
  if(moving)tmpMove.normalize();
  const sprint=key('ShiftLeft')||key('ShiftRight')||S.touch.sprint;
  let speed=(sprint?7.4:4.9)*S.speedMul*(adsing()?.58:1);
  const targetVX=tmpMove.x*speed,targetVZ=tmpMove.z*speed;
  player.vel.x=U.damp(player.vel.x,targetVX,moving?11:8,rt);
  player.vel.z=U.damp(player.vel.z,targetVZ,moving?11:8,rt);
  player.pos.x+=player.vel.x*rt;player.pos.z+=player.vel.z*rt;
  /* jump & gravity */
  const wasGrounded=player.grounded;
  if((key('Space'))&&player.grounded){player.vy=5.6;player.grounded=false;}
  player.vy-=17*rt;player.pos.y+=player.vy*rt;
  if(player.pos.y<=1.7){
    if(!wasGrounded)S.landKick=U.clamp(-player.vy*.020,0,.16);
    player.pos.y=1.7;player.vy=0;player.grounded=true;
  }
  W.resolveCircle(player.pos,.42);

  /* head bob + view shake + 第一人称镜头语言 */
  const spd=Math.hypot(player.vel.x,player.vel.z);
  S.bob+=rt*spd*1.55;
  S.shake=U.damp(S.shake,0,6,rt);
  const shakeX=(Math.random()-.5)*S.shake*.022,shakeY=(Math.random()-.5)*S.shake*.022;
  S.landKick=U.damp(S.landKick,0,9,rt);
  S.viewKick=U.damp(S.viewKick,0,7,rt);
  S.kickYaw=U.damp(S.kickYaw,0,9,rt);
  S.kickPitch=U.damp(S.kickPitch,0,9,rt);
  S.shK=U.damp(S.shK,S.shoulder?1:0,8,rt);
  /* 横向移动带出轻微镜头倾斜，快速转视角时枪/镜头有重量差 */
  const strafe=U.clamp(player.vel.x*r.x+player.vel.z*r.z, -7, 7)/7;
  const targetRoll=-strafe*.017+S.swayX*.18-S.shK*.012;
  S.roll=U.damp(S.roll,targetRoll,7,rt);
  camera.rotation.z=S.roll+S.viewKick*.012*Math.sin(S.realT*41);
  /* 肩射视角：相机右后偏移，朝向不变，hitscan 方向保持与准星一致 */
  const shX=S.shK*.62,shZ=S.shK*.30;
  camera.position.set(
    player.pos.x + r.x*shX - f.x*shZ + shakeX + S.kickYaw,
    player.pos.y + Math.sin(S.bob)*.026*U.clamp(spd/5,0,1) + shakeY
      - S.landKick - S.shK*.05 + S.kickPitch,
    player.pos.z + r.z*shX - f.z*shZ);
  S.camSpeed=U.damp(S.camSpeed,U.clamp(spd/7.4,0,1),6,rt);

  /* timers */
  P.params.hit=U.damp(P.params.hit,0,8,rt);
  S.dirT=Math.max(0,S.dirT-rt*1.8);
  if(S.medCd>0)S.medCd=Math.max(0,S.medCd-rt);
  if(S.reloading&&S.t>=S.reloadEnd)finishReload();
  if(S.hitmarkerT>0)S.hitmarkerT-=rt;
  S.damageFlash=Math.max(0,S.damageFlash-rt*2.5);
  S.hurtChain=Math.max(0,S.hurtChain-rt*1.6);
  S.healFlash=Math.max(0,S.healFlash-rt*2.2);
  if(S.flashT>0){S.flashT-=rt;}else{
    const v=curV();v.flashCore.material.opacity=0;v.flashStar.material.opacity=0;
    muzzleLight.intensity=U.damp(muzzleLight.intensity,0,22,rt);
  }
  S.recoil=U.damp(S.recoil,0,7,rt);
  S.kick=U.damp(S.kick,0,9,rt);
  /* 弹簧式惯性 sway：枪比视角慢一拍，转身时有重量感 */
  S.swayVX=U.damp(S.swayVX,S.swayX,9,rt);
  S.swayVY=U.damp(S.swayVY,S.swayY,9,rt);
  S.swayX=U.damp(S.swayX,0,7,rt);S.swayY=U.damp(S.swayY,0,7,rt);
  S.ads=adsing();
  S.adsK=U.damp(S.adsK,S.ads?1:0,11,rt);

  /* zed-time */
  if(S.ztActive>0){
    S.ztActive-=rt;
    if(S.ztActive<=0){S.ztActive=0;S.ztCooldown=9;A.zedTime(false);
      D.ztOverlay.classList.remove('on');endZtAbilities();}
  }else if(S.ztCooldown>0)S.ztCooldown-=rt;
  P.params.zed=U.damp(P.params.zed,S.ztActive>0?1:0,4,rt);

  /* firing */
  if(firing()&&!S.reloading){
    const w=curW();
    /* touch fire is treated as "pressed" every frame so semi-auto weapons
       still fire at their own rate while the finger stays down */
    if(w.auto||S.mouse.pressed||S.touch.fire)fire();
  }
  S.mouse.pressed=false;

  /* view weapon transform：ADS 连续过渡 + 惯性 sway + 落地/肩射补偿 */
  const v=curV(),b=v.base;
  const adsK=S.adsK;
  const swx=S.swayVX+S.swayX*.35,swy=S.swayVY+S.swayY*.35;
  const bobAmt=U.clamp(spd/5,0,1)*(1-adsK*.7);
  const tx=U.lerp(b.x,0.0,adsK)+swx+Math.cos(S.bob)*.011*bobAmt+S.shK*.10;
  const ty=U.lerp(b.y,-0.165,adsK)+swy+Math.sin(S.bob*2)*.010*bobAmt
           -S.recoil*.35-S.landKick*.30;
  const tz=U.lerp(b.z,-0.44,adsK)+S.recoil*.42+S.shK*.06;
  v.group.position.set(U.damp(v.group.position.x,tx,14,rt),
                       U.damp(v.group.position.y,ty,14,rt),U.damp(v.group.position.z,tz,14,rt));
  let rotX=-S.recoil*2.3+swy*1.6-S.landKick*.30,
      rotY=swx*1.8+S.roll*.35,
      rotZ=swx*1.2-S.roll*1.7-S.shK*.05;
  if(S.reloading){
    const p=U.clamp(1-(S.reloadEnd-S.t)/curW().reload,0,1);
    rotX-=Math.sin(p*Math.PI)*.75;rotZ+=Math.sin(p*Math.PI)*.55;
    v.group.position.y-=Math.sin(p*Math.PI)*.14;
  }
  if(S.swingT>0){S.swingT-=rt;rotZ-=Math.sin((1-S.swingT/.3)*Math.PI)*1.1;}
  if(curW().kind==='melee'&&S.swingT<=0)S.swingT=0;
  v.group.rotation.set(rotX,rotY,rotZ);
  /* FOV 状态机：腰射 / ADS / 冲刺 / Zed-Time / 肩射 / 低血量呼吸 */
  S.lowBreath+=rt;
  const low=U.clamp((45-player.hp)/45,0,1);
  const breath=Math.sin(S.lowBreath*2.4)*low*1.3;
  const targetFov=76-18*adsK+(sprint&&spd>3?6:0)*(1-adsK)
    -(S.ztActive>0?4:0)+S.shK*3+breath+S.viewKick*1.4;
  camera.fov=U.damp(camera.fov,targetFov,9,rt);camera.updateProjectionMatrix();
  /* 枪口光跟随 rig 的 180° 朝向修正，用真实世界位置反算相机局部坐标 */
  camera.updateMatrixWorld(true);
  v.muzzle.getWorldPosition(viewTmp);camera.worldToLocal(viewTmp);
  muzzleLight.position.copy(viewTmp);
  /* 后处理镜头参数：ADS 景深、冲刺径向模糊、夜雨镜头水痕 */
  P.params.ads=adsK;
  P.params.speed=S.camSpeed*(sprint?.9:.55)+S.viewKick*.25;
  P.params.lens=.55+U.clamp(S.ztActive*.18,0,.30);
}

/* ============================== MAIN LOOP ============================== */
let last=performance.now();
function loop(now){
  requestAnimationFrame(loop);
  const rt=Math.min(Math.max((now-last)/1000,.0001),.05);last=now;
  S.realT+=rt;
  const scale=S.ztActive>0?.34:1;
  const stop=S.hitStop>0?.22:1;          /* brief hit-stop on kills */
  const dt=rt*scale*stop;
  if(S.hitStop>0)S.hitStop=Math.max(0,S.hitStop-rt);
  if(S.mode==='playing'||S.mode==='trader'){
    S.t+=rt;S.gameT+=dt;
    if(S.mode==='playing'){
      updatePlayer(dt,rt);
      updateAllies(dt);
      updateZeds(dt,rt);
      updateProjectiles(dt);
      updateTracers(dt);
      updateZtAbilities(rt);
      updateWave(dt);
      if(S.ztCharge>=100&&S.ztActive<=0&&S.ztCooldown<=0){
        /* auto trigger only on a headshot burst; manual E otherwise */
      }
    }else{
      S.traderTimer-=rt;
      D.traderTimer.textContent=Math.max(0,Math.ceil(S.traderTimer));
      if(S.traderTimer<=0)closeTrader();
    }
    KF.fx.update(dt);
    KF.dest.update(dt);
    hudFrame(rt);
  }
  if(S.mode==='loading'||S.mode==='menu'||S.mode==='end'){
    const a=S.realT*.11;
    camera.position.set(Math.cos(a)*27,10.8+Math.sin(a*.6)*1.6,Math.sin(a)*27);
    camera.lookAt(0,2.2,0);
    camera.fov=68;camera.updateProjectionMatrix();
    /* 离开对局后收回镜头特效，避免菜单/结算继承 ADS 景深或冲刺模糊 */
    P.params.ads=U.damp(P.params.ads,0,8,rt);
    P.params.speed=U.damp(P.params.speed,0,8,rt);
    P.params.lens=U.damp(P.params.lens,.55,8,rt);
  }
  /* Fade only cover props that sit right on the camera plane; restore all of
     them outside a live round (trader/menu/end screens). */
  W.updateCameraOcclusion(S.mode==='playing'?camera:null);
  W.update(rt,S.realT);
  P.render(S.realT);
}

/* ============================== BOOT ============================== */
$('btnStart').onclick=()=>{A.init();A.resume();startGame();lock();};
$('btnRestart').onclick=()=>{startGame();lock();};
$('btnResume').onclick=resume;
$('btnCloseTrader').onclick=closeTrader;
function popout(){try{window.open(location.href,'_blank');}catch(e){}}
$('btnPopout').onclick=popout;
$('btnPopoutMenu').onclick=popout;
function boot(){
  S.mode='menu';
  spawnSquad();            /* squad stands guard behind the menu backdrop too */
  S.view.forEach(v=>v.group.visible=false);
  show(D.loading,false);show(D.menu,true);
  updateAmmoHUD();
}
if(KF.ready)boot();else KF.onReady=boot;
requestAnimationFrame(loop);

})();
