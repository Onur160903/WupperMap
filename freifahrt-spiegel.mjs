// The directions below follow the WebGL cubemap s/t convention. Capture the
// actual neighbourhood, excluding the car itself. A weather change or teleport
// forces a fresh cube. Otherwise update one face at a time as the car moves.
const faces=[
  [[1,0,0],[0,0,-1],[0,-1,0]],[[-1,0,0],[0,0,1],[0,-1,0]],
  [[0,1,0],[1,0,0],[0,0,1]],[[0,-1,0],[1,0,0],[0,0,-1]],
  [[0,0,1],[1,0,0],[0,-1,0]],[[0,0,-1],[-1,0,0],[0,-1,0]]
]

export function rearView(car){
  const s=Math.sin(car.yaw),c=Math.cos(car.yaw),a=Math.atan(car.grade)+.054
  const v=Math.cos(a),z=Math.sin(a)
  // Mirror the rear camera horizontally. The driver's left remains on the left.
  return {eye:[car.x-s,car.y-c,car.z+2.09-car.grade],forward:[-s*v,-c*v,-z],
    up:[-s*z,-c*z,v],right:[c,-s,0],lens:[1.28,4.75]}
}

export function reflections(gl,sky,eco){
  const n=eco?48:144,texture=gl.createTexture(),cube=gl.TEXTURE_CUBE_MAP
  const rear=gl.createTexture(),w=eco?192:384,h=w/4
  gl.bindTexture(gl.TEXTURE_2D,rear)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
  for(const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,key,gl.LINEAR)
  for(const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,key,gl.CLAMP_TO_EDGE)
  const rearDepth=gl.createRenderbuffer()
  gl.bindRenderbuffer(gl.RENDERBUFFER,rearDepth)
  gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,w,h)
  const target=gl.createFramebuffer(),depth=gl.createRenderbuffer()
  gl.bindTexture(cube,texture)
  const face=i=>gl.TEXTURE_CUBE_MAP_POSITIVE_X+i
  for(let i=0;i<6;i++)gl.texImage2D(face(i),0,gl.RGBA,n,n,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
  for(const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(cube,key,gl.LINEAR)
  for(const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(cube,key,gl.CLAMP_TO_EDGE)
  gl.bindRenderbuffer(gl.RENDERBUFFER,depth)
  gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,n,n)
  gl.bindFramebuffer(gl.FRAMEBUFFER,target)
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth)
  const attach=i=>gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,face(i),texture,0)
  attach(0)
  const ready=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE
  gl.bindFramebuffer(gl.FRAMEBUFFER,null)

  // A deliberately small forward pass. Do not fetch a texture being rendered.
  const program=gl.createProgram()
  for(const [type,src] of [[gl.VERTEX_SHADER,`
    attribute vec3 p;
    attribute vec4 rgb;
    uniform vec3 eye,forward,right,up;
    uniform vec2 lens;
    uniform float mode;
    varying mediump vec3 tint;
    void main(){
      vec3 v=p-eye;
      float z=dot(forward,v);
      gl_Position=vec4(dot(right,v)*lens.x,dot(up,v)*lens.y,z*1.006-.64,z);
      float tag=floor(rgb.a*255.+.5);
      vec3 c=tag==84.?vec3(.21,.23,.27):rgb.rgb;
      if(tag>=96. && tag<=107. && mode>2.5)c=vec3(.18,.31,.43);
      vec3 light=mode>2.5?vec3(1.48,1.45,1.4):mode<.5?vec3(1.1,.9,.98):vec3(.54,.65,.82);
      bool lit=tag>249.||(mode<2.5&&tag>=104.&&tag<=107.);
      tint=lit?c*1.75:c*light;
    }`],[gl.FRAGMENT_SHADER,`
    precision mediump float;
    varying vec3 tint;
    void main(){gl_FragColor=vec4(tint,1.);}
  `]]){
    const shader=gl.createShader(type)
    gl.shaderSource(shader,src);gl.compileShader(shader)
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader))
    gl.attachShader(program,shader);gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
  const p=gl.getAttribLocation(program,'p'),rgb=gl.getAttribLocation(program,'rgb')
  const u=Object.fromEntries(['eye','forward','right','up','mode','lens'].map(k=>[k,gl.getUniformLocation(program,k)]))
  let previous,x=Infinity,y=Infinity,index=0,lastRear=-1
  return {
    update(car,parts,mode,cockpit){
      const step=Math.hypot(car.x-x,car.y-y)
      const count=eco?0:previous!==mode||step>14?6:step>=1.6?1:0
      if(!cockpit)lastRear=-1
      const capture=!!cockpit&&(previous!==mode||Math.abs(car.t-lastRear)>=(eco?.08:.04)||step>14)
      if(!ready||!count&&!capture)return
      previous=mode
      if(count||eco){x=car.x;y=car.y}
      gl.bindFramebuffer(gl.FRAMEBUFFER,target)
      gl.disable(gl.BLEND)
      for(let j=0;j<count+Number(capture);j++){
        let camera
        if(j===count){
          camera=rearView(car);lastRear=car.t
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,rearDepth)
          gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,rear,0)
          gl.viewport(0,0,w,h)
        }else{
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth)
          attach(index)
          gl.viewport(0,0,n,n)
          const [forward,right,up]=faces[index]
          index=(index+1)%6
          camera={eye:[x,y,car.z+1.91],forward,right,up,lens:[1,1]}
        }
        gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
        sky(camera,mode)
        gl.useProgram(program)
        for(const k of ['eye','forward','right','up'])gl.uniform3fv(u[k],camera[k])
        gl.uniform2fv(u.lens,camera.lens)
        gl.uniform1f(u.mode,mode)
        gl.enableVertexAttribArray(p);gl.enableVertexAttribArray(rgb)
        for(const part of parts)if(!part.visible||part.visible(camera)){
          gl.bindBuffer(gl.ARRAY_BUFFER,part.buffer)
          gl.vertexAttribPointer(p,3,gl.FLOAT,false,16,0)
          gl.vertexAttribPointer(rgb,4,gl.UNSIGNED_BYTE,true,16,12)
          gl.drawArrays(gl.TRIANGLES,0,part.count)
        }
        gl.disableVertexAttribArray(rgb);gl.disableVertexAttribArray(p)
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER,null)
    },
    bind(uniforms){
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(cube,texture)
      gl.uniform1i(uniforms.cityCube,1)
      gl.uniform1f(uniforms.reflection,ready?1:0)
      gl.activeTexture(gl.TEXTURE4)
      gl.bindTexture(gl.TEXTURE_2D,rear)
      gl.uniform1i(uniforms.rear,4)
      gl.activeTexture(gl.TEXTURE0)
    },
    dispose(){
      gl.deleteTexture(rear);gl.deleteRenderbuffer(rearDepth)
      gl.deleteTexture(texture);gl.deleteFramebuffer(target)
      gl.deleteRenderbuffer(depth);gl.deleteProgram(program)
    }
  }
}
