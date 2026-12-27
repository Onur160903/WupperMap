import {Body, Box, RaycastVehicle, Vec3} from './vendor/cannon-es/cannon-es.mjs'
import {collisionWorld,roll} from './fahrphysik.mjs'
import {vehicles} from './fahrzeugtest-core.mjs'
import {frame,rayIndex} from './trial.mjs'
import {routeAt} from './scene.mjs'
import {recordDrive,frameNear} from './radlauf.mjs'
import {prepareStreet} from './radstrecken.mjs'

const clamp=(x,lo,hi)=>Math.max(lo,Math.min(x,hi))
const hz=120, rad=Math.PI/180
export const settings={
  mass:['Masse','kg',600,3500,10],length:['Länge','m',3,6,.01],width:['Breite','m',1.4,2.4,.01],
  wheelbase:['Radstand','m',1.8,4,.01],trackWidth:['Spurweite','m',1.1,2.3,.01],radius:['Radradius','m',.22,.47,.01],
  rideHeight:['Starthöhe Radaufhängung','m',.36,1,.01],height:['Höhe Kollisionsbox','m',.2,.65,.01],
  travel:['Federweg','m',.05,.6,.01],restLength:['Federlänge in Ruhe','m',.2,.7,.01],
  stiffness:['Federhärte','',16,85,1],compression:['Druckdämpfung','',1,12,.1],
  relaxation:['Zugdämpfung','',1,12,.1],lock:['Lenkanschlag','°',15,50,1],cg:['Schwerpunkt nach vorn','m',-.5,.5,.01]
}

export function profile(key,edits={}){
  if(!Object.hasOwn(vehicles,key)||!edits||typeof edits!=='object'||Array.isArray(edits))
    throw Error('Unbekanntes Fahrzeug.')
  const p={...vehicles[key],lock:33,cg:0}
  for(const [k,v] of Object.entries(edits)){
    if(!Object.hasOwn(settings,k)||!Number.isFinite(v)||v<settings[k][2]||v>settings[k][3])
      throw Error('Ungültiger Fahrzeugwert für '+k+'.')
    p[k]=v
  }
  if(p.trackWidth>p.width||p.wheelbase+2*p.radius>p.length)
    throw Error('Spurweite und beide Räder müssen in Breite und Länge passen.')
  if(p.travel>p.restLength||p.rideHeight<=p.height/2||p.rideHeight>p.radius+p.restLength)
    throw Error('Federweg höchstens so lang wie die Feder. Starthöhe höchstens Federlänge plus Radius.')
  return p
}

export function street(net,{way=35111852,v,limit=30,wet=false,station}={}){
  if(![30,50,70].includes(limit)||typeof wet!=='boolean')throw Error('Ungültige Testbedingungen.')
  const {before,options}=prepareStreet(net,way)
  const list=[before,...options],choice=v?list.find(o=>o.key===v):options[0]??before
  if(!choice)throw Error('Für diese Straße fehlt die gewünschte Variante.')
  const test=o=>recordDrive(o.route,{...o,wet,limit})
  const base=test(before),drive=choice===before?base:test(choice)
  const focus=station??base.frames[base.first<0?Math.floor(base.frames.length/2):base.first].s
  if(!Number.isFinite(focus)||focus<0||station!=null&&focus>drive.track.length)throw Error('Messpunkt außerhalb der Straße.')
  const start=drive.frames[frameNear(drive,focus)]
  if(!start.hits.some(h=>Number.isFinite(h.reference)))throw Error('Kein Messpunkt auf diesem Abschnitt.')
  return {start,track:drive.track,wet,limit,way,v:choice.key,station,
    variants:list.map(({key,label})=>({key,label})),name:net.roads.find(r=>r[2]===way)[0]||'OSM '+way}
}

// Vertical distance below a missed ray's tip. The point may be outside the
// mesh, and a tilted suspension ray is not itself a vertical measurement.
function tipGap(hit,cast,[x,y,z]){
  const ground=cast(x+hit.endX,y+hit.endY)
  return ground===null?null:z+hit.bottom-ground
}

// The short sweep uses the existing 120 Hz experiment verbatim. Keep the
// reference height and heading fixed, including for runs off the road.
export function scan({start,track,wet},p){
  const frames=[],cast=rayIndex(track.triangles)
  for(let i=-10;i<=10;i++){
    const dx=i/10,cs=Math.cos(start.yaw),sn=Math.sin(start.yaw)
    const f={...start,x:start.x+cs*dx,y:start.y-sn*dx,steer:clamp(start.steer,-p.lock,p.lock)}
    const run=roll(track,f,wet,p)
    for(const frame of run)for(const h of frame.hits)if(h.height===null)h.tipGap=tipGap(h,cast,track.route[0])
    const losses=[0,1,2,3].map(w=>run.filter(t=>t.hits[w].height===null).length)
    frames.push({dx,losses,hits:124-losses.reduce((a,b)=>a+b),run,steer:f.steer})
  }
  const clean=i=>frames[i]?.hits===124
  frames.forEach((f,i)=>f.state=!clean(i)?'miss':clean(i-1)&&clean(i+1)?'full':'edge')
  return {frames,clean:frames.filter(f=>f.hits===124).length}
}

// Project near the last sample, including the previous segment. Never jump
// ahead to another branch of a hairpin on a Euclidean nearest-point match.
function project(route,x,y,prior){
  let s=prior.s,index=prior.index,best=Infinity
  for(let i=Math.max(0,index-4);i<Math.min(route.length-1,prior.index+5);i++){
    const a=route[i],b=route[i+1],u=b[0]-a[0],v=b[1]-a[1]
    const t=clamp(((x-a[0])*u+(y-a[1])*v)/Math.max(1e-10,u*u+v*v),0,1)
    const d=(x-a[0]-u*t)**2+(y-a[1]-v*t)**2,at=a[3]+t*(b[3]-a[3])
    if(d<best&&Math.abs(at-prior.s)<5){best=d;s=at;index=i}
  }
  return {s,index,distance:Math.sqrt(best)}
}

// Free rigid body, no teleporting to the pilot poses. The controller applies
// wheel forces only. A 3x3 underbody grid diagnoses penetration on Trimesh,
// where the raycast wheels, not a box/triangle contact response, support us.
export function drive({track,wet=false,limit=30},p){
  const {route,length,triangles}=track,origin=route[0]
  if(length<p.wheelbase+.9)throw Error('Die Straße ist für diesen Radstand zu kurz.')
  const world=collisionWorld(triangles,origin),cast=rayIndex(triangles)
  const first=routeAt(route,.4),front=routeAt(route,.4+p.wheelbase)
  const heading=Math.atan2(front[0]-first[0],front[1]-first[1])
  const centre=first.slice(0,3).map((a,i)=>(a+front[i])/2-origin[i])
  const body=new Body({mass:p.mass,position:new Vec3(centre[0]+Math.sin(heading)*p.cg,
    centre[1]+Math.cos(heading)*p.cg,centre[2]+p.rideHeight)})
  body.addShape(new Box(new Vec3(p.width/2,p.length/2,p.height/2)),new Vec3(0,-p.cg,0))
  body.quaternion.setFromAxisAngle(new Vec3(0,0,1),-heading)
  const car=new RaycastVehicle({chassisBody:body,indexRightAxis:0,indexForwardAxis:1,indexUpAxis:2})
  for(let i=0;i<4;i++)car.addWheel({
    chassisConnectionPointLocal:new Vec3((i%2?1:-1)*p.trackWidth/2,(i<2?1:-1)*p.wheelbase/2-p.cg,0),
    directionLocal:new Vec3(0,0,-1),axleLocal:new Vec3(-1,0,0),radius:p.radius,
    suspensionRestLength:p.restLength,maxSuspensionTravel:p.travel,suspensionStiffness:p.stiffness,
    dampingCompression:p.compression,dampingRelaxation:p.relaxation,frictionSlip:wet?1.5:2.5
  })
  car.addToWorld(world)
  const history=[],losses=[0,0,0,0],events=[]
  const floor=[]
  for(const u of [-1,0,1])for(const v of [-1,0,1])floor.push(new Vec3(u*p.width/2,v*p.length/2-p.cg,-p.height/2))
  const centrePoint=new Vec3(0,-p.cg,0),forward=new Vec3(0,1,0)
  let current={s:p.wheelbase/2+.4,index:0},steer=0,progress=0,last=0,minGap=null,reason='Zeitgrenze'
  let lost=0,checks=0,worst=0
  const stopAt=length-p.wheelbase/2-.4,maxTicks=Math.min(360*hz,Math.ceil(hz*(length/2+12)))
  for(let tick=0;tick<=maxTicks;tick++){
    const point=body.pointToWorldFrame(centrePoint),dir=body.vectorToWorldFrame(forward)
    const x=point.x+origin[0],y=point.y+origin[1],z=point.z+origin[2],speed=dir.dot(body.velocity)
    current=project(route,x,y,current)
    const {s,distance}=current
    const rearX=x-dir.x*p.wheelbase/2,rearY=y-dir.y*p.wheelbase/2
    const look=Math.max(3,Math.max(0,speed)*.48+2.55)
    const aim=s-p.wheelbase/2+look
    const tangent=frame(route,Math.min(aim,length))
    const dx=tangent.p[0]+tangent.ux*Math.max(0,aim-length)-rearX
    const dy=tangent.p[1]+tangent.uy*Math.max(0,aim-length)-rearY
    const demand=Math.atan2(2*p.wheelbase*(dir.y*dx-dir.x*dy),Math.max(.01,dx*dx+dy*dy))
    steer+=clamp(clamp(demand,-p.lock*rad,p.lock*rad)-steer,-1.7/hz,1.7/hz)
    const setpoint=Math.min(limit/3.6,track.speedAt(s+3)*(wet?.68:.84))
    const force=clamp(p.mass*((setpoint-speed)*2.6+clamp(9.81*tangent.grade,-2,2)),-7500,4200)
    for(let i=0;i<4;i++){
      if(i<2)car.setSteeringValue(-steer,i)
      car.applyEngineForce(Math.max(0,force)/4,i)
      car.setBrake(Math.max(0,-force)/4/hz,i)
    }
    let gap=null,lowest=null
    for(let i=0;i<floor.length;i++){
      const a=body.pointToWorldFrame(floor[i]),b=cast(a.x+origin[0],a.y+origin[1])
      if(b!==null&&(gap===null||a.z+origin[2]-b<gap)){gap=a.z+origin[2]-b;lowest=i}
    }
    if(gap!==null)minGap=Math.min(minGap??Infinity,gap)
    const sample={x:point.x,y:point.y,z:point.z,yaw:Math.atan2(dir.x,dir.y),s,kmh:speed*3.6,
      steer:steer/rad,time:tick/hz,gap,lowest}
    // preStep computes contacts at the pose stored above, before integration.
    world.step(1/hz)
    const hits=car.wheelInfos.map((w,i)=>{
      const a=w.chassisConnectionPointWorld,e=a.vadd(w.directionWorld.scale(w.radius+w.suspensionRestLength))
      const hit=w.raycastResult
      if(!hit.hasHit)losses[i]++
      const sample={x:a.x,y:a.y,top:a.z,endX:e.x,endY:e.y,bottom:e.z,
        height:hit.hasHit?hit.hitPointWorld.z:null,spring:w.suspensionLength}
      if(!hit.hasHit)sample.tipGap=tipGap(sample,cast,origin)
      return sample
    })
    checks+=4
    const mask=hits.reduce((m,h,i)=>m|(h.height===null?1<<i:0),0)|(gap!==null&&gap<=0?16:0)
    if(mask&15)lost++
    const change=(events.at(-1)?.mask??0)!==mask
    if(change)events.push({mask,tick,s})
    worst=Math.max(worst,Math.abs(steer/rad))
    if(progress+.2<s){progress=s;last=tick}
    const stop=distance>track.width/2+1||Math.abs(z-frame(route,s).p[2])>2?'Strecke verlassen':
      tick-last>4*hz?'Stillstand':s>=stopAt?'Ziel':null
    if(tick%4===0||change||stop||tick===maxTicks)history.push({...sample,hits,mask})
    if(stop){reason=stop;break}
  }
  return {history,events,losses,reason,minGap,checks,lost,peakSteer:worst,finished:reason==='Ziel'}
}
