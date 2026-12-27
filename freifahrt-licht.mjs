// Directional sun for the moving city. Encode depth in two colour channels
// so WebGL 1 works without a depth texture extension. The projection is
// independent of the camera. Moving objects share the same projection but
// use a separate depth texture so we can reuse the static city for many ticks.
export const sunlight=`
uniform highp vec3 anchor;
const highp vec2 sun=vec2(-1.04,.74);
highp vec3 fromSun(highp vec3 p){
  highp vec3 r=p-anchor;
  return vec3(.5+(r.xy-sun*r.z)/144.,.5-r.z/256.);
}`

export function sunlightMap(gl,eco,moving=false){
  const n=Math.min(eco?768:moving?1024:1536,gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_RENDERBUFFER_SIZE))
  const program=gl.createProgram()
  for(const [type,source] of [[gl.VERTEX_SHADER,`
    attribute vec3 p;
    varying highp float depth;
    ${sunlight}
    void main(){
      vec3 v=fromSun(p);
      gl_Position=vec4(2.*v-1.,1.);
      depth=v.z;
    }`],[gl.FRAGMENT_SHADER,`
    precision highp float;
    varying highp float depth;
    void main(){
      float d=depth*255.;
      gl_FragColor=vec4(floor(d)/255.,fract(d),0.,1.);
    }`]]){
    const shader=gl.createShader(type)
    gl.shaderSource(shader,source);gl.compileShader(shader)
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader))
    gl.attachShader(program,shader);gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
  const pos=gl.getAttribLocation(program,'p'),origin=gl.getUniformLocation(program,'anchor')
  const target=gl.createFramebuffer(),depth=gl.createRenderbuffer(),texture=gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D,texture)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,n,n,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
  for(const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,key,gl.NEAREST)
  for(const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,key,gl.CLAMP_TO_EDGE)
  gl.bindRenderbuffer(gl.RENDERBUFFER,depth)
  gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,n,n)
  gl.bindFramebuffer(gl.FRAMEBUFFER,target)
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth)
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0)
  const ready=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE
  gl.bindFramebuffer(gl.FRAMEBUFFER,null)
  let centre
  return {
    get anchor(){return centre},
    update(car,parts,mode,anchor){
      if(!ready||mode===1||mode===2)return
      if(!moving&&centre&&Math.abs(centre[0]-car.x)<24&&Math.abs(centre[1]-car.y)<24)return
      centre=anchor||[Math.round(car.x/12)*12,Math.round(car.y/12)*12,Math.round(car.z)]
      gl.bindFramebuffer(gl.FRAMEBUFFER,target)
      gl.viewport(0,0,n,n);gl.disable(gl.BLEND);gl.disable(gl.DITHER)
      gl.clearColor(1,1,1,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
      gl.useProgram(program);gl.uniform3fv(origin,centre)
      gl.enableVertexAttribArray(pos)
      for(const part of parts){
        gl.bindBuffer(gl.ARRAY_BUFFER,part.buffer)
        gl.vertexAttribPointer(pos,3,gl.FLOAT,false,16,0)
        gl.drawArrays(gl.TRIANGLES,0,part.count)
      }
      gl.disableVertexAttribArray(pos)
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.enable(gl.DITHER)
      gl.clearColor(.064,.102,.164,1)
    },
    bind(uniforms){
      if(moving){
        gl.activeTexture(gl.TEXTURE3)
        gl.bindTexture(gl.TEXTURE_2D,texture)
        gl.uniform1i(uniforms.dynamicDepth,3)
        gl.uniform1f(uniforms.dynamicTexel,centre?1/n:0)
        gl.activeTexture(gl.TEXTURE0)
        return
      }
      gl.bindTexture(gl.TEXTURE_2D,texture)
      gl.uniform3fv(uniforms.anchor,centre||[0,0,0])
      gl.uniform1f(uniforms.texel,centre?1/n:0)
    },
    dispose(){
      gl.deleteTexture(texture);gl.deleteFramebuffer(target)
      gl.deleteRenderbuffer(depth);gl.deleteProgram(program)
    }
  }
}
