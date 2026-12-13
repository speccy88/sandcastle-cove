// Height-equivalent sand thickness lives either on the bed or in the flow.
// A pickup, slump or deposition transfers the same volume between the two.
// The ocean solver continues to conserve the volume of water above the bed.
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
    this.sand=field()
    this.flow=field()
    this.force=field()
    this.change=field()
    this.turbidity=field()
    this.reset()
  }
  reset(){
    this.sand.fill(0);this.turbidity.fill(0);this.force.fill(0)
    this.time=0;this.redraw=0;this.moved=0;this.render=false;this.reanchor=false
  }
  settle(){
    const {h}=this.sea
    for(let i=0;i<h.length;i++)h[i]=min(3.72,h[i]+this.sand[i])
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
  // Track the substep peak at the swash line. Sediment is exchanged at
  // 8 Hz, but a short breaking crest can pass a cell in a single water step.
  sample(dt){
    const {N,h,depth:d,barrier,crest,vx,vz}=this.sea
    const m=this.margin,F=this.force
    for(let j=m;j<N-m;j++){
      const end=(j+1)*N-m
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
      }
    }
    this.time+=dt
    if(this.time<.125-1e-7)return 0
    const period=this.time;this.time=0
    return period
  }
  transport(dt){
    const {N,dx,h,depth:d,barrier,_qx:qx,_qz:qz,_dt}=this.sea
    const {sand:S,flow:B,change:H,force:F,turbidity:C,margin:m}=this
    const k=dt/_dt
    H.fill(0);B.fill(0)
    // Use the actual outgoing water fluxes, including reversals. Limit
    // the exported mass to what is present, even on a nearly dry cell.
    for(let j=m;j<N-m;j++){
      const end=(j+1)*N-m
      for(let i=j*N+m;i<end;i++){
        const power=F[i],water=d[i]
        if(power<=0&&S[i]===0)continue
        const pickup=max(0,min(.108*dt*power,.24-S[i],h[i]+3.43))
        H[i]-=pickup
        const load=S[i]+pickup
        const settled=load*(water<.018?1:min(1,dt*(.45+3.4/(1+power*8))))
        H[i]+=settled
        const remaining=load-settled
        if(remaining<.000005){H[i]+=remaining;continue}
        const x=i%N
        const l=x>m?max(0,-qx[i-1]):0,r=x<N-m-1?max(0,qx[i]):0
        const a=j>m?max(0,-qz[i-N]):0,b=j<N-m-1?max(0,qz[i]):0
        const total=l+r+a+b
        const mass=remaining*min(k/max(.045,water),.9/max(total,.00001))
        B[i]+=remaining-mass*total
        B[i-1]+=mass*l;B[i+1]+=mass*r;B[i-N]+=mass*a;B[i+N]+=mass*b
      }
    }
    // Only banks actively wetted by flow slump. Dry castles, tool marks
    // and quiet submerged slopes keep their shape.
    for(let j=m+1;j<N-m-1;j++){
      const end=(j+1)*N-m-1
      for(let i=j*N+m+1;i<end;i++){
        if(F[i]<.04)continue
        const amount=min(.14,dt*.91*F[i])
        for(let n=0;n<4;n++){
          const u=i+(n===0?-1:n===1?1:n===2?-N:N)
          if(barrier[u]>h[u])continue
          const drop=h[u]-h[i]-.81*dx
          if(drop<=0)continue
          const slide=min(.035,drop*amount)
          H[u]-=slide;H[i]+=slide*.65;B[i]+=slide*.35
        }
      }
    }
    let volume=0
    for(let i=m*N;i<N*(N-m);i++){
      if(H[i]!==0){
        const move=min(3.72-h[i],H[i])
        h[i]+=move;B[i]+=H[i]-move;volume+=abs(move)
      }
      S[i]=B[i]
      const tint=sat(S[i]*9/(d[i]+.24))*sat(d[i]*14)
      C[i]+=(tint-C[i])*(tint>C[i]?.76:.31)
    }
    this.moved+=volume*dx*dx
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
    h[foot]-=removed
    this.sand[sink]+=removed
    this.moved+=removed*this.sea.dx**2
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
    const tilt=hypot(tx,tz),old=o.damage||0
    const center=sat((o.base-h[this.index(x,z)]-.09)/(.78*r))
    o.damage=sat(max(center,(loss+1.38*tilt)/(sectors*.62)))
    o.leanX=tx/max(1,tilt)*.16*o.damage
    o.leanZ=tz/max(1,tilt)*.16*o.damage
    if(abs((o.drawnDamage||0)-o.damage)>.06)this.reanchor=true
    if(o.damage>=1)return 'collapse'
    if(old<.51&&o.damage>=.51)return 'warning'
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
  update(world,dt){
    const period=this.sample(dt)
    if(!period)return
    this.transport(period)
    for(let i=world.objects.length-1;i>=0;i--){
      const o=world.objects[i]
      if(o.kind==='tower'){
        const event=this.tower(o,period)
        if(event==='collapse')world.collapse(o)
        else if(event)world.onEvent?.(event,o)
      }else if(o.kind==='wall'){
        const gap=this.wall(o,period)
        if(gap>=0)world.breach(o,gap)
      }
    }
    this.force.fill(0)
    this.redraw+=period
    if(this.redraw>=world.terrainInterval&&(this.moved>.018||this.reanchor)){
      this.render=true;this.redraw=0;this.moved=0
    }
  }
}
