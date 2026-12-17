/* KILLING FLOOR 2 — WEB EDITION / characters
   CC0 realistic zombie bodies (Mint, 1k PBR, glTF 2.0) are base64-embedded in
   vendor/characters.js so the game still opens straight from file://.
   GLTFLoader.parse() registers its blob-URL images with the same LoadingManager
   as the world textures, so KF.ready really means "everything is on the GPU".

   The procedural humanoid rig is kept for hit boxes, per-type props, grounding
   and hinge animation. When a realistic body is available we hide only the
   low-poly core meshes and drive the CC0 body with the same vis.body transform. */
(function(){
'use strict';
const KF=window.KF,T=THREE;
const C=KF.chars={ready:false,onReady:null,templates:{},loaded:0,failed:0,keys:[],skins:0};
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
          if(C.onReady)try{C.onReady();}catch(e){console.warn('character ready hook',e);}
        }
      },err=>{C.failed++;console.warn('character parse failed',k,err);});
    }catch(e){C.failed++;console.warn('character parse threw',k,e);}
  });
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
  const mesh=new T.Mesh(tpl.geo,m);
  mesh.castShadow=true;mesh.receiveShadow=false;mesh.frustumCulled=false;
  const g=new T.Group();g.add(mesh);
  /* GLB is centred on y=0 (height 1.9m); lift to stand on the floor and scale
     to the class's measured height. */
  const crawl=!!(vis&&vis.crawler);
  const s=crawl?.62:Uclamp((vis&&vis.height||1.9)/1.9,.55,1.55);
  g.scale.setScalar(s);g.position.y=.95*s;
  if(crawl){
    /* The procedural crawler rig tilts vis.body 1.15rad and shoves it back on Z.
       Cancel that tilt so the crouched CC0 body stays low and four-limbed; the
       automatic grounding pass measures this group and lifts the whole body. */
    g.rotation.x=-(vis.body.rotation.x||0);
    g.position.y=.95*s*.92;
  }
  g.userData.charSkin=true;
  C.skins++;
  return {group:g,mesh:mesh,material:m,key:C.pick(key),baseX:g.rotation.x,baseY:g.position.y};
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
  const mesh=new T.Mesh(tpl.geo,m);
  mesh.castShadow=true;mesh.frustumCulled=false;
  const g=new T.Group();g.add(mesh);
  g.scale.setScalar(1.04);g.position.y=.99;
  g.userData.charSkin=true;
  return {group:g,mesh:mesh,material:m};
};

/* Menu / cover specimen: a single high-detail CC0 body in the world */
C.specimen=function(key){
  const tpl=C.templates[key||'zman'];
  if(!tpl)return null;
  const m=tpl.mat.clone();m.roughness=.9;m.metalness=0;m.fog=true;
  if(m.map)m.map.encoding=T.sRGBEncoding;
  /* gallery lighting: a low self-lit copy of the atlas keeps the CC0 character
     readable through the dark menu scrim without flattening its PBR shading */
  if(m.map){m.emissiveMap=m.map;m.emissive=new T.Color(0x2a2a2a);m.emissiveIntensity=.55;}
  const mesh=new T.Mesh(tpl.geo,m);
  mesh.castShadow=true;mesh.receiveShadow=false;mesh.frustumCulled=false;
  const g=new T.Group();g.add(mesh);g.position.y=.95;
  return g;
};
})();
