'use strict';
const $ = s => document.getElementById(s);
const stage=$('stage'),canvas=$('canvas'),ctx=canvas.getContext('2d'),video=$('video');
const scales={major:[0,2,4,5,7,9,11,12],pentatonic:[0,2,4,7,9,12],minor:[0,2,3,5,7,8,10,12],chromatic:[0,1,2,3,4,5,6,7,8,9,10,11,12]};
const names=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
let W=0,H=0,DPR=1,ac=null,master=null,compressor=null,muted=false,sustain=null,currentNote=null,lastSound=0,stageMode='idle',active=null,facing='user',scriptPromise=null,touchPoint=null,lastTouchMidi=null,lastDraw=null;
let states={},prevTwo=false,lockedMidi=null,lockedEnds=null,soloWas=false,soloMidi=null,flash=null,lastFrame=0,frameRate=0;
const connections=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[0,17],[17,18],[18,19],[19,20]];
function midiAt(t){const key=$('scale').value,a=scales[key],root=12*(Number($('octave').value)+1)+(key==='minor'?9:0);return root+a[Math.round(clamp(t,0,1)*(a.length-1))]}
function noteName(m){return names[((m%12)+12)%12]+(Math.floor(m/12)-1)}
function hz(m){return 440*Math.pow(2,(m-69)/12)}
function setStatus(s,type=''){ $('status').textContent=s;$('statusDot').className='dot'+(type?' '+type:'') }
function setInfo(gesture,detail){$('gesture').textContent=gesture;$('distance').textContent=detail}
function showError(msg){$('error').textContent=msg;$('error').hidden=!msg}
function showNote(m,played=false){
 currentNote=m;$('note').textContent=m==null?'—':noteName(m);$('freq').textContent=m==null?'Ready to play':hz(m).toFixed(1)+' Hz';
 for(const key of $('keys').children)key.classList.toggle('active',m!=null&&Number(key.dataset.midi)===m);
 if(played){lastSound=performance.now();}
}
function ensureAudio(){
 if(!ac){const C=window.AudioContext||window.webkitAudioContext;if(!C)throw Error('This browser does not support Web Audio.');ac=new C();master=ac.createGain();compressor=ac.createDynamicsCompressor();compressor.threshold.value=-14;compressor.knee.value=14;compressor.ratio.value=6;master.connect(compressor).connect(ac.destination);updateVolume()}
 if(ac.state==='suspended'||ac.state==='interrupted')return ac.resume();
 return Promise.resolve();
}
function updateVolume(){
 const v=Number($('volume').value);$('volValue').textContent=v+'%';if(master)master.gain.setTargetAtTime(muted?0:Math.pow(v/100,1.6)*.62,ac.currentTime,.025)
}
function oscillators(m,hold=false){
 if(!ac||!master||muted)return null;
 const now=ac.currentTime,type=$('sound').value,base=hz(m);
 const config=type==='string'?[[1,'triangle',.48],[2,'sine',.17],[3,'sine',.09],[5,'sine',.035]]:type==='bell'?[[1,'sine',.5],[2.76,'sine',.16],[5.4,'sine',.065]]:type==='bass'?[[.5,'triangle',.55],[1,'sine',.18],[1.5,'sine',.045]]:[[1,'sine',.54],[2,'sine',.09]];
 const out=ac.createGain();out.gain.setValueAtTime(.001,now);out.gain.exponentialRampToValueAtTime(hold?.7:1,now+.012);out.connect(master);
 const voices=config.map(([ratio,w,g])=>{let o=ac.createOscillator(),v=ac.createGain();o.type=w;o.frequency.value=base*ratio;v.gain.value=g;o.connect(v).connect(out);o.start(now);return {o,v,ratio}});
 if(!hold){
   const decay=type==='bell'?1.55:type==='string'?.85:type==='bass'?.48:.72;
   out.gain.exponentialRampToValueAtTime(.001,now+decay);
   voices.forEach(({o})=>o.stop(now+decay+.04));voices[0].o.onended=()=>{out.disconnect();voices.forEach(({o,v})=>{o.disconnect();v.disconnect()})}
 }
 return {out,voices,m};
}
function play(m){
 if(m==null)return;
 showNote(m,true);
 if(!ac||ac.state!=='running'||muted)return;
 oscillators(m);
}
function releaseSustain(){
 if(!sustain||!ac)return;const voice=sustain;sustain=null;const now=ac.currentTime;
 voice.out.gain.cancelScheduledValues(now);voice.out.gain.setTargetAtTime(.001,now,.025);
 voice.voices.forEach(({o})=>{try{o.stop(now+.18)}catch{}});voice.voices[0].o.onended=()=>{voice.out.disconnect();voice.voices.forEach(({o,v})=>{o.disconnect();v.disconnect()})}
}
function holdNote(m){
 if(m==null||muted||!ac||ac.state!=='running'){releaseSustain();return;}
 if(!sustain){sustain=oscillators(m,true);showNote(m,true);return;}
 if(sustain.m!==m){sustain.m=m;sustain.voices.forEach(({o,ratio})=>o.frequency.setTargetAtTime(hz(m)*ratio,ac.currentTime,.035));showNote(m,true)}
}
function resetGesture(){states={};prevTwo=false;lockedMidi=null;lockedEnds=null;soloWas=false;soloMidi=null;flash=null;releaseSustain()}
function refreshKeys(){
 const keys=$('keys');keys.replaceChildren();const list=scales[$('scale').value];
 list.forEach((_,i)=>{let m=midiAt(i/(list.length-1));let b=document.createElement('button');b.type='button';b.dataset.midi=m;b.textContent=noteName(m);b.setAttribute('aria-label','Play '+noteName(m));b.addEventListener('pointerdown',e=>{e.preventDefault();ensureAudio().then(()=>play(m)).catch(e=>showError(e.message));});b.addEventListener('click',e=>{if(e.detail===0)ensureAudio().then(()=>play(m)).catch(e=>showError(e.message));});keys.append(b)});
 showNote(currentNote);
}
function resize(){
 const r=stage.getBoundingClientRect();DPR=Math.min(2,devicePixelRatio||1);W=r.width;H=r.height;canvas.width=Math.round(W*DPR);canvas.height=Math.round(H*DPR);ctx.setTransform(DPR,0,0,DPR,0,0);if(stageMode==='camera'&&lastDraw)drawCamera(lastDraw.result,lastDraw.hands,lastDraw.ends,lastDraw.m);if(stageMode==='touch')drawTouch()
}
new ResizeObserver(resize).observe(stage);
function screenTransform(){
 let vw=video.videoWidth||640,vh=video.videoHeight||480;
 // Contain the entire camera frame so that the gesture endpoints never disappear beyond the edges.
 const s=Math.min(W/vw,H/vh),dw=vw*s,dh=vh*s;
 return {x:(W-dw)/2,y:(H-dh)/2,w:dw,h:dh,mirror:facing==='user',aspect:vw/vh}
}
function point(landmark,tr){return {x:tr.x+(tr.mirror?1-landmark.x:landmark.x)*tr.w,y:tr.y+landmark.y*tr.h}}
function normDist(a,b){const aspect=(video.videoWidth||640)/(video.videoHeight||480);return Math.hypot((a.x-b.x)*aspect,a.y-b.y)}
function dot(p,color,r=3){ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);ctx.fillStyle=color;ctx.fill()}
function paintString(a,b,m,hot=false,energy=1){
 if(!a||!b)return;
 const dx=b.x-a.x,dy=b.y-a.y,len=Math.max(1,Math.hypot(dx,dy));let age=flash?performance.now()-flash.at:500;
 const amp=hot?Math.max(1,14*Math.exp(-age/180))*energy:0;
 const color=hot?'#ffffff':'#eeb7ff';
 ctx.save();ctx.lineCap='round';ctx.shadowBlur=hot?23:14;ctx.shadowColor='#ff5df2';ctx.strokeStyle='#ed74ff';ctx.lineWidth=hot?6:4;ctx.beginPath();ctx.moveTo(a.x,a.y);
 for(let i=1;i<=42;i++){const t=i/42,wave=amp*Math.sin(t*Math.PI*5+age*.036)*Math.sin(t*Math.PI);ctx.lineTo(a.x+dx*t-dy/len*wave,a.y+dy*t+dx/len*wave)}ctx.stroke();ctx.shadowBlur=8;ctx.lineWidth=1.7;ctx.strokeStyle=color;ctx.stroke();ctx.shadowBlur=12;ctx.shadowColor='#7bffd0';dot(a,'#eafff8',5);dot(b,'#eafff8',5);ctx.restore();
 if(m!=null){const x=(a.x+b.x)/2,y=(a.y+b.y)/2-23;ctx.font='700 14px system-ui';const t=noteName(m),tw=ctx.measureText(t).width;ctx.fillStyle='#080b18df';ctx.beginPath();ctx.roundRect(x-tw/2-10,y-11,tw+20,25,7);ctx.fill();ctx.fillStyle='#f6d9ff';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(t,x,y+1)}
}
function drawCamera(result,hands,ends,m){
 if(!W||!H)return;
 const tr=screenTransform();ctx.clearRect(0,0,W,H);ctx.fillStyle='#080e19';ctx.fillRect(0,0,W,H);
 if(video.readyState>=2){ctx.save();if(tr.mirror){ctx.translate(W,0);ctx.scale(-1,1)}ctx.drawImage(video,tr.x,tr.y,tr.w,tr.h);ctx.restore();ctx.fillStyle='#00000020';ctx.fillRect(tr.x,tr.y,tr.w,tr.h)}
 hands.forEach(hand=>{
   const pts=hand.lm.map(p=>point(p,tr));ctx.save();ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle=hand.pinch?'#7bffd0':'#f773ff';ctx.lineWidth=2;ctx.shadowColor=ctx.strokeStyle;ctx.shadowBlur=5;ctx.beginPath();connections.forEach(([i,j])=>{ctx.moveTo(pts[i].x,pts[i].y);ctx.lineTo(pts[j].x,pts[j].y)});ctx.stroke();ctx.shadowBlur=3;pts.forEach((p,i)=>dot(p,i===4||i===8?'#f9ff65':'#b9ffe5',i===4||i===8?3.6:2.7));ctx.restore();
   if(hand.pinch){let ep=point(hand.end,tr);ctx.strokeStyle='#7bffd0';ctx.lineWidth=2;ctx.beginPath();ctx.arc(ep.x,ep.y,10,0,Math.PI*2);ctx.stroke()}
 });
 if(ends)paintString(point(ends[0],tr),point(ends[1],tr),m,performance.now()-lastSound<250);
 else if(flash&&performance.now()-flash.at<450)paintString(point(flash.ends[0],tr),point(flash.ends[1],tr),flash.m,true);
}
function handleResults(result,session){
 if(active!==session||stageMode!=='camera')return;
 const now=performance.now();if(lastFrame){const f=1000/(now-lastFrame);frameRate=frameRate?frameRate*.9+f*.1:f;}lastFrame=now; if(Math.floor(now/500)!==Math.floor((now-33)/500))$('fps').textContent=Math.round(frameRate)+' fps · on-device';
 const raw=result.multiHandLandmarks||[],labels=result.multiHandedness||[];
 let hands=raw.map((lm,i)=>{
   const label=labels[i]?.label;const key=label&&labels.filter(h=>h.label===label).length===1?label:'hand'+i;const prior=states[key]||{};
   const size=Math.max(.025,normDist(lm[0],lm[9]),normDist(lm[5],lm[17])*.8);
   const gap=normDist(lm[4],lm[8])/size;
   const pinch=gap<(prior.pinch?.42:.29);const center={x:(lm[4].x+lm[8].x)/2,y:(lm[4].y+lm[8].y)/2};
   const end=prior.end?{x:prior.end.x*.26+center.x*.74,y:prior.end.y*.26+center.y*.74}:center;
   states[key]={pinch,end};return {lm,pinch,end,key};
 }).sort((a,b)=>a.end.x-b.end.x);
 const keysNow=new Set(hands.map(h=>h.key));Object.keys(states).forEach(k=>{if(!keysNow.has(k))delete states[k]});
 $('handsCount').textContent=hands.length+' '+(hands.length===1?'hand':'hands'); const mode=$('mode').value;
 let ends=null,m=null,hint='';
 if(mode==='solo'){
   prevTwo=false;lockedMidi=null;const h=hands[0];
   if(h){m=midiAt(facing==='user'?1-h.end.x:h.end.x);
     if(h.pinch){if(!soloWas||soloMidi!==m){play(m);soloMidi=m;}soloWas=true;ends=[{x:(facing==='user'?1:0),y:h.end.y},h.end];setInfo('Playing','Move hand to tune');hint='Move sideways to play different notes';}
     else{soloWas=false;setInfo('Ready','Pinch to play');showNote(m);hint='Pinch thumb and index finger';}
   }else{soloWas=false;setInfo('Searching','Show one hand');hint='Show one hand to the camera';}
   releaseSustain();
 }else if(hands.length>=2){
   soloWas=false;
   const a=hands[0],b=hands[1],gap=Math.hypot(a.end.x-b.end.x,(a.end.y-b.end.y)*(video.videoHeight||480)/(video.videoWidth||640));
   const t=1-clamp((gap-.12)/.66,0,1);m=midiAt(t);
   const two=a.pinch&&b.pinch;
   if(two){
     ends=[a.end,b.end];lockedEnds=ends;lockedMidi=m;showNote(m);
     setInfo(mode==='hold'?'Sustaining':'String held',Math.round(gap*100)+'% span');hint=mode==='hold'?'Stretch or relax the string to tune':'Release one pinch to pluck';
     if(mode==='hold')holdNote(m);
   }else{
     if(prevTwo&&lockedMidi!=null){if(mode==='pluck'){play(lockedMidi);flash={ends:lockedEnds,m:lockedMidi,at:now}}releaseSustain();}
     setInfo('Ready','Pinch both hands');hint='Pinch thumb + index on both hands';
     if(now-lastSound>350)showNote(m);
   }
   prevTwo=two;
 }else{
   // A missing hand is tracking loss, not an intentional pluck.
   prevTwo=false;lockedMidi=null;lockedEnds=null;releaseSustain();setInfo('Searching',hands.length===1?'Need both hands':'No hands detected');hint=hands.length===1?'Bring your other hand into view':'Show both hands to the camera';
 }
 $('hint').textContent=hint;lastDraw={result,hands,ends,m};drawCamera(result,hands,ends,m);
}
function loadHands(){
 if(window.Hands)return Promise.resolve(); if(scriptPromise)return scriptPromise;
 scriptPromise=new Promise((res,rej)=>{const s=document.createElement('script');s.src='mediapipe/hands.js';let timeout=setTimeout(()=>{s.remove();rej(Error('Hand tracking could not load. Please retry.'));},20000);s.onload=()=>{clearTimeout(timeout);res()};s.onerror=()=>{clearTimeout(timeout);s.remove();rej(Error('Hand tracking could not load. Please retry.'))};document.head.append(s)}).catch(e=>{scriptPromise=null;throw e});return scriptPromise;
}
function clearCamera(){
 const old=active;active=null;
 if(old){old.cancel=true;cancelAnimationFrame(old.raf||0);old.stream?.getTracks().forEach(t=>t.stop());if(old.detector&&!old.busy)old.detector.close().catch(()=>{});}
 video.srcObject=null;lastDraw=null;resetGesture();lastFrame=0;frameRate=0;
}
function idle(){
 clearCamera();stageMode='idle';$('welcome').hidden=false;$('cameraActions').hidden=true;$('hint').hidden=true;$('touchOverlay').hidden=true;
 $('startBtn').disabled=false;$('startBtn').textContent='Enable camera';setStatus('Camera off');$('handsCount').textContent='0 hands';$('fps').textContent='Tracking inactive';showNote(null);setInfo('Idle','No hands detected');ctx.clearRect(0,0,W,H);
}
function errorText(e){
 if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia)return 'Camera requires a secure browser tab. Open this site directly in Chrome or Safari, then try again.';
 if(e.name==='NotAllowedError'||e.name==='PermissionDeniedError'||e.name==='SecurityError')return 'Camera permission was blocked. Allow Camera in this browser’s site permissions, then retry.';
 if(e.name==='NotFoundError'||e.name==='DevicesNotFoundError')return 'No camera was found. Try the touch instrument below.';
 if(e.name==='NotReadableError'||e.name==='TrackStartError')return 'Camera is being used by another app. Close it and retry.';
 return String(e.message||e)+' Try opening the site directly in Chrome or use touch mode.';
}
async function startCamera(){
 if(stageMode==='loading')return;clearCamera();showError('');
 try{ensureAudio().catch(()=>{});}catch{}
 stageMode='loading';$('welcome').hidden=false;$('touchOverlay').hidden=true;$('cameraActions').hidden=true;$('hint').hidden=true;$('startBtn').disabled=true;$('startBtn').textContent='Starting camera…';setStatus('Loading','loading');setInfo('Loading','Starting tracking');
 const session={cancel:false,busy:false,detector:null,stream:null,lastTime:-1};active=session;
 try{
   if(!navigator.mediaDevices?.getUserMedia)throw Error('Camera not available in this browser.');
   const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:facing},width:{ideal:640},height:{ideal:480},frameRate:{ideal:30,max:30}}});
   if(active!==session){stream.getTracks().forEach(t=>t.stop());return;}
   session.stream=stream;video.srcObject=stream;await video.play();if(active!==session)return;$('startBtn').textContent='Loading hand tracking…';
   await loadHands();if(active!==session)return;
   const detector=new window.Hands({locateFile:file=>new URL('mediapipe/'+file,location.href).href});session.detector=detector;
   detector.setOptions({maxNumHands:2,modelComplexity:0,minDetectionConfidence:.58,minTrackingConfidence:.52,selfieMode:false});
   detector.onResults(r=>handleResults(r,session));
   // First frame initializes native model resources before showing camera mode.
   session.busy=true;
   try{await detector.send({image:video})}finally{session.busy=false;if(session.cancel)await detector.close().catch(()=>{})}
   if(active!==session)return;
   stageMode='camera';$('welcome').hidden=true;$('cameraActions').hidden=false;$('hint').hidden=false;$('hint').textContent='Show both hands to the camera';setStatus('Camera live','live');setInfo('Searching','Show both hands');$('fps').textContent='On-device tracking';
   async function loop(){
     if(active!==session||stageMode!=='camera')return;
     if(video.readyState>=2&&video.currentTime!==session.lastTime){
       session.lastTime=video.currentTime;session.busy=true;
       try{await detector.send({image:video})}catch(e){if(active===session){idle();showError(errorText(e));}return;}finally{session.busy=false;if(session.cancel){detector.close().catch(()=>{});}}
     }
     if(active===session)session.raf=requestAnimationFrame(loop);
   }
   session.raf=requestAnimationFrame(loop);
 }catch(e){if(active!==session)return;idle();showError(errorText(e));}
}
function drawTouch(){
 if(!W||!H)return;ctx.clearRect(0,0,W,H);
 const n=scales[$('scale').value].length;ctx.save();
 for(let i=0;i<n;i++){let x=W*(i+.5)/n;ctx.strokeStyle='#39516160';ctx.lineWidth=1;ctx.setLineDash([4,6]);ctx.beginPath();ctx.moveTo(x,65);ctx.lineTo(x,H-55);ctx.stroke();ctx.setLineDash([]);ctx.font='600 11px system-ui';ctx.textAlign='center';ctx.fillStyle='#91b0c3';ctx.fillText(noteName(midiAt(i/(n-1))),x,H-74)}
 ctx.restore();
 if(touchPoint){const a={x:20,y:H*.49},b=touchPoint;paintString(a,b,lastTouchMidi,performance.now()-lastSound<250)}
 else {const a={x:W*.2,y:H*.48},b={x:W*.8,y:H*.48};paintString(a,b,null,false);ctx.font='700 20px system-ui';ctx.fillStyle='#f0f8ff';ctx.textAlign='center';ctx.fillText('Touch & slide',W/2,H*.39);}
}
function startTouch(){
 clearCamera();stageMode='touch';showError('');ensureAudio().catch(()=>{});$('welcome').hidden=true;$('cameraActions').hidden=true;$('hint').hidden=true;$('touchOverlay').hidden=false;$('handsCount').textContent='Touch mode';setStatus('Touch live','live');setInfo('Touch','Slide to change pitch');$('fps').textContent='Camera off';touchPoint=null;lastTouchMidi=null;drawTouch()
}
function touchNote(e){const r=stage.getBoundingClientRect(),x=clamp(e.clientX-r.left,0,W);touchPoint={x,y:clamp(e.clientY-r.top,58,H-55)};const n=scales[$("scale").value].length;let m=midiAt(Math.floor(x/W*n)/(n-1));if(lastTouchMidi!==m){lastTouchMidi=m;play(m)}drawTouch()}
stage.addEventListener('pointerdown',e=>{if(stageMode!=='touch'||e.target.closest('button'))return;stage.setPointerCapture(e.pointerId);lastTouchMidi=null;ensureAudio().then(()=>touchNote(e)).catch(e=>showError(e.message));});
stage.addEventListener('pointermove',e=>{if(stageMode==='touch'&&stage.hasPointerCapture(e.pointerId))touchNote(e)});
function endTouch(e){if(stageMode==='touch'){if(stage.hasPointerCapture(e.pointerId))stage.releasePointerCapture(e.pointerId);touchPoint=null;lastTouchMidi=null;drawTouch();}}
stage.addEventListener('pointerup',endTouch);stage.addEventListener('pointercancel',endTouch);
$('startBtn').onclick=startCamera;$('returnBtn').onclick=startCamera;$('touchBtn').onclick=startTouch;$('stopBtn').onclick=idle;$('switchBtn').onclick=()=>{facing=facing==='user'?'environment':'user';startCamera()};
$('mode').onchange=()=>{resetGesture();setInfo('Ready','Mode changed')};
$('sound').onchange=()=>releaseSustain();$('scale').onchange=$('octave').onchange=()=>{resetGesture();showNote(null);lastTouchMidi=null;refreshKeys();if(stageMode==='touch')drawTouch()};
$('volume').oninput=updateVolume;$('muteBtn').onclick=()=>{muted=!muted;$('muteBtn').textContent=muted?'Muted':'Sound on';$('muteBtn').setAttribute('aria-label',muted?'Unmute sound':'Mute sound');$('muteBtn').classList.toggle('muted',muted);updateVolume();if(muted)releaseSustain();else ensureAudio().catch(()=>{})};
$('helpBtn').onclick=()=>$('helpDialog').showModal();$('closeHelp').onclick=$('okHelp').onclick=()=>$('helpDialog').close();
document.addEventListener('visibilitychange',()=>{if(document.hidden){releaseSustain();if(stageMode==='camera'||stageMode==='loading')idle()}});
window.addEventListener('pagehide',clearCamera);
function animate(){const age=performance.now()-lastSound,amp=sustain?1:Math.max(0,1-age/450);Array.from($('bars').children).forEach((b,i)=>{let level=amp*(.25+.75*Math.abs(Math.sin(performance.now()*.016+i*1.6)));b.style.height=(4+level*36)+'px';b.style.background=amp>0?'#7bffd0':'#658477'});if(stageMode==='touch'&&touchPoint&&age<450)drawTouch();requestAnimationFrame(animate)}
refreshKeys();resize();animate();
