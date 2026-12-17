/* KILLING FLOOR 2 — WEB EDITION / characters
   CC0 realistic zombie bodies (Mint, 1k PBR, glTF 2.0) are base64-embedded in
   vendor/characters.js so the game still opens straight from file://.
   GLTFLoader.parse() registers its blob-URL images with the same LoadingManager
   as the world textures, so KF.ready really means "everything is on the GPU".

   The procedural humanoid rig is kept for hit boxes, per-type props, grounding
   and hinge animation. When a realistic body is available we hide only the
   low-poly core meshes and drive the CC0 body with the same vis.body transform.

   Skeletal animation: vendor/char_anims.js holds a CC0 Quaternius 23-bone rig
   with 17 authored clips (Idle/Walk/Run/Punch/SwordSlash/RecieveHit/Death/
   Defeat/Roll/Jump/PickUp/Victory/...). Rotation channels are reused verbatim
   and limb offsets are retargeted to the realistic body's proportions. Skin
   weights are generated once per template from the retargeted bone segments,
   so every zed/ally is a true THREE.SkinnedMesh driven by its own mixer. */
(function(){
'use strict';
const KF=window.KF,T=THREE;
const C=KF.chars={ready:false,onReady:null,templates:{},loaded:0,failed:0,keys:[],skins:0,
  rigged:0,clips:[],actions:[]};
const pack=(window.KF_CHARS&&window.KF_CHARS.glb)||{};

function toBuffer(b64){
  const s=atob(b64),a=new Uint8Array(s.length);
  for(let i=0;i<s.length;i++)a[i]=s.charCodeAt(i);
  return a.buffer;
}

/* archetype -> realistic body. The CC0 crawler is a purpose-modelled crouching
   four-limbed zombie, so crawler / gascrawler get their own pose instead of a
   standing body tilted onto its face. */
const BY_TYPE={
  clot:'zman',        stalker:'zwoman',   gorefast:'shambler',
  siren:'zwoman',     slasher:'shambler', rioter:'shambler',
  cyst:'office',      bloat:'office',     husk:'zman',
  scrake:'shambler',  fleshpound:'shambler', quarterpound:'shambler',
  hans:'office',      patriarch:'sciSoldier', gascrawler:'crawler', crawler:'crawler'
};
/* Class readability without painting over the PBR atlas: a gentle tint toward
   the class's signature colour, strong enough at 10-20m to tell a Husk from a
   Rioter, weak enough that the CC0 blood / fabric detail stays visible. */
const TINT={
  husk:[0xb0521c,.34], gascrawler:[0x87b23a,.34], bloat:[0x9aa852,.28],
  cyst:[0x9aa852,.24], gorefast:[0xb02c20,.30], fleshpound:[0xc23b28,.28],
  quarterpound:[0xc23b28,.24], rioter:[0x3f6b93,.28], hans:[0x9c2f26,.30],
  patriarch:[0x5c8fa8,.26], stalker:[0x4b6068,.26], siren:[0xa64a78,.26]
};
C.pick=key=>BY_TYPE[key]===undefined?'zman':BY_TYPE[key];
C.has=key=>!!C.pick(key)&&!!C.templates[C.pick(key)];

if(typeof T.GLTFLoader!=='function'||!KF.assets.manager){
  C.failed=Object.keys(pack).length;
}else{
  const loader=new T.GLTFLoader(KF.assets.manager);
  const keys=Object.keys(pack);C.keys=keys;
  keys.forEach(k=>{
    try{
      loader.parse(toBuffer(pack[k]),'',g=>{
        let mesh=null;
        g.scene.traverse(o=>{if(o.isMesh&&!mesh)mesh=o;});
        if(!mesh){C.failed++;console.warn('character parse: no mesh',k);return;}
        C.templates[k]={geo:mesh.geometry,mat:mesh.material};
        C.loaded++;
        if(C.loaded+C.failed===keys.length){
          C.ready=true;
          /* pre-compute the skin weights during loading instead of causing a
             frame hitch the first time a new archetype appears in a wave */
          if(C.prepare)try{C.prepare();}catch(e){console.warn('character skin prep',e);}
          if(C.onReady)try{C.onReady();}catch(e){console.warn('character ready hook',e);}
        }
      },err=>{C.failed++;console.warn('character parse failed',k,err);});
    }catch(e){C.failed++;console.warn('character parse threw',k,e);}
  });
}

/* ==================== SKELETAL ANIMATION ==================== */
const LIBZ=(window.KF_ANIMS&&window.KF_ANIMS.zombie)||null;
const LIBS=(window.KF_ANIMS&&window.KF_ANIMS.soldier)||LIBZ;
C.animOK=!!(LIBZ&&typeof T.AnimationMixer==='function'&&typeof T.SkinnedMesh==='function');

function clipsFor(lib){
  if(!lib)return [];
  if(lib._clips)return lib._clips;
  lib._clips=lib.clips.map(c=>{
    const tracks=[];
    for(const t of c.tr){
      const nm=lib.bones[t[0]].n;
      tracks.push(t[1]
        ? new T.QuaternionKeyframeTrack(nm+'.quaternion',t[2],t[3])
        : new T.VectorKeyframeTrack(nm+'.position',t[2],t[3]));
    }
    return new T.AnimationClip(c.n,c.d,tracks);
  });
  return lib._clips;
}
if(C.animOK){C.clips=clipsFor(LIBZ).map(c=>c.name);C.actions=C.clips.slice();}

/* Build a fresh bone hierarchy with the retargeted rest translations and the
   authored rest orientations. Parents always precede children in the payload. */
function buildBones(lib){
  const bones=[],root=new T.Group();
  lib.bones.forEach(b=>{
    const o=new T.Bone();o.name=b.n;
    o.position.fromArray(b.t);o.quaternion.fromArray(b.q);
    (b.p<0?root:bones[b.p]).add(o);
    bones.push(o);
  });
  return {root,bones};
}

/* ---- automatic skin weights from the retargeted anatomy ----
   Every vertex scores each bone segment by inverse distance, with anatomical
   region masks (legs below the hips, arms out on the sides, head above the
   neck) and a left/right mask. Top four are normalised. Computed once per
   template geometry, then shared by every instance. */
function segDist(v,a,b){
  const ab=[b[0]-a[0],b[1]-a[1],b[2]-a[2]];
  const av=[v[0]-a[0],v[1]-a[1],v[2]-a[2]];
  let t=(av[0]*ab[0]+av[1]*ab[1]+av[2]*ab[2])/(ab[0]*ab[0]+ab[1]*ab[1]+ab[2]*ab[2]||1);
  t=t<0?0:(t>1?1:t);
  const dx=av[0]-ab[0]*t,dy=av[1]-ab[1]*t,dz=av[2]-ab[2]*t;
  return Math.sqrt(dx*dx+dy*dy+dz*dz);
}
const BONE_SEG={};
function segments(lib){
  if(BONE_SEG[lib===LIBZ?'z':'s'])return BONE_SEG[lib===LIBZ?'z':'s'];
  const P=lib.targets,skip=new Set(lib.skip),kids={};
  lib.bones.forEach((b,i)=>{if(b.p>=0)(kids[b.p]||(kids[b.p]=[])).push(i);});
  const segs=[];
  for(let i=0;i<P.length;i++){
    if(skip.has(i)){segs.push(null);continue;}
    const cs=(kids[i]||[]).filter(c=>!skip.has(c)),arr=[];
    cs.forEach(c=>arr.push([P[i],P[c]]));
    if(!cs.length){
      const p=lib.bones[i].p,a=p>=0?P[p]:[P[i][0],P[i][1]-.18,P[i][2]];
      const d=[P[i][0]-a[0],P[i][1]-a[1],P[i][2]-a[2]];
      const L=Math.sqrt(d[0]*d[0]+d[1]*d[1]+d[2]*d[2])||1;
      arr.push([P[i],[P[i][0]+d[0]/L*.17,P[i][1]+d[1]/L*.17,P[i][2]+d[2]/L*.17]]);
    }
    segs.push(arr);
  }
  BONE_SEG[lib===LIBZ?'z':'s']=segs;return segs;
}
function region(name,v){
  const x=Math.abs(v[0]),y=v[1],sx=v[0];
  let f=1,side=1;
  if(/[LR]$/.test(name)){const L=name.slice(-1)==='L';side=(L?1:-1)*sx>0?1:.03;}
  if(/UpperLeg|LowerLeg/.test(name)){
    f=y<-.02?1.5:(y<.12?.35:.02);
    if(x>.34)f*=.12;
  }else if(/Shoulder|UpperArm|LowerArm|Fist/.test(name)){
    f=(y>-.30&&x>.135)?1.9:.028;
    if(y>.66)f*=.25;
  }else if(/Neck|Head/.test(name)){
    f=y>.48?1.7:.025;
  }else{
    /* spine / hips: fade out towards the arms so limbs own their vertices */
    f=Math.max(.05,1-Math.max(0,x-.19)*3.2);
  }
  return f*side;
}
function skinGeometry(geo,lib){
  if(geo.userData.kfSkin)return geo;
  const pos=geo.attributes.position,n=pos.count,segs=segments(lib),names=lib.bones.map(b=>b.n);
  const si=new Uint16Array(n*4),sw=new Float32Array(n*4);
  const w=new Float64Array(segs.length);
  for(let i=0;i<n;i++){
    const v=[pos.getX(i),pos.getY(i),pos.getZ(i)];
    let best=0;
    for(let b=0;b<segs.length;b++){
      if(!segs[b]){w[b]=0;continue;}
      let d=9;
      for(const s of segs[b]){const q=segDist(v,s[0],s[1]);if(q<d)d=q;}
      const r=region(names[b],v);
      w[b]=r/Math.pow(d+.055,2.4);
      if(w[b]>best)best=w[b];
    }
    /* keep the four strongest, drop negligible bleed */
    const o=i*4;
    for(let k=0;k<4;k++){
      let bi=-1,bv=best*.0016;
      for(let b=0;b<segs.length;b++)if(w[b]>bv){bv=w[b];bi=b;}
      if(bi<0){si[o+k]=0;sw[o+k]=0;continue;}
      si[o+k]=bi;sw[o+k]=bv;w[bi]=0;
    }
    const sum=sw[o]+sw[o+1]+sw[o+2]+sw[o+3]||1;
    for(let k=0;k<4;k++)sw[o+k]/=sum;
  }
  geo.setAttribute('skinIndex',new T.Uint16BufferAttribute(si,4));
  geo.setAttribute('skinWeight',new T.Float32BufferAttribute(sw,4));
  geo.userData.kfSkin=true;
  return geo;
}

C.prepare=function(){
  if(!C.animOK)return 0;
  let n=0;
  for(const k in C.templates){
    if(k==='crawler')continue;        /* pre-posed crouch, never rigged */
    if(!C.templates[k].geo.userData.kfSkin){skinGeometry(C.templates[k].geo,LIBZ);n++;}
  }
  return n;
};
C.skinGeometry=skinGeometry;
C.animLib=LIBZ;

/* One mixer + one action per clip for a single character. Weights are damped
   towards the active clip so transitions crossfade instead of popping; a random
   phase and a per-instance rate stop a crowd from moving in lockstep. */
function makeDriver(mesh,mixer,lib){
  const actions={},list=[];
  const clips=clipsFor(lib);
  clips.forEach(cl=>{
    const a=mixer.clipAction(cl);
    a.enabled=true;a.setEffectiveWeight(0);a.play();
    actions[cl.name]=a;list.push(cl.name);
  });
  const phase=Math.random(),rate=.88+Math.random()*.28;
  const once={Death:1,Defeat:1,StandUp:1,SitDown:1,Jump:1,Roll:1,Victory:1};
  let cur=null;
  return {
    mixer,actions,lib,phase,rate,
    cur:null,
    tick(dt,st){
      if(!st)st={};
      const want=actions[st.action]?st.action:'Idle';
      if(want!==cur){
        cur=want;
        const a=actions[want];
        if(once[want]&&st.oneshot!==false){
          a.reset();a.setLoop(T.LoopOnce,1);a.clampWhenFinished=true;
        }else{
          a.setLoop(T.LoopRepeat,Infinity);a.clampWhenFinished=false;
          a.time=phase*clips.find(c=>c.name===want).duration;
        }
        a.enabled=true;
      }
      const blend=Math.min(1,(dt||0)*9),gain=st.gain===undefined?1:st.gain;
      for(let i=0;i<list.length;i++){
        const a=actions[list[i]],target=list[i]===want?gain:0;
        a.setEffectiveWeight(a.getEffectiveWeight()+(target-a.getEffectiveWeight())*blend);
      }
      const r=(st.rate===undefined?rate:st.rate)*(1+(rate-1)*.55);
      mixer.update(Math.max(0,dt||0)*r);
      this.cur=want;
    }
  };
}
C.driver=makeDriver;

/* Create a rigged instance from a template. `lib` selects the zombie or soldier
   motion set; `staticPose` keeps the crouched crawler as a rigid body because
   a standing skeleton cannot deform a pre-posed crawling mesh. */
function rig(tpl,m,lib,staticPose){
  const g=new T.Group();g.userData.charSkin=true;g.userData.driver=null;
  let mesh,driver=null,skeleton=null;
  if(C.animOK&&!staticPose){
    const geo=skinGeometry(tpl.geo,lib);
    const rigBones=buildBones(lib);
    /* r128 gates USE_SKINNING on material.skinning, not on isSkinnedMesh:
       without this the mixer updates bone matrices that the shader never reads
       and the realistic body stays frozen in its bind pose. */
    m.skinning=true;
    g.add(rigBones.root);
    mesh=new T.SkinnedMesh(geo,m);
    g.add(mesh);
    g.updateMatrixWorld(true);
    skeleton=new T.Skeleton(rigBones.bones);
    mesh.bind(skeleton);
    const mixer=new T.AnimationMixer(mesh);
    driver=makeDriver(mesh,mixer,lib);
    C.rigged++;
  }else{
    mesh=new T.Mesh(tpl.geo,m);
    g.add(mesh);
  }
  mesh.castShadow=true;mesh.receiveShadow=false;mesh.frustumCulled=false;
  g.userData.driver=driver;g.userData.skeleton=skeleton;
  return {group:g,mesh:mesh,material:m,skeleton:skeleton,driver:driver};
}

/* Build a body for one zed. Materials are cloned per instance so per-class tint,
   hit flash and corpse fade never leak to other zeds. */
C.make=function(key,def,vis){
  const tpl=C.templates[C.pick(key)];
  if(!tpl)return null;
  const m=tpl.mat.clone();
  /* keep the atlas readable: only a gentle class tint, not a solid recolor */
  const tc=TINT[key]||[def&&def.skin||0x9c4b42,.22];
  const tint=new T.Color(tc[0]).convertSRGBToLinear();
  m.color.setRGB(1,1,1).lerp(tint,tc[1]);
  m.roughness=.92;m.metalness=0;m.fog=true;
  m.emissive=new T.Color(0x000000);
  if(m.map)m.map.encoding=T.sRGBEncoding;
  if(m.normalMap)m.normalScale=new T.Vector2(.55,.55);
  const crawl=!!(vis&&vis.crawler);
  const out=rig(tpl,m,LIBZ,crawl);
  const g=out.group;
  /* GLB is centred on y=0 (height 1.9m); lift to stand on the floor and scale
     to the class's measured height. */
  const s=crawl?.62:Uclamp((vis&&vis.height||1.9)/1.9,.55,1.55);
  g.scale.setScalar(s);g.position.y=.95*s;
  if(crawl){
    /* The procedural crawler rig tilts vis.body 1.15rad and shoves it back on Z.
       Cancel that tilt so the crouched CC0 body stays low and four-limbed; the
       automatic grounding pass measures this group and lifts the whole body. */
    g.rotation.x=-(vis.body.rotation.x||0);
    g.position.y=.95*s*.92;
  }
  out.key=C.pick(key);out.baseX=g.rotation.x;out.baseY=g.position.y;
  C.skins++;
  return out;
};
function Uclamp(v,a,b){return v<a?a:(v>b?b:v);}

/* Squadmates get their own CC0 realistic soldiers (no zombies in the squad) */
const ALLY_MODEL={commando:'soldier',support:'rescuer',medic:'soldierF'};
C.allyModel=key=>ALLY_MODEL[key]||'soldier';
C.hasAlly=key=>!!C.templates[ALLY_MODEL[key]||'soldier'];
C.makeAlly=function(key,def){
  const tpl=C.templates[C.allyModel(key)];
  if(!tpl)return null;
  const m=tpl.mat.clone();
  const tint=new T.Color((def&&def.hex)||0x4f8f63).convertSRGBToLinear();
  m.color.setRGB(1,1,1).lerp(tint,.13);
  m.roughness=.9;m.metalness=0;m.fog=true;
  if(m.map)m.map.encoding=T.sRGBEncoding;
  if(m.normalMap)m.normalScale=new T.Vector2(.55,.55);
  const out=rig(tpl,m,LIBS,false);
  out.group.scale.setScalar(1.04);out.group.position.y=.99;
  return out;
};

/* Menu / cover specimen: a single high-detail CC0 body in the world, slowly
   idling so the cover is alive instead of a row of frozen statues. */
C.specimen=function(key){
  const tpl=C.templates[key||'zman'];
  if(!tpl)return null;
  const m=tpl.mat.clone();m.roughness=.9;m.metalness=0;m.fog=true;
  if(m.map)m.map.encoding=T.sRGBEncoding;
  /* gallery lighting: a low self-lit copy of the atlas keeps the CC0 character
     readable through the dark menu scrim without flattening its PBR shading */
  if(m.map){m.emissiveMap=m.map;m.emissive=new T.Color(0x2a2a2a);m.emissiveIntensity=.55;}
  const out=rig(tpl,m,LIBZ,key==='crawler');
  out.group.position.y=.95;
  if(out.driver)out.driver.tick(0,{action:'Idle'});
  return out.group;
};
})();
