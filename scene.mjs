import {makeSky} from './sky.mjs'
import {buildings} from './buildings.mjs'
import {borders,faces} from './surface.mjs'

const sin = Math.sin, cos = Math.cos, min = Math.min, max = Math.max
const clamp = (x, a, b) => min(b,max(a,x))
const mix = (x,y,t) => x + (y-x)*t

// Local metric coordinates. Depth comes from the forward component of the view.
const vertex = `
attribute vec3 p;
attribute vec4 rgb;
uniform float mode;
uniform vec3 eye, right, up, forward;
uniform vec2 lens;
uniform float lights;
varying vec4 color;
void main(){
  vec3 v = p-eye;
  float d = dot(v,forward);
  gl_Position = vec4(dot(v,right)*lens.x,dot(v,up)*lens.y,d*1.001-3.0015,d);
  bool dusk=mode<.5;
  bool rain=mode>1.5;
  float haze = smoothstep(25.,rain?750.:1440.,d);
  vec3 fog=dusk?vec3(.31,.31,.49):rain?vec3(.16,.27,.36):vec3(.10,.17,.31);
  float edge=smoothstep(.70,1.,max(abs(p.x)/1200.,abs(p.y)/1060.));
  vec3 tint=dusk?vec3(1.05,.95,1.15):rain?vec3(.68,.87,.96):vec3(.61,.78,1.04);
  vec3 base=rgb.xyz;
  if(rgb.a<.9)base*=tint;
  if(rgb.a>.45&&rgb.a<.8)base+=rain?vec3(.09,.17,.21):vec3(.07,.04,.025);
  color=vec4(mix(base,fog,max(haze,edge)),1.-edge);
  if(lights>0.) {
    gl_PointSize=clamp(17.*lights/max(2.,d),2.,80.);
    color=vec4(rgb.xyz*(1.-max(haze*.67,edge)),1.);
  }
}`
const fragment = `
precision mediump float;
varying vec4 color;
uniform highp float lights;
void main(){
  if(lights>0.) {
    float r=length(gl_PointCoord-.5)*2.;
    float power=exp(-r*r*120.)+.255*exp(-r*r*6.);
    gl_FragColor=vec4(color.xyz*power,1.);
  } else gl_FragColor=color;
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
    draftRoad:[42,103,109], guide:[110,248,214],
    earth:[20,33,49], roof:[74,96,132], wall:[55,69,101], ridge:[148,159,189],
    window:[12,23,42], lit:[255,181,96], blue:[143,214,255], roads:[34,44,64], major:[48,61,82],
    pole:[87,102,125], leaves:[22,75,72], stripe:[176,178,187],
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
    const light=material==='lit'
    const rgb=light&&Math.sin(a[0]*2+a[1]*3+a[2])>.79?palette.blue:palette[material]
    const bottom=material==='wall'?min(a[2],b[2],c[2]):0
    const type=light?255:material==='major'||material==='roads'?150:0
    for (const point of b ? [a,b,c] : [a]) {
      floats[offset++] = point[0]
      floats[offset++] = point[1]
      floats[offset++] = point[2]
      const k = offset++*4
      const amount=material==='wall'&&point[2]===bottom?.52*shade:shade
      bytes[k+3]=type
      bytes[k] = min(255, rgb[0]*amount)
      bytes[k+1] = min(255, rgb[1]*amount)
      bytes[k+2] = min(255, rgb[2]*amount)
    }
  }
  const {cols, rows, step, terrain} = relief
  // Keep the decorative terrain below displayed roads at mesh crossings.
  // The elevations used for the inspector remain unchanged.
  const depth=new Float32Array(terrain.length)
  for(const key of ['roads','major'])for(const line of data[key]){
    for(let i=1;i<line.length;i++){
      const [x,y]=line[i-1],[u,v]=line[i]
      const n=Math.ceil(Math.hypot(u-x,v-y)/step*2)
      for(let j=0;j<=n&&n;j++){
        const a=Math.floor(mix(x,u,j/n)/step)+(cols-1)/2
        const b=Math.floor(mix(y,v,j/n)/step)+(rows-1)/2
        if(a<0||b<0||a>=cols-1||b>=rows-1)continue
        const ix=b*cols+a
        for(const k of [ix,ix+1,ix+cols,ix+cols+1])depth[k]=.65
      }
    }
  }
  const grid = terrain.map((z,i) => [((i%cols)-(cols-1)/2)*step,
    (Math.floor(i/cols)-(rows-1)/2)*step, z/10-depth[i]])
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
          if(key==='parks'&&!data.eco&&Math.abs(x)<770&&Math.abs(y)<770){
            const seed=Math.abs(Math.sin(x*13+y*17)*1981)%1
            if(seed<.19)continue
            const u=x+(end-x)*seed,v=y+(seed-.5)*step*.77,z=ground(u,v)
            const top=[u,v,z+6+seed*7],base=[u,v,z+.26]
            let prev
            for(let k=0;k<=5;k++){
              const a=k*Math.PI*.4+seed
              const tip=[u+cos(a)*(2+seed*2.6),v+sin(a)*(2+seed*2.6),z+3]
              if(k){
                emit(prev,tip,top,'leaves',.75+cos(a)*.3+seed*.26)
                emit(prev,tip,base,'leaves',.53)
              }
              prev=tip
            }
          }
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
      const band=(half,rise,tone,offset=0)=>{
        const nx=-dy/length*half, ny=dx/length*half
        let a,b
        for(let k=0;k<=steps;k++) {
          const u=x+dx*k/steps-dy/length*offset, v=y+dy*k/steps+dx/length*offset
          const c=[u+nx,v+ny,ground(u+nx,v+ny)+rise]
          const d=[u-nx,v-ny,ground(u-nx,v-ny)+rise]
          if(k) {
            const shade=tone==='roads'||tone==='major'?.95+.18*cos((u+v)*.19):1
            if(tone!=='stripe'||k%2){
              emit(a,b,c,tone,shade)
              emit(b,c,d,tone,shade)
            }
          }
          a=c
          b=d
        }
      }
      band(key==='major'?5.8:key==='rail'?1.5:3.1,.42,key)
      if(key!=='rail'&&Math.abs(x)<870&&Math.abs(y)<870){
        const edge=key==='major'?5.4:2.86
        if(!data.eco){
          band(.075,.52,'centre',edge)
          band(.075,.52,'centre',-edge)
        }
        if(key==='major')band(.10,.54,'stripe')
      }
    }
  }
  if(data.width){
    // Same strip topology as the OBJ. The small visual lift clears the base map.
    const edges=borders(data.route,data.width)
    const raised=([x,y,z])=>[x,y,z+.64]
    for(const [a,b,c] of faces(data.route,edges))emit(raised(a),raised(b),raised(c),'draftRoad')
    for(const side of [0,1]){
      let a,b
      for(const pair of edges){
        const [x,y,z]=pair[side],[u,v]=pair[1-side]
        const p=[x,y,z+.68],q=[mix(x,u,.16/data.width),mix(y,v,.16/data.width),z+.68]
        if(a){emit(a,b,p,'guide');emit(b,q,p,'guide')}
        a=p;b=q
      }
    }
  }
  buildings(data,relief,ground,emit)
  const lamps=[]
  for(const key of ['roads','major']) for(const line of data[key]){
    let remaining=12
    for(let i=1;i<line.length;i++) {
      const [x,y]=line[i-1], dx=line[i][0]-x, dy=line[i][1]-y
      const distance=Math.hypot(dx,dy)
      while(remaining<distance) {
        const side=key==='major'?4.9:2.7
        const u=x+(dx*remaining-dy*side)/distance, v=y+(dy*remaining+dx*side)/distance
        const z=ground(u,v)
        const lamp=[u,v,z+5.4]
        if(!data.eco&&Math.abs(u)<760&&Math.abs(v)<760){
          const px=u-dy/distance*1.35,py=v+dx/distance*1.35
          for(const [a,b] of [[.075,0],[0,.075]]){
            const A=[px-a,py-b,z-1],B=[px+a,py+b,z-1]
            const C=[px+a,py+b,z+5.35],D=[px-a,py-b,z+5.35]
            emit(A,B,C,'pole');emit(A,C,D,'pole')
          }
          emit([px,py,z+5.25],[px,py,z+5.48],lamp,'pole')
          emit([px,py,z+5.4],[u,v,z+5.27],[u,v,z+5.6],'lit')
        }
        const power=key==='major'?1.1:.78
        lamps.push([lamp,power])
        remaining+=key==='major'?31:49
      }
      remaining-=distance
    }
  }
  const count=offset/4
  for(const [p,power] of lamps)emit(p,null,null,'lit',power)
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

export function camera(route, s, w, h, flight=0, angle=0, zoom=1, shift=[0,0],dynamic=false, close=false) {
  const here=routeAt(route,s)
  const a=routeAt(route,max(0,s-(close?9:65))), b=routeAt(route,min(route.at(-1)[3],s+(close?18:85)))
  const narrow=w/h<.95
  const yaw=mix(narrow ? .24 : -.3,Math.atan2(b[0]-a[0],b[1]-a[1]),flight)+angle
    + (narrow ? .26*flight*(1-flight)*4 : 0)
  const tilt=mix(.76,close?.335:.265,flight)
  const focus=[mix(dynamic?0:-44,here[0],flight)+shift[0], mix(dynamic?0:-132,here[1],flight)+shift[1],
    mix(dynamic?route[Math.floor(route.length/2)][2]:178,here[2],flight)]
  const forward=[sin(yaw)*cos(tilt),cos(yaw)*cos(tilt),-sin(tilt)]
  const right=[cos(yaw),-sin(yaw),0]
  const up=[sin(yaw)*sin(tilt),cos(yaw)*sin(tilt),cos(tilt)]
  const distance=mix(narrow?830:1040,close?(narrow?18:21):(narrow?112:149),flight)/(close?min(1.4,zoom):zoom)
  const lensY=narrow?1.24:1.75, lens=[lensY*h/w,lensY]
  const eye=focus.map((v,i)=>v-distance*forward[i]+distance*up[i]*flight*(close?.22:.052))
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
  const sky=makeSky(gl)
  const prog=program(gl)
  const uniforms=Object.fromEntries(['eye','forward','right','up','lens','lights','mode'].map(k=>[k,gl.getUniformLocation(prog,k)]))
  const buffer=gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
  const mesh=geometry(data,relief)
  gl.bufferData(gl.ARRAY_BUFFER,mesh.bytes,gl.STATIC_DRAW)
  function bind(){
  gl.useProgram(prog)
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
  for(const [name,type,norm,offset] of [['p',gl.FLOAT,false,0],['rgb',gl.UNSIGNED_BYTE,true,12]]) {
    const index=gl.getAttribLocation(prog,name)
    gl.enableVertexAttribArray(index)
    gl.vertexAttribPointer(index,offset?4:3,type,norm,16,offset)
  }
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
    sky(view,data.mode||0)
    bind()
    gl.uniform1f(uniforms.mode,data.mode||0)
    for (const k of ['eye','forward','right','up']) gl.uniform3fv(uniforms[k],view[k])
    gl.uniform2fv(uniforms.lens,view.lens)
    gl.uniform1f(uniforms.lights,0)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA)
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
