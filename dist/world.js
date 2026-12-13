import {Coast,sandColors} from './coast.js'
import { Ocean } from './hydro.js'
import { nature,fish } from './nature.js'
import { SandBed } from './sediment.js'
import { ceiling } from './grains.js'
import { model,wall,bridge,collapsingTower,fractures } from './models.js'
const {sin,cos,hypot,abs,min,max,PI,sqrt,floor}=Math
export const N=193, DX=.25, EXT=24
export const clamp=(v,a,b)=>min(b,max(a,v))
const mix=(a,b,f)=>a+(b-a)*f
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)}
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const unit=(yaw,pitch)=>[[cos(yaw),0,-sin(yaw)],[-sin(yaw)*sin(pitch),cos(pitch),-cos(yaw)*sin(pitch)],[sin(yaw)*cos(pitch),sin(pitch),cos(yaw)*cos(pitch)]]
export const idAt=(x,z)=>Math.round(clamp(4*x+96,0,N-1))+N*Math.round(clamp(4*z+96,0,N-1))
export function sample(h,x,z){
  const i=clamp(4*x+96,0,N-1.001),j=clamp(4*z+96,0,N-1.001),ix=i|0,iz=j|0,k=ix+N*iz
  return mix(mix(h[k],h[k+1],i-ix),mix(h[k+N],h[k+N+1],i-ix),j-iz)
}
const cache=new Map()
function color(c){
  if(typeof c!=='string')return c
  if(!cache.has(c)){const n=parseInt(c.slice(1),16);cache.set(c,[n>>>16,(n>>8)&255,n&255])}
  return cache.get(c)
}
export class Mesh {
  constructor(vertices=1536){
    this.data=new Float32Array(vertices*10);this.indices=null;this.rev=0;this.count=0
  }
  clear(){this.count=0;this.rev++}
  tri(a,b,c,clr,mat=0){
    let data=this.data
    if((this.count+3)*10>data.length){
      this.data=new Float32Array(data.length*2);this.data.set(data); data=this.data
    }
    const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],i=c[0]-a[0],j=c[1]-a[1],k=c[2]-a[2]
    let nx=y*k-z*j,ny=z*i-x*k,nz=x*j-y*i
    const l=1/(sqrt(nx*nx+ny*ny+nz*nz)||1)
    nx*=l;ny*=l;nz*=l
    const col=color(clr)
    let o=this.count*10
    for(let n=0;n<3;n++){
      const p=n===0?a:n===1?b:c
      data[o++]=p[0];data[o++]=p[1];data[o++]=p[2]
      data[o++]=nx;data[o++]=ny;data[o++]=nz
      data[o++]=col[0]/255;data[o++]=col[1]/255;data[o++]=col[2]/255;data[o++]=p[3]??mat
    }
    this.count+=3
  }
  quad(a,b,c,d,col,mat){this.tri(a,b,c,col,mat);this.tri(a,c,d,col,mat)}
}
function grid(mat){
  const m=new Mesh(N*N),idx=new Uint32Array((N-1)*(N-1)*6)
  m.indices=idx;m.count=N*N
  for(let z=0,k=0,j=0;z<N;z++)for(let x=0;x<N;x++,k++){
    m.data[k*10]=x*.25-24;m.data[k*10+2]=z*.25-24;m.data[k*10+4]=1;m.data[k*10+9]=mat
    if(x&&z){idx[j++]=k-N-1;idx[j++]=k-1;idx[j++]=k;idx[j++]=k;idx[j++]=k-N;idx[j++]=k-N-1}
  }
  return m
}
export class Camera{
  constructor(){this.params=new Float32Array(64);this.reset();this.resize(1280,800)}
  reset(){this.x=0;this.z=0;this.yaw=.407;this.pitch=.723;this.zoom=1}
  resize(w,h){
    this.w=w;this.h=h
    const tall=clamp((h/w-1.14)*1.25,0,1)
    // In portrait put the incoming swell and starter boat above the island.
    // Preserve the same world-space target and orbit controls.
    this.viewYaw=this.yaw-(h>1.24*w?1.14:0)
    this.scale=min(w/(23.7-2.1*tall),h/(17.8+(h<535?1.22:0)))*this.zoom
    this.viewPitch=clamp(this.pitch+tall*.249,.31,1.51)
    this.axes=unit(this.viewYaw,this.viewPitch)
    this.target=[this.x,.64,this.z]
    this.offset=h*.468
  }
  update(){this.resize(this.w,this.h)}
  project(x,y,z){
    const p=[x-this.x,y-.64,z-this.z]
    return [this.w*.5+dot(p,this.axes[0])*this.scale,this.offset-dot(p,this.axes[1])*this.scale]
  }
  plane(px,py,y=.64){
    const a=(px-this.w*.5)/this.scale,b=((this.offset-py)/this.scale-(y-.64)*cos(this.viewPitch))/sin(this.viewPitch)
    return [this.x+cos(this.viewYaw)*a-sin(this.viewYaw)*b,this.z-sin(this.viewYaw)*a-cos(this.viewYaw)*b]
  }
  pick(px,py,w){
    const [bx,bz]=this.plane(px,py,0),v=this.axes[2],dx=v[0]/v[1],dz=v[2]/v[1]
    let a=-4,b=ceiling+3.2
    for(let y=b;y>=-4;y-=.15){
      if(y<=w.surface(bx+y*dx,bz+y*dz)){a=y;b=y+.15;break}
    }
    for(let k=0;k<6;k++){
      const t=(a+b)/2
      if(t>w.surface(bx+t*dx,bz+t*dz))b=t;else a=t
    }
    return {x:bx+a*dx,z:bz+a*dz,y:a}
  }
  uniforms(world,night=0){
    this.update()
    const p=this.params
    function row(i,v,k,shift,center=[0,0,0]){
      p[i]=v[0]*k;p[i+1]=v[1]*k;p[i+2]=v[2]*k;p[i+3]=shift-dot(v,center)*k
    }
    const [r,u,v]=this.axes
    // Project both screen axes down to the seabed. Include relief so the
    // near side of a raised bank and the far side of the sea always fit.
    const horiz=.5*this.w/this.scale
    const fore=max(this.offset/this.scale+4.05*u[1],(this.h-this.offset)/this.scale+1.35*u[1])/v[1]
    const reach=max(abs(this.x)+abs(r[0])*horiz+abs(r[2])*fore,
                    abs(this.z)+abs(r[2])*horiz+abs(r[0])*fore)+.5
    world.extend(reach)
    row(0,r,2*this.scale/this.w,0,this.target);row(4,u,2*this.scale/this.h,1-2*this.offset/this.h,this.target)
    row(8,v,-.5/max(50,fore+10),.5,this.target)
    const [lx,ly,lz]=unit(-1.905,.90)
    row(12,lx,1/31,0);row(16,ly,1/31,0);row(20,lz,-1/90,.5)
    row(24,lz,1,world.time);row(28,v,1,night)
    p.fill(0,32)
    let n=32
    for(const obj of world.objects)if(obj.kind==='torch'&&n<64&&world.height(obj.x,obj.z)<obj.anchor+1.58){
      p.set([obj.x,obj.anchor+1.66,obj.z,1],n);n+=4
    }
    return p
  }
}
export const layouts=['Island','Beach','Lagoon','Atoll','Creek','Barrier','Delta','Spit','Tombolo','Cove']
export function elevation(layout,x,z,seed){
  const phase=seed*.03218
  const f=sin(x*.87+z*.54+phase)*.29+cos(x*1.28-z*.37+phase*1.6)*.18+.43*sin(.27*x+.51*z+phase*.61)+.105*sin(2.5*x+1.1*z+phase)
  const r=hypot(x,z*1.17)
  let d=10-r
  switch(layout){
    case 'Beach':d=5.4-x+1.1*sin(z*.41);break
    case 'Lagoon': d=min(9-x+cos(.38*z),max(hypot(x-2,z*1.23)-4.9,2-x),max(abs(z)-1.7,4-x));break
    case 'Atoll': d=min(12-r,r-4.8,max(abs(x+2)-1.8,1-z));break
    case 'Creek':d=min(12-x,abs(z-2.9*sin(x*.39))-2.38);break
    case 'Barrier':d=max(1-x+sin(z*.51),2.6-abs(x-8+.98*sin(z*.34))-max(0,abs(z)-9));break
    case 'Delta':d=min(7-x,max(-x-4,abs(abs(z+1.9*sin(.3*x))-.31*(x+4))-1.34));break
    case 'Spit': d=max(-5-x,3.1-abs(z-3*sin(x*.29))-max(0,x-10));break
    case 'Tombolo': d=max(6.1-hypot(x+8,z),5.8-hypot(x-8,z),1.5-abs(z-.7*sin(x*.6))-max(0,abs(x)-8));break
    case 'Cove':d=max(1.6-x+cos(z*.61),abs(z)-8.5-max(0,x-5));break
  }
  d+=f
  const bump=.6*sin(x*.56+phase)*cos(z*.61+phase)+.4*sin(x*1.43-z*.72)
  return d>=0 ? .955*(1-Math.exp(-d*.92))+.055*bump+.10*smooth(3,6,d)*cos(.53*z)*sin(.35*x) :
    max(-3.3,d*(.28+.116*smooth(0,4,-d))+.115*bump*smooth(0,2,-d))
}
export function dist(obj,x,z){
  if(obj.x2==null)return hypot(obj.x-x,obj.z-z)
  const dx=obj.x2-obj.x,dz=obj.z2-obj.z
  const t=clamp(((x-obj.x)*dx+(z-obj.z)*dz)/(dx*dx+dz*dz||1),0,1)
  return hypot(x-obj.x-dx*t,z-obj.z-dz*t)
}
export const objectHeight={tower:2.51,wall:1.24,arch:1.68,bridge:.23,torch:1.58,chest:.8,decor:1.88,shell:.16,star:.11}
export function baseAt(o,x,z){
  if(o.x2==null)return o.anchor
  const u=o.x2-o.x,v=o.z2-o.z
  const t=clamp(((x-o.x)*u+(z-o.z)*v)/(u*u+v*v||1),0,1)
  return mix(o.anchor,o.anchor2,t)
}
export const radius={tower:1.05,wall:.38,arch:1.25,decor:1.09,bridge:.66,boat:.68,torch:.23,chest:.54,star:.33,shell:.29,crab:.39}
function cells(x,z,x2,z2,r,cb){
  const a=max(0,floor((min(x,x2)-r)*4+96)),b=min(192,Math.ceil((max(x,x2)+r)*4+96))
  const c=max(0,floor((min(z,z2)-r)*4+96)),d=min(192,Math.ceil((max(z,z2)+r)*4+96))
  for(let j=c;j<=d;j++)for(let i=a;i<=b;i++)cb(i+N*j,i*.25-24,j*.25-24)
}
export class World{
  constructor(config={layout:'Island',seed:7241,starter:true,sand:0}){
    this.scene=[grid(3),new Mesh(210000),new Mesh(24000),new Mesh(7500),grid(4),new Mesh()]
    this.h=new Float32Array(N*N)
    this.ocean=new Ocean(this.h,N,DX)
    this.bed=new SandBed(this.ocean)
    this.erosion=true
    this.terrainInterval=.125
    this.shade=new Float32Array(N*N)
    this.shadeTop=new Float32Array(N*N)
    this.tops=new Float32Array(N*N)
    this.fixed=new Array(N*N)
    this.drawHeight=new Float32Array(N*N)
    this.waterline=new Float32Array(N*N)
    this.lastHull=new WeakMap()
    this.height=(x,z)=>sample(this.h,x,z)
    this.surface=(x,z)=>sample(this.h,x,z)+sample(this.ocean.depth,x,z)
    this.brushTop=(x,z)=>max(this.surface(x,z),this.tops[idAt(x,z)])
    this.generate(config)
  }
  extend(extent){
    if(extent<=EXT){this.scene.length=6;return}
    this.coast??=new Coast(Mesh,this.config,elevation)
    this.coast.prepare(this.scene,this.ocean,extent)
  }
  generate(config){
    this.coast=null;this.scene.length=6
    this.config={...config}
    const {layout,seed,starter}=config
    this.objects=[];this.time=0;this.particles=[];this.falls=[];this.bed.reset()
    for(let n=0;n<N*N;n++)this.h[n]=elevation(layout,n%N/4-24,(n/N|0)/4-24,seed)
    this.base=this.h.slice()
    const add=(kind,x,z,yaw=0,scale=1)=>this.objects.push({kind,x,z,yaw,scale})
    if(starter){
      let X=0,Z=0,best=-Infinity
      if(layout!=='Island'){
        for(let z=-9;z<=8;z++)for(let x=-10;x<=5;x++){
          let lowest=2
          for(let i=-4;i<=4;i++)for(let j=-3;j<=3;j++)lowest=min(lowest,this.height(x+i,z+j))
          let score=lowest-hypot(x,z)*.053
          if(score>best){best=score;X=x;Z=z}
        }
      }
      const a=3.15,b=2.45
      cells(X,Z,X,Z,6.4,(i,x,z)=>{
        const d=max(abs(x-X)-4.2,abs(z-Z)-3.48)
        this.h[i]=mix(this.h[i],.953+.017*cos(x)*sin(z),1-smooth(0,1.65,d))
      })
      const line=(x,z,x2,z2)=>this.objects.push({kind:'wall',x:X+x,z:Z+z,x2:X+x2,z2:Z+z2})
      line(-a,-b,a,-b);line(-a,-b,-a,b);line(a,-b,a,b);line(-a,b,-1.16,b);line(1.16,b,a,b)
      for(const x of [-a,a])for(const z of [-b,b])add('tower',X+x,Z+z,0,z<0?1.085:1)
      add('arch',X,Z+b)
      add('torch',X-1.28,Z+b+.68);add('torch',X+1.28,Z+b+.68)
      if(layout==='Island'){
        add('decor',5.94,-.6,-.33,.94)
        add('boat',10.75,-3.1,-.72,1.16)
        add('crab',-2.18,4.47,.36,.91)
        add('chest',-1.52,-.92,.88,.74)
      }
    }
    const spots=[[-4.8,3.05],[2.22,5.4],[6.1,3.2],[-5.1,-2.9],[-.75,6.26],[4.92,-3.2]]
    for(let j=0;j<6;j++){
      for(let k=0;k<66;k++){
        const t=j*1.13+k*2.64+seed,a=4.8+k*.14
        const [x,z]=layout==='Island'&&!k?spots[j]:[a*cos(t),a*sin(t)]
        if(this.height(x,z)>.09&&!this.objects.some(o=>dist(o,x,z)<radius[o.kind]+.5)){
          add(j%2?'star':'shell',x,z,j*2.4,1.1);this.objects.at(-1).prize=true;break
        }
      }
    }
    const stars=layout==='Island'?[[-3.12,6.73],[6.74,4.43],[8.84,-1.61],[-8.88,2.86],[1.2,-7.07]]:[[-6,4],[2,-3],[4,6],[-2,9],[7,-8],[-3,0],[6,-4],[9,1]]
    for(const [x,z] of stars){
      if(this.height(x,z)>-.25&&!this.objects.some(o=>dist(o,x,z)<radius[o.kind]+.5)){
        add('star',x,z,x*.56,.75);this.objects.at(-1).prize=true
      }
    }
    this.rebuild(true);this.ocean.reset();this.dynamic()
  }
  // Saves persist the beach at rest. Sediment still in the water and
  // falling debris are returned to the bed when taking the snapshot.
  rested(){
    const h=this.h.slice()
    this.bed.grains.compact(h)
    for(const f of this.falls)for(const piece of f.debris)this.deposit(piece,1,h)
    return h
  }
  snapshot(){return {config:{...this.config},h:this.rested(),objects:this.objects.map(o=>({...o}))}}
  restore(s,keepWave=false){
    if(s.config.seed!==this.config.seed||s.config.layout!==this.config.layout)this.generate(s.config)
    if(s.config.sand!==this.config.sand)this.coast=null
    this.config={...s.config};this.objects=s.objects.map(o=>({...o}));this.h.set(s.h)
    this.particles=[];this.falls=[];this.bed.reset()
    this.rebuild(true)
    if(!keepWave)this.ocean.reset()
    this.dynamic()
  }
  rebuild(full=false){
    const {h,shade,ocean,scene,objects}=this
    const m=scene[2];m.clear()
    this.bed.reanchor=false
    ocean.barrier.fill(-10);shade.fill(0);this.shadeTop.fill(-10)
    this.tops.fill(-10);this.fixed.fill(null)
    for(const o of objects){
      const {kind,x,z,x2,z2,yaw=0,scale=1}=o
      if(kind==='boat'||kind==='crab')continue
      // A rebuild changes which parts are covered, never the placement plane.
      // Older tower saves already have a foundation sample. Other legacy
      // objects acquire their missing placement coordinates once on load.
      o.anchor??=o.base??this.height(x,z)
      this.bed.mark(o)
      if(x2!=null)o.anchor2??=this.height(x2,z2)
      const y=o.anchor
      if(kind==='tower'){
        o.drawnDamage=o.damage||0
        model(m,kind,x,y-o.drawnDamage*.12,z,yaw,scale,0,o.leanX,o.leanZ,o.drawnDamage)
      }else if(kind==='wall'||kind==='bridge'){
        const f=kind==='wall'?wall:bridge
        f(m,x,y,z,x2,o.anchor2,z2)
      }else model(m,kind,x,y,z,yaw,scale)
      const r=radius[kind]*scale
      cells(x,z,x2??x,z2??z,r+1,(i,a,b)=>{
        const d=dist(o,a,b)
        const delta=kind==='arch'?abs((a-x)*cos(yaw)-(b-z)*sin(yaw)):0
        const edge=kind==='arch'?abs((a-x)*sin(yaw)+(b-z)*cos(yaw)):0
        const top=baseAt(o,a,b)+objectHeight[kind]*scale
        const footprint=kind==='arch'?delta<1.26&&edge<.44:d<r*(kind==='tower'?.94:1)
        if(footprint&&top>this.tops[i]){
          this.tops[i]=top;this.fixed[i]=o
        }
        // The water solver takes max(sand, sill). Both refer to absolute
        // elevations, so a submerged or buried wall cannot grow a new crest.
        if(kind==='wall'&&d<.36||kind==='tower'&&d<r*.92||kind==='arch'&&delta>.65&&footprint){
          ocean.barrier[i]=max(ocean.barrier[i],top)
        }
        this.shadeTop[i]=max(this.shadeTop[i],min(top,baseAt(o,a,b)+.47))
        const ao=kind==='arch'&&delta<.65?.12:kind==='decor'?.094:.21
        shade[i]=max(shade[i],ao*(1-smooth(r*.55,r+.61,d)))
      })
    }
    this.ground()
    if(full){
      const m=scene[1];m.clear()
      nature(m,{...this.config,heightAt:this.height,blocked:(x,z)=>{
        const k=idAt(x,z)
        return shade[k]>.019||abs(this.base[k]-h[k])>.16
      }})
    }
  }
  ground(){
    this.bed.render=false
    const {scene,shade,drawHeight:h}=this,m=scene[0],v=m.data
    const layer=this.bed.layer
    this.bed.hasLayer=this.bed.grains.n>0
    if(!this.bed.hasLayer)h.set(this.h)
    else for(let i=0;i<h.length;i++){
      const sum=layer[i]*4+(layer[i-1]||0)+(layer[i+1]||0)+(layer[i-N]||0)+(layer[i+N]||0)
      h[i]=this.h[i]+min(.25,.116*sum)
    }
    const sand=sandColors[this.config.sand]||sandColors[0]
    for(let i=0;i<h.length;i++){
      const q=i*10,j=i%N
      const a=h[j?i-1:i]-h[j<N-1?i+1:i], b=h[i>=N?i-N:i]-h[i<h.length-N?i+N:i]
      const l=1/sqrt(a*a+b*b+.25)
      v[q+1]=h[i];v[q+3]=a*l;v[q+4]=.5*l;v[q+5]=b*l
      const occlusion=shade[i]?(1-smooth(this.shadeTop[i]-.18,this.shadeTop[i]+.14,h[i]))*shade[i]:0
      const f=(1-occlusion)*(.91+.09*smooth(.06,.43,h[i]))*(1+.02*sin(i*1234.62))
      const t=smooth(-.13,-2.85,h[i])
      v[q+6]=f*mix(sand[0],.27,t);v[q+7]=f*mix(sand[1],.73,t);v[q+8]=f*mix(sand[2],.76,t)
    }
    m.rev++
  }
  // Release a conserved number of grains as the compacted chunks disintegrate.
  // Replay the same emission sites into a copy when saving in mid-collapse.
  deposit(f,fraction,h=this.h){
    const {x,z,dx,dz,scale:r}=f,g=this.bed.grains
    const end=Math.round(f.total*fraction)
    for(let j=f.released;j<end;j++){
      const angle=2.399963*j+f.seed,rad=sqrt((j*.75487766)%1)*r
      const radius=.029+.021*((j*.618034+f.seed*.123)%1)
      const u=cos(angle)*rad,v=sin(angle)*rad
      const a=clamp(x+u,-23.54,23.54),b=clamp(z+v,-23.54,23.54)
      if(h===this.h&&g.n>=8350&&f.span){f.released=j;return}
      if(h!==this.h||g.n>=8350){
        g.pack(h,a,b,g.massScale*radius**3)
      }else{
        const y=max(this.height(a,b)+.05,f.y)+r*g.random()*.17
        g.spawn(a,y,b,u*.68+dx*.19,g.random()*.24-.16,v*.68+dz*.19,radius,this.ocean.wet[idAt(a,b)])
      }
    }
    if(h===this.h)f.released=end
  }
  collapse(o){
    const {x,z,yaw=0,scale=1}=o,n=hypot(o.leanX,o.leanZ)
    const dx=n?o.leanX/n:1,dz=n?o.leanZ/n:0
    const f={x,z,y:o.anchor-.12,yaw,scale,dx,dz,seed:idAt(x,z),start:this.time}
    f.parts=fractures(f,this.height)
    f.debris=f.parts.slice(0,10).map((p,i)=>({
      x:x+(p.px+p.vx*p.hit)*scale,z:z+(p.pz+p.vz*p.hit)*scale,
      y:f.y+(p.Y+p.vy*p.hit-4.9*p.hit*p.hit)*scale,dx:p.vx,dz:p.vz,
      scale:(i<4?.58:.42)*scale,impact:p.impact,span:p.span,
      seed:f.seed+i*53,total:Math.round((i<4?665:315)*scale**3),released:0
    }))
    f.debris.push({x,z,y:f.y+.16,dx,dz,scale,impact:.24,span:.37,seed:f.seed+919,
      total:Math.round(1350*scale**3),released:0})
    f.duration=max(...f.parts.map(p=>p.impact+p.span))
    this.falls.push(f)
    this.objects.splice(this.objects.indexOf(o),1)
    this.rebuild()
    this.onEvent?.('collapse',o)
  }
  breach(o,t){
    const u=o.x2-o.x,v=o.z2-o.z,len=hypot(u,v)||1
    const lo=max(0,t-.73/len),hi=min(1,t+.73/len)
    const rem=(a,b)=>{
      if((b-a)*len<.52)return
      const foot=o.foot.slice()
      const count=max(1,Math.ceil((b-a)*len/.52))
      this.objects.push({kind:'wall',x:o.x+u*a,z:o.z+v*a,x2:o.x+u*b,z2:o.z+v*b,placed:o.placed,
        anchor:mix(o.anchor,o.anchor2,a),anchor2:mix(o.anchor,o.anchor2,b),
        foot:Array.from({length:count},(_,k)=>foot[min(foot.length-1,floor(mix(a,b,(k+.5)/count)*foot.length))])})
    }
    this.objects.splice(this.objects.indexOf(o),1)
    rem(0,lo);rem(hi,1)
    const x=o.x+u*t,z=o.z+v*t
    this.deposit({x,z,y:this.height(x,z),dx:-v/len,dz:u/len,scale:.63,seed:idAt(x,z),total:1060,released:0},1)
    this.rebuild()
    this.onEvent?.('breach',o)
  }
  step(dt,waves,edit=false){
    for(const o of this.objects)if(o.kind==='boat'){
      let prev=this.lastHull.get(o)
      if(!prev){prev={};this.lastHull.set(o,prev)}
      prev.x=o.x;prev.z=o.z;prev.y=this.surface(o.x,o.z)
      prev.yaw=o.yaw;prev.gx=o.slopeX||0;prev.gz=o.slopeZ||0
    }
    this.time+=dt;this.ocean.step(dt,waves)
    if(this.erosion||this.bed.grains.n)this.bed.update(this,dt,edit)
    for(let j=this.falls.length-1;j>=0;j--){
      const f=this.falls[j],age=this.time-f.start
      for(const chunk of f.debris){
        if(age<chunk.impact||chunk.released===chunk.total)continue
        this.deposit(chunk,smooth(0,chunk.span,age-chunk.impact))
      }
      if(age>=f.duration&&f.debris.every(o=>o.released===o.total)){
        this.falls.splice(j,1);this.rebuild(true)
      }
    }
    this.breakers()
    for(const o of this.objects){
      if(o.kind!=='boat')continue
      const sea=this.ocean,{x,z,scale:r=1}=o
      const depth=sample(sea.depth,x,z)
      if(depth<.07){
        o.vx=o.vz=0
        o.slopeX=o.slopeZ=0
        continue
      }
      // Drag couples the hull to the local current. A breaking crest
      // catches the hull quickly, then it coasts and follows the backwash.
      const crest=sample(sea.crest,x,z),f=1-Math.exp(-dt*(2.65+4*crest))
      const drive=.55+.31*crest
      const u=clamp(sample(sea.vx,x,z),-2.1,2.1),v=clamp(sample(sea.vz,x,z),-2.1,2.1)
      o.vx=mix(o.vx||0,drive*u,f)
      o.vz=mix(o.vz||0,drive*v,f)
      o.yaw+=dt*(.115*sin(this.time*.5+z*.29)+.064)
      const sx=sin(o.yaw),sz=cos(o.yaw)
      const a=x+dt*(.145*sx+o.vx),b=z+dt*(.145*sz+o.vz)
      const clear=(x,z,afloat)=>{
        const k=idAt(x,z)
        return sea.barrier[k]<-.25&&(afloat||sea.depth[k]>.075)
      }
      const bottom=this.height(x,z)
      const safe=(a,b)=>{
        if(abs(a)>=23||abs(b)>=23||!clear(a,b,false))return false
        // If the falling water has grounded an end of the hull, the
        // keel can still slide down the beach with the receding flow.
        const outward=this.height(a,b)<bottom
        return clear(a+.67*r*sx,b+.67*r*sz,outward)&&clear(a-.56*r*sx,b-.56*r*sz,outward)
          &&clear(a+.32*r*sz,b-.32*r*sx,outward)&&clear(a-.32*r*sz,b+.32*r*sx,outward)
      }
      if(safe(a,b)){o.x=a;o.z=b}
      else{
        // Slide along an obstruction. Never drag the boat through a wall.
        if(safe(x,b))o.z=b
        else if(safe(a,z))o.x=a
        o.vx*=.6;o.vz*=.6;o.yaw+=dt*.93*smooth(.07,.27,depth)
      }
      const span=.63*r
      const slope=(dx,dz)=>{
        const high=this.surface(o.x+dx,o.z+dz),low=this.surface(o.x-dx,o.z-dz)
        return clamp((high-low)/(2*span),-.46,.46)
      }
      const tilt=1-Math.exp(-8.2*dt)
      o.slopeX=mix(o.slopeX||0,slope(span,0),tilt)
      o.slopeZ=mix(o.slopeZ||0,slope(0,span),tilt)
    }
  }
  breakers(){
    const s=this.ocean
    if(s.breaking<.02)return
    // Sparse droplets peel off the steepest advancing parts of a breaker.
    // Rotate the samples each step to avoid a fixed lattice of spray.
    for(let i=(s.time*24|0)*13%29;i<this.h.length&&this.particles.length<54;i+=29){
      if(s.crest[i]<.47||this.h[i]<-1.55)continue
      const u=s.vx[i],v=s.vz[i]
      if(u*u+v*v<.62)continue
      const x=(i%N)*DX-EXT,z=(i/N|0)*DX-EXT
      const speed=1.15+Math.random()*.72
      this.particles.push({x,z,y:this.h[i]+s.depth[i]+.04,
        dx:u*speed+Math.random()*.45-.22,dz:v*speed+Math.random()*.45-.22,
        dy:.49+Math.random()*.69,t:this.time,col:'#edffff',size:.008+.009*Math.random()})
    }
  }
  spray(x,z,col){
    const y=this.surface(x,z)+.035
    for(let k=0;k<3;k++){
      const a=Math.random()*6.28,r=.27+.35*Math.random()
      this.particles.push({x,z,y,dx:cos(a)*r,dz:sin(a)*r,dy:.8+Math.random()*.67,col,size:.014,t:this.time})
    }
    if(this.particles.length>120)this.particles.splice(0,this.particles.length-120)
  }
  dynamic(alpha=1){
    if(this.bed.render){
      if(this.bed.reanchor)this.rebuild()
      else this.ground()
    }
    const {scene,ocean:o,h,time:t}=this,wm=scene[4],v=wm.data
    // A signed layer gives the waterline a continuous sub-cell position.
    // Filter only the last few centimetres, leaving the solver untouched.
    const line=this.waterline
    for(let i=0;i<h.length;++i)line[i]=clamp(1.4*o.depth[i]-.032,-.032,.16)
    for(let i=0;i<h.length;i++){
      const j=i*10,d=o.depth[i]
      let film=d
      if(d<.14&&i>N&&i<h.length-N-1&&i%N!==0&&i%N!==N-1){
        const near=line[i-1]+line[i+1]+line[i-N]+line[i+N]
        const far=line[i-N-1]+line[i-N+1]+line[i+N-1]+line[i+N+1]
        const avg=(4*line[i]+2*near+far)/16
        film=mix(avg,d,smooth(.02,.14,d))
        if(o.barrier[i]>h[i]&&d<.002)film=-.032
      }
      const y=h[i]+d
      v[j+1]=h[i]+max(.002,film)
      // Store sand moisture between the two components of the gradient.
      v[j+4]=o.wet[i]
      // Differentiate the free surface, excluding dry banks from the slope.
      // The renderers normalize the interpolated vectors after projection.
      if(d>.002){
        const l=i%N&&o.depth[i-1]>.002?h[i-1]+o.depth[i-1]:y
        const r=i%N<N-1&&o.depth[i+1]>.002?h[i+1]+o.depth[i+1]:y
        const a=i>=N&&o.depth[i-N]>.002?h[i-N]+o.depth[i-N]:y
        const b=i<h.length-N&&o.depth[i+N]>.002?h[i+N]+o.depth[i+N]:y
        v[j+3]=(l-r)*2;v[j+5]=(a-b)*2
      }else v[j+3]=v[j+5]=0
      v[j+6]=film;v[j+7]=o.foam[i];v[j+8]=o.crest[i]
      v[j+9]=4+this.bed.turbidity[i]
    }
    wm.rev++
    const m=scene[3];m.clear()
    fish(m,t,this.height)
    for(const o of this.objects){
      const {x,z,kind,yaw=0,scale=1}=o
      if(kind==='crab'){
        const a=x+.58*sin(t*.84+z),b=z+sin(t*.9)*.14
        model(m,kind,a,this.height(a,b),b,yaw+.18*cos(t*1.3),scale,t)
      }else if(kind==='torch'){
        if(this.height(x,z)>=o.anchor+1.58)continue
        const h=o.anchor+1.68
        const r=.068+.018*sin(14*t+x)
        for(let i=0;i<6;i++){
          const a=i*PI/3,b=a+PI/3
          m.tri([x+r*cos(a),h,z+r*sin(a)],[x+r*cos(b),h,z+r*sin(b)],[x+.042*cos(t*10),h+r*3,z],'#ffe887')
        }
      }
    }
    this.particles=this.particles.filter(p=>t-p.t<.49)
    for(const p of this.particles){
      const dt=t-p.t,r=p.size*(1-dt*2),x=p.x+dt*p.dx,z=p.z+dt*p.dz,y=p.y+dt*(p.dy-6.5*dt)
      m.tri([x-r,y,z],[x+r,y,z+r],[x,y+r*2,z-r],p.col)
    }
    for(const f of this.falls)collapsingTower(m,f,t-f.start,this.height)
    this.hullStart=m.count
    this.hulls(alpha)
  }
  hulls(alpha){
    this.bed.grains.render(this.scene,alpha,sandColors[this.config.sand]||sandColors[0])
    // Keep the hulls on the interpolated water between physics steps.
    const m=this.scene[3]
    m.count=this.hullStart
    for(const o of this.objects)if(o.kind==='boat'){
      const p=this.lastHull.get(o),f=p?alpha:1
      const x=mix(p?.x??o.x,o.x,f),z=mix(p?.z??o.z,o.z,f)
      const surface=this.surface(o.x,o.z),y=mix(p?.y??surface,surface,f)
      const yaw=mix(p?.yaw??o.yaw,o.yaw,f)
      const gx=mix(p?.gx||0,o.slopeX||0,f),gz=mix(p?.gz||0,o.slopeZ||0,f)
      model(m,'boat',x,y+.016*sin(3*this.time+x),z,yaw,o.scale,this.time,gx,gz)
    }
    if(m.count>this.hullStart)m.rev++
  }
  // Wrap the stroke around the occupied footprint. The central part of the
  // mound is supported by the structure, with loose grains on its flanks.
  cover(x,z){
    const k=idAt(x,z),o=this.fixed[k]
    if(!o)return 0
    const scale=o.scale||1
    const crest=this.tops[k]+(o.kind==='tower'?1.5*scale:0)
    return min(1.12,radius[o.kind])*scale*(1-smooth(crest+.55,crest+1.35,this.height(x,z)))
  }
  strokeMargin(tool,x,z){
    const o=this.fixed[idAt(x,z)]
    if(!o||tool!=='raise'&&!(tool==='dig'&&this.height(x,z)>baseAt(o,x,z)+.035))return 0
    return this.cover(x,z)*(o.kind==='tower'?1.92:1.35)
  }
  bucketHeight(x,z){
    return this.brushTop(x,z)+.62
  }
  pour(x,z,r,dt){
    const g=this.bed.grains,cover=this.cover(x,z)
    // Fill the space around immovable pieces as packed sand. A narrow loose
    // stream alone would slide off the collision sill, leaving a permanent
    // hole under the mound. The spill on the bank still rolls and settles.
    if(cover){
      this.sculpt('raise',x,z,r,dt*(.56+.36*r),false)
      this.bed.render=true
    }
    const width=r*.27,amount=Math.round((cover?720:2480)*r*dt)
    const top=this.bucketHeight(x,z)
    for(let n=0;n<amount&&g.n<8050;n++){
      const t=g.random()*2*PI,d=cover*1.07+width*sqrt(g.random())
      const a=x+d*cos(t),b=z+d*sin(t)
      if(abs(a)>23.52||abs(b)>23.52||this.height(a,b)>ceiling-.12)continue
      const y=cover?this.height(a,b)+.14+.14*g.random():max(top-.14*g.random(),this.height(a,b)+.2)
      if(this.ocean.barrier[idAt(a,b)]>y)continue
      g.spawn(a,y,b,.22*(g.random()-.5),-1.18-g.random(),.22*(g.random()-.5),.024+.022*g.random())
    }
  }
  sculpt(tool,x,z,r,power,loose=true){
    const {h,ocean}=this
    const source=tool==='smooth'?h.slice():h
    const cover=this.strokeMargin(tool,x,z)
    cells(x,z,x,z,r+cover,(i,a,b)=>{
      if(abs(a)>23.64||abs(b)>23.64)return
      const d=(max(0,hypot(x-a,z-b)-cover*.31)/(r+cover*.69))**2
      if(d>1)return
      const w=(1-smooth(.12,1,d))*power
      if(tool==='smooth'){
        let sum=0
        for(let c=-1;c<=1;c++)for(let l=-1;l<=1;l++)sum+=source[i+c+l*N]
        h[i]=mix(h[i],sum/9,clamp(w*1.76,0,1))
      }else{
        const prev=h[i]
        h[i]=clamp(h[i]+(tool==='raise'?1:-1)*w,-3.45,ceiling)
        // Only the thin disturbed surface spills over the edge of a stroke.
        const g=this.bed.grains,raise=tool==='raise'
        if(this.erosion&&w>.01)this.bed.disturb(i)
        if(loose&&abs(a)<23.48&&abs(b)<23.48&&ocean.barrier[i]<=prev){
          let load=raise?min(.043,(h[i]-prev)*.13):min(.027,(prev-h[i])*.068)
          const top=raise?h[i]:prev,ax=(a-x)/r,az=(b-z)/r
          while(load>.004&&g.n<7700){
            const radius=.025+.024*g.random()
            if(g.massScale*radius**3>load)break
            const q=raise?.22:.82
            const mass=g.spawn(a+.22*(g.random()-.5),top+.036+g.random()*(raise?.085:.05),
              b+.22*(g.random()-.5),q*ax+.23*(g.random()-.5),raise?-.3*g.random():.14+g.random()*.18,
              q*az+.23*(g.random()-.5),radius,ocean.wet[i])
            if(raise)h[i]-=mass
            load-=mass
          }
        }
        // Lift submerged sand out of the water without creating a spire of fluid.
        if(ocean.depth[i]>.001&&h[i]>prev)ocean.depth[i]=max(0,ocean.depth[i]-(h[i]-prev)*.84)
      }
    })
  }
}
