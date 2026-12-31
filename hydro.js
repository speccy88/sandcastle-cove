// Finite-volume water columns on the editable terrain. Each edge stores
// the signed volume transferred in a timestep, divided by the cell area.
// Only gradients above the shared sill accelerate the water. This keeps
// still water level over sloped ground and leaves isolated pits dry.
const { min, max, abs, sin, cos, exp } = Math
const T = 1/24, SPEED = 3.28, ANG = 2*Math.PI/5.65
const clamp01 = x=>min(1,max(0,x))
const ease = x=>x*x*(3-2*x)

// Spatial coefficients for both the incoming waves and the distant sea.
export function wavePhase(x,z,out,i=0){
  const phase=ANG*(.99*x+.14*z+.55*sin(.33*z)+.23*cos(.71*z))/SPEED
  const other=1.57*ANG*(.838*x-.546*z)/SPEED
  out[i]=cos(phase);out[i+1]=sin(phase)
  out[i+2]=cos(other);out[i+3]=sin(other)
}

// Short, peaked crests separated by long troughs. Subtract the mean
// of each harmonic group so a wave train doesn't raise the tide.
export function profile(s){
  const p=.5+.5*s,p2=p*p,p4=p2*p2,p8=p4*p4
  return .1*s+.40*(p2*p-.3125)+.85*(p8*p8-.13994993)
}

export function incidentLip(s,c,amp){
  return clamp01((s-.895)*11)*clamp01((c+.03)*6.4)*clamp01(amp*3.2)
}

// Spatial derivative of the incident profile, before changing direction.
export function incidentSlope(s,c){
  const p=.5+.5*s,p2=p*p,p4=p2*p2,p8=p4*p4
  return c*(.1+.6*p2+6.8*p8*p4*p2*p)*ANG/SPEED
}

function edge(a, b, sill, q, gravity, damp, shallow, limit) {
  const l = max(0,a-sill), r = max(0,b-sill)
  const h = (l+r)*.5
  if (h <= 0) return 0
  // Linearized shallow-water pressure. Bound wave speed to keep the
  // two-dimensional Courant number below 1/sqrt(2) in the deep ocean.
  q = q * (damp - shallow/(.075+h)) + min(limit,gravity*(h+.064))*(l-r)
  // At most one quarter of the upstream water can leave on any face.
  return min(l*.249, max(-r*.249, q))
}

export class Ocean {
  constructor(h,N,dx) {
    this.h = h
    this.N = N
    this.dx = dx
    const make = () => new Float32Array(N*N)
    this.barrier = make().fill(-10)
    this.depth = make()
    this.foam = make()
    this.wet = make()
    this.vx = make()
    this.vz = make()
    this._qx = make()
    this._qz = make()
    this._surf = make()
    this._sill = make()
    this._queue = new Int32Array(N*N)
    this._foamNext=make()
    this.crest=make()
    // Match the incident surface AND its horizontal flux in an open
    // boundary layer. Precompute phases for the initial offshore swell.
    this._phase=new Float32Array(4*N*N)
    this._gain=make()
    this._rim=new Int32Array(N*N)
    this._packet=make()
    this.swell=new Float32Array(4)
    let n=0
    const c=(N-1)*.5
    for(let j=0;j<N;j++)for(let i=0;i<N;i++){
      const k=j*N+i
      wavePhase((i-c)*dx,(j-c)*dx,this._phase,4*k)
      const distance=min(i,j,N-1-i,N-1-j)*dx
      if(distance>=3)continue
      this._gain[k]=ease(1-distance/3)
      this._rim[n++]=k
    }
    this._count=n
    this.reset()
  }

  reset() {
    this.swell.fill(0)
    this.amplitude=0
    this.time=0
    this._surge=-100
    this.breaking=0
    this._dt=T
    const {h,N,barrier,depth,wet,foam,vx,vz,_qx,_qz,_queue}=this
    for (const a of [depth,wet,foam,vx,vz,_qx,_qz,this.crest,this._foamNext]) a.fill(0)
    let head=0, tail=0
    // Flood from open sea only. Negative terrain in a sealed basin is dry.
    function fill(i) {
      if (h[i]<0 && barrier[i]<0 && !wet[i]) {
        depth[i]=-h[i]
        wet[i]=1
        _queue[tail++]=i
      }
    }
    for (let i=0; i<N; ++i) {
      fill(i); fill(N*(N-1)+i); fill(i*N); fill(i*N+N-1)
    }
    while (head<tail) {
      const i=_queue[head++], x=i%N
      if(x) fill(i-1)
      if(x<N-1) fill(i+1)
      if(i>=N) fill(i-N)
      if(i<N*(N-1)) fill(i+N)
    }
  }

  surge(strength=1) {
    if(this.time-this._surge<1.25-1e-6)return false
    this.strength=min(1.65,max(.5,strength))
    this._surge=this.time
    return true
  }

  // Build one shoreward packet off the beach over several steps. Its
  // positive pulse is paired with drawdown and a gentler return flow.
  // After launch the same solver handles refraction, run-up and walls.
  _launch(age,dt){
    const {N,dx,h,depth,barrier,_qx:qx,_qz:qz,_packet:p}=this
    const c=(N-1)*.5, fraction=ease(min(1,age/.46))-ease(max(0,(age-dt)/.46))
    const k=SPEED*dt/dx
    const left=max(1,Math.floor(c+5/dx)),right=min(N-1,Math.ceil(c+22/dx))
    for(let j=1;j<N-1;j++){
      const z=(j-c)*dx
      const offset=.16*z+.47*sin(.42*z)+.18*sin(.88*z)
      const slope=.16+.1974*cos(.42*z)+.1584*cos(.88*z)
      const center=16.6-offset-SPEED*age*Math.sqrt(1+slope*slope)
      const envelope=fraction*ease(clamp01((20-abs(z))/6))*(1+.085*sin(.53*z)+.042*cos(1.35*z))
      if(envelope<=0)continue
      const q=-k/Math.sqrt(1+slope*slope)
      for(let i=left;i<right;i++){
        const a=j*N+i,r=(i-c)*dx-center
        const mask=depth[a]>.05&&barrier[a]<-1?ease(clamp01((-h[a]-.21)/1.1)):0
        const lobe=r*(r<0?1.19:.68/(1+2*(this.strength-1)))
        const eta=mask*envelope*(1.19*this.strength*exp(-lobe*lobe)-.17*exp(-.56*(r+1.7)**2)-.24*exp(-.29*(r-3.28)**2))
        p[a]=max(-.2*depth[a],eta)
        depth[a]+=p[a]
        qx[a-1]+=q*.5*(p[a-1]+p[a])
        qz[a-N]+=q*slope*.5*(p[a-N]+p[a])
      }
    }
  }

  _boundary(waves,t,dt,initial){
    const {N,h,dx,depth:d,barrier,_qx:qx,_qz:qz,_phase:P,_gain,_rim,swell}=this
    const a=t*ANG-3.32, b=1.57*t*ANG+.94
    const scale=waves===2?.50:waves===1?.30:0
    this.amplitude=scale
    swell[0]=sin(a);swell[1]=cos(a);swell[2]=sin(b);swell[3]=cos(b)
    const count=initial?N*N:this._count,k=-SPEED*dt/dx
    for(let m=0;m<count;m++){
      const i=initial?m:_rim[m],j=4*i
      const x=i%N
      const w=initial?ease(clamp01(((x-(N-1)*.5)*dx-9)/4)):_gain[i]*min(1,dt/T)
      if(!w||h[i]>=0||barrier[i]>-.25||!d[i]&&!this.wet[i])continue
      const phase=swell[0]*P[j]+swell[1]*P[j+1]
      const primary=scale*profile(phase)
      const cross=.20*scale*(swell[2]*P[j+2]+swell[3]*P[j+3])
      const shoal=clamp01(-h[i]/.85)
      d[i]+=(max(0,(primary+cross)*shoal-h[i])-d[i])*w
      const lip=incidentLip(phase,swell[1]*P[j]-swell[0]*P[j+1],scale)*shoal
      this.crest[i]+=(lip-this.crest[i])*w
      if(x<N-1)qx[i]+=(k*shoal*(.99*primary+.838*cross)-qx[i])*w
      if(i<N*(N-1))qz[i]+=(k*shoal*(.14*primary-.546*cross)-qz[i])*w
    }
  }

  // A displacement impulse is applied to edge momentum, not water volume.
  splash(x,z,radius=.85,strength=1) {
    const {N,dx,depth,foam,_qx,_qz}=this
    const c=(N-1)*.5, cx=c+x/dx, cz=c+z/dx, r=max(radius/dx,1.5)
    const endX=min(N-2,Math.ceil(cx+r)), endZ=min(N-2,Math.ceil(cz+r))
    for (let j=max(0,Math.floor(cz-r));j<=endZ;++j) {
      for (let i=max(0,Math.floor(cx-r));i<=endX;++i) {
        const k=j*N+i, u=(i-cx)/r, v=(j-cz)/r
        if (depth[k] < .001) continue
        const f=max(0,1-u*u-v*v)
        const q=.56*strength*f*f*min(1,depth[k]*2.5)
        _qx[k]+=q*(u+.5/r)
        _qz[k]+=q*(v+.5/r)
        foam[k]=min(1,foam[k]+abs(strength)*f*.94)
      }
    }
  }

  step(dt=T,waves=1) {
    if (!(dt>0)) return
    const count=max(1,Math.ceil(dt/T-1e-7))
    for (let s=0;s<count;++s) this._advance(dt/count,waves)
  }

  _advance(dt,waves) {
    const {N,dx,h,barrier,depth:d,wet,foam,vx,vz,
      _qx:qx,_qz:qz,_surf:y,_sill:bed}=this
    const n=N*N, ratio=dt/T, t=this.time+=dt
    const drag=exp(-.072*dt)*dt/this._dt
    const friction=.008*ratio*dt/this._dt
    this._dt=dt
    const gravity=9.8*(dt/dx)**2, limit=min(.396,(SPEED*dt/dx)**2)
    const age=t-this._surge
    if(t===dt&&waves)this._boundary(waves,0,dt,true)
    if(age<.46+dt)this._launch(age,dt)
    for(let i=0;i<n;++i) {
      y[i]=h[i]+d[i]
      bed[i]=max(h[i],barrier[i])
    }
    for(let j=0;j<n;j+=N) {
      const end=j+N-1
      for (let i=j;i<=end;++i) {
        const a=y[i], b=bed[i]
        if (i<end) qx[i]=edge(a,y[i+1],max(b,bed[i+1]),qx[i],gravity,drag,friction,limit)
        if (i<n-N) qz[i]=edge(a,y[i+N],max(b,bed[i+N]),qz[i],gravity,drag,friction,limit)
      }
    }
    const inv=.5*dx/dt, fade=exp(-dt*2.05)
    const {crest,_foamNext:next,_gain}=this
    let impact=0
    for(let i=0;i<n;++i) {
      // The last column has zero outgoing flux, so qx[i-1] is also
      // correct for the first column of every row after the first.
      const l=i?qx[i-1]:0, u=i>=N?qz[i-N]:0
      const diff=l+u-qx[i]-qz[i]
      let water=max(0,d[i]+diff)
      // A thin film above high water soaks into sand, leaving damp sand.
      if (water<.15 && h[i]>.025) water=max(0,water-min(.021,.005+.028*h[i])*dt)
      d[i]=water
      if(water<.0002) {
        wet[i]=max(0,wet[i]-dt*.17)
        next[i]=crest[i]=0
        vx[i]=vz[i]=0
        continue
      }
      wet[i]=min(1,wet[i]+water*ratio*13)
      const invH=inv/max(.075,water)
      const ux=(l+qx[i])*invH, uz=(u+qz[i])*invH
      vx[i]=ux
      vz[i]=uz
      // A breaking lip appears on the rising face. Fast flow in shoals
      // leaves an aerated wake, transported downstream with the current.
      const speed=Math.sqrt(ux*ux+uz*uz)
      const rising=max(0,diff/dt)
      const shore=clamp01(1-water*7)*min(.71,.08+speed*.72+abs(diff)*15)
      // Concentrate the white lip on convex, advancing peaks. A raised
      // pool at rest and the receding face should not turn white.
      const curvature=i>N&&i<n-N-1?(4*y[i]-y[i-1]-y[i+1]-y[i-N]-y[i+N])/(dx*dx):0
      const elevation=water+h[i]
      const face=clamp01(6.8*(elevation-.032))*clamp01(.25+3.8*curvature)*
        clamp01(2.4*rising+.48*speed)*clamp01(1+2*diff/dt)
      const shallow=clamp01(1.32-water)*clamp01(.88*speed-.45)
      crest[i]=face*clamp01(water*7)*(1-_gain[i])
      if(h[i]>-1.15&&water>.06)impact+=crest[i]*speed*speed
      let trail=foam[i]
      if(speed>.075&&i>=N&&i<n-N&&i%N!==0&&i%N!==N-1){
        const ax=min(1,abs(ux)*dt/dx),az=min(1,abs(uz)*dt/dx)
        const x=ux>0?i-1:i+1,r=uz>0?-N:N
        trail=(1-az)*(trail*(1-ax)+foam[x]*ax)+az*(foam[i+r]*(1-ax)+foam[x+r]*ax)
      }
      next[i]=max(trail*fade,shore,(.47*face+.37*shallow)*(1-_gain[i]))
    }
    this.breaking=min(1,impact*dx*dx*.079)
    this._foamNext=foam
    this.foam=next
    this._boundary(waves,t,dt,false)
  }
}
