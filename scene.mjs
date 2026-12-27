import {makeSky} from './sky.mjs'
import {buildings} from './buildings.mjs'
import {borders,faces} from './surface.mjs'
import {circuit,vehicleBuffer} from './motorsport.mjs'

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
varying mediump vec4 surface;
#ifdef CIRCUIT
varying highp vec3 xyz;
varying highp float material;
#endif
void main(){
#ifdef CIRCUIT
  xyz=p;
  material=rgb.a;
#endif
  vec3 v = p-eye;
  float d = dot(v,forward);
  gl_Position = vec4(dot(v,right)*lens.x,dot(v,up)*lens.y,d*1.001-3.0015,d);
  bool dusk=mode<.5;
  bool day=mode>2.5;
  bool rain=mode>1.5 && !day;
  float haze = smoothstep(35.,rain?860.:1680.,d);
  vec3 fog=day?vec3(.76,.85,.92):dusk?vec3(.315,.305,.485):rain?vec3(.135,.255,.34):vec3(.098,.164,.292);
  float edge=smoothstep(.70,1.,max(abs(p.x)/1200.,abs(p.y)/1060.));
  vec3 tint=day?vec3(1.48,1.56,1.46):dusk?vec3(1.07,.94,1.14):rain?vec3(.66,.88,.97):vec3(.65,.82,1.03);
  vec3 base=rgb.xyz;
  if(rgb.a<.9)base*=tint;
  surface=vec4(0.);
  float tag=floor(rgb.a*255.+.5);
  if(tag>=96.&&tag<=107.){
    float corner=mod(tag,4.);
    surface=vec4(mod(corner,2.),floor(corner*.5),1.-smoothstep(33.,96.,d),step(104.,tag));
    if(tag>=104.)base=rgb.xyz;
  }
#ifdef CIRCUIT
  if(rgb.a>.83)base=rgb.xyz;
  if(tag==84.){
    surface.xy=rgb.rg;
    base=vec3(.195,.215,.265)*tint;
  }
#endif
  if(rgb.a>.45&&rgb.a<.8)base+=rain?vec3(.09,.17,.21):vec3(.07,.04,.025);
  color=vec4(mix(base,fog,max(haze,edge)),1.-edge);
  if(lights>0.) {
    gl_PointSize=clamp(15.*lights/max(2.,d),2.,78.);
    color=vec4(rgb.xyz*(1.-max(haze*.77,edge)),1.);
  }
}`
const fragment = `
precision mediump float;
varying vec4 color;
varying mediump vec4 surface;
uniform highp float lights;
#ifdef CIRCUIT
varying highp vec3 xyz;
varying highp float material;
uniform highp vec4 pilot;
uniform highp vec3 eye;
uniform highp float mode,braking;
highp float grain(highp vec2 p){
  highp vec3 q=fract(vec3(p.xyx)*.1031);
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
#endif
void main(){
  if(lights>0.) {
    float r=length(gl_PointCoord-.5)*2.;
    float glow=.255*exp(-r*r*6.);
    float core=exp(-r*r*108.);
    float peak=max(color.r,max(color.g,color.b));
    gl_FragColor=vec4(color.xyz*glow+mix(color.xyz,vec3(peak),.27)*core,1.);
  } else {
    gl_FragColor=color;
#ifndef ECO
    // UVs live in the material byte, avoiding another vertex buffer.
    if(surface.z>.001){
      vec2 frame=abs(surface.xy-.5);
      float border=smoothstep(.376,.48,max(frame.x,frame.y));
      float bar=(1.-smoothstep(.012,.036,frame.x))*.68;
      float shade=1.-.83*max(border,bar);
      float blind=smoothstep(.72,.79,surface.y);
      vec3 glass=color.rgb*(.64+.5*surface.y)+vec3(.048,.107,.166)*surface.y;
      vec3 lamp=color.rgb*(1.08-.32*surface.y-.17*blind)+vec3(.075,.049,.018);
      vec3 pane=mix(glass,lamp,surface.w)*shade;
      gl_FragColor.rgb=mix(color.rgb,pane,surface.z);
    }
#endif
#ifdef CIRCUIT
    highp vec2 d=xyz.xy-pilot.xy;
    float along=dot(d,pilot.zw);
    float side=dot(d,vec2(pilot.w,-pilot.z));
    float across=abs(side);
    if(abs(material-.196)<.014 || (material>.37 && material<.425)){
      // Avoid drawing foreground facades across the chase camera.
      if(along<.2 && length(xyz-eye)<length(pilot.xy-eye.xy)+2.4 && across<5.)discard;
    }
    // Hide roadside fixtures between the lens and the centre of the car
    // when orbiting. Preserve the road, tyres and vehicle lights.
    if(abs(material-.745)<.008 || material>.995){
      vec2 look=pilot.xy-eye.xy;
      float t=dot(xyz.xy-eye.xy,look)/max(.01,dot(look,look));
      if(t>0. && t<.76 && distance(xyz.xy,eye.xy+t*look)<1.9)discard;
    }
    if(abs(material-.878)<.008){
      float sheen=smoothstep(.57,1.08,abs(across));
      float sunset=1.-step(.5,mode);
      float glass=step(color.r,color.b)*step(color.r,.31)*smoothstep(.1,.26,color.b);
      float roof=smoothstep(-1.6,-.18,along)*(1.-smoothstep(.2,.8,along));
      vec3 tint=color.rgb*(.9+.08*sunset+.19*sheen);
      tint+=glass*vec3(.08,.15,.235)*(roof+.2);
      tint+=vec3(.3,.24,.14)*smoothstep(.88,1.,sheen)*sunset*.5;
      float streak=abs(side-.32-along*.31);
      tint+=vec3(.12,.20,.27)*exp(-streak*11.)*(.28+roof);
      tint+=vec3(.19,.084,.026)*exp(-abs(side+.57+along*.14)*12.)*sunset*roof;
      float stop=1.-smoothstep(-2.31,-1.7,along);
      tint+=vec3(.33,.041,.016)*stop*braking*exp(-abs(across-.57)*5.);
      gl_FragColor=vec4(tint,1.);
    }
    if(abs(material-.329)<.01){
      float wet=step(1.5,mode)-step(2.5,mode);
      float detail=1.-smoothstep(8.,70.,abs(along));
      float track=surface.x*2.-1.;
      float pool=surface.y;
      float seam=.5;
      vec3 tint=color.rgb;
#ifndef ECO
      float r=grain(floor(xyz.xy*94.));
      seam=grain(floor(xyz.xy*vec2(13.,24.)));
      tint+=((r-.5)*.041+(seam-.5)*.028)*detail;
#endif
      // Signed road coordinates stay fixed on curves and through braking.
      vec3 street=mix(vec3(.33,.68,.92),vec3(1.,.61,.26),smoothstep(-.55,.55,track));
      float spill=.06+.115*smoothstep(.08,.85,abs(track));
      tint+=(1.-step(2.5,mode))*street*pool*spill*(.8+.48*wet);
      tint*=1.-.19*smoothstep(.92,1.,abs(track));
      float wheelPath=1.-smoothstep(.025,.16,abs(abs(track)-.32));
      tint*=1.-.076*wheelPath*detail;
      float beam=smoothstep(.6,3.,along)*(1.-smoothstep(6.,34.,along));
      beam*=1.-smoothstep(1.,2.+.17*max(0.,along),across);
      tint+=(1.-step(2.5,mode))*vec3(.29,.40,.52)*beam*(.31+.17*min(mode,1.)+wet*.14);
      float glow=exp(-abs(across-.65)*2.5)*smoothstep(1.6,2.4,-along)*exp(-max(0.,-along-2.)*(.92-wet*.55));
      tint+=vec3(.97,.062,.032)*glow*(.32+braking*.6+wet*.29)*(.64+seam*.6);
      float contact=length(vec2(across,along*.445));
      tint*=.24+.76*smoothstep(.75,1.56,contact);
      if(wet>.5){
        float ripple=abs(abs(track)-.69+(seam-.5)*.093);
        tint+=vec3(.064,.12,.18)*(.25+.75*seam)*smoothstep(1.2,4.5,contact);
        tint+=street*(.09+.28*pool)*exp(-ripple*8.)*(.42+.85*seam);
      }
      gl_FragColor=vec4(tint,1.);
    }
#endif
  }
}`

function program(gl,driving,eco) {
  const result = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader,(driving?'#define CIRCUIT\n':'')+(eco?'#define ECO\n':'')+source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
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

// The decorative street mesh follows a coarse grid. Suppress raised corners
// at junctions near the circuit without changing any measured road heights.
function backdrop(course,terrain){
  if(!course)return terrain
  const {route,width}=course,near=new Map()
  const key=(x,y)=>Math.floor(x/16)*10000+Math.floor(y/16)
  const path=route.slice()
  for(const [a,b] of [[route[0],route[1]],[route.at(-1),route.at(-2)]]){
    const length=Math.hypot(a[0]-b[0],a[1]-b[1])
    for(let d=3;d<=15;d+=3)path.push(a.map((x,i)=>mix(x,b[i],-d/length)))
  }
  for(const p of path){
    const k=key(p[0],p[1])
    for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++){
      const bin=k+x*10000+y
      if(!near.has(bin))near.set(bin,[])
      near.get(bin).push(p)
    }
  }
  return (x,y)=>{
    const z=terrain(x,y),pts=near.get(key(x,y))
    if(!pts)return z
    let best=(width/2+5)**2,level=z
    for(const p of pts){
      const d=(p[0]-x)**2+(p[1]-y)**2
      if(d<best){best=d;level=p[2]-.85}
    }
    return min(level,z)
  }
}

// One interleaved buffer for the entire static city, with a second material pass for streets.
function geometry(data,relief) {
  const ground = interpolator(relief)
  const lower=backdrop(data.course,ground)
  const palette = {
    tarmac:[55,60,74],paint:[215,225,230],kerb:[242,140,68],slate:[43,54,75],
    beacon:[255,130,48],reflect:[190,222,255],aqua:[67,255,214],fault:[14,8,21],caution:[255,60,47],
    draftRoad:[42,103,109], guide:[110,248,214],
    earth:[18,33,48], roof:[74,102,136], wall:[62,80,113], ridge:[146,171,193],
    window:[12,23,42], lit:[255,188,109], blue:[162,222,247], roads:[36,48,68], major:[50,66,87],
    pole:[87,105,125], leaves:[23,87,77], stripe:[188,192,201],
    rail:[65,78,94], centre:[137,151,154], water:[22,81,104], parks:[20,63,59]
  }
  let raw = new ArrayBuffer(16 * 1024 * 1024)
  let floats = new Float32Array(raw), bytes = new Uint8Array(raw), offset = 0
  function emit(a,b,c,material,shade=1,details) {
    if (offset+12 > floats.length) {
      raw = new ArrayBuffer(raw.byteLength*2)
      const next = new Uint8Array(raw)
      next.set(bytes)
      floats = new Float32Array(raw)
      bytes = next
    }
    const light=material==='lit'
    const cool=light&&Math.sin(a[0]*2+a[1]*3+a[2])>(details ? .93 : .79)
    const rgb=cool?palette.blue:palette[material]
    const bottom=material==='wall'?min(a[2],b[2],c[2]):0
    const type=light?255:material==='major'||material==='roads'?150:material==='tarmac'?84:
      data.course&&['wall','ridge','window','roof','leaves','bark'].includes(material)?50:
      ['aqua','reflect','beacon','caution'].includes(material)?255:['slate','fault','kerb','paint'].includes(material)?190:0
    let index=0
    for (const point of b ? [a,b,c] : [a]) {
      floats[offset++] = point[0]
      floats[offset++] = point[1]
      floats[offset++] = point[2]
      const k = offset++*4
      const amount=material==='wall'&&point[2]===bottom?.43*shade:shade
      const corner=details?.[index++]
      if(material==='tarmac'){
        bytes[k]=Math.round(255*(corner?.[0]??.5))
        bytes[k+1]=Math.round(255*(corner?.[1]??0))
        bytes[k+2]=0
        bytes[k+3]=type
      }else{
        bytes[k+3]=corner===undefined?type:(light?104:96)+corner
        bytes[k] = min(255, rgb[0]*amount)
        bytes[k+1] = min(255, rgb[1]*amount)
        bytes[k+2] = min(255, rgb[2]*amount)
      }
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
    let distance=0
    for(let i=1;i<line.length;i++) {
      const [x,y]=line[i-1], dx=line[i][0]-x, dy=line[i][1]-y
      const length=Math.hypot(dx,dy)
      if(length<.1) continue
      const steps=Math.ceil(length/(data.eco?9:6))
      const period=key==='major'?31:49
      const band=(half,rise,tone,offset=0)=>{
        const nx=-dy/length*half, ny=dx/length*half
        let a,b
        for(let k=0;k<=steps;k++) {
          const u=x+dx*k/steps-dy/length*offset, v=y+dy*k/steps+dx/length*offset
          const c=[u+nx,v+ny,lower(u+nx,v+ny)+rise]
          const d=[u-nx,v-ny,lower(u-nx,v-ny)+rise]
          if(k) {
            const s=distance+length*(k-.5)/steps
            const shade=tone==='roads'||tone==='major'?1+.21*cos((s-12)*Math.PI*2/period):1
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
      distance+=length
    }
  }
  if(data.width&&!data.course){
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
  if(data.course)circuit(data.course,emit,lamps,data.eco)
  for(const key of ['roads','major']) for(const line of data[key]){
    let remaining=12
    for(let i=1;i<line.length;i++) {
      const [x,y]=line[i-1], dx=line[i][0]-x, dy=line[i][1]-y
      const distance=Math.hypot(dx,dy)
      while(remaining<distance) {
        const side=key==='major'?4.9:2.7
        const u=x+(dx*remaining-dy*side)/distance, v=y+(dy*remaining+dx*side)/distance
        if(data.course&&data.route.some(p=>(p[0]-u)**2+(p[1]-v)**2<(data.course.width/2+1.5)**2)){
          remaining+=key==='major'?31:49
          continue
        }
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
  for(const [p,power,kind='lit'] of lamps)emit(p,null,null,kind,power)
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
  const sky=makeSky(gl,!!data.eco)
  const prog=program(gl,!!data.course,!!data.eco)
  const uniforms=Object.fromEntries(['eye','forward','right','up','lens','lights','mode','pilot','braking'].map(k=>[k,gl.getUniformLocation(prog,k)]))
  const carBuffer=data.course?gl.createBuffer():null
  const vehicle=data.course?vehicleBuffer():null
  const buffer=gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
  const mesh=geometry(data,relief)
  gl.bufferData(gl.ARRAY_BUFFER,mesh.bytes,gl.STATIC_DRAW)
  const pos=gl.getAttribLocation(prog,'p'),rgb=gl.getAttribLocation(prog,'rgb')
  const lampCount=mesh.bytes.byteLength/16-mesh.count
  const count=mesh.count
  function bind(source=buffer){
    gl.useProgram(prog)
    gl.bindBuffer(gl.ARRAY_BUFFER,source)
    gl.enableVertexAttribArray(pos)
    gl.enableVertexAttribArray(rgb)
    gl.vertexAttribPointer(pos,3,gl.FLOAT,false,16,0)
    gl.vertexAttribPointer(rgb,4,gl.UNSIGNED_BYTE,true,16,12)
  }
  gl.enable(gl.DEPTH_TEST)
  gl.clearColor(.064,.102,.164,1)
  const render=(view,car) => {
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
    if(car){
      gl.uniform4f(uniforms.pilot,car.x,car.y,sin(car.yaw),cos(car.yaw))
      gl.uniform1f(uniforms.braking,car.brake?1:0)
    }
    for (const k of ['eye','forward','right','up']) gl.uniform3fv(uniforms[k],view[k])
    gl.uniform2fv(uniforms.lens,view.lens)
    gl.uniform1f(uniforms.lights,0)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA)
    gl.drawArrays(gl.TRIANGLES,0,count)
    gl.uniform1f(uniforms.lights,height*view.lens[1]*.5)
    gl.depthMask(false)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE,gl.ONE)
    if(data.mode!==3)gl.drawArrays(gl.POINTS,count,lampCount)
    gl.disable(gl.BLEND)
    gl.depthMask(true)
    if(car&&vehicle){
      const body=vehicle(car)
      bind(carBuffer)
      gl.bufferData(gl.ARRAY_BUFFER,body.bytes,gl.DYNAMIC_DRAW)
      gl.uniform1f(uniforms.lights,0)
      gl.drawArrays(gl.TRIANGLES,0,body.count)
      gl.uniform1f(uniforms.lights,height*view.lens[1]*(car.brake?.34:.145))
      gl.depthMask(false);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE)
      gl.drawArrays(gl.POINTS,body.count,2)
      gl.disable(gl.BLEND);gl.depthMask(true)
    }
  }
  render.triangles=count/3
  render.dispose=()=>{
    // The next sky pass reuses this context with just one vertex attribute.
    gl.disableVertexAttribArray(pos)
    gl.disableVertexAttribArray(rgb)
    gl.useProgram(null)
    gl.bindBuffer(gl.ARRAY_BUFFER,null)
    gl.deleteBuffer(buffer)
    if(carBuffer)gl.deleteBuffer(carBuffer)
    gl.deleteProgram(prog)
    sky.dispose()
  }
  return render
}
