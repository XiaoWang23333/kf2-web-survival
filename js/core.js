/* KILLING FLOOR 2 — WEB EDITION / core: utils, audio, world, post-processing */
(function(){
'use strict';
window.KF = window.KF || {};
const KF = window.KF;

/* ============================== UTIL ============================== */
const U = KF.util = {
  clamp:(v,a,b)=>v<a?a:(v>b?b:v),
  lerp:(a,b,t)=>a+(b-a)*t,
  rand:(a,b)=>a+Math.random()*(b-a),
  randInt:(a,b)=>Math.floor(a+Math.random()*(b-a+1)),
  pick:arr=>arr[Math.floor(Math.random()*arr.length)],
  damp:(a,b,l,dt)=>a+(b-a)*(1-Math.exp(-l*dt)),
  el:id=>document.getElementById(id),
  fmt:n=>(''+Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g,','),
  now:()=>performance.now()/1000
};
Math.seed = 1;

/* procedural canvas textures ------------------------------------------------ */
function cvTex(size, draw, repeat){
  const c=document.createElement('canvas'); c.width=c.height=size;
  const x=c.getContext('2d'); draw(x,size);
  const t=new THREE.CanvasTexture(c);
  if(repeat){ t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(repeat,repeat); }
  t.encoding=THREE.sRGBEncoding; t.anisotropy=4;
  return t;
}
U.cvTex=cvTex;

U.makeFleshTexture=function(){
  return cvTex(256,(x,s)=>{
    x.fillStyle='#6a302c';x.fillRect(0,0,s,s);
    for(let i=0;i<2600;i++){
      const v=U.randInt(-30,34);
      x.fillStyle=`rgba(${110+v},${52+v*.6},${46+v*.5},${U.rand(.05,.3)})`;
      const r=U.rand(.6,4.5);
      x.beginPath();x.arc(U.rand(0,s),U.rand(0,s),r,0,6.283);x.fill();
    }
    for(let i=0;i<90;i++){
      x.strokeStyle=`rgba(30,6,6,${U.rand(.1,.4)})`;x.lineWidth=U.rand(.5,2);
      x.beginPath();const px=U.rand(0,s),py=U.rand(0,s);
      x.moveTo(px,py);x.quadraticCurveTo(px+U.rand(-20,20),py+U.rand(-20,20),px+U.rand(-40,40),py+U.rand(-40,40));x.stroke();
    }
    for(let i=0;i<26;i++){
      x.fillStyle=`rgba(20,3,4,${U.rand(.12,.4)})`;
      x.beginPath();x.ellipse(U.rand(0,s),U.rand(0,s),U.rand(3,16),U.rand(2,9),U.rand(0,6),0,6.283);x.fill();
    }
  },1);
};

U.makeBloodTexture=function(){
  return cvTex(128,(x,s)=>{
    x.clearRect(0,0,s,s);
    const g=x.createRadialGradient(s/2,s/2,2,s/2,s/2,s/2);
    g.addColorStop(0,'rgba(80,3,3,.95)');g.addColorStop(.55,'rgba(60,2,2,.78)');
    g.addColorStop(.85,'rgba(35,1,1,.35)');g.addColorStop(1,'rgba(20,0,0,0)');
    x.fillStyle=g;x.fillRect(0,0,s,s);
    for(let i=0;i<22;i++){
      const a=U.rand(0,6.283),d=U.rand(s*.18,s*.48),r=U.rand(2,9);
      x.fillStyle=`rgba(${U.randInt(50,95)},2,3,${U.rand(.3,.8)})`;
      x.beginPath();x.arc(s/2+Math.cos(a)*d,s/2+Math.sin(a)*d,r,0,6.283);x.fill();
    }
  },1);
};

U.makeParticleTexture=function(){
  return cvTex(64,(x,s)=>{
    const g=x.createRadialGradient(s/2,s/2,0,s/2,s/2,s/2);
    g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.38,'rgba(255,255,255,.92)');
    g.addColorStop(.75,'rgba(255,255,255,.35)');g.addColorStop(1,'rgba(255,255,255,0)');
    x.fillStyle=g;x.fillRect(0,0,s,s);
  },1);
};

U.makeNoiseTexture=function(){
  return cvTex(256,(x,s)=>{
    const d=x.createImageData(s,s);
    for(let i=0;i<d.data.length;i+=4){ const v=U.randInt(0,255); d.data[i]=d.data[i+1]=d.data[i+2]=v; d.data[i+3]=255; }
    x.putImageData(d,0,0);
  },1);
};

/* ============================== AUDIO ============================== */
const A = KF.audio = { ctx:null, master:null, noise:null, enabled:true };
A.init=function(){
  if(A.ctx) return;
  try{
    const C=window.AudioContext||window.webkitAudioContext;
    A.ctx=new C();
    A.master=A.ctx.createGain(); A.master.gain.value=.55; A.master.connect(A.ctx.destination);
    const len=A.ctx.sampleRate*2, buf=A.ctx.createBuffer(1,len,A.ctx.sampleRate), d=buf.getChannelData(0);
    for(let i=0;i<len;i++) d[i]=Math.random()*2-1;
    A.noise=buf;
  }catch(e){ A.enabled=false; }
};
A.resume=function(){ if(A.ctx&&A.ctx.state==='suspended') A.ctx.resume(); };
function env(node,t,a,d,peak){
  const g=A.ctx.createGain(); g.gain.setValueAtTime(0.0001,t);
  g.gain.exponentialRampToValueAtTime(peak,t+a);
  g.gain.exponentialRampToValueAtTime(0.0001,t+a+d);
  node.connect(g); g.connect(A.master); return g;
}
function noiseShot(t,dur,f0,f1,peak,type){
  const s=A.ctx.createBufferSource(); s.buffer=A.noise;
  const f=A.ctx.createBiquadFilter(); f.type=type||'lowpass';
  f.frequency.setValueAtTime(f0,t); f.frequency.exponentialRampToValueAtTime(Math.max(60,f1),t+dur);
  s.connect(f); env(f,t,.004,dur,peak); s.start(t); s.stop(t+dur+.06);
}
function tone(t,f0,f1,dur,peak,type){
  const o=A.ctx.createOscillator(); o.type=type||'sine';
  o.frequency.setValueAtTime(f0,t); o.frequency.exponentialRampToValueAtTime(Math.max(20,f1),t+dur);
  env(o,t,.006,dur,peak); o.start(t); o.stop(t+dur+.05);
}
let flameTick=0;
A.shot=function(kind){
  if(!A.ctx||!A.enabled) return; const t=A.ctx.currentTime;
  if(kind==='shotgun'){
    noiseShot(t,.30,2600,140,.85); tone(t,135,42,.26,.7,'triangle'); noiseShot(t,.09,7000,900,.32,'bandpass');
  }else if(kind==='pistol'){
    noiseShot(t,.16,4200,260,.55); tone(t,210,70,.13,.42,'triangle');
  }else if(kind==='rifle'){
    noiseShot(t,.13,3400,220,.60); tone(t,175,62,.11,.48,'triangle');
    noiseShot(t,.05,8000,2000,.20,'highpass');
  }else if(kind==='smg'){
    noiseShot(t,.085,5200,340,.38); tone(t,240,95,.075,.30,'triangle');
  }else if(kind==='dmr'){
    noiseShot(t,.22,3000,170,.75); tone(t,145,44,.20,.62,'triangle');
    noiseShot(t,.07,7200,1600,.24,'highpass');
  }else if(kind==='explosive'){
    noiseShot(t,.42,1800,90,.80); tone(t,110,32,.40,.70,'sawtooth');
    noiseShot(t,.30,900,240,.25,'bandpass');
  }else if(kind==='flame'){
    if((++flameTick%4)!==1)return;
    noiseShot(t,.22,1500,360,.24,'bandpass'); tone(t,95,68,.20,.11,'sawtooth');
  }else if(kind==='boss'){
    noiseShot(t,.55,1500,60,.9); tone(t,90,28,.55,.8,'sawtooth');
  }
};
A.dryFire=function(){ if(!A.ctx)return; const t=A.ctx.currentTime; noiseShot(t,.035,3000,900,.16,'bandpass'); };
A.reload=function(){ if(!A.ctx)return; const t=A.ctx.currentTime;
  noiseShot(t,.045,2600,700,.20,'bandpass'); setTimeout(()=>{ if(A.ctx)noiseShot(A.ctx.currentTime,.055,1700,420,.24,'bandpass'); },260); };
A.headshot=function(){ if(!A.ctx)return; const t=A.ctx.currentTime;
  tone(t,1500,760,.16,.20,'square'); noiseShot(t,.12,900,180,.36); };
A.hit=function(){ if(!A.ctx)return; noiseShot(A.ctx.currentTime,.075,700,160,.20); };
A.kill=function(){ if(!A.ctx)return; const t=A.ctx.currentTime; tone(t,320,120,.22,.13,'sawtooth'); };
A.monster=function(pitch){ if(!A.ctx)return; const t=A.ctx.currentTime,p=pitch||1;
  const o=A.ctx.createOscillator(); o.type='sawtooth';
  o.frequency.setValueAtTime(105*p,t); o.frequency.linearRampToValueAtTime(72*p,t+.5);
  const f=A.ctx.createBiquadFilter(); f.type='bandpass'; f.frequency.value=420*p; f.Q.value=2.2;
  o.connect(f); env(f,t,.06,.55,.10*p); o.start(t); o.stop(t+.7);
  noiseShot(t,.5,900*p,180,.09,'bandpass');
};
A.hurt=function(){ if(!A.ctx)return; const t=A.ctx.currentTime; tone(t,90,38,.3,.55,'sawtooth'); noiseShot(t,.18,500,90,.30); };
A.heal=function(){ if(!A.ctx)return; const t=A.ctx.currentTime; tone(t,420,880,.22,.14,'sine'); tone(t+.1,620,1180,.2,.10,'sine'); };
A.coin=function(){ if(!A.ctx)return; const t=A.ctx.currentTime; tone(t,940,1420,.09,.13,'square'); tone(t+.07,1400,1900,.1,.10,'square'); };
A.zedTime=function(on){ if(!A.ctx)return; const t=A.ctx.currentTime;
  tone(t,on?520:180,on?70:420,on?.8:.5,.20,'sine'); noiseShot(t,.7,on?1800:300,on?120:1600,.12,'bandpass'); };
A.wave=function(){ if(!A.ctx)return; const t=A.ctx.currentTime;
  tone(t,150,52,1.0,.22,'sawtooth'); tone(t+.06,226,78,.9,.13,'square'); noiseShot(t,.9,700,80,.14); };
A.boom=function(){ if(!A.ctx)return; const t=A.ctx.currentTime;
  noiseShot(t,.7,1800,60,1.0); tone(t,110,26,.65,.85,'sawtooth'); };
A.switchW=function(){ if(!A.ctx)return; noiseShot(A.ctx.currentTime,.05,2400,700,.14,'bandpass'); };
A.slash=function(){ if(!A.ctx)return; noiseShot(A.ctx.currentTime,.16,4200,600,.22,'highpass'); };
/* Squadmate gunfire: much quieter than the player's weapon and globally
   throttled, so three automatic teammates never turn into a wall of noise. */
A.allyShot=function(kind){
  if(!A.ctx||!A.enabled)return;
  const t=A.ctx.currentTime;
  if(t-(A._allyLast||0)<.085)return;
  A._allyLast=t;
  if(kind==='shotgun'){
    noiseShot(t,.18,1700,140,.13);tone(t,120,48,.15,.09,'triangle');
  }else if(kind==='smg'){
    noiseShot(t,.055,3300,430,.09);tone(t,215,115,.05,.055,'triangle');
  }else{
    noiseShot(t,.09,2500,250,.11);tone(t,165,72,.07,.07,'triangle');
  }
};

/* ============================== ASSETS ============================== */
KF.assets={}; KF.ready=false; KF.onReady=null;
const manager=new THREE.LoadingManager();
manager.onProgress=(url,loaded,total)=>{
  const pct=Math.round(loaded/total*100), b=U.el('loadBar'), t=U.el('loadText');
  if(b) b.style.width=pct+'%'; if(t) t.textContent='正在准备战场… '+pct+'%';
};
manager.onLoad=()=>{
  KF.ready=true;
  const b=U.el('loadBar'),t=U.el('loadText'); if(b)b.style.width='100%'; if(t)t.textContent='战场就绪';
  if(KF.onReady) KF.onReady();
};
manager.onError=url=>console.warn('asset failed',url);
const loader=new THREE.TextureLoader(manager);
function load(key,file,rep,srgb){
  const emb=window.KF_EMBED||{};
  const url=emb[key]||('vendor/'+file);
  const t=loader.load(url,undefined,undefined,()=>console.warn('missing',file));
  t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(rep,rep);
  t.anisotropy=8; if(srgb!==false)t.encoding=THREE.sRGBEncoding;
  KF.assets[key]=t; return t;
}
load('concrete','concrete_diff.jpg',16);
load('concreteN','concrete_nor.jpg',16,false);
load('wall','wall_diff.jpg',6);
load('metal','metal_diff.jpg',2);
load('metalN','metal_nor.jpg',2,false);
load('rust','rust_diff.jpg',2);
KF.assets.flesh=U.makeFleshTexture();
KF.assets.blood=U.makeBloodTexture();
KF.assets.noise=U.makeNoiseTexture();
KF.assets.spark=U.makeParticleTexture();

function mat(opts){ return new THREE.MeshStandardMaterial(Object.assign({roughness:.86,metalness:.05},opts)); }
KF.mat=mat;

/* ============================== WORLD ============================== */
const W = KF.world = {
  scene:null, colliders:[], spawnPoints:[], alarms:[], flickerLights:[],
  rain:null, dust:null, bloodDecals:[], occluders:[], time:0
};

function box(w,h,d,m,x,y,z,cast,receive){
  const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);
  o.position.set(x,y,z); o.castShadow=!!cast; o.receiveShadow=receive!==false;
  W.scene.add(o); return o;
}
W.box=box;
function cyl(rt,rb,h,seg,m,x,y,z,cast){
  const o=new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,seg),m);
  o.position.set(x,y,z); o.castShadow=!!cast; o.receiveShadow=true; W.scene.add(o); return o;
}
W.cyl=cyl;
function addCollider(x,z,w,d){ W.colliders.push({minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2}); }

/* A solid cover prop pressed against the camera paints its texture over the
   whole screen (a 2.9m container at the .42m player radius covers 100% of a
   76deg FOV). Only these props get PRIVATE material copies, so a near-camera
   fade never dims the shared wall / rib / pipe materials. Colliders, shadows
   and hit boxes are untouched: the prop is still physically there. */
function registerOccluder(roots,x,z,w,d){
  const byOrig=new Map(),mats=[];
  (Array.isArray(roots)?roots:[roots]).forEach(root=>{
    const list=[];root.traverse(o=>{if(o.isMesh)list.push(o);});
    list.forEach(o=>{
      let m=byOrig.get(o.material);
      if(!m){
        m=o.material.clone();
        m.userData.kfOpaque={transparent:m.transparent,opacity:m.opacity,depthWrite:m.depthWrite};
        byOrig.set(o.material,m);mats.push(m);
      }
      o.material=m;
    });
  });
  W.occluders.push({mats:mats,minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2,a:1});
}
const _occDir=new THREE.Vector3();
W.updateCameraOcclusion=function(cam){
  if(cam)cam.getWorldDirection(_occDir);
  for(const o of W.occluders){
    let a=1;
    if(cam){
      const nx=U.clamp(cam.position.x,o.minX,o.maxX),nz=U.clamp(cam.position.z,o.minZ,o.maxZ);
      const dx=nx-cam.position.x,dz=nz-cam.position.z,dd=Math.hypot(dx,dz)||.001;
      const dot=(dx*_occDir.x+dz*_occDir.z)/dd;
      /* only props straight in front, never the wall you are sliding along */
      const align=U.clamp((dot-.25)/.35,0,1);
      const near=U.clamp(Math.pow(U.clamp((dd-.42)/1.90,0,1),1.5),.07,1);
      /* A prop whose nearest edge is ~0.4-1.5m from the eye paints a huge
         part of the screen even at 90deg off the aim line: a 7.2m rust
         container 0.42m to the side covers ~40% of a 76deg FOV. Very close
         props therefore fade on distance alone; the directional gate takes
         over past ~1.55m so cover at normal range stays fully solid.
         Colliders, shadows and hit boxes are still untouched. */
      const close=U.clamp((1.55-dd)/.95,0,1);
      a=1-(1-near)*Math.max(align,close);
    }
    if(Math.abs(a-o.a)<.004)continue;
    const was=o.a;o.a=a;
    for(const m of o.mats){
      const orig=m.userData.kfOpaque;
      if((was>=.999)!==(a>=.999))m.needsUpdate=true;
      m.transparent=a<.999||orig.transparent;
      m.opacity=orig.opacity*a;
      m.depthWrite=a>=.999&&orig.depthWrite;
    }
  }
};

W.build=function(scene){
  W.scene=scene; const S=scene;
  S.fog=new THREE.FogExp2(0x0b0e14,.0145);
  S.background=new THREE.Color(0x080b10);

  /* sky dome */
  const skyMat=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,uniforms:{uT:{value:0}},
    vertexShader:'varying vec3 vP; void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader:`varying vec3 vP; uniform float uT;
      void main(){ float h=normalize(vP).y;
        vec3 low=vec3(.048,.036,.052), mid=vec3(.035,.052,.080), hi=vec3(.013,.019,.032);
        vec3 c=mix(low,mid,smoothstep(-.15,.25,h)); c=mix(c,hi,smoothstep(.2,.9,h));
        float glow=exp(-pow((h+.02)*5.0,2.0))*.060; c+=vec3(glow*2.4,glow*.48,glow*.32);
        float st=step(.9993,fract(sin(dot(vP.xz,vec2(12.9898,78.233)))*43758.5453));
        c+=vec3(st)*smoothstep(.1,.7,h)*.32;
        gl_FragColor=vec4(c,1.0);} `});
  const sky=new THREE.Mesh(new THREE.SphereGeometry(190,32,20),skyMat); S.add(sky); W.skyMat=skyMat;

  /* moon */
  const moon=new THREE.Mesh(new THREE.SphereGeometry(5.5,20,16),
    new THREE.MeshBasicMaterial({color:0xc9d6e4,fog:false}));
  moon.position.set(-70,62,-110); S.add(moon);

  /* lights */
  const hemi=new THREE.HemisphereLight(0x57708c,0x140d0b,.70); S.add(hemi);
  const moonLight=new THREE.DirectionalLight(0x9db6d0,.70);
  moonLight.position.set(-34,48,-26); moonLight.castShadow=true;
  moonLight.shadow.mapSize.set(2048,2048);
  const sc=moonLight.shadow.camera; sc.left=-46;sc.right=46;sc.top=46;sc.bottom=-46;sc.near=1;sc.far=140;
  moonLight.shadow.bias=-.0008; S.add(moonLight); W.moonLight=moonLight;
  S.add(new THREE.AmbientLight(0x25303c,.48));
  /* cold fill lights keep specimens readable in the dark */
  [[0,0],[-15,-12],[15,12]].forEach(([x,z])=>{
    const L=new THREE.PointLight(0x7fa0c4,.55,34,2);L.position.set(x,5.2,z);S.add(L);
  });

  /* materials */
  const a=KF.assets;
  const floorMat=mat({map:a.concrete,normalMap:a.concreteN,normalScale:new THREE.Vector2(.9,.9),roughness:.94,color:0x6b7176});
  const wallMat=mat({map:a.wall,roughness:.93,color:0x555b60,side:THREE.DoubleSide});
  const metalMat=mat({map:a.metal,normalMap:a.metalN,normalScale:new THREE.Vector2(.7,.7),roughness:.68,metalness:.58,color:0x4e555a});
  const rustMat=mat({map:a.rust,roughness:.88,metalness:.32,color:0x6a5647});
  const darkMat=mat({color:0x1d2124,roughness:.78,metalness:.35});
  const crateMat=mat({color:0x3d3021,roughness:.95});
  W.M={floorMat,wallMat,metalMat,rustMat,darkMat,crateMat};

  /* ground */
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(96,96),floorMat);
  ground.rotation.x=-Math.PI/2; ground.receiveShadow=true; S.add(ground);
  /* dark wet overlay */
  const wet=new THREE.Mesh(new THREE.PlaneGeometry(96,96),
    new THREE.MeshStandardMaterial({color:0x0b141b,roughness:.72,metalness:.08,transparent:true,opacity:.16,depthWrite:false}));
  wet.rotation.x=-Math.PI/2; wet.position.y=.012; S.add(wet);

  /* perimeter walls */
  const WH=9, HALF=38;
  const walls=[[0,-HALF,76,1],[0,HALF,76,1],[-HALF,0,1,76],[HALF,0,1,76]];
  walls.forEach(([x,z,w,d])=>{
    box(w,WH,d,wallMat,x,WH/2,z,true,true);
    addCollider(x,z,w,d);
    /* top trim */
    box(w,.35,d+.4,darkMat,x,WH,z,true,false);
  });
  /* corner pillars + industrial ribs */
  for(const sx of [-1,1])for(const sz of [-1,1]){
    box(2.6,10,2.6,metalMat,sx*37.4,5,sz*37.4,true,true);
    addCollider(sx*37.4,sz*37.4,2.6,2.6);
  }
  for(let i=-3;i<=3;i++){
    for(const s of [-1,1]){
      const p=box(.5,9,1.0,darkMat,i*10,4.5,s*37.4,true,true);
      p.rotation.y=0;
    }
  }

  /* gate frames = spawn portals */
  const gateMat=new THREE.MeshBasicMaterial({color:0x5e0e08,fog:false});
  const gateGlow=new THREE.MeshBasicMaterial({color:0xd82a12,transparent:true,opacity:.20,fog:false,side:THREE.DoubleSide});
  const gatePos=[[-34,-34],[-17,-36],[0,-36],[17,-36],[34,-34],[-36,-17],[-36,0],[-36,17],
                 [36,-17],[36,0],[36,17],[-34,34],[-17,36],[0,36],[17,36],[34,34]];
  gatePos.forEach((p,i)=>{
    const g=new THREE.Group(); g.position.set(p[0],0,p[1]);
    const horizontal=Math.abs(p[1])>=34;
    const inner=new THREE.Mesh(new THREE.PlaneGeometry(3.4,4.6),gateGlow);
    inner.position.y=2.3;
    if(horizontal) inner.rotation.y=0; else inner.rotation.y=Math.PI/2;
    g.add(inner);
    const frame=new THREE.Mesh(new THREE.BoxGeometry(horizontal?4.0:.35,5.0,horizontal?.35:4.0),gateMat);
    frame.position.y=2.5; g.add(frame);
    S.add(g);
    W.spawnPoints.push(new THREE.Vector3(p[0]*.90,0,p[1]*.90));
  });

  /* containers */
  function container(x,z,rot,w,h,d,material){
    const g=new THREE.Group(); g.position.set(x,0,z); g.rotation.y=rot; S.add(g);
    const main=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);
    main.position.y=h/2; main.castShadow=true; main.receiveShadow=true; g.add(main);
    for(let i=0;i<7;i++){
      const rib=new THREE.Mesh(new THREE.BoxGeometry(.12,h*.92,d+.06),darkMat);
      rib.position.set(-w/2+ (i+1)*w/8,h/2,0); rib.castShadow=true; g.add(rib);
    }
    const top=new THREE.Mesh(new THREE.BoxGeometry(w+.1,.16,d+.1),darkMat); top.position.y=h+.08; g.add(top);
    addCollider(x,z,rot?d:w,rot?w:d);
    registerOccluder(g,x,z,rot?d:w,rot?w:d);
    return g;
  }
  container(-13,-9,0,7.2,2.9,2.7,metalMat);
  container(14,-13,0,7.2,2.9,2.7,rustMat);
  container(-20,13,Math.PI/2,6.4,2.9,2.7,metalMat);
  container(21,12,0,7.2,2.9,2.7,rustMat);
  container(2,23,0,8.5,2.9,2.7,metalMat);
  container(-4,-24,0,6.0,2.9,2.7,rustMat);

  /* crates */
  const cratePositions=[[-6,-4],[ -3,-7],[8,4],[11,-2],[-11,5],[17,20],[-17,-19],[4,14],[-9,20],[24,-4],[-25,2],[0,9]];
  cratePositions.forEach(([x,z],i)=>{
    const s=U.rand(1.1,1.7), h=U.rand(1.0,1.7);
    const c=box(s,h,s,crateMat,x,h/2,z,true,true); c.rotation.y=U.rand(-.35,.35);
    /* plank strips */
    const parts=[c];
    for(let k=0;k<2;k++){
      const t=box(s+.04,.09,.09,darkMat,x,h*(.25+k*.5),z+s/2,false,false);
      t.rotation.y=c.rotation.y;parts.push(t);
    }
    addCollider(x,z,s,s);
    registerOccluder(parts,x,z,s+.1,s+.1);
  });

  /* barrels */
  const barrelMat=mat({map:a.rust,roughness:.82,metalness:.45,color:0x6a5546});
  for(let i=0;i<16;i++){
    const x=U.rand(-32,32),z=U.rand(-32,32);
    if(Math.abs(x)<4&&Math.abs(z)<4) continue;
    const b=cyl(.42,.42,1.15,12,barrelMat,x,.575,z,true);
    b.rotation.y=U.rand(0,3);
    const r1=cyl(.435,.435,.09,12,darkMat,x,.25,z,false);
    const r2=cyl(.435,.435,.09,12,darkMat,x,.92,z,false);
    addCollider(x,z,.85,.85);
    registerOccluder([b,r1,r2],x,z,.88,.88);
  }

  /* pipes running along walls */
  const pipeMat=mat({color:0x4a5157,roughness:.55,metalness:.72});
  for(const s of [-1,1]){
    for(let k=0;k<3;k++){
      const p=cyl(.16,.16,72,10,pipeMat,0,2.2+k*.75,s*36.7,false);
      p.rotation.z=Math.PI/2;
      const q=cyl(.16,.16,72,10,pipeMat,s*36.7,2.2+k*.75,0,false);
      q.rotation.x=Math.PI/2;
    }
  }

  /* overhead catwalk + lamps */
  const catwalk=box(9,.35,34,darkMat,-27,6.4,0,true,true);
  for(let i=-3;i<=3;i++) box(.16,1.2,34,darkMat,-27+(i%2?4.5:-4.5),7.1,0,false,false);

  /* red alarm lamps */
  const alarmMat=new THREE.MeshBasicMaterial({color:0xff2510,fog:false});
  const alarmPos=[[-27,5.5,-16],[-27,5.5,16],[27,5.5,-16],[27,5.5,16],[0,5.5,-27],[0,5.5,27]];
  alarmPos.forEach(([x,y,z])=>{
    const bulb=new THREE.Mesh(new THREE.SphereGeometry(.28,10,8),alarmMat.clone()); bulb.position.set(x,y,z); S.add(bulb);
    const hood=cyl(.5,.34,.32,10,darkMat,x,y+.27,z,false);
    const L=new THREE.PointLight(0xff2410,1.45,19,2); L.position.set(x,y-.4,z); S.add(L);
    W.alarms.push({light:L,bulb,phase:U.rand(0,6.28),speed:U.rand(2.1,3.3)});
  });
  /* pools of red alarm light on the wet floor */
  const poolMat=new THREE.MeshBasicMaterial({map:KF.assets.spark,color:0xd8230b,
    transparent:true,opacity:.11,blending:THREE.AdditiveBlending,depthWrite:false,fog:true});
  alarmPos.forEach(([x,,z])=>{
    const pl=new THREE.Mesh(new THREE.PlaneGeometry(9,9),poolMat);
    pl.rotation.x=-Math.PI/2;pl.position.set(x,.05,z);pl.renderOrder=2;S.add(pl);
  });
  const firePool=poolMat.clone();firePool.color.setHex(0xff7a20);firePool.opacity=.10;
  const fp2=new THREE.Mesh(new THREE.PlaneGeometry(7,7),firePool);
  fp2.rotation.x=-Math.PI/2;fp2.position.set(-8,.05,17);fp2.renderOrder=2;S.add(fp2);

  /* flickering fluorescents */
  const tubeMat=new THREE.MeshBasicMaterial({color:0xbfe6d2,fog:false});
  const fp=[[-10,5.6,-2],[10,5.6,6],[0,5.6,-14],[20,5.6,-2],[-20,5.6,4]];
  fp.forEach(([x,y,z],i)=>{
    const t=new THREE.Mesh(new THREE.BoxGeometry(3.4,.10,.22),tubeMat); t.position.set(x,y,z); S.add(t);
    const L=new THREE.PointLight(0xa9d9c4,1.15,17,2); L.position.set(x,y-.7,z); S.add(L);
    W.flickerLights.push({light:L,tube:t,base:1.15,phase:i*1.7});
  });

  /* burning debris glow */
  const fireL=new THREE.PointLight(0xff7a22,1.15,13,2); fireL.position.set(-8,.9,17); S.add(fireL);
  W.fireLight=fireL;
  const emberMat=new THREE.MeshBasicMaterial({color:0xff8a2a});
  for(let i=0;i<7;i++){
    const e=new THREE.Mesh(new THREE.BoxGeometry(U.rand(.2,.6),U.rand(.2,.5),U.rand(.2,.6)),emberMat);
    e.position.set(-8+U.rand(-1.4,1.4),.2,17+U.rand(-1.4,1.4)); S.add(e);
  }

  /* scattered rubble */
  const rubbleMat=mat({color:0x2c3033,roughness:1});
  const rubGeo=new THREE.BoxGeometry(1,1,1), rubMeshMat=rubbleMat;
  const inst=new THREE.InstancedMesh(rubGeo,rubMeshMat,180);
  const dummy=new THREE.Object3D();
  for(let i=0;i<180;i++){
    const x=U.rand(-36,36),z=U.rand(-36,36),s=U.rand(.08,.34);
    dummy.position.set(x,s/2,z); dummy.rotation.set(U.rand(-.4,.4),U.rand(0,6.28),U.rand(-.4,.4));
    dummy.scale.set(s*U.rand(1,2.4),s,s*U.rand(1,2.4)); dummy.updateMatrix(); inst.setMatrixAt(i,dummy.matrix);
  }
  inst.castShadow=false; inst.receiveShadow=true; S.add(inst);

  /* rain */
  const rainN=1700, rp=new Float32Array(rainN*3), rv=new Float32Array(rainN);
  for(let i=0;i<rainN;i++){ rp[i*3]=U.rand(-45,45); rp[i*3+1]=U.rand(0,24); rp[i*3+2]=U.rand(-45,45); rv[i]=U.rand(13,24); }
  const rg=new THREE.BufferGeometry(); rg.setAttribute('position',new THREE.BufferAttribute(rp,3));
  const rain=new THREE.Points(rg,new THREE.PointsMaterial({color:0x8299ad,size:.038,map:KF.assets.spark,
    transparent:true,opacity:.22,depthWrite:false,sizeAttenuation:true,fog:true}));
  rain.frustumCulled=false; S.add(rain); W.rain=rain; W.rainVel=rv; W.rainPos=rp;

  /* floating dust motes */
  const dn=340, dp=new Float32Array(dn*3);
  for(let i=0;i<dn;i++){ dp[i*3]=U.rand(-36,36);dp[i*3+1]=U.rand(.3,8);dp[i*3+2]=U.rand(-36,36); }
  const dg=new THREE.BufferGeometry(); dg.setAttribute('position',new THREE.BufferAttribute(dp,3));
  const dust=new THREE.Points(dg,new THREE.PointsMaterial({color:0xc9b9a0,size:.075,map:KF.assets.spark,
    transparent:true,opacity:.24,depthWrite:false,fog:true})); dust.frustumCulled=false; S.add(dust); W.dust=dust; W.dustPos=dp;
};

W.addBloodDecal=function(x,z,size){
  if(W.bloodDecals.length>90){ const old=W.bloodDecals.shift(); W.scene.remove(old); old.geometry.dispose(); }
  const m=new THREE.Mesh(new THREE.PlaneGeometry(size,size),
    new THREE.MeshBasicMaterial({map:KF.assets.blood,transparent:true,depthWrite:false,opacity:U.rand(.65,.92),
      color:0x9b1512,polygonOffset:true,polygonOffsetFactor:-2}));
  m.rotation.x=-Math.PI/2; m.rotation.z=U.rand(0,6.28); m.position.set(x,.025+Math.random()*.006,z);
  W.scene.add(m); W.bloodDecals.push(m);
};

W.update=function(dt,t){
  W.time=t;
  W.alarms.forEach(a=>{
    const v=(Math.sin(t*a.speed+a.phase)*.5+.5);
    a.light.intensity=.55+v*1.35;
    a.bulb.material.color.setRGB(1,.06+v*.14,.03);
  });
  W.flickerLights.forEach((f,i)=>{
    const fl=Math.sin(t*9+i*3.1)>.93?.25:1;
    f.light.intensity=f.base*fl*(.9+Math.sin(t*2.2+i)*.08);
  });
  if(W.fireLight) W.fireLight.intensity=.95+Math.sin(t*13)*.16+Math.sin(t*27)*.10;
  if(W.skyMat) W.skyMat.uniforms.uT.value=t;
  /* rain fall */
  const p=W.rainPos,v=W.rainVel;
  for(let i=0;i<v.length;i++){
    p[i*3+1]-=v[i]*dt; p[i*3]+=dt*1.6;
    if(p[i*3+1]<0){ p[i*3+1]=U.rand(18,25); p[i*3]=U.rand(-45,45); p[i*3+2]=U.rand(-45,45); }
    if(p[i*3]>45) p[i*3]=-45;
  }
  W.rain.geometry.attributes.position.needsUpdate=true;
  /* dust drift */
  const dp=W.dustPos;
  for(let i=0;i<dp.length/3;i++){ dp[i*3+1]+=Math.sin(t*.6+i)*dt*.09; if(dp[i*3+1]>8)dp[i*3+1]=.3; }
  W.dust.geometry.attributes.position.needsUpdate=true;
};

W.resolveCircle=function(pos,radius){
  for(const c of W.colliders){
    const nx=U.clamp(pos.x,c.minX,c.maxX), nz=U.clamp(pos.z,c.minZ,c.maxZ);
    let dx=pos.x-nx, dz=pos.z-nz, d2=dx*dx+dz*dz;
    if(d2<radius*radius){
      if(d2>1e-6){ const d=Math.sqrt(d2),push=radius-d; pos.x+=dx/d*push; pos.z+=dz/d*push; }
      else{
        const dl=pos.x-c.minX,dr=c.maxX-pos.x,db=pos.z-c.minZ,dt2=c.maxZ-pos.z;
        const m=Math.min(dl,dr,db,dt2);
        if(m===dl)pos.x=c.minX-radius; else if(m===dr)pos.x=c.maxX+radius;
        else if(m===db)pos.z=c.minZ-radius; else pos.z=c.maxZ+radius;
      }
    }
  }
  pos.x=U.clamp(pos.x,-36.6,36.6); pos.z=U.clamp(pos.z,-36.6,36.6);
};

/* ============================== POST PROCESSING ============================== */
const P = KF.post = { params:{bloom:.72,exposure:1.02,grain:.032,vignette:1.0,aberration:.0012,
  zed:0, damage:0, lowhp:0, flash:0, hit:0, ads:0, speed:0, lens:.55} };

const VERT='varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}';
function shaderMat(uniforms,frag){ return new THREE.ShaderMaterial({uniforms,vertexShader:VERT,fragmentShader:frag,
  depthTest:false,depthWrite:false}); }

P.init=function(renderer,scene,camera){
  P.renderer=renderer; P.scene=scene; P.camera=camera;
  const size=renderer.getSize(new THREE.Vector2());
  const opts={minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,format:THREE.RGBAFormat,
    type:THREE.HalfFloatType,stencilBuffer:false};
  P.rtScene=new THREE.WebGLRenderTarget(size.x,size.y,Object.assign({depthBuffer:true},opts));
  const hw=Math.max(2,Math.floor(size.x/2)),hh=Math.max(2,Math.floor(size.y/2));
  P.rtA=new THREE.WebGLRenderTarget(hw,hh,Object.assign({depthBuffer:false},opts));
  P.rtB=new THREE.WebGLRenderTarget(hw,hh,Object.assign({depthBuffer:false},opts));
  P.quadScene=new THREE.Scene();
  P.quadCam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  P.quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),null); P.quad.frustumCulled=false; P.quadScene.add(P.quad);

  P.mBright=shaderMat({tD:{value:P.rtScene.texture},thr:{value:.72}},
    `uniform sampler2D tD; uniform float thr; varying vec2 vUv;
     void main(){ vec3 c=texture2D(tD,vUv).rgb; float l=dot(c,vec3(.2126,.7152,.0722));
       float k=smoothstep(thr,thr+.85,l); gl_FragColor=vec4(c*k,1.0); }`);
  P.mBlur=shaderMat({tD:{value:null},dir:{value:new THREE.Vector2(1/hw,0)}},
    `uniform sampler2D tD; uniform vec2 dir; varying vec2 vUv;
     void main(){ vec3 s=texture2D(tD,vUv).rgb*.227027;
       s+=texture2D(tD,vUv+dir*1.3846).rgb*.316216; s+=texture2D(tD,vUv-dir*1.3846).rgb*.316216;
       s+=texture2D(tD,vUv+dir*3.2307).rgb*.070270; s+=texture2D(tD,vUv-dir*3.2307).rgb*.070270;
       gl_FragColor=vec4(s,1.0); }`);
  P.mComp=shaderMat({tBase:{value:P.rtScene.texture},tBloom:{value:P.rtA.texture},
      bloom:{value:.78},exposure:{value:1.22},grain:{value:.055},vig:{value:1.0},ab:{value:.0012},
      zed:{value:0},dmg:{value:0},lowhp:{value:0},flash:{value:0},hit:{value:0},time:{value:0},
      ads:{value:0},speed:{value:0},lens:{value:.55},res:{value:new THREE.Vector2(size.x,size.y)}},
    `uniform sampler2D tBase,tBloom; uniform float bloom,exposure,grain,vig,ab,zed,dmg,lowhp,flash,hit,time,ads,speed,lens;
     uniform vec2 res; varying vec2 vUv;
     float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
     vec3 aces(vec3 x){float a=2.51,b=.03,c=2.43,d=.59,e=.14;
       return clamp((x*(a*x+b))/(x*(c*x+d)+e),0.0,1.0);}
     void main(){
       vec2 uv=vUv; vec2 d=(uv-.5);
       float ca=ab*(1.0+length(d)*2.4)+flash*.004;
       /* 镜头水痕：稀疏雨滴沿屏幕缓慢下滑，带来轻微折射与高光 */
       float drop=0.0; vec2 duv=uv;
       if(lens>0.001){
         vec2 gp=vec2(uv.x*14.0,uv.y*9.0+time*.22);
         vec2 cell=floor(gp),local=fract(gp)-.5;
         drop=smoothstep(.34,.12,length(local))*step(.86,hash(cell));
         duv+=normalize(local+vec2(.001))*drop*.0045*lens;
       }
       /* ADS 景深 + 冲刺径向运动模糊：中心锐利，边缘化开 */
       float blurAmt=ads*smoothstep(.08,.48,length(d))*.006+speed*.0038;
       vec3 sharp=vec3(texture2D(tBase,duv+d*ca).r,
                       texture2D(tBase,duv).g,
                       texture2D(tBase,duv-d*ca).b);
       vec3 soft=(texture2D(tBase,duv+d*(ca+blurAmt)).rgb
                 +texture2D(tBase,duv-d*blurAmt).rgb)*.5;
       vec3 col=mix(sharp,soft,clamp(ads*smoothstep(.08,.45,length(d))*.72+speed*.32,0.0,.85));
       col+=vec3(.10,.13,.18)*drop*lens*.5;
       vec3 bl=texture2D(tBloom,uv).rgb;
       col+=bl*bloom*(1.0+zed*.10);
       col*=exposure;
       col=aces(col);
       /* filmic grade: cold shadows vs warm blood highlights */
       float gl=dot(col,vec3(.299,.587,.114));
       col=mix(col*vec3(.88,.96,1.10),col*vec3(1.06,.98,.93),smoothstep(.16,.78,gl));
       /* zed-time: heavy desaturation, cold blue, pulsing red rim */
       float edge=smoothstep(.18,.82,length(d)*1.35);
       float lum=dot(col,vec3(.299,.587,.114));
       vec3 cold=mix(vec3(lum),col,.16)*vec3(.70,.84,1.32);
       /* Saturated warm pixels are the zed bodies, blood and red props. The
          cold grade used to flatten them to the same blue-grey as the arena,
          so Zed-Time hid the targets it is meant to help the player pick out. */
       float warm=smoothstep(.10,.42,(col.r-max(col.g,col.b))/max(col.r,.08));
       cold=mix(cold,col*vec3(.94,.80,.86),.82*warm);
       col=mix(col,cold,zed*.92);
       col+=vec3(.18,.012,.03)*edge*zed*(.68+.32*sin(time*9.0));
       col*=1.0+.07*sin(time*7.0)*zed;
       /* headshot / impact flash */
       col+=vec3(.30,.035,.02)*hit;
       col+=vec3(.34,.01,.01)*hit*edge;
       /* low hp / damage red */
       col+=vec3(.55,.015,.01)*edge*(dmg*.9+lowhp*.30);
       col=mix(col,vec3(.42,.01,.01),dmg*.16);
       /* vignette */
       float v=1.0-vig*smoothstep(.30,.92,length(d)*1.28)*.72;
       col*=v;
       /* scanline + grain */
       col*=1.0-.045*step(.5,fract(uv.y*res.y*.5));
       float g=(hash(uv*res+fract(time)*173.0)-.5)*grain;
       col+=g;
       col+=dmg*.10;
       col=pow(max(col,vec3(0.0)),vec3(1.0/2.2));
       gl_FragColor=vec4(col,1.0);
     }`);
  P.resize=function(){
    const s=renderer.getSize(new THREE.Vector2());
    P.rtScene.setSize(s.x,s.y);
    const hw=Math.max(2,Math.floor(s.x/2)),hh=Math.max(2,Math.floor(s.y/2));
    P.rtA.setSize(hw,hh);P.rtB.setSize(hw,hh);
    P.mBlur.uniforms.dir.value.set(1/hw,0);
    P.mComp.uniforms.res.value.set(s.x,s.y);
  };
};
function pass(m,target){ P.quad.material=m; P.renderer.setRenderTarget(target||null); P.renderer.render(P.quadScene,P.quadCam); }
P.render=function(t){
  const q=P.params;
  P.renderer.setRenderTarget(P.rtScene); P.renderer.clear(); P.renderer.render(P.scene,P.camera);
  P.mBright.uniforms.tD.value=P.rtScene.texture; pass(P.mBright,P.rtA);
  P.mBlur.uniforms.tD.value=P.rtA.texture; P.mBlur.uniforms.dir.value.set(1/P.rtA.width,0); pass(P.mBlur,P.rtB);
  P.mBlur.uniforms.tD.value=P.rtB.texture; P.mBlur.uniforms.dir.value.set(0,1/P.rtA.height); pass(P.mBlur,P.rtA);
  const u=P.mComp.uniforms;
  u.tBase.value=P.rtScene.texture; u.tBloom.value=P.rtA.texture;
  u.bloom.value=q.bloom;u.exposure.value=q.exposure;u.grain.value=q.grain;u.vig.value=q.vignette;
  u.ab.value=q.aberration;u.zed.value=q.zed;u.dmg.value=q.damage;u.lowhp.value=q.lowhp;
  u.flash.value=q.flash;u.hit.value=q.hit;u.time.value=t;
  u.ads.value=q.ads;u.speed.value=q.speed;u.lens.value=q.lens;
  pass(P.mComp,null);
};

/* ============================== PARTICLE FX ============================== */
KF.fx={ list:[], scene:null };
KF.fx.init=function(scene){ KF.fx.scene=scene; };
KF.fx.burst=function(pos,count,color,speed,size,life,gravity){
  const n=count, p=new Float32Array(n*3), v=[];
  for(let i=0;i<n;i++){
    p[i*3]=pos.x+U.rand(-.12,.12);p[i*3+1]=pos.y+U.rand(-.12,.12);p[i*3+2]=pos.z+U.rand(-.12,.12);
    const a=U.rand(0,6.283), e=U.rand(-.4,1.2), s=speed*U.rand(.35,1.3);
    v.push(new THREE.Vector3(Math.cos(a)*Math.cos(e)*s,Math.sin(e)*s+speed*.35,Math.sin(a)*Math.cos(e)*s));
  }
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(p,3));
  const m=new THREE.PointsMaterial({color:color,size:size,map:KF.assets.spark,alphaTest:.02,
    transparent:true,opacity:1,depthWrite:false,sizeAttenuation:true,fog:true});
  const pts=new THREE.Points(g,m); pts.frustumCulled=false; KF.fx.scene.add(pts);
  KF.fx.list.push({pts,v,t:0,life:life,gravity:gravity===undefined?9:gravity,p});
};
KF.fx.update=function(dt){
  for(let i=KF.fx.list.length-1;i>=0;i--){
    const f=KF.fx.list[i]; f.t+=dt;
    const pos=f.p;
    for(let j=0;j<f.v.length;j++){
      f.v[j].y-=f.gravity*dt;
      pos[j*3]+=f.v[j].x*dt; pos[j*3+1]+=f.v[j].y*dt; pos[j*3+2]+=f.v[j].z*dt;
      if(pos[j*3+1]<.03){ pos[j*3+1]=.03; f.v[j].set(0,0,0); }
    }
    f.pts.geometry.attributes.position.needsUpdate=true;
    f.pts.material.opacity=U.clamp(1-f.t/f.life,0,1);
    if(f.t>=f.life){ KF.fx.scene.remove(f.pts); f.pts.geometry.dispose(); f.pts.material.dispose(); KF.fx.list.splice(i,1); }
  }
};

})();
