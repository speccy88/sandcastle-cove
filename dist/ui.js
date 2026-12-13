import {icon} from './icons.js'
import {layouts,elevation} from './world.js'
const paths={
  undo:'M9 5 3.5 10.5 9 16 M4 10.5H14A6.5 6.5 0 0 1 20.5 17V19',
  redo:'M15 5 20.5 10.5 15 16 M20 10.5H10A6.5 6.5 0 0 0 3.5 17V19',
  plus:'M5 12H19M12 5V19',minus:'M5 12H19',
  fit:'M8 4H4V8M16 4H20V8M4 16V20H8M20 16V20H16M9 12a3 3 0 1 0 6 0 3 3 0 1 0 -6 0',
  pan:'M6 13V6C6 3.8 9 3.8 9 6V11M9 6V4C9 1.5 12.5 1.5 12.5 4V11M12.5 5C12.5 2.7 16 2.7 16 5V11M16 7.7C16 5.3 19.5 5.3 19.5 7.7V15Q19 22 13 22C9 22 8 20.8 6 18L2.5 13Q1.6 10 4.5 11L6 13',
  day:'M12 2V4M12 20V22M2 12H4M20 12H22M5 5L6.4 6.4M17.6 17.6L19 19M5 19L6.4 17.6M17.6 6.4L19 5',
  night:'M20.6 14A9 9 0 0 1 10 3.4 9 9 0 1 0 20.6 14Z',
  settings:'M10 2H14L14.8 4.5L17.2 5.5L19.6 4.7L21.6 8.2L19.7 10.1V13.9L21.6 15.8L19.6 19.3L17.2 18.5L14.8 19.5L14 22H10L9.2 19.5L6.8 18.5L4.4 19.3L2.4 15.8L4.3 13.9V10.1L2.4 8.2L4.4 4.7L6.8 5.5L9.2 4.5ZM8.6 12A3.4 3.4 0 1 0 15.4 12 3.4 3.4 0 1 0 8.6 12',
  close:'M6 6L18 18M6 18L18 6',down:'M6 9L12 15L18 9',
  check:'M4 12L10 18L20 6',rotate:'M3 10A9 9 0 1 1 5 18 M3 4V10H9',
  help:'M9 9C9 5 15 5 15 9C15 11 12 11 12 14M12 17v.3M2.5 12A9.5 9.5 0 1 0 21.5 12 9.5 9.5 0 1 0 2.5 12',
  storm:'M6 14H5A4 4 0 0 1 5 6A6 6 0 0 1 16.3 7A3.6 3.6 0 1 1 18.5 14H18M10 12L7 18M15 13L11.5 21M19 17L17.5 20',
  wave:'M2 15C7 14 6 4 14 4Q21 4 21 11C19 8 14 8 14 12Q14 16 21 15M2 19Q5 21 8 19T14 19T21 19',
  sound:'M3 9H7L12 5V19L7 15H3ZM16 9Q19 12 16 15M19 6Q24 12 19 18'
}
export const $=s=>document.querySelector(s)
export function glyph(name){
  if(name==='island')return '<svg class="island" width="35" height="32" viewBox="0 0 40 36" aria-hidden="true"><ellipse cx="20" cy="28" rx="19" ry="4" fill="#35cbd6" stroke="#137791" stroke-width="1.3"/><path d="M4 27Q14 16 25 21Q31 22 35 27Q27 31 4 27" fill="#ffcd64" stroke="#8d5527" stroke-width="1.45"/><path d="M20 24Q21 14 13 9Q19 15 16 24" fill="#bc7737" stroke="#814423" stroke-width="1.55"/><path d="M15 10Q4 8 4 17Q9 12 15 10Q11 15 13 20Q17 17 16 10Q22 10 26 16Q27 8 17 9Q21 6 25 6Q19 1 15 8Q10 0 5 6Q11 6 15 10" fill="#56b52c" stroke="#396120" stroke-width="1.5" stroke-linejoin="round"/><circle cx="31" cy="9" r="5" fill="#ffb422"/></svg>'
  if(name==='pause'||name==='play')return '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">'+(name==='play'?'<path d="M5 4Q5 1 8 3L21 11Q23 12 21 13L8 21Q5 23 5 20Z"/>':'<rect x="5" y="3" width="5" height="18" rx="2"/><rect x="14" y="3" width="5" height="18" rx="2"/>')+'</svg>'
  return '<svg aria-hidden="true" class="ui" viewBox="0 0 24 24" '+(name==='wave'?'style="color:#087d9a"':name==='day'?'style="color:#cd7618"':'')+'><path d="'+paths[name]+'"/>'+(name==='day'?'<circle cx="12" cy="12" r="4.5" fill="#ffba30"/>':'')+'</svg>'
}
export const names={dig:'Dig',raise:'Raise',smooth:'Smooth',wall:'Wall',tower:'Tower',arch:'Gate',decor:'Decor',boat:'Boat',erase:'Erase',bridge:'Bridge',chest:'Chest',torch:'Torch',shell:'Shell',star:'Starfish',crab:'Crab'}
export const hints={dig:'Drag to dig. Tap Dig again for brush size.',raise:'Drag to build a ridge or reinforce a tower. Tap again for brush size.',smooth:'Drag across uneven sand to smooth it.',wall:'Drag between two points to build a wall.',tower:'Place a tower on firm sand. Waves can undermine its base.',arch:'Tap to place a gate. Tap Gate again to rotate.',decor:'Tap to place an umbrella.',boat:'Tap the water to launch a boat.',erase:'Tap an object to remove it.',bridge:'Drag from one bank to the other.',chest:'Tap to place a treasure chest.',torch:'Tap to place a torch.',crab:'Tap to add a crab.',star:'Tap to add a starfish.',shell:'Tap to add a shell.'}
export const brushTools=['dig','raise','smooth']
export const extras=['decor','bridge','torch','chest','crab','star','shell']
export const dock=['dig','raise','smooth','wall','tower','arch','decor','boat','erase']
const sep='<i class="sep"></i>'
const button=(id,label,g=id)=>'<button id="'+id+'" aria-label="'+label+'">'+glyph(g)+'</button>'
export const tile=id=>'<button data-tool="'+id+'" class="tool '+(id==='decor'?'hasMenu':'')+'" aria-label="'+names[id]+'">'+icon(id)+'<span>'+names[id]+'</span></button>'
export function setupUI(){
  $('#controls').innerHTML=button('wave','Send a large wave')+button('day','Switch to night')+sep+button('pause','Pause waves')+button('settings','Settings')
  $('#history').innerHTML=button('undo','Undo')+button('redo','Redo')+sep+'<button id="storm" aria-label="Storm test">'+glyph('storm')+'<span>Storm</span></button>'
  $('#camera').innerHTML=button('pan','Move camera')+button('fit','Reset view')+sep+button('plus','Zoom in')+button('minus','Zoom out')
  $('#tools').innerHTML=dock.map((id,i)=>(i===3||i===6?sep:'')+tile(id)).join('')
  $('#tools [data-tool=decor]').setAttribute('aria-label','Decorations')
  $('#tools [data-tool=decor]').id='decor'
  let timer
  const tip=$('#tip')
  for(const b of document.querySelectorAll('#hud button')){
    b.addEventListener('pointerenter',e=>{
      if(e.pointerType!=='mouse'||b.disabled)return
      clearTimeout(timer)
      timer=setTimeout(()=>{
        const box=b.getBoundingClientRect()
        tip.textContent= b.dataset.tool?hints[b.dataset.tool]:b.getAttribute('aria-label')
        tip.hidden=false
        tip.style.left=Math.max(8,Math.min(innerWidth-tip.offsetWidth-8,box.x+box.width/2-tip.offsetWidth/2))+'px'
        tip.style.top=(box.top<70?box.bottom+12:box.top-tip.offsetHeight-13)+'px'
      },530)
    })
    for(const type of ['pointerleave','pointerdown','click'])b.addEventListener(type,()=>{clearTimeout(timer);tip.hidden=true})
  }
}
export const goals=[
 ['star','Collect a starfish','Tap an orange starfish on the beach.'],
 ['shell','Collect a shell','Tap a shell on the sand.'],
 ['tower','Build a tower','Place a new tower anywhere on sand.'],
 ['wall','Build a wall','Drag the wall tool between two points.'],
 ['channel','Fill a channel','Dig from the sea into dry land until water flows in.'],
 ['bridge','Build a bridge','Drag the bridge tool over water.'],
 ['boat','Launch a boat','Place a boat on the water.'],
 ['torch','Light the beach','Place a torch and switch to night.']
]
const select=(id,items,val)=>'<select id="'+id+'" class="end">'+items.map((name,i)=>'<option value="'+i+'" '+(i===val?'selected':'')+'>'+name+'</option>').join('')+'</select>'
export const waveSelect=v=>'<label>Waves '+select('waves',['Calm','Regular','Rough'],v)+'</label>'
export function popup(title,html){
  $('#flyout').hidden=true;$('#tip').hidden=true;$('#toast').hidden=true
  $('#dialogContent').innerHTML=button('close','Close')+'<h2>'+title+'</h2>'+html
  if(!$('#modal').open)$('#modal').showModal()
  $('#close').onclick=()=>$('#modal').close()
}
export function chooseBeach(config,waves,cb){
  let cfg={...config,starter:false},sw=waves
  popup('New beach','<div class="maps">'+layouts.map(id=>'<button data-map="'+id+'"><canvas width="120" height="92"></canvas>'+id+'</button>').join('')+'</div><div class="rows"><label>Sand '+select('sand',['Golden','White','Copper','Volcanic'],cfg.sand)+'</label>'+waveSelect(waves)+'<label>Seed <input id="seed" type="number" min="1" max="999999" inputmode="numeric" class="end" value="'+cfg.seed+'"></label><label>Include a castle<input id="starter" class="end" type="checkbox"></label></div><div class="row"><button class="secondary" id="random">Randomize</button><button class="primary" id="generate">Create beach</button></div><p class="meta">This replaces your current beach. Use Undo to return to it.</p>')
  function refresh(){
    for(const b of document.querySelectorAll('[data-map]')){
      const id=b.dataset.map
      b.classList.toggle('selected',id===cfg.layout)
      b.setAttribute('aria-pressed',id===cfg.layout)
      b.onclick=()=>{cfg.layout=id;refresh()}
      const c=b.querySelector('canvas').getContext('2d'),img=c.createImageData(120,92)
      for(let i=0;i<120*92;i++){
        const y=elevation(id,(i%120-60)*.27,((i/120|0)-46)*.29,cfg.seed)
        const color=y>.75?[240,196,113]:y>.07?[255,225,156]:y>-.12?[255,241,198]:y>-.65?[100,221,202]:y>-1.8?[25,178,185]:[15,126,162]
        img.data.set(color,i*4);img.data[i*4+3]=255
      }
      c.putImageData(img,0,0)
    }
  }
  refresh()
  $('#random').onclick=()=>{cfg.layout=layouts[Math.floor(Math.random()*layouts.length)];cfg.seed=Math.floor(1+Math.random()*999998);$('#seed').value=cfg.seed;refresh()}
  $('#seed').onchange=()=>{cfg.seed=Math.min(999999,Math.max(1,Math.round(+$('#seed').value||1)));$('#seed').value=cfg.seed;refresh()}
  $('#waves').onchange=e=>sw=+e.target.value
  $('#generate').onclick=()=>{$('#modal').close();cb({...cfg,sand:+$('#sand').value,starter:$('#starter').checked},sw)}
}
