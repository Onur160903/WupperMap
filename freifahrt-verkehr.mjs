// Synthetic road users on the same OSM centre lines as the free drive.
// The pack has neither lane directions nor signal plans. All routing, right
// of way and traffic lights here are simulation rules, not survey data.
import {blocked} from './freifahrt-physik.mjs'
export {trafficMesh} from './freifahrt-verkehr-modelle.mjs'

const dt=1/90, halfWidth=.94, halfLength=2.16, stop=5.8
const clamp=(v,l,h)=>Math.max(l,Math.min(v,h))
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const angle=a=>Math.atan2(Math.sin(a),Math.cos(a))
const mix=(a,b,t)=>a+(b-a)*t
const unit=n=>((Math.imul(n^(n>>>16),0x45d9f3b)>>>0)%10007)/10007

// Keep the shareable start on the centre line. Shift only the driving
// pose and do not accumulate offsets on a recovery or repeated call.
export function trafficStart(city,p){
  const {x,y,yaw,road}=p
  const original={x,y,yaw,road}
  if(!road||road.width<6)return original
  const c=Math.cos(yaw),s=Math.sin(yaw)
  const current=(x-road.a[0])*c-(y-road.a[1])*s
  const shift=Math.min(1.8,road.width/4)-current
  if(Math.abs(shift)<.001)return original
  const u=x+c*shift,v=y-s*shift,hit=city.locate(u,v)
  if(!hit?.onRoad||hit.road.way!==road.way||blocked(city,u,v,yaw))return original
  return {x:u,y:v,yaw,road}
}

// A player's swept collision uses the identical oriented box that keeps the
// AI out of the player. Keep dynamic bodies out of the city's permanent grid.
function body({x,y,yaw,id}){
  const u=Math.sin(yaw),v=Math.cos(yaw)
  const corner=(w,l)=>[x+w*v+l*u,y-w*u+l*v]
  return {id,kind:'traffic',ring:[corner(-halfWidth,halfLength),corner(halfWidth,halfLength),
    corner(halfWidth,-halfLength),corner(-halfWidth,-halfLength)]}
}

export function trafficWorld(city,state){
  if(!state?.vehicles.length)return city
  return {...city,near(x,y,r){
    const scene=city.near(x,y,r)
    for(const a of state.vehicles){
      if(Math.abs(x-a.x)<=r+2.4&&Math.abs(y-a.y)<=r+2.4)scene.buildings.push(body(a))
    }
    return scene
  }}
}

// Four separating axes, with a small buffer on the AI side. The player
// has different overhangs, so allow the longer overhang at both ends.
function touches(a,b,player=false){
  const x=b.x-a.x,y=b.y-a.y
  if(x*x+y*y>27)return false
  const w=player?1.05:halfWidth,l=player?2.43:halfLength
  const c=Math.abs(Math.cos(a.yaw-b.yaw)),s=Math.abs(Math.sin(a.yaw-b.yaw))
  function overlaps(yaw,width,length){
    const u=Math.sin(yaw),v=Math.cos(yaw)
    return Math.abs(x*v-y*u)<width+.025&&Math.abs(x*u+y*v)<length+.025
  }
  return overlaps(a.yaw,halfWidth+w*c+l*s,halfLength+w*s+l*c)&&
    overlaps(b.yaw,w+halfWidth*c+halfLength*s,l+halfWidth*s+halfLength*c)
}

function lane(edge,d,r=edge.road.width/4){
  const {a,u,v,yaw}=edge
  return {x:a[0]+u*d+v*r,y:a[1]+v*d-u*r,yaw}
}

function graph(city,car){
  const nodes=new Map(),edges=[],lights=[]
  for(const road of city.near(car.x,car.y,365).roads){
    if(road.width<6)continue
    for(const reverse of [false,true]){
      const {from,to,a,b,yaw,length}=road
      const start=reverse?to:from,heading=reverse?yaw+Math.PI:yaw
      const e={road,start,end:reverse?from:to,a:reverse?b:a,length,yaw:heading,
        u:Math.sin(heading),v:Math.cos(heading),key:road.id*2+Number(reverse)}
      edges.push(e)
      if(!nodes.has(start))nodes.set(start,[])
      nodes.get(start).push(e)
    }
  }
  for(const [id,arms] of nodes){
    if(arms.length<3||arms.filter(a=>a.road.major).length<2)continue
    const axis=arms.filter(a=>a.road.major).sort((a,b)=>a.key-b.key)[0]
    if(arms.some(a=>a.length<stop+.3))continue
    // Separate the main through pair from the crossing arms. Reject forks
    // without a crossing axis, where two identical greens would be ambiguous.
    const groups=arms.map(a=>Math.abs(axis.u*a.u+axis.v*a.v)>.78?0:1)
    if(!groups.includes(1))continue
    const layout=[]
    for(const [i,a] of arms.entries()){
      const width=a.road.width/2
      // On an acute fork, move the mast back along the pavement. If a
      // whole set of heads cannot be placed, use priority rules instead.
      const post=[-.43,.55,1.4,2.4].map(d=>lane(a,stop+d,-width-.46)).find(p=>{
        if(city.locate(p.x,p.y)?.onRoad||layout.some(l=>distance(l.post,p)<1)||
          lights.some(l=>Math.abs(l.post.x-p.x)<1&&distance(l.post,p)<1))return false
        const area=city.near(p.x,p.y,.23)
        return !area.buildings.length&&!area.rails.length
      })
      if(!post)break
      layout.push({...lane(a,stop,-width/2),id,group:groups[i],width,post,yaw:angle(a.yaw+Math.PI)})
    }
    if(layout.length===arms.length){
      for(const [i,a] of arms.entries())a.light=layout[i]
      lights.push(...layout)
    }
  }
  return {nodes,edges,lights}
}

// Two seconds of amber followed by an all-red interval before releasing
// the other arm. Phase offsets are deterministic across neighbourhood loads.
function signalColor(light,tick){
  const t=(tick/90+light.id%3)%24
  if(light.group===0)return t<8||t>=20?'red':t<18?'green':'amber'
  return t<4||t>=22?'green':t<6?'amber':'red'
}

// Add lane centres with a tangent-continuous cubic between approach and
// departure. Accumulated metres, not sample indices, advance the vehicle.
function route(graph,edge,start,seed){
  const points=[],moves=[]
  let total=0
  function add(p){
    if(points.length){
      const d=distance(points.at(-1),p)
      if(d<1e-5)return
      total+=d
    }
    points.push({...p,s:total})
  }
  add(lane(edge,start))
  for(let n=0;n<65&&total<460;n++){
    const arms=graph.nodes.get(edge.end)||[]
    const options=arms.filter(e=>e.end!==edge.start&&Math.abs(angle(e.yaw-edge.yaw))<2.32)
      .sort((a,b)=>Math.abs(angle(a.yaw-edge.yaw))-Math.abs(angle(b.yaw-edge.yaw)))
    if(!options.length){
      add(lane(edge,Math.max(start,edge.length-3)))
      break
    }
    const turnSeed=unit(seed*413+edge.end*73+n)
    const next=options[turnSeed<.56?0:Math.floor((turnSeed-.56)/.44*(options.length-1))+1]||options[0]
    const turn=angle(next.yaw-edge.yaw)
    const trim=Math.abs(turn)>.43?6.6:3.3
    const before=Math.min(trim,edge.length-start,edge.length*.72)
    const after=Math.min(trim,next.length*.5)
    const a=lane(edge,edge.length-before),b=lane(next,after)
    add(a)
    const from=total
    const h=distance(a,b)*.39
    for(let i=1;i<=10;i++){
      const t=i/10,u=1-t
      const coord=(axis,f,g)=>a[axis]*u*u*u+3*(a[axis]+h*f)*t*u*u+
        3*(b[axis]-h*g)*t*t*u+b[axis]*t*t*t
      const x=coord('x',edge.u,next.u),y=coord('y',edge.v,next.v)
      const prev=points.at(-1)
      add({x,y,yaw:i===10?b.yaw:Math.atan2(x-prev.x,y-prev.y)})
    }
    if(arms.length>=3||Math.abs(turn)>.43){
      const light=arms.find(a=>a.end===edge.start)?.light
      moves.push({id:edge.end,major:edge.road.major,light,turn,junction:arms.length>=3,
        line:from+before-stop-halfLength,exit:total+Math.max(3,8-after)})
    }
    edge=next
    start=after
  }
  const path={points,moves,total}
  // Some OSM bends contain segments shorter than a wheelbase. Orient the
  // body by its two axles instead of swinging it around each tiny chord.
  for(const p of points){
    const front=sample(path,p.s+1.31),rear=sample(path,p.s-1.31)
    if(distance(front,rear)>1)p.yaw=Math.atan2(front.x-rear.x,front.y-rear.y)
  }
  // Integrate braking distance backwards along the route. Radius limits
  // lateral acceleration to 4 m/s² and keeps tight corners below 1.4 rad/s.
  points.at(-1).speed2=0
  for(let i=points.length-2;i>=0;i--){
    const p=points[i],q=points[i+1],ds=q.s-p.s
    const radius=ds/Math.max(.00001,Math.abs(angle(q.yaw-p.yaw)))
    const cap=Math.min(144,4*radius,(1.4*radius)**2)
    q.speed2=Math.min(q.speed2,cap)
    p.speed2=Math.min(cap,q.speed2+6*ds)
  }
  return path
}

function sample(path,s){
  const {points}=path
  let lo=0,hi=points.length-1
  while(lo+1<hi){
    const mid=(lo+hi)>>1
    if(points[mid].s<=s)lo=mid
    else hi=mid
  }
  const a=points[lo],b=points[hi],t=clamp((s-a.s)/(b.s-a.s),0,1)
  return {x:mix(a.x,b.x,t),y:mix(a.y,b.y,t),yaw:a.yaw+angle(b.yaw-a.yaw)*t,
    speed2:mix(a.speed2??0,b.speed2??0,t)}
}

// One reservation per junction. Once the front bumper crosses the line,
// the lock lasts through the entire turn, even after a light changes.
function priority(agents,tick){
  const grants=new Map()
  for(const a of agents){
    const m=a.path.moves.find(m=>m.junction&&a.s<m.exit)
    a.move=m
    if(!m)continue
    const gap=m.line-a.s
    if(gap>25)continue
    if(gap>=0&&m.light&&signalColor(m.light,tick)!=='green')continue
    const eta=gap/Math.max(3,a.v)
    const score=gap<0?-100:eta+(m.major?0:2)+(m.turn<-.65?1:0)
    if(!grants.has(m.id)||score<grants.get(m.id).score)grants.set(m.id,{a,score})
  }
  return grants
}

function drive(a,agents,parked,car,city,grants,tick){
  const {path,s,v,move}=a
  let target=Math.min(a.limit,Math.sqrt(a.pose.speed2)),gap=path.total-s,reason='curve',indicator=0
  if(gap<25)reason='end'
  if(move){
    const d=move.line-s
    if(d<18&&Math.abs(move.turn)>.55)indicator=Math.sign(move.turn)
    if(d>=0&&d<=25&&grants.get(move.id)?.a!==a&&d<gap){
      gap=d
      reason=move.light&&signalColor(move.light,tick)!=='green'?'signal':'yield'
    }
  }
  const bend=path.moves.find(m=>m.exit>s&&Math.abs(m.turn)>.43)
  if(bend)target=Math.min(target,Math.sqrt(4.5**2+5*Math.max(0,bend.line-s)))
  // Follow actual lane curvature, not a ray along the current heading.
  // A parked car just outside a bend or a waiting car on the opposite
  // approach must not block an otherwise clear turn.
  const u=Math.sin(a.pose.yaw),w=Math.cos(a.pose.yaw)
  function follow(b,velocity,player){
    const x=b.x-a.pose.x,y=b.y-a.pose.y
    const ahead=u*x+w*y
    if(ahead<=0||ahead>32)return
    const r=Math.hypot(x,y)
    if(r>32)return
    let impact
    for(let d=Math.max(0,r-5.3);d<=r+4;d+=.8){
      const pose=sample(path,s+d)
      if(touches(pose,b,player)){impact=d;break}
    }
    if(impact===undefined)return
    const c=Math.cos(b.yaw-a.pose.yaw)
    const clearance=impact-1.82
    const speed=Math.max(0,c*velocity)
    const allowed=Math.max(0,clearance+speed*speed/7)
    if(allowed<gap){gap=allowed;reason=player?'player':'vehicle'}
    if(speed>1)target=Math.min(target,Math.max(0,speed+(clearance-v*1.1)*.52))
  }
  follow(car,car.v||0,true)
  for(const b of agents)if(b!==a)follow(b.pose,b.v,false)
  for(const b of parked)follow(b,0,false)
  target=Math.min(target,Math.sqrt(6.8*Math.max(0,gap-.18)))
  let speed=Math.min(v+clamp(target-v,-6*dt,2.25*dt),Math.max(0,gap-.04)/dt)
  const next=sample(path,s+speed*dt)
  if(speed>0&&(touches(next,car,true)||agents.some(b=>a!==b&&touches(next,b.pose))||
    parked.some(b=>touches(next,b))||blocked(city,next.x,next.y,next.yaw))){
    reason='obstacle'
    speed=0
  }
  if(speed>0){a.s+=speed*dt;a.pose=next}
  a.brake=speed<.08&&speed<=v||speed<v-.01
  a.reason=a.brake?reason:null
  a.wait=speed<.1&&reason!=='signal'?(a.wait||0)+1:0
  a.indicator=indicator
  a.v=speed
}

function sensor(lights,car){
  let nearest=null
  for(const l of lights){
    if(Math.cos(l.yaw-car.yaw)<.75)continue
    const dx=l.x-car.x,dy=l.y-car.y,u=Math.sin(l.yaw),v=Math.cos(l.yaw)
    const distance=u*dx+v*dy-2.314
    if(distance<0||distance>80||Math.abs(v*dx-u*dy)>l.width+.7)continue
    if(!nearest||nearest.distance>distance)nearest={distance,color:l.color,id:l.id}
  }
  return nearest
}

function pavement(city,edge,from,length,parked,lights){
  for(let d=0;d<=length;d+=1.5){
    const p=lane(edge,from+d,edge.road.width/2+.63)
    const nearby=city.locate(p.x,p.y)
    if(nearby?.road!==edge.road||nearby.onRoad||blocked(city,p.x,p.y,p.yaw)||
      parked.some(b=>distance(b,p)<3)||lights.some(l=>distance(l.post,p)<1.1))return false
  }
  return true
}

function walk({edge,from,length,id},tick){
  const t=(tick/90*(1.12+unit(id)*.42)+id)%(length*2)
  const p=lane(edge,from+Math.min(t,2*length-t),edge.road.width/2+.63)
  if(t>length)p.yaw+=Math.PI
  return {...p,id,stride:Math.sin(t*4.3)}
}

export function createTraffic(city,eco=false){
  let net,agents,parked,walks,origin,tick,serial
  const count=eco?7:13,range=eco?145:190
  function populate(car,initial){
    net=graph(city,car)
    origin={x:car.x,y:car.y}
    const candidates=[]
    for(const e of net.edges){
      if(e.length<14)continue
      const n=Math.ceil(e.length/47)
      for(let j=0;j<n;j++){
        const key=e.key*101+j,d=(j+.5)*e.length/n
        const p=lane(e,d),r=distance(car,p)
        if(r>range||r<(initial?14:85))continue
        const ahead=(p.x-car.x)*Math.sin(car.yaw)+(p.y-car.y)*Math.cos(car.yaw)
        const score=initial?r-.42*ahead+unit(key)*11:r+unit(key+serial*23)*80
        candidates.push({e,d,p,key,score})
      }
    }
    candidates.sort((a,b)=>a.score-b.score)
    for(const {e,d,p,key} of candidates){
      if(agents.length>=count)break
      if(agents.some(a=>distance(p,a.pose)<18)||parked.some(a=>touches(a,p))||
        blocked(city,p.x,p.y,p.yaw))continue
      const path=route(net,e,d,key+serial)
      if(path.total<38||path.moves.some(m=>m.line<3&&m.junction))continue
      const limit=(e.road.major?10.2:7.3)+unit(key)*1.8
      agents.push({id:++serial,path,pose:path.points[0],s:0,v:Math.min(limit,Math.sqrt(path.points[0].speed2),
        Math.sqrt(5*Math.max(1,path.moves[0]?.line??24))),
        limit,style:key%7,brake:false,reason:null,indicator:0})
    }
    for(const {e,d,key} of candidates){
      if(parked.length>=count*.62)break
      if(e.length<20||unit(key)<.31)continue
      const p=lane(e,d,e.road.width/2+.56)
      if(distance(p,car)<14||city.locate(p.x,p.y)?.onRoad||blocked(city,p.x,p.y,p.yaw)||
        parked.some(b=>distance(b,p)<10)||agents.some(a=>touches(a.pose,p))||
        net.lights.some(l=>distance(l.post,p)<3)||
        walks.some(w=>w.edge.key===e.key))continue
      parked.push({...p,id:++serial,style:(key+2)%7,parked:true,v:0,brake:false,indicator:0})
    }
    for(const {e,d,key} of candidates){
      if(walks.length>=(eco?3:6))break
      const length=Math.floor(Math.min(18,e.length-10)/1.5)*1.5,from=d-length/2
      if(length<6||walks.some(w=>w.edge.key===e.key)||!pavement(city,e,from,length,parked,net.lights))continue
      walks.push({id:key,edge:e,from,length})
    }
  }

  // Snapshots contain plain values only. Previous replay frames cannot be
  // changed by a subsequent physics tick or a neighbourhood rebuild.
  function snapshot(car){
    const lights=net.lights.filter(l=>distance(l,car)<range)
      .map(l=>({...l,color:signalColor(l,tick)}))
    const vehicles=agents.map(a=>({x:a.pose.x,y:a.pose.y,yaw:a.pose.yaw,id:a.id,v:a.v,brake:a.brake,reason:a.reason,
      indicator:a.indicator,style:a.style,parked:false,s:a.s,near:distance(a.pose,car)<45}))
      .concat(parked.map(a=>({...a,near:distance(a,car)<45})))
    car.traffic={vehicles,lights,signal:sensor(lights,car),walkers:walks.map(w=>walk(w,tick)),tick}
    return car.traffic
  }

  function reset(car){
    tick=serial=0
    agents=[];parked=[];walks=[]
    populate(car,true)
    return snapshot(car)
  }

  function step(car){
    if(!origin)return reset(car)
    tick++
    if(distance(origin,car)>35||tick%270===0){
      agents=agents.filter(a=>{
        const r=distance(a.pose,car)
        return r<range+32&&(r<95||!(a.wait>90*12))
      })
      parked=parked.filter(a=>distance(a,car)<range+32)
      walks=walks.filter(a=>distance(walk(a,tick),car)<range+32)
      if(distance(origin,car)>35||agents.length<count)populate(car,false)
    }
    const grants=priority(agents,tick)
    for(const a of agents)drive(a,agents,parked,car,city,grants,tick)
    return snapshot(car)
  }
  return {reset,step}
}
