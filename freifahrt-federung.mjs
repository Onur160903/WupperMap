// Four independent struts. Positions are FL, FR, RL, RR. z is the bottom
// of the tyre, before the renderer adds its common road elevation offset.
// SI units throughout. These are prototype settings, not measured car data.
const mass=1440,weight=mass*9.81,staticLoad=weight/4,unsprung=42
const stiffness=32000,damping=3150,droop=.105,bump=.125
const halfTrack=.8
export const radius=.353
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))
const sum=([fl,fr,rl,rr])=>(fl+fr)+(rl+rr)

function patch(world,x,y){
  const street=world.locate(x,y)
  const pavement=street?.distance-street?.road?.width/2<=1.25
  const drop=street?.onRoad?0:pavement?.04:.12
  const mu=street?.onRoad?1:pavement?.78:.56
  return {surface:world.ground(x,y)-drop,mu}
}

// Spin follows the local velocity through the hub, including the different
// path lengths in a bend. A tyre in the air keeps its angular momentum.
function spinWheel(car,w,old,side,along,pedal,dt){
  const angle=along>0?car.steer*.34:0
  const forward=Math.sign(car.v)*Math.sqrt(Math.max(0,car.v**2-car.lateral**2))
  const path=(forward-side*car.yawRate)*Math.cos(angle)+
    (car.lateral+along*car.yawRate)*Math.sin(angle)
  const last=old?.omega??0
  const drive=car.brake?-Math.sign(car.v):pedal
  if(w.contact&&w.load){
    // Compliant rolling contact. A lightly loaded tyre slips more under
    // the same torque. Relaxation prevents instantaneous lock on landing.
    const effort=drive*(car.brake?.115:.045)/Math.max(.22,w.load*w.grip/staticLoad)
    const target=(path+Math.abs(path)*effort)/radius
    w.omega=car.v?target+(last-target)*Math.exp(-dt*95):0
  }else if(car.brake){
    w.omega=last-clamp(last,-240*dt,240*dt)
  }else w.omega=clamp(last*(1-dt*.3)+drive*dt*105,-140,140)
  w.spin=(old?.spin??0)+(w.omega+last)*.5*dt
  w.slip=(w.omega*radius-path)/Math.max(1,Math.abs(path),Math.abs(w.omega*radius))
}

// Bottoming out is a unilateral constraint, not a stiffer spring. Resolve
// all four bump stops simultaneously so mirrored bumps have mirrored poses.
// Inelastic stops absorb incoming motion instead of launching the chassis.
function bumpStops(car,wheels,span,height,incline){
  for(let pass=0;pass<6;pass++){
    const bank=halfTrack*(car.bodyLean-car.roll),nose=span*(incline+car.pitch)
    const a=Math.max(0,wheels[0].surface-height-nose+bank-bump)
    const b=Math.max(0,wheels[1].surface-height-nose-bank-bump)
    const c=Math.max(0,wheels[2].surface-height+nose+bank-bump)
    const d=Math.max(0,wheels[3].surface-height+nose-bank-bump)
    const worst=Math.max(a,b,c,d)
    if(!worst)break
    if(pass===5){height+=worst;break}
    height+=((a+b)+(c+d))/4
    car.bodyLean+=((b-a)+(d-c))/(4*halfTrack)
    incline+=((a+b)-(c+d))/(4*span)
    if(!pass){
      car.heaveRate=Math.max(0,car.heaveRate)
      if((b-a+d-c)*car.bodyLeanRate<0)car.bodyLeanRate=0
      if((a+b-c-d)*car.bodySlopeRate<0)car.bodySlopeRate=0
    }
  }
  return {height,incline}
}

// One fixed-step update. Keep absolute vertical velocity for crests and
// landings, but expose a pose relative to the centre sample for rendering.
// Never mutate last tick's wheels: recorder frames share them by reference.
export function updateWheels(car,world,arm,dt,previous,pedal=0,wet=false){
  const s=Math.sin(car.yaw),c=Math.cos(car.yaw)
  const span=arm/Math.hypot(1,car.grade)
  const wheels=[]
  for(let i=0;i<4;i++){
    const right=i%2?halfTrack:-halfTrack,forward=i<2?span:-span
    wheels.push(patch(world,car.x+s*forward+c*right,car.y+c*forward-s*right))
  }
  const [fl,fr,rl,rr]=wheels.map(w=>w.surface)
  const floor=((fl+fr)+(rl+rr))/4
  const lean=((fr-fl)+(rr-rl))/(4*halfTrack)
  const slope=((fl+fr)-(rl+rr))/(4*span)
  if(!previous){
    car.heaveRate=car.bodyLeanRate=car.bodySlopeRate=0
    car.bodyLean=lean
  }
  // The elevation grid can jump by metres at a cutting or overpass. This
  // driving assist bounds separation from the local plane on those jumps,
  // without flattening the road or forcing an airborne wheel into contact.
  const predictedHeight=previous?previous.height+dt*car.heaveRate:floor
  const predictedSlope=previous?previous.slope+dt*car.bodySlopeRate:slope
  const predictedLean=car.bodyLean+dt*car.bodyLeanRate
  if(predictedHeight>floor+.55)car.heaveRate=Math.min(0,car.heaveRate)
  if(Math.abs(predictedSlope-slope)>.22)car.bodySlopeRate=0
  if(Math.abs(predictedLean-lean)>.18)car.bodyLeanRate=0
  car.bodyLean=clamp(predictedLean,lean-.18,lean+.18)
  const {height,incline}=bumpStops(car,wheels,span,
    Math.min(predictedHeight,floor+.55),clamp(predictedSlope,slope-.22,slope+.22))
  car.bodySlope=incline-car.grade
  car.heave=height-car.z

  const reaction=[]
  for(let i=0;i<4;i++){
    const side=i%2?halfTrack:-halfTrack,along=i<2?span:-span
    const old=car.wheels?.[i],w=wheels[i]
    const plane=height+along*incline+side*car.bodyLean
    const hub=plane+along*car.pitch-side*car.roll
    // The ground can push the wheel up, but cannot pull it down across
    // a drop. The extension stop limits the gap to the sprung chassis.
    const push=old?Math.max(0,staticLoad+stiffness*old.travel+old.damper):0
    const free=old?old.z+dt*(old.vz-dt*(9.81+push/unsprung)):w.surface
    w.z=Math.max(w.surface,clamp(free,hub-droop,hub+bump))
    w.contact=w.z===w.surface
    w.vz=old?(w.z-old.z)/dt:0
    if(w.contact)w.vz=clamp(w.vz,-4,4)
    w.travel=clamp(w.z-hub,-droop,bump)
    const rate=old?(w.travel-old.travel)/dt:0
    w.damper=damping*clamp(rate,-1.2,1.2)
    w.load=w.contact?clamp(staticLoad+stiffness*w.travel+w.damper,0,3*staticLoad):0
    w.grip=w.load?w.mu*(wet?.72:1):0
    spinWheel(car,w,old,side,along,pedal,dt)
    // Terrain forces act on the three body modes. Remove inertial load
    // transfer here because pitch and roll already integrate that input.
    w.deflection=w.z-plane
    const motion=old?(w.deflection-old.deflection)/dt:0
    reaction.push(w.contact?clamp(stiffness*w.deflection+damping*clamp(motion,-1.2,1.2),
      -staticLoad,2*staticLoad):-staticLoad)
  }
  const [a,b,d,e]=reaction
  const vertical=sum(reaction)/mass
  const bank=((b-a)+(e-d))/(mass*halfTrack)
  const nose=((a+b)-(d+e))/(mass*span)
  car.heaveRate+=dt*vertical
  car.bodyLeanRate+=dt*bank
  car.bodySlopeRate+=dt*nose
  car.wheels=wheels
  // A parked car can rest on fewer than four tyres. Check actual motion
  // and force balance rather than demanding the least-squares ground plane.
  const moving=Math.max(Math.abs(vertical)/10,Math.abs(bank)/10,Math.abs(nose)/10,
    Math.abs(car.heaveRate),Math.abs(car.bodyLeanRate),Math.abs(car.bodySlopeRate),
    ...wheels.map(w=>Math.abs(w.vz)))
  car.settling ||= moving>.001
}

// Weight the footprints by actual supported load. At manoeuvring speeds
// blend towards centre-based crawl assist over short pavement transitions.
export function tyreBudget(car,wet,blend){
  const wheels=car.wheels
  const total=sum(wheels.map(w=>w.load))
  const scale=wet?.72:1
  const road=sum(wheels.map(w=>w.load*w.mu))/Math.max(total,1)
  const crawl=car.onRoad?1:.56
  const support=Math.min(1,total/weight*(2-blend))
  const grip=scale*support*(crawl+blend*(road-crawl))
  const fractions=wheels.map(w=>w.load*w.mu/Math.max(1,total*road))
  // The portion of the longitudinal force acting off-centre on split
  // surfaces. Ignore roll load transfer alone on uniform asphalt.
  const split=(a,b)=>(a.mu-b.mu)*Math.min(a.load,b.load)
  const imbalance=halfTrack*(split(wheels[0],wheels[1])+split(wheels[2],wheels[3]))/Math.max(1,total*road)
  return {grip,fractions,imbalance}
}
