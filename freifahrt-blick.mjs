import {viewFor} from './trial-view.mjs'
import {orbit} from './fahrwelt-core.mjs'
import {corners} from './freifahrt-physik.mjs'

// A line of sight can pass through a house when the car reverses into a wall.
// Check intersections against footprints and raise the view over the car.
export function obscured(city,car,[u,v,z]){
  const {x,y}=car,dx=u-x,dy=v-y
  if(Math.hypot(dx,dy)<.01)return false
  for(const h of city.near(x,y,Math.hypot(dx,dy)).buildings){
    const ring=h.ring
    for(let i=0;i<ring.length;i++){
      const [a,b]=ring[i],[c,d]=ring[(i+1)%ring.length]
      const cross=dx*(d-b)-dy*(c-a)
      if(!cross)continue
      const t=((a-x)*(d-b)-(b-y)*(c-a))/cross
      const s=((a-x)*dy-(b-y)*dx)/cross
      if(t<0||t>1||s<0||s>1)continue
      const top=city.ground(x+dx*t,y+dy*t)+.84+h.height
      if(top>=car.z+1.55+(z-car.z-1.55)*t)return true
    }
  }
  return false
}

export function sight(city,car,w,h,mode,pan){
  if(mode===3)return viewFor(null,car,w,h,false,car.yaw,{
    range:-.82,rise:1.39+car.pitch*.82,pitch:.115-car.pitch*.7
  })
  const narrow=w/h<1.04,pace=Math.abs(car.v)/36
  const chase={
    range:(narrow?9:8.1)+pace*1.28,
    rise:(narrow?3.25:2.96)+pace*.5,
    pitch:(narrow?.156:.148)-car.pitch*.16
  }
  const view=mode===2?orbit(car,w,h,pan):mode===1?viewFor(null,car,w,h,true,car.yaw)
    :viewFor(null,car,w,h,false,pan.followYaw??car.yaw,chase)
  if(!obscured(city,car,view.eye))return view
  const raised={...pan,angle:mode===2?pan.angle:0,range:mode===1?32:15}
  for(const pitch of [.93,1.3,Math.PI/2]){
    if(mode===1&&pitch<1.3)continue
    const next=orbit(car,w,h,{...raised,pitch})
    if(!obscured(city,car,next.eye))return next
  }
  return view
}

export function outlines(ctx,city,car,view,hit){
  const area=city.near(car.x,car.y,32)
  function project([x,y],z){
    return view.project([x,y,city.ground(x,y)+.84+z])
  }
  function line(points,colour,z,loop=true){
    ctx.beginPath()
    for(let i=0;i<points.length-(loop?0:1);i++){
      const a=project(points[i],z),b=project(points[(i+1)%points.length],z)
      if(a&&b){ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1])}
    }
    ctx.lineWidth=4;ctx.strokeStyle='#091824a0';ctx.stroke()
    ctx.lineWidth=2;ctx.strokeStyle=colour;ctx.stroke()
  }
  for(const h of area.buildings)line(h.ring,hit?.kind==='building'&&hit.id===h.id?'#ff5252':'#ffb96a',.6)
  for(const r of area.rails)line([r.a,r.b],hit?.kind==='rail'&&hit.id===r.id?'#ff5252':'#ffeb69',.7,false)
  line(corners(car),'#50ffe2',.1)
  if(hit){
    const p=project([hit.x,hit.y],.55)
    if(p){ctx.beginPath();ctx.arc(p[0],p[1],7,0,Math.PI*2);ctx.fillStyle='#ff5252';ctx.fill();ctx.strokeStyle='#fff';ctx.stroke()}
  }
}
