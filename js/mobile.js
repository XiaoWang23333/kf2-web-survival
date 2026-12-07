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

var STICK_R=48,LOOK_GAIN=1.15,FIRE_AIM_GAIN=.95;
var st={mx:0,my:0,fire:false,ads:false,sprint:false};
var stickId=null,stickX=0,stickY=0;
var aims=new Map();               // pointerId -> {x,y,gain}; several fingers at once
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

/* ---------------- right-hand aim: PUBG-style multi-touch ----------------
   Any drag on the right half aims, INCLUDING a drag that begins on FIRE, so
   one finger can hold fire and steer the view at the same time (recoil /
   tracking). Every aim pointer is tracked independently, so left stick +
   right aim + fire (or a second firing finger) all work simultaneously.
   Listening on #mc in the CAPTURE phase means buttons keep their own tap
   handlers without ever swallowing the aim drag. */
function aimStart(e){
  if(!playing())return;
  var t=e.target;
  if(t===stick||stick.contains(t))return;             /* left thumb owns the stick */
  if(t&&t.closest&&t.closest('.mb'))return;           /* action buttons are taps */
  if(t!==look&&t!==fireBtn)return;                    /* right-hand surface only */
  e.preventDefault();
  aims.set(e.pointerId,{x:e.clientX,y:e.clientY,
    gain:t===fireBtn?FIRE_AIM_GAIN:LOOK_GAIN});
  try{t.setPointerCapture(e.pointerId);}catch(_){}
}
function aimMove(e){
  var a=aims.get(e.pointerId);if(!a)return;
  e.preventDefault();
  var l=toLogical(e.clientX-a.x,e.clientY-a.y);
  a.x=e.clientX;a.y=e.clientY;
  if(l.x||l.y)M.look(l.x*a.gain,l.y*a.gain);
}
function aimEnd(e){aims.delete(e.pointerId);}
mc.addEventListener('pointerdown',aimStart,true);
mc.addEventListener('pointermove',aimMove,true);
['pointerup','pointercancel','lostpointercapture'].forEach(function(t){
  mc.addEventListener(t,aimEnd,true);
});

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
  stickId=null;aims.clear();knob.style.transform='';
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
    stickId:stickId,lookId:aims.size?Array.from(aims.keys())[0]:null,
    aimPointers:aims.size,
    stickTransform:knob.style.transform,
    gateVisible:getComputedStyle(rotateHint).display!=='none',
    gateDismissed:document.documentElement.classList.contains('portrait-dismissed'),
    buttons:document.querySelectorAll('#mc .mb').length};
};
window.KF.mobileReset=resetAll;
})();
