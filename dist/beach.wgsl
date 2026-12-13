struct Globals {
  axisX: vec4f, axisY: vec4f, axisZ: vec4f,
  lightX: vec4f, lightY: vec4f, lightZ: vec4f,
  sun: vec4f, eye: vec4f,
  fires: array<vec4f,8>,
  motion: vec4f
};
@group(0) @binding(0) var<uniform> g: Globals;
@group(1) @binding(0) var shadowMap: texture_depth_2d;
@group(1) @binding(1) var cmp: sampler_comparison;
@group(1) @binding(2) var atlas: texture_2d<f32>;
@group(1) @binding(3) var samp: sampler;
struct Vertex {
  @location(0) p: vec3f,
  @location(1) n: vec3f,
  @location(2) tint: vec3f,
  @location(3) kind: f32
};
struct Surface {
  @builtin(position) clip: vec4f,
  @location(0) p: vec3f,
  @location(1) n: vec3f,
  @location(2) c: vec3f,
  @location(3) mat: f32,
  @location(4) glow: vec3f
};
fn lightSpace(p: vec4f)->vec4f {
  return vec4f(dot(g.lightX,p),dot(g.lightY,p),dot(g.lightZ,p),1.);
}
@vertex fn shadow(v:Vertex)->@builtin(position) vec4f {
  return lightSpace(vec4f(v.p,1.));
}
fn project(v:Vertex)->Surface {
  var p = v.p;
  let t = g.sun.w;
  if(v.kind>0. && v.kind<=1.) {
    p.z+=v.kind*.147*sin(p.x*5.+5.5*t);
    p.y+=v.kind*.048*sin(p.x*6.+6.5*t);
  }
  if(v.kind==2.) {
    p.x+=.039*sin(1.7*t+p.z*1.6);
    p.y+=.03*cos(2.1*t+p.x*1.4);
  }
  let pos=vec4f(p,1.);
  var o: Surface;
  o.clip=vec4f(dot(g.axisX,pos),dot(g.axisY,pos),dot(g.axisZ,pos),1.);
  o.p=p;
  o.n=v.n;
  o.c=v.tint;
  o.mat=v.kind;
  o.glow=vec3f(0.);
  if(g.eye.w>.01) {
    for(var k=0;k<8;k++) {
      let fire=g.fires[k];
      if(fire.w==0.) {break;}
      let dir=fire.xyz-p;
      let d=dot(dir,dir);
      let att=max(0.,1.-d*.055);
      o.glow+=vec3f(1.,.435,.078)*att*att*(.73+.07*sin(10.*t+p.z))/(.72+d*.47);
    }
  }
  return o;
}
@vertex fn main(v:Vertex)->Surface {return project(v);}
@vertex fn waves(v:Vertex,@location(4) y:f32,@location(5) n:vec3f,@location(6) c:vec3f)->Surface {
  // The solver runs at a fixed timestep. Interpolate the two most recent
  // solutions at display refresh rate, including the foam and waterline.
  var surface=v;
  surface.p.y=mix(y,v.p.y,g.motion.x);
  surface.n=mix(n,v.n,g.motion.x);
  surface.tint=mix(c,v.tint,g.motion.x);
  return project(surface);
}
fn shadows(p:vec3f,n:vec3f)->f32 {
  let sc=lightSpace(vec4f(p+n*.018,1.));
  let uv=sc.xy*vec2f(.5,-.5)+.5;
  let z=sc.z-.00032;
  let off=.56/2048.;
  let a=textureSampleCompareLevel(shadowMap,cmp,uv+vec2f(off,off),z);
  let b=textureSampleCompareLevel(shadowMap,cmp,uv+vec2f(-off,off),z);
  let c=textureSampleCompareLevel(shadowMap,cmp,uv+vec2f(off,-off),z);
  let d=textureSampleCompareLevel(shadowMap,cmp,uv+vec2f(-off,-off),z);
  // Keep the last texel of the local shadow map from streaking to infinity.
  let limit=max(abs(sc.x),abs(sc.y));
  return mix((a+b+c+d)*.25,1.,smoothstep(.91,.998,limit));
}
fn noise(p:vec2f)->vec4f {
  return textureSampleLevel(atlas,samp,p,0.);
}
fn grain(p:vec2f)->f32 {
  let seed=fract(vec3f(p.xyx)*vec3f(.1031,.1030,.0973));
  let v=seed+dot(seed,seed.yzx+33.33);
  return fract((v.x+v.y)*v.z);
}
@fragment fn solid(i:Surface)->@location(0) vec4f {
  var n=normalize(i.n);
  if(dot(n,g.eye.xyz)<0. && i.mat<2.5){n=-n;}
  let vis=shadows(i.p,n);
  let l=max(0.,dot(n,g.sun.xyz));
  let hemi=clamp(n.y*.5+.5,0.,1.);
  let bounce=mix(vec3f(.54,.394,.303),vec3f(.72,.708,.682),hemi);
  let sun=vec3f(.366,.355,.323)*l*vis;
  var c=i.c*(bounce+sun);
  if(i.mat>0. && i.mat<=1.){c=i.c*vec3f(1.,.95,.92);}
  let uv=i.p.xz+i.p.y*vec2f(.43,.71);
  let grit=grain(floor(uv*89.));
  let t=g.sun.w;
  if(i.mat>2.5){
    let s=noise(uv*.072).y-.5;
    let specks=smoothstep(.982,1.,grain(floor(uv*21.)));
    c*=1.+.078*(grit-.5)+s*.078-specks*.19;
  }else{
    c*=1.+.038*(grit-.5);
  }
  if(i.p.y<.14){
    let a=noise(i.p.xz*.115+vec2f(.009,-.008)*t);
    let b=noise(i.p.zx*.137-a.gb*.055-vec2f(.008,.012)*t);
    let caustic=min(a.r,b.r)*.77+(a.r+b.r)*.24;
    let depth=clamp(.14-i.p.y,0.,4.);
    c=mix(c,c*vec3f(.33,.83,.86)+vec3f(.008,.07,.084),smoothstep(0.,1.8,depth));
    c+=vec3f(.24,.31,.28)*caustic*vis*smoothstep(0.,.22,depth);
  }
  let night=g.eye.w;
  let glow=i.glow;
  let moon=c*vec3f(.30,.34,.52)+vec3f(.035,.025,.055)+glow*(i.c+.21);
  c=mix(c,moon,night);
  return vec4f(c,1.);
}
@fragment fn sea(i:Surface)->@location(0) vec4f {
  let depth=i.c.x;
  let damp=i.n.y;
  let wetSand=mix(vec3f(.29,.155,.063),vec3f(.035,.041,.075),g.eye.w);
  if(depth<.002) {
    if(damp<.005) {discard;}
    return vec4f(wetSand,.245*damp);
  }
  let t=g.sun.w;
  let uv=i.p.xz;
  let tide=noise(uv*.072+vec2f(.011,.008)*t);
  let u=uv+vec2f(.29,.34)*tide.gb;
  let a=noise(u*.147+vec2f(.013,.011)*t);
  let b=noise(u.yx*vec2f(.24,.13)-vec2f(.008,.016)*t+.052*a.gb);
  let chop=noise(u*vec2f(.59,1.13)+vec2f(.026,.062)*t);
  let w=(a.gb+b.bg+.41*chop.gb-1.205);
  let n=normalize(vec3f(i.n.x,1.,i.n.z));
  let light=shadows(i.p,n);
  let base=mix(vec3f(.188,.867,.784),vec3f(.012,.635,.708),smoothstep(0.,1.48,depth));
  var c=mix(base,vec3f(.018,.303,.516),smoothstep(1.08,3.62,depth));
  let ripples=.060*w.x+.048*w.y+.069*(tide.b-.5);
  let lattice=min(a.r,b.r)*.136+(a.r+b.r)*.037;
  c+=vec3f(.80,1.,1.)*(ripples+lattice);
  // The moving sand concentration rides on the fractional water material.
  // Reuse the two ripple scales for eddies beneath the reflecting surface.
  let s=clamp(i.mat-4.,0.,1.);
  let eddy=smoothstep(.33,.67,.48*tide.g+.32*a.b+.20*b.g);
  let cloud=s*(1.45-.45*s)*(.58+.39*eddy);
  let ochre=mix(vec3f(.955,.764,.447),vec3f(.61,.57,.37),smoothstep(.25,2.6,depth));
  c=mix(c,ochre,cloud);
  let lines=smoothstep(.70,.955,chop.g)*smoothstep(.55,.91,a.b*.45+b.g*.55);
  // Transmitted light brightens the steep, shoreward face. The back
  // reflects deeper water, making the passing ridge legible from above.
  let face=clamp(dot(n.xz,g.sun.xz)*2.,-.54,.56);
  let lip=i.c.z;
  let swell=clamp(i.p.y,-.28,.65);
  let grazing=pow(1.-clamp(dot(n,g.eye.xyz),0.,1.),3.);
  c+=vec3f(.108,.32,.29)*face+vec3f(.053,.15,.128)*swell;
  c=mix(c,vec3f(.65,.90,.965),.42*grazing);
  let glints=pow(clamp(w.y*.72+w.x*.22+.38+.24*face+.095*lip,0.,1.),14.);
  let glitter=(lines*1.55+glints*.70)*light;
  let edge=1.-smoothstep(.015,.158,depth+.11*(a.g-.5)+.056*(chop.r-.5));
  // Small bubbles and broken streaks travel shoreward, leaving a
  // softer lace pattern behind them as the surface foam dissipates.
  let froth=noise(u*vec2f(.83,.58)+vec2f(1.02,.097)*t+.083*chop.gb);
  let aeration=lip*.76+i.c.y*.73;
  let bubbles=smoothstep(.35,.78,froth.g*.55+chop.b*.32+froth.a*.30+.33*froth.r);
  let white=smoothstep(.27,.82,aeration+.65*(a.g-.5)+.66*(froth.b-.5));
  let foam=clamp(edge*(.35+.43*chop.b+.27*a.r)+white*(.14+.79*bubbles)+i.c.y*.16,0.,1.);
  c=c*(.66+.34*light)+vec3f(glitter);
  c=mix(c,vec3f(.94,1.,.966)*(.76+.24*light),foam);
  c=mix(c,c*vec3f(.16,.30,.47)+vec3f(.021,.016,.060)+vec3f(.38,.58,.69)*glitter+i.glow*.59,g.eye.w);
  let alpha=clamp(.20+.55*smoothstep(.06,2.8,depth)+.15*min(depth,1.)+.59*foam+.30*abs(face)+.18*lip+glitter+.38*cloud,.15,.98);
  let cover=smoothstep(.002,.021,depth);
  return vec4f(mix(wetSand,c,cover),mix(.245*damp,alpha,cover));
}
@fragment fn marker(i:Surface)->@location(0) vec4f {
  return vec4f(i.c,select(.66,.99,i.mat<5.5));
}

// Orthographic sand impostors. Each quad is one solver grain, in world
// units. Sample coverage keeps grains narrower than a pixel from blinking.
struct Particle {
  @location(0) center: vec4f, // xyz, radius
  @location(1) sand: vec4f    // RGB, wetness
};
fn corner(k:u32)->vec2f {
  return vec2f(f32(k&1u),f32(k>>1u))*2.-1.;
}
struct GrainContact {
  @builtin(position) clip: vec4f,
  @location(0) local: vec2f,
  @location(1) amount: f32
};
@vertex fn grainFoot(v:Particle,@builtin(vertex_index) k:u32)->GrainContact {
  let sc=lightSpace(vec4f(v.center.xyz,1.));
  if(max(abs(sc.x),abs(sc.y))>=.9999) {return GrainContact(vec4f(2.,2.,.5,1.),vec2f(0.),0.);}
  let texel=vec2i((sc.xy*vec2f(.5,-.5)+.5)*vec2f(textureDimensions(shadowMap)));
  let height=(textureLoad(shadowMap,texel,0)-sc.z)/length(g.lightZ.xyz);
  let r=v.center.w;
  // Follow the light ray to the receiver. Contacts soften and disappear
  // with separation. The normal depth test still hides them behind walls.
  let gap=max(0.,height-r);
  let amount=.31*(1.-smoothstep(0.,8.*r,gap))*smoothstep(-r,.2*r,height);
  if(amount<.001) {return GrainContact(vec4f(2.,2.,.5,1.),vec2f(0.),0.);}
  let p=v.center.xyz-g.sun.xyz*(height-.56*r);
  let uv=corner(k);
  let size=1.56*r+.24*gap;
  let w=vec4f(p+vec3f(uv.x,0.,uv.y)*size,1.);
  return GrainContact(vec4f(dot(g.axisX,w),dot(g.axisY,w),dot(g.axisZ,w),1.),uv,amount);
}
@fragment fn grainShade(i:GrainContact)->@location(0) vec4f {
  return vec4f(.14,.066,.028,i.amount*(1.-smoothstep(.06,1.,dot(i.local,i.local))));
}
struct LooseGrain {
  @builtin(position) clip: vec4f,
  @location(0) local: vec2f,
  @location(1) @interpolate(flat) sand: vec4f,
  @location(2) @interpolate(flat) shape: vec3f,
  @location(3) @interpolate(flat) glow: vec3f,
  @location(4) @interpolate(flat) axis: vec2f
};
@vertex fn grainVertex(v:Particle,@builtin(vertex_index) k:u32)->LooseGrain {
  let r=v.center.w;
  let pos=v.center.xyz;
  let size=max(.68,r*g.motion.y+.12);
  let q=corner(k)*(1.+.5/size);
  let stretch=.86+.28*fract(r*813.+v.sand.g*2.31);
  let axis=normalize(fract(vec2f(r*529.,v.sand.g*13.7))-.5+vec2f(.001,0.));
  let offsets=vec2f(length(g.axisX.xyz)*stretch,length(g.axisY.xyz)/stretch);
  let center=project(Vertex(pos,vec3f(0.,1.,0.),v.sand.rgb,0.));
  let clip=center.clip+vec4f(q*offsets*(size/g.motion.y),0.,0.);
  let sc=lightSpace(vec4f(pos,1.));
  let uv=sc.xy*vec2f(.5,-.5)+.5;
  let visible=textureSampleCompareLevel(shadowMap,cmp,uv,sc.z-.00042);
  return LooseGrain(clip,q,v.sand,vec3f(size,r*length(g.axisZ.xyz),visible),center.glow,axis);
}
struct GrainSample {
  @location(0) color: vec4f,
  @builtin(frag_depth) depth: f32
};
@fragment fn grainSurface(i:LooseGrain)->GrainSample {
  let q=i.local;
  let r2=dot(q,q);
  // Vary the chipped edges and facet directions by radius and mineral
  // tint. The pattern stays attached as the grain rolls down a slope.
  let a=i.axis;
  let uv=vec2f(dot(q,a),dot(q,vec2f(-a.y,a.x)));
  let bevel=max(abs(uv.x)*1.12,max(dot(uv,vec2f(.58,1.09)),dot(uv,vec2f(-.44,-1.05))));
  let edge=max(sqrt(r2),bevel);
  let coverage=clamp(.5+i.shape.x*(1.-edge),0.,1.);
  if(coverage<=0.) {discard;}
  let front=sqrt(max(0.,1.-r2));
  let detail=smoothstep(1.2,4.8,i.shape.x);
  let facet=mix(uv,round(uv*1.9)/1.9,.54*detail);
  let n=a*facet.x+vec2f(-a.y,a.x)*facet.y;
  let normal=normalize(normalize(g.axisX.xyz)*n.x+normalize(g.axisY.xyz)*n.y+g.eye.xyz*max(front,.01));
  let hemi=clamp(normal.y*.5+.5,0.,1.);
  let direct=max(0.,dot(normal,g.sun.xyz))*i.shape.z;
  let glint=max(0.,dot(normal,normalize(g.sun.xyz+g.eye.xyz)));
  let wet=i.sand.w;
  let sky=mix(vec3f(.58,.44,.33),vec3f(.79,.764,.708),hemi);
  let lighting=sky+direct*vec3f(.317,.315,.302);
  let grit=(grain(floor(uv*5.+a*72.))-.5)*detail;
  var c=i.sand.rgb*(mix(lighting,vec3f(.95,.91,.85),.24*detail)+.136*grit)*(1.-.15*wet);
  c+=pow(glint,16.)*i.shape.z*(.007+.068*wet);
  let moon=c*vec3f(.30,.34,.52)+vec3f(.035,.025,.055)+i.glow*(i.sand.rgb+.21);
  return GrainSample(vec4f(mix(c,moon,g.eye.w),coverage),i.clip.z-front*i.shape.y);
}
