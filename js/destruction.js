/* KILLING FLOOR 2 — WEB EDITION / voxel-style limb destruction
   Every procedural zed is tagged by body region. Hits knock loose small cubes
   with real gravity / bounce / spin; when a region's own durability runs out
   the actual limb group is detached from the skeleton and becomes a falling
   rigid body. A shoulder breaking takes the whole arm with it. */
(function(){
'use strict';
const KF=window.KF,T=THREE,U=KF.util;
const D=KF.dest={};
const MAX_CHUNKS=190,MAX_LIMBS=26,GRAVITY=17;
let scene=null,geo=null,pool=[],chunks=[],limbs=[],matCache=new Map(),enabled=true;
D.stats={voxels:0,detached:0,calls:0};

D.init=function(sc){
  scene=sc;
  geo=new T.BoxGeometry(1,1,1);
  pool=[];chunks=[];limbs=[];matCache=new Map();
  D.stats={voxels:0,detached:0,calls:0};
};
function material(color){
  const c=(color&&color.isColor)?color:new T.Color(color===undefined?0x8c3b32:color);
  const k=c.getHex();
  if(!matCache.has(k))matCache.set(k,new T.MeshLambertMaterial({color:c.clone(),flatShading:true}));
  return matCache.get(k);
}
function take(){
  if(pool.length)return pool.pop();
  const m=new T.Mesh(geo,material(0x8c3b32));
  m.castShadow=false;m.receiveShadow=false;m.frustumCulled=false;
  return m;
}
function give(c){
  if(c.mesh.parent)c.mesh.parent.remove(c.mesh);
  c.mesh.scale.setScalar(1);c.mesh.rotation.set(0,0,0);
  if(pool.length<MAX_CHUNKS)pool.push(c.mesh);
}
function trim(){
  while(chunks.length>MAX_CHUNKS){give(chunks.shift());}
}

/* ---------- voxel debris ---------- */
D.voxels=function(point,color,count,power){
  if(!scene||!enabled)return 0;
  const n=Math.min(count||4,20),p=power||1;
  for(let i=0;i<n;i++){
    /* recycle the oldest chip when the pool is saturated instead of dropping
       the newest (the newest is the one the player is looking at) */
    const mesh=chunks.length>=MAX_CHUNKS?chunks.shift().mesh:take();
    const c={mesh:mesh,vel:new T.Vector3(),spin:new T.Vector3(),size:1,life:1,maxLife:1,grounded:false};
    c.size=U.rand(.055,.155);
    mesh.scale.setScalar(c.size);
    mesh.position.copy(point);
    mesh.position.x+=U.rand(-.10,.10);mesh.position.y+=U.rand(-.08,.12);mesh.position.z+=U.rand(-.10,.10);
    mesh.rotation.set(U.rand(0,6.28),U.rand(0,6.28),U.rand(0,6.28));
    mesh.material=material(color);
    if(!mesh.parent)scene.add(mesh);
    c.vel.set(U.rand(-2.3,2.3)*p,U.rand(1.0,4.4)*p,U.rand(-2.3,2.3)*p);
    c.spin.set(U.rand(-9,9),U.rand(-9,9),U.rand(-9,9));
    c.maxLife=U.rand(2.1,3.8);c.life=c.maxLife;
    chunks.push(c);
  }
  D.stats.voxels+=n;
  return n;
};

/* ---------- per-region registration ---------- */
/* Coarse groups are tagged first, finer child groups overwrite the tag, so a
   shot into the forearm damages the forearm rather than the shoulder. */
function tag(group,key){
  group.traverse(o=>{if(o.isMesh)o.userData.limb=key;});
}
function dummy(parent){
  const d=new T.Group();d.userData.detached=true;parent.add(d);return d;
}
D.register=function(vis,e){
  const p=vis.pivots,byKey=new Map(),parts=[];
  const spec=(key,group,hp,detach,arr,idx)=>{
    if(!group)return;
    const part={key:key,group:group,detach:detach,max:hp,hp:hp,gone:false,
      arr:arr,idx:idx,vis:vis,e:e,shed:0};
    parts.push(part);byKey.set(key,part);tag(group,key);
  };
  /* bosses have thousands of HP but their limbs should still be breakable in
     a reasonable number of hits, so cap the durability base */
  const base=U.clamp(e&&e.maxHp||100,60,420);
  const cap=(n)=>U.clamp(base*n,18,240);
  /* Durability is a fraction of the zed's total HP, but deliberately much
     smaller than it: a few rounds into one shoulder should chip it apart and
     then take the arm, before the zed simply dies of body damage. */
  for(let i=0;i<2;i++){
    const s=i===0?'L':'R';
    if(p.arms&&p.arms[i])spec('shoulder'+s,p.arms[i],cap(.34),p.arms[i],p.arms,i);
    if(p.forearms&&p.forearms[i])spec('arm'+s,p.forearms[i],cap(.19),p.forearms[i],p.forearms,i);
    if(p.legs&&p.legs[i])spec('leg'+s,p.legs[i],cap(.30),p.legs[i],p.legs,i);
    if(p.shins&&p.shins[i])spec('shin'+s,p.shins[i],cap(.16),p.shins[i],p.shins,i);
  }
  if(p.head)spec('head',p.head,cap(.42),p.head,null,-1);
  /* anything still untagged on the torso only sheds cubes, never falls off */
  vis.body.traverse(o=>{
    if(o.isMesh&&!o.userData.limb&&o.userData.part)o.userData.limb='torso';
  });
  vis.dest={parts:parts,byKey:byKey,gone:[]};
  return vis.dest;
};

/* ---------- detach a limb into a physics body ---------- */
function detach(part,point,color){
  const vis=part.vis,g=part.group,p=vis.pivots;
  part.gone=true;vis.dest.gone.push(part.key);
  /* a shoulder takes the forearm with it; a thigh takes the shin. Mark those
     regions gone so they can never be detached a second time. */
  const side=part.key.slice(-1);
  const child=part.key.indexOf('shoulder')===0?'arm'+side:
    (part.key.indexOf('leg')===0?'shin'+side:null);
  if(child){const cp=vis.dest.byKey.get(child);if(cp){cp.gone=true;vis.dest.gone.push(child);}}
  g.updateMatrixWorld(true);
  const center=new T.Box3().setFromObject(g).getCenter(new T.Vector3());
  const origParent=g.parent||vis.body;
  if(scene)scene.attach(g);
  g.userData.detached=true;
  g.traverse(o=>{if(o.isMesh)o.userData.detached=true;});
  /* attach() puts the limb in world space, so measure the floor offset now */
  g.updateMatrixWorld(true);
  const box=new T.Box3().setFromObject(g);
  const offset=g.position.y-(Number.isFinite(box.min.y)?box.min.y:g.position.y);
  /* swap the pivot for an inert stand-in: the animation loop, death fold and
     grounding pass keep writing to pivots without ever moving the corpse limb */
  if(part.arr&&part.idx>=0){
    const d=dummy(origParent);
    part.arr[part.idx]=d;
    /* a detached upper arm / thigh also takes its child pivot with it */
    if(part.key.indexOf('shoulder')===0){
      const s=part.key.slice(-1),i=s==='L'?0:1;
      if(p.forearms&&p.forearms[i]&&p.forearms[i].parent===g)p.forearms[i]=dummy(d);
    }else if(part.key.indexOf('leg')===0){
      const s=part.key.slice(-1),i=s==='L'?0:1;
      if(p.shins&&p.shins[i]&&p.shins[i].parent===g)p.shins[i]=dummy(d);
    }
  }else if(part.key==='head'&&p.head===g){
    p.head=dummy(vis.body);
  }
  const away=new T.Vector3(center.x-(point?point.x:center.x),0,center.z-(point?point.z:center.z));
  if(away.lengthSq()<.001)away.set(U.rand(-1,1),0,U.rand(-1,1));
  away.normalize();
  limbs.push({obj:g,vel:new T.Vector3(away.x*U.rand(1.2,3.0),U.rand(1.4,3.4),away.z*U.rand(1.2,3.0)),
    spin:new T.Vector3(U.rand(-4,4),U.rand(-4,4),U.rand(-4,4)),
    offset:Math.max(.05,offset),life:6.5,maxLife:6.5,grounded:false,scale:g.scale.x||1,
    landed:false,flat:(Math.random()<.5?1:-1)*U.rand(1.25,1.60)});
  while(limbs.length>MAX_LIMBS){const old=limbs.shift();if(old.obj.parent)old.obj.parent.remove(old.obj);}
  D.stats.detached++;
  D.voxels(point||center,color,16,1.35);
}

/* Peel one decorative block off the region as its durability crosses each
   quarter threshold. Only non-hitscan detail meshes are removed, so the limb
   keeps its silhouette until the whole region finally severs. */
function shedChips(part,point){
  const cands=[];
  part.group.traverse(o=>{
    if(o.isMesh&&o.visible&&!o.userData.detached&&!o.userData.part)cands.push(o);
  });
  if(!cands.length)return false;
  const o=cands[0];
  o.visible=false;o.userData.detached=true;
  o.updateWorldMatrix(true,false);
  const wp=o.getWorldPosition(new T.Vector3());
  D.voxels(wp,o.material&&o.material.color||0x8c3b32,5,1.05);
  return true;
}

/* ---------- hit entry point ---------- */
D.hit=function(z,mesh,point,dmg,head){
  if(!enabled||!z||!z.vis||!z.vis.dest)return null;
  D.stats.calls++;
  const key=(mesh&&mesh.userData.limb)||
    (mesh&&mesh.userData.part==='head'?'head':'torso')||'torso';
  const part=z.vis.dest.byKey.get(key);
  const col=mesh&&mesh.material&&mesh.material.color?mesh.material.color:0x8c3b32;
  /* every hit chips cubes off the exact region that was struck */
  D.voxels(point,col,3+Math.min(5,Math.floor((dmg||20)/14)),head?1.25:1);
  if(!part||part.gone)return {key:key,detached:false};
  part.hp-=(dmg||0)*(head?1.15:1);
  const ratio=part.hp/part.max;
  let shed=false;
  while(part.shed<3&&ratio<=1-(part.shed+1)*.25){
    part.shed++;
    if(shedChips(part,point))shed=true;
  }
  if(part.hp<=0&&key!=='torso'&&!z.dead){
    detach(part,point,col);
    z.stagger=Math.max(z.stagger,.28);
    return {key:key,detached:true,shed:true};
  }
  return {key:key,detached:false,shed:shed,hp:Math.max(0,part.hp)};
};
D.part=function(z,key){return z&&z.vis&&z.vis.dest?z.vis.dest.byKey.get(key):null;};
D.limbOf=function(mesh){return mesh&&(mesh.userData.limb||'torso')||'torso';};

/* ---------- physics ---------- */
D.stepChunks=function(dt){
  for(let i=chunks.length-1;i>=0;i--){
    const c=chunks[i],m=c.mesh;
    c.vel.y-=GRAVITY*dt;
    m.position.addScaledVector(c.vel,dt);
    m.rotation.x+=c.spin.x*dt;m.rotation.y+=c.spin.y*dt;m.rotation.z+=c.spin.z*dt;
    const floor=c.size*.5;
    if(m.position.y<floor){
      m.position.y=floor;
      if(c.vel.y<0)c.vel.y=-c.vel.y*.34;
      c.vel.x*=.72;c.vel.z*=.72;
      c.spin.multiplyScalar(.70);
      c.grounded=true;
      if(Math.abs(c.vel.y)<.35)c.vel.y=0;
    }
    c.life-=dt;
    if(c.life<=0){give(c);chunks.splice(i,1);continue;}
    if(c.life<.65)m.scale.setScalar(c.size*Math.max(.05,c.life/.65));
  }
};
D.stepLimbs=function(dt){
  for(let i=limbs.length-1;i>=0;i--){
    const l=limbs[i],o=l.obj;
    l.vel.y-=GRAVITY*dt;
    o.position.addScaledVector(l.vel,dt);
    o.rotation.x+=l.spin.x*dt;o.rotation.y+=l.spin.y*dt;o.rotation.z+=l.spin.z*dt;
    const base=o.position.y-l.offset;
    if(!l.landed&&base<.02){
      o.position.y+=.02-base;
      if(l.vel.y<0)l.vel.y=-l.vel.y*.26;
      l.vel.x*=.66;l.vel.z*=.66;l.spin.multiplyScalar(.62);
      l.grounded=true;l.landed=true;
      if(Math.abs(l.vel.y)<.4)l.vel.y=0;
    }
    /* once it hits the floor, stop colliding and topple flat instead of
       standing on its shoulder pivot — a severed arm should lie on the ground */
    if(l.landed){
      o.rotation.x=U.damp(o.rotation.x,l.flat,6,dt);
      o.rotation.z=U.damp(o.rotation.z,0,6,dt);
      o.position.y=U.damp(o.position.y,.14,6,dt);
      l.vel.set(0,0,0);
    }
    l.life-=dt;
    if(l.life<=0){if(o.parent)o.parent.remove(o);limbs.splice(i,1);continue;}
    /* shrink away in the last beat so the floor never fills with old limbs */
    if(l.life<.9){const k=Math.max(.05,l.life/.9);o.scale.setScalar(l.scale*k);}
  }
};
D.update=function(dt){
  if(!scene||!dt)return;
  D.stepChunks(Math.min(dt,.05));
  D.stepLimbs(Math.min(dt,.05));
};
D.reset=function(){
  for(const c of chunks)give(c);
  chunks.length=0;
  for(const l of limbs){if(l.obj.parent)l.obj.parent.remove(l.obj);}
  limbs.length=0;
};
D.debug=function(){
  const per={};
  for(const c of chunks){const k=c.grounded?'ground':'air';per[k]=(per[k]||0)+1;}
  return {chunks:chunks.length,limbs:limbs.length,pool:pool.length,materials:matCache.size,
    physics:per,stats:Object.assign({},D.stats),
    limbList:limbs.map(l=>({y:+l.obj.position.y.toFixed(2),grounded:l.grounded,life:+l.life.toFixed(2)}))};
};
D.step=function(n,dt){for(let i=0;i<(n||1);i++)D.update(dt||.05);return D.debug();};
})();
