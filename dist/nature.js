// Shoreline miniatures. Keep random streams independent so an edit to one
// patch of sand cannot rearrange the rest of the beach.
const TAU = Math.PI * 2
const { cos, sin, sqrt, abs, max, min, hypot, floor } = Math
function random(seed) {
  let n = seed | 0
  return () => {
    n = (n + 0x6D2B79F5) | 0
    let h = Math.imul(n ^ (n >>> 15), n | 1)
    h ^= h + Math.imul(h ^ (h >>> 7), h | 61)
    return ((h ^ (h >>> 14)) >>> 0) / 4294967296
  }
}
const pick = (r, values) => values[floor(r() * values.length)]

function tint(c, f) {
  const s = typeof c === 'string' ? parseInt(c.substring(1), 16) : c
  return [min(255, (s >> 16) * f), min(255, ((s >> 8) & 255) * f), min(255, (s & 255) * f)]
}
const offset = (p, u, v, w) => [p[0]+u,p[1]+v,p[2]+w]
function ring(p, radius, n, start = 0) {
  return Array.from({length:n}, (_,i) => {
    const a = start + i * TAU / n
    return offset(p, radius*cos(a),0,radius*sin(a))
  })
}
function join(m, low, high, color) {
  for (let i=0; i<low.length; ++i) {
    const j = (i+1)%low.length
    m.quad(low[i],high[i],high[j],low[j],color)
  }
}
function cap(m, pts, mid, color) {
  for (let i=0; i<pts.length; ++i) m.tri(pts[i],mid,pts[(i+1)%pts.length],color)
}

// Irregular weathered boulders. Their bases extend down into the beach
// so that even stones set on steep banks keep a buried edge.
const shoreStone = ['#a89480','#86786d','#988974','#998071','#7b776e','#9a8873']
const reefStone = ['#c1ab87','#a7b695','#a89a96','#a5a97f','#bc976d']
function stone(m, rand, p, radius, height, color, n=7) {
  const lower=[], mid=[], upper=[]
  const a0 = rand()*TAU, ax = .57+.35*rand()
  const dx = -.22+.44*rand(), dz = -.2+.4*rand()
  const tiltX = rand()*.26-.13, tiltZ = rand()*.26-.13
  for (let i=0; i<n; ++i) {
    const a = (i+rand()*.28)*TAU/n
    const u = cos(a)*(.84+.33*rand()), v=sin(a)*ax*(.87+.28*rand())
    const x=u*cos(a0)-v*sin(a0), z=u*sin(a0)+v*cos(a0)
    const t=tiltX*x+tiltZ*z, w=.43+.34*rand()
    lower.push(offset(p,x*radius*.82,-max(.6*radius,height*.45),z*radius*.82))
    mid.push(offset(p,x*radius,height*(.18+rand()*.32+t),z*radius))
    upper.push(offset(p,(x*w+dx)*radius,height*(.79+rand()*.14+t),(z*w+dz)*radius))
  }
  join(m,lower,mid,tint(color,.83))
  for (let i=0; i<n; ++i) {
    const j=(i+1)%n
    m.quad(mid[i],upper[i],upper[j],mid[j],tint(color,.92+rand()*.14))
  }
  cap(m,upper,offset(p,dx*radius,height*.95,dz*radius),tint(color,1.1))
}
// Small angular fragments and seed pods use one ring.
function chip(m, rand, p, s, h, color, n=5, bottom=false) {
  const base = ring(offset(p,0,bottom ? 0 : -h*.35,0),s,n,rand()*TAU)
  cap(m,base,offset(p,s*(rand()-.5)*.55,h,s*(rand()-.5)*.5),color)
  if (bottom) cap(m,base,offset(p,0,-h,0),tint(color,.76))
}

function palm(m, rand, p, h, leanX, leanZ) {
  const w=h*.045, n=8, sections=13
  // Curved, ringed trunk with exposed fibrous roots.
  function spine(t) {
    return offset(p,leanX*(1.73*t-.73*t*t),h*t,leanZ*t+sin(t*3.14)*.17)
  }
  let ring0=ring(spine(-.1),w*1.9,n)
  for (let i=0; i<sections; ++i) {
    const t=(i+1)/sections, r = w*(1.15-.48*t+.3*(i===0))
    const top=ring(spine(t-.017),r,n)
    const rim=ring(spine(t),r*1.12,n)
    join(m,ring0,top,tint('#ad7040',.82+rand()*.29+.08*t))
    join(m,top,rim,'#d49c5d')
    ring0=rim
  }
  for (let i=0; i<8; ++i) {
    const a = i*TAU/8, d = w*(2.1+rand()*1.3)
    const foot = offset(p,cos(a)*d,-w*1.2,sin(a)*d)
    cap(m,ring(foot,w*.8,5),spine(.135),i%2 ? '#825436' : '#905d36')
  }
  const crown=spine(1)
  // Each blade is a curved, folded surface with a distinct vein and
  // staggered pinnae. Split silhouettes let sunlight through the crown.
  const angle=rand()*TAU
  for (let i=0; i<15; ++i) {
    const tier=i<7 ? 0 : i<12 ? 1 : 2
    const a=angle + i*2.399963 + rand()*.18
    const c=cos(a), s=sin(a)
    const length=h*[.64,.57,.35][tier]*(.91+rand()*.2)
    const breadth=h*(.09+rand()*.025)
    const lift=[.04,.23,.35][tier]*h, drop=[.27,.20,.095][tier]*h
    const bend=(rand()-.5)*h*.24, twist=(rand()-.5)*.72
    const color=pick(rand,[
      ['#4a883a','#5e9437','#62903e','#517935'],
      ['#78ae3a','#70ab3c','#6eaa36','#94bd40'],
      ['#95c441','#aaca48','#82b939']
    ][tier])
    function at(t, side=0) {
      const across=side+bend*t*t
      return offset(crown,length*t*c-s*across,
        lift*t+4*t*(1-t)*drop*.87-drop*t*t-abs(side)*.44+side*twist*t,
        length*t*s+c*across)
    }
    const count=tier===2 ? 6 : 9
    for (let j=0; j<count; ++j) {
      const u=j/count, v=(j+1)/count
      const start=at(u), end=at(v)
      for (const sign of [-1,1]) {
        const width=breadth*sign*(.91+.14*rand())
        const f=t=>width*Math.pow(max(0,sin(Math.PI*t)),.72)*(1.17-.38*t)
        const a0=at(min(1,u+(1.12+.42*rand())/count),f(u))
        const a1=at(min(1,v+.86/count),f(v))
        const shade=tint(color,(sign<0 ? .87 : 1.03)*(.83+.25*v)*(.97+.09*rand()))
        if (j===0) m.tri(start,end,a1,shade,2)
        else if (j===count-1) m.tri(start,a0,end,shade,2)
        else m.quad(start,a0,a1,end,shade,2)
      }
    }
  }
  for (let i=0; i<6; ++i) {
    const a=i*TAU/6
    chip(m,rand,offset(crown,cos(a)*w*1.25,-w*(.63+rand()),sin(a)*w*1.25),
      w*.78,w*.9,pick(rand,['#815525','#ae7e2b','#9e9132','#a9852f']),7,true)
  }
}

const duneColors=['#9eab44','#698636','#869c41','#a0a843','#73973a','#baba53','#c5aa4b']
const eelColors=['#3b8f61','#4c9c71','#367d4e','#427a42','#6b9b41','#6db279','#1e9972']
// A rosette of bent blades, with alternating dark and light tips.
function grass(m,r,p,h,sea=false,dense=false) {
  const color=pick(r,sea?eelColors:duneColors), num=(dense?11:5)+floor(4*r())
  const a0=r()*TAU
  for (let i=0; i<num; ++i) {
    const a=a0+i*2.399963
    const c=cos(a),s=sin(a)
    const u=r(),l=h*(.42+.77*u), w=h*(sea?.115:.083)*(.64+r()*.67)
    const dx=sea ? .30*h : 0, reach=h*(1.06-.52*u)
    const base=offset(p,reach*c*.25,-h*.22,reach*s*.25)
    const tip=offset(p,reach*c+dx,l*(sea?.90:.75),reach*s)
    const shade=.73+u*.3+r()*.17
    if (dense || i%3===0) {
      const elbow=offset(p,reach*c*.44+dx*.2,l*.73,reach*s*.44)
      const b0=offset(elbow,w*s,0,-w*c), b1=offset(elbow,-w*s,0,w*c)
      m.tri(base,b0,b1,tint(color,shade*.82))
      m.tri(b0,tip,b1,tint(color,shade*1.12))
    } else {
      m.tri(offset(base,w*s,0,-w*c),tip,offset(base,-w*s,0,w*c),tint(color,shade))
    }
  }
}
function shrub(m,r,p,h) {
  const tone=pick(r,['#6d9032','#809735','#567d38','#98aa39','#829f42'])
  const bloom=r()<.36
  for (let j=0; j<7; ++j) {
    const a=j*2.4, d=h*sqrt(j/7), w=h*(.33+.25*r())
    const b=offset(p,cos(a)*d,h*(.55-.048*j),sin(a)*d)
    const leaves=ring(b,w,6,r()*TAU)
    const tone2=tint(tone,.89+.22*r())
    cap(m,leaves,offset(b,0,.94*w,0),tone2)
    cap(m,leaves,offset(b,0,-1.4*w,0),tint(tone,.69))
    if (bloom && j%2===0) chip(m,r,offset(b,0,.92*w,0),.22*w,.16*w,'#ffd04a',5,true)
  }
}

// Branching staghorn coral and bright, hollow tube sponges.
const staghorn=['#f16b4c','#ff8964','#e97978','#f49089','#ff9c5b','#db6875']
function coral(m,r,p,h) {
  const angle=r()*TAU, c=cos(angle), s=sin(angle), color=pick(r,staghorn)
  function branch(start,end,w,light) {
    const base=ring(start,w,4,.5), tip=ring(end,w*.68,4,.5)
    join(m,base,tip,tint(color,light))
    cap(m,tip,offset(end,0,w*.55,0),tint(color,light*1.14))
  }
  for (let i=-1; i<=1; ++i) {
    const u=(i+(r()-.5)*.28)*.42*h
    const elbow=offset(p,c*u,h*(.31+r()*.12),s*u)
    branch(offset(p,0,-h*.1,0),elbow,h*.135,.87)
    const ext=h*(r()*.32+.28)
    const tip=offset(elbow,u*.23-s*h*.12,ext,c*h*.12+u*.23)
    branch(elbow,tip,h*.103,1)
    for (let j=0;j<2;++j) {
      const v=h*(j ? .2 : -.2)
      const end=offset(elbow,c*v,h*(.22+r()*.18),s*v)
      branch(offset(elbow,0,ext*.24,0),end,h*.073,1.1)
    }
  }
}
function sponges(m,r,p,h) {
  const color=pick(r,['#f6ac45','#e69b40','#f27753','#e78076','#f5bc60'])
  for (let i=0; i<5; ++i) {
    const w=h*(.13+.08*r()), a=i*2.4, x=cos(a)*h*.44,z=sin(a)*h*.44
    const top=offset(p,x,h*(.45+r()*.53),z)
    const outer=ring(top,w,7)
    join(m,ring(offset(p,x*.55,-h*.28,z*.55),w*.72,7),outer,color)
    const inside=ring(top,w*.65,7)
    join(m,outer,inside,tint(color,1.24))
    cap(m,inside,offset(top,0,-h*.35,0),tint(color,.5))
  }
}
function seaStar(m,r,p,w) {
  const a0=r()*TAU
  const points=Array.from({length:10},(_,i)=>{
    const a=a0+TAU*i/10, d=w*(i%2 ? .43 : .91+r()*.19)
    return offset(p,cos(a)*d,i%2?w*.11:-w*.05,sin(a)*d)
  })
  const hub=offset(p,0,w*.35,0)
  for (let i=0;i<10;++i) {
    m.tri(points[i],hub,points[(i+1)%10],i%2 ? '#ff8a45' : '#e85728')
    m.tri(points[i],points[(i+1)%10],offset(p,0,-w*.34,0),'#bc401f')
  }
  for (let i=0;i<10;i+=2) {
    const pt=points[i]
    chip(m,r,[(pt[0]+p[0])/2,p[1]+w*.17,(pt[2]+p[2])/2],w*.091,w*.054,'#ffca7e',4,true)
  }
}
function scatter(seed,count,rx,rz,visit) {
  for (let i=0; i<count; ++i) {
    const r=random(seed+Math.imul(i,0x4a667473))
    visit(r,(2*r()-1)*rx,(2*r()-1)*rz)
  }
}

export function nature(m,{seed=7241,layout='Island',heightAt,blocked=()=>false}) {
  const island=layout==='Island'
  const at=(x,z)=>[x,heightAt(x,z),z]
  const occupied=(x,z)=>abs(x)>23.5 || abs(z)>23.5 || blocked(x,z)
  const open=(x,z,w)=>!occupied(x,z) && !occupied(x-w,z) && !occupied(x+w,z) && !occupied(x,z-w) && !occupied(x,z+w)

  // A pair of palms gives scale to the back dune, leaving the playable
  // center and the approach to the gate clear of foliage.
  const palms = [[-6.46,-1.97,3.02,-.60,-.64],[-6.98,-.24,2.11,-1.21,.21]]
  if (!island) {
    const candidates=[]
    for (let z=-9; z<=6; ++z) for (let x=-11; x<8; ++x) {
      const y=heightAt(x,z)
      if(y>.54 && y<2 && heightAt(x-.55,z+1.4)>.42)
        candidates.push([hypot(x+6.5,z+3),x,z])
    }
    if (candidates.length) {
      const [,x,z]=candidates.sort((a,b)=>a[0]-b[0])[0]
      palms[0][0]=x; palms[0][1]=z; palms[1][0]=x-.55; palms[1][1]=z+1.4
    }
  }
  for (const [x,z,h,lx,lz] of palms) {
    const p=at(x,z), r=random(seed+(h>3?415:786))
    if (p[1]>.18 && open(x,z,.35)) {
      palm(m,r,p,h,lx,lz)
      for(let j=0;j<15;++j) {
        const a=j*2.4, d=.23+.82*r(), v=at(x+cos(a)*d,z+sin(a)*d)
        const q=random(seed+j+floor(h*411))
        if (v[1]>.05 && !occupied(v[0],v[2])) {
          if (j%4===0) shrub(m,q,v,.29+q()*.28)
          else grass(m,q,v,.21+q()*.27,false,true)
        }
      }
    }
  }
  // Group large outcrops at a few widely spaced intervals along the surf.
  function outcrop(r,x,z,s) {
    const y=heightAt(x,z)
    if(y>1.5 || !open(x,z,s*.52)) return
    const color=pick(r,y<-.85 ? reefStone : shoreStone)
    stone(m,r,[x,y,z],s,s*(.88+r()*.59),color,8)
    const a0=r()*TAU
    for (let i=0; i<10; ++i) {
      const a=i*2.4+a0, d=s*(.81+r()*.71)
      const pt=at(x+cos(a)*d,z+sin(a)*d)
      const radius=s*(i<3 ? .39+r()*.36 : .11+r()*.21)
      const rr=random(floor(r()*65536))
      if (!open(pt[0],pt[2],radius*.48)) continue
      stone(m,rr,pt,radius,radius*(.64+rr()*.59),rr()<.5 ? color : pick(rr,shoreStone),6)
      if (pt[1]>.05 && rr()<.6) {
        const grassBase=at(pt[0]+radius*.71,pt[2])
        if (grassBase[1]>.02 && !occupied(grassBase[0],grassBase[2])) grass(m,rr,grassBase,.22+rr()*.27,false,true)
      }
    }
  }
  if (island) {
    const sculpted=[[7.8,-5.4,1.15],[-8.36,-4.43,.96],[-5.95,6.26,.79],
      [9.58,2.53,.77],[-10.2,2.11,.57],[2.96,-7.52,.58],[4.14,7.73,.5]]
    sculpted.forEach(([x,z,s],i)=>outcrop(random(seed+207*i),x,z,s))
  }
  scatter(seed+35,58,22,22,(r,x,z)=>{
    const y=heightAt(x,z)
    if (island && abs(x)<11 && abs(z)<9) return
    if (y<-.38 || (!island && y<.9 && r()<.56)) outcrop(r,x,z,.46+r()*.87)
  })
  // Wind-sheltered patches of dune grass, flowering shrubs, and dry tufts.
  const bare=(x,z)=>island && ((abs(x)<4.95 && abs(z)<3.97) || (abs(x)<1.75 && z>1))
  function dune(r,x,z,large) {
    const y=heightAt(x,z)
    if(y<.21 || y>1.6 || bare(x,z) || occupied(x,z)) return
    if (large) shrub(m,r,[x,y,z],.33+r()*.25)
    const count=large ? 8 : 4
    for(let i=0; i<count; ++i) {
      const a=r()*TAU, d=(large?.24:0)+r()*(large?.86:.52)
      const p=at(x+cos(a)*d,z+sin(a)*d), h=.14+r()*.3
      if(p[1]<.14 || bare(p[0],p[2]) || occupied(p[0],p[2])) continue
      grass(m,random(seed+floor(1000*x)+i),p,h,false,large)
    }
  }
  if (island) {
    const tufts=[[-7.8,1.74],[-6.42,2.37],[-6.67,-3.9],[-4.17,-5.68],
      [-2.7,-5.95],[2.8,-5.3],[4.4,-4.57],[6.25,-3.44],[7.2,-2.32],
      [7.7,-1.36],[7.7,.81],[6.72,2.51],[5.47,4.41],[4.9,4.93],
      [-4.39,4.67],[-5.84,4.38],[-7.62,3.61]]
    tufts.forEach(([x,z],i)=>dune(random(seed+i*273),x,z,i%3!==1))
  }
  scatter(seed+141,island?43:95,island?10:21,island?8:21,(r,x,z)=>{
    if (z<1 || r()<.51) dune(r,x,z,!island && r()<.54)
  })

  // Dry sand flecks, shell pieces and pebbles. Concentrate near the tide mark.
  const chips=['#a58055','#dba873','#e5bb80','#f1d4a3','#986f48','#f5e7cb','#795c41']
  scatter(seed+182,island?480:580,island?10.4:22,island?8.5:22,(r,x,z)=>{
    const y=heightAt(x,z)
    if (y<-.31 || y>1.45 || occupied(x,z)) return
    if (bare(x,z) && y>.6 && r()<.68) return
    const w=.020+Math.pow(r(),2.9)*.072
    const count=y<.37 ? 4 : r()<.7 ? 2 : 1
    for (let j=0; j<count; ++j) {
      const p=j===0 ? [x,y,z] : at(x+(r()-.5)*.58,z+(r()-.5)*.48)
      const size=j===0?w:w*.66
      chip(m,r,p,size,size*(.23+r()*.57),pick(r,chips),4)
    }
  })
  // Concentrated patches of reef rather than a uniform scatter.
  function reef(r,x,z) {
    const y=heightAt(x,z)
    if(y>-.46 || occupied(x,z)) return
    const h=.43+r()*.31
    stone(m,r,[x,y,z],h*.96,h*.49,pick(r,reefStone))
    for(let i=0;i<6;++i) {
      const a=i*2.4+r()*.72, d=h*(.65+r()*.57)
      const p=at(x+cos(a)*d,z+sin(a)*d)
      const size=h*(.68+r()*.69)
      const q=random(floor(r()*65536))
      if(p[1]>-.23 || occupied(p[0],p[2])) continue
      if (i===0 || i===2) coral(m,q,p,min(size,-p[1]*1.08))
      else if (i===1) sponges(m,q,p,min(size*.83,-p[1]*.9))
      else grass(m,q,p,min(size*.9,-p[1]),true,true)
    }
  }
  if(island) {
    const gardens=[[-8.02,6.23],[-7.54,6.96],[-6.1,8.19],[-10.62,-3.79],
      [7.64,6.31],[8.57,5.7],[10.23,4.61],[10.99,-2.1],[10.84,-2.98],
      [4.68,-8.01],[5.69,-8.31],[-3.15,-8.8],[-11.16,.36],[-11.56,1.02]]
    gardens.forEach(([x,z],i)=>reef(random(seed+i*373),x,z))
  }
  scatter(seed+904,37,22,22,(r,x,z)=>{
    if (!island || abs(x)>11 || abs(z)>9) reef(r,x,z)
  })
  scatter(seed+834,490,23,23,(r,x,z)=>{
    const y=heightAt(x,z)
    if (y>-.14 || occupied(x,z)) return
    const h=min(.18+.51*r(),-y*.88)
    const count=r()<.37 ? 3 : 1
    for (let j=0; j<count; ++j) {
      const p=at(x+(r()-.5)*.8,z+(r()-.5)*.8)
      if(p[1]<-.14) grass(m,r,p,h,true)
    }
  })
  scatter(seed+17,615,23,23,(r,x,z)=>{
    const y=heightAt(x,z)
    if (y>-.12 || occupied(x,z)) return
    const size=.03+r()**3*.21
    chip(m,r,[x,y,z],size,size*(.36+r()*.61),pick(r,reefStone),5)
  })
}

const shoals=[
  // orbit radii, phase, speed, school size, body, fins, stripes
  [12.2,10.6,.12,.094,6,'#ffb034','#ff8029','#864829'],
  [12.8,10.1,2.68,.087,5,'#68c6d5','#f8d250','#254f67'],
  [12.6,10.2,4.57,-.096,5,'#f5d557','#ff9343','#524332'],
  [17.7,14.5,1.04,-.069,5,'#ffa149','#f6753f','#fff3cf'],
  [17.5,15.4,3.42,.057,4,'#60bdca','#ffb43e','#225d6d']
]
export function fish(m,time,heightAt) {
  for (const [rx,rz,phase,speed,count,body,fin,stripe] of shoals) {
    for(let i=0;i<count;++i) {
      const t=time*speed+phase-.044*i*Math.sign(speed)+.016*sin(2.1*i+time*1.11)
      const spread=sin(i*2.26+.44)+.43*sin(time*.8+phase+i*.38)
      const x=(rx+spread)*cos(t), z=(rz+spread)*sin(t)
      const y=-.79+.11*sin(i*4.22+time*1.7)-.11*(i%2)
      const depth=y-heightAt(x,z)
      if(depth<.1) continue
      const size=(.76+.19*cos(i*3.4+phase))*min(1,(depth-.1)*2.7)
      const a=Math.atan2(speed*rz*cos(t),-speed*rx*sin(t))+.09*sin(time*5+i)
      const c=size*cos(a),s=size*sin(a),wag=.16*sin(time*6.7+i)
      const pt=(u,v,w)=>[x+u*c-w*s,y+v*size,z+u*s+w*c]
      const loop=(u,h,w,sw)=>
        [pt(u,h,sw),pt(u,0,sw+w),pt(u,-h,sw),pt(u,0,sw-w)]
      const tail=loop(-.235,.04,.033,wag*.29)
      const mid=loop(-.07,.139,.11,0), gill=loop(.018,.146,.118,0),head=loop(.14,.114,.086,0)
      cap(m,head,pt(.287,0,0),body)
      join(m,head,gill,body); join(m,gill,mid,stripe); join(m,mid,tail,body)
      cap(m,tail,pt(-.32,0,wag*.56),fin)
      m.tri(pt(-.26,0,wag*.36),pt(-.44,.12,wag),pt(-.44,-.12,wag),fin)
      m.tri(pt(.031,.11,0),pt(-.15,.196,0),pt(-.155,.05,0),fin)
      for (const side of [-1,1]) {
        m.tri(pt(.09,0,.07*side),pt(-.079,-.07,.2*side),pt(-.04,-.025,.07*side),fin)
        m.tri(pt(.208,.043,.026*side),pt(.155,.086,.027*side),pt(.153,.024,.076*side),'#2a302d')
      }
    }
  }
}

// Small, sparse groups continue the dunes and reefs into the distance.
// Keep these independent of edits and let their density fall with distance.
export function coastalDetails(m,{seed=7241,layout='Island',heightAt}) {
  const first=m.count, base=seed+layout.length*7499
  for(let i=0;i<88;++i) {
    const r=random(base+Math.imul(i,0x4a667473))
    const distance=25+29*(1-sqrt(r())), side=(i%4<2?1:-1)*distance
    const along=distance*(2*r()-1)
    const x=i%2?along:side, z=i%2?side:along, y=heightAt(x,z)
    const submerged=y<-.45, dune=y>.4 && r()<.77
    const size=dune?.23+r()*.29:.41+r()**1.6*.86
    const color=pick(r,submerged?reefStone:shoreStone)
    const sink=.045+.003*(distance-25)
    if(!dune && distance>=24.75+size*1.3)
      stone(m,r,[x,y-sink,z],size,size*(.71+r()*.62),color,6)
    const angle=r()*TAU, count=2+floor(r()*3)
    for(let j=0;j<count;++j) {
      const a=angle+j*2.4, d=size*(.74+r()*.74)
      const u=x+cos(a)*d, v=z+sin(a)*d, h=heightAt(u,v)
      const pos=[u,h-sink,v], s=size*(.25+r()*.42)
      if(max(abs(u),abs(v))<24.75+max(.86,s))continue
      if(h>.30 && (dune || r()<.56))
        grass(m,r,pos,.26+r()*.31)
      else if(h<-.55 && r()<.35)
        grass(m,r,pos,min(-h,.38+r()*.39),true)
      else
        chip(m,r,pos,s,s*(.62+r()*.67),color,5,true)
    }
    if(m.count-first>14750)break
  }
}
