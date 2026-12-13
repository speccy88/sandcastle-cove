// Discrete loose sand over a packed bed. Lengths are in the same units as
// the ocean. One particle represents a coarse grain of variable size.
// Its packed volume includes a pore fraction of 0.39.
const {min,max,sqrt,floor,round,abs}=Math
export const ceiling=6.4
const capacity=8400, fields=18
const X=0,Y=1,Z=2,VX=3,VY=4,VZ=5,R=6,MASS=7,TONE=8,AGE=9,
  PX=10,PY=11,PZ=12,LASTX=13,LASTY=14,LASTZ=15,WET=16,REST=17
const lower=-23.59,upper=23.59
const clamp=x=>min(upper,max(lower,x))
const stride=392
const delta=[-stride-1,-stride,-stride+1,-1,0,1,stride-1,stride,stride+1]

export class Grains{
  constructor(sea){
    this.sea=sea
    this.p=new Float32Array(capacity*fields)
    this.head=new Int32Array(stride*stride)
    this.next=new Int32Array(capacity)
    this.draw=new Float32Array(capacity*8)
    this.inv=1/sea.dx
    this.center=(sea.N-1)/2
    this.massScale=4*Math.PI/3/.61*this.inv*this.inv
    this.reset()
  }
  reset(){
    this.n=0;this.seed=6479231
    this.collisions=0;this.packed=0;this.volume=0
  }
  random(){
    this.seed=(Math.imul(1664525,this.seed)+1013904223)|0
    return (this.seed>>>0)/4294967296
  }
  level(x,z){
    const {h,N}=this.sea
    const a=x*this.inv+this.center,b=z*this.inv+this.center,i=a|0,j=b|0,k=i+j*N
    const u=a-i,v=b-j
    return (1-v)*(h[k]*(1-u)+h[k+1]*u)+v*(h[k+N]*(1-u)+h[k+N+1]*u)
  }
  // Volume is stored as the height it would add to one bed cell.
  spawn(x,y,z,vx,vy,vz,r,wet=0){
    if(this.n>=capacity)return 0
    const p=this.p,i=fields*this.n++
    p[i+X]=p[i+LASTX]=clamp(x);p[i+Y]=p[i+LASTY]=y;p[i+Z]=p[i+LASTZ]=clamp(z)
    p[i+VX]=vx;p[i+VY]=vy;p[i+VZ]=vz
    p[i+R]=r;p[i+MASS]=this.massScale*r*r*r
    p[i+TONE]=.89+.12*this.random()+.055*this.random()
    p[i+AGE]=p[i+REST]=0;p[i+WET]=wet
    return p[i+MASS]
  }
  // Spread the exact grain volume among its four surrounding nodes.
  // When a pile reaches the build limit, spill excess onto a lower neighbor.
  add(h,k,v){
    if(v<=0)return
    if(h[k]+v<=ceiling){h[k]+=v;return}
    const {N}=this.sea
    for(let ring=1;ring<N;ring++){
      let best=k
      for(let j=-ring;j<=ring;j++)for(let side=0;side<4;side++){
        const x=k%N+(side<2?j:side===2?ring:-ring)
        const z=(k/N|0)+(side>=2?j:side===0?ring:-ring)
        if(x>0&&z>0&&x<N-1&&z<N-1&&h[x+z*N]<h[best])best=x+z*N
      }
      if(h[best]+v<ceiling){h[best]+=v;return}
    }
    h[k]+=v
  }
  pack(h,x,z,m){
    const N=this.sea.N,a=x*this.inv+this.center,b=z*this.inv+this.center
    const i=a|0,j=b|0,k=i+j*N,u=a-i,v=b-j
    this.add(h,k,m*(1-u)*(1-v));this.add(h,k+1,m*u*(1-v))
    this.add(h,k+N,m*(1-u)*v);this.add(h,k+N+1,m*u*v)
  }
  compact(h){
    const p=this.p
    for(let i=0;i<this.n*fields;i+=fields)this.pack(h,p[i+X],p[i+Z],p[i+MASS])
  }
  // Sphere contacts. Hash columns in x,z and reject by y before solving
  // each pair once. Project along the contact normal in inverse mass ratio,
  // then limit the sticking correction by Coulomb friction.
  contacts(){
    const {p,head,next}=this
    head.fill(-1)
    for(let i=0;i<this.n*fields;i+=fields){
      const key=((p[i+X]*8+196)|0)+stride*((p[i+Z]*8+196)|0)
      const r=p[i+R]
      for(let b=0;b<9;b++){
        for(let j=head[key+delta[b]];j>=0;j=next[j/fields]){
          const limit=r+p[j+R],dy=p[i+Y]-p[j+Y]
          if(abs(dy)>=limit)continue
          const dx=p[i+X]-p[j+X],dz=p[i+Z]-p[j+Z],d2=dx*dx+dy*dy+dz*dz
          if(d2>=limit*limit)continue
          if(d2<1e-12){p[i+X]+=.001;continue}
          this.collisions++
          const d=sqrt(d2),overlap=(limit-d)*.88
          const nx=dx/d,ny=dy/d,nz=dz/d
          const u=dx-p[i+PX]+p[j+PX],v=dy-p[i+PY]+p[j+PY],w=dz-p[i+PZ]+p[j+PZ]
          const vn=u*nx+v*ny+w*nz
          const tx=u-vn*nx,ty=v-vn*ny,tz=w-vn*nz
          const friction=min(.86,overlap*(.46+.22*min(p[i+WET],p[j+WET]))/sqrt(tx*tx+ty*ty+tz*tz+1e-10))
          const a=nx*overlap-tx*friction,bv=ny*overlap-ty*friction,c=nz*overlap-tz*friction
          const f=p[j+MASS]/(p[i+MASS]+p[j+MASS])
          p[i+X]+=a*f;p[i+Y]+=bv*f;p[i+Z]+=c*f
          p[j+X]-=a*(1-f);p[j+Y]-=bv*(1-f);p[j+Z]-=c*(1-f)
        }
      }
      next[i/fields]=head[key];head[key]=i
    }
  }
  predict(dt,flow){
    const {p,center:C,inv:L}=this
    const {h,N,depth,crest,vx,vz}=this.sea
    for(let i=0;i<this.n*fields;i+=fields){
      const x=p[i+PX]=p[i+X],y=p[i+PY]=p[i+Y],z=p[i+PZ]=p[i+Z]
      const k=round(x*L+C)+round(z*L+C)*N
      const r=p[i+R]
      let u=p[i+VX],v=p[i+VY]-9.81*dt,w=p[i+VZ]
      p[i+AGE]+=dt
      if(flow&&depth[k]>.006&&y<h[k]+depth[k]+r){
        const sub=min(1,(h[k]+depth[k]+r-y)/(2*r)),drag=dt*sub*.64/r
        const lift=min(1.1,(vx[k]*vx[k]+vz[k]*vz[k])*.21+crest[k]*.82)
        // Buoyancy, velocity-dependent drag, and turbulence at a breaking crest.
        u+=(vx[k]-u)*min(.78,drag);w+=(vz[k]-w)*min(.78,drag)
        v+=dt*sub*(3.7+lift*(3.7+2.4*this.random()))-min(.65,drag*.83)*v
        p[i+WET]=1
      }
      p[i+X]=clamp(x+u*dt);p[i+Y]=y+v*dt;p[i+Z]=clamp(z+w*dt)
    }
  }
  resolve(dt){
    const {p,center:C,inv:L}=this
    const {h,N,barrier,wet,depth}=this.sea
    for(let i=(this.n-1)*fields;i>=0;i-=fields){
      let x=clamp(p[i+X]),y=p[i+Y],z=clamp(p[i+Z])
      const r=p[i+R],px=p[i+PX],py=p[i+PY],pz=p[i+PZ]
      const k=round(x*L+C)+round(z*L+C)*N
      if(barrier[k]>h[k]&&y-r<barrier[k]){
        const ox=round(px*L+C),oz=round(pz*L+C),old=ox+oz*N
        if(barrier[old]<=h[old]){
          if(barrier[round(x*L+C)+oz*N]>y-r)x=px
          if(barrier[ox+round(z*L+C)*N]>y-r)z=pz
          if(x!==px&&z!==pz){x=px;z=pz}
        }else{
          // A grain landing on masonry rolls to the nearest exposed edge.
          let best=Infinity,dx=0,dz=0
          for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){
            if(!a&&!b)continue
            const g=barrier[k+a+b*N]-(a===0||b===0?.005:0)
            if(g<best){best=g;dx=a;dz=b}
          }
          x=clamp(x+dx*.039);z=clamp(z+dz*.039)
          y=max(y,min(py,barrier[k]+r))
        }
      }
      const a=x*L+C,b=z*L+C,ix=a|0,iz=b|0,j=ix+iz*N,s=a-ix,t=b-iz
      const y0=h[j]*(1-s)+h[j+1]*s,y1=h[j+N]*(1-s)+h[j+N+1]*s
      const floorY=y0+t*(y1-y0)
      let u=(x-px)/dt,v=(y-py)/dt,w=(z-pz)/dt
      if(y-floorY<r*1.1){
        // Contact with bilinearly sampled packed sand. Tangential gravity
        // rolls grains down steep faces. Damp sand has higher static friction.
        const gx=((h[j+1]-h[j])*(1-t)+(h[j+N+1]-h[j+N])*t)*L,gz=(y1-y0)*L
        const ny=1/sqrt(1+gx*gx+gz*gz),nx=-gx*ny,nz=-gz*ny
        const normal=max(0,-u*nx-v*ny-w*nz)
        u+=normal*nx;v+=normal*ny;w+=normal*nz
        const submerged=min(1,depth[k]/(2*r))
        const mu=.60+.34*max(p[i+WET],wet[k])*(1-submerged)-.1*submerged
        const damping=.985*max(0,1-mu*normal/sqrt(u*u+v*v+w*w+1e-9))
        u*=damping;v*=damping;w*=damping
        y=max(floorY+r,y)
        p[i+WET]=max(p[i+WET],wet[k])
        p[i+REST]=u*u+v*v+w*w<.067?p[i+REST]+dt:0
      }else p[i+REST]=0
      // A particle sleeps only on a supporting bed. Merge its mass once.
      if(p[i+REST]>.095||(p[i+AGE]>3&&y-floorY<r*1.3)){
        this.pack(h,x,z,p[i+MASS])
        this.volume+=p[i+MASS]/(L*L);this.packed++
        const last=--this.n*fields
        if(last!==i)for(let c=0;c<fields;c++)p[i+c]=p[last+c]
        continue
      }
      // Overlap corrections in a dense scoop must not create a jet of sand.
      // Preserve downhill motion and the current, dissipate upward rebound.
      if(v>0)v=min(v*.48,.38)
      const horizontal=min(1,(depth[k]>.02?2.15:1.34)/sqrt(u*u+w*w+1e-9))
      u*=horizontal;w*=horizontal
      const f=min(1,4.4/sqrt(u*u+v*v+w*w+1e-9))
      p[i+VX]=u*f;p[i+VY]=v*f;p[i+VZ]=w*f
      p[i+X]=x;p[i+Y]=y;p[i+Z]=z
    }
  }
  step(dt,flow){
    this.volume=0
    if(!this.n)return
    const p=this.p
    for(let i=0;i<this.n*fields;i+=fields){
      p[i+LASTX]=p[i+X];p[i+LASTY]=p[i+Y];p[i+LASTZ]=p[i+Z]
    }
    const steps=max(1,Math.ceil(dt*48-1e-7))
    for(let s=0;s<steps;s++){
      this.predict(dt/steps,flow)
      this.contacts()
      this.resolve(dt/steps)
    }
  }
  // The shallow mobile layer is drawn as part of the bank, with its
  // own fine sand texture. It is still simulated as independent grains.
  load(field,layer){
    const {p,center:C,inv:L}=this,{N,depth}=this.sea
    field.fill(0);layer.fill(0)
    for(let i=0;i<this.n*fields;i+=fields){
      const x=p[i+X],z=p[i+Z],k=round(x*L+C)+N*round(z*L+C)
      field[k]+=p[i+MASS]
      if(depth[k]>.06)continue
      const gap=p[i+Y]-this.level(x,z)
      if(gap>.36)continue
      const a=x*L+C,b=z*L+C,u=a-(a|0),v=b-(b|0),j=(a|0)+N*(b|0)
      const m=p[i+MASS]*min(1,(.36-gap)*4)*(1-depth[k]/.06)
      layer[j]+=m*(1-u)*(1-v);layer[j+1]+=m*u*(1-v)
      layer[j+N]+=m*(1-u)*v;layer[j+N+1]+=m*u*v
    }
  }
  render(scene,alpha,color){
    const {p,draw:g,center:C,inv:L}=this,{N,depth}=this.sea
    let j=0
    for(let i=0;i<this.n*fields;i+=fields){
      const x=p[i+LASTX]+alpha*(p[i+X]-p[i+LASTX])
      const y=p[i+LASTY]+alpha*(p[i+Y]-p[i+LASTY])
      const z=p[i+LASTZ]+alpha*(p[i+Z]-p[i+LASTZ])
      const k=round(x*L+C)+N*round(z*L+C)
      // In water the transported mass is already visible as suspended silt.
      // Only drifting fines above the bank need an individual rendering.
      if(depth[k]>.052)continue
      const gap=y-this.level(x,z)
      if(gap<.015)continue
      const strength=min(1,(gap-.015)*5)*(1-depth[k]/.052)
      const t=p[i+TONE]*(1-.095*p[i+WET])
      g[j++]=x;g[j++]=y;g[j++]=z;g[j++]=p[i+R]*.19
      g[j++]=min(1,color[0]*t);g[j++]=min(1,color[1]*t);g[j++]=min(1,color[2]*t)
      g[j++]=strength
    }
    scene.grains=g;scene.grainCount=j/8
  }
}
