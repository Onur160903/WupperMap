import {course, simulate} from './trial.mjs'

// Shared OSM nodes on the main line and the named side streets. Side is
// relative to travel towards Märkische Straße. See fahrwelt.test.mjs.
export const exits=[
  [6292211,154744564,-1,'Mühlenweg'],[6292211,241094940,1,'Mühlenweg'],
  [6292295,143522936,-1,'Wuppermannstraße'],[390444563,154867420,-1,'Münzstraße'],
  [390444562,34073651,-1,'Alfredstraße'],[134676348,154867438,-1,'Klingelholl'],
  [304158995,27696311,-1,'Leonhardstraße'],[285517653,42362248,1,'Lentzestraße']
]
export function street(route,gap=false){
  const track=course(route,6,gap)
  track.junctions=exits.map(([node,way,side,name])=>{
    const station=route.find(p=>p[4]===node)?.[3]
    if(!Number.isFinite(station))throw Error('Anschluss fehlt für '+name)
    return {station,side,name,way}
  })
  return track
}

// Stop exactly on the first bad physics step even on a slow GPU.
export function run(track,wet,station=0){
  const sim=simulate(track,wet)
  while(sim.car.s<station&&!sim.done)sim.advance(1/90,{auto:true})
  let left=0
  function move(seconds,input){
    left+=Math.min(.2,seconds)
    while(left>=1/90&&!sim.done){
      const before=sim.events.length
      sim.advance(1/90,input)
      left-=1/90
      if(sim.events.length>before){left=0;return sim.events.at(-1)}
    }
  }
  return {sim,move}
}

export function orbit(car,w,h,pan){
  const {angle,pitch,range,x,y,z}=pan
  const yaw=car.yaw+angle,s=Math.sin(yaw),c=Math.cos(yaw),u=Math.sin(pitch),v=Math.cos(pitch)
  const right=[c,-s,0],up=[s*u,c*u,v],forward=[s*v,c*v,-u]
  const eye=[car.x+x-s*v*range,car.y+y-c*v*range,car.z+1.55+z+range*u]
  const lens=[Math.min(2.42*h/w,2.38),Math.min(2.42,2.38*w/h)]
  function project(p){
    const dot=v=>v.reduce((sum,k,i)=>sum+k*(p[i]-eye[i]),0),d=dot(forward)
    return d<1.51?null:[w*(1+lens[0]*dot(right)/d)/2,h*(1-lens[1]*dot(up)/d)/2,d]
  }
  return {eye,forward,right,up,lens,project}
}
