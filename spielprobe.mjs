import {Body, Box, RaycastVehicle, Vec3} from './vendor/cannon-es/cannon-es.mjs'
import {collisionWorld,referenceProfile as p} from './fahrphysik.mjs'
import {listenCannon} from './spielauto.mjs'

// A separate vehicle started from the exported pose alone. No reference
// samples or wheel rays are fed into this scene.
export function demoVehicle(plan){
  const {x,y,z,yaw,speed,steer}=plan.pose
  const body=new Body({mass:p.mass,shape:new Box(new Vec3(p.width/2,p.length/2,p.height/2)),
    position:new Vec3(x,y,z),velocity:new Vec3(Math.sin(yaw)*speed,Math.cos(yaw)*speed,0)})
  body.quaternion.setFromAxisAngle(new Vec3(0,0,1),-yaw)
  const car=new RaycastVehicle({chassisBody:body,indexRightAxis:0,indexForwardAxis:1,indexUpAxis:2})
  for(let i=0;i<4;i++){
    car.addWheel({
      chassisConnectionPointLocal:new Vec3((i%2?1:-1)*p.trackWidth/2,(i<2?1:-1)*p.wheelbase/2,0),
      directionLocal:new Vec3(0,0,-1),axleLocal:new Vec3(-1,0,0),
      radius:p.radius,suspensionRestLength:p.restLength,maxSuspensionTravel:p.travel,
      suspensionStiffness:p.stiffness,dampingCompression:p.compression,dampingRelaxation:p.relaxation,
      frictionSlip:plan.wet?1.5:2.5
    })
    if(i<2)car.setSteeringValue(-steer,i)
  }
  return car
}

export function demoDrive(plan,surface,hz=120){
  if(!Number.isFinite(hz)||hz<30||hz>1000)throw Error('Für die Testszene 30 bis 1000 Hz wählen.')
  if(surface?.schema!=='wuppermap/wheel-surface/1'||surface.usage!=='diagnostic-only'||
     surface.axes!==plan.axes||surface.crs!==plan.crs||surface.units!=='m'||surface.encoding!=='float32'||
     surface.way!==plan.way||surface.variant!==plan.variant||!Array.isArray(surface.origin)||
     surface.origin.length!==3||!surface.origin.every((n,i)=>n===plan.origin[i]))
    throw Error('Prüffläche und Fahrplan passen nicht zusammen.')
  // An explicit [] is useful as a negative control without any roadway.
  const point=xyz=>Array.isArray(xyz)&&xyz.length===3&&xyz.every(n=>Number.isFinite(n)&&Math.fround(n)===n)
  if(!Array.isArray(surface.triangles)||surface.triangles.some(t=>!Array.isArray(t)||t.length!==3||!t.every(point)))
    throw Error('Ungültige Dreiecke in der Prüffläche.')
  const world=collisionWorld(surface.triangles,[0,0,0])
  const car=demoVehicle(plan)
  car.addToWorld(world)
  const recording=listenCannon(plan,car,1,'test')
  try{
    for(let i=0;i<=Math.ceil(hz*.25)&&!recording.done;i++)world.step(1/hz)
    return recording.finish()
  }finally{
    recording.stop()
    car.removeFromWorld(world)
  }
}
