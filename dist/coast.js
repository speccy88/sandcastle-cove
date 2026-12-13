// Only the central square needs the flow solver. Concentric rows around it
// continue the same coast, with a shared vertex at each simulation boundary node.
import {coastalDetails} from './nature.js'
import {wavePhase,profile,incidentSlope,incidentLip} from './hydro.js'

const {sin,cos,abs,min,max,sqrt}=Math
const mix=(a,b,t)=>a+(b-a)*t
function smooth(a,b,x){
  const k=min(1,max(0,(x-a)/(b-a)))
  return k*k*(3-2*k)
}
const radii=[24]
for(const [count,step] of [[6,.25],[10,.42],[16,.68],[13,1.05],[12,1.8],[8,3],[6,6],[5,14],[4,32]]){
  for(let i=0;i<count;i++)radii.push(radii.at(-1)+step)
}
radii.push(1024,4096,65536)
const side=192, ring=4*side, capacity=ring*radii.length
let topology
function buildRows(){
  const triangles=new Uint32Array((capacity-ring)*6),seam=new Uint32Array(ring)
  const pos=new Float32Array(capacity*2),phase=new Float32Array(capacity*4)
  let next=0
  for(let i=0;i<capacity;i++){
    const k=i%ring,t=k%side/side*2-1,r=radii[i/ring|0]
    const x=r*(k<side?t:k<2*side?1:k<3*side?-t:-1)
    const z=r*(k<side?-1:k<2*side?t:k<3*side?1:-t)
    pos[2*i]=x;pos[2*i+1]=z
    wavePhase(x,z,phase,4*i)
    if(i<ring)seam[k]=Math.round(4*x+96)+193*Math.round(4*z+96)
    else{
      const j=k===ring-1?i-ring+1:i+1
      triangles[next++]=i-ring;triangles[next++]=j-ring;triangles[next++]=i
      triangles[next++]=i;triangles[next++]=j-ring;triangles[next++]=j
    }
  }
  return {triangles,seam,pos,phase}
}
export const sandColors=[[1,.846,.597],[1,.918,.751],[.87,.625,.45],[.47,.45,.44]]
function landscape({seed,layout},elevation){
  return (x,z)=>{
    // Ease into larger, irregular bays without changing the inner shoreline.
    const extent=max(abs(x),abs(z)),blend=smooth(24,52,extent)
    const u=x+blend*(1.93*sin(.098*z+.062*x)+1.13*sin(.184*z-.07*x))
    const v=z+blend*(1.78*cos(.123*x-.061*z)+sin(.199*x+.09*z))
    const h=elevation(layout,u,v,seed)
    const swell=.5*sin(.107*x+.159*z+seed*.003)+.32*cos(.201*x-.097*z)+.18*sin(.29*z+.31*x)
    return h+blend*swell*(.21*smooth(.42,.95,h)+.55*smooth(-1.2,-3.25,h))
  }
}

export class Coast {
  constructor(Mesh,config,elevation){
    topology??=buildRows()
    this.heightAt=landscape(config,elevation)
    this.sand=sandColors[config.sand]||sandColors[0]
    this.land=new Mesh(capacity)
    this.sea=new Mesh(capacity)
    this.details=new Mesh(15500)
    this.land.indices=this.sea.indices=topology.triangles
    this.land.elements=this.sea.elements=0
    this.built=0
    this.samples=0
    this.heights=new Float32Array(capacity)
    this.surfRev=-1
    this.groundRev=-1
    this.lastCount=0
    coastalDetails(this.details,{...config,heightAt:this.heightAt})
  }
  // Keep the default close view at its original drawing cost. Build additional
  // rows only when needed, retaining the cached geometry when the player zooms in.
  prepare(scene,ocean,extent){
    const {land,sea,details}=this
    if(extent<=24){scene.length=6;return}
    scene[6]=land;scene[7]=sea;scene[8]=details
    let row=1
    while(row<radii.length-1&&radii[row]<extent)row++
    const count=(row+1)*ring
    const resized=this.lastCount!==count
    if(this.built<count)this.build(count)
    land.count=sea.count=count
    land.elements=sea.elements=row*ring*6
    const ground=scene[0],water=scene[4]
    if(this.groundRev!==ground.rev){
      this.stitch(land,ground)
      this.groundRev=ground.rev
    }
    if(this.surfRev!==water.rev||resized){
      this.stitch(sea,water)
      this.waves(ocean,count)
      this.surfRev=water.rev
    }
    this.lastCount=count
  }
  stitch(outside,inside){
    const a=outside.data,b=inside.data,s=topology.seam
    for(let i=0;i<ring;i++){
      const offset=s[i]*10
      for(let k=0;k<10;k++)a[10*i+k]=b[offset+k]
    }
    outside.rev++
  }
  build(end){
    const {pos}=topology,{heightAt,sand}=this
    const a=this.land.data,b=this.sea.data
    // Compute each elevation once, including a spare row to keep the
    // normals unchanged when the camera reveals the next row.
    const heights=this.heights
    const limit=min(capacity,end+ring)
    for(let i=this.samples;i<limit;i++)heights[i]=heightAt(pos[2*i],pos[2*i+1])
    this.samples=limit
    for(let i=max(this.built,ring);i<end;i++){
      const x=pos[2*i],z=pos[2*i+1],h=heights[i],j=i*10
      const k=i%ring,left=k?i-1:i+ring-1,right=k===ring-1?i-ring+1:i+1
      const inner=i-ring,outer=i+ring<capacity?i+ring:i
      const ax=pos[2*right]-pos[2*left],az=pos[2*right+1]-pos[2*left+1],ay=heights[right]-heights[left]
      const bx=pos[2*outer]-pos[2*inner],bz=pos[2*outer+1]-pos[2*inner+1],by=heights[outer]-heights[inner]
      const dx=ay*bz-az*by,dy=az*bx-ax*bz,dz=ax*by-ay*bx
      const l=1/sqrt(dx*dx+dy*dy+dz*dz)
      a[j]=b[j]=x;a[j+1]=h;a[j+2]=b[j+2]=z
      a[j+3]=dx*l;a[j+4]=dy*l;a[j+5]=dz*l
      const f=(.91+.09*smooth(.06,.43,h))*(1+.016*sin(x*47.96+z*89.18+sin(x*15.3)*4))
      const t=smooth(-.13,-2.85,h)
      a[j+6]=f*mix(sand[0],.27,t);a[j+7]=f*mix(sand[1],.73,t);a[j+8]=f*mix(sand[2],.76,t)
      a[j+9]=3;b[j+4]=0;b[j+9]=4
    }
    this.built=end
    this.land.rev++
  }
  waves(ocean,count){
    const {phase}=topology, a=this.land.data,b=this.sea.data
    const [s,c,s2,c2]=ocean.swell
    for(let i=ring;i<count;i++){
      const j=10*i,k=4*i
      const h=a[j+1],shoal=min(1,max(0,-h/.85)),amp=ocean.amplitude*shoal
      const u=s*phase[k]+c*phase[k+1],v=c*phase[k]-s*phase[k+1]
      const cross=s2*phase[k+2]+c2*phase[k+3]
      let y=amp*(profile(u)+.20*cross)
      const slope=amp*incidentSlope(u,v)
      let nx=-.99*slope,nz=-.14*slope,lip=shoal*incidentLip(u,v,ocean.amplitude)
      // Carry disturbances across the join, returning to the incident swell
      // over the first few rows rather than hard-coding a flat plane.
      let foam=lip*.4
      if(i<ring*6){
        const edge=(i%ring)*10,weight=1-(i/ring|0)/6
        if(b[edge+6]>.002)y=mix(y,b[edge+1],weight*weight)
        nx=mix(nx,b[edge+3],weight);nz=mix(nz,b[edge+5],weight)
        foam=mix(foam,b[edge+7],weight);lip=mix(lip,b[edge+8],weight)
      }
      b[j+1]=y;b[j+3]=nx;b[j+5]=nz
      b[j+6]=max(0,y-h);b[j+7]=foam;b[j+8]=lip
    }
  }
}
