/* KILLING FLOOR 2 — WEB EDITION
   Real keyboard/mouse playthrough over the Chrome DevTools Protocol.

   Unlike the assertion suites (which synthesise DOM KeyboardEvent/MouseEvent),
   this drives the browser's own input pipeline with Input.dispatchKeyEvent and
   Input.dispatchMouseEvent: the same path a physical keyboard and mouse take.
   It records telemetry, frame rate, runtime errors and screenshots so a human
   (or an unattended optimisation round) can actually judge how the game feels.

   Usage:
     CDP_PORT=9262 node tools/kbm_play.js [url] [seconds] [outputDir]
   Env: CDP_PORT, SHOT_DIR, REPORT, SECONDS, KF2_URL
   Output: <outputDir>/report.json plus numbered PNG frames. */
const fs=require('fs'),path=require('path'),zlib=require('zlib');
const PORT=process.env.CDP_PORT||'9262';
const BASE='http://127.0.0.1:'+PORT;
const URL=process.argv[2]||process.env.KF2_URL||'http://127.0.0.1:8123/index.html';
const SECONDS=+(process.argv[3]||process.env.SECONDS||90);
const OUT=process.argv[4]||process.env.SHOT_DIR||
  path.join(process.env.TEMP||'/tmp','kf2_kbm_'+Date.now());
const REPORT=process.env.REPORT||path.join(OUT,'report.json');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
fs.mkdirSync(OUT,{recursive:true});

/* Fraction of saturated warm pixels in the central viewing band, measured
   from the actual screenshot (Chrome writes 8-bit RGB, non-interlaced PNG).
   Zed bodies/blood are the only strongly red things in the arena; when the
   Zed-Time grade washes them out, targets stop standing out from the scenery.
   Sampled every third pixel, so decoding a frame is a few dozen ms. */
function warmPixels(png){
  let off=8,w=0,h=0,ct=0;const idat=[];
  while(off+12<=png.length){
    const len=png.readUInt32BE(off),type=png.toString('ascii',off+4,off+8);
    const data=png.subarray(off+8,off+8+len);
    if(type==='IHDR'){w=data.readUInt32BE(0);h=data.readUInt32BE(4);ct=data[9];}
    else if(type==='IDAT')idat.push(data);
    else if(type==='IEND')break;
    off+=12+len;
  }
  if(ct!==2||!w||!h)return -1;
  const bpp=3,stride=w*bpp,raw=zlib.inflateSync(Buffer.concat(idat));
  const prev=Buffer.alloc(stride),cur=Buffer.alloc(stride);
  const y0=Math.floor(h*.28),y1=Math.floor(h*.78),x0=Math.floor(w*.16),x1=Math.floor(w*.84);
  let p=0,warm=0,total=0;
  for(let y=0;y<h;y++){
    const f=raw[p++];
    for(let i=0;i<stride;i++){
      const x=raw[p++],a=i>=bpp?cur[i-bpp]:0,b=prev[i],c=i>=bpp?prev[i-bpp]:0;
      let v;
      switch(f){
        case 0:v=x;break;
        case 1:v=x+a;break;
        case 2:v=x+b;break;
        case 3:v=x+((a+b)>>1);break;
        case 4:{const q=a+b-c,da=Math.abs(q-a),db=Math.abs(q-b),dc=Math.abs(q-c);
          v=x+(da<=db&&da<=dc?a:db<=dc?b:c);break;}
        default:v=x;
      }
      cur[i]=v&255;
    }
    if(y>=y0&&y<y1)for(let x=x0;x<x1;x+=3){
      const i=x*3;
      if(cur[i]-Math.max(cur[i+1],cur[i+2])>25)warm++;
      total++;
    }
    prev.set(cur);
  }
  return total?+(warm/total).toFixed(4):0;
}

/* physical-layout virtual key codes for the keys the game listens to */
const VK={KeyW:87,KeyA:65,KeyS:83,KeyD:68,ShiftLeft:16,Space:32,KeyR:82,KeyQ:81,
  KeyG:71,KeyF:70,KeyV:86,KeyE:69,Escape:27,Enter:13,ArrowUp:38,ArrowDown:40,
  ArrowLeft:37,ArrowRight:39,Digit1:49,Digit2:50,Digit3:51,Digit4:52,Digit5:53,
  Digit6:54,Digit7:55,Digit8:56,Digit9:57,Digit0:48,Tab:9};

async function main(){
  const list=await (await fetch(BASE+'/json/list')).json();
  const page=list.find(t=>t.type==='page'&&t.webSocketDebuggerUrl);
  if(!page)throw new Error('NO_PAGE');
  const ws=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=rej;});
  let id=0;const pending=new Map(),errors=[];
  ws.onmessage=ev=>{
    const m=JSON.parse(ev.data);
    if(m.id&&pending.has(m.id)){
      const p=pending.get(m.id);pending.delete(m.id);
      m.error?p.rej(new Error(JSON.stringify(m.error))):p.res(m.result);
    }
    if(m.method==='Runtime.exceptionThrown'){
      const d=m.params.exceptionDetails;
      errors.push({t:+(process.uptime().toFixed(1)),text:d.text,
        detail:d.exception&&d.exception.description||''});
    }
    if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')
      errors.push({t:+(process.uptime().toFixed(1)),text:'CONSOLE '+
        m.params.args.map(a=>a.value||a.description||'').join(' ')});
  };
  const send=(method,params={})=>new Promise((res,rej)=>{
    const i=++id;pending.set(i,{res,rej});
    ws.send(JSON.stringify({id:i,method,params}));
    setTimeout(()=>{if(pending.has(i)){pending.delete(i);rej(new Error('timeout '+method));}},45000);
  });
  const ev=async e=>{
    const r=await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true});
    if(r.exceptionDetails)throw new Error('EVAL '+r.exceptionDetails.text+' '+
      (r.exceptionDetails.exception||{}).description);
    return r.result.value;
  };
  const j=async e=>JSON.parse(await ev(e));
  const key=(code,type)=>send('Input.dispatchKeyEvent',{
    type:type,code:code,key:code.length===1?code.toLowerCase():code,
    windowsVirtualKeyCode:VK[code]||0,nativeVirtualKeyCode:VK[code]||0,
    modifiers:0});
  const mouse=(type,x,y,button,buttons)=>send('Input.dispatchMouseEvent',{
    type:type,x:Math.round(x),y:Math.round(y),button:button||'none',
    buttons:buttons===undefined?0:buttons,clickCount:type==='mousePressed'||type==='mouseReleased'?1:0,
    pointerType:'mouse'});
  const wheel=(dy,x,y)=>send('Input.dispatchMouseEvent',{
    type:'mouseWheel',x:Math.round(x),y:Math.round(y),deltaX:0,deltaY:dy,
    button:'none',buttons:0,pointerType:'mouse'});
  const shot=async n=>{
    const r=await send('Page.captureScreenshot',{format:'png'});
    const buf=Buffer.from(r.data,'base64');
    fs.writeFileSync(path.join(OUT,n+'.png'),buf);
    return buf;
  };

  await send('Runtime.enable');await send('Page.enable');
  /* the local http.server sends no Cache-Control: Chrome may serve a cached
     js/game.js on a fresh navigation, so a round would silently playtest the
     PREVIOUS build. Always load the current product code. */
  await send('Network.enable');await send('Network.setCacheDisabled',{cacheDisabled:true});
  await send('Emulation.setDeviceMetricsOverride',{
    width:1600,height:900,deviceScaleFactor:1,mobile:false});
  await send('Page.bringToFront');
  await send('Page.navigate',{url:URL+(URL.includes('?')?'&':'?')+'kbm='+Date.now()});
  for(let i=0;i<60;i++){
    if(await ev('!!(window.KF&&KF.ready&&KF.dest)'))break;
    await sleep(400);
  }
  /* frame-rate probe in the page itself (real rAF cadence, not a JS timer) */
  await ev(`(function(){window.__fps={n:0,t0:performance.now(),samples:[],last:0};
    var f=window.__fps;function tick(now){f.n++;
      if(now-f.last>=1000){f.samples.push(Math.round(f.n*1000/(now-f.last)));f.n=0;f.last=now;}
      requestAnimationFrame(tick);}f.last=performance.now();requestAnimationFrame(tick);return 1;})()`);
  /* Measure the same page's idle rAF cadence BEFORE combat starts. Headless
     Chrome's WebGL frame pacing is environment-dependent (Chrome 159 caps this
     machine at ~30fps on the idle 3D menu, Chrome 158 used to give ~50), so an
     absolute 30fps threshold reports a false regression after a browser update.
     The idle menu is the real ceiling: only combat fps well BELOW it is a
     genuine game-side regression. */
  await sleep(3500);
  const baseSamples=await j(`JSON.stringify(window.__fps.samples.slice(-3))`);
  const baseline=baseSamples.length?
    +(baseSamples.reduce((x,y)=>x+y,0)/baseSamples.length).toFixed(1):50;
  /* start the game with a real mouse click on the button */
  const btn=await j(`JSON.stringify((function(){var b=document.getElementById('btnStart');
    var r=b.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})())`);
  await mouse('mouseMoved',btn.x,btn.y);
  await mouse('mousePressed',btn.x,btn.y,'left',1);
  await mouse('mouseReleased',btn.x,btn.y,'left',0);
  await sleep(1200);
  const started=await ev(`KF.debug().mode`);
  if(started!=='playing')throw new Error('GAME_DID_NOT_START:'+started);
  /* Centre the cursor WITHOUT generating a look delta. With pointer lock the
     browser reports movementX/Y as the delta between dispatched positions, so
     any glide from the menu button (~290,797) to centre (~800,450) is a real
     510x347 mouse stroke and slams the camera ~42deg into the sky. Pausing
     ignores mousemove; resuming re-acquires pointer lock at the centre. */
  await key('Escape','keyDown');await key('Escape','keyUp');
  for(let s=1;s<=10;s++)
    await mouse('mouseMoved',btn.x+(800-btn.x)*s/10,btn.y+(450-btn.y)*s/10);
  await key('Escape','keyDown');await key('Escape','keyUp');
  await sleep(300);

  const telemetry=[],findings=[],fps=[];
  let mx=800,my=450,frame=0;
  const t0=Date.now();
  for(let sec=0;sec<SECONDS;sec+=3){
    /* ---- movement: hold a direction for the whole beat ---- */
    const dir=['KeyW','KeyA','KeyD','KeyS'][Math.floor(sec/3)%4];
    await key(dir,'keyDown');
    if(sec%12===6)await key('ShiftLeft','keyDown');
    /* ---- look around with short, symmetric mouse strokes ----
       Large jumps made the fallback look handler slam the camera into the sky;
       a real hand moves in small back-and-forth sweeps near the centre. Return
       to the anchor at the end of the beat so the net look delta is zero. */
    const ax=mx,ay=my;
    for(let s=0;s<6;s++){
      const nx=800+Math.sin(sec*.37+s*.85)*55;
      const ny=450+Math.cos(sec*.29+s*.95)*22;
      await mouse('mouseMoved',nx,ny);
      mx=nx;my=ny;
    }
    await mouse('mouseMoved',ax,ay);mx=ax;my=ay;
    /* calibrated recentre for any residual drift (e.g. after trader transition):
       unlike the old 8-step sweep, do NOT jump back to centre - that jump would
       cancel the correction because movementY is a relative delta. */
    const aim=await j(`JSON.stringify({p:KF.debug().pitch,yaw:KF.debug().yaw,
      hp:KF.debug().hp,mode:KF.debug().mode})`);
    if(Math.abs(aim.p)>.3||Math.abs(aim.yaw)>1.2){
      const dx=clamp(aim.yaw/.0021,-600,600),dy=clamp(aim.p/.0021,-600,600);
      for(let s=1;s<=6;s++)await mouse('mouseMoved',mx+dx*s/6,my+dy*s/6);
      mx+=dx;my+=dy;
    }
    /* a real player heals when hurt and restarts after dying */
    if(aim.hp<55)await key('KeyQ','keyDown'),await key('KeyQ','keyUp');
    if(aim.mode==='end'){
      const b=await j(`JSON.stringify((function(){var b=document.getElementById('btnRestart');
        var r=b.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})())`);
      for(let s=1;s<=8;s++)await mouse('mouseMoved',mx+(b.x-mx)*s/8,my+(b.y-my)*s/8);
      await mouse('mousePressed',b.x,b.y,'left',1);
      await mouse('mouseReleased',b.x,b.y,'left',0);
      mx=b.x;my=b.y;await sleep(800);
    }
    /* ---- occasional actions ---- */
    if(sec%9===0)await key('Digit'+((Math.floor(sec/9)%9)+1),'keyDown');
    if(sec%9===0)await key('Digit'+((Math.floor(sec/9)%9)+1),'keyUp');
    if(sec%15===3)await key('KeyR','keyDown'),await key('KeyR','keyUp');
    if(sec%18===6)await key('KeyE','keyDown'),await key('KeyE','keyUp');
    if(sec%21===9)await key('KeyV','keyDown'),await key('KeyV','keyUp');
    if(sec%24===12)await key('KeyG','keyDown'),await key('KeyG','keyUp');
    if(sec%12===0)await wheel(120,mx,my);
    /* ---- fire: hold left button, with intermittent ADS ---- */
    const ads=sec%12===3;
    if(ads)await mouse('mousePressed',mx,my,'right',2);
    await mouse('mousePressed',mx,my,'left',ads?3:1);
    await sleep(1400);
    await mouse('mouseReleased',mx,my,'left',ads?2:0);
    if(ads)await mouse('mouseReleased',mx,my,'right',0);
    await key(dir,'keyUp');await key('ShiftLeft','keyUp');
    await sleep(900);
    const s=await j(`JSON.stringify((function(){
      var d=KF.debug(),v=KF.debugView(),f=window.__fps;
      return {mode:d.mode,wave:d.wave,zeds:d.zeds,queue:d.queue,hp:d.hp,armor:d.armor,
        dosh:d.dosh,wpn:d.wpn,ammo:d.ammo,ads:d.ads,firing:d.firing,keys:Object.keys(d.keys||{}),
        locked:d.locked,lockFailed:d.lockFailed,pointerX:d.pointerX,
        fov:v.fov,shoulder:v.shoulder,pitch:d.pitch,yaw:d.yaw,
        dest:KF.dest.debug(),zt:KF.debugZt(),contact:KF.debugContact(),
        faceFade:KF.debugZeds().filter(z=>!z.dead&&z.fadeA!==undefined).length,
        faceNear:(function(){var d=KF.debug(),y=d.yaw,fx=-Math.sin(y),fz=-Math.cos(y),
          c=KF.debugView().cam,n=0;
          KF.debugZeds().forEach(function(z){if(z.dead)return;
            var dx=z.pos.x-c[0],dz=z.pos.z-c[2],dd=Math.hypot(dx,dz)||.001;
            if(dd<1.6&&(dx*fx+dz*fz)/dd>.55)n++;});
          return n;})(),
        fadeMin:(function(){var d=KF.debug(),y=d.yaw,fx=-Math.sin(y),fz=-Math.cos(y),
          c=KF.debugView().cam,m=1;
          KF.debugZeds().forEach(function(z){if(z.dead)return;
            var dx=z.pos.x-c[0],dz=z.pos.z-c[2],dd=Math.hypot(dx,dz)||.001;
            if(dd<1.6&&(dx*fx+dz*fz)/dd>.55)
              m=Math.min(m,z.fadeA===undefined?(z.vis.mats[0].opacity||1):z.fadeA);});
          return +m.toFixed(3);})(),
        faceHidden:(function(){var d=KF.debug(),y=d.yaw,fx=-Math.sin(y),fz=-Math.cos(y),
          c=KF.debugView().cam,n=0;
          KF.debugZeds().forEach(function(z){if(z.dead)return;
            var dx=z.pos.x-c[0],dz=z.pos.z-c[2],dd=Math.hypot(dx,dz)||.001;
            if(dd<1.6&&(dx*fx+dz*fz)/dd>.55&&!z.vis.root.visible)n++;});
          return n;})(),
        /* a corpse that died at the contact gap must stay faded instead of
           popping back to an opaque red plate over the crosshair */
        corpsePlate:(function(){var c=KF.debugView().cam,n=0;
          KF.debugZeds().forEach(function(z){if(!z.dead||!z.vis.root.visible)return;
            var dd=Math.hypot(z.pos.x-c[0],z.pos.z-c[2])||.001;
            if(dd<1.8&&(z.vis.mats[0].opacity||0)>.12)n++;});
          return n;})(),
        postDmg:KF.post.params.damage,
        aimBlock:(KF.debugAimCorridor?KF.debugAimCorridor():[]).length,
        /* a squadmate at 2-3 m is an opaque slab over a third of the screen */
        allyPlate:(KF.debugAllyFade?KF.debugAllyFade():[]).filter(function(a){
          return a.d<3.0&&a.a>.35;}).length,
        /* flank slots are only ~3.4m deep in view space: a fully opaque mate
           there paints a ~20% slab on each screen edge and hides flanking zeds */
        allyEdge:(KF.debugAllyFade?KF.debugAllyFade():[]).filter(function(a){
          return a.dep>0&&a.dep<4.6&&a.a>.45;}).length,
        occBlock:(KF.debugOccluders?KF.debugOccluders():[]).filter(function(o){
          return o.d<1.15&&o.dot>.45&&o.a>.35;}).length,
        /* a cover prop pressed against the camera from the side still covers
           a third of the screen; it must fade even though it is off-axis */
        occSide:(KF.debugOccluders?KF.debugOccluders():[]).filter(function(o){
          return o.d<.85&&o.dot<=.45&&o.a>.45;}).length,
        flashOp:parseFloat(document.getElementById('flashDmg').style.opacity)||0,
        /* chained melee hits used to pin the red veil at a readable-but-blocking
           level for seconds; track how dense the recent hurt cadence is */
        hurtChain:KF.debug().hurtChain,dmgFlash:KF.debug().damageFlash,
        /* fraction of the central viewing band actually covered by the viewmodel */
        viewAim:KF.debugViewAim?KF.debugViewAim():0,
        /* chain melee hits must refresh the camera punch instead of stacking it */
        viewKick:v.viewKick,shake:v.shake,
        /* angular size of the largest voxel chip on screen (rendered scale / eye distance) */
        chipAng:KF.dest.debug().chipAng,nearChips:KF.dest.debug().nearChips,
        /* how many near-field cubes together paint a wall over the view */
        chipVeil:KF.dest.debug().chipVeil,
        /* detached limbs are ~1m long: one at arm's length paints a full-height
           opaque slab over the battlefield, just like an oversized chip */
        limbAng:KF.dest.debug().limbAng,nearLimbs:KF.dest.debug().nearLimbs,
        /* a slasher's metre-long steel blade reaches the lens while its body
           is still 2-3 m out: bright plank over the aim area unless faded */
        bladePlate:(KF.debugBladeFade?KF.debugBladeFade():[]).filter(function(b){
          return b.d<2.2&&b.a>.45;}).length,
        fpsSamples:f?f.samples.slice(-4):[]};})())`);
    const shotBuf=await shot('f'+String(frame).padStart(2,'0'));
    /* compare each Zed-Time frame against this run's own normal-view colour */
    const warmFrac=warmPixels(shotBuf);
    const ztWarm=(s.mode==='playing'&&s.zt&&s.zt.active>0)?warmFrac:-1;
    telemetry.push(Object.assign({t:sec+3,warmFrac:warmFrac,ztWarm:ztWarm},s));
    if(s.fpsSamples&&s.fpsSamples.length)fps.push(...s.fpsSamples);
    frame++;
  }
  const elapsed=+((Date.now()-t0)/1000).toFixed(1);
  /* ---- heuristics: turn telemetry into an actual review list ---- */
  const avg=a=>a.length?+(a.reduce((x,y)=>x+y,0)/a.length).toFixed(1):0;
  const lowFps=fps.filter(f=>f<baseline*.6).length;
  if(errors.length)findings.push('运行时异常 '+errors.length+' 条');
  /* compare combat against this browser's own idle-menu ceiling; keep one
     absolute guard so a catastrophic stall can never be normalised away */
  if(fps.length&&avg(fps)<baseline*.65)
    findings.push('平均帧率相对基线偏低 avg='+avg(fps)+' 基线='+baseline);
  /* Absolute stall guard, but scaled with this browser's own ceiling: when a
     second headless WebGL renderer shares the GPU the whole browser can cap at
     ~8-15fps (idle menu included), which is an environment limit, not a game
     regression. On a healthy ceiling the original 12fps guard is unchanged. */
  if(fps.length&&avg(fps)<Math.min(12,baseline*.5))
    findings.push('平均帧率偏低 avg='+avg(fps));
  /* a handful of slow seconds is normal jitter around the environment ceiling;
     only a sustained quarter of the playback below 60% of the ceiling counts */
  if(lowFps>fps.length*.25)findings.push('卡顿帧 '+lowFps+' 次 (<基线60%，占比>25%)');
  const maxZeds=Math.max(...telemetry.map(t=>t.zeds||0));
  if(maxZeds>26)findings.push('同屏 Zed 过多 peak='+maxZeds);
  const maxChunks=Math.max(...telemetry.map(t=>t.dest?t.dest.chunks:0));
  /* chips are one InstancedMesh / one draw call now: a near-full pool alone is
     no longer a frame-rate hazard, so only flag it when fps actually regressed */
  if(maxChunks>=180&&(avg(fps)<baseline*.65||lowFps>fps.length*.25))
    findings.push('碎屑密集且帧率下降 peak='+maxChunks);
  const maxLimbs=Math.max(...telemetry.map(t=>t.dest?t.dest.limbs:0));
  if(maxLimbs>20)findings.push('脱落肢体堆积 peak='+maxLimbs);
  const deaths=telemetry.filter(t=>t.mode==='end').length;
  /* one death-and-restart is a normal horde-shooter outcome for a scripted
     player that cannot aim; only repeated deaths signal a feel problem */
  if(deaths>=2)findings.push('试玩中反复阵亡 '+deaths+' 次采样');
  const noProgress=telemetry.length>4&&
    new Set(telemetry.slice(-4).map(t=>t.wave)).size===1&&
    telemetry.slice(-4).every(t=>t.queue===0&&t.zeds>0);
  if(noProgress)findings.push('波次疑似停滞（队列空但 Zed 未清）');
  if(telemetry.every(t=>t.lockFailed))findings.push('pointer lock 始终失败，只能走降级视角');
  /* a saturated damage veil hides the zeds you are fighting: count how many
     review beats the player spent behind a near-opaque red screen */
  const drowned=telemetry.filter(t=>t.postDmg>.45||t.flashOp>.7).length;
  if(drowned>=1)findings.push('受伤红晕糊屏 '+drowned+' 次采样');
  /* a sustained mid-strength veil is worse than one bright flash: several
     review beats behind >.22 alpha means the player could not see the zeds
     that were hitting them, even though the old "drowned" guard stayed quiet */
  const veil=telemetry.filter(t=>t.mode==='playing'&&(t.flashOp>.22||t.dmgFlash>.34)).length;
  if(veil>=3)findings.push('连续受击红晕持续糊屏 '+veil+' 次采样');
  /* a zed at the contact gap is an opaque wall over the crosshair unless the
     near-camera fade is active; repeated sightings mean the view is blocked */
  const blocked=telemetry.filter(t=>t.faceNear>0&&!t.faceFade).length;
  if(blocked>=3)findings.push('贴脸 Zed 糊屏未淡出 '+blocked+' 次采样');
  /* a fade that is technically active but too shallow still lays a red plate
     over the crosshair: overlapping translucent body panels stack their alpha.
     At the contact gap the closest zed must reach ~0 and skip its draw. */
  const shallow=telemetry.filter(t=>t.faceNear>0&&t.fadeMin>.08).length;
  if(shallow>=2)findings.push('贴脸 Zed 淡出过浅 '+shallow+' 次采样');
  const ghosted=telemetry.filter(t=>t.faceNear>0&&t.fadeMin<=.10&&!t.faceHidden).length;
  if(ghosted>=2)findings.push('贴脸 Zed 全透明仍参与渲染 '+ghosted+' 次采样');
  const corpse=telemetry.filter(t=>t.mode==='playing'&&t.corpsePlate>0).length;
  if(corpse>=2)findings.push('贴脸尸体不透明糊屏 '+corpse+' 次采样');
  /* after a pause/resume the mouse must still be locked, otherwise the cursor
     stalls at the screen edge and real mouse look is gone */
  const noLock=telemetry.filter(t=>t.mode==='playing'&&!t.locked&&t.lockFailed).length;
  if(noLock>=2)findings.push('鼠标锁定丢失 '+noLock+' 次采样');
  /* a squadmate parked on the aim line hides the zed under the crosshair */
  const alliesBlock=telemetry.filter(t=>t.mode==='playing'&&t.aimBlock>0).length;
  if(alliesBlock>=3)findings.push('队友挡准星 '+alliesBlock+' 次采样');
  /* an opaque squadmate against the lens hides zeds on that flank */
  const allyVeil=telemetry.filter(t=>t.mode==='playing'&&t.allyPlate>0).length;
  if(allyVeil>=2)findings.push('近镜队友不透明糊屏 '+allyVeil+' 次采样');
  /* opaque flank mates in the near view cone hide the zeds on both edges */
  const allyEdge=telemetry.filter(t=>t.mode==='playing'&&t.allyEdge>0).length;
  if(allyEdge>=2)findings.push('侧翼队友不透明挡视野 '+allyEdge+' 次采样');
  /* a container / barrel pressed against the camera must fade, otherwise its
     texture replaces the whole battlefield */
  const propBlock=telemetry.filter(t=>t.mode==='playing'&&t.occBlock>0).length;
  if(propBlock>=2)findings.push('近镜道具挡视野 '+propBlock+' 次采样');
  const sideBlock=telemetry.filter(t=>t.mode==='playing'&&t.occSide>0).length;
  if(sideBlock>=2)findings.push('侧向贴脸道具挡视野 '+sideBlock+' 次采样');
  /* a melee blade held upright just right of the crosshair hides the zed the
     player is aiming at; the view weapon must stay in the lower-right corner */
  const vmAim=telemetry.filter(t=>t.mode==='playing'&&
    (t.wpn==='knife'||t.wpn==='katana')&&t.viewAim>.08).length;
  if(vmAim>=2)findings.push('近战视图模型挡住准星区域 '+vmAim+' 次采样');
  /* viewKick only ever comes from taking a hit: a single hit is .65, so any
     reading above 1 means a swarm stacked the 41Hz camera wobble, FOV pulse
     and radial blur on top of each other while the player tried to aim */
  const kicked=telemetry.filter(t=>t.viewKick>1||t.shake>1.2).length;
  if(kicked>=2)findings.push('连续受击镜头冲击叠加 '+kicked+' 次采样');
  /* a voxel chip that drifts close to the eye becomes a big opaque plate that
     hides the zed under the crosshair; the angular cap must keep every chip
     small, not only the <1.5m ones the old near-camera shrink handled */
  const chipPlate=telemetry.filter(t=>t.mode==='playing'&&t.chipAng>.07).length;
  if(chipPlate>=2)findings.push('近镜碎屑贴镜头大块 '+chipPlate+' 次采样');
  /* a burst sheds a dozen cubes at 1.5-3.5m: individually small, together a
     wall over a third of the screen for the rest of their 2-4s lifetime */
  const chipVeil=telemetry.filter(t=>t.mode==='playing'&&t.chipVeil>=3).length;
  if(chipVeil>=2)findings.push('近镜碎屑群挡视野 '+chipVeil+' 次采样');
  const limbPlate=telemetry.filter(t=>t.mode==='playing'&&t.limbAng>.85).length;
  if(limbPlate>=1)findings.push('近镜脱落肢体贴镜头大板 '+limbPlate+' 次采样');
  /* metre-long blades held by a zed 2-3 m out still cross the lens */
  const bladePlate=telemetry.filter(t=>t.mode==='playing'&&t.bladePlate>0).length;
  if(bladePlate>=2)findings.push('近镜 Zed 长刀糊屏 '+bladePlate+' 次采样');
  /* Zed-Time must make zeds EASIER to pick out, not flatten their red bodies
     into the same cold blue-grey as the arena (measured on the real frame).
     Compare with the run's own normal-view warmth: how many zeds happen to be
     on screen varies a lot between beats, so an absolute fraction is noisy. */
  const warmRef=telemetry.filter(t=>t.mode==='playing'&&t.zt&&!(t.zt.active>0)&&
    t.warmFrac>=0).map(t=>t.warmFrac).sort((a,b)=>a-b);
  const warmBase=warmRef.length?warmRef[Math.floor(warmRef.length/2)]:.03;
  const warmFloor=Math.max(.0015,warmBase*.10);
  const ztWash=telemetry.filter(t=>t.mode==='playing'&&t.zt&&t.zt.active>0&&
    t.zeds>=4&&t.warmFrac>=0&&t.warmFrac<warmFloor).length;
  if(ztWash>=1)findings.push('Zed-Time 敌人暖色辨识度丢失 '+ztWash+' 次采样');
  const report={url:URL,seconds:SECONDS,elapsed:elapsed,frames:frame,
    started:started,errors:errors,fps:{samples:fps.length,avg:avg(fps),min:Math.min(...fps,999),low:lowFps,baseline:baseline},
    peaks:{zeds:maxZeds,chunks:maxChunks,limbs:maxLimbs},
    findings:findings,telemetry:telemetry,out:OUT};
  fs.writeFileSync(REPORT,JSON.stringify(report,null,2));
  console.log('KBM_DONE',JSON.stringify({elapsed:elapsed,frames:frame,errors:errors.length,
    fps:report.fps,peaks:report.peaks,findings:findings,report:REPORT}));
  ws.close();
}
main().catch(e=>{console.error('KBM_FATAL',e.message);process.exit(1);});
