import {buildings} from './buildings.mjs'

const sin = Math.sin, cos = Math.cos, min = Math.min, max = Math.max
const clamp = (x, a, b) => min(b,max(a,x))
const mix = (x,y,t) => x + (y-x)*t

// Local metric coordinates. Depth comes from the forward component of the view.
const vertex = `
attribute vec3 p;
attribute vec3 rgb;
uniform vec3 eye, right, up, forward;
uniform vec2 lens;
uniform float lights;
varying vec3 color;
void main(){
  vec3 v = p-eye;
  float d = dot(v,forward);
  gl_Position = vec4(dot(v,right)*lens.x,dot(v,up)*lens.y,d*1.001-3.0015,d);
  float haze = smoothstep(180.,1970.,d);
  vec3 fog = vec3(.064,.102,.164);
  float edge = smoothstep(.78,1.,max(abs(p.x)/1200.,abs(p.y)/1060.));
  color = mix(rgb,fog,max(haze,edge));
  if(lights>0.) {
    gl_PointSize=clamp(15.*lights/max(2.,d),2.,62.);
    color=rgb*(1.-max(haze,edge));
  }
}`
const fragment = `
precision mediump float;
varying vec3 color;
uniform highp float lights;
void main(){
  if(lights>0.) {
    float r=length(gl_PointCoord-.5)*2.;
    float power=exp(-r*r*120.)+.255*exp(-r*r*6.);
    gl_FragColor=vec4(color*power,1.);
  } else gl_FragColor=vec4(color,1.);
}`

function program(gl) {
  const result = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader,source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error('Shader compilation failed')
    gl.attachShader(result,shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(result)
  if (!gl.getProgramParameter(result,gl.LINK_STATUS)) throw Error('Shader link failed')
  gl.useProgram(result)
  return result
}

export function interpolator(relief) {
  const {terrain,cols,rows,step} = relief
  return (east,north) => {
    const x = clamp(east/step+(cols-1)/2,0,cols-1)
    const y = clamp(north/step+(rows-1)/2,0,rows-1)
    const i = min(Math.floor(x),cols-2), j = min(Math.floor(y),rows-2)
    const k = j*cols+i
    return mix(mix(terrain[k],terrain[k+1],x-i),
               mix(terrain[k+cols],terrain[k+cols+1],x-i),y-j)/10
  }
}

// One interleaved buffer for the entire static city, with a second material pass for streets.
function geometry(data,relief) {
  const ground = interpolator(relief)
  const palette = {
    earth:[27,38,53], roof:[83,103,127], wall:[47,61,83], ridge:[108,133,156],
    window:[21,33,50], lit:[255,190,115], roads:[56,68,85], major:[86,93,105],
    rail:[65,78,94], centre:[164,153,131], water:[23,60,85], parks:[23,57,57]
  }
  let raw = new ArrayBuffer(16 * 1024 * 1024)
  let floats = new Float32Array(raw), bytes = new Uint8Array(raw), offset = 0
  function emit(a,b,c,material,shade=1) {
    if (offset+12 > floats.length) {
      raw = new ArrayBuffer(raw.byteLength*2)
      const next = new Uint8Array(raw)
      next.set(bytes)
      floats = new Float32Array(raw)
      bytes = next
    }
    const rgb = palette[material]
    for (const point of b ? [a,b,c] : [a]) {
      floats[offset++] = point[0]
      floats[offset++] = point[1]
      floats[offset++] = point[2]
      const k = offset++*4
      bytes[k] = min(255, rgb[0]*shade)
      bytes[k+1] = min(255, rgb[1]*shade)
      bytes[k+2] = min(255, rgb[2]*shade)
    }
  }
  const {cols, rows, step, terrain} = relief
  const grid = terrain.map((z,i) => [((i%cols)-(cols-1)/2)*step,
    (Math.floor(i/cols)-(rows-1)/2)*step, z/10])
  for (let j=1;j<rows;j++) for (let i=1;i<cols;i++) {
    const k=j*cols+i
    const a=grid[k-cols-1], b=grid[k-cols], c=grid[k], d=grid[k-1]
    const light=clamp(1+(b[2]-d[2])*.05,.66,1.3)
    emit(a,b,c,'earth',light)
    emit(a,c,d,'earth',light)
  }
  // Rasterize the small land-cover polygons against the same terrain grid.
  for (const key of ['parks','water']) for (const poly of data[key]) {
    const low=max(0,Math.floor(min(...poly.map(p=>p[1]))/step)+(rows-1)/2)
    const high=min(rows-1,Math.ceil(max(...poly.map(p=>p[1]))/step)+(rows-1)/2)
    for (let j=low;j<high;j++) {
      const y=(j+.5-(rows-1)/2)*step, xs=[]
      for(let i=0;i<poly.length;i++) {
        const a=poly[i], b=poly[(i+1)%poly.length]
        if ((a[1]>y)!==(b[1]>y)) xs.push(mix(a[0],b[0],(y-a[1])/(b[1]-a[1])))
      }
      xs.sort((a,b)=>a-b)
      for(let i=0;i+1<xs.length;i+=2) {
        for(let x=xs[i];x<xs[i+1];x+=step) {
          const end=min(xs[i+1],x+step)
          const points=[[x,y-step/2],[end,y-step/2],[end,y+step/2],[x,y+step/2]].map(([u,v])=>[u,v,ground(u,v)+.27])
          emit(points[0],points[1],points[2],key)
          emit(points[0],points[2],points[3],key)
        }
      }
    }
  }
  for(const key of ['roads','major','rail']) for (const line of data[key]) {
    for(let i=1;i<line.length;i++) {
      const [x,y]=line[i-1], dx=line[i][0]-x, dy=line[i][1]-y
      const length=Math.hypot(dx,dy)
      if(length<.1) continue
      const steps=Math.ceil(length/6)
      const band=(half,rise,tone)=>{
        const nx=-dy/length*half, ny=dx/length*half
        let a,b
        for(let k=0;k<=steps;k++) {
          const u=x+dx*k/steps, v=y+dy*k/steps
          const c=[u+nx,v+ny,ground(u+nx,v+ny)+rise]
          const d=[u-nx,v-ny,ground(u-nx,v-ny)+rise]
          if(k) {
            emit(a,b,c,tone)
            emit(b,c,d,tone)
          }
          a=c
          b=d
        }
      }
      band(key==='major'?5.8:key==='rail'?1.5:3.1,.42,key)
      if (key==='major') band(.22,.51,'centre')
    }
  }
  buildings(data,relief,ground,emit)
  const count=offset/4
  for(const key of ['roads','major']) for(const line of data[key]){
    let remaining=12
    for(let i=1;i<line.length;i++) {
      const [x,y]=line[i-1], dx=line[i][0]-x, dy=line[i][1]-y
      const distance=Math.hypot(dx,dy)
      while(remaining<distance) {
        const side=key==='major'?4.9:2.7
        const u=x+(dx*remaining-dy*side)/distance, v=y+(dy*remaining+dx*side)/distance
        const lamp=[u,v,ground(u,v)+4]
        const power=key==='major'?.89:.48
        emit(lamp,null,null,'lit',power)
        remaining+=key==='major'?31:49
      }
      remaining-=distance
    }
  }
  return {bytes:bytes.subarray(0,offset*4),count}
}

export function routeAt(route,s) {
  let hi=route.length-1, lo=0
  while (hi-lo>1) {
    const m=(hi+lo)>>1
    if(route[m][3]<=s) lo=m
    else hi=m
  }
  const a=route[lo], b=route[hi]
  const t=(s-a[3])/(b[3]-a[3])
  return [mix(a[0],b[0],t),mix(a[1],b[1],t),mix(a[2],b[2],t),s]
}

export function camera(route, s, w, h, flight=0, angle=0, zoom=1, shift=[0,0],dynamic=false) {
  const here=routeAt(route,s)
  const a=routeAt(route,max(0,s-65)), b=routeAt(route,min(route.at(-1)[3],s+85))
  const narrow=w/h<.95
  const yaw=mix(narrow ? .24 : -.3,Math.atan2(b[0]-a[0],b[1]-a[1]),flight)+angle
    + (narrow ? .26*flight*(1-flight)*4 : 0)
  const tilt=mix(.73,.41,flight)
  const focus=[mix(dynamic?0:-44,here[0],flight)+shift[0], mix(dynamic?0:-132,here[1],flight)+shift[1],
    mix(dynamic?route[Math.floor(route.length/2)][2]:178,here[2],flight)]
  const forward=[sin(yaw)*cos(tilt),cos(yaw)*cos(tilt),-sin(tilt)]
  const right=[cos(yaw),-sin(yaw),0]
  const up=[sin(yaw)*sin(tilt),cos(yaw)*sin(tilt),cos(tilt)]
  const distance=mix(narrow?830:1040,narrow?116:152,flight)/zoom
  const lensY=narrow?1.24:1.75, lens=[lensY*h/w,lensY]
  const eye=focus.map((v,i)=>v-distance*forward[i])
  function project(p) {
    const dx=p[0]-eye[0],dy=p[1]-eye[1],dz=p[2]-eye[2]
    const dot=v=>v[0]*dx+v[1]*dy+v[2]*dz
    const z=dot(forward)
    if(z<2) return null
    return [(1+lens[0]*dot(right)/z)*w/2,(1-lens[1]*dot(up)/z)*h/2,z]
  }
  return {eye,forward,right,up,lens,project}
}

export function createScene(canvas, data, relief) {
  const gl=canvas.getContext('webgl',{alpha:false, antialias:!data.eco, preserveDrawingBuffer:false})
  if (!gl) return null
  const prog=program(gl)
  const uniforms=Object.fromEntries(['eye','forward','right','up','lens','lights'].map(k=>[k,gl.getUniformLocation(prog,k)]))
  const buffer=gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
  const mesh=geometry(data,relief)
  gl.bufferData(gl.ARRAY_BUFFER,mesh.bytes,gl.STATIC_DRAW)
  for(const [name,type,norm,offset] of [['p',gl.FLOAT,false,0],['rgb',gl.UNSIGNED_BYTE,true,12]]) {
    const index=gl.getAttribLocation(prog,name)
    gl.enableVertexAttribArray(index)
    gl.vertexAttribPointer(index,3,type,norm,16,offset)
  }
  gl.enable(gl.DEPTH_TEST)
  gl.clearColor(.064,.102,.164,1)
  return view => {
    const quality=min(data.eco?1:1.7,devicePixelRatio||1,Math.sqrt((data.eco?440000:2350000)/(canvas.clientWidth*canvas.clientHeight)))
    const width=Math.round(canvas.clientWidth*quality), height=Math.round(canvas.clientHeight*quality)
    if(canvas.width!==width||canvas.height!==height) {
      canvas.width=width
      canvas.height=height
    }
    gl.viewport(0,0,width,height)
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
    for (const k of ['eye','forward','right','up']) gl.uniform3fv(uniforms[k],view[k])
    gl.uniform2fv(uniforms.lens,view.lens)
    gl.uniform1f(uniforms.lights,0)
    gl.drawArrays(gl.TRIANGLES,0,mesh.count)
    gl.uniform1f(uniforms.lights,height*view.lens[1]*.5)
    gl.depthMask(false)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE,gl.ONE)
    gl.drawArrays(gl.POINTS,mesh.count,mesh.bytes.byteLength/16-mesh.count)
    gl.disable(gl.BLEND)
    gl.depthMask(true)
  }
}
