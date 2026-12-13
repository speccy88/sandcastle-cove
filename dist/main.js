import { World, Camera, sample, clamp, dist, radius, idAt } from './world.js'
import { OceanGPU } from './gpu.js'
import { Sound } from './audio.js'
import { icon } from './icons.js'
import {$,setupUI,brushTools,extras,dock,hints,goals,glyph,tile,names,popup,chooseBeach,waveSelect} from './ui.js'
const {min,max,sin,cos,hypot,abs,PI}=Math
const camera=new Camera(),sound=new Sound(),key='sandcastle-cove-v1'
let canvas=$('#view'),world,renderer,webgpu=false
const prev=[],next=[]
let tool='dig',tilt=0,brush=1,paused=false,muted=false,night=false,waves=1,stars=new Set(),shells=0
let active=null,hover=null,multi=null,keys=new Set(),fingers=new Map()
let dirty=true,lastEdit=0,lastDraw=0,sim=0,clock=0,noticeTimer,autosave,switched=false,canSave=true
const click=()=>sound.play('click')
const isBrush=()=>brushTools.includes(tool),isSpan=()=>tool==='wall'||tool==='bridge'
function notify(msg,ms=2300){
  clearTimeout(noticeTimer);$('#toast').textContent=msg;$('#toast').hidden=false
  noticeTimer=setTimeout(()=>$('#toast').hidden=true,ms)
}
function heads(){
  $('#score').innerHTML=icon('star')+stars.size+'<i class="sep"></i>'+icon('shell')+shells
  $('#map').innerHTML=glyph('island')+world.config.layout+glyph('down')
  $('#undo').disabled=!prev.length;$('#redo').disabled=!next.length
  $('#day').innerHTML=glyph(night?'night':'day');$('#day').setAttribute('aria-label',night?'Switch to day':'Switch to night')
  $('#pause').innerHTML=glyph(paused?'play':'pause');$('#pause').setAttribute('aria-label',paused?'Resume waves':'Pause waves')
  dirty=true
}
function award(name){
  if(stars.has(name))return
  stars.add(name)
  const title=goals.find(g=>g[0]===name)[1]
  notify(title+' · +1 starfish')
  sound.play('star');heads();save()
}
function save(now=false){
  clearTimeout(autosave)
  if(!now){autosave=setTimeout(()=>save(true),550);return}
  try{
    const bytes=new Uint8Array(world.h.buffer)
    let b=''
    for(let i=0;i<bytes.length;i+=16384)b+=String.fromCharCode(...bytes.subarray(i,i+16384))
    localStorage.setItem(key,JSON.stringify({h:btoa(b),config:world.config,objects:world.objects,waves,stars:Array.from(stars),shells,night,muted}))
    canSave=true
  }catch{if(canSave)notify('Browser storage is unavailable. This beach will stay open for this session.');canSave=false}
}
function read(){
  try{
    const data=JSON.parse(localStorage.getItem(key))
    if(!data)return
    const h=new Float32Array(Uint8Array.from(atob(data.h),s=>s.charCodeAt(0)).buffer)
    if(h.length!==world.h.length||!h.every(Number.isFinite))return
    world.restore({...data,h})
    waves=data.waves;stars=new Set(data.stars);shells=data.shells;night=data.night;muted=data.muted;sound.mute(muted)
  }catch{world=new World()}
}
const snapshot=()=>({...world.snapshot(),waves,shells,stars:[...stars]})
function commit(s){
  prev.push(s);if(prev.length>30)prev.shift()
  next.length=0;heads();save()
}
function history(redo=false){
  const a=redo?next:prev,b=redo?prev:next
  if(!a.length||active)return
  const s=a.pop();b.push(snapshot())
  if(s.config.seed!==world.config.seed||s.config.layout!==world.config.layout)camera.reset()
  world.restore(s);waves=s.waves;shells=s.shells;stars=new Set(s.stars);sound.play('undo')
  hover=null;$('#toast').hidden=true;heads();save()
}
function togglePause(value=!paused){
  paused=value;sound.pause(paused);heads()
  notify(paused?'Waves paused. You can keep building.':'Waves resumed.',1500)
}
function toggleDay(){
  night=!night;heads();save()
  if(night&&world.objects.some(o=>o.kind==='torch'&&o.placed))award('torch')
}
function wave(){
  if(paused)togglePause(false)
  if(!world.ocean.surge())return
  sound.play('wave')
  notify('A large wave is approaching.',3000)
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
  if(hint)notify(id==='pan'?'Drag to move. Twist with two fingers to rotate.':hints[id])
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
  popup('Sandcastle Cove','<div class="rows"><label>'+glyph('sound')+' Sound <input id="sound" type="checkbox" class="end" '+(muted?'':'checked')+'></label><label>'+glyph('night')+' Night <input id="night" type="checkbox" class="end" '+(night?'checked':'')+'></label>'+waveSelect(waves)+'<button id="large">'+glyph('wave')+' Send a large wave</button><button id="new">'+glyph('island')+' New beach</button><button id="how">'+glyph('help')+' How to play</button></div><p class="meta">'+(webgpu?'WebGPU':'Software rendering')+' · Seed '+world.config.seed+'<br>'+(canSave?'This beach saves automatically in this browser.':'Storage unavailable. Progress lasts for this session.')+'</p>')
  $('#sound').onchange=()=>{muted=!$('#sound').checked;sound.mute(muted);sound.start();save()}
  $('#night').onchange=toggleDay
  $('#waves').onchange=e=>{waves=+e.target.value;save()}
  $('#large').onclick=()=>{$('#modal').close();wave()}
  $('#new').onclick=showMaps
  $('#how').onclick=help
}
function help(){
  popup('How to play','<p><b>Shape the beach.</b> Drag Dig from the water into the sand to fill a channel. Use Raise to build up the bank and Smooth to level it. Select a tool twice to change its size.</p><p><b>Build a castle.</b> Tap to place towers. Drag to connect them with walls. Tap Gate again to rotate it. Select Decor for bridges, torches, and other objects.</p><p><b>Try the waves.</b> Launch a boat on water, then tap the wave button to send a crest toward shore. The current pushes the boat forward and pulls it back as the water recedes. Walls and towers hold water back. Water flows through gates.</p><p><b>Explore.</b> Tap a shell or starfish to collect it. The counter shows your goals. Tap the beach name to generate another layout.</p><p><b>Move the camera.</b> Pinch, twist or drag with two fingers. With a mouse, scroll to zoom, right-drag to rotate and middle-drag to pan. Use Q and E to rotate and R to turn an object before placing it.</p><button class="primary" id="back">Back to settings</button>')
  $('#back').onclick=settings
}
function zoom(f,px=innerWidth/2,py=innerHeight*.468){
  const a=camera.plane(px,py)
  camera.zoom=clamp(camera.zoom*f,.46,3.65);camera.update()
  const b=camera.plane(px,py)
  camera.x=clamp(camera.x+a[0]-b[0],-19,19);camera.z=clamp(camera.z+a[1]-b[1],-19,19)
  camera.update();dirty=true
}
function ui(){
  setupUI();heads();select('dig',false)
  const on={score:showGoals,map:showMaps,undo:()=>history(),redo:()=>history(true),settings,day:toggleDay,wave,pause:()=>togglePause(),pan:()=>select(tool==='pan'?'dig':'pan'),fit:()=>{camera.reset();camera.update();dirty=true},plus:()=>zoom(1.22),minus:()=>zoom(1/1.22)}
  for(const [id,action] of Object.entries(on))$('#'+id).onclick=()=>{$('#flyout').hidden=true;action()}
  document.querySelectorAll('#tools button').forEach(b=>b.onclick=()=>{
    const id=b.dataset.tool
    if(id==='decor'){decorMenu();return}
    if(id==='arch'&&tool===id){tilt+=PI/4;notify('Gate rotated 45°');dirty=true;return}
    if(id===tool&&!$('#flyout').hidden&&isBrush()){$('#flyout').hidden=true;return}
    select(id)
  })
  $('#modal').onclick=e=>{if(e.target===$('#modal'))$('#modal').close()}
  $('#modal').onclose=()=>{dirty=true;lastDraw=0}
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
    const height=({tower:2.85,arch:1.75,wall:1.4,decor:1.8,boat:1.3,torch:1.9,chest:.68})[o.kind]||.18
    let d=Infinity
    for(let y=0;y<=height+.15;y+=.22){
      const [x,z]=camera.plane(px,py,world.surface(o.x,o.z)+y)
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
    world.sculpt(tool,x,z,brushSize(),force)
  }
  if(!a.edited||world.time-a.fx>.13){
    if(!paused)world.spray(p.x,p.z,p.y<.12?'#b7f9fa':'#efc482')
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
      const s=hypot(a-p.x,b-p.z)
      if(s<d){d=s;x=a;z=b}
    }
  }
  return {x,z,y:world.height(x,z)}
}
function put(a,p,px,py){
  if(!inside(p)){notify('Choose a point on the beach.');return}
  let {x,z}=p,created
  const before=a.before
  if(a.prize&&!a.moved&&tool!=='erase'){
    const item=a.prize
    world.objects.splice(world.objects.indexOf(item),1);world.rebuild(true)
    if(item.kind==='shell')shells++
    if(stars.has(item.kind))notify(item.kind==='shell'?'Shell collected':'Starfish collected',1300)
    award(item.kind);sound.play(item.kind)
    world.spray(item.x,item.z,'#fff4bf');commit(before);return
  }
  if(isBrush()){
    if(!a.edited)animateBrush(p)
    world.rebuild(true)
  }else if(tool==='erase'){
    const obj=near(px,py)
    if(!obj){notify('Tap a building or decoration to remove it.');return}
    world.objects.splice(world.objects.indexOf(obj),1)
    world.rebuild(true);sound.play('erase');world.spray(x,z,'#f7d28b')
  }else{
    if(world.objects.length>=180){notify('Remove an object to make room.');return}
    if(isSpan()){
      const left=tool==='wall'?snap(a.origin):a.origin
      const right=tool==='wall'?snap(p):p
      let {x:x2,z:z2}=right
      x=left.x;z=left.z
      if(hypot(x2-x,z2-z)<.35){
        x-=1.25*cos(tilt);z+=1.25*sin(tilt);x2=x+2.5*cos(tilt);z2=z-2.5*sin(tilt)
      }
      if(!inside({x,z})||!inside({x:x2,z:z2})){notify('Keep both ends on the beach.');return}
      created={kind:tool,x,z,x2,z2,placed:true}
      if(tool==='bridge'){
        for(let n=0;n<=16;n++)if(world.ocean.depth[idAt(x+(x2-x)*n/16,z+(z2-z)*n/16)]>.04){award('bridge');break}
      }
    }else{
      if(tool==='boat'&&world.ocean.depth[idAt(x,z)]<.12){notify('Place the boat in deeper water.');return}
      if(!['boat','star','shell'].includes(tool)&&world.ocean.depth[idAt(x,z)]>.41){notify('Choose higher sand or use Raise first.');return}
      if(tool==='tower'){
        const target=snap(p);x=target.x;z=target.z
        if(world.objects.some(o=>o.kind==='tower'&&dist(o,x,z)<1.33)){notify('Leave space between towers.');return}
      }
      if(tool==='torch'&&world.objects.filter(o=>o.kind==='torch').length>=8){notify('Up to eight torches can light the beach.');return}
      created={kind:tool,x,z,yaw:tilt+(tool==='boat'?-.61:0),scale:1,placed:true}
    }
    world.objects.push(created);world.rebuild(true);sound.play(tool)
    if(tool==='boat')world.ocean.splash(x,z,1.2,.85)
    if(!paused)world.spray(x,z,tool==='boat'?'#dcf9ff':'#f7d28b')
    if(['tower','wall','boat'].includes(tool)||night&&tool==='torch')award(tool)
  }
  commit(before)
}
function point(e){return camera.pick(e.clientX,e.clientY,active?.ray||world)}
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
  e.preventDefault();$('#flyout').hidden=true;$('#toast').hidden=true
  canvas.setPointerCapture(e.pointerId);fingers.set(e.pointerId,coords(e))
  if(fingers.size>=2){
    if(active?.edited)world.restore(active.before)
    $('#implement').hidden=true
    active=null;hover=null;multi=gesture();dirty=true;return
  }
  const mode=e.button===2||e.shiftKey?'rotate':e.button===1||keys.has(' ')||tool==='pan'?'pan':'edit'
  const origin=point(e),{x,y}=coords(e)
  if(mode==='edit'&&!inside(origin))return
  active={id:e.pointerId,mode,x,y,fromX:x,fromY:y,origin,last:origin,fx:-1,edited:false,moved:false}
  if(mode==='edit'){
    active.before=snapshot();active.prize=near(x,y,true)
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
      if(isBrush()&&active.moved&&inside(p))animateBrush(p)
      put(active,p,e.clientX,e.clientY)
    }
  }
  clear();lastEdit=0
}
function input(){
  canvas.onpointerdown=start;canvas.onpointermove=move;canvas.onpointerup=end
  canvas.onpointerleave=()=>{if(!active){hover=null;dirty=true}}
  canvas.onpointercancel=()=>{if(active?.edited)world.restore(active.before);clear()}
  canvas.oncontextmenu=e=>e.preventDefault()
  canvas.onwheel=e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.0015),e.clientX,e.clientY);lastEdit=performance.now() }
  window.onblur=()=>{keys.clear();if(active?.edited)world.restore(active.before);clear()}
  window.onkeydown=e=>{
    if($('#modal').open)return
    sound.start()
    const k=e.key.toLowerCase()
    keys.add(k)
    if(k==='escape'){$('#flyout').hidden=true;if(active?.edited)world.restore(active.before);clear()}
    if(active)return
    if((e.ctrlKey||e.metaKey)&&k==='z'){e.preventDefault();history(e.shiftKey);return}
    if(e.ctrlKey||e.metaKey)return
    if(k==='q'||k==='e'){camera.yaw+=k==='q'?-.14:.14;camera.update();lastEdit=performance.now();dirty=true}
    if(k==='r'){tilt+=PI/4;notify('Rotated 45°',900);dirty=true}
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
  const p=hover,r=isBrush()?brushSize():radius[tool]||.56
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
function frame(now){
  const elapsed=clock?min(.175,(now-clock)*.001):0
  clock=now
  const stop=paused||$('#modal').open
  if(!stop)sim+=elapsed
  const fast=!webgpu&&lastEdit>0&&now-lastEdit<165
  if((!stop||dirty||renderer.quick!==fast&&!webgpu)&&(dirty||now-lastDraw>=(webgpu?13:38))){
    let changed=dirty
    if(!stop){
      while(sim>=1/24){world.step(1/24,waves);sim-=1/24;changed=true}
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
  webgpu=false;renderer=new Software(canvas);dirty=true
}
async function init(){
  const gpu=OceanGPU.init(canvas).catch(e=>{console.warn('WebGPU initialization',e.message);return null})
  world=new World();read()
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
