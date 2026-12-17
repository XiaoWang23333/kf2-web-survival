/* KILLING FLOOR 2 — WEB EDITION / entities: zeds, view weapons, projectiles */
(function(){
'use strict';
const KF=window.KF,U=KF.util,mat=KF.mat;
const T=THREE;
/* solid colours are authored in sRGB; convert to linear because the composite
   pass applies the display gamma. Textures are already flagged sRGB. */
function lin(hex){return new T.Color(hex).convertSRGBToLinear();}

/* ---------- geometry cache ---------- */
const GC={};
function bg(w,h,d){const k='b'+w+'_'+h+'_'+d;return GC[k]||(GC[k]=new T.BoxGeometry(w,h,d));}
function cg(rt,rb,h,s){const k='c'+rt+'_'+rb+'_'+h+'_'+s;return GC[k]||(GC[k]=new T.CylinderGeometry(rt,rb,h,s));}
function sph(r,s){const k='s'+r+'_'+s;return GC[k]||(GC[k]=new T.SphereGeometry(r,s,Math.max(6,s/2|0)));}
function piece(parent,geo,m,x,y,z,part,cast){
  const o=new T.Mesh(geo,m);o.position.set(x,y,z);o.castShadow=!!cast;o.receiveShadow=false;
  if(part)o.userData.part=part; parent.add(o);return o;
}

/* ---------- shared material factory ---------- */
/* CC0 Poly Haven surface maps give the rig real skin / fabric grain and normal
   detail. lin(color) still carries the per-class tint, so all 16 zeds and the
   3 squadmates stay readable at a glance. */
function flesh(color){
  return mat({map:KF.assets.charFlesh||KF.assets.flesh,
    normalMap:KF.assets.charFleshN||null,normalScale:new T.Vector2(.42,.42),
    color:lin(color),roughness:.94,metalness:0,
    emissive:0x000000,emissiveIntensity:1});
}
function cloth(color){
  return mat({map:KF.assets.charCloth||null,
    normalMap:KF.assets.charClothN||null,normalScale:new T.Vector2(.32,.32),
    color:lin(color),roughness:1,metalness:0});
}
function denim(color){
  return mat({map:KF.assets.charDenim||null,
    normalMap:KF.assets.charDenimN||null,normalScale:new T.Vector2(.38,.38),
    color:lin(color),roughness:1,metalness:0});
}
function steel(color){ return mat({color:lin(color||0x4c5257),roughness:.48,metalness:.82}); }
const eyeMat=()=>new T.MeshBasicMaterial({color:0xffd24a,fog:false});
const glowMat=(c,o)=>new T.MeshBasicMaterial({color:c,transparent:true,opacity:o===undefined?.55:o,fog:false});

/* ============================== HUMANOID BUILDER ============================== */
/* cfg: {scale, skin, shirt, torso:[w,h,d], head:[w,h,d], arm, leg, hunch, bulk} */
function humanoid(cfg){
  const root=new T.Group();
  const skin=flesh(cfg.skin||0x9c4b42), clothM=cloth(cfg.shirt||0x2e3330);
  const dark=denim(0x1b1e20), metal=steel(0x545a5e);
  const mats=[skin,clothM,dark,metal];
  const hits=[],pivots={},eyes=[];
  const tw=cfg.torso?cfg.torso[0]:.62, th=cfg.torso?cfg.torso[1]:.80, td=cfg.torso?cfg.torso[2]:.36;
  const bulk=cfg.bulk||1;
  const hunch=cfg.hunch||0;

  const body=new T.Group(); root.add(body);
  body.rotation.x=hunch;

  /* pelvis */
  const pel=new T.Mesh(sph(.5,10),clothM);
  pel.position.set(0,.92,0);pel.scale.set(tw*.84,.32,td*.92);
  pel.userData.part='body';pel.castShadow=true;body.add(pel);hits.push(pel);
  /* rounded torso */
  const torso=new T.Mesh(sph(.5,12),skin);
  torso.position.set(0,.92+th/2+.12,0);torso.scale.set(tw,th,td*1.14);
  torso.userData.part='body';torso.castShadow=true;body.add(torso);hits.push(torso);
  /* torn cloth strips instead of a flat slab */
  for(let i=0;i<4;i++){
    const st=new T.Mesh(bg(tw*.34,th*.55,.05),clothM);
    st.position.set((i-1.5)*tw*.25,.92+th*.60,td*.54);
    st.rotation.z=U.rand(-.25,.25);st.rotation.x=U.rand(-.12,.12);
    st.userData.part='body';body.add(st);hits.push(st);
  }
  /* exposed ribs / wounds */
  for(let i=0;i<3;i++){
    const r=piece(body,bg(tw*.55,.035,.04),dark,0,1.12+i*.16+(th-.8)*.4,td*.54,null,false);
    r.rotation.z=U.rand(-.14,.14);
  }
  /* neck */
  piece(body,cg(.10,.12,.20,8),skin,0,.92+th+.22,0,'body',false);

  /* head pivot */
  const hp=new T.Group(); hp.position.set(0,.92+th+.34,0); body.add(hp); pivots.head=hp;
  const hw=cfg.head?cfg.head[0]:.30,hh=cfg.head?cfg.head[1]:.34,hd=cfg.head?cfg.head[2]:.30;
  const head=new T.Mesh(sph(.5,12),skin);
  head.scale.set(hw,hh,hd);head.userData.part='head';head.castShadow=true;
  hp.add(head);hits.push(head);
  /* jaw */
  const jaw=piece(hp,bg(hw*.82,hh*.28,hd*.86),skin,0,-hh*.55,hd*.08,'head',false);
  hits.push(jaw);
  /* brow ridge */
  piece(hp,bg(hw*1.06,.055,hd*.5),dark,0,hh*.24,hd*.48,null,false);
  /* eyes */
  const eMat=eyeMat(); mats.push(eMat); eyes.push(eMat);
  for(const s of [-1,1]){
    const e=piece(hp,bg(.055,.045,.03),eMat,s*hw*.25,hh*.08,hd/2+.012,null,false);
    e.material=eMat;
  }
  /* mouth / teeth */
  piece(hp,bg(hw*.5,.05,.02),dark,0,-hh*.30,hd/2+.012,null,false);
  /* hair / scalp patch */
  if(cfg.hair!==false){
    const hair=piece(hp,bg(hw*1.05,.10,hd*1.05),dark,0,hh*.46,-.01,null,false);
    hair.rotation.z=U.rand(-.08,.08);
  }

  /* arms */
  const al=cfg.arm||.44;
  pivots.arms=[]; pivots.forearms=[];
  for(const s of [-1,1]){
    const a=new T.Group(); a.position.set(s*(tw/2+.10),.92+th+.02,0); body.add(a); pivots.arms.push(a);
    piece(a,bg(.19*bulk,al,.19*bulk),skin,0,-al/2,0,'body',true);
    piece(a,cg(.12*bulk,.12*bulk,.10,8),clothM,0,-al*.10,0,null,false);
    const f=new T.Group(); f.position.set(0,-al,0); a.add(f); pivots.forearms.push(f);
    piece(f,bg(.16*bulk,al*.92,.16*bulk),skin,0,-al*.46,0,'body',true);
    const hand=piece(f,bg(.18*bulk,.16,.14*bulk),skin,0,-al*.98,0,'body',false);
    hand.userData.isHand=true;
    pivots['hand'+(s<0?'L':'R')]=hand;
  }

  /* legs */
  const ll=cfg.leg||.48;
  pivots.legs=[]; pivots.shins=[];
  for(const s of [-1,1]){
    const l=new T.Group(); l.position.set(s*tw*.27,.90,0); body.add(l); pivots.legs.push(l);
    piece(l,bg(.22*bulk,ll,.23*bulk),clothM,0,-ll/2,0,'body',true);
    const sh=new T.Group(); sh.position.set(0,-ll,0); l.add(sh); pivots.shins.push(sh);
    piece(sh,bg(.19*bulk,ll*.94,.20*bulk),skin,0,-ll*.47,0,'body',true);
    piece(sh,bg(.22*bulk,.13,.34*bulk),dark,0,-ll*.98,.09,null,false);
  }

  /* contact shadow */
  const shadow=new T.Mesh(new T.PlaneGeometry(1.25*bulk,1.25*bulk),
    new T.MeshBasicMaterial({map:KF.assets.blood,color:0x000000,transparent:true,opacity:.42,
      depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}));
  shadow.rotation.x=-Math.PI/2; shadow.position.y=.02; root.add(shadow);

  /* collect all hit meshes (deduplicated) */
  const seen=new Set();
  root.traverse(o=>{ if(o.isMesh&&o.userData.part&&!seen.has(o)){seen.add(o);hits.push(o);} });
  /* snapshot of the low-poly core so a CC0 realistic body can replace only the
     visual shell while every hitscan mesh stays alive (r128 raycasts invisible
     meshes, so hiding them does not change aiming or headshot logic) */
  const vis={root,body,skin,clothM,mats,hits,head:head,pivots,shadow,eyes,bodyBaseY:0,deathLift:.26,
    height:1.85,headY:1.62,radius:.42*bulk};
  /* snapshot of the low-poly shell (ALL meshes, including eyes / hair / brow
     that are not hit boxes) so a CC0 realistic body can replace only the visual
     shell while every hitscan mesh stays alive (r128 raycasts invisible meshes,
     so hiding them does not change aiming or headshot logic) */
  const coreMeshes=[];body.traverse(o=>{if(o.isMesh)coreMeshes.push(o);});
  vis.coreMeshes=coreMeshes;vis.coreHits=hits.slice();
  return vis;
}

/* ==================== PROPS FOLLOW THE SKELETON ====================
   Per-class props (riot helmets/visors, slasher blades, scrake chainsaw, Hans'
   launcher and shoulder armour, belly sacs) are built on the procedural hinge
   pivots AFTER the low-poly shell snapshot. Once the realistic body is driven
   by a real skeleton those pivots no longer describe where the limbs are, so
   re-parent each visible prop onto the matching bone with attach() (which
   preserves its world transform). Hit meshes ride along, so hit boxes and
   headshot surfaces finally move with the animation too. */
function attachPropsToBones(vis,sk){
  const skel=sk.skeleton;
  if(!skel||!vis.pivots)return;
  const core=new Set(vis.coreMeshes),p=vis.pivots,props=[];
  vis.body.traverse(o=>{
    if(o.isMesh&&!o.isSkinnedMesh&&!core.has(o)&&o!==sk.mesh&&!o.userData.charSkin)props.push(o);
  });
  if(!props.length)return;
  vis.root.updateMatrixWorld(true);
  for(const o of props){
    let n='Torso';
    if(o.parent===p.head)n='Head';
    else if(p.forearms&&p.forearms[0]===o.parent)n='LowerArmL';
    else if(p.forearms&&p.forearms[1]===o.parent)n='LowerArmR';
    else if(p.arms&&p.arms[0]===o.parent)n='UpperArmL';
    else if(p.arms&&p.arms[1]===o.parent)n='UpperArmR';
    else if(o.position.y>1.95)n='Neck';
    const b=skel.getBoneByName(n);
    if(b)b.attach(o);
  }
}

/* ============================== AUTOMATIC GROUNDING ============================== */
/* Every zed has different leg lengths, hunch and props (chainsaws, backpacks,
   capes). Hand-tuned lift constants inevitably sink or float some of them, so
   measure the real geometry and derive both the standing offset and the
   collapsed-corpse offset from bounding boxes instead. */
function groundZed(vis,key){
  const body=vis.body, root=vis.root, def=KF.ZTYPES[key]||{};
  const forearms=vis.pivots.forearms||[];
  const aliveX=body.rotation.x, aliveZ=body.rotation.z, aliveY=body.position.y;
  /* splayed blades are folded back to vertical while the corpse collapses */
  vis.deathFold=def.dualBlade?[-.95,.95]:null;
  const armZ=forearms.map(f=>f.rotation.z);
  const measure=()=>{
    root.position.set(0,0,0); root.scale.setScalar(1); root.updateMatrixWorld(true);
    const b=new T.Box3().setFromObject(body);
    return Number.isFinite(b.min.y)?b.min.y:0;
  };
  /* standing: feet rest just above y=0 */
  const standing=measure();
  vis.bodyBaseY=aliveY+(.05-standing);
  body.position.y=vis.bodyBaseY;
  /* collapse: fall sideways, not face-first (forward-pointing props such as the
     scrake chainsaw would otherwise rotate straight into the floor) */
  vis.deathRotX=vis.crawler?aliveX:.12;
  vis.deathRotZ=vis.crawler?0:(Math.random()<.5?-1:1)*1.52;
  body.rotation.x=vis.deathRotX; body.rotation.z=vis.deathRotZ;
  body.position.y=vis.bodyBaseY;
  /* measure the real death pose, including any folded props, so deathLift is
     never derived from a silhouette the corpse will not actually have */
  if(vis.deathFold)forearms.forEach((f,i)=>{f.rotation.z=vis.deathFold[i];});
  const collapsed=measure();
  vis.deathLift=.05-collapsed;
  /* restore the standing pose */
  if(vis.deathFold)forearms.forEach((f,i)=>{f.rotation.z=armZ[i];});
  body.rotation.x=aliveX; body.rotation.z=aliveZ;
  body.position.y=vis.bodyBaseY;
  root.updateMatrixWorld(true);
}

/* ============================== ZED TYPE DEFINITIONS ============================== */
KF.ZTYPES={
  clot:{name:'CLOT',hp:74,head:2.6,speed:2.05,dmg:9,range:1.55,cd:1.15,dosh:12,scale:1.0,skin:0x9c4b42,shirt:0x333a34,
    voice:1.0,color:'#c9a0a0'},
  crawler:{name:'CRAWLER',hp:58,head:2.4,speed:3.70,dmg:8,range:1.45,cd:.9,dosh:14,scale:.95,skin:0x8a4038,shirt:0x242b26,
    voice:1.5,color:'#b98a7a',crawl:true},
  stalker:{name:'STALKER',hp:82,head:2.8,speed:2.85,dmg:13,range:1.6,cd:1.25,dosh:22,scale:1.02,skin:0x6b6f72,shirt:0x1a2220,
    voice:1.3,color:'#8fa0a6',stealth:true},
  gorefast:{name:'GOREFAST',hp:118,head:2.6,speed:3.35,dmg:16,range:1.75,cd:.95,dosh:24,scale:1.03,skin:0xa33228,shirt:0x2a2320,
    voice:.9,color:'#e05a42',blade:true},
  bloat:{name:'BLOAT',hp:230,head:2.0,speed:1.05,dmg:19,range:1.9,cd:1.8,dosh:30,scale:1.15,skin:0x7c8a52,shirt:0x3a3f2a,
    voice:.65,color:'#a8b46a',bloat:true},
  husk:{name:'HUSK',hp:185,head:2.5,speed:1.45,dmg:14,range:16,cd:2.7,dosh:34,scale:1.05,skin:0x6d4a3c,shirt:0x3b2a22,
    voice:.75,color:'#ff9a3c',ranged:true},
  siren:{name:'SIREN',hp:165,head:2.6,speed:1.7,dmg:17,range:8.5,cd:3.2,dosh:32,scale:1.02,skin:0x8e6a63,shirt:0x30252c,
    voice:1.8,color:'#d47fa8',ranged:true,scream:true},
  scrake:{name:'SCRAKE',hp:520,head:1.9,speed:2.0,dmg:29,range:2.1,cd:1.35,dosh:90,scale:1.22,skin:0x8d8a80,shirt:0x4a4c46,
    voice:.55,color:'#d8d4c8',chainsaw:true,rage:true},
  fleshpound:{name:'FLESHPOUND',hp:820,head:1.7,speed:1.9,dmg:44,range:2.2,cd:1.6,dosh:140,scale:1.42,skin:0xa8483a,shirt:0x25221f,
    voice:.45,color:'#ff5538',fists:true,rage:true},
  patriarch:{name:'THE PATRIARCH',hp:4600,head:1.7,speed:2.15,dmg:34,range:20,cd:2.2,dosh:900,scale:1.38,skin:0x8f8277,shirt:0x1c2026,
    voice:.4,color:'#ff4b30',boss:true,ranged:true,stealth:true},
  /* ---------- wave-2 roster ---------- */
  slasher:{name:'SLASHER',hp:96,head:2.9,speed:4.50,dmg:14,range:1.7,cd:.75,dosh:26,scale:.96,skin:0xb03a2c,shirt:0x1d1a1a,
    voice:1.6,color:'#ff6a4a',dualBlade:true,dodge:true},
  rioter:{name:'RIOTER',hp:340,head:2.2,speed:1.35,dmg:22,range:1.9,cd:1.5,dosh:44,scale:1.12,skin:0x8a8073,shirt:0x22272c,
    voice:.8,color:'#9fb4c4',riot:true,armor:.55},
  cyst:{name:'CYST',hp:52,head:3.0,speed:2.90,dmg:7,range:1.4,cd:.9,dosh:11,scale:.88,skin:0x9fae5e,shirt:0x39402a,
    voice:1.7,color:'#b9d15a',cyst:true,deathBurst:{radius:3.6,dmg:16,count:34,color:0x9fc23a}},
  quarterpound:{name:'QUARTER POUND',hp:380,head:1.8,speed:2.40,dmg:30,range:2.0,cd:1.3,dosh:75,scale:1.18,skin:0xb8562f,shirt:0x241d18,
    voice:.6,color:'#ff8a3c',pound:true,rage:true,rageAt:.78},
  gascrawler:{name:'GAS CRAWLER',hp:70,head:2.5,speed:4.00,dmg:9,range:1.5,cd:.85,dosh:18,scale:.92,skin:0x6f8a48,shirt:0x24301c,
    voice:1.5,color:'#a8c95a',crawl:true,gas:true,deathBurst:{radius:4.2,dmg:20,count:40,color:0x8fae3a}},
  hans:{name:'HANS VOLTER',hp:3200,head:1.8,speed:2.60,dmg:30,range:17,cd:1.9,dosh:650,scale:1.28,skin:0xd8cbbc,shirt:0xe4e6e2,
    voice:.5,color:'#a8e0ff',boss:true,ranged:true,hans:true,projectile:'toxic'}
};

/* ---------- build a zed's visuals ---------- */
KF.buildZed=function(key){
  const d=KF.ZTYPES[key];
  let vis;
  if(d.crawl){
    vis=humanoid({skin:d.skin,shirt:d.shirt,torso:[.52,.72,.34],head:[.30,.30,.32],arm:.42,leg:.40,hunch:.95,scale:d.scale,hair:false});
    /* tilt the torso into a four-legged crawl, but keep every limb above y=0. */
    vis.body.rotation.x=1.15;
    vis.body.position.set(0,.20,-1.18); vis.bodyBaseY=.20;
    vis.height=.95;vis.headY=.95;vis.radius=.50;
    vis.pivots.legs.forEach(l=>l.rotation.x=-.55); vis.pivots.arms.forEach(a=>a.rotation.x=-.45);
    vis.crawler=true;
  }else if(key==='bloat'||d.cyst){
    const big=key==='bloat';
    vis=humanoid({skin:d.skin,shirt:d.shirt,
      torso:big?[1.05,1.05,.86]:[.74,.84,.62],head:[.24,.26,.25],
      arm:big?.36:.42,leg:big?.34:.40,bulk:big?1.45:1.12,hunch:.16,hair:false});
    const belly=new T.Mesh(sph(big?.62:.46,12),vis.skin);
    belly.scale.set(big?1.05:.98,big?.95:.92,big?.84:.80);
    belly.position.set(0,big?1.45:1.28,big?.16:.12);
    belly.userData.part='body';belly.castShadow=true;vis.body.add(belly);vis.hits.push(belly);
    vis.height=big?2.15:1.90;vis.headY=big?2.30:1.98;vis.radius=big?.68:.54;
  }else if(key==='fleshpound'||d.pound){
    const big=key==='fleshpound';
    vis=humanoid({skin:d.skin,shirt:d.shirt,
      torso:big?[1.02,1.02,.62]:[.86,.88,.54],head:[.32,.34,.32],
      arm:big?.62:.54,leg:big?.58:.50,bulk:big?1.65:1.38,hunch:.22});
    /* glowing mechanical fists */
    vis.pivots.forearms.forEach(f=>{
      const glow=new T.Mesh(bg(.42,.40,.42),glowMat(big?0xff3b18:0xff8a20,.75));
      glow.position.set(0,-.60,0);f.add(glow);vis.mats.push(glow.material);
      const fist=new T.Mesh(bg(.44,.40,.44),steel(big?0x5a3a30:0x6a3a22));
      fist.position.set(0,-.60,0);f.add(fist);vis.mats.push(fist.material);
    });
    /* spine lights */
    for(let i=0;i<4;i++){
      const l=new T.Mesh(bg(.10,.10,.06),glowMat(big?0xff4020:0xffa020,.9));
      l.position.set(0,1.25+i*.20,-.34);vis.body.add(l);vis.mats.push(l.material);
    }
    vis.height=big?2.85:2.45;vis.headY=big?2.52:2.20;vis.radius=big?.68:.60;
  }else if(key==='scrake'){
    vis=humanoid({skin:d.skin,shirt:d.shirt,torso:[.78,.92,.44],head:[.32,.36,.32],arm:.55,leg:.53,bulk:1.25,hunch:.10});
    /* blood-stained apron */
    const apron=new T.Mesh(bg(.80,1.15,.06),cloth(0x7b7368));apron.position.set(0,1.10,.26);
    apron.rotation.z=U.rand(-.06,.06);
    apron.userData.part='body';vis.body.add(apron);vis.hits.push(apron);vis.mats.push(apron.material);
    /* chainsaw on right arm */
    const saw=new T.Group();saw.position.set(0,-.62,.10);vis.pivots.forearms[1].add(saw);
    const bodySaw=new T.Mesh(bg(.26,.30,.80),steel(0x8c3a24));saw.add(bodySaw);vis.mats.push(bodySaw.material);
    const blade=new T.Mesh(bg(.12,.12,1.15),steel(0x9aa0a2));blade.position.z=.72;saw.add(blade);vis.mats.push(blade.material);
    for(let i=0;i<7;i++){
      const tooth=new T.Mesh(bg(.15,.05,.06),steel(0xc8cdd0));tooth.position.set(0,.07,.25+i*.16);saw.add(tooth);
    }
    const sglow=new T.Mesh(bg(.30,.16,.30),glowMat(0xff7a20,.5));sglow.position.set(0,0,-.28);saw.add(sglow);vis.mats.push(sglow.material);
    vis.height=2.35;vis.headY=2.22;vis.radius=.55;
  }else if(d.riot){
    vis=humanoid({skin:d.skin,shirt:d.shirt,torso:[.80,.92,.46],head:[.30,.32,.30],
      arm:.50,leg:.50,bulk:1.22,hunch:.06});
    vis.height=2.20;vis.headY=2.10;vis.radius=.58;
  }else if(d.dualBlade){
    vis=humanoid({skin:d.skin,shirt:d.shirt,torso:[.44,.82,.28],head:[.27,.30,.28],
      arm:.52,leg:.52,bulk:.90,hunch:.42,hair:false});
    vis.height=2.05;vis.headY=1.94;vis.radius=.40;
  }else if(d.hans){
    vis=humanoid({skin:d.skin,shirt:d.shirt,torso:[.72,.94,.42],head:[.31,.34,.31],
      arm:.56,leg:.54,bulk:1.08,hunch:.04});
    vis.height=2.55;vis.headY=2.40;vis.radius=.60;
  }else{
    vis=humanoid({skin:d.skin,shirt:d.shirt,torso:key==='stalker'?[.48,.80,.30]:undefined,
      head:undefined,arm:key==='gorefast'?.50:undefined,leg:undefined,
      hunch:key==='gorefast'?.30:(key==='stalker'?.38:.14),hair:key!=='husk'});
  }

  /* per-type extras */
  if(d.dualBlade){
    /* Blades run across the screen plane instead of down the view axis: a z-aligned
       blade points straight at the player and foreshortens into a stub. These are
       long in Y and splayed ~55deg outward, so both arms read as a wide V. */
    vis.pivots.forearms.forEach((f,i)=>{
      const s=i?1:-1, rot=-s*.95;
      const blade=new T.Mesh(bg(.075,1.15,.085),steel(0xc9ced2));
      blade.position.set(s*.40,-.18,.18);blade.rotation.set(-.12,0,rot);
      blade.userData.part='body';f.add(blade);vis.hits.push(blade);vis.mats.push(blade.material);
      const edge=new T.Mesh(bg(.022,1.10,.10),glowMat(0xff5a28,.9));
      edge.position.set(s*.40,-.18,.245);edge.rotation.set(-.12,0,rot);
      f.add(edge);vis.mats.push(edge.material);
      /* pointed tip at the outward end */
      const tip=new T.Mesh(cg(.001,.075,.22,4),steel(0xd8dde0));
      tip.position.set(s*.96,.22,.18);tip.rotation.set(0,0,rot);
      f.add(tip);vis.mats.push(tip.material);
      const guard=new T.Mesh(bg(.22,.10,.14),steel(0x4b5158));
      guard.position.set(0,-.48,.18);f.add(guard);vis.mats.push(guard.material);
    });
  }
  if(d.riot){
    /* A compact helmet hugging the skull, not a floating stack of slabs - the
       old overlapping hair/helmet/visor pieces read as Hans' top hat. */
    const helm=new T.Mesh(bg(.42,.26,.40),steel(0x33475c));helm.position.set(0,.14,-.02);
    vis.pivots.head.add(helm);vis.mats.push(helm.material);
    const peak=new T.Mesh(bg(.46,.055,.28),steel(0x2a3a4c));peak.position.set(0,.03,.22);
    vis.pivots.head.add(peak);vis.mats.push(peak.material);
    const visor=new T.Mesh(bg(.36,.10,.05),glowMat(0x62b4ff,.9));
    visor.position.set(0,-.04,.19);vis.pivots.head.add(visor);vis.mats.push(visor.material);
    const neck=new T.Mesh(bg(.40,.13,.30),steel(0x25313f));neck.position.set(0,-.19,-.09);
    vis.pivots.head.add(neck);vis.mats.push(neck.material);
    /* chest-mounted riot shield — a real, front-facing hit surface */
    const shield=new T.Mesh(bg(.86,1.10,.12),steel(0x3a4148));
    shield.position.set(0,1.18,.44);
    shield.userData.part='body';vis.body.add(shield);vis.hits.push(shield);vis.mats.push(shield.material);
    const rim=new T.Mesh(bg(.94,1.18,.10),steel(0x5e6b78));rim.position.set(0,1.18,.40);
    vis.body.add(rim);vis.mats.push(rim.material);
    const badge=new T.Mesh(bg(.64,.14,.14),glowMat(0x6fa8d0,.9));
    badge.position.set(0,1.48,.52);vis.body.add(badge);vis.mats.push(badge.material);
    const stripe=new T.Mesh(bg(.64,.09,.14),glowMat(0xd8e6f0,.8));
    stripe.position.set(0,.96,.52);vis.body.add(stripe);vis.mats.push(stripe.material);
    /* baton on the right */
    const baton=new T.Mesh(cg(.045,.045,.72,8),steel(0x20242a));
    baton.rotation.x=Math.PI/2;baton.position.set(0,-.60,.30);
    vis.pivots.forearms[1].add(baton);vis.mats.push(baton.material);
  }
  if(d.cyst||d.gas){
    const n=d.gas?3:5;
    for(let i=0;i<n;i++){
      const b=new T.Mesh(sph(d.gas?.18:.13,8),glowMat(d.gas?0x9fc23a:0xb6cf5a,.55));
      b.position.set(U.rand(-.42,.42),U.rand(1.15,1.75),U.rand(.30,.58));
      b.userData.part='body';vis.body.add(b);vis.hits.push(b);vis.mats.push(b.material);
    }
  }
  if(d.hans){
    /* lab coat tails */
    const coat=new T.Mesh(bg(1.04,1.30,.12),cloth(0xd9dcd6));coat.position.set(0,1.05,-.26);
    coat.userData.part='body';vis.body.add(coat);vis.hits.push(coat);vis.mats.push(coat.material);
    /* luminous goggles */
    for(const s of [-1,1]){
      const g=new T.Mesh(cg(.10,.10,.07,10),glowMat(0x7fd8ff,.9));
      g.rotation.x=Math.PI/2;g.position.set(s*.13,.10,.16);vis.pivots.head.add(g);vis.mats.push(g.material);
    }
    /* top hat */
    const brim=new T.Mesh(cg(.32,.32,.05,12),cloth(0x1a1e24));brim.position.set(0,.34,0);
    vis.pivots.head.add(brim);vis.mats.push(brim.material);
    const crown=new T.Mesh(cg(.21,.21,.34,12),cloth(0x1a1e24));crown.position.set(0,.53,0);
    vis.pivots.head.add(crown);vis.mats.push(crown.material);
    /* mechanical throwing arm */
    const arm=new T.Mesh(cg(.13,.13,.50,10),steel(0x8e9aa2));
    arm.position.set(0,-.50,.10);vis.pivots.forearms[1].add(arm);vis.mats.push(arm.material);
    vis.eyes.forEach(e=>e.color.setHex(0x7fd8ff));
  }
  if(d.blade){
    const blade=new T.Mesh(bg(.055,.06,.92),steel(0xb9bec2));
    blade.position.set(0,-.52,.44);blade.rotation.x=-.4;vis.pivots.forearms[1].add(blade);vis.mats.push(blade.material);
    const edge=new T.Mesh(bg(.018,.065,.92),glowMat(0xff3a20,.65));
    edge.position.set(0,-.52,.44);edge.rotation.x=-.4;vis.pivots.forearms[1].add(edge);vis.mats.push(edge.material);
  }
  if(d.ranged&&!d.boss){
    /* husk flamethrower backpack */
    const pack=new T.Mesh(cg(.22,.22,.62,10),steel(0x4a3b32));pack.position.set(0,1.55,-.34);
    pack.rotation.x=.18;vis.body.add(pack);vis.mats.push(pack.material);
    const flame=new T.Mesh(sph(.16,8),glowMat(0xff7a18,.85));flame.position.set(0,1.86,-.38);vis.body.add(flame);vis.mats.push(flame.material);
    const nozzle=new T.Mesh(cg(.10,.13,.44,8),steel(0x6a5340));
    nozzle.rotation.x=Math.PI/2;nozzle.position.set(0,-.52,.30);vis.pivots.forearms[1].add(nozzle);vis.mats.push(nozzle.material);
  }
  if(d.scream){
    const hair=new T.Mesh(bg(.42,.56,.12),cloth(0x241c20));hair.position.set(0,.05,-.19);vis.pivots.head.add(hair);vis.mats.push(hair.material);
    const mouth=new T.Mesh(bg(.16,.17,.03),glowMat(0xff4a80,.8));mouth.position.set(0,-.18,.16);vis.pivots.head.add(mouth);vis.mats.push(mouth.material);
  }
  if(d.boss&&!d.hans){
    /* coat / cape */
    const cape=new T.Mesh(bg(1.22,1.55,.16),cloth(0x171b22));cape.position.set(0,1.25,-.30);
    cape.userData.part='body';vis.body.add(cape);vis.hits.push(cape);vis.mats.push(cape.material);
    /* shoulder armor */
    for(const s of [-1,1]){
      const p=new T.Mesh(bg(.42,.24,.44),steel(0x40464e));p.position.set(s*.52,1.78,0);vis.body.add(p);vis.mats.push(p.material);
    }
    /* rocket launcher on right arm */
    const tube=new T.Mesh(cg(.15,.15,1.0,10),steel(0x3e444a));tube.rotation.x=Math.PI/2;
    tube.position.set(0,-.55,.35);vis.pivots.forearms[1].add(tube);vis.mats.push(tube.material);
    const muzzle=new T.Mesh(cg(.19,.19,.10,10),glowMat(0xff4a20,.7));muzzle.rotation.x=Math.PI/2;
    muzzle.position.set(0,-.55,.86);vis.pivots.forearms[1].add(muzzle);vis.mats.push(muzzle.material);
    /* red visor */
    vis.eyes.forEach(e=>e.color.setHex(0xff2a18));
    vis.height=2.55;vis.headY=2.28;vis.radius=.6;
  }
  if(d.stealth){ vis.mats.forEach(m=>{m.transparent=true;}); }

  /* CC0 realistic character replacement: swap the visual shell for a 1k-PBR
     glTF body, keep every hit mesh (invisible but still raycastable), all the
     per-class props and the full hinge animation of vis.body. */
  if(KF.chars&&KF.chars.has(key)){
    const sk=KF.chars.make(key,d,vis);
    if(sk){
      vis.body.add(sk.group);
      vis.coreMeshes.forEach(o=>{o.visible=false;});
      vis.mats.push(sk.material);
      vis.charSkin=sk;
      if(d.stealth)sk.material.transparent=true;
      attachPropsToBones(vis,sk);
    }
  }

  groundZed(vis,key);
  vis.root.scale.setScalar(d.scale);
  vis.shadow.scale.setScalar(1/d.scale);
  vis.type=key; vis.def=d;
  /* emissive-capable skin for hit flash */
  vis.skin.emissive=new T.Color(0x000000);
  const eyeBase=d.hans?[.50,.85,1]:(d.boss?[1,.16,.09]:[1,.80,.25]);
  vis.setAlpha=(a)=>{
    vis.mats.forEach(m=>{
      if(m.userData.baseOpacity===undefined){
        m.userData.baseOpacity=m.opacity===undefined?1:m.opacity;
        m.userData.wasTransparent=!!m.transparent;
      }
      m.transparent=m.userData.wasTransparent||a<.999;
      m.opacity=a*m.userData.baseOpacity;
    });
  };
  vis.setFlash=(v)=>{
    vis.skin.emissive.setRGB(.085+v*.55,.014+v*.06,.012+v*.03);
    if(vis.charSkin)vis.charSkin.material.emissive.setRGB(v*.22,v*.035,v*.025);
    vis.eyes.forEach(e=>e.color.setRGB(eyeBase[0],Math.max(0,eyeBase[1]-v*.55),Math.max(0,eyeBase[2]-v*.2)));
  };
  return vis;
};

/* ---------- zed animation ---------- */
KF.animateZed=function(e,dt,t,nearCam){
  const v=e.vis,p=v.pivots;
  if(e.dead){
    e.deadT+=dt;
    /* collapse onto the ground using the pose measured in groundZed() */
    v.body.rotation.x=U.damp(v.body.rotation.x,v.deathRotX===undefined?1.52:v.deathRotX,7,dt);
    v.body.rotation.z=U.damp(v.body.rotation.z,v.deathRotZ||0,5,dt);
    v.body.position.y=U.damp(v.body.position.y,(v.bodyBaseY||0)+(v.deathLift||0),4,dt);
    v.root.position.y=U.damp(v.root.position.y,0,3,dt);
    /* fold the splayed blades back to vertical: once the torso rotates 90deg
       onto its side they would otherwise point ~2.7m straight up */
    if(v.deathFold&&p.forearms){
      for(let i=0;i<2;i++)
        p.forearms[i].rotation.z=U.damp(p.forearms[i].rotation.z,v.deathFold[i],5,dt);
    }
    /* slide the contact shadow under the fallen body */
    const sx=v.deathRotZ?-Math.sign(v.deathRotZ)*.9:0;
    v.shadow.position.x=U.damp(v.shadow.position.x,sx,4,dt);
    /* A low-gain Death clip gives the limbs a dying flail while the validated
       procedural side-fall (measured by groundZed) still lays the body down:
       a full-weight skeletal collapse would double-drop the hips and leave the
       corpse floating above its own shadow. */
    if(v.charSkin&&v.charSkin.driver)
      v.charSkin.driver.tick(dt,{action:'Death',rate:.82,gain:.30,oneshot:true});
    if(e.deadT>1.7){ const a=U.clamp(1-(e.deadT-1.7)/1.3,0,1); v.setAlpha(a); v.shadow.material.opacity=.42*a; }
    return;
  }
  const sp=e.speed*e.slowFactor, moving=e.moving?1:0;
  const phase=t*(4.0+sp*1.6)+e.seed;
  const amp=.34*moving*U.clamp(sp/2.2,.3,1.35);
  /* Skeletal animation: one of 17 authored clips per state, crossfaded and
     de-synced by a per-instance phase + rate. Crawlers keep a purpose-built
     rigid crouch animation because their GLB is already posed on all fours. */
  if(v.charSkin){
    const sk=v.charSkin.group;
    if(v.charSkin.driver){
      let act='Idle',rate=U.clamp(.72+sp/3.1,.70,1.55),gain=1;
      if(e.attackT>0){
        /* At the 1.25m melee gap a full-strength swing drives bone-mounted
           blades / shields through the camera near plane and cuts a huge flat
           triangle across the screen. Blend the attack pose halfway back to the
           bind pose only for zeds standing in the player's face. */
        if(nearCam)gain=.52;
        act=e.def.scream?'Victory':
            (e.def.ranged||e.def.projectile)?'Shoot_OneHanded':
            (e.def.dualBlade||e.def.blade||e.def.chainsaw||e.def.fists)?'SwordSlash':'Punch';
        rate=1.15;
      }else if(e.flash>.10||e.stagger>.20){act='RecieveHit';rate=1.20;}
      else if(e.def.dodge&&moving&&e.dodgeT<.12){act='Roll';rate=1.05;}
      else if(e.rage){act='Run';rate=1.28;}
      else if(moving){
        const carry=e.def.bloat||e.def.cyst||e.def.riot||e.def.pound;
        act=sp>2.85?(carry?'Run_Carry':'Run'):(carry?'Walk_Carry':'Walk');
      }else act='Idle';
      v.charSkin.driver.tick(dt,{action:act,rate:rate,gain:gain,oneshot:false});
      /* a whisper of whole-body sway on top of the skeleton keeps the crowd soft */
      sk.rotation.z=U.damp(sk.rotation.z,Math.sin(phase*.5)*.016*moving,6,dt);
    }else{
      const ph=phase*.5,bx=v.charSkin.baseX||0,crawl=!!v.crawler;
      const amp2=crawl?2.1:1;
      sk.rotation.z=U.damp(sk.rotation.z,Math.sin(ph)*.055*moving*amp2,6,dt);
      sk.rotation.x=U.damp(sk.rotation.x,bx-(crawl?.11:.045)*moving-(e.attackT>0?(crawl?.26:.13):0),6,dt);
      sk.position.x=U.damp(sk.position.x,Math.sin(ph)*.028*moving*amp2,7,dt);
      sk.position.y=U.damp(sk.position.y,(v.charSkin.baseY||0)+Math.abs(Math.sin(ph))*(crawl?.055:.022)*moving,8,dt);
      sk.position.z=U.damp(sk.position.z,crawl?Math.sin(ph*.5)*.075*moving:0,5,dt);
    }
  }
  if(p.legs){
    for(let i=0;i<2;i++){
      const s=i?1:-1;
      p.legs[i].rotation.x=Math.sin(phase)*amp*.85*s;
      if(p.shins[i])p.shins[i].rotation.x=Math.max(0,-Math.sin(phase)*amp*.55*s);
    }
  }
  if(p.arms){
    for(let i=0;i<2;i++){
      const s=i?1:-1;
      let a=-Math.sin(phase)*amp*.75*s;
      if(e.attackT>0){
        const k=Math.sin(U.clamp(e.attackT,0,1)*Math.PI);
        a=-1.1*k-0.35;
      }
      p.arms[i].rotation.x=a;
      if(p.forearms[i])p.forearms[i].rotation.x=-.35-Math.sin(phase+.7)*.12;
    }
  }
  v.body.position.y=(v.bodyBaseY||0)+Math.abs(Math.sin(phase))*.055*moving;
  v.body.rotation.z=Math.sin(phase*.5)*.045*moving;
  if(p.head)p.head.rotation.y=Math.sin(t*1.4+e.seed)*.12;
  /* rage glow */
  if(e.rage){
    const k=.5+Math.sin(t*13)*.5;
    v.skin.emissive.setRGB(.22+k*.22,.02,.01);
  }
  /* stealth shimmer */
  if(e.def.stealth){
    let a=e.stealthAlpha===undefined?.42:e.stealthAlpha;
    if(e.bossCloaked)a=.10;
    v.setAlpha(U.clamp(a+Math.sin(t*2.2+e.seed)*.06,0,1));
  }
};

/* ============================== VIEW WEAPONS ============================== */
KF.WEAPONS=[
  {id:'ak12',name:'AK-12 ASSAULT RIFLE',mag:30,reserve:210,maxReserve:330,dmg:26,headMul:2.5,
    rate:9.2,auto:true,reload:2.05,pellets:1,spread:.012,range:90,price:0,kind:'rifle',recoil:.052},
  {id:'m870',name:'M870 PUMP SHOTGUN',mag:8,reserve:48,maxReserve:80,dmg:19,headMul:1.8,
    rate:1.15,auto:false,reload:3.1,pellets:9,spread:.075,range:34,price:0,kind:'shotgun',recoil:.20},
  {id:'9mm',name:'9MM SIDEARM',mag:15,reserve:120,maxReserve:240,dmg:21,headMul:2.6,
    rate:4.2,auto:false,reload:1.55,pellets:1,spread:.018,range:60,price:0,kind:'pistol',recoil:.075},
  {id:'knife',name:'KABAR COMBAT KNIFE',mag:1,reserve:0,maxReserve:0,dmg:70,headMul:2.4,
    rate:1.9,auto:false,reload:0,pellets:1,spread:0,range:2.6,price:0,kind:'melee',recoil:.11},
  {id:'aa12',name:'AA-12 AUTO SHOTGUN',mag:20,reserve:60,maxReserve:120,dmg:15,headMul:1.5,
    rate:4.2,auto:true,reload:3.4,pellets:8,spread:.095,range:30,price:0,kind:'shotgun',recoil:.16},
  {id:'mp7',name:'MP7 SUBMACHINE GUN',mag:40,reserve:200,maxReserve:320,dmg:15,headMul:2.2,
    rate:13.5,auto:true,reload:1.85,pellets:1,spread:.022,range:65,price:0,kind:'smg',recoil:.030},
  {id:'m14',name:'M14 EBR BATTLE RIFLE',mag:20,reserve:100,maxReserve:160,dmg:58,headMul:3.2,
    rate:2.6,auto:false,reload:2.5,pellets:1,spread:.006,range:110,price:0,kind:'dmr',recoil:.13},
  {id:'katana',name:'KATANA',mag:1,reserve:0,maxReserve:0,dmg:115,headMul:2.8,
    rate:1.35,auto:false,reload:0,pellets:1,spread:0,range:3.8,price:0,kind:'melee',recoil:.16},
  {id:'rpg',name:'RPG-7 ROCKET LAUNCHER',mag:1,reserve:4,maxReserve:8,dmg:340,headMul:1,
    rate:.55,auto:false,reload:3.6,pellets:1,spread:0,range:95,price:0,kind:'explosive',recoil:.30,blast:6.5},
  {id:'flamer',name:'FLAMETHROWER',mag:100,reserve:200,maxReserve:300,dmg:17,headMul:1,
    rate:12,auto:true,reload:3.8,pellets:1,spread:0,range:11,price:0,kind:'flame',recoil:.010,burn:2.4}
];
function wpMat(c,r,m){return mat({color:c,roughness:r,metalness:m});}
KF.buildViewWeapon=function(id){
  const g=new T.Group();
  /* 枪模按 +Z 建模；rig 转 180° 让枪口真正指向相机前方 -Z。
     外层 g 留给 updatePlayer 做 sway/后坐，不会覆盖这个朝向修正。 */
  const rig=new T.Group();rig.rotation.y=Math.PI;g.add(rig);
  const dark=wpMat(0x1b1f23,.55,.75), mid=wpMat(0x2e3438,.5,.8),
        grip=wpMat(0x101214,.92,.1), wood=wpMat(0x3b2d1d,.85,.05),
        shine=wpMat(0x6e767b,.3,.9), acc=new T.MeshBasicMaterial({color:0x77a8c8});
  const M=[dark,mid,grip,wood,shine,acc];
  const add=(geo,m,x,y,z,rx,ry,rz)=>{
    const o=new T.Mesh(geo,m);o.position.set(x,y,z);
    if(rx!==undefined)o.rotation.set(rx,ry||0,rz||0);
    rig.add(o);return o;
  };
  let muzzlePos;
  if(id==='ak12'){
    add(bg(.10,.13,.62),dark,0,0,-.10);
    add(bg(.085,.10,.30),mid,0,.015,.28);
    add(cg(.032,.032,.52,10),mid,0,.035,.62,Math.PI/2);
    add(cg(.048,.048,.14,10),shine,0,.035,.88,Math.PI/2);
    add(bg(.075,.22,.13),grip,0,-.17,-.02,-.28);
    add(bg(.09,.26,.16),mid,0,-.21,.19,-.16);   /* magazine */
    add(bg(.055,.16,.10),dark,0,-.13,-.34,.25);
    add(bg(.05,.055,.20),dark,0,.105,-.02);      /* rail */
    add(bg(.035,.06,.05),shine,0,.15,-.30);
    add(bg(.035,.06,.05),shine,0,.15,.32);
    add(bg(.14,.09,.34),grip,0,-.02,-.42);       /* stock */
    const sight=add(bg(.012,.012,.012),acc,0,.155,.34);
    muzzlePos=new T.Vector3(0,.035,.96);
  }else if(id==='m870'){
    add(bg(.13,.15,.52),dark,0,0,-.10);
    add(cg(.045,.045,.78,10),mid,0,.045,.40,Math.PI/2);
    add(cg(.028,.028,.80,10),shine,0,-.045,.40,Math.PI/2);
    add(bg(.16,.12,.30),wood,0,-.10,.20);       /* pump */
    add(bg(.10,.24,.14),wood,0,-.19,-.10,-.25);
    add(bg(.16,.10,.42),wood,0,-.03,-.48);
    add(bg(.035,.035,.035),shine,0,.10,.76);
    muzzlePos=new T.Vector3(0,.045,.84);
  }else if(id==='9mm'){
    add(bg(.085,.11,.30),dark,0,0,.02);
    add(bg(.075,.06,.24),mid,0,.075,.14);
    add(bg(.09,.24,.12),grip,0,-.17,-.06,-.25);
    add(bg(.09,.055,.10),shine,0,-.03,.22);
    add(bg(.012,.02,.02),shine,0,.115,.25);
    muzzlePos=new T.Vector3(0,.075,.19);
  }else if(id==='aa12'){
    add(bg(.17,.19,.66),dark,0,0,-.06);
    add(cg(.065,.065,.86,12),mid,0,.05,.48,Math.PI/2);
    add(cg(.085,.085,.18,12),shine,0,.05,.90,Math.PI/2);
    add(bg(.20,.14,.34),grip,0,-.13,.22);
    add(bg(.11,.26,.16),grip,0,-.20,-.04,-.25);
    add(cg(.16,.16,.14,14),mid,0,-.19,.16,Math.PI/2);
    add(bg(.19,.11,.38),dark,0,-.01,-.44);
    add(bg(.06,.06,.26),dark,0,.13,.10);
    add(bg(.035,.05,.05),shine,0,.18,.36);
    muzzlePos=new T.Vector3(0,.05,1.00);
  }else if(id==='mp7'){
    add(bg(.10,.15,.42),dark,0,0,.02);
    add(cg(.032,.032,.34,10),mid,0,.03,.36,Math.PI/2);
    add(cg(.055,.055,.22,10),dark,0,.03,.55,Math.PI/2);
    add(bg(.075,.20,.11),grip,0,-.17,-.08,-.22);
    add(bg(.07,.22,.10),mid,0,-.20,.13,-.10);
    add(bg(.09,.09,.20),grip,0,-.14,.19);
    add(bg(.055,.05,.34),dark,0,.11,.02);
    add(bg(.03,.045,.05),acc,0,.155,.20);
    add(bg(.10,.10,.22),dark,0,-.02,-.30);
    muzzlePos=new T.Vector3(0,.03,.68);
  }else if(id==='m14'){
    add(bg(.10,.13,.52),mid,0,0,-.04);
    add(cg(.028,.028,.94,10),dark,0,.03,.60,Math.PI/2);
    add(cg(.042,.042,.12,10),shine,0,.03,1.04,Math.PI/2);
    add(bg(.13,.12,.42),wood,0,-.05,.22);
    add(bg(.11,.24,.15),grip,0,-.19,-.10,-.25);
    add(cg(.09,.09,.42,12),dark,0,.15,.10,Math.PI/2);
    add(bg(.045,.045,.05),acc,0,.15,.34);
    add(bg(.16,.13,.50),wood,0,-.04,-.48);
    add(bg(.09,.20,.13),dark,0,-.17,.14);
    muzzlePos=new T.Vector3(0,.03,1.12);
  }else if(id==='katana'){
    add(bg(.055,.28,.055),grip,0,-.10,0,0,0,.16);
    add(bg(.24,.035,.05),shine,0,.03,.01,0,0,.16);
    add(bg(.085,.80,.032),mid,0,.46,.02,-.06,0,.16);
    add(bg(.026,.76,.036),shine,0,.46,.025,-.06,0,.16);
    add(new T.ConeGeometry(.062,.15,4),shine,0,.89,.02,0,0,.16);
    add(cg(.035,.035,.05,8),wood,0,-.26,0);
    muzzlePos=new T.Vector3(0,.94,.02);
  }else if(id==='rpg'){
    add(cg(.13,.13,1.30,14),dark,0,.02,.16,Math.PI/2);
    add(cg(.16,.16,.14,14),shine,0,.02,.84,Math.PI/2);
    add(cg(.16,.16,.12,14),shine,0,.02,-.52,Math.PI/2);
    add(bg(.09,.22,.11),grip,0,-.20,-.06,-.22);
    add(bg(.10,.10,.28),grip,0,-.14,.34);
    add(bg(.05,.06,.36),dark,0,.19,.06);
    add(bg(.04,.07,.05),acc,0,.24,.30);
    add(bg(.12,.10,.16),mid,0,-.05,-.40);
    muzzlePos=new T.Vector3(0,.02,.94);
  }else if(id==='flamer'){
    add(cg(.15,.15,.72,12),wood,0,-.02,-.30,Math.PI/2);
    add(cg(.15,.15,.10,12),shine,0,-.02,.10,Math.PI/2);
    add(bg(.12,.14,.50),dark,0,0,.20);
    add(cg(.055,.055,.62,10),mid,0,.03,.58,Math.PI/2);
    add(cg(.085,.085,.16,10),shine,0,.03,.86,Math.PI/2);
    add(bg(.09,.22,.12),grip,0,-.19,-.04,-.22);
    add(bg(.06,.09,.20),dark,0,.15,.30);
    const pilotMat=new T.MeshBasicMaterial({color:0xff8a20,fog:false});M.push(pilotMat);
    add(sph(.045,8),pilotMat,0,.03,.96);
    muzzlePos=new T.Vector3(0,.03,.96);
  }else{
    add(bg(.055,.20,.055),grip,0,-.06,0);
    add(bg(.20,.035,.045),shine,0,.055,0);
    add(bg(.035,.62,.10),mid,0,.32,.03,-.08);
    add(bg(.020,.58,.105),shine,0,.32,.035,-.08);
    add(bg(.055,.30,.06),wood,0,.05,.03);
    muzzlePos=new T.Vector3(0,.62,.03);
  }
  /* 通用战术细节：让每把枪在近景都有可读的机械层次，而不是几块光滑方盒 */
  const groove=wpMat(0x0b0d10,.95,.2);M.push(groove);
  for(let i=0;i<3;i++){
    add(bg(.012,.012,.10),groove,.055,.085,.06+i*.11);
    add(bg(.012,.012,.10),groove,-.055,.085,.06+i*.11);
  }
  add(bg(.018,.055,.018),shine,0,.145,muzzlePos.z*.72);   /* front sight post */
  add(bg(.070,.028,.045),dark,0,.135,.10);                /* rear sight base */
  add(bg(.10,.020,.10),groove,0,-.28,.16);                /* magazine floor plate */
  /* gloved hands: 椭球手掌 + 前臂，不再是两块积木 */
  const handMat=wpMat(0x202528,.95,.05), cuffMat=wpMat(0x121a20,.94,.08);
  M.push(handMat,cuffMat);
  const h1=new T.Mesh(sph(.085,10),handMat);
  h1.scale.set(1.05,1.35,.90);h1.position.set(.10,-.20,.04);h1.rotation.z=.32;rig.add(h1);
  const a1=new T.Mesh(cg(.062,.080,.30,9),cuffMat);
  a1.position.set(.16,-.34,-.16);a1.rotation.set(.55,0,.28);rig.add(a1);
  const h2=new T.Mesh(sph(.080,10),handMat);
  h2.scale.set(1.0,1.25,.95);h2.position.set(-.07,-.22,-.28);h2.rotation.z=-.25;rig.add(h2);
  const a2=new T.Mesh(cg(.060,.078,.28,9),cuffMat);
  a2.position.set(-.13,-.34,-.44);a2.rotation.set(.6,0,-.22);rig.add(a2);

  /* muzzle flash */
  const flash=new T.Group(); flash.position.copy(muzzlePos); rig.add(flash);
  const core=new T.Mesh(sph(.085,8),new T.MeshBasicMaterial({color:0xfff0b0,transparent:true,opacity:0,fog:false}));
  core.scale.set(1,1,1.7); flash.add(core);
  const star=new T.Mesh(new T.ConeGeometry(.14,.42,6),new T.MeshBasicMaterial({color:0xffa330,transparent:true,opacity:0,fog:false}));
  star.rotation.x=Math.PI/2;star.position.z=.18;flash.add(star);
  M.push(core.material,star.material);

  g.traverse(o=>{if(o.isMesh){o.castShadow=false;o.receiveShadow=false;o.frustumCulled=false;o.renderOrder=10;o.material.fog=false;}});
  /* 夜景里视图武器不能死黑：给金属件一点极弱自发光保留轮廓 */
  M.forEach(m=>{if(m.isMeshStandardMaterial){
    m.emissive=new T.Color(0x0a1016);m.emissiveIntensity=.55;}});
  g.scale.setScalar(.66);
  return {group:g,rig:rig,muzzle:flash,flashCore:core,flashStar:star,mats:M,
    base:new T.Vector3(.27,-.25,-.60)};
};

/* ============================== PROJECTILES ============================== */
KF.makeProjectile=function(kind){
  const g=new T.Group();
  if(kind==='fireball'){
    const core=new T.Mesh(sph(.19,10),new T.MeshBasicMaterial({color:0xffa32a,fog:false}));g.add(core);
    const halo=new T.Mesh(sph(.34,10),new T.MeshBasicMaterial({color:0xff4a10,transparent:true,opacity:.42,fog:false}));g.add(halo);
    g.userData.halo=halo;
  }else if(kind==='rocket'){
    const body=new T.Mesh(cg(.10,.10,.48,8),steel(0x8a3a24));body.rotation.x=Math.PI/2;g.add(body);
    const tip=new T.Mesh(new T.ConeGeometry(.11,.22,8),steel(0xb0b5b8));tip.rotation.x=Math.PI/2;tip.position.z=.32;g.add(tip);
    const flame=new T.Mesh(sph(.16,8),new T.MeshBasicMaterial({color:0xffb43c,transparent:true,opacity:.85,fog:false}));
    flame.position.z=-.30;g.add(flame);
  }else if(kind==='grenade'){
    const body=new T.Mesh(cg(.10,.10,.20,10),steel(0x3f4a38));body.rotation.z=Math.PI/2;g.add(body);
    const pin=new T.Mesh(cg(.03,.03,.10,6),steel(0xb0b5b8));pin.position.y=.14;g.add(pin);
  }else if(kind==='toxic'){
    const core=new T.Mesh(sph(.22,10),new T.MeshBasicMaterial({color:0xa8e84a,fog:false}));g.add(core);
    const halo=new T.Mesh(sph(.40,10),new T.MeshBasicMaterial({color:0x4a9c20,transparent:true,opacity:.5,fog:false}));g.add(halo);
    g.userData.halo=halo;
    for(let i=0;i<4;i++){
      const shard=new T.Mesh(new T.ConeGeometry(.06,.24,5),steel(0xd8e6c0));
      shard.position.set(Math.cos(i*1.57)*.20,Math.sin(i*1.57)*.20,0);
      shard.rotation.z=i*1.57;g.add(shard);
    }
  }else if(kind==='rpg'){
    const body=new T.Mesh(cg(.13,.13,.52,10),steel(0x4b5148));body.rotation.x=Math.PI/2;g.add(body);
    const tip=new T.Mesh(new T.ConeGeometry(.14,.26,10),steel(0x9a2f1c));tip.rotation.x=Math.PI/2;tip.position.z=.36;g.add(tip);
    for(const s of [-1,1]){
      const fin=new T.Mesh(bg(.02,.16,.14),steel(0x3a4038));fin.position.set(s*.13,0,-.26);g.add(fin);
    }
    const flame=new T.Mesh(sph(.20,8),new T.MeshBasicMaterial({color:0xffc04a,transparent:true,opacity:.9,fog:false}));
    flame.position.z=-.36;g.add(flame);
    const halo=new T.Mesh(sph(.32,8),new T.MeshBasicMaterial({color:0xff5a10,transparent:true,opacity:.35,fog:false}));
    halo.position.z=-.40;g.add(halo);
    g.userData.halo=halo;
  }
  return g;
};

/* ============================== AI SQUADMATES ============================== */
/* Three distinct, readable silhouettes. Kept completely separate from the zed
   builder so adding allies can never change zed geometry or grounding. */
/* The squad is deliberately support-grade: combined DPS is roughly a quarter of
   the player's AK-12, so clearing a wave still requires the player to shoot.
   react/aim/tempo/stride/acc/scan are per-personality desync knobs — no two
   mates should ever think, turn, walk or fire on the same beat. */
KF.ALLY_TYPES=[
  {key:'commando',name:'REYES',  perk:'COMMANDO',    css:'#7fe0a0',hex:0x4f8f63,
   hp:120,dmg:11,rate:3.6,range:21,mag:30,reload:2.9,weapon:'rifle',
   slot:[-3.0,-3.4],voice:'smg',
   react:.26,aim:5.4,tempo:1.06,stride:3.7,hold:1.5,acc:.68,scan:.22},
  {key:'support', name:'FOSTER', perk:'SUPPORT',     css:'#8fd0ff',hex:0x3f6e9c,
   hp:150,dmg:22,rate:.85,range:15,mag:8,reload:3.6,weapon:'shotgun',
   slot:[ 3.0,-3.4],voice:'shotgun',
   react:.52,aim:3.1,tempo:.88,stride:2.9,hold:2.0,acc:.60,scan:-.18},
  {key:'medic',   name:'TANAKA', perk:'FIELD MEDIC', css:'#ffe3a0',hex:0xb8b2a0,
   hp:110,dmg:9,rate:4.4,range:18,mag:35,reload:2.8,weapon:'smg',
   slot:[ 0.0,-5.6],voice:'smg',medic:true,
   react:.38,aim:6.8,tempo:1.18,stride:3.2,hold:1.1,acc:.64,scan:.31}
];

/* Head-mounted UI reduced to a single slim health bar: no name plate, no
   perk label, no status text. Names / perks / DOWN live in the squad HUD. */
function allyTag(def){
  const c=document.createElement('canvas');c.width=256;c.height=28;
  const ctx=c.getContext('2d');
  const tex=new T.CanvasTexture(c);tex.minFilter=T.LinearFilter;
  const sp=new T.Sprite(new T.SpriteMaterial({map:tex,transparent:true,depthTest:false,fog:false}));
  sp.scale.set(1.10,.12,1);sp.position.set(0,2.60,0);sp.renderOrder=30;
  sp.userData.last='';sp.userData.text=false;
  const draw=(frac,state)=>{
    const sig=Math.round(frac*20)+'|'+state;
    if(sig===sp.userData.last)return;
    sp.userData.last=sig;
    ctx.clearRect(0,0,256,28);
    const down=state==='DOWN';
    ctx.fillStyle='rgba(3,7,9,.78)';ctx.fillRect(2,7,252,14);
    ctx.strokeStyle='rgba(255,255,255,.22)';ctx.lineWidth=1;ctx.strokeRect(2.5,7.5,251,13);
    const w=250*U.clamp(frac,0,1);
    ctx.fillStyle=down?'#ff4a35':(frac<.35?'#ffb43c':def.css);
    ctx.fillRect(3,8,w,12);
    ctx.fillStyle='rgba(255,255,255,.30)';ctx.fillRect(3,8,w,2);
    if(down){ctx.strokeStyle='#ff6a52';ctx.lineWidth=2;ctx.strokeRect(1,6,254,16);}
    tex.needsUpdate=true;
  };
  draw(1,'');
  return {sprite:sp,draw};
}

KF.buildAlly=function(key){
  const def=KF.ALLY_TYPES.find(d=>d.key===key)||KF.ALLY_TYPES[0];
  const root=new T.Group(),body=new T.Group();root.add(body);
  const uni=cloth(def.hex),vest=denim(0x2b343b),dark=denim(0x171d22),
        gear=steel(0x4a555e),boot=cloth(0x12171b),skin=flesh(0xc8a084),
        accent=glowMat(new T.Color(def.css).getHex(),.92);
  const mats=[uni,vest,dark,gear,boot,skin,accent];
  const add=(parent,geo,m,x,y,z,rx,ry,rz)=>{
    const o=new T.Mesh(geo,m);o.position.set(x,y,z);
    if(rx!==undefined)o.rotation.set(rx,ry||0,rz||0);
    o.castShadow=true;parent.add(o);return o;
  };

  /* legs (pivots for the walk cycle) */
  const legs=[],shins=[],arms=[];
  for(const s of [-1,1]){
    const l=new T.Group();l.position.set(s*.17,1.02,0);body.add(l);legs.push(l);
    add(l,bg(.22,.48,.23),uni,0,-.24,0);
    const sh=new T.Group();sh.position.set(0,-.48,0);l.add(sh);shins.push(sh);
    add(sh,bg(.19,.46,.21),uni,0,-.23,0);
    add(sh,bg(.23,.15,.35),boot,0,-.46,.06);
    add(sh,bg(.24,.12,.10),gear,0,-.12,.13);           /* knee pad */
  }
  add(body,sph(.5,10),uni,0,1.00,0).scale.set(.36,.25,.27);
  /* torso + plate carrier */
  add(body,sph(.5,12),uni,0,1.50,0).scale.set(.44,.56,.29);
  add(body,bg(.76,.64,.42),vest,0,1.50,0);
  add(body,bg(.50,.055,.06),accent,0,1.74,.23);       /* perk chest stripe */
  for(let i=0;i<3;i++)add(body,bg(.19,.22,.09),gear,(i-1)*.22,1.38,.24);
  add(body,bg(.72,.10,.43),dark,0,1.10,0);
  /* backpack */
  add(body,bg(.58,.64,.25),gear,0,1.50,-.33);
  add(body,bg(.46,.07,.04),accent,0,1.66,-.47);
  /* shoulders + arms held in a ready, two-handed firing pose */
  for(const s of [-1,1]){
    add(body,sph(.5,8),vest,s*.44,1.80,0).scale.set(.18,.17,.21);
    const a=new T.Group();a.position.set(s*.44,1.80,0);a.rotation.x=-1.35;body.add(a);arms.push(a);
    add(a,bg(.17,.44,.18),uni,0,-.22,0);
    add(a,bg(.20,.10,.20),accent,0,-.10,.11);          /* armband */
    const f=new T.Group();f.position.set(0,-.44,0);f.rotation.x=-.15;a.add(f);
    add(f,bg(.15,.40,.16),uni,0,-.20,0);
    add(f,bg(.17,.13,.17),skin,0,-.42,.02);
  }
  /* head: helmet, goggles, headset, face mask — clearly human, not a zed */
  add(body,cg(.10,.12,.16,8),skin,0,2.00,0);
  const hp=new T.Group();hp.position.set(0,2.12,0);body.add(hp);
  /* balaclava instead of bare skin: under the red alarm light exposed flesh
     reads as a zed's face from behind */
  add(hp,sph(.5,12),dark,0,0,0).scale.set(.28,.30,.27);
  add(hp,sph(.5,12),dark,0,.20,-.01).scale.set(.33,.21,.32);
  for(const s of [-1,1])add(hp,bg(.05,.07,.11),accent,s*.27,.02,.02);
  add(hp,bg(.36,.05,.23),gear,0,.10,.25);
  add(hp,bg(.30,.09,.05),accent,0,.02,.26);            /* glowing goggles */
  add(hp,bg(.25,.12,.06),dark,0,-.15,.24);
  for(const s of [-1,1])add(hp,bg(.08,.15,.13),gear,s*.30,.01,0);
  if(def.medic){
    add(hp,bg(.14,.045,.03),accent,0,.20,.30);
    add(hp,bg(.045,.14,.03),accent,0,.20,.30);         /* medic cross on helmet */
  }

  /* low-poly shell snapshot: everything built so far is replaced by a CC0
     realistic soldier when one is loaded. The gun built below stays visible. */
  const coreMeshes=[];body.traverse(o=>{if(o.isMesh)coreMeshes.push(o);});
  /* weapon: distinct per perk, muzzle points down +Z (the ally's facing) */
  const gun=new T.Group();gun.position.set(0,1.64,.74);body.add(gun);
  const gdark=steel(0x20262b),gmid=steel(0x3e474e);mats.push(gdark,gmid);
  if(def.weapon==='shotgun'){
    add(gun,bg(.15,.16,.48),gdark,0,0,-.02);
    add(gun,cg(.055,.055,.72,10),gmid,0,.045,.48,Math.PI/2);
    add(gun,bg(.17,.13,.30),gear,0,-.07,.30);          /* pump */
    add(gun,bg(.13,.20,.30),dark,0,-.03,-.36);         /* stock */
    add(gun,bg(.10,.20,.14),gmid,0,-.19,.02);
  }else if(def.weapon==='smg'){
    add(gun,bg(.11,.14,.32),gdark,0,0,-.02);
    add(gun,cg(.032,.032,.34,8),gmid,0,.035,.32,Math.PI/2);
    add(gun,bg(.09,.26,.11),gmid,0,-.20,.02);
    add(gun,bg(.09,.16,.20),dark,0,-.04,-.26);
    add(gun,bg(.04,.05,.12),accent,0,.10,.04);
  }else{
    add(gun,bg(.12,.15,.42),gdark,0,0,-.02);
    add(gun,cg(.032,.032,.58,10),gmid,0,.035,.50,Math.PI/2);
    add(gun,bg(.13,.13,.30),gmid,0,-.01,.26);
    add(gun,bg(.10,.24,.13),gmid,0,-.19,.02);
    add(gun,bg(.11,.15,.32),dark,0,-.03,-.36);
    add(gun,bg(.045,.06,.14),gear,0,.12,.04);
  }
  const muzzle=new T.Mesh(sph(.13,8),new T.MeshBasicMaterial({color:0xffc04a,fog:false,transparent:true,opacity:.95}));
  muzzle.position.z=def.weapon==='shotgun'?.86:(def.weapon==='smg'?.50:.80);
  muzzle.visible=false;gun.add(muzzle);
  const muzzleHalo=new T.Mesh(sph(.23,8),new T.MeshBasicMaterial({color:0xff6a20,fog:false,transparent:true,opacity:.38}));
  muzzleHalo.position.copy(muzzle.position);muzzleHalo.visible=false;gun.add(muzzleHalo);

  /* contact shadow + name plate (name plate stays upright when downed) */
  const shadow=new T.Mesh(new T.PlaneGeometry(1.3,1.3),
    new T.MeshBasicMaterial({map:KF.assets.blood,color:0x000000,transparent:true,opacity:.38,
      depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}));
  shadow.rotation.x=-Math.PI/2;shadow.position.y=.02;root.add(shadow);
  const tag=allyTag(def);root.add(tag.sprite);

  const out={def,root,body,legs,shins,arms,gun,muzzle,muzzleHalo,shadow,tag,
    muzzleTip:muzzle,mats,coreMeshes:coreMeshes,charSkin:null,
    flashT:0,downRot:(Math.random()<.5?-1:1)*1.42};
  if(KF.chars&&KF.chars.hasAlly(def.key)){
    const sk=KF.chars.makeAlly(def.key,def);
    if(sk){body.add(sk.group);coreMeshes.forEach(o=>{o.visible=false;});
      mats.push(sk.material);out.charSkin=sk;
      /* the weapon rides the right hand bone, so muzzle flashes and tracers
         originate from the animated firing pose instead of a fixed chest box */
      const hand=sk.skeleton&&sk.skeleton.getBoneByName('FistR');
      if(hand){root.updateMatrixWorld(true);hand.attach(gun);}
    }
  }
  return out;
};

KF.animateAlly=function(a,dt,t){
  const v=a.vis;
  const sk=v.charSkin&&v.charSkin.group,driver=v.charSkin&&v.charSkin.driver;
  if(sk){
    const ph=t*(6.4+a.speed*1.1)+a.seed,walk=a.moving?1:0;
    sk.rotation.z=U.damp(sk.rotation.z,Math.sin(ph)*.018*walk,7,dt);
    sk.rotation.x=U.damp(sk.rotation.x,-.022*walk-(v.flashT>0?.012:0),7,dt);
    sk.position.x=U.damp(sk.position.x,Math.sin(ph)*.010*walk,7,dt);
  }
  v.skinFlash=Math.max(0,(v.skinFlash||0)-dt);
  v.reviveT=Math.max(0,(v.reviveT||0)-dt);
  if(v.charSkin){
    const m=v.charSkin.material,f=U.clamp(v.skinFlash/.18,0,1);
    m.emissive.setRGB(f*.30+f*Math.sin(t*40)*.04,f*.045,f*.035);
  }
  /* 17-clip state machine: firing, reloading, hit reaction, Zed-Time flourish,
     stand-up after a revive and downed defeat are all separate animations. */
  if(driver){
    let act='Idle',rate=U.clamp(.85+a.speed/7,.85,1.35),one=false;
    if(a.down){act='Defeat';rate=1;one=true;}
    else if(v.reviveT>0){act='StandUp';rate=1.1;one=true;}
    else if(KF.ztAbilityActive){act='Victory';rate=1.05;one=true;}
    else if(v.skinFlash>.05){act='RecieveHit';rate=1.2;}
    else if(v.flashT>0){act='Shoot_OneHanded';rate=1.35;}
    else if(a.reloading){act='PickUp';rate=1.15;}
    else if(a.moving){act=a.speed>4.9?'Run':'Walk';}
    driver.tick(dt,{action:act,rate:rate,oneshot:one,gain:a.down?.45:1});
  }
  if(a.down){
    v.body.rotation.z=U.damp(v.body.rotation.z,v.downRot,6,dt);
    v.body.rotation.x=U.damp(v.body.rotation.x,.10,6,dt);
    v.body.position.y=U.damp(v.body.position.y,.30,5,dt);
    v.muzzle.visible=false;v.muzzleHalo.visible=false;
    v.shadow.position.x=U.damp(v.shadow.position.x,-Math.sign(v.downRot)*.7,4,dt);
    if(sk)sk.rotation.x=U.damp(sk.rotation.x,-.18,4,dt);
    return;
  }
  v.body.rotation.z=U.damp(v.body.rotation.z,0,6,dt);
  v.body.rotation.x=U.damp(v.body.rotation.x,0,6,dt);
  v.body.position.y=U.damp(v.body.position.y,0,5,dt);
  v.shadow.position.x=U.damp(v.shadow.position.x,0,4,dt);
  const ph=t*(6.4+a.speed*1.1)+a.seed,amp=a.moving?.40:0;
  v.legs[0].rotation.x=Math.sin(ph)*amp;
  v.legs[1].rotation.x=-Math.sin(ph)*amp;
  v.shins[0].rotation.x=Math.max(0,-Math.sin(ph)*amp*.5);
  v.shins[1].rotation.x=Math.max(0,Math.sin(ph)*amp*.5);
  v.arms[0].rotation.x=-1.35+Math.sin(ph)*amp*.10;
  v.arms[1].rotation.x=-1.35-Math.sin(ph)*amp*.10;
  v.body.position.y=Math.abs(Math.sin(ph))*.035*amp;
  v.flashT=Math.max(0,v.flashT-dt);
  const on=v.flashT>0;
  v.muzzle.visible=on;v.muzzleHalo.visible=on;
  if(on){const k=U.clamp(v.flashT/.07,0,1);v.muzzle.scale.setScalar(.7+k*.6);}
};

})();
