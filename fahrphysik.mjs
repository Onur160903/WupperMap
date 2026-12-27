import {Body, Box, RaycastVehicle, Trimesh, Vec3, World} from './vendor/cannon-es/cannon-es.mjs'
import {recordDrive, frameNear} from './radlauf.mjs'
import {prepareStreet} from './radstrecken.mjs'
import {wheels} from './trial.mjs'

// Right, forward, up are +X, +Y, +Z. Subtract the origin before creating
// the float32 collision mesh, not after. Keep indices inside signed int16.
export function collisionWorld(triangles, origin) {
  const world = new World({gravity:new Vec3(0,0,-9.81)})
  for (let i=0;i<triangles.length;i+=10000) {
    const xyz=[]
    for (const face of triangles.slice(i,i+10000))
      for (const p of face) xyz.push(p[0]-origin[0],p[1]-origin[1],p[2]-origin[2])
    const shape=new Trimesh(xyz, Array.from({length:xyz.length/3},(_,j)=>j))
    world.addBody(new Body({mass:0,shape}))
  }
  return world
}

// Keep initial XY, heading and speed from the recorded frame. Subsequent
// positions are solved by Cannon with free suspension and a fixed steering angle.
export function roll(track, f, wet=false) {
  const origin=track.route[0]
  const refs=f.hits.map(h=>h.reference).filter(Number.isFinite)
  if(!refs.length) throw Error('Kein Messpunkt auf diesem Abschnitt.')
  const z=refs.reduce((a,b)=>a+b)/refs.length
  const world=collisionWorld(track.triangles,origin)
  const chassisBody=new Body({
    mass:1200, shape:new Box(new Vec3(.86,1.93,.19)),
    position:new Vec3(f.x-origin[0],f.y-origin[1],z+.57-origin[2]),
    velocity:new Vec3(Math.sin(f.yaw)*f.kmh/3.6,Math.cos(f.yaw)*f.kmh/3.6,0)
  })
  chassisBody.quaternion.setFromAxisAngle(new Vec3(0,0,1),-f.yaw)
  const car=new RaycastVehicle({chassisBody,indexRightAxis:0,indexForwardAxis:1,indexUpAxis:2})
  for(let i=0;i<4;i++){
    car.addWheel({
      chassisConnectionPointLocal:new Vec3(i%2?.8:-.8,i<2?1.32:-1.32,0),
      directionLocal:new Vec3(0,0,-1), axleLocal:new Vec3(-1,0,0),
      radius:.32,suspensionRestLength:.45,maxSuspensionTravel:.4,
      suspensionStiffness:32,dampingCompression:4.4,dampingRelaxation:3.2,
      frictionSlip:wet?1.5:2.5
    })
    if(i<2) car.setSteeringValue(-f.steer*Math.PI/180,i)
  }
  car.addToWorld(world)
  const samples=[]
  for(let i=0;i<31;i++){
    // Vehicle contacts are resolved by the preStep callback before integration.
    const {x,y,z}=chassisBody.position
    const forward=chassisBody.vectorToWorldFrame(new Vec3(0,1,0))
    world.step(1/120)
    samples.push({x,y,z,yaw:Math.atan2(forward.x,forward.y),time:i/120,hits:car.wheelInfos.map(w=>{
      const p=w.chassisConnectionPointWorld
      const hit=w.raycastResult
      const end=p.vadd(w.directionWorld.scale(w.radius+w.suspensionRestLength))
      return {x:p.x,y:p.y,top:p.z,endX:end.x,endY:end.y,bottom:end.z,
        height:hit.hasHit?hit.hitPointWorld.z:null}
    })})
  }
  return samples
}

export function comparison(net,{way=35111852,v,limit=30,wet=false,same=false}={}){
  if(![30,50,70].includes(limit)||typeof wet!=='boolean')throw Error('Tempo oder Wetter ungültig.')
  const {before,options}=prepareStreet(net,way)
  const choices=[...options,...[7,8,5].map(width=>({...before,width,key:'width'+width,
    label:'Breitenversuch · '+width+' m'}))]
  const after=v?choices.find(p=>p.key===v):choices[0]
  if(!after)throw Error('Diese Variante fehlt für den gewählten Weg.')
  const drives=[before,after].map(o=>recordDrive(o.route,{...o,limit,wet}))
  const a=drives[0], first=a.first>=0?a.first:Math.floor(a.frames.length/2)
  const pair=[a.frames[first],drives[1].frames[frameNear(drives[1],a.frames[first].s)]]
  const offset=Math.hypot(pair[0].x-pair[1].x,pair[0].y-pair[1].y)
  if(same)pair[1]=pair[0]
  const focus=pair[0].hits.findIndex(h=>h.code)
  const runs=drives.map((d,i)=>roll(d.track,pair[i],wet))
  const plans=runs.map((r,i)=>{
    const origin=drives[i].track.route[0]
    return {schema:'wuppermap/wheels/1',way,variant:i?after.key:'original',limit,wet,start:same?'fixed':'driver',
      origin:[360000+origin[0],5668000+origin[1],origin[2]],
      station:pair[i].s,axes:'east,north,up',probes:r.flatMap((f,t)=>f.hits.map((h,j)=>({
        tick:t,wheel:wheels[j],x:h.x,y:h.y,top:h.top,endX:h.endX,endY:h.endY,bottom:h.bottom
      })))}
  })
  return {drives,pair,runs,plans,after,offset,focus:focus<0?1:focus}
}
