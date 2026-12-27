import {clean,connect,xy} from './network.mjs'
import {blocked} from './freifahrt-physik.mjs'

const length=([x,y],[u,v])=>Math.hypot(u-x,v-y)
const clamp=(t,min,max)=>Math.max(min,Math.min(max,t))
const point=p=>[p.x,p.y]
export const streetName=road=>road.name||'Weg '+road.way
export function catalogue(city){
  // A street can span many OSM ways. Use its longest section for text search.
  const byName=new Map()
  for(const [way,roads] of city.ways){
    const name=roads[0].name
    if(!name)continue
    const metres=roads.reduce((sum,r)=>sum+r.length,0)
    if(!byName.has(name)||metres>byName.get(name).metres)
      byName.set(name,{name,way,metres,key:clean(name)})
  }
  return [...byName.values()].sort((a,b)=>a.name.localeCompare(b.name,'de'))
}
export function lookup(index,query){
  const key=clean(query)
  return index.filter(s=>s.key.includes(key)).sort((a,b)=>a.key.indexOf(key)-b.key.indexOf(key)||a.name.length-b.name.length).slice(0,20)
}
export function project([x,y],a,b){
  const dx=b[0]-a[0],dy=b[1]-a[1]
  const t=clamp(((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1),0,1)
  const u=a[0]+t*dx,v=a[1]+t*dy
  return {x:u,y:v,distance:Math.hypot(x-u,y-v),t}
}
export function startOn(city,way,near,heading){
  const roads=city.ways.get(way)
  if(!roads?.length)return null
  const sorted=roads.map(road=>({road,p:near&&project(near,road.a,road.b)}))
  sorted.sort((a,b)=>near?a.p.distance-b.p.distance:b.road.length-a.road.length)
  for(const {road,p} of sorted){
    const {a,b,yaw}=road
    const angle=heading!==undefined&&Math.cos(heading-yaw)<0?yaw+Math.PI:yaw
    const edge=Math.min(.5,2.4/road.length)
    for(const t of [p?clamp(p.t,edge,1-edge):.5,.25,.75,.1,.9]){
      const x=a[0]+(b[0]-a[0])*t,y=a[1]+(b[1]-a[1])*t
      if(!blocked(city,x,y,angle))return {x,y,yaw:angle,road}
    }
  }
  return null
}
// Start in Barmen, facing the left exit towards Wuppermannstraße.
export const home=city=>startOn(city,477154690,[14645,14080],0)
export function pickRoad(city,x,y,radius){
  const options=city.near(x,y,radius).roads.map(road=>({road,...project([x,y],road.a,road.b)}))
    .filter(p=>p.distance<=radius).sort((a,b)=>a.distance-b.distance)
  const tried=new Set()
  for(const {road} of options){
    if(tried.has(road.way))continue
    tried.add(road.way)
    const p=startOn(city,road.way,[x,y])
    if(p&&length([x,y],point(p))<=radius+3)return p
  }
  return null
}
export function firstPose(city,query){
  const custom=query.has('way'),combined=custom&&query.has('from')
  const way=Number(query.get(combined?'from':'way'))
  // Match network.resolve for two-point atlas links. Only shift the
  // start if the actual midpoint is blocked by a footprint or barrier.
  const atNode=id=>{
    const ids=city.net.roads.find(w=>w[2]===id)?.[4]
    if(!ids)return null
    const node=ids[Math.floor(ids.length/2)]
    const [x,y]=xy(city.net,node)
    const roads=city.ways.get(id)||[]
    const road=roads.find(s=>s.from===node)||roads.find(s=>s.to===node)
    if(road&&!blocked(city,x,y,road.yaw))return {x,y,yaw:road.yaw,road}
    return startOn(city,id,[x,y])
  }
  const start=combined?atNode(way):custom?startOn(city,way):home(city)
  const dest=combined&&start?atNode(Number(query.get('way'))):null
  return {start:start||home(city),dest,invalid:!start||combined&&!dest}
}

// Keep the scenario in the URL fragment. Include only the selected road
// poses and weather, never the driving history or the current car position.
export function scenario(start,dest,weather){
  const encode=({x,y,yaw,road})=>[road.way,road.id,x,y,Number(Math.cos(yaw-road.yaw)<0)].join(',')
  return '#start='+encode(start)+(dest?'&ziel='+encode(dest):'')+'&wetter='+weather
}
export function readScenario(city,hash){
  const params=new URLSearchParams(hash.slice(1))
  const decode=key=>{
    const value=params.get(key)
    if(!value||value.length>100)return null
    const fields=value.split(',')
    if(fields.length!==5||fields.some(v=>!v||!Number.isFinite(Number(v))))return null
    const [way,id,x,y,reverse]=fields.map(Number)
    const road=city.ways.get(way)?.find(s=>s.id===id)
    if(!road||![0,1].includes(reverse)||!city.inside(x,y))return null
    const yaw=road.yaw+reverse*Math.PI
    if(project([x,y],road.a,road.b).distance>.0001||blocked(city,x,y,yaw))return null
    return {x,y,yaw,road}
  }
  const start=decode('start'),dest=decode('ziel'),weather=params.get('wetter')
  if(!start||params.has('ziel')&&!dest||!['0','1','2','3'].includes(weather))
    return {start:home(city),dest:null,invalid:true,weather:'3'}
  return {start,dest,invalid:false,weather}
}

// A route is only a suggestion on the undirected OSM test graph. Never
// change the car's pose or steering. Crossing lines are not graph junctions.
const closerNode=(p,r)=>length(p,r.a)<length(p,r.b)?r.from:r.to
export function routeTo(city,car,dest){
  const loc=city.locate(car.x,car.y)
  if(!loc)return null
  const start=[loc.x,loc.y],end=point(dest),{road}=loc
  const path=[]
  if(road.id!==dest.road.id){
    const ids=connect(city.net,closerNode(start,road),closerNode(end,dest.road))
    if(!ids.length)return null
    // Do not suggest a U-turn when the first or last edge is a partial one.
    if(ids.length>1&&[road.from,road.to].includes(ids[1]))ids.shift()
    if(ids.length>1&&[dest.road.from,dest.road.to].includes(ids.at(-2)))ids.pop()
    for(const id of ids)path.push(xy(city.net,id))
  }
  const points=[start]
  for(const p of [...path,end])if(length(points.at(-1),p)>.01)points.push(p)
  const legs=[]
  let total=0
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],d=length(a,b)
    legs.push({a,b,d,s:total,yaw:Math.atan2(b[0]-a[0],b[1]-a[1])})
    total+=d
  }
  return {points,legs,total,dest}
}
export function guidance(plan,car){
  const direct=length(point(plan.dest),point(car))
  let best=Infinity,index=0,station=0
  for(const [i,leg] of plan.legs.entries()){
    const p=project(point(car),leg.a,leg.b)
    if(p.distance<best){best=p.distance;index=i;station=leg.s+leg.d*p.t}
  }
  const distance=plan.total-station
  if(direct<5&&distance<5)return {message:'Ziel erreicht',distance:0,arrived:true}
  if(best>18)return {message:'Abseits der Route',distance:direct,off:true}
  const current=plan.legs[index]
  if(Math.cos(current.yaw-car.yaw)<-.4)return {message:'Umdrehen',distance}
  for(let i=index+1;i<plan.legs.length;i++){
    const turn=plan.legs[i],ahead=turn.s-station
    if(ahead>150)break
    const diff=turn.yaw-plan.legs[i-1].yaw
    if(Math.cos(diff)<.69&&ahead>1){
      return {message:(Math.sin(diff)>0?'Rechts':'Links')+' in '+Math.round(ahead)+' m',distance}
    }
  }
  return {message:'Geradeaus',distance}
}

export function approach(city,car){
  const origin=city.locate(car.x,car.y)
  if(!origin?.onRoad)return null
  const {road}=origin
  const ahead=city.near(car.x,car.y,130).roads
  const junctions=new Map()
  for(const r of ahead)for(const id of [r.from,r.to]){
    if(!junctions.has(id))junctions.set(id,[])
    junctions.get(id).push(r)
  }
  const seen=new Set()
  let r=road,heading=car.yaw,distance=0
  while(r&&distance<120&&!seen.has(r)){
    seen.add(r)
    const forward=Math.cos(heading-r.yaw)>=0
    const end=forward?r.b:r.a,id=forward?r.to:r.from
    distance+=r===road?length([origin.x,origin.y],end):r.length
    heading=forward?r.yaw:r.yaw+Math.PI
    const next=(junctions.get(id)||[]).filter(n=>n!==r)
    const exit=next.find(n=>n.name&&n.name!==road.name)
    if(next.length>=2&&exit&&distance<=120){
      const rel=exit.yaw+(exit.from===id?0:Math.PI)-heading
      return {name:exit.name,distance,side:Math.sin(rel)>0?'rechts':'links'}
    }
    r=next.find(n=>n.name===road.name)
  }
  return null
}
