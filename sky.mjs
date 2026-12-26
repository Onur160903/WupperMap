// A procedural sky and distant hill silhouettes. Only the foreground uses surveyed elevations.
export function makeSky(gl){
  const program=gl.createProgram()
  for(const [type,code] of [[gl.VERTEX_SHADER,`
    attribute vec2 corner;
    varying vec2 uv;
    void main(){uv=corner;gl_Position=vec4(corner,0.,1.);}
  `],[gl.FRAGMENT_SHADER,`
    precision highp float;
    varying vec2 uv;
    uniform vec2 lens;
    uniform vec3 forward,up,right;
    uniform float mode;
    float hash(vec2 p){
      vec3 a=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
      a+=dot(a,a.yzx+33.33);
      return fract((a.x+a.y)*a.z);
    }
    float noise(vec2 p){
      vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);
      return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),
        mix(hash(i+vec2(0,1)),hash(i+1.),u.x),u.y);
    }
    float ridge(vec2 p){
      return .56*noise(p)+.26*noise(p*2.7)+.12*noise(p*6.2)+.06*noise(p*18.);
    }
    void main(){
      vec3 ray=normalize(forward+right*uv.x/lens.x+up*uv.y/lens.y);
      float y=ray.z;
      float angle=atan(ray.x,ray.y);
      float bearing=atan(forward.x,forward.y);
      float a=atan(sin(angle-bearing),cos(angle-bearing));
      bool dusk=mode<.5;
      bool rain=mode>1.5;
      vec3 fog=dusk?vec3(.31,.31,.49):rain?vec3(.16,.27,.36):vec3(.10,.17,.31);
      if(y<-.135){gl_FragColor=vec4(fog,1.);return;}
      vec2 world=ray.xy;
      float horizon=exp(-max(0.,y)*7.);
      float offset=min(.20,.39/lens.x);
      float dist=length(vec2(a-offset,y-.077));
      float bloom=exp(-dist*4.);
      vec3 color=mix(vec3(.026,.05,.15),dusk?vec3(.85,.46,.54):rain?vec3(.32,.54,.67):vec3(.23,.36,.66),horizon);
      if(dusk)color+=vec3(.74,.37,.09)*bloom;
      else color+=vec3(.11,.18,.27)*bloom;
      vec2 p=world*vec2(7.,8.)+vec2(0.,y*28.);
      float cloud=ridge(p);
      if(!rain){
        vec2 uvStar=vec2(angle,y)*265.;
        float pin=hash(floor(uvStar));
        float star=(1.-smoothstep(.02,.29,length(fract(uvStar)-.5)))*step(.972,pin);
        color+=star*vec3(.9,.95,1.)*smoothstep(.025,.19,y)*(dusk?.48:1.);
        color+=vec3(1.,.88,.65)*.46*exp(-dist*28.);
        color=mix(color,dusk?vec3(1.,.93,.72):vec3(.93,.975,1.),1.-smoothstep(.023,.0245,dist));
      }
      color=mix(color,fog,smoothstep(.43,.88,cloud)*(rain?.9:.32)*smoothstep(.01,.055,dist));
      for(int i=0;i<3;i++){
        float j=float(i);
        float h=ridge(world*(5.+j*1.6)+j*33.)*.096-.008-j*.034;
        vec3 layer=mix(fog*(dusk?1.13:1.04),fog*.58,j*.5);
        if(dusk)layer+=vec3(.28,.11,.08)*bloom*(2.-j);
        vec2 cell=vec2(angle,y)*vec2(640.,700.);
        float lights=step(.968,hash(floor(cell)))*(1.-smoothstep(.08,.51,length(fract(cell)-.5)));
        if(y<h-.009)layer+=vec3(1.,.67,.26)*lights*.61;
        color=mix(color,layer,1.-smoothstep(h-.001,h+.001,y));
      }
      color=mix(fog,color,smoothstep(-.135,-.045,y));
      gl_FragColor=vec4(color,1.);
    }
  `]]){
    const shader=gl.createShader(type)
    gl.shaderSource(shader,code);gl.compileShader(shader)
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader))
    gl.attachShader(program,shader);gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
  const buffer=gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW)
  const pos=gl.getAttribLocation(program,'corner')
  const u=Object.fromEntries(['forward','right','up','lens','mode'].map(k=>[k,gl.getUniformLocation(program,k)]))
  return (view,mode)=>{
    gl.useProgram(program)
    gl.disable(gl.DEPTH_TEST)
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
    gl.enableVertexAttribArray(pos)
    gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0)
    for(const k of ['forward','right','up'])gl.uniform3fv(u[k],view[k])
    gl.uniform2fv(u.lens,view.lens)
    gl.uniform1f(u.mode,mode)
    gl.drawArrays(gl.TRIANGLES,0,3)
    gl.enable(gl.DEPTH_TEST)
  }
}
