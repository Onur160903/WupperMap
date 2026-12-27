// Use this in a loaded Cannon scene with matching local axes and origin.
// Only the chosen road collision layers should answer the probes.
import {Vec3,RaycastResult} from './vendor/cannon-es/cannon-es.mjs'
import {measureWheels} from './radmessung.mjs'

export function measureRoad(world, plan, roadMask){
  if(!Number.isInteger(roadMask)||roadMask===0||(roadMask|0)!==roadMask)
    throw Error('Bitte die Kollisionsmaske der Fahrbahn angeben.')
  return measureWheels(plan,(from,to)=>{
    const hit=new RaycastResult()
    const options={skipBackfaces:true,collisionFilterMask:roadMask}
    const found=world.raycastClosest(new Vec3(...from),new Vec3(...to),options,hit)
    return found?hit.hitPointWorld.z:null
  })
}
