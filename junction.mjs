import {road,major,xy,elevation} from './network.mjs'

// The city pack stores dense node indices. Our public lab ID is one-based,
// never an OSM node ID. Shared indices, not proximity, define a junction.
export function junctions(net){
  const adj=new Map()
  function link(i,j,w){
    if(i===j)return
    if(!adj.has(i))adj.set(i,new Map())
    adj.get(i).set(j,w)
  }
  for(const w of net.roads){
    if(!road(w))continue
    const ids=w[4]
    for(let i=1;i<ids.length;i++){
      link(ids[i-1],ids[i],w);link(ids[i],ids[i-1],w)
    }
  }
  const result=[]
  for(const [i,neighbors] of adj){
    if(neighbors.size<3||neighbors.size>6)continue
    const [x,y]=xy(net,i)
    const arms=[]
    for(const [j,w] of neighbors){
      const [u,v]=xy(net,j)
      const d=Math.hypot(u-x,v-y)
      if(d<.1)continue
      // Draw in metres relative to the junction, north at the top.
      const dx=(u-x)/d,dy=(y-v)/d
      const bearing=(Math.atan2(dx,-dy)*180/Math.PI+360)%360
      arms.push({to:j+1,way:w[2],name:w[0],major:major(w),dx,dy,bearing})
    }
    if(arms.length!==neighbors.size)continue
    arms.sort((a,b)=>a.bearing-b.bearing)
    const names=[...new Set(arms.map(a=>a.name).filter(Boolean))]
    // Exclude forks too narrow for two separate model lanes and stop lines.
    const angle=Math.min(...arms.map((a,k)=>
      (arms[k+1]?.bearing??arms[0].bearing+360)-a.bearing))
    if(angle<30||x<10||x>=23990||y<10||y>=19990)continue
    const radius=Math.max(7,3.8/Math.tan(angle*Math.PI/360)+1.2)
    const z=elevation(net.ground,x,y)
    const score=(names.includes('Westkotter Straße')?100:0)+(names.includes('Bachstraße')?40:0)+
      (arms.length===4?8:0)+arms.filter(a=>a.major).length+names.length
    result.push({node:i+1,name:names.join(' / ')||'Ohne Straßennamen',x,y,z,arms,radius,score,
      source:net.meta.sources.streets})
  }
  return result.sort((a,b)=>b.score-a.score||a.node-b.node)
}

export function planFor(site){
  return {schema:'wuppermap/junction/1',node:site.node,source:site.source,
    exits:site.arms.map(a=>a.to),green:site.arms.map(a=>a.major?16:10),
    amber:3,clear:2,demand:420,
    turns:site.arms.map((_,i)=>site.arms.map((_,j)=>i!==j))}
}

export function readPlan(site,data){
  const p=planFor(site),n=site.arms.length
  const within=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b
  const list=a=>Array.isArray(a)&&a.length===n
  if(data?.schema!==p.schema||data.node!==site.node||data.source!==p.source||
    !list(data.exits)||!p.exits.every((id,i)=>data.exits[i]===id))
    throw Error('Knoten oder Netzversion stimmt nicht überein.')
  if(!within(data.amber,2,5)||!within(data.clear,1,6)||!within(data.demand,0,1800)||data.demand%30||
    !list(data.green)||!data.green.every(v=>within(v,5,45))||
    !list(data.turns)||!data.turns.every((t,i)=>list(t)&&t.every((v,j)=>
      typeof v==='boolean'&&(i!==j||!v))&&t.some(Boolean)))
    throw Error('Ungültige Zeiten oder Abbiegebeziehungen.')
  return {...p,demand:data.demand,amber:data.amber,clear:data.clear,
    green:[...data.green],turns:data.turns.map(t=>[...t])}
}

// Each arm is the real direction from the shared node to its first neighbour.
// The 3.2 m lanes and all signal phases are intentionally schematic.
export function lane(arm,d,side){
  return [arm.dx*d-arm.dy*side,arm.dy*d+arm.dx*side]
}
export function turnPath(site,i,j){
  const incoming=site.arms[i],outgoing=site.arms[j],r=site.radius
  const a=lane(incoming,r,-1.6),b=lane(incoming,r*.32,-1.6)
  const c=lane(outgoing,r*.32,1.6),d=lane(outgoing,r,1.6)
  const points=[]
  let length=0
  for(let k=0;k<=32;k++){
    const t=k/32,u=1-t
    const [x,y]=[0,1].map(m=>a[m]*u**3+3*b[m]*u*u*t+3*c[m]*u*t*t+d[m]*t**3)
    if(k)length+=Math.hypot(x-points[k-1][0],y-points[k-1][1])
    points.push([x,y,length])
  }
  function at(s){
    if(s<=0)return lane(incoming,r-s,-1.6)
    if(s>=length)return lane(outgoing,r+(s-length),1.6)
    let k=1
    while(points[k][2]<s)k++
    const p=points[k-1],q=points[k],t=(s-p[2])/(q[2]-p[2])
    return [p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t]
  }
  return {points,length,at}
}

// Reproducible demand, one green approach at a time. The central conflict
// zone is reserved from front bumper entry until rear bumper departure.
// A red clearance phase extends while the last vehicle is crossing.
export function traffic(site,settings){
  const p=readPlan(site,settings),n=site.arms.length
  const paths=p.turns.map((row,i)=>row.map((yes,j)=>yes?turnPath(site,i,j):null))
  const exits=p.turns.map(row=>row.flatMap((yes,i)=>yes?[i]:[]))
  const cars=[],next=site.arms.map((_,i)=>i*3600/Math.max(1,p.demand))
  const state={cars,paths,arm:0,phase:'green',remaining:p.green[0],time:0,
    waiting:0,served:0,arrived:0,wait:0,active:null}
  const rate=30
  let ticks=0,phaseEnd=rate*p.green[0],remainder=0,totalWait=0
  function phase(name,duration){
    state.phase=name;phaseEnd=ticks+duration*rate
  }
  function step(){
    state.time=++ticks/rate
    if(ticks>=phaseEnd){
      if(state.phase==='green')phase('amber',p.amber)
      else if(state.phase==='amber')phase('clear',p.clear)
      else if(!state.active){
        state.arm=(state.arm+1)%n
        phase('green',p.green[state.arm])
      }
    }
    state.remaining=Math.max(0,(phaseEnd-ticks)/rate)
    const tails=Array(n).fill(0)
    let waiting=0
    for(const car of cars){
      if(!car.entered){
        const free=car.from===state.arm&&state.phase==='green'&&!state.active
        const stop=tails[car.from]||-2.45
        const target=free&&!tails[car.from]?7:Math.min(7,Math.sqrt(Math.max(0,6*(stop-car.s))))
        car.speed=Math.max(0,Math.min(car.speed+2.6/rate,Math.max(target,car.speed-4/rate)))
        car.s+=car.speed/rate
        if(free&&!tails[car.from]&&car.s>=-2.3){
          car.entered=true;state.active=car
        }else{
          if((!free||tails[car.from])&&car.s>=stop){car.s=stop;car.speed=0}
          tails[car.from]=car.s-5.8
          if(car.speed<.5){car.delay+=1/rate;waiting++}
        }
      }else{
        car.speed=Math.min(7,car.speed+2.6/rate)
        car.s+=car.speed/rate
        if(state.active===car&&car.s>car.path.length+2.5){
          state.active=null
          state.served++
          totalWait+=car.delay
          state.wait=totalWait/state.served
        }
      }
    }
    for(let k=cars.length-1;k>=0;k--)if(cars[k].s>cars[k].path.length+60)cars.splice(k,1)
    if(p.demand)for(let i=0;i<n;i++)if(state.time>=next[i]){
      const id=++state.arrived,choices=exits[i]
      const to=choices[Math.floor((id*.61803398875%1)*choices.length)]
      const s=Math.min(-30,tails[i])
      cars.push({id,from:i,to,path:paths[i][to],s,speed:s< -30?0:6,entered:false,delay:0})
      next[i]+=3600*n/p.demand*(.77+.46*(id*.41421356%1))
    }
    state.waiting=waiting
  }
  state.advance=seconds=>{
    if(!Number.isFinite(seconds)||seconds<0||seconds>3600)throw RangeError('Ungültige Simulationszeit')
    remainder+=seconds*rate
    while(remainder>=1-1e-8){step();remainder--}
  }
  return state
}
