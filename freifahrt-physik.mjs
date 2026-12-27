// East / north in metres, yaw clockwise from north. One input sample per tick.
// The vehicle has no route parameter. Only the tyres' grip uses the street map.
import {updateWheels,tyreBudget,radius} from './freifahrt-federung.mjs'
const dt=1/90, axle=2.64
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b))
const approach=(a,b,d)=>a+clamp(b-a,-d,d)

// Enclose motorsport.mjs at full steering lock. The outside front tyre
// reaches .80 + .127*cos(.34) + .353*sin(.34) m from the centreline.
// The front lamps and rear diffuser extend beyond the bumpers.
const width=1.038, front=2.314, rear=2.420, railRadius=.08
const reach=Math.hypot(rear,width)
const skin=.0002

function contains(ring,x,y){
  let inside=false
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const [a,b]=ring[i],[u,v]=ring[j]
    if((b>y)!==(v>y)&&x<a+(u-a)*(y-b)/(v-b))inside=!inside
  }
  return inside
}

// Swept separating axes. A wall intersects the moving rectangle only during
// the overlap of its time intervals on both car axes and the wall normal.
// Work edge by edge to preserve recesses in concave building outlines.
function cast(scene,x,y,yaw,dx=0,dy=0,padding=0){
  const c=Math.cos(yaw),s=Math.sin(yaw)
  let first=null
  function edge([ax,ay],[bx,by],kind,id,r){
    const a=ax-x,b=ay-y,u=bx-x,v=by-y
    const limit=reach+r+padding
    if(Math.min(a,u)>limit+Math.max(0,dx)||Math.max(a,u)<-limit+Math.min(0,dx)||
      Math.min(b,v)>limit+Math.max(0,dy)||Math.max(b,v)<-limit+Math.min(0,dy))return
    const len=Math.hypot(u-a,v-b)
    const wx=len?(b-v)/len:0,wy=len?(u-a)/len:0
    let enter=0,leave=first?.time??1,nx=0,ny=0
    function axis(i,j,right,forward){
      const p=a*i+b*j,q=u*i+v*j,speed=dx*i+dy*j
      const span=width*Math.abs(right)+padding+(len?r*Math.abs(i*wx+j*wy):r)
      const lo=Math.min(p,q)-span-Math.max(front*forward,-rear*forward)
      const hi=Math.max(p,q)+span+Math.max(-front*forward,rear*forward)
      if(Math.abs(speed)<1e-12)return lo<=0&&hi>=0
      const t0=(speed>0?lo:hi)/speed,t1=(speed>0?hi:lo)/speed
      if(t0>enter){
        enter=t0
        nx=-Math.sign(speed)*i
        ny=-Math.sign(speed)*j
      }
      leave=Math.min(leave,t1)
      return enter<=leave
    }
    if(!axis(c,-s,1,0)||!axis(s,c,0,1))return
    if(len&&!axis(wx,wy,c*wx-s*wy,s*wx+c*wy))return
    if(!len&&r){
      // Round rail cap. At a car corner the two slab tests give a square
      // bound. Sweep that corner against the actual disk to find first touch.
      const x0=a-enter*dx,y0=b-enter*dy
      const side=c*x0-s*y0,tip=s*x0+c*y0
      if(Math.abs(side)>width&&(tip>front||tip<-rear)){
        const w=Math.sign(side)*width,l=tip>front?front:-rear
        const u0=c*w+s*l-a,v0=-s*w+c*l-b,radius=r+padding
        const gap=u0*u0+v0*v0-radius*radius
        if(gap>0){
          const speed2=dx*dx+dy*dy,dot=u0*dx+v0*dy
          const disc=dot*dot-speed2*gap
          if(dot>=0||disc<0)return
          enter=(-dot-Math.sqrt(disc))/speed2
          if(enter>leave)return
          nx=(u0+enter*dx)/radius
          ny=(v0+enter*dy)/radius
        }
      }
    }
    // Rotation probes have no translation to define an entry normal.
    // Use the wall normal so the marker follows the corner that swung out.
    if(padding&&len){
      const direction=-Math.sign(wx*a+wy*b)
      nx=wx*direction
      ny=wy*direction
    }
    // Report the closest point on the edge to the car's support point.
    const right=c*nx-s*ny,forward=s*nx+c*ny
    const w=Math.abs(right)<1e-8?0:-Math.sign(right)*width
    const l=Math.abs(forward)<1e-8?0:forward>0?-rear:front
    const px=enter*dx+c*w+s*l,py=enter*dy-s*w+c*l
    const f=len?clamp(((px-a)*(u-a)+(py-b)*(v-b))/(len*len),0,1):0
    first={kind,id,time:enter,nx,ny,x:ax+f*(u-a),y:ay+f*(v-b)}
  }
  for(const {ring,id,kind} of scene.buildings){
    for(let i=0,j=ring.length-1;i<ring.length;j=i++)edge(ring[j],ring[i],kind||'building',id,0)
  }
  for(const {a,b,id} of scene.rails){
    edge(a,b,'rail',id,railRadius)
    edge(a,a,'rail',id,railRadius)
    edge(b,b,'rail',id,railRadius)
  }
  return first
}

// Clockwise from front left, also used to draw the debug footprint.
export function corners({x,y,yaw}){
  const s=Math.sin(yaw),c=Math.cos(yaw)
  const at=(w,l)=>[x+c*w+s*l,y-s*w+c*l]
  return [at(-width,front),at(width,front),at(width,-rear),at(-width,-rear)]
}

function outside(world,x,y,yaw){
  for(const [px,py] of corners({x,y,yaw})){
    if(!world.inside(px,py))return {kind:'boundary',id:null,x:px,y:py}
  }
  return null
}

export function blocked(world,x,y,yaw){
  if(![x,y,yaw].every(Number.isFinite)||outside(world,x,y,yaw))return true
  const scene=world.near(x,y,reach+railRadius)
  return scene.buildings.some(b=>contains(b.ring,x,y))||!!cast(scene,x,y,yaw)
}

function terrain(car,world){
  const {x,y,yaw}=car
  const u=Math.sin(yaw)*axle/2,v=Math.cos(yaw)*axle/2
  car.z=world.ground(x,y)
  car.grade=(world.ground(x+u,y+v)-world.ground(x-u,y-v))/axle
  car.onRoad=!!world.locate(x,y)?.onRoad
}

export function createCar(x,y,yaw,world){
  if(blocked(world,x,y,yaw))throw new RangeError('Startposition belegt oder außerhalb der Karte')
  const car={x,y,yaw,v:0,steer:0,brake:false,s:0,distance:0,t:0,hit:null,
    gear:1,rpm:850,shiftTime:0,
    ax:0,ay:0,pitch:0,pitchRate:0,roll:0,rollRate:0,settling:false,
    yawRate:0,lateral:0,tyreYaw:0,tyreSide:0,frontSlip:0,rearSlip:0}
  terrain(car,world)
  updateWheels(car,world,axle/2,dt)
  return car
}

// A half-angle rectangle expanded by the maximum travel of any corner
// encloses the rotation. Refine near a wall to allow steering out of contact.
function turn(scene,x,y,yaw,angle,depth=0){
  const mid=yaw+angle/2
  const hit=cast(scene,x,y,mid,0,0,reach*Math.abs(angle)/2)
  if(!hit||depth===9)return hit
  return turn(scene,x,y,yaw,angle/2,depth+1)||turn(scene,x,y,mid,angle/2,depth+1)
}

function move(car,world,dx,dy,angle){
  const distance=Math.hypot(dx,dy)
  const scene=world.near(car.x,car.y,reach+railRadius+distance+.04)
  let impact=null
  // Slide once along the first obstacle. A second wall stops the slide.
  for(let i=0;i<2;i++){
    const hit=cast(scene,car.x,car.y,car.yaw,dx,dy)
    const normal=hit?hit.nx*dx+hit.ny*dy:0
    const f=hit?Math.max(0,hit.time-skin/Math.abs(normal)):1
    const x=car.x+dx*f,y=car.y+dy*f
    const bound=outside(world,x,y,car.yaw)
    if(bound){car.v=0;return bound}
    car.x=x;car.y=y
    const travelled=Math.hypot(dx,dy)*f
    car.s+=Math.sign(car.v)*travelled
    car.distance+=travelled
    if(!hit)break
    impact??=hit
    const fraction=Math.abs(normal)/Math.hypot(dx,dy)
    if(i||fraction>.94||!fraction){car.v=0;break}
    const continuing=car.hit?.kind===hit.kind&&car.hit.id===hit.id
    if(!continuing)car.v*=Math.sqrt(1-fraction*fraction)
    car.v=approach(car.v,0,dt*(1.8+9*fraction))
    dx=(dx-hit.nx*normal)*(1-f)
    dy=(dy-hit.ny*normal)*(1-f)
    if(Math.hypot(dx,dy)<skin)break
  }
  if(angle&&car.v){
    const contact=outside(world,car.x,car.y,car.yaw+angle)||turn(scene,car.x,car.y,car.yaw,angle)
    if(contact)impact??=contact
    else car.yaw+=angle
  }
  return impact
}

// At parking speeds use the axle midpoint of a rolling bicycle. At road
// speeds blend in the four contact forces. Keep a direct component
// for short keyboard taps, including the first tick of an evasive turn.
function cornering(car,{grip,fractions,imbalance},blend,traction,acceleration){
  const v=car.v,arm=axle/2,delta=car.steer*.34
  const tangent=Math.tan(delta),slip=Math.atan(tangent*.5)
  const yaw=v*Math.cos(slip)*tangent/axle,side=v*Math.sin(slip)
  car.yawRate=grip?yaw:0
  car.lateral=grip?side:0
  if(!blend){
    car.tyreYaw=car.yawRate
    car.tyreSide=car.lateral
    car.ay=v*car.yawRate
    return
  }
  // Contact forces per unit mass. The friction circle leaves less capacity
  // for cornering while braking. Each tyre sees its own forward velocity.
  const capacity=10.4*grip*Math.sqrt(1-traction**2)
  function force(i,along,stiffness){
    const limit=capacity*fractions[i]
    if(!limit)return 0
    const speed=v-(i%2?.8:-.8)*car.tyreYaw
    const angle=(i<2?delta:0)-Math.atan2(car.tyreSide+along*car.tyreYaw,speed)
    return limit*Math.tanh(angle*stiffness/limit)
  }
  const front=force(0,arm,30.5)+force(1,arm,30.5)
  const rear=force(2,-arm,36)+force(3,-arm,36)
  // Body-fixed lateral velocity includes the rotating frame term.
  // Bound deep slides for keyboard recovery, even on a wet verge.
  car.tyreSide=clamp(car.tyreSide+dt*(front+rear-v*car.tyreYaw),-.16*v,.16*v)
  const reserve=Math.min(1,capacity/Math.max(.001,Math.abs(v*yaw)))
  // Brake stability assist. A loaded front axle can otherwise keep
  // rotating the car after the player has already released the wheel.
  const assist=Math.max(0,traction-.6)*18*(reserve*yaw-car.tyreYaw)
  const moment=arm*(front-rear)+acceleration*imbalance
  car.tyreYaw=clamp(car.tyreYaw+dt*(moment/1.9+assist),-12/v,12/v)
  const dynamic=.55*blend
  const direct=(1-dynamic)*(1+blend*(reserve-1))
  car.yawRate=direct*yaw+dynamic*car.tyreYaw
  car.lateral=direct*side+dynamic*car.tyreSide
  car.ay=direct*v*yaw+dynamic*(front+rear)
}

// Inertial pitch and roll modes transfer load between the four struts.
function suspension(car){
  const pitch=clamp(car.ax*.0032,-.048,.03),roll=clamp(-car.ay*.0055,-.06,.06)
  car.pitchRate+=dt*(143*(pitch-car.pitch)-14*car.pitchRate)
  car.rollRate+=dt*(105*(roll-car.roll)-13*car.rollRate)
  car.pitch+=dt*car.pitchRate
  car.roll+=dt*car.rollRate
  car.settling=Math.max(Math.abs(car.pitch),Math.abs(car.roll),
    Math.abs(car.pitchRate)/12,Math.abs(car.rollRate)/10)>.0001
  if(!car.settling&&!car.v)car.pitch=car.roll=car.pitchRate=car.rollRate=0
}

// Five-speed automatic. A centre differential follows the mean of both
// axles. Separate up/down thresholds keep a gear engaged on a long climb.
const ratios=[3.4,3.25,2.42,2,1.65,1.36],finalDrive=4.12
function transmission(car,pedal){
  const [fl,fr,rl,rr]=car.wheels
  const rpm=Math.abs((fl.omega+fr.omega)+(rl.omega+rr.omega))*finalDrive*60/(8*Math.PI)
  let gear=car.gear
  car.shiftTime=Math.max(0,car.shiftTime-dt)
  if(car.v<0)gear=-1
  else if(car.v<1)gear=1
  else if(!car.shiftTime){
    while(gear<5&&rpm*ratios[gear]>6200)gear++
    if(gear>1&&rpm*ratios[gear]<(pedal?3400:2700))gear--
  }
  if(gear!==car.gear){
    car.shiftTime=gear>0&&car.gear>0&&car.v>1&&car.t>0 ? .12 : 0
    car.gear=gear
  }
  // Slip the clutch at launch, then follow wheel speed with engine inertia.
  const idle=pedal&&!car.brake?1650:850
  const target=clamp(rpm*ratios[Math.max(0,gear)],idle,6950)
  car.rpm=car.t?approach(car.rpm,target,dt*(car.shiftTime?14000:22000)):target
}

export function stepCar(car,input,world){
  const {gas,brake,left,right,handbrake,wet}=input
  const demand=(gas?1:0)-(brake?1:0)
  // Rolling starts must synchronise the hubs and gearbox before the first
  // contact step, including the vertical component on a sloped road.
  if(!car.t&&car.v){
    car.heaveRate=car.v*car.grade/Math.hypot(1,car.grade)
    car.wheels=car.wheels.map(w=>({...w,omega:car.v/radius,vz:car.heaveRate}))
    transmission(car,demand)
  }
  const k=clamp((car.v-8.5)/6,0,1)
  const budget=tyreBudget(car,wet,k*k*(3-2*k))
  const {grip}=budget
  const braking=demand*car.v<0
  car.brake=!!(handbrake||braking||(gas&&brake))
  const initial=car.v
  const target=car.brake?0:demand>0?(car.onRoad?36:7):demand<0?-7:0
  // Torque-limited launch, then a power-limited engine and aerodynamic drag.
  const clutch=car.shiftTime?1-.32*Math.sin(Math.PI*car.shiftTime/.12):1
  const power=Math.min(5.7*grip,95/Math.max(1,initial))*clutch
  const accel=car.brake?11*grip:Math.abs(car.v)>Math.abs(target)?
    (car.onRoad?1.8:5.7):demand>0?power:3.7*grip
  if(grip)car.v=approach(car.v,target,accel*dt)
  const acceleration=(car.v-initial)/dt
  const traction=grip?Math.min(.94,Math.abs(acceleration)/(11*grip)):0
  if(car.v&&!car.brake){
    const sign=Math.sign(car.v)
    const grade=clamp(car.grade,-.35,.35)
    const drag=.0036*car.v**2-.0022*Math.max(0,car.v**2-15**2)
    // Crawl assist for manoeuvring out of steep verges. Without the reserve
    // a reverse start on a wet uphill slope can remain stuck at exactly zero.
    const slope=grip?sign*9.81*grade:0
    const load=demand===sign?Math.min(slope,accel*.82+Math.abs(initial)*2):slope
    car.v=sign*clamp(Math.abs(car.v)-dt*(drag+load),0,sign>0?36:7)
  }

  // A full keyboard press should be controllable even at speed.
  const maxAngle=Math.min(.34,Math.atan2(9.2*grip*axle,car.v**2))
  const direction=(right?1:0)-(left?1:0)
  car.steer=approach(car.steer,direction*maxAngle/.34,dt*(direction?4:6))
  const t=clamp((car.v-8.5)/6,0,1)
  cornering(car,budget,t*t*(3-2*t),traction,acceleration)
  const travel=car.v*dt/Math.hypot(1,car.grade)
  const slip=car.v?Math.asin(clamp(car.lateral/car.v,-1,1)):0
  const angle=car.yawRate*dt/Math.hypot(1,car.grade)
  const heading=car.yaw+slip+angle/2
  const speed=Math.abs(car.v),beforeYaw=car.yaw
  const hit=travel?move(car,world,travel*Math.sin(heading),travel*Math.cos(heading),angle):null
  car.hit=hit?{kind:hit.kind,id:hit.id,x:hit.x,y:hit.y,speed}:null
  if(hit){
    // Keep steering momentum on a grazing slide, so a car can steer clear.
    if(!car.v||car.yaw===beforeYaw)car.tyreYaw=car.tyreSide=car.yawRate=car.lateral=car.ay=0
    // Let the body dip under a sudden stop without exciting an unbounded
    // spring impulse if a wall removes the entire speed in a single tick.
    if(car.hit.speed>Math.abs(car.v)+.5)car.pitchRate+=clamp((car.v-initial)*.064,-.6,.6)
  }
  car.ax=(car.v-initial)/dt
  suspension(car)
  car.t+=dt
  const previous={height:car.z+car.heave,slope:car.grade+car.bodySlope}
  if(travel)terrain(car,world)
  updateWheels(car,world,axle/2,dt,previous,demand,wet)
  // Signed slip angles at the axle centres in radians. A hanging axle
  // or the low-speed kinematic steering assist has no tyre slip to show.
  const [fl,fr,rl,rr]=car.wheels
  const yawSpeed=car.tyreYaw*axle/2
  car.frontSlip=car.v>8.5&&(fl.grip||fr.grip)
    ? car.steer*.34-Math.atan2(car.tyreSide+yawSpeed,car.v) : 0
  car.rearSlip=car.v>8.5&&(rl.grip||rr.grip)
    ? Math.atan2(yawSpeed-car.tyreSide,car.v) : 0
  transmission(car,demand)
  return car.hit
}
