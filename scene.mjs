import {makeSky} from './sky.mjs'
import {sunlight,sunlightMap} from './freifahrt-licht.mjs'
import {reflections} from './freifahrt-spiegel.mjs'
import {shopSigns} from './freifahrt-viertel.mjs'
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
#ifdef FREE_CITY
attribute vec3 smoothNormal;
varying mediump vec3 polished;
#endif
#ifdef CIRCUIT
varying highp vec3 relative;
varying highp float material;
#endif
void main(){
#ifdef CIRCUIT
  relative=p-eye;
  material=rgb.a;
#endif
  vec3 v = p-eye;
  float d = dot(v,forward);
#ifdef FREE_CITY
  polished=smoothNormal;
  gl_Position = vec4(dot(v,right)*lens.x,dot(v,up)*lens.y,d*1.002-.6,d);
#else
  gl_Position = vec4(dot(v,right)*lens.x,dot(v,up)*lens.y,d*1.001-3.0015,d);
#endif
  bool dusk=mode<.5;
  bool day=mode>2.5;
  bool rain=mode>1.5 && !day;
  float haze = smoothstep(35.,rain?860.:1680.,d);
  vec3 fog=day?vec3(.76,.85,.92):dusk?vec3(.315,.305,.485):rain?vec3(.135,.255,.34):vec3(.098,.164,.292);
#ifdef FREE_CITY
  // The driving map uses city-wide metre coordinates. Fade relative to the
  // camera, never relative to the origin of the map.
  float radius=length(v.xy);
  haze=smoothstep(42.,rain?142.:185.,radius);
  float edge=smoothstep(145.,187.,radius);
#else
  float edge=smoothstep(.70,1.,max(abs(p.x)/1200.,abs(p.y)/1060.));
#endif
  vec3 tint=day?vec3(1.48,1.56,1.46):dusk?vec3(1.07,.94,1.14):rain?vec3(.66,.88,.97):vec3(.65,.82,1.03);
#ifdef FREE_CITY
  if(day)tint=vec3(1.52,1.47,1.32);
#endif
  vec3 base=rgb.xyz;
  if(rgb.a<.9)base*=tint;
  surface=vec4(0.);
  float tag=floor(rgb.a*255.+.5);
  if(tag>=96.&&tag<=107.){
    float corner=mod(tag,4.);
    surface=vec4(mod(corner,2.),floor(corner*.5),1.-smoothstep(33.,96.,d),step(104.,tag));
    if(tag>=104.)base=rgb.xyz;
#ifdef FREE_CITY
    if(day){
      surface.w=0.;
      base=vec3(.135,.225,.31);
    }
#endif
  }
#ifdef CIRCUIT
  if(rgb.a>.83)base=rgb.xyz;
  if(tag==84.){
    surface.xy=rgb.rg;
    base=vec3(.195,.215,.265)*tint;
#ifdef FREE_CITY
    if(day)base=vec3(.35,.361,.371);
#endif
  }
#endif
  if(rgb.a>.45&&rgb.a<.8)base+=rain?vec3(.09,.17,.21):vec3(.07,.04,.025);
#ifdef FREE_CITY
  if(tag==229.)surface.xy=rgb.rg;
  if(tag>=64.&&tag<68.)surface.xy=vec2(mod(tag,2.),floor((tag-64.)*.5));
  if(tag>=120.&&tag<152.){
    float corner=mod(tag,4.);
    surface=vec4(mod(corner,2.),(floor((tag-120.)*.25)+.966-floor(corner*.5)*.93)/8.,0.,1.);
  }
#endif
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
#ifdef FREE_CITY
${sunlight}
varying mediump vec3 polished;
uniform highp sampler2D shadows;
uniform highp float texel;
uniform sampler2D shops;
uniform sampler2D rear;
#ifndef ECO
uniform samplerCube cityCube;
uniform highp sampler2D dynamicDepth;
uniform highp float dynamicTexel;
uniform float reflection;
vec3 environment(vec3 ray){
  return mix(vec3(.32,.44,.58),textureCube(cityCube,ray).rgb,reflection);
}
#else
vec3 environment(vec3 ray){
  return mix(vec3(.06,.075,.09),vec3(.55,.69,.8),smoothstep(-.1,.4,ray.z));
}
#endif
float occluded(highp sampler2D source,highp vec3 p,highp vec2 off){
  highp vec2 depth=texture2D(source,p.xy+off).rg;
  return smoothstep(.00065,.0021,p.z-dot(depth,vec2(1.,1./255.)));
}
float shadow(highp sampler2D source,highp vec3 p,highp float size){
  highp vec3 v=fromSun(p);
  highp vec2 r=abs(v.xy-.5);
  float fade=1.-smoothstep(.365,.486,max(r.x,r.y));
  if(fade==0.||size==0.)return 0.;
  highp vec2 f=fract(v.xy/size-.5);
  return fade*mix(
    mix(occluded(source,v,-f*size),occluded(source,v,(vec2(1.,0.)-f)*size),f.x),
    mix(occluded(source,v,(vec2(0.,1.)-f)*size),occluded(source,v,(vec2(1.)-f)*size),f.x),f.y);
}
#endif
#ifdef CIRCUIT
varying highp vec3 relative;
varying highp float material;
uniform highp vec4 pilot;
uniform highp vec3 eye;
uniform highp float mode,braking;
highp float grain(highp vec2 p){
  highp vec3 q=fract(vec3(p.xyx)*.1031);
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
#ifdef FREE_CITY
float noiseAt(highp vec2 p){
  highp vec2 u=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(grain(u),grain(u+vec2(1.,0.)),f.x),
             mix(grain(u+vec2(0.,1.)),grain(u+vec2(1.)),f.x),f.y);
}
#endif
#endif
void main(){
#ifdef CIRCUIT
  // Interpolate small eye-relative coordinates before taking derivatives.
  // World positions near 15 km otherwise give noisy normals on curved paint.
  highp vec3 xyz=relative+eye;
#endif
#ifdef FREE_CITY
  highp vec3 incident=normalize(relative);
#ifdef NORMALS
  highp vec3 normal=normalize(cross(dFdx(relative),dFdy(relative)));
#else
  highp vec3 normal=vec3(0.,0.,1.);
#endif
  if(dot(polished,polished)>.01){
    normal=normalize(polished);
    if(dot(normal,incident)>0.)normal=-normal;
  }
  vec3 ray=reflect(incident,normal);
  float fresnel=pow(1.-clamp(-dot(incident,normal),0.,1.),4.);
  float sunlit=max(dot(normal,normalize(vec3(sun,1.))),0.);
#endif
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
#ifdef FREE_CITY
      shade*=.55+.45*smoothstep(.011,.028,abs(surface.y-.66));
      glass+=vec3(.11,.13,.14)*smoothstep(.24,.81,surface.y)*step(2.5,mode);
      glass+=vec3(.05,.06,.065)*smoothstep(.7,.97,cos(xyz.z*1.3+xyz.x*.4-xyz.y*.23));
#endif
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
#ifdef FREE_CITY
    // Hide only the obstruction between camera and driver. A wall right in
    // front of the bumper must stay visible, including in reverse.
    float tag=floor(material*255.+.5);
    bool signboard=tag>=120.&&tag<152.;
    if(signboard)gl_FragColor.rgb=mix(texture2D(shops,surface.xy).rgb,color.rgb,smoothstep(42.,130.,length(relative)));
    bool facade=(tag>=50. && tag<=67.) || (material>.37 && material<.425) || signboard;
    if(facade || abs(material-.745)<.008 || (material>.995 && length(d)>2.6)){
      highp vec2 look=pilot.xy-eye.xy;
      highp float t=dot(xyz.xy-eye.xy,look)/max(.01,dot(look,look));
      if(t>=0. && t<.96 && distance(xyz.xy,eye.xy+t*look)<2.1)discard;
    }
    if(tag==47. || tag==48. || tag==49.){
      // Ground, footpaths and paint also receive the car's contact shadow.
      float contact=length(vec2(across,along*.445));
      gl_FragColor.rgb*=.24+.76*smoothstep(.75,1.56,contact);
    }
#ifndef ECO
    // Keep fine joints fixed in map coordinates, fading them before they
    // become subpixel. The two brick tags choose the longer wall axis.
    float nearby=1.-smoothstep(8.,25.,length(xyz-eye));
    if(nearby>0. && (tag==48. || tag==52. || tag==53.)){
      highp vec2 uv=tag==48.?xyz.xy*1.4:vec2((tag==52.?xyz.x:xyz.y)*2.65,xyz.z*6.2);
      uv.x+=.5*mod(floor(uv.y),2.);
      vec2 cell=abs(fract(uv)-.5);
      float seam=smoothstep(.42,.50,max(cell.x,cell.y));
      float grainy=grain(floor(uv))-.5;
      gl_FragColor.rgb*=1.+nearby*(.14*grainy-.25*seam);
    }
    if(tag==47.)gl_FragColor.rgb*=.94+nearby*(.19*(grain(floor(xyz.xy*15.))-.5)+.21*(noiseAt(xyz.xy*2.)-.5))+.17*(noiseAt(xyz.xy*.4)-.5);
    if(tag==54. || tag==55.){
      highp vec2 uv=vec2(tag==54.?xyz.x:xyz.y,xyz.z)*vec2(4.,8.);
      uv.x+=.5*mod(floor(uv.y),2.);
      vec2 shingle=fract(uv);
      float ridge=.86+.19*shingle.y-.19*step(.91,shingle.x)+.16*grain(floor(uv));
      gl_FragColor.rgb*=mix(1.,ridge,nearby)*(.81+.33*sunlit);
    }
    if(tag==56.){
      highp vec2 leaf=xyz.xy+xyz.z*vec2(.5,.71);
      float fleck=grain(floor(leaf*12.))-.5;
      gl_FragColor.rgb*=.97+.19*sunlit+(.52*fleck+.34*(noiseAt(leaf*3.1)-.5))*(1.-smoothstep(20.,61.,length(relative)));
    }
    if(tag>=64.&&tag<68.){
      vec2 uv=2.*surface.xy-1.;
      float tip=grain(floor(surface.xy*21.));
      float dist=length(uv)+.35*(noiseAt(uv*5.)-.5);
      if(dist>.77+tip*.35)discard;
      gl_FragColor.rgb*=.74+.4*tip+.21*uv.y+.15*sunlit;
    }
    if(tag==50.||tag==52.||tag==53.){
      gl_FragColor.rgb*=.91+.18*sunlit+nearby*.092*(grain(floor(xyz.xy*31.+xyz.z*21.))-.5);
    }
    if(tag==57.)gl_FragColor.rgb=mix(gl_FragColor.rgb,environment(ray),.22+.43*fresnel);
#endif
#else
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
#endif
#ifdef FREE_CITY
    // Opaque base coat, reflective clear coat and a much narrower sun glint.
    // Glass and brushed metal use the same local streetscape at other weights.
    if(tag>=222.&&tag<=228.){
      float day=step(2.5,mode),dusk=1.-step(.5,mode);
      float spec=max(0.,dot(ray,normalize(vec3(sun,1.))));
      vec3 key=vec3(1.,.96,.84)*day+vec3(1.,.53,.21)*dusk;
      vec3 lit=color.rgb*(.62+.26*max(0.,normal.z)+(.21+.21*day)*sunlit);
      if(tag==224.||tag==225.||tag==226.){
        vec3 env=environment(ray);
        float reflective=tag==225.?.45:tag==226.?.52:.16;
        if(tag==224.)lit+=color.rgb*color.rgb*.21;
        if(tag==225.)lit*=.62;
        gl_FragColor.rgb=mix(lit,env,reflective+(1.-reflective)*fresnel*.87);
        gl_FragColor.rgb+=key*(.26*pow(spec,14.)+.93*pow(spec,134.));
      }else if(tag==223.)gl_FragColor.rgb=environment(ray)*1.12;
      else if(tag!=228.)gl_FragColor.rgb=lit;
    }
    if(tag==229.)gl_FragColor.rgb=texture2D(rear,surface.xy).rgb*vec3(.96,1.,1.05);
#else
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
#endif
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
#ifdef FREE_CITY
      float wear=grain(floor(xyz.xy*3.3));
      tint+=((r-.5)*.017+(wear-.5)*.016)*detail;
      float tracks=abs(abs(abs(track)-.49)-.21);
      tint*=1.-.093*(1.-smoothstep(.015,.14,tracks))*detail;
#endif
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
#ifdef FREE_CITY
      if(wet>.5){
        float rippleWave=noiseAt(xyz.xy*vec2(7.,15.))*2.-1.;
        vec3 reflected=ray+vec3(d/24.,0.)+vec3(.02,-.023,.047)*(.45*rippleWave+.32*(seam-.5));
        float puddle=smoothstep(.24,.76,.8*noiseAt(xyz.xy*.64)+.22*noiseAt(xyz.xy*2.1)+seam*.06);
        float gloss=(.11+.42*puddle+.21*fresnel)*detail*smoothstep(1.,1.68,contact);
        tint=mix(tint*.86,environment(reflected)*1.31,gloss);
      }
      gl_FragColor=vec4(tint,color.a);
#else
      gl_FragColor=vec4(tint,1.);
#endif
    }
#ifdef FREE_CITY
    if((mode>2.5 || mode<.5) && tag<250. && tag!=228. && tag!=229.){
      float shade=shadow(shadows,xyz,texel);
#ifndef ECO
      if(tag<120.)shade=max(shade,shadow(dynamicDepth,xyz,dynamicTexel));
#else
      if(tag==84. || (tag>=47. && tag<=49.)){
        vec2 shift=vec2(dot(sun,vec2(pilot.w,-pilot.z)),dot(sun,pilot.zw));
        vec2 body=abs(vec2(side,along)+shift*.63)-vec2(.93,2.1);
        shade=max(shade,1.-smoothstep(.0,.32,length(max(body,0.))));
      }
#endif
      if(tag>103.&&tag<=107.&&mode<.5)shade=0.;
      vec3 ambient=mode>2.5?vec3(.55,.65,.79):vec3(.68,.75,.91);
      if(tag==224.)ambient=vec3(.85,.87,.94);
      gl_FragColor.rgb*=mix(vec3(1.),ambient,shade);
    }
#endif
#endif
  }
}`

function program(gl,driving,eco,stream) {
  const result = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
    const shader = gl.createShader(type)
    const derivatives=stream&&type===gl.FRAGMENT_SHADER&&gl.getExtension('OES_standard_derivatives')
    const prefix=derivatives?'#extension GL_OES_standard_derivatives : enable\n#define NORMALS\n':''
    gl.shaderSource(shader,prefix+(driving?'#define CIRCUIT\n':'')+(eco?'#define ECO\n':'')+(stream?'#define FREE_CITY\n':'')+source)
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

// Interleaved XYZ/RGBA, with the material in the alpha byte. Points for
// additive lighting follow the triangles in the same GPU buffer.
export function meshWriter(course,initialSize=16*1024*1024,colors={}) {
  const palette = {
    tarmac:[55,60,74],paint:[215,225,230],kerb:[242,140,68],slate:[43,54,75],
    beacon:[255,130,48],reflect:[190,222,255],aqua:[67,255,214],fault:[14,8,21],caution:[255,60,47],
    draftRoad:[42,103,109], guide:[110,248,214],
    earth:[18,33,48], roof:[74,102,136], wall:[62,80,113], ridge:[146,171,193],
    window:[12,23,42], lit:[255,188,109], blue:[162,222,247], roads:[36,48,68], major:[50,66,87],
    pole:[87,105,125], leaves:[23,87,77], stripe:[188,192,201],
    rail:[65,78,94], centre:[137,151,154], water:[22,81,104], parks:[20,63,59],
    ...colors
  }
  let raw = new ArrayBuffer(initialSize)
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
    const color=cool?palette.blue:palette[material]
    const rgb=typeof color==='function'?color(a,b,c):color
    const bottom=material==='wall'?min(a[2],b[2],c[2]):0
    const type=rgb[3]!==undefined?rgb[3]:light?255:material==='major'||material==='roads'?150:material==='tarmac'?84:
      course&&['wall','ridge','window','roof','leaves','bark'].includes(material)?50:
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
        bytes[k+3]=corner===undefined?type:(type===64||type>=120&&type<152?type:light?104:96)+corner
        bytes[k] = min(255, rgb[0]*amount)
        bytes[k+1] = min(255, rgb[1]*amount)
        bytes[k+2] = min(255, rgb[2]*amount)
      }
    }
  }
  function finish(lamps=[]){
    const count=offset/4
    for(const [p,power,kind='lit'] of lamps)emit(p,null,null,kind,power)
    return {bytes:bytes.subarray(0,offset*4),count}
  }
  return {emit,finish}
}

function geometry(data,relief) {
  const ground = interpolator(relief)
  const lower=backdrop(data.course,ground)
  const {emit,finish}=meshWriter(data.course)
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
  return finish(lamps)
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

export function createScene(canvas, data, relief, stream) {
  const gl=canvas.getContext('webgl',{alpha:false, antialias:!data.eco, preserveDrawingBuffer:false})
  if (!gl) return null
  const sky=makeSky(gl,!!data.eco,!!stream)
  const sunlightPass=stream?sunlightMap(gl,data.eco):null
  const movingPass=stream&&!data.eco?sunlightMap(gl,false,true):null
  const mirrors=stream?reflections(gl,sky,data.eco):null
  const signs=stream?shopSigns(gl):null
  const prog=program(gl,!!data.course,!!data.eco,!!stream)
  const uniforms=Object.fromEntries(['eye','forward','right','up','lens','lights','mode','pilot','braking','anchor','texel',
    'dynamicDepth','dynamicTexel','cityCube','reflection','shops','rear'].map(k=>[k,gl.getUniformLocation(prog,k)]))
  const carBuffer=data.course?gl.createBuffer():null
  const normalBuffer=stream?gl.createBuffer():null
  const smooth=stream?gl.getAttribLocation(prog,'smoothNormal'):-1
  const trafficBuffer=stream?gl.createBuffer():null
  const vehicle=stream?stream.vehicle:data.course?vehicleBuffer():null
  function upload(mesh){
    const buffer=gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
    gl.bufferData(gl.ARRAY_BUFFER,mesh.bytes,gl.STATIC_DRAW)
    return {buffer,count:mesh.count,lampCount:mesh.bytes.byteLength/16-mesh.count,visible:mesh.visible,
      dispose:()=>gl.deleteBuffer(buffer)}
  }
  let parts=stream?[]:[upload(geometry(data,relief))]
  const pos=gl.getAttribLocation(prog,'p'),rgb=gl.getAttribLocation(prog,'rgb')
  function bind(source){
    gl.useProgram(prog)
    gl.bindBuffer(gl.ARRAY_BUFFER,source)
    gl.enableVertexAttribArray(pos)
    gl.enableVertexAttribArray(rgb)
    gl.vertexAttribPointer(pos,3,gl.FLOAT,false,16,0)
    gl.vertexAttribPointer(rgb,4,gl.UNSIGNED_BYTE,true,16,12)
  }
  gl.enable(gl.DEPTH_TEST)
  gl.clearColor(.064,.102,.164,1)
  const render=(view,car,mode=data.mode||0) => {
    if(stream)parts=stream.tiles(car,upload)
    const visible=stream?parts.filter(p=>p.visible(view)):parts
    if(stream)render.triangles=visible.reduce((sum,p)=>sum+p.count/3,0)
    const quality=min(data.eco?1:1.7,devicePixelRatio||1,Math.sqrt((data.eco?440000:2350000)/(canvas.clientWidth*canvas.clientHeight)))
    const width=Math.round(canvas.clientWidth*quality), height=Math.round(canvas.clientHeight*quality)
    if(canvas.width!==width||canvas.height!==height) {
      canvas.width=width
      canvas.height=height
    }
    if(sunlightPass)sunlightPass.update(car,parts,mode)
    let fleet
    if(car?.traffic&&stream?.traffic){
      const mesh=stream.traffic(car.traffic)
      gl.bindBuffer(gl.ARRAY_BUFFER,trafficBuffer)
      gl.bufferData(gl.ARRAY_BUFFER,mesh.bytes,gl.DYNAMIC_DRAW)
      fleet={buffer:trafficBuffer,count:mesh.count,lampCount:mesh.bytes.byteLength/16-mesh.count}
      visible.push(fleet)
    }
    mirrors?.update(car,fleet?[...parts,fleet]:parts,mode,view.cockpit)
    const body=car&&vehicle?vehicle(car,!!view.cockpit):null
    if(body){
      gl.bindBuffer(gl.ARRAY_BUFFER,carBuffer)
      gl.bufferData(gl.ARRAY_BUFFER,body.bytes,gl.DYNAMIC_DRAW)
      if(movingPass){
        const casters=[{buffer:carBuffer,count:body.count}]
        if(fleet)casters.push(fleet)
        movingPass.update(car,casters,mode,sunlightPass.anchor)
      }
    }
    gl.viewport(0,0,width,height)
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
    sky(view,mode)
    gl.useProgram(prog)
    if(sunlightPass)sunlightPass.bind(uniforms)
    movingPass?.bind(uniforms)
    mirrors?.bind(uniforms)
    signs?.bind(uniforms)
    gl.uniform1f(uniforms.mode,mode)
    if(car){
      gl.uniform4f(uniforms.pilot,car.x,car.y,sin(car.yaw),cos(car.yaw))
      gl.uniform1f(uniforms.braking,car.brake?1:0)
    }
    for (const k of ['eye','forward','right','up']) gl.uniform3fv(uniforms[k],view[k])
    gl.uniform2fv(uniforms.lens,view.lens)
    gl.uniform1f(uniforms.lights,0)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA)
    for(const part of visible){
      bind(part.buffer)
      gl.drawArrays(gl.TRIANGLES,0,part.count)
    }
    gl.uniform1f(uniforms.lights,height*view.lens[1]*.5)
    gl.depthMask(false)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE,gl.ONE)
    if(mode!==3)for(const part of visible)if(part.lampCount){
      bind(part.buffer)
      gl.drawArrays(gl.POINTS,part.count,part.lampCount)
    }
    gl.disable(gl.BLEND)
    gl.depthMask(true)
    if(body){
      bind(carBuffer)
      if(smooth>=0&&body.normals){
        gl.bindBuffer(gl.ARRAY_BUFFER,normalBuffer)
        gl.bufferData(gl.ARRAY_BUFFER,body.normals,gl.DYNAMIC_DRAW)
        gl.enableVertexAttribArray(smooth)
        gl.vertexAttribPointer(smooth,3,gl.FLOAT,false,0,0)
      }
      gl.uniform1f(uniforms.lights,0)
      gl.drawArrays(gl.TRIANGLES,0,body.count)
      if(smooth>=0)gl.disableVertexAttribArray(smooth)
      gl.uniform1f(uniforms.lights,height*view.lens[1]*(car.brake?.34:.145))
      gl.depthMask(false);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE)
      if(!view.cockpit&&body.bytes.byteLength>=16*(body.count+2))gl.drawArrays(gl.POINTS,body.count,2)
      gl.disable(gl.BLEND);gl.depthMask(true)
    }
  }
  render.triangles=stream?0:parts[0].count/3
  render.dispose=()=>{
    // The next sky pass reuses this context with just one vertex attribute.
    gl.disableVertexAttribArray(pos)
    gl.disableVertexAttribArray(rgb)
    gl.useProgram(null)
    gl.bindBuffer(gl.ARRAY_BUFFER,null)
    for(const part of parts)part.dispose()
    if(carBuffer)gl.deleteBuffer(carBuffer)
    if(normalBuffer)gl.deleteBuffer(normalBuffer)
    if(trafficBuffer)gl.deleteBuffer(trafficBuffer)
    movingPass?.dispose()
    gl.deleteProgram(prog)
    sunlightPass?.dispose()
    mirrors?.dispose()
    signs?.dispose()
    sky.dispose()
  }
  return render
}
