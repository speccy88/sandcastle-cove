// Sand structures and beach toys. All dimensions are in world units.
const {sin, cos, PI, hypot, atan2, max, min, abs} = Math;
const TAU = 2 * PI;
const sand = '#efbc73', light = '#ffdc92', cream = '#ffe4a5';
const timber = '#925733', cane = '#c98243', gold = '#ffc657';
const polar = (r, y, a) => [r*sin(a), y, r*cos(a)];
const around = (n, fn) => Array.from({length:n}, (_,i)=>fn(TAU*i/n,i));
const add = (a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const sub = (a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const mul = (a,s)=>[a[0]*s,a[1]*s,a[2]*s];
const cross = (a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit = a=>mul(a,1/(hypot(...a)||1));

// The optional slope follows the long axis of bridges and walls.
function local(m,x,y,z,yaw,scale=1,slope=0,gx=0,gz=0){
  const c=cos(yaw)*scale, s=sin(yaw)*scale;
  let p=([i,j,k,weight])=>[x+i*c+k*s,y+scale*(j+i*slope),z+k*c-i*s,weight];
  if(gx||gz){
    // Rotate the entire object to align its local vertical with a normal.
    const ny=1/hypot(gx,1,gz),nx=-gx*ny,nz=-gz*ny;
    p=([i,j,k,weight])=>{
      const a=i*c+k*s,b=k*c-i*s,d=nx*a+nz*b,t=j*scale-d/(1+ny);
      return [x+a+nx*t,y+ny*j*scale-d,z+b+nz*t,weight];
    };
  }
  return transformed(m,p);
}

function transformed(m,p){
  return {
    tri(a,b,d,col,flutter=0){m.tri(p(a),p(b),p(d),col,flutter)},
    quad(a,b,d,e,col,flutter=0){m.quad(p(a),p(b),p(d),p(e),col,flutter)}
  };
}

function band(m,lo,hi,col){
  const n=lo.length;
  for(let i=0;i<n;i++){
    const j=(i+1)%n;
    m.quad(lo[i],lo[j],hi[j],hi[i],col);
  }
}
function cap(m,poly,col){
  for(let i=2;i<poly.length;i++) m.tri(poly[0],poly[i-1],poly[i],col);
}
function rectangle(x,y,z,w,d,b=0){
  const l=x-w*.5, r=x+w*.5, f=z+d*.5, k=z-d*.5;
  if(!b) return [[l,y,f],[r,y,f],[r,y,k],[l,y,k]];
  return [[l+b,y,f],[r-b,y,f],[r,y,f-b],[r,y,k+b],[r-b,y,k],[l+b,y,k],[l,y,k+b],[l,y,f-b]];
}
function box(m,x,y,z,w,h,d,col,underside=true){
  const a=rectangle(x,y-h*.5,z,w,d), b=rectangle(x,y+h*.5,z,w,d);
  band(m,a,b,col);
  cap(m,b,col);
  if(underside) cap(m,a.reverse(),col);
}
// Lathe and rod helpers also work for horizontal poles and tapered limbs.
function lathe(m,x,z,n,rings,top){
  let last;
  for(const [y,r,col] of rings){
    const now=around(n,a=>[x+r*sin(a),y,z+r*cos(a)]);
    if(last) band(m,last,now,col);
    last=now;
  }
  if(top) cap(m,last,top);
}
function rod(m,a,b,r,R,col,n=6,ends=true){
  const v=unit(sub(b,a));
  const u=unit(cross(abs(v[1])>.96?[0,0,1]:[0,1,0],v));
  const w=cross(v,u);
  const off=around(n,k=>add(mul(w,cos(k)),mul(u,sin(k))));
  const lo=off.map(d=>add(a,mul(d,r))), hi=off.map(d=>add(b,mul(d,R)));
  band(m,lo,hi,col);
  if(ends){cap(m,hi,col);cap(m,lo.reverse(),col)}
}
function bead(m,x,y,z,rx,ry,rz,col,n=6){
  const top=[x,y+ry,z], bottom=[x,y-ry,z];
  const loop=around(n,a=>[x+rx*sin(a),y,z+rz*cos(a)]);
  for(let i=0;i<n;i++){
    const j=(i+1)%n;
    m.tri(top,loop[i],loop[j],col);
    m.tri(bottom,loop[j],loop[i],col);
  }
}

// A folded pennant. Weight by vertex leaves the hoist fixed as the tip ripples.
function flag(m,base,length,height){
  const h=base+height;
  rod(m,[0,base,0],[0,h+.05,0],.037,.027,'#743a21',7);
  bead(m,0,h+.066,0,.058,.068,.058,gold,7);
  const seam=(t,f)=>{
    const crest=.04*sin(t*7)-.055*t;
    return [-length*t,h-.065+crest-height*(.47*(1-t)*f+.215*t),length*(.07*sin(t*7.7)+.09*t),max(.001,t)];
  };
  for(let i=0;i<9;i++){
    const a=i/9,b=(i+1)/9;
    const color=i===0?'#ff4a32':i<4?'#f31b29':'#e51429';
    if(i===8) m.tri(seam(a,0),seam(b,.5),seam(a,1),color,1);
    else m.quad(seam(a,0),seam(b,0),seam(b,1),seam(a,1),color,b);
  }
}

const towerRings=[
  [-.26,1.065],[.1,1.04,'#d89b55'],[.34,.98,'#e5af62'],
  [1.93,.775,sand],[2.06,.84,'#e3a75c'],[2.24,.833,'#f5c97e'],
  [2.28,.794,light],[2.28,.542,light],[2.17,.51,'#cc8d48']
];

function towerMerlon(m,a){
  const rim=(y,r,R,h)=>[
    polar(R,y,a-h),polar(R,y,a),polar(R,y,a+h),
    polar(r,y,a+h),polar(r,y,a),polar(r,y,a-h)
  ];
  const lo=rim(2.24,.52,.826,.297),mid=rim(2.573,.54,.8,.263),hi=rim(2.62,.57,.76,.224);
  band(m,lo,mid,'#f3c375');band(m,mid,hi,light);
  m.quad(hi[0],hi[1],hi[4],hi[5],cream);m.quad(hi[1],hi[2],hi[3],hi[4],cream);
}

function towerWindow(m,a){
  const face=(x,y,d)=>add(polar(1.03-.129*y+d,y,a),[x*cos(a),0,-x*sin(a)]);
  const arch=(r,d)=>[
    face(r,1.02,d),face(r,1.42,d),face(.7*r,1.42+.7*r,d),
    face(0,1.42+r,d),face(-.7*r,1.42+.7*r,d),face(-r,1.42,d),face(-r,1.02,d)
  ];
  const edge=arch(.117,.023),inside=arch(.086,.006);
  band(m,edge,inside,'#be813d');
  cap(m,inside,'#7a4928');
  m.quad(face(-.126,.98,.018),face(.126,.98,.018),face(.117,1.025,.045),face(-.117,1.025,.045),light);
}

// Narrow the foot on the washed-out side, leaving a damp, scalloped ledge.
function scouredFoot(m,damage,dir,broken=false){
  let prev;
  const wet=damage>.55?'#ab7040':'#ca8e4f';
  for(const [y,r,loss,col] of [[-.26,1.065,.19],[.09,1.04,.31,wet],
    [.32,.985,.23,wet],[.49,.962,.083,'#da9953'],[.62,.944,0,'#e5af62']]){
    const ring=around(24,a=>{
      const k=.53+.34*cos(a-dir)+.13*sin(7*a+.8);
      return polar(r-loss*damage*k,y+.23*loss*damage*sin(5*a),a);
    });
    if(prev)band(m,prev,ring,col);
    prev=ring;
  }
  if(broken)cap(m,prev,'#ce9147');
}

function cracks(m,d){
  if(d<.2)return;
  for(let i=0;i<4;i++){
    let last;
    const reach=(d-.2)*(i%2?1.15:1.55);
    for(let j=0;j<=6;j++){
      const y=.61+reach*j/6, a=i*PI/2+.098*sin(2.55*j+i)+.035*j;
      const w=(.047-.006*j)*d, r=1.033-.129*y;
      const stroke=[polar(r,y,a-w),polar(r,y,a+w),polar(r+.005,y,a+w*1.7)];
      if(last){
        m.quad(last[0],last[1],stroke[1],stroke[0],'#92572f');
        m.quad(last[1],last[2],stroke[2],stroke[1],light);
      }
      last=stroke;
    }
  }
}

function tower(m,damage=0,dir=0){
  if(!damage)lathe(m,0,0,24,towerRings,'#edb96b');
  else{
    scouredFoot(m,damage,dir);
    lathe(m,0,0,24,[[.62,.944],...towerRings.slice(3)],'#edb96b');
    cracks(m,damage);
  }
  for(let k=0;k<6;k++)towerMerlon(m,k*TAU/6);
  for(let k=0;k<4;k++)towerWindow(m,k*PI/2+PI/4);
  lathe(m,0,0,10,[[2.16,.18],[2.28,.12,'#db9e52']],light);
  flag(m,2.18,1.12,1.78);
}

// A broken sector has the same curved outer surface as the intact tower.
// Close the cut faces so tumbling pieces expose a darker interior.
function sector(m,a,n,profile){
  let prev;
  for(const [y,r,col] of profile){
    const ring=[];
    for(let j=0;j<=n;j++)ring.push(polar(r,y,a+(j-n*.5)*TAU/24));
    const core=[0,y,0];
    if(prev){
      for(let j=0;j<n;j++)m.quad(prev[j],prev[j+1],ring[j+1],ring[j],col);
      if(y!==prev[n+1][1])for(const j of [0,n])m.quad(prev[j],prev[n+1],core,ring[j],'#d6954f');
    }else cap(m,[core,...ring],'#bd8249');
    ring.push(core);
    prev=ring;
  }
  cap(m,prev.reverse(),sand);
}

const middle=[[.62,.944],[1.81,.79,sand]];
const crown=[[1.81,.79],...towerRings.slice(3)];
const crumble=t=>{t=min(1,max(0,t));return t*t*(3-2*t)};

// Freeze the terrain at failure to compute each chunk's ballistic path.
// The mesh and the loose sand solver share impact times and positions.
export function fractures(fall,heightAt){
  const {x,y,z,yaw=0,scale=1,dx,dz,seed=0}=fall;
  const rand=k=>{
    const v=sin(13.534*k+seed*31.26)*43758;
    return v-Math.floor(v);
  };
  const ground=(u,v)=>heightAt?(heightAt(x+u*scale,z+v*scale)-y)/scale:0;
  return Array.from({length:11},(_,k)=>{
    const pole=k===10,top=k>=4;
    const a=pole?0:top?(k-4)*TAU/6:k*PI/2+PI/4;
    const r=pole?0:top?.59:.58,h=pole?2.18:top?2.14:1.21;
    const t=pole?.38:top?.31+.082*rand(k):.24+.064*rand(k);
    const theta=.16+1.78*t*t;
    const s=sin(theta),c=cos(theta),u=r*sin(a+yaw),v=r*cos(a+yaw);
    const along=dx*u+dz*v,shift=h*s+along*(c-1);
    const Y=h*c-along*s-.91*t*t;
    const vx=dx*3.56*t*(Y+.91*t*t)+u*(.55+rand(k));
    const vz=dz*3.56*t*(Y+.91*t*t)+v*(.55+rand(k));
    const vy=-1.82*t-3.56*t*(along+shift);
    const px=u+dx*shift,pz=v+dz*shift;
    let hit=.49;
    for(let j=0;j<3;j++){
      const floor=ground(px+vx*hit,pz+vz*hit)+(pole?.075:.19);
      hit=max(.04,(vy+Math.sqrt(vy*vy+19.6*max(0,Y-floor)))/9.8);
    }
    return {a,r,h,t,hit,px,pz,Y,vx,vy,vz,twist:(rand(k+3)-.5)*1.35,spin:.25*rand(k),
      impact:t+hit,span:.4+.13*rand(k+9),pole};
  });
}
export function collapsingTower(m,fall,age,heightAt){
  if(age<0)return;
  const {x,y,z,yaw=0,scale=1,dx,dz}=fall;
  const dir=atan2(dx,dz)-yaw;
  const parts=fall.parts||fractures(fall,heightAt);
  function piece(k){
    const {a,r,h,t,hit,px,pz,Y,vx,vy,vz,twist:rate,spin,impact,span,pole:flagpole}=parts[k];
    const pivot=min(t,age),theta=.16+1.78*pivot*pivot;
    const dt=max(0,age-t),air=min(dt,hit),rest=dt-air;
    let X=px+vx*air,Z=pz+vz*air,level=Y+vy*air-4.9*air*air;
    if(age<t){
      const u=r*sin(a+yaw),v=r*cos(a+yaw),along=dx*u+dz*v;
      const shift=h*sin(theta)+along*(cos(theta)-1);
      X=u+dx*shift;Z=v+dz*shift;level=h*cos(theta)-along*sin(theta)-.91*age*age;
    }
    const decay=crumble((age-impact)/span);
    if(decay>=1)return null;
    const settle=crumble(rest/.25);
    const size=1-decay,flatten=flagpole?1:1-.46*settle;
    level-=.23*decay;
    const pitch=theta+(flagpole?1.51-theta:1.52*hit+spin)*air/hit;
    const twist=yaw+air*rate;
    const C=cos(pitch),S=sin(pitch),A=cos(twist),B=sin(twist);
    const cx=r*sin(a),cz=r*cos(a);
    return transformed(m,([i,j,k,w])=>{
      const U=(i-cx)*A+(k-cz)*B,V=(k-cz)*A-(i-cx)*B;
      const D=dx*U+dz*V,L=(j-h)*S+D*(C-1);
      return [x+scale*(X+size*(U+dx*L)),y+scale*(level+size*flatten*((j-h)*C-D*S)),
        z+scale*(Z+size*(V+dz*L)),w&&w*size*(1-.91*settle)];
    });
  }
  if(age<.24){
    const angle=Math.tan(.16+1.78*age*age);
    tower(local(m,x,y-scale*.91*age*age,z,yaw,scale,0,-dx*angle,-dz*angle),1,dir);
  }else{
    if(age<.61){
      const d=crumble((age-.24)/.37);
      scouredFoot(local(m,x,y-scale*(.055+.69*d),z,yaw,scale,0,-.27*dx,-.27*dz),1,dir,true);
    }
    for(let i=0;i<4;i++){
      const a=i*PI/2+PI/4,b=piece(i);
      if(b){sector(b,a,6,middle);towerWindow(b,a);}
    }
    for(let i=0;i<6;i++){
      const a=i*TAU/6,b=piece(i+4);
      if(b){sector(b,a,4,crown);towerMerlon(b,a);}
    }
    const pole=piece(10);
    if(pole)flag(pole,2.18,1.12,1.78);
  }
}

function merlon(m,x,y,w,d,h){
  const lo=rectangle(x,y-.04,0,w,d,.046);
  const mid=rectangle(x,y+h-.042,0,w*.87,d*.92,.048);
  const hi=rectangle(x,y+h,0,w*.81,d*.83,.04);
  band(m,lo,mid,'#f2be70'); band(m,mid,hi,light); cap(m,hi,cream);
}

function arch(m){
  const r=.681, R=.823, spring=.695, H=1.625, w=1.25;
  const depth=y=>.49-.062*y;
  const pt=(x,y,s,off=0)=>[x,y,s*(depth(y)+off)];
  const curve=(i,rad,s,off)=>pt(-cos(PI*i/12)*rad,spring+sin(PI*i/12)*rad,s,off);
  for(const side of [-1,1]){
    const sideMesh=local(m,0,0,0,side===1?0:PI);
    // Jambs and the upper corners outside the arch.
    for(const [a,b] of [[-.24,spring],[spring,H]]){
      const l=a<0?r:R;
      const p1=rectangle((w+l)*.5,a,0,w-l,2*depth(a));
      const p2=rectangle((w+l)*.5,b,0,w-l,2*depth(b));
      band(sideMesh,p1,p2,sand);
    }
    box(sideMesh,.749,.297,0,.15,.805,.995,'#f6c87a',false);
    box(sideMesh,.745,.692,0,.193,.094,1.015,light,false);
  }
  for(let i=0;i<12;i++){
    const a=curve(i,r,1,0), b=curve(i+1,r,1,0), c=curve(i+1,r,-1,0), d=curve(i,r,-1,0);
    m.quad(a,b,c,d,'#d49b54');
    for(const s of [-1,1]){
      const p=curve(i,R,s,0),q=curve(i+1,R,s,0);
      const u=pt(p[0],H,s),v=pt(q[0],H,s);
      if(s>0) m.quad(p,q,v,u,sand);
      else m.quad(u,v,q,p,sand);
      const reveal=i===5||i===6?.075:.042;
      const A=curve(i,r,s,reveal),B=curve(i+1,r,s,reveal);
      const C=curve(i+1,R,s,reveal),D=curve(i,R,s,reveal);
      const col=i%2?'#ffd990':'#f7c477';
      if(s>0) m.quad(A,B,C,D,col);
      else m.quad(D,C,B,A,col);
      m.quad(A,curve(i,r,s,0),curve(i+1,r,s,0),B,'#d69b52');
      m.quad(D,C,q,p,light);
    }
  }
  box(m,0,H,0,2.51,.095,.84,light,false);
  for(let i=-2;i<=2;i++) merlon(m,i*.52,H+.04,.333,.75,i===0?.32:.25);
  // Short plank apron, with skids disappearing into the sand.
  const ramp=local(m,0,.045,1.022,-PI/2,1,-.077);
  for(const s of [-1,1]) box(ramp,0,-.085,s*.475,1.94,.16,.104,timber,false);
  for(let i=0;i<9;i++) box(ramp,i*.207-.826,.008,0,.192,.078,1.168+.023*sin(7*i),i%2?'#c8874c':'#de9c59');
  for(const s of [-1,1]) for(const t of [.514,1.741]){
    lathe(m,.645*s,t,7,[[-.22,.069],[.25-(t>1?.08:0),.067,timber]],'#ffcd84');
  }
}
function span(m,x1,y1,z1,x2,y2,z2){
  const dx=x2-x1,dz=z2-z1;
  const len=max(.03,hypot(dx,dz));
  return [local(m,(x1+x2)*.5,(y1+y2)*.5,(z1+z2)*.5,atan2(-dz,dx),1,(y2-y1)/len),len];
}
export function wall(m,x1,y1,z1,x2,y2,z2){
  const [b,l]=span(m,x1,y1,z1,x2,y2,z2);
  const w=l+.052;
  let prev=rectangle(0,-.265,0,w,.808);
  for(const [h,d,col] of [[.12,.733,'#de9c59'],[1.112,.515,sand],[1.15,.565,'#e6ae62'],[1.22,.565,'#f3c074'],[1.24,.525,light]]){
    const next=rectangle(0,h,0,w,d);
    band(b,prev,next,col);
    prev=next;
  }
  cap(b,prev,light);
  const n=min(12,max(1,Math.round(l/.783)));
  for(let i=0;i<n;i++) merlon(b,((i+.5)/n-.5)*l,1.24,min(.48,max(.159,l/n*.572)),.512,.26);
}
export function bridge(m,x1,y1,z1,x2,y2,z2){
  const [b,l]=span(m,x1,y1,z1,x2,y2,z2);
  const n=min(48,max(1,Math.round(l/.337))), dx=l/n;
  for(const s of [-1,1]) box(b,0,.044,s*.52,l+.02,.16,.121,'#774530');
  for(let i=0;i<n;i++) box(b,dx*(i+.5)-l*.5,.144,0,dx*.94,.105,1.351+.035*sin(i*11),['#d79250','#eda85d','#ce8043','#e9a960'][i%4]);
  const spans=min(10,max(1,Math.round(l/2)));
  for(const side of [-1,1]){
    const z=side*.615;
    const p=(i,y)=>[(i/spans-.5)*l*.942,y,z];
    for(let i=0;i<=spans;i++){
      rod(b,p(i,-1.02),p(i,.549),.095,.084,timber,7);
      rod(b,p(i,.456),p(i,.502),.089,.091,'#ffe095',7,false);
      if(i===spans) continue;
      for(let j=0;j<3;j++){
        const cord=t=>p(i+t/3,.49-.085*sin(t*PI/3));
        rod(b,cord(j),cord(j+1),.027,.027,'#f7cb82',4,false);
      }
    }
  }
}

function umbrella(m){
  // Alternate scarlet and unbleached canvas over a faceted, scalloped hem.
  const tilted=(r,y,a)=>[r*sin(a)+.14*(y+.15),y-.14*r*sin(a),r*cos(a)];
  rod(m,[0,-.21,0],tilted(0,1.956,0),.044,.035,'#b87737',8);
  for(let k=0;k<10;k++){
    const col=k%2?'#fff9d7':'#fa302a';
    const edge=k%2?'#fce6aa':'#d41b24';
    const a=k*TAU/10;
    rod(m,tilted(0,1.636,a),tilted(1.091,1.483,a),.013,.016,'#d3a264',4,false);
    for(let i=0;i<4;i++){
      const strip=j=>{
        const b=a+j*TAU/40, q=sin(j*PI/4);
        return [tilted(.535,1.854+q*.036,b),tilted(1.134,1.496+q*.025,b),tilted(1.147,1.419-q*.107,b)];
      };
      const p=strip(i),q=strip(i+1);
      m.tri(tilted(0,2.005,a),p[0],q[0],col);
      m.quad(p[0],p[1],q[1],q[0],col);
      m.quad(p[1],p[2],q[2],q[1],edge);
    }
  }
  const tip=tilted(0,2.06,0);
  rod(m,tilted(0,1.94,0),tip,.102,.047,'#ffbf3f',9);
  // A folded edge and contrasting woven stripes at either end of the towel.
  const towel=local(m,-.626,0,.446,-.32);
  box(towel,0,.005,0,.826,.067,1.745,'#20a3ad',false);
  for(const s of [-1,1]){
    for(const [d,w] of [[.6,.037],[.708,.104],[.814,.033]]) box(towel,0,.041,s*d,.829,.007,w,'#fff8d5',false);
    for(let j=0;j<7;j++) box(towel,j*.121-.363,.019,.894*s,.055,.028,.076,'#f4d597',false);
  }
  lathe(towel,0,-.438,12,[[.045,.252],[.087,.282,'#d69738'],[.098,.158,'#ffd36a'],[.147,.153,'#ce4635'],[.22,.121,'#edb34d']],'#ffe494');
}

function boat(m){
  // A tapered hull with a timber deck and inset cockpit.
  const keel=[[-.322,.594],[0,1.072],[.322,.594],[.524,.079],[.48,-.734],[.382,-.95],[-.382,-.95],[-.48,-.734],[-.524,.079]];
  const loop=(s,h,curve)=>keel.map(([x,z])=>[x*s,h+curve*max(0,z*z-.12),z*s]);
  let last=loop(.593,-.309,.047);
  cap(m,last.slice().reverse(),'#7e2824');
  for(const [s,h,c,curve] of [[.908,.028,'#a62422',.082],[.933,.075,'#fff0b8',.085],[1,.27,'#e12b28',.122],[.995,.325,'#ff5340',.122],[.901,.33,'#fff6ce',.122],[.873,.24,'#8c3e22',.043]]){
    const next=loop(s,h,curve);
    band(m,last,next,c);
    last=next;
  }
  cap(m,last,'#e0a462');
  box(m,0,.282,-.442,.523,.07,.57,'#804026');
  box(m,0,.345,-.55,.82,.057,.133,'#f8c17a');
  box(m,.025,.34,-.195,.83,.08,.143,'#f8c17a');
  const mast=local(m,0,.226,.105,.386);
  rod(mast,[0,0,0],[0,1.966,0],.037,.028,'#754025',7);
  rod(mast,[-1.006,.264,-.333],[.012,.219,.04],.024,.027,timber);
  // A convex mainsail and smaller red jib, with a woven band near the clew.
  for(const side of [-1,1]){
    const point=(i,u)=>{
      const t=i/6, width=(side<0?.945:.683)*(1-t);
      const x=side*(width*u+.027), y=.229+(side<0?1.464:1.198)*t;
      return [x,y+.044*u*(1-t),.027+.158*sin(PI*u)*sin(PI*t)+u*width*(side<0?-.367:.672)];
    };
    for(let i=0;i<6;i++){
      const c=side<0?(i===1?'#fa3b32':'#fffbe3'):(i===0?'#fff2c4':'#f6322d');
      for(let j=0;j<5;j++){
        const u=side>0?j/5:1-j/5,v=u+side/5;
        const A=point(i,u), B=point(i,v), C=point(i+1,v), D=point(i+1,u);
        if(i===5) mast.tri(A,B,C,c);
        else mast.quad(A,B,C,D,c);
      }
    }
  }
  mast.tri([0,1.907,0],[-.446,1.843,.041],[0,1.73,0],'#ffb628',.75);
}

function torch(m,time){
  const h=1.58;
  rod(m,[0,-.256,0],[0,1.28,0],.065,.057,'#844328',7);
  lathe(m,0,0,8,[
    [1.045,.074],[1.234,.087,'#f0aa50'],[1.538,.181,'#814525'],
    [1.552,.186,'#ffc16a'],[h,.192,'#f2ac53']
  ],'#452723');
  for(let i=0;i<8;i++){
    const a=i*TAU/8;
    rod(m,polar(.095,1.23,a),polar(.182,1.524,a+.292),.021,.024,'#d78c3b',4,false);
  }
  const shift=.055*sin(time*7.9);
  const height=2.087+.066*cos(time*12);
  rod(m,[0,h,0],[.017,1.757,0],.07,.134,'#ff6912',7);
  rod(m,[.017,1.757,0],[shift+.069,height,shift],.134,.002,'#ffb212',7);
  rod(m,[.01,1.614,.062],[-.034,1.803,.092],.076,.068,'#fff686',6);
  rod(m,[-.034,1.803,.092],[shift-.04,height-.088,.055],.068,.002,'#ffdf32',6);
}
function chest(m){
  box(m,0,.197,0,1.14,.568,.723,'#6d3521',false);
  for(let j=0;j<3;j++) box(m,0,.097+j*.147,0,1.156,.131,.737,j%2?'#b3642a':'#d28b43',false);
  const lid=(x,w,r,brass)=>{
    const p=(i,s)=>[x+s*w/2,.489+r*.773*sin(PI*i/8),r*cos(PI*i/8)];
    for(let i=0;i<8;i++){
      m.quad(p(i,-1),p(i,1),p(i+1,1),p(i+1,-1),brass?gold:(i%2?'#b3632b':'#cc7f37'));
      if(!brass) for(const side of [-1,1]) m.tri([x+side*w/2,.486,0],p(side<0?i+1:i,side),p(side<0?i:i+1,side),'#8c451e');
    }
  };
  lid(0,1.169,.382,false);
  for(const s of [-1,1]){
    box(m,s*.439,.218,0,.094,.523,.772,'#f8b736',false);
    lid(s*.439,.094,.394,true);
    for(const y of [.098,.367,.562]) bead(m,s*.439,y,.39,.024,.025,.016,'#fff09f',5);
  }
  for(const y of [.045,.477]) box(m,0,y,0,1.192,.052,.788,'#ffcb55',false);
  box(m,0,.427,.407,.21,.249,.047,'#ffca45');
  rod(m,[0,.46,.432],[0,.46,.44],.042,.043,'#392615',7);
  box(m,0,.408,.436,.04,.068,.013,'#392615');
  for(const [x,z] of [[.639,.51],[.849,.288],[.433,.65],[.576,.608]]) lathe(m,x,z,8,[[-.01,.109],[.058,.112,'#e68b26']],gold);
}

function crab(m,time){
  const red='#ea3721', orange='#ff642c', dark='#b0241c';
  const wave=sin(time*5);
  lathe(m,0,.01,10,[[.066,.154],[.15,.268,orange],[.248,.255,red],[.3,.14,'#ff612a']],'#ff8342');
  for(const s of [-1,1]){
    for(let i=0;i<3;i++){
      const step=.051*sin(i*PI+time*9*s), z=.114-i*.148;
      const knee=[s*(i===1?.448:.391),.125,z-.043+step];
      rod(m,[s*.158,.141,z],knee,.038,.032,dark,4,false);
      rod(m,knee,[knee[0]+s*.081,.012+max(0,step),z-.068],.033,.011,orange,4,false);
    }
    const h=.316+wave*.05*s;
    rod(m,[.201*s,.139,.089],[.413*s,h,.239],.044,.055,red,5,false);
    bead(m,.421*s,h,.271,.147,.121,.096,orange,7);
    rod(m,[.49*s,h+.018,.274],[.48*s,h+.143,.349],.066,.015,red,5,false);
    rod(m,[.393*s,h+.019,.278],[.351*s,h+.143,.348],.053,.011,red,5,false);
    rod(m,[s*.097,.21,.137],[s*.112,.368,.137],.028,.026,dark,5,false);
    bead(m,s*.112,.381,.141,.074,.076,.072,'#fffde9',8);
    bead(m,s*.11,.387,.192,.046,.052,.042,'#241920',7);
  }
}
function star(m){
  const orange='#ff831d', red='#ed4925';
  const center=[0,.145,0], N=5;
  for(let i=0;i<N;i++){
    const a=TAU*i/N;
    const p=polar(.137,.041,a-PI/N),q=polar(.137,.041,a+PI/N);
    const r=polar(.207,.098,a+.041), t=polar(.392,.026,a+.11);
    m.tri(center,p,r,orange);m.tri(center,r,q,'#fe5d21');
    m.tri(p,t,r,'#ff7428');m.tri(r,t,q,red);
    for(const [u,v] of [[p,t],[t,q]]){
      m.quad([u[0],-.034,u[2]],[v[0],-.034,v[2]],v,u,'#d73b1c');
    }
    for(const [b,y,d] of [[.123,.119,.021],[.231,.095,.016]]){
      const [x,,z]=polar(b,y,a+.046);
      const colors='#ffdd75';
      const pts=around(3,k=>add([x,y,z],polar(d,0,k)));
      for(let j=0;j<3;j++) m.tri(pts[j],pts[(j+1)%3],[x,y+d,z],colors);
    }
  }
}
function shell(m){
  const hinge=[0,.057,-.238];
  const ridge=i=>{
    const theta=(i/18-.5)*1.728;
    const r=i%2 ? .45 : .401;
    return [[.328*sin(theta),i%2?.142:.109,.258*cos(theta)-.226],[r*sin(theta),.038,r*cos(theta)-.216]];
  };
  for(let i=0;i<18;i++){
    const [a,b]=ridge(i),[c,d]=ridge(i+1);
    m.tri(hinge,a,c,i%2?'#ffad81':'#ffdec2');
    m.quad(a,b,d,c,i%2?'#ffdbbc':'#fffae5');
    m.tri(b,[0,-.029,-.145],d,'#efa179');
  }
  for(const s of [-1,1]) m.tri(hinge,[.154*s,.023,-.261],[s*.118,.066,-.103],'#ffb189');
}

const build={arch, decor:umbrella, boat, torch, chest, crab, star, shell};
export function model(m,kind,x,y,z,yaw=0,scale=1,time=0,gx=0,gz=0,damage=0){
  if(kind==='tower'){
    tower(local(m,x,y,z,yaw,scale,0,-gx,-gz),damage,atan2(gx,gz)-yaw);
  }else build[kind]?.(local(m,x,y,z,yaw,scale,0,gx,gz),time);
}
