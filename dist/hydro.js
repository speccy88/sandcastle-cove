// Finite-volume water columns on the editable terrain. Each edge stores
// the signed volume transferred in a timestep, divided by the cell area.
// Only gradients above the shared sill accelerate the water. This keeps
// still water level over sloped ground and leaves isolated pits dry.
const { min, max, abs, sin, cos, exp } = Math
const T = 1/24, ANG = 2*Math.PI/6.45

// Spatial coefficients for both the incoming waves and the distant sea.
export function wavePhase(x,z,out,i=0){
  const phase=ANG*(.963*x+.269*z)/3.76
  const other=2*ANG*(.852*x-.524*z)/3.76
  out[i]=cos(phase);out[i+1]=sin(phase)
  out[i+2]=cos(other);out[i+3]=sin(other)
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
    // Open boundaries. A narrow sponge layer absorbs reflections and
    // drives a traveling wave from the right with a small cross swell.
    const seats=N*N-max(0,N-2*Math.ceil(2.25/dx))**2
    // The rate of change in the absorbing layer includes the prescribed
    // tide. Do not turn that external forcing into a square line of foam.
    this._breaking = make()
    this._rim = new Int32Array(seats)
    this._gain = new Float32Array(seats)
    this._cos = new Float32Array(seats)
    this._sin = new Float32Array(seats)
    this._c2 = new Float32Array(seats)
    this._s2 = new Float32Array(seats)
    const coeff=new Float32Array(4)
    this.swell=new Float32Array(4)
    let n = 0
    const c=(N-1)*.5
    for (let j=0; j<N; ++j) for (let i=0; i<N; ++i) {
      const k=j*N+i
      const distance=min(i,j,N-1-i,N-1-j)*dx
      const weight=min(1,max(0,(distance-1.25)/3.25))
      this._breaking[k]=weight*weight*(3-2*weight)
      const f=1-distance/2.25
      if (f <= 0) continue
      const x=(i-c)*dx, z=(j-c)*dx
      wavePhase(x,z,coeff)
      this._gain[n]=f*f
      this._cos[n]=coeff[0];this._sin[n]=coeff[1]
      this._c2[n]=coeff[2];this._s2[n]=coeff[3]
      this._rim[n++]=k
    }
    this._count=n
    this.reset()
  }

  reset() {
    this.swell.fill(0)
    this.level=0
    this.time=0
    this._surge=-100
    this._dt=T
    const {h,N,barrier,depth,wet,foam,vx,vz,_qx,_qz,_queue}=this
    for (const a of [depth,wet,foam,vx,vz,_qx,_qz]) a.fill(0)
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

  surge() { this._surge=this.time }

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
    const gravity=10.8*(dt/dx)**2, limit=min(.396,14.25*(dt/dx)**2)
    const storm=t-this._surge
    const pulse=storm<7 ? .78*sin(Math.PI*storm/7)**2 : 0
    const a=t*ANG
    this.level=pulse+.042*waves*sin(a-.5)
    const scale=waves*(.065+.039*waves)
    const s1=sin(a)*scale,c1=cos(a)*scale
    const s2=sin(2*a+.9)*scale*.33,c2=cos(2*a+.9)*scale*.33
    this.swell[0]=s1;this.swell[1]=c1;this.swell[2]=s2;this.swell[3]=c2
    const { _count,_cos,_sin,_c2,_s2,_rim,_gain }=this
    for (let p=0;p<_count;++p) {
      const i=_rim[p]
      const sea=this.level+s1*_cos[p]+c1*_sin[p]+s2*_c2[p]+c2*_s2[p]
      const target=sea>barrier[i] ? max(0,sea-h[i]) : 0
      d[i]+=(target-d[i])*_gain[p]*.54*ratio
    }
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
    const inv=.5*dx/dt, fade=exp(-dt*1.95)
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
        wet[i]=max(0,wet[i]-dt*.109)
        foam[i]=max(0,foam[i]-dt*2.6)
        vx[i]=vz[i]=0
        continue
      }
      wet[i]=min(1,wet[i]+water*ratio*13)
      const invH=inv/max(.075,water)
      const ux=(l+qx[i])*invH, uz=(u+qz[i])*invH
      vx[i]=ux
      vz[i]=uz
      // Whitewater forms at the moving swash line, breaking fronts and
      // turbulent drops. Decay is independent of render frame rate.
      const speed=abs(ux)+abs(uz)
      const shore=max(0,1-water*7.5)*min(.94,.08+speed*.91+abs(diff)*28)
      // Strong currents break near the beach. In deep water the same
      // front passes as swell, while object splashes remain visible.
      const breaker=min(1,max(0,(1.95-water)*1.16))
      const broken=max(0,abs(diff)*6.8+speed*.34-.46)*breaker*this._breaking[i]
      foam[i]=min(1,max(foam[i]*fade,shore,broken))
    }
  }
}
