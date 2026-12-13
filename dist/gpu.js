// A single repeating texture packs cellular caustics, two directions
// of smooth wave noise and a channel of fine grain.
function oceanAtlas(n) {
  const a=new Uint8Array(n*n*4), m=13;
  let seed=7129;
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296;
  const lattice=Float32Array.from({length:128*128},rand);
  const at=(x,z,s)=>lattice[((x+s)%s)+((z+s)%s)*128];
  const mix=(a,b,t)=>a+(b-a)*t;
  function noise(x,y,s){
    x*=s;y*=s;
    const i=Math.floor(x),j=Math.floor(y);
    x-=i;y-=j;x=x*x*(3-2*x);y=y*y*(3-2*y);
    return mix(mix(at(i,j,s),at(i+1,j,s),x),mix(at(i,j+1,s),at(i+1,j+1,s),x),y);
  }
  for(let y=0,k=0;y<n;y++) for(let x=0;x<n;x++,k+=4) {
    const u=x/n,v=y/n;
    const X=u*m+.76*noise(u,v,7)+.22*noise(u,v,21);
    const Z=v*m+.68*noise(v,u,6)+.27*noise(v,u,20);
    let d=9,f=9;
    for(let j=(Z|0)-1;j<=(Z|0)+1;j++) for(let i=(X|0)-1;i<=(X|0)+1;i++){
      const dx=i+.13+.74*at(i,j,m)-X,dy=j+.13+.74*at(j,i+4,m)-Z;
      const e=dx*dx+dy*dy;
      if(e<d){f=d;d=e}else if(e<f) f=e;
    }
    a[k]=255*Math.exp(-12*(Math.sqrt(f)-Math.sqrt(d)));
    a[k+1]=255*(noise(u,v,18)*.57+noise(u,v,39)*.29+noise(u,v,91)*.14);
    a[k+2]=255*(noise(v,u,11)*.50+noise(v,u,32)*.36+noise(v,u,77)*.14);
    a[k+3]=255*rand();
  }
  return a;
}
export class OceanGPU{
  static async init(canvas){
    if(!navigator.gpu)return null;
    const adapter=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});
    if(!adapter)return null;
    const [device,source]=await Promise.all([adapter.requestDevice(),fetch('./beach.wgsl').then(r=>r.text())]);
    let app=new OceanGPU();
    const format=navigator.gpu.getPreferredCanvasFormat();
    await app.setup(device,format,source);
    const ctx=canvas.getContext('webgpu');
    if(!ctx)throw Error('WebGPU canvas unavailable');
    ctx.configure({device,format,alphaMode:'opaque'});
    app.ctx=ctx;
    return app;
  }
  async setup(d,format,source){
    this.device=d;this.format=format;this.buffers=new WeakMap();this.revisions=[];
    const m=d.createShaderModule({code:source,label:'Beach materials'});
    if(m.getCompilationInfo){
      const info=await m.getCompilationInfo();
      if(info.messages?.some(e=>e.type==='error')) throw Error(info.messages.map(e=>e.lineNum+' '+e.message).join('\n'));
    }
    this.frame=new Float32Array(68);
    const uniform=d.createBuffer({size:this.frame.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    this.uniform=uniform;
    const atlas=d.createTexture({format:'rgba8unorm',size:[256,256],usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
    d.queue.writeTexture({texture:atlas},oceanAtlas(256),{bytesPerRow:1024},[256,256]);
    this.shadow=d.createTexture({size:[2048,2048],format:'depth24plus',usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING});
    const uniforms=d.createBindGroupLayout({entries:[{binding:0,visibility:GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT,buffer:{type:'uniform'}}]});
    const materials=d.createBindGroupLayout({entries:[
      {binding:0,visibility:GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT,texture:{sampleType:'depth'}},
      {binding:1,visibility:GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT,sampler:{type:'comparison'}},
      {binding:2,visibility:GPUShaderStage.FRAGMENT,texture:{sampleType:'float'}},
      {binding:3,visibility:GPUShaderStage.FRAGMENT,sampler:{type:'filtering'}}
    ]});
    const filtering={minFilter:'linear',magFilter:'linear'};
    this.group0=d.createBindGroup({layout:uniforms,entries:[{binding:0,resource:{buffer:uniform}}]});
    this.group1=d.createBindGroup({layout:materials,entries:[
      {binding:0,resource:this.shadow.createView()},
      {binding:1,resource:d.createSampler({...filtering,compare:'less-equal'})},
      {binding:2,resource:atlas.createView()},
      {binding:3,resource:d.createSampler({...filtering,addressModeU:'repeat',addressModeV:'repeat'})}
    ]});
    const buffers=[{arrayStride:40,attributes:[0,12,24,36].map((offset,shaderLocation)=>({shaderLocation,offset,format:offset===36?'float32':'float32x3'}))}];
    const waterBuffers=[...buffers,{arrayStride:40,attributes:[
      {offset:4,shaderLocation:4,format:'float32'},
      {offset:12,shaderLocation:5,format:'float32x3'},
      {offset:24,shaderLocation:6,format:'float32x3'}
    ]}];
    const blend={color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},alpha:{srcFactor:'zero',dstFactor:'one'}};
    const layout=d.createPipelineLayout({bindGroupLayouts:[uniforms,materials]});
    const build=(f)=>d.createRenderPipelineAsync({label:f,layout,vertex:{module:m,entryPoint:f==='sea'?'waves':'main',buffers:f==='sea'?waterBuffers:buffers},
      fragment:{module:m,entryPoint:f,targets:[{format,blend:f==='solid'?undefined:blend}]},
      depthStencil:{format:'depth24plus',depthWriteEnabled:f==='solid',depthCompare:f==='marker'?'always':'less-equal'},
      multisample:{count:4}});
    // A single upload feeds the two instanced draws. Loose grains receive
    // shadows from the cached scene without making it a dynamic shadow map.
    const grainPass=(contact)=>d.createRenderPipelineAsync({
      label:contact?'Grain contacts':'Sand grains',layout,
      vertex:{module:m,entryPoint:contact?'grainFoot':'grainVertex',buffers:[{
        arrayStride:32,stepMode:'instance',attributes:[
          {shaderLocation:0,offset:0,format:'float32x4'},
          {shaderLocation:1,offset:16,format:'float32x4'}
        ]
      }]},
      fragment:{module:m,entryPoint:contact?'grainShade':'grainSurface',targets:[{
        format,blend:contact?blend:undefined,writeMask:GPUColorWrite.RED|GPUColorWrite.GREEN|GPUColorWrite.BLUE
      }]},
      primitive:{topology:'triangle-strip'},
      depthStencil:{format:'depth24plus',depthWriteEnabled:!contact,depthCompare:'less-equal'},
      multisample:{count:4,alphaToCoverageEnabled:!contact}
    });
    [this.solid,this.sea,this.marker,this.contacts,this.grains,this.depthPass]=await Promise.all([
      build('solid'),build('sea'),build('marker'),grainPass(true),grainPass(false),
      d.createRenderPipelineAsync({layout:d.createPipelineLayout({bindGroupLayouts:[uniforms]}),vertex:{module:m,entryPoint:'shadow',buffers},
        depthStencil:{format:'depth24plus',depthWriteEnabled:true,depthCompare:'less',depthBias:1,depthBiasSlopeScale:1.18}})]);
  }
  sync(mesh,tick){
    const d=this.device;
    let b=this.buffers.get(mesh);
    if(!b){b={rev:-1};this.buffers.set(mesh,b)}
    if(b.rev===mesh.rev)return b;
    b.rev=mesh.rev;
    // Swap the water buffers. Reuse last tick's upload for interpolation.
    if(tick!==undefined){
      b.interpolate=b.count===mesh.count&&tick>b.tick&&tick-b.tick<.09;
      b.count=mesh.count;b.tick=tick;
      const prior=b.vertex;b.vertex=b.previous;b.previous=prior;
    }
    const size=mesh.count*40;
    if(!b.vertex||b.vertex.size<size){
      b.vertex?.destroy();
      b.vertex=d.createBuffer({size:Math.max(40,mesh.data.byteLength),usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
    }
    if(size)d.queue.writeBuffer(b.vertex,0,mesh.data.buffer,mesh.data.byteOffset,size);
    if(mesh.indices&&!b.index){
      b.index=d.createBuffer({size:mesh.indices.byteLength,usage:GPUBufferUsage.INDEX|GPUBufferUsage.COPY_DST});
      d.queue.writeBuffer(b.index,0,mesh.indices);
    }
    return b;
  }
  draw(scene,params,interactive=false,alpha=1,tick=0){
    const d=this.device;
    const target=this.ctx.getCurrentTexture(),{width,height}=target;
    if(!this.color||width!==this.color.width||height!==this.color.height){
      this.depth?.destroy();this.color?.destroy();
      const opt={size:[width,height],sampleCount:4,usage:GPUTextureUsage.RENDER_ATTACHMENT};
      this.color=d.createTexture({...opt,format:this.format});
      this.depth=d.createTexture({...opt,format:'depth24plus'});
    }
    const water=this.sync(scene[4],tick);
    const outside=scene[7]&&this.sync(scene[7],tick);
    const grains=scene.grains&&scene.grainCount;
    if(grains){
      const size=grains*32;
      if(!this.loose||this.loose.size<size){
        this.loose?.destroy();
        this.loose=d.createBuffer({size:scene.grains.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
      }
      d.queue.writeBuffer(this.loose,0,scene.grains.buffer,scene.grains.byteOffset,size);
    }
    this.frame.set(params);
    this.frame[64]=water.interpolate&&(!outside||outside.interpolate)?alpha:1;
    this.frame[65]=width*.5*Math.hypot(params[0],params[1],params[2]);
    d.queue.writeBuffer(this.uniform,0,this.frame);
    const enc=d.createCommandEncoder();
    const render=(pass,k)=>{
      const mesh=scene[k]; if(!mesh.count)return;
      const b=this.sync(mesh);
      pass.setVertexBuffer(0,b.vertex);
      if(k===4||k===7)pass.setVertexBuffer(1,b.interpolate?b.previous:b.vertex);
      if(b.index){pass.setIndexBuffer(b.index,'uint32');pass.drawIndexed(mesh.elements??mesh.indices.length)}else pass.draw(mesh.count);
    };
    const depth=(tx,store)=>({view:tx.createView(),depthClearValue:1,depthLoadOp:'clear',depthStoreOp:store});
    const extended=scene.length>6
    const casters=extended?[0,1,2,6,8]:[0,1,2]
    if(this.outer!==scene[6]||casters.some(i=>this.revisions[i]!==scene[i].rev)){
      this.outer=scene[6]
      const pass=enc.beginRenderPass({colorAttachments:[],depthStencilAttachment:depth(this.shadow,'store')});
      pass.setPipeline(this.depthPass);pass.setBindGroup(0,this.group0);
      for(const k of casters){render(pass,k);this.revisions[k]=scene[k].rev}
      pass.end();
    }
    const night=params[31];
    const pass=enc.beginRenderPass({colorAttachments:[{view:this.color.createView(),resolveTarget:target.createView(),
      clearValue:[.725-.55*night,.651-.53*night,.557-.38*night,1],loadOp:'clear',storeOp:'discard'}],depthStencilAttachment:depth(this.depth,'discard')});
    pass.setPipeline(this.solid);pass.setBindGroup(0,this.group0);pass.setBindGroup(1,this.group1);
    for(let k=0;k<4;k++)render(pass,k);
    if(extended){render(pass,6);render(pass,8)}
    if(grains){
      pass.setVertexBuffer(0,this.loose);
      pass.setPipeline(this.contacts);pass.draw(4,grains);
      pass.setPipeline(this.grains);pass.draw(4,grains);
    }
    pass.setPipeline(this.sea);render(pass,4);
    if(extended)render(pass,7);
    if(scene[5].count){pass.setPipeline(this.marker);render(pass,5)}
    pass.end();
    d.queue.submit([enc.finish()]);
  }
}
