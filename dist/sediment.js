import { Grains } from './grains.js'
// Only packed sand is a height field. Water picks up whole grains and
// the contact solver decides when and where they join the bed again.
const {min,max,abs,hypot,sin,cos,PI,round,ceil}=Math
const sat=x=>max(0,min(1,x))
const sectors=16
const radial=Array.from({length:sectors},(_,n)=>[cos(n*2*PI/sectors),sin(n*2*PI/sectors)])

export class SandBed {
  constructor(sea){
    this.sea=sea
    const {N,dx}=sea
    this.margin=ceil(1.5/dx)
    this.index=(x,z)=>max(0,min(N-1,round(x/dx+(N-1)*.5)))+N*max(0,min(N-1,round(z/dx+(N-1)*.5)))
    const field=()=>new Float32Array(N*N)
    this.sand=field();this.layer=field()
    this.grains=new Grains(sea)
    this.loose=new Uint8Array(N*N)
    this.force=field()
    this.turbidity=field()
    this.reset()
  }
  reset(){
    this.grains.reset();this.loose.fill(0);this.disturbed=0
    this.layer.fill(0);this.sand.fill(0);this.turbidity.fill(0);this.force.fill(0)
    this.row=0;this.time=0;this.redraw=0;this.moved=0;this.render=false;this.reanchor=false
  }
  settle(){
    this.grains.compact(this.sea.h)
    this.reset()
  }
  mark(o){
    if(o.kind==='tower'&&!o.foot){
      const {x,z,scale:r=1}=o,{h}=this.sea
      o.foot=radial.map(([a,b])=>h[this.index(x+.79*r*a,z+.79*r*b)])
      o.base=h[this.index(x,z)]
    }
    if(o.kind==='wall'&&!o.foot){
      const len=hypot(o.x2-o.x,o.z2-o.z),n=max(1,ceil(len/.52))
      o.foot=Array.from({length:n},(_,i)=>{
        const f=(i+.5)/n
        return this.sea.h[this.index(o.x+(o.x2-o.x)*f,o.z+(o.z2-o.z)*f)]
      })
    }
  }
  // Shear removes whole grains, including on the return stroke. Fractional
  // pickup is stochastic rounding of grain count, never fractional mass.
  entrain(source,target,amount,side=0){
    const {h,N,dx,depth,vx,vz,crest}=this.sea,g=this.grains
    const limit=side===2?7100:side===3?6150:5150
    if(g.n>=limit||amount<=0)return
    const x=(target%N-(N-1)*.5)*dx,z=((target/N|0)-(N-1)*.5)*dx
    const sx=(source%N-(N-1)*.5)*dx,sz=((source/N|0)-(N-1)*.5)*dx
    const lift=min(1.4,crest[target]+.22*(vx[target]**2+vz[target]**2))
    // A scoured footing sheds grains at its wetted outer lip. An exposed
    // bank sheds them from its high side so they fall down the face.
    while(amount>0&&g.n<limit){
      const r=.025+.025*g.random(),mass=g.massScale*r*r*r
      if(h[source]<mass-3.45||amount<mass&&g.random()*mass>=amount)break
      const u=(side===3?sx+(x-sx)*.38:side===1?sx:x)+(g.random()-.5)*dx*.67
      const v=(side===3?sz+(z-sz)*.38:side===1?sz:z)+(g.random()-.5)*dx*.67
      const y=g.level(u,v)+r+min(depth[target],.034)*g.random()
      const impulse=side===3?2.3:side===1?1.65:side===2?.7:0
      const removed=g.spawn(u,y,v,.78*vx[target]+impulse*(x-sx)+.19*(g.random()-.5),
        (side===3?0:.04)+lift*(.12+.23*g.random()),.78*vz[target]+impulse*(z-sz)+.19*(g.random()-.5),r,this.sea.wet[target])
      if(!removed)break
      h[source]-=removed
      amount-=removed;this.moved+=removed*dx*dx
    }
  }
  disturb(i){
    const N=this.sea.N,L=this.loose
    L[i]=L[i-1]=L[i+1]=L[i-N]=L[i+N]=24
    this.disturbed=24
  }
  // Fresh cuts and piles avalanche grain by grain. Capillary adhesion
  // holds steeper damp banks, but disappears when a wave submerges them.
  relax(base){
    if(!this.disturbed||this.grains.n>=6150)return
    const {N,dx,h,barrier,wet,depth}=this.sea,L=this.loose
    this.disturbed--
    for(let i=2*N;i<h.length-2*N;i++){
      if(!L[i])continue
      L[i]--
      if(barrier[i]>h[i]||i%N<2||i%N>N-3)continue
      const damp=wet[i]*(1-sat(depth[i]*9)),sub=sat(depth[i]*8)
      const stable=dx*(.73+.48*damp-.18*sub)
      let drop=0,to=i
      for(let b=0;b<4;b++){
        const j=i+(b===0?-1:b===1?1:b===2?-N:N)
        if(barrier[j]>h[j])continue
        const excess=h[i]-h[j]-max(stable,base[i]-base[j]+.015)
        if(excess>drop){drop=excess;to=j}
      }
      if(drop>.009){
        this.entrain(i,to,min(.042,drop*.26),3)
        // Follow the scarp as it retreats past the original brush radius.
        if(drop>.11&&L[i]>1){
          for(let n=0;n<4;n++){
            const j=i+(n===0?-1:n===1?1:n===2?-N:N)
            if(h[j]>h[i]+stable)L[j]=max(L[j],L[i]-1)
          }
        }
      }
    }
  }
  wash(dt){
    const {N,h,dx,depth:d,barrier,crest,vx,vz}=this.sea
    const m=this.margin,F=this.force
    const start=this.row||0,rows=N-2*m
    // Rotate the sweep to share a bounded particle budget along the coast.
    this.row=(start+37)%rows
    for(let k=0;k<rows;k++){
      const j=m+(start+k)%rows,end=(j+1)*N-m
      for(let i=j*N+m;i<end;i++){
        const water=d[i]
        if(water<.016||water>2.1||barrier[i]>h[i]||h[i]<-1.55)continue
        const speed2=vx[i]*vx[i]+vz[i]*vz[i]
        const shear=max(0,speed2-.16)+.55*crest[i]
        if(shear<.02)continue
        const reach=sat((h[i]+water+.04)*1.32)
        const shoal=sat((h[i]+1.55)*1.35)*sat((2.1-water)*.85)
        const power=shear*shoal*min(1,water*4.5)*(.055+.945*reach*reach)
        F[i]=max(F[i],power)
        if(power>.002)this.entrain(i,i,.073*dt*power)
        if(power<.04||j===m||j===N-m-1)continue
        for(let n=0;n<4;n++){
          const u=i+(n===0?-1:n===1?1:n===2?-N:N)
          if(barrier[u]>h[u])continue
          const drop=h[u]-h[i]-.81*dx
          if(drop>0)this.entrain(u,i,min(.015,drop*dt*.73*power),1)
        }
      }
    }
  }
  // Undercut material from below the lip of a structure into the
  // adjacent current. Repacking that same ground restores support.
  scour(foot,toe,outer,dt){
    const {h}=this.sea,F=this.force
    const sink=F[toe]>=F[outer]?toe:outer
    if(F[sink]<.035||toe===foot||this.sea.barrier[toe]>h[toe])return
    if(!F[toe]&&this.sea.depth[toe]<.018)return
    const removed=min(.046,.236*dt*F[sink],max(0,h[foot]-h[sink]+.19)*.16)
    if(removed<=0)return
    this.entrain(foot,sink,removed,2)
  }
  tower(o,dt){
    const {x,z,scale:r=1}=o,{h}=this.sea
    let loss=0,tx=0,tz=0
    for(let k=0;k<sectors;k++){
      const [a,b]=radial[k],u=r*a,v=r*b
      const p=this.index(x+.79*u,z+.79*v)
      this.scour(p,this.index(x+1.13*u,z+1.13*v),this.index(x+1.32*u,z+1.32*v),dt)
      const missing=sat((o.foot[k]-h[p]-.015)/(.34*r))
      loss+=missing;tx+=missing*a;tz+=missing*b
    }
    // A one-sided cut tips the tower sooner than even settlement.
    const tilt=hypot(tx,tz)
    const center=sat((o.base-h[this.index(x,z)]-.09)/(.78*r))
    o.damage=sat(max(center,(loss+1.38*tilt)/(sectors*.62)))
    o.leanX=tx/max(1,tilt)*.16*o.damage
    o.leanZ=tz/max(1,tilt)*.16*o.damage
    if(abs((o.drawnDamage||0)-o.damage)>.06)this.reanchor=true
    if(o.damage>=1)return 'collapse'
  }
  wall(o,dt){
    const u=o.x2-o.x,v=o.z2-o.z,len=hypot(u,v)||1,a=-v/len,b=u/len
    const n=o.foot.length,h=this.sea.h
    for(let k=0;k<n;k++){
      const t=(k+.5)/n,x=o.x+u*t,z=o.z+v*t,p=this.index(x,z)
      for(const dir of [-1,1]){
        const dx=a*dir,dz=b*dir
        this.scour(p,this.index(x+.54*dx,z+.54*dz),this.index(x+.72*dx,z+.72*dz),dt*.74)
      }
      if(o.foot[k]-h[p]>.41)return t
    }
    return -1
  }
  update(world,dt,edit){
    const {grains:g,sand:S,turbidity:C}=this
    if(world.erosion)this.wash(dt)
    g.step(dt,world.erosion)
    this.moved+=g.volume
    g.load(S,this.layer)
    for(let i=0;i<S.length;i++){
      if(!S[i]&&!C[i])continue
      const d=this.sea.depth[i],t=sat(S[i]*6.6/(d+.29))*sat(d*12)
      C[i]+=(t-C[i])*(t>C[i]?.43:.15)
      if(C[i]<.0002)C[i]=0
    }
    this.time+=dt;this.redraw+=dt
    if(this.time>=.125-1e-7){
      if(world.erosion)this.relax(world.base)
      if(world.erosion&&!edit){
        for(let i=world.objects.length-1;i>=0;i--){
          const o=world.objects[i]
          if(o.kind==='tower'){
            if(this.tower(o,this.time)==='collapse')world.collapse(o)
          }else if(o.kind==='wall'){
            const gap=this.wall(o,this.time)
            if(gap>=0)world.breach(o,gap)
          }
        }
      }
      this.time=0;this.force.fill(0)
    }
    if(this.redraw>=world.terrainInterval&&(this.moved>.001||this.reanchor||g.n>90||this.hasLayer)){
      this.render=true;this.redraw=0;this.moved=0
    }
  }
}
