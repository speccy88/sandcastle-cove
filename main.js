import { World, Camera, sample, clamp, dist, radius, idAt, objectHeight, baseAt } from './world.js'
import { OceanGPU } from './gpu.js'
import { Sound } from './audio.js'
import { icon } from './icons.js'
import {$,setupUI,brushTools,extras,dock,goals,glyph,tile,names,popup,chooseBeach,waveSelect} from './ui.js'
const {min,max,sin,cos,hypot,abs,PI}=Math
const camera=new Camera(),sound=new Sound(),key='sandcastle-cove-v1'
let canvas=$('#view'),world,renderer,webgpu=false
const prev=[],next=[]
let practice=null,storm=null,lastBuild=null,saveTime=0
const strengths=[1,1.07,1.16,1.26]
let tool='dig',tilt=0,brush=1,paused=false,muted=false,night=false,waves=1,stars=new Set(),shells=0
let active=null,hover=null,multi=null,keys=new Set(),fingers=new Map()
let dirty=true,lastEdit=0,lastDraw=0,sim=0,clock=0,autosave,switched=false,canSave=true
const click=()=>sound.play('click')
const isBrush=()=>brushTools.includes(tool),isSpan=()=>tool==='wall'||tool==='bridge'
function heads(){
  $('#score').innerHTML=icon('star')+stars.size+'<i class="sep"></i>'+icon('shell')+shells
  $('#map').innerHTML=glyph('island')+(practice?'Practice':world.config.layout)+glyph('down')
  weatherStatus()
  $('#undo').disabled=!prev.length;$('#redo').disabled=!next.length
  $('#day').innerHTML=glyph(night?'night':'day');$('#day').setAttribute('aria-label',night?'Switch to day':'Switch to night')
  $('#pause').innerHTML=glyph(paused?'play':'pause');$('#pause').setAttribute('aria-label',paused?'Resume waves':'Pause waves')
  dirty=true
}
function award(name){
  if(stars.has(name))return
  stars.add(name)
  sound.play('star');heads();save()
}
function save(now=false){
  clearTimeout(autosave)
  if(practice||storm)return
  if(!now){autosave=setTimeout(()=>save(true),550);return}
  saveTime=world.time
  try{
    const bytes=new Uint8Array(world.rested().buffer)
    let b=''
    for(let i=0;i<bytes.length;i+=16384)b+=String.fromCharCode(...bytes.subarray(i,i+16384))
    localStorage.setItem(key,JSON.stringify({h:btoa(b),config:world.config,objects:world.objects,erosion:world.erosion,waves,stars:Array.from(stars),shells,night,muted}))
    canSave=true
  }catch{canSave=false}
}
function read(){
  try{
    const data=JSON.parse(localStorage.getItem(key))
    if(!data)return
    const h=new Float32Array(Uint8Array.from(atob(data.h),s=>s.charCodeAt(0)).buffer)
    if(h.length!==world.h.length||!h.every(Number.isFinite))return
    world.restore({...data,h});world.erosion=data.erosion!==false
    waves=data.waves;stars=new Set(data.stars);shells=data.shells;night=data.night;muted=data.muted;sound.mute(muted)
  }catch{world=new World()}
}
const snapshot=()=>({...world.snapshot(),waves,shells,stars:[...stars]})
function commit(s){
  prev.push(s);if(prev.length>30)prev.shift()
  next.length=0;lastBuild=snapshot();heads();save()
}
function history(redo=false){
  if(storm){showStorm();return}
  const a=redo?next:prev,b=redo?prev:next
  if(!a.length||active)return
  const s=a.pop();b.push(snapshot())
  if(s.config.seed!==world.config.seed||s.config.layout!==world.config.layout)camera.reset()
  world.restore(s);waves=s.waves;shells=s.shells;stars=new Set(s.stars);sound.play('undo')
  hover=null;lastBuild=snapshot();heads();save()
}
function togglePause(value=!paused){
  paused=value;sound.pause(paused);heads()
}
function toggleDay(){
  night=!night;heads();save()
  if(night&&world.objects.some(o=>o.kind==='torch'&&o.placed))award('torch')
}
function wave(){
  if(paused)togglePause(false)
  if(storm){showStorm();return}
  if(!world.ocean.surge())return
  if(world.erosion){commit(snapshot());lastBuild=null}
  sound.play('wave')
}
function weatherStatus(){
  const el=$('#conditions')
  el.hidden=!storm&&!practice
  $('#storm').classList.toggle('running',!!storm)
  if(el.hidden)return
  const status=storm?'Wave '+Math.max(1,storm.sent)+' of 4 · '+standing()+' / '+storm.towers.size+' standing':'Practice · Storm test'
  if(status!==el.dataset.label){
    el.dataset.label=status
    el.innerHTML=glyph('storm')+status
  }
}
function standing(){
  // Cancelled gestures restore shallow copies, retaining each original footing.
  return world.objects.reduce((n,o)=>n+Number(o.kind==='tower'&&storm.towers.has(o.foot)),0)
}
function feedback(){
  if(!storm&&lastBuild){
    prev.push(lastBuild);if(prev.length>30)prev.shift()
    lastBuild=null;next.length=0
  }
  sound.play('collapse')
  heads();save()
}
function restoreBeach(s){
  world.restore(s);waves=s.waves;stars=new Set(s.stars);shells=s.shells
  lastBuild=snapshot();sim=0;saveTime=world.time;hover=null;dirty=true
}
function sceneState(){
  const {x,z,pitch,yaw,zoom}=camera
  return {beach:snapshot(),past:prev.slice(),future:next.slice(),erosion:world.erosion,paused,camera:{x,z,pitch,yaw,zoom}}
}
function returnTo(s){
  restoreBeach(s.beach);world.erosion=s.erosion
  prev.splice(0,prev.length,...s.past);next.splice(0,next.length,...s.future)
  paused=s.paused;sound.pause(paused);Object.assign(camera,s.camera);camera.update()
  heads();select('dig',false);save()
}
function practiceBeach(){
  $('#modal').close()
  if(!practice){save(true);practice=sceneState()}
  prev.length=next.length=0;stars.clear();shells=0
  world.generate({layout:'Beach',seed:7241,starter:false,sand:0})
  world.objects.push({kind:'tower',x:4.25,z:0,scale:1,yaw:0,placed:true},
    {kind:'decor',x:-.6,z:-2.2,scale:1,yaw:-.4},
    {kind:'boat',x:10,z:-3,scale:1,yaw:-.72},
    {kind:'crab',x:2.5,z:3.5,scale:1,yaw:.2})
  world.rebuild(true);world.ocean.reset()
  world.erosion=true;waves=0;paused=false;sound.pause(false)
  camera.reset();camera.x=4.6;camera.zoom=1.55;camera.update()
  sim=0;lastBuild=snapshot();heads();select('raise',false)
}
function leavePractice(){
  $('#modal').close()
  const saved=practice;practice=null;returnTo(saved)
}
function beginStorm(){
  $('#modal').close()
  save(true)
  const towers=new Set(world.objects.filter(o=>o.kind==='tower').map(o=>o.foot))
  storm={start:sceneState(),towers,sent:0,next:world.time}
  if(practice&&waves===0){
    world.bed.time=0
    world.bed.force.fill(0)
  }
  paused=false;sound.pause(false);world.erosion=true
  heads()
}
function finishStorm(restore){
  $('#modal').close()
  const {start}=storm;storm=null
  if(restore){returnTo(start);return}
  world.erosion=start.erosion
  if(!world.erosion){world.bed.settle();world.ground()}
  prev.splice(0,prev.length,...start.past)
  commit(start.beach)
}
function stormStep(){
  if(!storm)return
  if(storm.sent<strengths.length&&world.time+1e-7>=storm.next&&world.ocean.surge(strengths[storm.sent])){
    storm.sent++;storm.next=world.time+(storm.sent===strengths.length?9:5)
    sound.play('wave');weatherStatus()
  }
}
function showStorm(){
  const n=storm?storm.towers.size:world.objects.filter(o=>o.kind==='tower').length
  const closed=storm&&storm.sent===strengths.length&&world.time>=storm.next
  const count=storm?standing():n
  const top=storm?(n===1?(count?'The tower is still standing':'The tower fell'):count+' of '+n+' towers standing'):n+' tower'+(n===1?'':'s')+' on this beach'
  const hint=storm?(closed?'The fourth wave has passed.':'Wave '+Math.max(1,storm.sent)+' of 4. The test is paused.'):'Four waves increase in strength over 24 seconds.'
  const summary='<div class="stormSummary">'+icon('tower')+'<span><b>'+top+'</b><small>'+hint+'</small></span></div>'
  if(storm){
    storm.results=closed
    const result=closed?(count===n?'Check for cracks and use Raise to repair any damage before the next storm.':'Washed-out foundations can tip a tower. Try a wider ridge or a second line of defense.'):(count?'Use Raise to reinforce the foundations or repair a low spot in your ridge.':'You can restore the beach and try another defense.')
    popup(closed?'Storm results':'Storm test',summary+'<p>'+result+'</p><div class="stormButtons"><button id="continueStorm" class="primary">'+(closed?'Keep changes':'Resume test')+'</button><button id="restoreStorm" class="secondary">Restore before storm</button></div>')
    $('#continueStorm').onclick=()=>{
      if(closed)finishStorm(false)
      else{if(paused)togglePause(false);$('#modal').close()}
    }
    $('#restoreStorm').onclick=()=>finishStorm(true)
    if(closed)$('#close').onclick=()=>finishStorm(false)
    return
  }
  const build=n?'Protect the foundations with a wide ridge of sand. Watch for cracks and patch weak spots with Raise.':'Place a tower near the water or try the practice beach.'
  const desc=(world.erosion?'':'The test turns on erosion temporarily. ')+(practice?'Practice is separate from your saved beach.':'You can restore your build after the test. Practice leaves your saved beach unchanged.')
  popup('Storm test',summary+'<p>'+build+'</p><div class="stormButtons">'+(n?'<button class="primary" id="startStorm">'+glyph('storm')+' Start storm</button>':'')+'<button id="practiceBeach" class="secondary">'+(practice?'Reset practice':'Practice beach')+'</button>'+(practice?'<button id="leave" class="subtle">Return to my beach</button>':'')+'</div><p class="meta">'+desc+'</p>')
  if(n)$('#startStorm').onclick=beginStorm
  $('#practiceBeach').onclick=practiceBeach
  if(practice)$('#leave').onclick=leavePractice
}
function select(id,hint=true){
  const again=id===tool
  tool=id;tilt=0;hover=null;dirty=true
  $('#implement').innerHTML=isBrush()?icon(id):''
  $('#flyout').hidden=true
  canvas.classList.toggle('pan',id==='pan')
  $('#pan').classList.toggle('selected',id==='pan')
  $('#pan').setAttribute('aria-pressed',id==='pan')
  const decor=$('#decor')
  decor.innerHTML=extras.includes(id)?icon(id)+'<span>'+(id==='decor'?'Decor':names[id])+'</span>':icon('decor')+'<span>Decor</span>'
  for(const b of document.querySelectorAll('#tools button')){
    const selected=b.dataset.tool===id||b===decor&&extras.includes(id)
    b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',selected)
  }
  if(again&&isBrush()&&hint){sizeMenu();return}
}
function sizeMenu(){
  const el=$('#flyout')
  el.className='panel small';el.hidden=false
  el.innerHTML='<button id="shrink" aria-label="Smaller brush">'+glyph('minus')+'</button><span id="size"></span><button id="grow" aria-label="Larger brush">'+glyph('plus')+'</button>'
  function change(n){brush=clamp(brush+n,0,2);$('#size').textContent=['Small','Medium','Large'][brush];$('#shrink').disabled=brush===0;$('#grow').disabled=brush===2;dirty=true}
  $('#shrink').onclick=()=>change(-1);$('#grow').onclick=()=>change(1);change(0)
}
function decorMenu(){
  const el=$('#flyout')
  if(!el.hidden&&!el.classList.contains('small')){el.hidden=true;return}
  el.className='panel';el.hidden=false
  el.innerHTML=extras.map(tile).join('')
  el.querySelectorAll('button').forEach(b=>{
    if(b.dataset.tool===tool)b.classList.add('selected')
    if(b.dataset.tool==='decor'){b.querySelector('span').textContent='Parasol';b.setAttribute('aria-label','Parasol')}
    b.onclick=()=>select(b.dataset.tool)
  })
}
function showGoals(){
  popup('Beach goals','<div class="rows">'+goals.map(([id,name,hint])=>'<div>'+icon(id)+'<span><b>'+name+'</b><small>'+hint+'</small></span>'+(stars.has(id)?'<span class="end check">'+glyph('check')+'</span>':'')+'</div>').join('')+'</div><p class="meta">Each completed goal earns one starfish. You can use all the tools from the start.</p>')
}
function showMaps(){
  if(practice||storm){showStorm();return}
  chooseBeach(world.config,waves,(cfg,v)=>{
    const backup=snapshot()
    waves=v;world.generate(cfg);stars.clear();shells=0;camera.reset();camera.update()
    if(cfg.starter&&cfg.layout!=='Island'){
      const a=world.objects.find(o=>o.kind==='arch')
      camera.x=a.x;camera.z=a.z-2.45
    }
    commit(backup);select('dig',false)
  })
}
function settings(){
  popup('Sandcastle Cove','<div class="rows"><label>'+glyph('sound')+' Sound <input id="sound" type="checkbox" class="end" '+(muted?'':'checked')+'></label><label>'+glyph('night')+' Night <input id="night" type="checkbox" class="end" '+(night?'checked':'')+'></label>'+waveSelect(waves)+'<label>Sand erosion<input id="erosion" type="checkbox" class="end" '+(world.erosion?'checked':'')+(storm?' disabled':'')+'></label><button id="stormMenu">'+glyph('storm')+' Storm test</button><button id="large">'+glyph('wave')+' Send a large wave</button><button id="new">'+glyph('island')+' New beach</button><button id="how">'+glyph('help')+' How to play</button></div><p class="meta">'+(webgpu?'WebGPU':'Software rendering')+' · Seed '+world.config.seed+'<br>'+(practice?'Practice leaves your saved beach unchanged.':canSave?'This beach saves automatically in this browser.':'Storage unavailable. Progress lasts for this session.')+'</p>')
  $('#stormMenu').onclick=showStorm
  $('#erosion').onchange=e=>{
    world.erosion=e.target.checked
    if(!world.erosion){
      world.bed.settle()
      world.ground()
    }
    save()
  }
  $('#sound').onchange=()=>{muted=!$('#sound').checked;sound.mute(muted);sound.start();save()}
  $('#night').onchange=toggleDay
  $('#waves').onchange=e=>{waves=+e.target.value;save()}
  $('#large').onclick=()=>{$('#modal').close();wave()}
  if(practice&&!storm){
    $('#new').innerHTML=glyph('island')+' Return to my beach'
    $('#new').onclick=leavePractice
  }else $('#new').onclick=showMaps
  $('#how').onclick=help
}
function help(){
  popup('How to play','<p><b>Shape the beach.</b> Drag Dig from the water into the sand to fill a channel. Select Raise, then hold your finger or mouse button on the beach to pour sand. Drag right away to pack a ridge. Use Smooth to level it. Select a tool twice to change its size.</p><p><b>Build a castle.</b> Tap to place towers. Drag to connect them with walls. Tap Gate again to rotate it. Select Decor for bridges, torches, and other objects.</p><p><b>Try the waves.</b> Launch a boat on water, then tap the wave button to send a crest toward shore. The current pushes the boat forward and pulls it back as the water recedes. Water flows through gates and can wear gaps in walls.</p><p><b>Protect your towers.</b> Waves carry sand away from exposed foundations. Raise a wide ridge, divert water with a trench or pack sand around a leaning tower. Tap the storm cloud to test your defenses. Pause to build, or turn off Sand erosion in Settings.</p><p><b>Explore.</b> Tap a shell or starfish to collect it. The counter shows your goals. Tap the beach name to generate another layout.</p><p><b>Move the camera.</b> Pinch, twist or drag with two fingers. With a mouse, scroll to zoom, right-drag to rotate and middle-drag to pan. Use Q and E to rotate and R to turn an object before placing it.</p><button class="primary" id="back">Back to settings</button>')
  $('#back').onclick=settings
}
function zoom(f,px=innerWidth/2,py=innerHeight*.468){
  const a=camera.plane(px,py)
  camera.zoom=clamp(camera.zoom*f,.46,6.8);camera.update()
  const b=camera.plane(px,py)
  camera.x=clamp(camera.x+a[0]-b[0],-19,19);camera.z=clamp(camera.z+a[1]-b[1],-19,19)
  camera.update();dirty=true
}
function ui(){
  setupUI();heads();select('dig',false)
  const on={storm:showStorm,conditions:showStorm,score:showGoals,map:showMaps,undo:()=>history(),redo:()=>history(true),settings,day:toggleDay,wave,pause:()=>togglePause(),pan:()=>select(tool==='pan'?'dig':'pan'),fit:()=>{camera.reset();camera.update();dirty=true},plus:()=>zoom(1.22),minus:()=>zoom(1/1.22)}
  for(const [id,action] of Object.entries(on))$('#'+id).onclick=()=>{$('#flyout').hidden=true;action()}
  document.querySelectorAll('#tools button').forEach(b=>b.onclick=()=>{
    const id=b.dataset.tool
    if(id==='decor'){decorMenu();return}
    if(id==='arch'&&tool===id){tilt+=PI/4;dirty=true;return}
    if(id===tool&&!$('#flyout').hidden&&isBrush()){$('#flyout').hidden=true;return}
    select(id)
  })
  $('#modal').onclick=e=>{if(e.target===$('#modal'))$('#modal').close()}
  $('#modal').onclose=()=>{
    if(storm?.results)finishStorm(false)
    dirty=true;lastDraw=0
  }
  document.addEventListener('pointerdown',()=>sound.start(),true)
  document.addEventListener('click',e=>{if(e.target.closest('button'))click()})
  document.addEventListener('visibilitychange',()=>{sound.pause(document.hidden||paused);clock=0;if(document.hidden)save(true)})
  window.addEventListener('pagehide',()=>save(true))
}
const brushSize=()=>[.61,1.03,1.7][brush]
const inside=({x,z})=>abs(x)<23.48&&abs(z)<23.48
const coords=e=>({x:e.clientX,y:e.clientY})
function near(px,py,prizes=false){
  let found=null,best=Infinity
  const p=camera.pick(px,py,world)
  for(const o of world.objects){
    if(prizes&&!o.prize)continue
    const height=(objectHeight[o.kind]||1.3)*(o.scale||1)
    const base=o.anchor==null?world.surface(o.x,o.z):baseAt(o,p.x,p.z)
    if(o.anchor!=null&&world.height(p.x,p.z)>base+height+.02)continue
    let d=Infinity
    for(let y=0;y<=height+.15;y+=.22){
      const [x,z]=camera.plane(px,py,base+y)
      d=min(d,dist(o,x,z))
    }
    const s=radius[o.kind]*(o.scale||1)
    if(d<s+max(.17,9/camera.scale)&&d/s<best){found=o;best=d/s}
  }
  return found
}
function animateBrush(p){
  const a=active, last=a.last
  const dx=p.x-last.x,dz=p.z-last.z,d=hypot(dx,dz)
  if(d<.065&&a.edited)return
  const n=max(1,Math.ceil(d/(brushSize()*.27)))
  const force=a.edited?min(.54,d/(n*brushSize())*1.1):.74
  for(let j=1;j<=n;j++){
    const x=last.x+dx*j/n,z=last.z+dz*j/n
    world.sculpt(tool,x,z,brushSize(),force,!paused)
  }
  if(!a.edited||world.time-a.fx>.13){
    if(!paused&&p.y<.12)world.spray(p.x,p.z,'#b7f9fa')
    if(p.y<.12)world.ocean.splash(p.x,p.z,brushSize(),.48)
    a.fx=world.time;sound.play(tool)
  }
  a.last=p;a.edited=true;dirty=true;lastEdit=performance.now()
  world.ground()
}
function snap(p){
  let x=p.x,z=p.z,d=.92
  for(const o of world.objects){
    if(o.kind!=='tower'&&o.kind!=='wall')continue
    for(const [a,b] of [[o.x,o.z],[o.x2,o.z2]]){
      if(a==null||world.height(a,b)>baseAt(o,a,b)+objectHeight[o.kind]*(o.scale||1))continue
      const s=hypot(a-p.x,b-p.z)
      if(s<d){d=s;x=a;z=b}
    }
  }
  return {x,z,y:world.height(x,z)}
}
function put(a,p,px,py){
  if(!inside(p))return
  let {x,z}=p,created
  const before=a.before
  if(a.prize&&!a.moved&&tool!=='erase'){
    const item=a.prize
    world.objects.splice(world.objects.indexOf(item),1);world.rebuild(true)
    if(item.kind==='shell')shells++
    award(item.kind);sound.play(item.kind)
    commit(before);return
  }
  if(isBrush()){
    if(!a.edited)animateBrush(p)
    world.rebuild(true)
  }else if(tool==='erase'){
    const obj=near(px,py)
    if(!obj)return
    world.objects.splice(world.objects.indexOf(obj),1)
    world.rebuild(true);sound.play('erase')
  }else{
    if(world.objects.length>=180)return
    if(isSpan()){
      const left=tool==='wall'?snap(a.origin):a.origin
      const right=tool==='wall'?snap(p):p
      let {x:x2,z:z2}=right
      x=left.x;z=left.z
      if(hypot(x2-x,z2-z)<.35){
        x-=1.25*cos(tilt);z+=1.25*sin(tilt);x2=x+2.5*cos(tilt);z2=z-2.5*sin(tilt)
      }
      if(!inside({x,z})||!inside({x:x2,z:z2}))return
      created={kind:tool,x,z,x2,z2,placed:true}
      if(tool==='bridge'){
        for(let n=0;n<=16;n++)if(world.ocean.depth[idAt(x+(x2-x)*n/16,z+(z2-z)*n/16)]>.04){award('bridge');break}
      }
    }else{
      if(tool==='boat'&&world.ocean.depth[idAt(x,z)]<.12)return
      if(!['boat','star','shell'].includes(tool)&&world.ocean.depth[idAt(x,z)]>.41)return
      if(tool==='tower'){
        const target=snap(p);x=target.x;z=target.z
        if(world.objects.some(o=>o.kind==='tower'&&dist(o,x,z)<1.33))return
      }
      if(tool==='torch'&&world.objects.filter(o=>o.kind==='torch').length>=8)return
      created={kind:tool,x,z,yaw:tilt+(tool==='boat'?-.61:0),scale:1,placed:true}
    }
    world.objects.push(created);world.rebuild(true);sound.play(tool)
    if(tool==='boat')world.ocean.splash(x,z,1.2,.85)
    if(!paused&&tool==='boat')world.spray(x,z,'#dcf9ff')
    if(['tower','wall','boat'].includes(tool)||night&&tool==='torch')award(tool)
  }
  commit(before)
}
function point(e){
  const terrain=active?.ray||world
  if(tool!=='raise')return camera.pick(e.clientX,e.clientY,terrain)
  // A tap on a visible roof or wall belongs to that structure. Intersect
  // the nearer of its outline and the frozen terrain used during the stroke.
  const p=camera.pick(e.clientX,e.clientY,{
    surface:(x,z)=>max(terrain.surface(x,z),world.tops[idAt(x,z)])
  })
  const k=idAt(p.x,p.z),o=world.fixed[k]
  if(!o||p.y>world.tops[k]+.02){
    // The front slope can intercept the ray before the next tap on the same
    // tower. Keep the bucket aimed at its axis until the pennant is buried.
    let target=null,best=Infinity
    for(const tower of world.objects){
      if(tower.kind!=='tower')continue
      const {x,z,anchor,scale=1}=tower
      if(terrain.surface(x,z)>anchor+4.13*scale)continue
      const [px,base]=camera.project(x,anchor,z)
      const width=scale*camera.scale,side=abs(e.clientX-px)/width
      if(side>1)continue
      const up=(base-e.clientY)/width,c=cos(camera.viewPitch)
      if(up<0||up>4.15*c+.1||up>2.56*c+.49*sin(camera.viewPitch)&&side>.32)continue
      const d=hypot(x-p.x,z-p.z)
      if(d<best&&p.y<anchor+4.2*scale){target={x,z,y:p.y};best=d}
    }
    return target||p
  }
  const u=(o.x2??o.x)-o.x,v=(o.z2??o.z)-o.z
  const t=clamp(((p.x-o.x)*u+(p.z-o.z)*v)/(u*u+v*v||1),0,1)
  return {x:o.x+u*t,z:o.z+v*t,y:p.y}
}
function gesture(){
  const [a,b]=fingers.values()
  return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,span:max(1,hypot(b.x-a.x,b.y-a.y)),ang:Math.atan2(b.y-a.y,b.x-a.x)}
}
function pan(dx,dy){
  const a=camera.plane(0,0),b=camera.plane(dx,dy)
  camera.x=clamp(camera.x+a[0]-b[0],-20,20)
  camera.z=clamp(camera.z+a[1]-b[1],-20,20)
  camera.update();dirty=true;lastEdit=performance.now()
}
function showBrush(x,y){
  const current=$('#implement')
  const size=innerWidth<600?54:65
  current.style.transform='translate3d('+(x-size*.18)+'px,'+(y-size*.90)+'px,0)'
  current.hidden=false
}
function clear(){
  $('#implement').hidden=true
  active=null;fingers.clear();multi=null;hover=null;dirty=true;canvas.classList.remove('drag')
}
function start(e){
  e.preventDefault();$('#flyout').hidden=true
  canvas.setPointerCapture(e.pointerId);fingers.set(e.pointerId,coords(e))
  if(fingers.size>=2){
    // A second finger after pouring zooms in on the live pile. Discard
    // incidental marks at pinch onset without restarting the current wave.
    if(active?.edited){
      if(active.pouring||performance.now()-active.since>270){
        world.rebuild(true);commit(active.before)
      }else world.restore(active.before,true)
    }
    $('#implement').hidden=true
    active=null;hover=null;multi=gesture();dirty=true;return
  }
  const mode=e.button===2||e.shiftKey?'rotate':e.button===1||keys.has(' ')||tool==='pan'?'pan':'edit'
  const origin=point(e),{x,y}=coords(e)
  if(mode==='edit'&&!inside(origin))return
  active={id:e.pointerId,mode,x,y,fromX:x,fromY:y,origin,last:origin,fx:-1,edited:false,moved:false}
  if(mode==='edit'){
    active.before=snapshot();active.prize=near(x,y,true)
    active.since=performance.now()
    if(isBrush()){
      if(!active.prize)showBrush(x,y)
      const surface=active.before.h.slice()
      for(let k=0;k<surface.length;k++)surface[k]+=world.ocean.depth[k]
      active.ray={surface:(x,z)=>sample(surface,x,z)}
    }
    hover=origin
  }else {canvas.classList.add('drag');hover=null}
  dirty=true
}
function move(e){
  const {x,y}=coords(e)
  if(fingers.has(e.pointerId))fingers.set(e.pointerId,{x,y})
  if(multi){
    if(fingers.size>=2){
      const g=gesture()
      camera.yaw+=g.ang-multi.ang;camera.update()
      zoom(g.span/multi.span,multi.x,multi.y);pan(g.x-multi.x,g.y-multi.y);multi=g
    }
    return
  }
  if(!active){
    if(e.pointerType==='mouse'&&tool!=='pan'){hover=point(e);dirty=true}
    return
  }
  const a=active
  if(e.pointerId!==a.id)return
  if(hypot(x-a.fromX,y-a.fromY)>4)a.moved=true
  const dx=x-a.x,dy=y-a.y;a.x=x;a.y=y
  if(a.mode==='pan'){pan(dx,dy);return}
  if(a.mode==='rotate'){
    camera.yaw-=dx*.007;camera.pitch=clamp(camera.pitch+dy*.006,.31,1.47);camera.update();lastEdit=performance.now();dirty=true;return
  }
  const p=point(e)
  if(!inside(p))return
  hover=p;dirty=true
  if(a.pouring){a.last=p;return}
  if(a.moved&&isBrush()){
    showBrush(x,y)
    if(!a.edited)animateBrush(a.origin)
    animateBrush(p)
  }
}
function end(e){
  fingers.delete(e.pointerId)
  if(multi){if(!fingers.size)clear();return}
  if(active?.id!==e.pointerId)return
  if(active.mode==='edit'){
    const p=point(e)
    if(active.edited&&!inside(p))put(active,active.last,e.clientX,e.clientY)
    else {
      if(isBrush()&&!active.pouring&&active.moved&&inside(p))animateBrush(p)
      put(active,p,e.clientX,e.clientY)
    }
  }
  clear();lastEdit=0
}
function input(){
  canvas.onpointerdown=start;canvas.onpointermove=move;canvas.onpointerup=end
  canvas.onpointerleave=()=>{if(!active){hover=null;dirty=true}}
  canvas.onpointercancel=()=>{if(active?.edited)world.restore(active.before,true);clear()}
  canvas.oncontextmenu=e=>e.preventDefault()
  canvas.onwheel=e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.0015),e.clientX,e.clientY);lastEdit=performance.now() }
  window.onblur=()=>{keys.clear();if(active?.edited)world.restore(active.before,true);clear()}
  window.onkeydown=e=>{
    if($('#modal').open)return
    sound.start()
    const k=e.key.toLowerCase()
    keys.add(k)
    if(k==='escape'){$('#flyout').hidden=true;if(active?.edited)world.restore(active.before,true);clear()}
    if(active)return
    if((e.ctrlKey||e.metaKey)&&k==='z'){e.preventDefault();history(e.shiftKey);return}
    if(e.ctrlKey||e.metaKey)return
    if(k==='q'||k==='e'){camera.yaw+=k==='q'?-.14:.14;camera.update();lastEdit=performance.now();dirty=true}
    if(k==='r'){tilt+=PI/4;dirty=true}
    if(k==='+'||k==='=')zoom(1.14)
    if(k==='-')zoom(.88)
    if(k==='0')$('#fit').click()
    if(k==='p')togglePause()
    if(k==='n')toggleDay()
    if(k==='h')help()
    if(k==='w')wave()
    if(+k>=1&&+k<=9)select(dock[+k-1])
    if(k===' ')e.preventDefault()
  }
  window.onkeyup=e=>keys.delete(e.key.toLowerCase())
}
function cursor(){
  const m=world.scene[5]
  m.clear()
  if(!hover||!inside(hover)||tool==='pan'||$('#modal').open)return
  const p=hover,r=isBrush()?brushSize()+world.strokeMargin(tool,p.x,p.z):radius[tool]||.56
  const sw=clamp(2/camera.scale,.018,.126)
  function marker(x,z,rad){
    const pos=(a,f)=>{const i=x+cos(a)*f,j=z+sin(a)*f;return [i,world.surface(i,j)+.048,j]}
    for(let i=0;i<64;i++){
      const a=i*PI/32,b=a+PI/32
      if(i%4===0)continue
      m.quad(pos(a,rad+sw*1.5),pos(b,rad+sw*1.5),pos(b,rad-sw*.8),pos(a,rad-sw*.8),'#91643d',5)
      m.quad(pos(a,rad+sw),pos(b,rad+sw),pos(b,rad-sw*.42),pos(a,rad-sw*.42),'#fff9dc',5)
    }
  }
  if(isSpan()&&active){
    let a=tool==='wall'?snap(active.origin):active.origin,b=tool==='wall'?snap(p):p
    marker(a.x,a.z,.31);marker(b.x,b.z,.31)
    const dx=b.x-a.x,dz=b.z-a.z,l=hypot(dx,dz)||1,n=Math.ceil(l*4)
    function v(t,k){const x=a.x+dx*t+dz*k/l,z=a.z+dz*t-dx*k/l;return [x,world.surface(x,z)+.065,z]}
    for(let i=0;i<n;i++)for(const s of [-r,r])m.quad(v(i/n,s),v((i+.87)/n,s),v((i+.87)/n,s+sw),v(i/n,s+sw),'#fffbdd',5)
  }else{
    marker(p.x,p.z,r)
    const col=tool==='erase'?'#ee5230':'#fff9e2'
    const y=p.y+.05
    if(tool==='arch'||tool==='boat'){
      const a=tilt+(tool==='boat'?-.61:0)
      m.tri([p.x+sin(a)*r,y,p.z+cos(a)*r],[p.x-.2*cos(a),y,p.z+.2*sin(a)],[p.x+.2*cos(a),y,p.z-.2*sin(a)],col,5)
    }else m.quad([p.x-sw,y,p.z-sw],[p.x+sw,y,p.z-sw],[p.x+sw,y,p.z+sw],[p.x-sw,y,p.z+sw],col,5)
  }
}
function resize(){
  camera.resize(innerWidth,innerHeight);dirty=true
}
function resolution(fast){
  const w=innerWidth,h=innerHeight
  const budget=webgpu?2850000:fast?350000:1460000
  const dpr=min(devicePixelRatio||1,webgpu?2.1:1.6,Math.sqrt(budget/(w*h)))
  const x=Math.round(w*dpr),y=Math.round(h*dpr)
  if(canvas.width!==x||canvas.height!==y){canvas.width=x;canvas.height=y}
}
// A tap or quick drag packs a ridge. A held bucket releases individual
// grains at the physics rate, independent of pointer-event frequency.
function heldBucket(now){
  const a=active
  if(tool!=='raise'||a?.mode!=='edit'||a.prize||!inside(a.last))return
  if(!a.pouring){
    if(a.moved||a.edited||now-a.since<160)return
    a.pouring=true;a.edited=true
  }
  const {x,z}=a.last
  world.pour(x,z,brushSize(),1/24)
  const [px,py]=camera.project(x,world.bucketHeight(x,z),z)
  showBrush(px,py)
  if(world.time-a.fx>.32){sound.play('pour');a.fx=world.time}
}
function frame(now){
  const elapsed=clock?min(.175,(now-clock)*.001):0
  clock=now
  const stop=paused||$('#modal').open
  if(!stop)sim+=elapsed
  const fast=!webgpu&&lastEdit>0&&now-lastEdit<165
  if((!stop||dirty||renderer.quick!==fast&&!webgpu)&&(dirty||now-lastDraw>=(webgpu?13:38))){
    let changed=dirty
    if(!stop){
      while(sim>=1/24){
        stormStep()
        heldBucket(now)
        world.step(1/24,waves,!!active?.edited&&!active.pouring);sim-=1/24;changed=true
      }
      if(storm&&storm.sent===strengths.length&&world.time>=storm.next&&!active&&!world.falls.length)showStorm()
      if(!practice&&!storm&&!active&&(world.time-saveTime>=12||world.time<saveTime))save(true)
      if(!stars.has('channel')&&world.time%1<.08){
        for(let i=0;i<world.h.length;i+=2)if(world.base[i]>.38&&world.h[i]<-.12&&world.ocean.depth[i]>.16){award('channel');break}
      }
    }
    if(changed){
      world.dynamic(webgpu?sim*24:1)
      sound.surf(world.ocean.breaking)
    }else if(webgpu)world.hulls(sim*24)
    resolution(fast);cursor()
    const params=camera.uniforms(world,night?1:0)
    params[27]+=sim
    renderer.draw(world.scene,params,fast,sim*24,world.ocean.time)
    dirty=false;lastDraw=now
    if(!$('#loading').hidden){$('#loading').hidden=true;$('#hud').hidden=false}
  }
  requestAnimationFrame(frame)
}
async function software(){
  if(switched)return
  switched=true
  const {Software}=await import('./software.js')
  if(canvas.getContext('2d',{alpha:false})===null){
    const other=canvas.cloneNode(false);canvas.replaceWith(other);canvas=other;input()
  }
  webgpu=false;renderer=new Software(canvas);world.terrainInterval=.25;dirty=true
}
async function init(){
  const gpu=OceanGPU.init(canvas).catch(e=>{console.warn('WebGPU initialization',e.message);return null})
  world=new World();read();world.onEvent=feedback;lastBuild=snapshot()
  renderer=await gpu
  if(renderer){
    webgpu=true
    renderer.device.lost.then(()=>software())
  }else await software()
  ui();input()
  window.addEventListener('resize',resize);resize()
  requestAnimationFrame(frame)
}
init().catch(e=>{$('#loading').textContent='The beach could not load. '+e.message;console.error(e)})
