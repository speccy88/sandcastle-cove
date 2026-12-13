// The CPU renderer uses the same meshes as WebGPU. Orthographic projection
// lets us reuse the opaque buffers until the terrain or the camera changes.
const {ceil, floor, min, max, abs, sqrt, sin, cos, exp, round} = Math;
const SS = 1536, SC = SS / 64;
// During camera motion halve the inner grid resolution, except at the
// outermost edges. Every exterior vertex still has a matching inner point.
function previewGrid(){
  const faces=[]
  for(let j=2;j<193;j+=2)for(let i=2;i<193;i+=2){
    const d=i+193*j
    if(j>2&&i>2&&j<192&&i<192){
      faces.push(d-388,d-2,d, d,d-386,d-388)
      continue
    }
    const rim=[d-388]
    if(i===2)rim.push(d-195)
    rim.push(d-2)
    if(j===192)rim.push(d-1)
    rim.push(d)
    if(i===192)rim.push(d-193)
    rim.push(d-386)
    if(j===2)rim.push(d-387)
    for(let k=0;k<rim.length;k++)faces.push(d-194,rim[k],rim[(k+1)%rim.length])
  }
  return new Uint32Array(faces)
}
const coarse=previewGrid()

const pack = (r,g,b,a=255) => min(255,max(0,r)) | min(255,max(0,g))<<8 |
  min(255,max(0,b))<<16 | a<<24;

// Tileable caustics, tilted wavelets and noise. Two copies drift across
// one another at different speeds so the highlights move and dissolve.
function seaTexture() {
  let seed = 523452;
  const random = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296);
  const t = new Uint32Array(65536), lattice = new Float32Array(512);
  for(let i=0;i<lattice.length;i++) lattice[i]=.12+random()*.76;
  const w = Math.PI/128;
  for(let j=0;j<256;j++) for(let i=0;i<256;i++){
    const a=i*w, b=j*w;
    const u=i/16+.11*sin(9*b+4*a)+.14*cos(5*a-b)+.05*cos(14*b+10*a);
    const v=j/16+.16*sin(6*a+5*b)+.10*sin(7*b-2*a)+.04*sin(19*a+7*b);
    let p=8, q=8;
    for(let y=floor(v)-1; y<=floor(v)+1; ++y) for(let x=floor(u)-1; x<=floor(u)+1; ++x) {
      const k=((x&15)+(y&15)*16)*2;
      const d=(x+lattice[k]-u)**2+(y+lattice[k+1]-v)**2;
      if(d<p){q=p;p=d}else if(d<q)q=d;
    }
    const l=(sqrt(q)-sqrt(p))*6;
    const c=255/(1+l*l);
    const f=sin(3*a+7*b)+sin(7*a-4*b)+cos(10*b-5*a);
    const s=sin(8*a+23*b+1.8*f)+.74*sin(-12*a+36*b+.87*f)+.56*cos(8*b+16*a+f)+.34*sin(29*a-33*b)+.22*sin(41*b-17*a);
    const m=sin(6*a+4*b)+cos(11*b-3*a)+.75*sin(19*a+8*b);
    t[i+(j<<8)] = (c|0) | (128+42*f)<<8 | (128+44*s)<<16 | (128+45*m)<<24;
  }
  return t;
}
function oceanPalette(night){
  const data=new Float32Array(512*8);
  for(let i=0;i<512;i++){
    const z=i/100, k=i*8, thick = 1-exp(-1.5*z);
    data[k]=exp(-2.03*z);
    data[k+1]=exp(-.49*z);
    data[k+2]=exp(-.54*z);
    data[k+3]=9*thick*exp(-.21*z)*(1-night*.84);
    data[k+4]=88*(1-exp(-2.45*z))*exp(-.115*z)*(1-night*.80);
    data[k+5]=125*(1-exp(-3.65*z))*exp(-.073*z)*(1-night*.62);
    data[k+6]=min(1,.25+z*2.1)*(1-night*.6);
    data[k+7]=max(0,1-z*.215);
  }
  return data;
}
// Light-space XY coordinates are the horizontal intersection of a ray
// with sea level. A height buffer suffices for all islands and slopes.
function drawShadow(map,mesh,lx,lz){
  const v=mesh.data, ind=mesh.indices, n=mesh.elements??(ind?ind.length:mesh.count);
  for(let i=0;i<n;i+=3){
    const a=(ind?ind[i]:i)*10,b=(ind?ind[i+1]:i+1)*10,c=(ind?ind[i+2]:i+2)*10;
    const ah=v[a+1],bh=v[b+1],ch=v[c+1];
    const ax=(v[a]-lx*ah)*SC+SS*.5-.5,ay=(v[a+2]-lz*ah)*SC+SS*.5-.5;
    const bx=(v[b]-lx*bh)*SC+SS*.5-.5,by=(v[b+2]-lz*bh)*SC+SS*.5-.5;
    const cx=(v[c]-lx*ch)*SC+SS*.5-.5,cy=(v[c+2]-lz*ch)*SC+SS*.5-.5;
    const top=max(0,ceil(min(ay,by,cy))),bottom=min(SS-1,floor(max(ay,by,cy)));
    const left=max(0,ceil(min(ax,bx,cx))),right=min(SS-1,floor(max(ax,bx,cx)));
    if(top>bottom||left>right) continue;
    const det=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
    if(abs(det)<1e-8)continue;
    const u=(cy-ay)/det, w=(ay-by)/det, s=(ax-cx)/det, t=(bx-ax)/det;
    const startB=(left-ax)*u, startC=(left-ax)*w;
    for(let y=top;y<=bottom;y++){
      let B=startB+(y-ay)*s,C=startC+(y-ay)*t;
      for(let x=left,j=y*SS+left;x<=right;x++,j++,B+=u,C+=w){
        if(B<0||C<0||B+C>1) continue;
        const h=ah+B*(bh-ah)+C*(ch-ah);
        if(h>map[j])map[j]=h;
      }
    }
  }
}
function lightAmount(map,x,y,z,lx,lz,bias){
  const u=(x-y*lx)*SC+SS*.5-.5,v=(z-y*lz)*SC+SS*.5-.5;
  const i=u|0,j=v|0;
  if(i<1||j<1||i>=SS-2||j>=SS-2)return 0;
  const k=i+SS*j,h=y+bias, a=u-i, b=v-j;
  const a0=map[k]>h?1:0,a1=map[k+1]>h?1:0;
  const b0=map[k+SS]>h?1:0,b1=map[k+SS+1]>h?1:0;
  return (a0+(a1-a0)*a)*(1-b)+(b0+(b1-b0)*a)*b;
}
function transform(renderer,mesh,p,kind) {
  const n=mesh.count*10,v=mesh.data;
  if(renderer.transformed.length<n)renderer.transformed=new Float32Array(n+4096);
  const o=renderer.transformed, w=renderer.w*.5,h=renderer.h*.5;
  const gr=kind===0, water=kind===4, cursor=kind===5;
  const lx=p[24]/p[25],lz=p[26]/p[25], map=renderer.map;
  const night=p[31], time=p[27];
  const dx=p[0]*w,dy=p[1]*w,dz=p[2]*w,xx=(p[3]+1)*w-.5;
  const ex=-p[4]*h,ey=-p[5]*h,ez=-p[6]*h,yy=(1-p[7])*h-.5;
  for(let i=0;i<n;i+=10){
    const x=v[i];
    let y=v[i+1],z=v[i+2];
    if(kind===3&&v[i+9]>0&&v[i+9]<=1){
      const weight=v[i+9];
      z+=weight*.147*sin(x*5+time*5.5);
      y+=weight*.048*sin(x*6+time*6.5);
    }
    o[i]=x*dx+y*dy+z*dz+xx;
    o[i+1]=x*ex+y*ey+z*ez+yy;
    o[i+2]=x*p[8]+y*p[9]+z*p[10]+p[11];
    if(water){
      const nx=v[i+3],nz=v[i+5];
      const face=max(-.54,min(.56,2*(nx*p[24]+nz*p[26])/sqrt(1+nx*nx+nz*nz)));
      o[i+3]=(79*face+36*max(-.28,min(.65,y)))*(.32+.68*(1-night));
      continue;
    }
    if(cursor)continue;
    const nx=v[i+3], ny=v[i+4], nz=v[i+5], mat=v[i+9];
    const sign=gr||nx*p[28]+ny*p[29]+nz*p[30]>=0?1:-1;
    const direct=max(0,(nx*p[24]+ny*p[25]+nz*p[26])*sign);
    const sky=ny*sign;
    const bias=min(.18,.035+.097*(1-direct));
    let shade=kind===3||(renderer.quick&&kind!==1)?lightAmount(map,x,y,z,lx,lz,bias):0;
    const flag=(mat>0&&mat<=1);
    const sun=direct*(1-shade), aml=.685+.07*sky;
    let r=aml+.371*sun-.08*shade,g=aml+.334*sun-.069*shade,b=aml+.278*sun-.034*shade;
    if(flag){r=1;g=.95;b=.91}
    r*=1-night*.70;g*=1-night*.66;b*=1-night*.48;
    let glow=0;
    if(night>.02){
      for(let k=32;k<p.length;k+=4)if(p[k+3]){
        const u=x-p[k],e=y-p[k+1],d=z-p[k+2];
        const dist=u*u+e*e+d*d;
        if(dist<24)glow+=night*max(0,2.1/(1+dist)-.084);
      }
    }
    o[i+3]=v[i+6]*255*(r+glow)+glow*95+night*9;
    o[i+4]=v[i+7]*255*(g+.46*glow)+glow*36+night*6;
    o[i+5]=v[i+8]*255*(b+.14*glow)+glow*6+night*14;
    o[i+6]=gr?1:flag?3:2;
  }
  return o;
}
function solids(renderer,mesh,p,kind){
  const cursor=kind===5, v=mesh.data, ind=renderer.quick&&kind===0&&mesh.count===193*193?coarse:mesh.indices, n=mesh.elements??(ind?ind.length:mesh.count);
  const color=renderer.pixels, depth=renderer.depth, W=renderer.w,H=renderer.h;
  const o=transform(renderer,mesh,p,kind), smooth=kind===0;
  for(let k=0;k<n;k+=3){
    const a=(ind?ind[k]:k)*10,b=(ind?ind[k+1]:k+1)*10,c=(ind?ind[k+2]:k+2)*10;
    if(kind===2 && v[a+9]>0 && v[a+9]<=1)continue;
    const ax=o[a],ay=o[a+1],bx=o[b],by=o[b+1],cx=o[c],cy=o[c+1];
    const top=max(0,ceil(min(ay,by,cy))), bottom=min(H-1,floor(max(ay,by,cy)));
    if(top>bottom)continue;
    const left=max(0,ceil(min(ax,bx,cx))),right=min(W-1,floor(max(ax,bx,cx)));
    if(left>right) continue;
    const det=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
    if(abs(det)<1e-8)continue;
    const u=(cy-ay)/det,w=(ay-by)/det,s=(ax-cx)/det,t=(bx-ax)/det;
    const da=o[a+2], db=o[b+2]-da,dc=o[c+2]-da;
    const ra=o[a+3],ga=o[a+4],ba=o[a+5];
    const rgb=cursor?pack(255*v[a+6],255*v[a+7],255*v[a+8]):pack(ra,ga,ba,kind<3&&!renderer.quick?o[a+6]:255);
    const startB=(left-ax)*u, startC=(left-ax)*w;
    for(let y=top; y<=bottom; ++y){
      let B=startB+(y-ay)*s, C=startC+(y-ay)*t;
      for(let x=left,j=y*W+left; x<=right; ++x,++j,B+=u,C+=w){
        if(B<-.00001 || C<-.00001 || B+C>1.00001)continue;
        if(cursor){
          if(v[a+9]<5.5)color[j]=rgb;
          else{
            const dst=color[j];
            color[j]=pack((2*(rgb&255)+(dst&255))*.3333,(2*((rgb>>8)&255)+((dst>>8)&255))*.3333,(2*((rgb>>16)&255)+((dst>>16)&255))*.3333);
          }
          continue;
        }
        const d=da+db*B+dc*C;
        if(d>=depth[j]) continue;
        depth[j]=d;
        if(smooth){
          const A=1-B-C;
          color[j]=pack(A*ra+B*o[b+3]+C*o[c+3], A*ga+B*o[b+4]+C*o[c+4], A*ba+B*o[b+5]+C*o[c+5],renderer.quick?255:1);
        }else color[j]=rgb;
      }
    }
  }
}
// Components of the inverse orthographic projection for a given screen pixel.
function screenToWorld(p,W,H){
  const m=new Float64Array(12);
  for(let i=0;i<3;i++){
    const j=i*4;
    const sx=p[i]/(p[0]**2+p[1]**2+p[2]**2);
    const sy=p[i+4]/(p[4]**2+p[5]**2+p[6]**2);
    const sz=p[i+8]/(p[8]**2+p[9]**2+p[10]**2);
    m[j]=2*sx/W;
    m[j+1]=-2*sy/H;
    m[j+2]=sz;
    m[j+3]=sx*(1/W-1-p[3])+sy*(1-1/H-p[7])-sz*p[11];
  }
  return m;
}
function finishSolids(r,p){
  const d=r.depth, pixels=r.pixels, W=r.w,H=r.h,m=r.inv;
  const map=r.map, lx=p[24]/p[25], lz=p[26]/p[25], night=p[31];
  const scale=abs(m[10])+abs(m[6])+abs(m[2]);
  const radius=max(2,min(9,round(.095/sqrt(m[0]*m[0]+m[8]*m[8]))));
  let rnd=321354;
  for(let y=0,j=0; y<H; ++y){
    let sx=m[1]*y+m[3],sy=m[5]*y+m[7],sz=m[9]*y+m[11];
    for(let x=0; x<W; ++x,++j,sx+=m[0],sy+=m[4],sz+=m[8]){
      const c=pixels[j], a=c>>>24;
      if(a===255)continue;
      const h=d[j],wx=sx+m[2]*h,wy=sy+m[6]*h,wz=sz+m[10]*h;
      const occl=lightAmount(map,wx,wy,wz,lx,lz,a===1?.057:.097);
      let ao=0;
      if(x>radius&&x<W-radius&&y>radius&&y<H-radius){
        const a0=(2*h-d[j-radius]-d[j+radius])*scale;
        const a1=(2*h-d[j-radius*W]-d[j+radius*W])*scale;
        ao=max(0,min(.083,a0*.37))+max(0,min(.083,a1*.37));
      }
      const shadow=occl*(a===1?.326:.233)*(1-night*.65);
      rnd=(Math.imul(rnd,1664525)+1013904223)|0;
      const grain=(rnd>>24)*(a===1?.044:.025)*(1-night*.73);
      const R=(c&255)*(1-shadow-ao)+grain;
      const G=((c>>8)&255)*(1-1.07*shadow-ao)+grain;
      const B=((c>>16)&255)*(1-.93*shadow-ao)+grain;
      pixels[j]=pack(R,G,B);
    }
  }
}
// Rasterize loose grains into the live depth buffer, never the cached beach.
// Project the sun onto the camera axes once, then shade in disc coordinates.
function sandGrains(r,scene,p){
  const W=r.w,H=r.h,pix=r.pixels,depth=r.depth,grain=scene.grains;
  const ax=p[0]*W*.5,az=p[2]*W*.5,ox=(1+p[3])*W*.5-.5;
  const bx=-p[4]*H*.5,by=-p[5]*H*.5,bz=-p[6]*H*.5,oy=(1-p[7])*H*.5-.5;
  const scale=sqrt(ax*ax+az*az),dz=sqrt(p[8]*p[8]+p[9]*p[9]+p[10]*p[10]);
  const sx=(p[24]*ax+p[26]*az)/scale,sy=(p[24]*bx+p[25]*by+p[26]*bz)/scale;
  const sz=p[24]*p[28]+p[25]*p[29]+p[26]*p[30],up=by/scale;
  const lx=p[24]/p[25],lz=p[26]/p[25],night=p[31];
  const red=255*(1-.70*night),green=255*(1-.66*night),blue=255*(1-.48*night);
  for(let i=0;i<scene.grainCount*8;i+=8){
    const x=grain[i],y=grain[i+1],z=grain[i+2],radius=grain[i+3];
    const cx=ax*x+az*z+ox,cy=bx*x+by*y+bz*z+oy;
    const size=max(.68,radius*scale+.12),pad=(size+.5)*1.17;
    if(cx<-pad||cy<-pad||cx>W+pad||cy>H+pad)continue;
    const seed=radius*813+grain[i+5]*2.31,stretch=.86+.28*(seed-floor(seed));
    const rx=(size+.5)*stretch,ry=(size+.5)/stretch;
    const left=max(0,ceil(cx-rx)),right=min(W-1,floor(cx+rx));
    const top=max(0,ceil(cy-ry)),bottom=min(H-1,floor(cy+ry));
    const center=x*p[8]+y*p[9]+z*p[10]+p[11],extent=radius*dz;
    const wet=grain[i+7],base=1-.15*wet;
    const R=grain[i+4]*red*base,G=grain[i+5]*green*base,B=grain[i+6]*blue*base;
    const sun=1-lightAmount(r.map,x,y,z,lx,lz,.038);
    const invX=1/(size*stretch),invY=stretch/size,bevel=stretch>1?.69:-.69;
    for(let j=top;j<=bottom;j++){
      const v=(j-cy)*invY;
      for(let k=left,q=j*W+k;k<=right;k++,q++){
        if(center-extent>=depth[q])continue;
        const u=(k-cx)*invX,d=u*u+v*v;
        const front=sqrt(max(0,1-d)),stop=center-extent*front;
        if(stop>=depth[q])continue;
        const coverage=min(1,.5+size*(1-max((1+d)*.5,abs(bevel*u+.94*v),1.1*abs(u))));
        if(coverage<=0)continue;
        const sky=.5+.5*(v*up+front*p[29]);
        const light=max(0,u*sx+v*sy+front*sz)*sun;
        const c=pix[q],other=1-coverage;
        pix[q]=pack((R*(.65+.176*sky+.267*light)+night*9)*coverage+other*(c&255),
                    (G*(.522+.271*sky+.263*light)+night*6)*coverage+other*(c>>8&255),
                    (B*(.42+.316*sky+.253*light)+night*14)*coverage+other*(c>>16&255));
        if(coverage>=.5)depth[q]=stop;
      }
    }
  }
}
// Draw the translucent surface after ships and marine life, before cursors.
// Lookup tables approximate the absorption of light at each water depth.
function water(r,mesh,p){
  const o=transform(r,mesh,p,4),v=mesh.data,ind=r.quick&&mesh.count===193*193?coarse:mesh.indices,n=mesh.elements??(ind?ind.length:mesh.count);
  const W=r.w,H=r.h,color=r.pixels,depth=r.depth,pal=r.palette,tile=r.texture;
  const m=r.inv, t=p[27], day=1-p[31];
  const sx=37*(m[0]-m[4]*m[2]/m[6]), sy=37*(m[1]-m[5]*m[2]/m[6]);
  const tx=37*(m[8]-m[4]*m[10]/m[6]),ty=37*(m[9]-m[5]*m[10]/m[6]);
  const s0=8192+37*(m[3]-m[7]*m[2]/m[6]), t0=8192+37*(m[11]-m[7]*m[10]/m[6]);
  const s1=s0+t*2.9, t1=t0+t*3.6, s2=s0*1.23-t*5.3, t2=t0*1.23+t*1.7;
  const foamR=74+day*177,foamG=114+day*141,foamB=159+day*92;
  for(let k=0;k<n;k+=3){
    const a=(ind?ind[k]:k)*10,b=(ind?ind[k+1]:k+1)*10,c=(ind?ind[k+2]:k+2)*10;
    const A=v[a+6],B=v[b+6],C=v[c+6];
    if(max(A,B,C)<.001&&max(v[a+4],v[b+4],v[c+4])<.005)continue;
    const ax=o[a],ay=o[a+1],bx=o[b],by=o[b+1],cx=o[c],cy=o[c+1];
    const top=max(0,ceil(min(ay,by,cy))),bottom=min(H-1,floor(max(ay,by,cy)));
    if(top>bottom)continue;
    const left=max(0,ceil(min(ax,bx,cx))),right=min(W-1,floor(max(ax,bx,cx)));
    if(left>right)continue;
    const det=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
    if(abs(det)<1e-8) continue;
    const u=(cy-ay)/det, w=(ay-by)/det, s=(ax-cx)/det, q=(bx-ax)/det;
    const da=o[a+2],db=o[b+2]-da,dc=o[c+2]-da;
    const fa=v[a+7]+.9*v[a+8],fb=v[b+7]+.9*v[b+8]-fa,fc=v[c+7]+.9*v[c+8]-fa;
    const sa=o[a+3],sb=o[b+3]-sa,sc=o[c+3]-sa;
    const wa=v[a+4],wb=v[b+4]-wa,wc=v[c+4]-wa;
    const ma=v[a+9]-4,mb=v[b+9]-v[a+9],mc=v[c+9]-v[a+9];
    const suspended=ma!==0||mb!==0||mc!==0;
    const startB=(left-ax)*u,startC=(left-ax)*w;
    const surfB=B-A,surfC=C-A;
    for(let y=top;y<=bottom;y++) {
      let eb=startB+(y-ay)*s, ec=startC+(y-ay)*q;
      let U=sx*left+sy*y,V=tx*left+ty*y;
      for(let x=left,j=y*W+left; x<=right; ++x,++j,eb+=u,ec+=w,U+=sx,V+=tx){
        if(eb<-.00001||ec<-.00001||eb+ec>1.00001)continue;
        const d=da+db*eb+dc*ec;
        if(d>=depth[j]-1e-7) continue;
        const h=A+surfB*eb+surfC*ec;
        if(h<.002){
          const damp=.245*(wa+wb*eb+wc*ec);
          if(damp>.001){
            const c=color[j],R=c&255,G=(c>>8)&255,B=(c>>16)&255;
            color[j]=pack(R+(9+65*day-R)*damp,G+(10+30*day-G)*damp,B+(18-B)*damp)
          }
          continue;
        }
        depth[j]=d;
        const index=min(511,h*100+.5)<<3;
        const l=tile[((U+s1)&255)+(((V+t1)&255)<<8)];
        const b=tile[((U*1.23+s2)&255)+(((V*1.23+t2)&255)<<8)];
        const n=((l>>8)&255)+(b>>>24)-256;
        const ridge=((l>>16)&255)+((b>>16)&255)-256;
        const caustic=(l&255)+(b&255);
        const wave=(n*.061+ridge*.096);
        const sparkle=max(0,ridge-138)*.018;
        const sun=(sparkle*sparkle*134*day);
        const shimmer=(wave+sun+max(0,caustic-200)*.22*pal[index+7])*pal[index+6];
        const c=color[j];
        let R=(c&255)*pal[index]+pal[index+3]+shimmer*.77;
        let G=((c>>8)&255)*pal[index+1]+pal[index+4]+shimmer;
        let B=((c>>16)&255)*pal[index+2]+pal[index+5]+shimmer;
        // Suspended sand scatters light below the wave face and foam.
        if(suspended){
          const s=max(0,min(1,ma+mb*eb+mc*ec));
          const cloud=s*(1.45-.45*s)*(.61+.0013*n);
          const light=.74+.26*pal[index+7];
          R+=((48+183*day)*light-R)*cloud;
          G+=((63+127*day)*light-G)*cloud;
          B+=((73+38*day)*light-B)*cloud;
        }
        const face=sa+sb*eb+sc*ec;
        R+=.35*face;G+=face;B+=.89*face;
        if(h<.26||fa>.03||fb>.03||fc>.03){
          const foam=fa+fb*eb+fc*ec;
          const wash=max(0, 1-abs(h-.042-.0002*n)*18);
          const bubble=tile[((U*2+s0+t*79)&255)+(((V*1.7+t0+t*8)&255)<<8)];
          const texture=.19+n*.0022+caustic*.0012+(bubble&255)*.0019+((bubble>>16)&255)*.0016;
          const foamMix=min(1,max(0, wash*.83+foam*texture*.91));
          R+=(foamR-R)*foamMix;
          G+=(foamG-G)*foamMix;
          B+=(foamB-B)*foamMix;
        }
        if(h<.021){
          const f=(h-.002)/.019;
          R=(c&255)*(1-f)+R*f;G=((c>>8)&255)*(1-f)+G*f;B=((c>>16)&255)*(1-f)+B*f;
        }
        color[j]=pack(R,G,B);
      }
    }
  }
}
// Cache only moving flag strips separately so the surfaces underneath
// remain in the static background. Shared edge weights prevent seams.
function flags(mesh){
  const arr=[], vertices=new Map(), v=mesh.data;
  for(let i=0;i<mesh.count*10;i+=10){
    if(!(v[i+9]>0&&v[i+9]<=1))continue;
    const key=[v[i],v[i+1],v[i+2]].join(',');
    if(vertices.has(key)){
      const j=vertices.get(key);
      arr.push(...arr.slice(j,j+10));
      arr[arr.length-4]=v[i+6];arr[arr.length-3]=v[i+7];arr[arr.length-2]=v[i+8];
    }else{
      vertices.set(key,arr.length);
      for(let k=i;k<i+10;k++)arr.push(v[k]);
      if(v[i+9]<.12)arr[arr.length-1]=.03;
    }
  }
  return {data:new Float32Array(arr),count:arr.length/10,indices:null};
}
export class Software {
  constructor(canvas){
    this.canvas=canvas;
    this.ctx=canvas.getContext('2d',{alpha:false});
    this.w=0;this.h=0;
    this.map=new Float32Array(SS*SS);
    this.texture=seaTexture();
    this.transformed=new Float32Array(0);
    this.last=null;
    this.stamps=[];
  }
  draw(scene,p,interactive=false){
    const {width:W,height:H}=this.canvas;
    if(!W||!H)return;
    const prev=this.last;
    let changed=interactive!==this.quick,shadowChanged=this.pending;
    this.quick=interactive;
    if(this.w!==W||this.h!==H){
      this.w=W;this.h=H;
      this.image=this.ctx.createImageData(W,H);
      this.pixels=new Uint32Array(this.image.data.buffer);
      this.depth=new Float32Array(W*H);
      this.still=new Uint32Array(W*H);
      this.stillDepth=new Float32Array(W*H);
      changed=true;
    }
    for(let i=0;i<3;i++){
      if(this.stamps[i]!==scene[i].rev||this.stamps[i+3]!==scene[i]){
        if(i===2)this.flags=flags(scene[i]);
        this.stamps[i]=scene[i].rev;
        this.stamps[i+3]=scene[i];
        shadowChanged=true;
      }
    }
    if(this.outer!==scene[6]||this.outerRev!==scene[6]?.rev){
      this.outer=scene[6]
      this.outerRev=scene[6]?.rev
      shadowChanged=true
    }
    if(!prev||prev[24]!==p[24]||prev[25]!==p[25]||prev[26]!==p[26])shadowChanged=true;
    if(shadowChanged && interactive && prev){
      this.pending=true;
      changed=true;
    }else if(shadowChanged){
      this.pending=false;
      this.map.fill(-100);
      for(let i=0;i<3;i++)drawShadow(this.map,scene[i],p[24]/p[25],p[26]/p[25]);
      if(this.outer)for(const i of [6,8])drawShadow(this.map,scene[i],p[24]/p[25],p[26]/p[25])
      changed=true;
    }
    if(!prev||prev[31]!==p[31])this.palette=oceanPalette(p[31]);
    if(!changed)for(let j=0;j<p.length;j++)if(j!==27&&prev[j]!==p[j]){changed=true;break}
    if(changed){
      this.last=p.slice();
      this.inv=screenToWorld(p,W,H);
      const night=p[31];
      this.pixels.fill(pack(185-148*night,166-140*night,142-103*night));
      this.depth.fill(2);
      for(let i=0;i<3;i++)solids(this,scene[i],p,i);
      if(this.outer){solids(this,scene[6],p,0);solids(this,scene[8],p,1)}
      if(!interactive)finishSolids(this,p);
      this.still.set(this.pixels);
      this.stillDepth.set(this.depth);
    }else{
      this.pixels.set(this.still);
      this.depth.set(this.stillDepth);
    }
    if(this.flags.count)solids(this,this.flags,p,3);
    if(scene[3].count)solids(this,scene[3],p,3);
    if(scene.grains&&scene.grainCount)sandGrains(this,scene,p);
    water(this,scene[4],p);
    if(this.outer)water(this,scene[7],p);
    if(scene[5].count)solids(this,scene[5],p,5);
    this.ctx.putImageData(this.image,0,0);
  }
}
