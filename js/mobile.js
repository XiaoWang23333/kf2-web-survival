/* KILLING FLOOR 2 — WEB EDITION / mobile: forced landscape + touch controls
   Loaded after game.js. Does nothing at all on a desktop (no coarse pointer). */
(function(){
'use strict';
var KV=window.KF_VIEW,M=window.KF&&window.KF.mobile;
if(!KV||!KV.touch||!M)return;
var $=function(id){return document.getElementById(id);};
var mc=$('mc'),look=$('mcLook'),stick=$('mcStick'),knob=$('mcStickKnob'),fireBtn=$('mcFire');
var rotateHint=$('mcRotate'),rotateClose=$('mcRotateClose'),rotateReopen=$('mcRotateReopen');
if(!mc||!look||!stick||!knob||!fireBtn)return;

var STICK_R=48,LOOK_GAIN=1.15;
var st={mx:0,my:0,fire:false,ads:false,sprint:false};
var stickId=null,stickX=0,stickY=0;
var lookId=null,lookX=0,lookY=0;
var holdBtns=new Map();           // data-k -> {down:bool}

/* #app is translated then rotated 90deg in portrait. A physical delta (dX,dY)
   maps to a logical (pre-rotation) delta of (dY,-dX). */
function toLogical(dx,dy){
  return KV.isPortrait()?{x:dy,y:-dx}:{x:dx,y:dy};
}
function clamp(v,a,b){return v<a?a:(v>b?b:v);}
function playing(){return M.mode()==='playing';}

function sync(){
  var s=playing()?st:{mx:0,my:0,fire:false,ads:false,sprint:false};
  M.hold(s);
  mc.classList.toggle('hidden',!playing());
}

/* ---------------- virtual stick ---------------- */
stick.addEventListener('pointerdown',function(e){
  if(!playing())return;
  e.preventDefault();
  stickId=e.pointerId;stickX=e.clientX;stickY=e.clientY;
  try{stick.setPointerCapture(e.pointerId);}catch(_){}
});
stick.addEventListener('pointermove',function(e){
  if(e.pointerId!==stickId)return;
  e.preventDefault();
  var l=toLogical(e.clientX-stickX,e.clientY-stickY);
  var len=Math.hypot(l.x,l.y),k=len>STICK_R?STICK_R/len:1;
  var lx=l.x*k,ly=l.y*k;
  knob.style.transform='translate('+lx.toFixed(1)+'px,'+ly.toFixed(1)+'px)';
  st.mx=clamp(lx/STICK_R,-1,1);
  st.my=clamp(-ly/STICK_R,-1,1);
  M.setMove(st.mx,st.my);
});
function endStick(e){
  if(e.pointerId!==stickId)return;
  stickId=null;knob.style.transform='';
  st.mx=0;st.my=0;M.setMove(0,0);
}
stick.addEventListener('pointerup',endStick);
stick.addEventListener('pointercancel',endStick);
stick.addEventListener('lostpointercapture',endStick);

/* ---------------- look / aim drag ---------------- */
look.addEventListener('pointerdown',function(e){
  if(!playing())return;
  e.preventDefault();
  lookId=e.pointerId;lookX=e.clientX;lookY=e.clientY;
  try{look.setPointerCapture(e.pointerId);}catch(_){}
});
look.addEventListener('pointermove',function(e){
  if(e.pointerId!==lookId)return;
  e.preventDefault();
  var l=toLogical(e.clientX-lookX,e.clientY-lookY);
  lookX=e.clientX;lookY=e.clientY;
  if(l.x||l.y)M.look(l.x*LOOK_GAIN,l.y*LOOK_GAIN);
});
function endLook(e){if(e.pointerId===lookId)lookId=null;}
look.addEventListener('pointerup',endLook);
look.addEventListener('pointercancel',endLook);
look.addEventListener('lostpointercapture',endLook);

/* ---------------- fire button ---------------- */
function setFire(on){
  st.fire=on;fireBtn.classList.toggle('on',on);M.setFire(on);
}
fireBtn.addEventListener('pointerdown',function(e){
  if(!playing())return;
  e.preventDefault();
  try{fireBtn.setPointerCapture(e.pointerId);}catch(_){}
  setFire(true);
});
function endFire(e){e.preventDefault();setFire(false);}
fireBtn.addEventListener('pointerup',endFire);
fireBtn.addEventListener('pointercancel',endFire);
fireBtn.addEventListener('lostpointercapture',endFire);

/* ---------------- action buttons ---------------- */
var TOGGLE_HOLD={Sprint:1,ADS:1};
var SHORT_KEYS={KeyR:1,KeyQ:1,KeyG:1,KeyF:1,KeyE:1,Space:1,Escape:1};
Array.prototype.forEach.call(document.querySelectorAll('#mc .mb'),function(btn){
  var k=btn.getAttribute('data-k');
  var shortTimer=0;
  function down(e){
    e.preventDefault();e.stopPropagation();
    try{btn.setPointerCapture(e.pointerId);}catch(_){}
    btn.classList.add('on');
    if(k==='Sprint'){st.sprint=true;M.setSprint(true);}
    else if(k==='ADS'){st.ads=true;M.setAds(true);}
    else if(k==='WpnPrev'){M.cycleWeapon(-1);}
    else if(k==='WpnNext'){M.cycleWeapon(1);}
    else if(SHORT_KEYS[k]){
      M.key(k,true);
      /* Space / E need to be held for at least one frame (jump, revive) */
      clearTimeout(shortTimer);
      shortTimer=setTimeout(function(){M.key(k,false);btn.classList.remove('on');},130);
    }
  }
  function up(e){
    if(e)e.preventDefault();
    clearTimeout(shortTimer);
    btn.classList.remove('on');
    if(k==='Sprint'){st.sprint=false;M.setSprint(false);}
    else if(k==='ADS'){st.ads=false;M.setAds(false);}
    else if(SHORT_KEYS[k])M.key(k,false);
  }
  btn.addEventListener('pointerdown',down);
  btn.addEventListener('pointerup',up);
  btn.addEventListener('pointercancel',up);
  btn.addEventListener('lostpointercapture',up);
  holdBtns.set(k,{up:up});
});

/* ---------------- browser-level rotate hint ---------------- */
if(rotateClose){
  rotateClose.addEventListener('click',function(e){
    e.preventDefault();document.documentElement.classList.add('portrait-dismissed');
  });
}
if(rotateReopen){
  rotateReopen.addEventListener('click',function(e){
    e.preventDefault();document.documentElement.classList.remove('portrait-dismissed');
  });
}
/* best-effort real landscape lock: works on Android Chrome after a user
   gesture + fullscreen; iOS Safari silently ignores it and we keep the
   CSS-rotated landscape frame instead. */
function tryLockLandscape(){
  if(KV.forced)return;
  try{
    var p=document.documentElement.requestFullscreen&&
      !document.fullscreenElement&&document.documentElement.requestFullscreen();
    var lock=function(){
      try{
        var so=window.screen&&screen.orientation;
        if(so&&so.lock){var q=so.lock('landscape');if(q&&q.catch)q.catch(function(){});}
      }catch(_){}
    };
    if(p&&p.then)p.then(lock).catch(lock);else lock();
  }catch(_){}
}
['btnStart','btnRestart','btnResume'].forEach(function(id){
  var b=$(id);
  if(b)b.addEventListener('click',tryLockLandscape);
});
/* stop the long-press context menu over the whole touch layer */
mc.addEventListener('contextmenu',function(e){e.preventDefault();});

/* ---------------- state hygiene ---------------- */
function resetAll(){
  st.mx=0;st.my=0;st.fire=false;st.ads=false;st.sprint=false;
  stickId=null;lookId=null;knob.style.transform='';
  fireBtn.classList.remove('on');
  Array.prototype.forEach.call(document.querySelectorAll('#mc .mb.on'),function(b){
    b.classList.remove('on');
  });
  M.setMove(0,0);M.setFire(false);M.setAds(false);M.setSprint(false);
  M.hold({mx:0,my:0,fire:false,ads:false,sprint:false});
}
window.addEventListener('blur',resetAll);
document.addEventListener('visibilitychange',function(){if(document.hidden)resetAll();});

/* one sync per frame: authoritative touch state survives clearInput() on
   wave clear / trader / pause without leaving a stuck trigger */
var lastMode='';
function tick(){
  var m=M.mode();
  if(m!==lastMode){lastMode=m;if(m!=='playing')resetAll();}
  sync();
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

/* hooks for automated checks */
window.KF.mobileDebug=function(){
  return {state:Object.assign({},st),portrait:KV.isPortrait(),forced:KV.forced,
    rotated:document.documentElement.classList.contains('force-landscape'),
    mcHidden:mc.classList.contains('hidden'),
    stickId:stickId,lookId:lookId,
    stickTransform:knob.style.transform,
    gateVisible:getComputedStyle(rotateHint).display!=='none',
    gateDismissed:document.documentElement.classList.contains('portrait-dismissed'),
    buttons:document.querySelectorAll('#mc .mb').length};
};
window.KF.mobileReset=resetAll;
})();
