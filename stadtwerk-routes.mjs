import {road,xy,connect,sample,length} from './network.mjs'
import {credit} from './draft.mjs'
import {pilot} from './pilot.mjs'
import {course,wheels,rayIndex} from './trial.mjs'
import {routeAt} from './scene.mjs'
import {vehicles} from './fahrzeugtest-core.mjs'

const round=v=>+v.toFixed(4)
const origin=[360000,5668000]
const sectionName=w=>w[0]||'OSM '+w[2]
// Stable OSM identifiers rather than dense indices for the ten public runs.
export const pairs=[
  [35111852,10294305],[477145551,5980777],[4991590,8060727],[241095951,26426575],
  [1387856612,5980515],[154867857,6527040],[10596869,1173763353],[5212762,9827903],
  [29332481,10237275],[139513886,26356570]
]
export const matrix=[30,50,70].flatMap(limit=>[false,true].flatMap(wet=>[
  {limit,wet,profile:'reference',offset:0},{limit,wet,profile:({30:'compact',50:'sport',70:'van'})[limit],offset:wet?-.5:.5}
]))
export function networkIndex(net){
  const sections=new Map(),edges=new Map(),nodes=new Map()
  for(const w of net.roads.filter(road)){
    sections.set(w[2],w)
    w[4].forEach((id,i)=>{
      if(!nodes.has(id)||(!nodes.get(id)[0]&&w[0]))nodes.set(id,w)
      if(!i)return
      const prior=w[4][i-1]
      for(const [a,b] of [[prior,id],[id,prior]]){
        if(!edges.has(a))edges.set(a,new Map())
        if(!edges.get(a).has(b))edges.get(a).set(b,w)
      }
    })
  }
  const mid=id=>{
    const w=sections.get(id)
    if(!w)throw Error('Referenzstraße fehlt · '+id)
    return w[4][Math.floor(w[4].length/2)]
  }
  function path(start,end){
    if(!nodes.has(start)||!nodes.has(end)||start===end)throw Error('Zwei verschiedene Straßenpunkte auswählen.')
    const ids=connect(net,start,end)
    if(ids.length<2)throw Error('Keine verbundene Fahrbahn. Anderes Ziel wählen.')
    const metres=length(net,ids)
    if(metres<4||metres>50000)throw Error('Strecke zwischen 4 m und 50 km wählen.')
    const parts=[]
    let cursor=0
    for(let i=1;i<ids.length;i++){
      const w=edges.get(ids[i-1]).get(ids[i])
      if(parts.at(-1)?.way!==w[2])parts.push({s:round(cursor),way:w[2],name:sectionName(w),structure:!!(w[3]&3)})
      cursor+=length(net,[ids[i-1],ids[i]])
    }
    const route=sample(net,ids),track=course(route)
    const points=route.map(p=>p.slice(0,4).map(round))
    return {start,end,ids,track,parts,points,name:parts[0].name+' → '+parts.at(-1).name,
      endpoints:[xy(net,start),xy(net,end)]}
  }
  return {nodes,mid,path}
}

// A virtual jig moves the probes in vehicle coordinates. The steering
// controller, speed/braking model and reference trajectory stay unchanged.
function wheelTrack(track,profile,offset){
  if(profile==='reference'&&!offset)return track
  const p=vehicles[profile],cast=rayIndex(track.triangles)
  return {...track,contact(car,body){
    const c=Math.cos(body.yaw),s=Math.sin(body.yaw),ca=Math.cos(car.angle),sa=Math.sin(car.angle)
    return wheels.map((_,i)=>{
      const ax=offset+(i%2?1:-1)*p.trackWidth/2,ay=(i<2?1:-1)*p.wheelbase/2
      const station=car.s+ay*ca-ax*sa
      const x=body.x+c*ax+s*ay,y=body.y-s*ax+c*ay
      if(station<.01||station>track.length-.01)return {x,y,code:null,hit:null,reference:null}
      const reference=routeAt(track.route,station)[2],hit=cast(x,y)
      const outside=Math.abs(car.offset+ax*ca+ay*sa)>track.width/2
      const code=hit===null?(outside?'OUT':'MISS'):Math.abs(hit-reference)>.35?'STEP':null
      return {x,y,code,hit:hit===null?null:round(hit),reference:round(reference)}
    })
  }}
}
export function drivePath(net,path,options={}){
  const {limit=30,wet=false,profile='reference',offset=0}=options
  if(![30,50,70].includes(limit)||typeof wet!=='boolean'||!Object.hasOwn(vehicles,profile)||
     ![-.5,0,.5].includes(offset))throw Error('Ungültige Testbedingungen.')
  const {start,end,name,parts,points,track,endpoints}=path
  const trace=[],events=[]
  let active=new Set(),first=null,warning=null
  const run=pilot(wheelTrack(track,profile,offset),{limit,wet,onTick({time,s,x,y,yaw,kmh,brake,steer,hits,codes}){
    const misses=hits.map((h,i)=>h.code?wheels[i]:'').filter(Boolean)
    trace.push([time,round(s),round(x),round(y),round(yaw),round(kmh),misses.join(' '),round(brake),round(steer)])
    const now=new Set()
    function add(code,wheel,h){
      const key=code+wheel
      now.add(key)
      if(active.has(key))return
      const part=parts.findLast(p=>p.s<=round(s))
      const event={...part,s:round(s),time,code,wheel,x:round(h?.x??x),y:round(h?.y??y),kmh:round(kmh),tick:trace.length-1}
      if(h)Object.assign(event,{hit:h.hit,reference:h.reference})
      events.push(event)
      if(h||code==='STOP')first??=event
      else warning??=event
    }
    hits.forEach((h,i)=>{if(h.code)add(h.code,wheels[i],h)})
    for(const code of codes)if(['GRIP','STEER','STOP'].includes(code))add(code,null)
    active=now
  }})
  const {status,finished,metres,elapsed,checks,topKmh}=run
  return {schema:'wuppermap/route-test/1',modelOnly:true,credit,source:net.meta.sources.streets,origin,crs:'EPSG:25832',
    model:'pilot/1',surface:'continuous-6m',name,start,end,endpoints,settings:{limit,wet,profile,offset},
    status,finished,metres,elapsed,checks,topKmh,first:first??warning,events,parts,points,
    columns:['seconds','station_m','east_m','north_m','yaw_rad','kmh','affected_wheels','brake_m_s2','steer_deg'],trace}
}
export function matrixRuns(net,path){
  return matrix.map(settings=>{
    const {status,finished,checks,first,metres,elapsed,events}=drivePath(net,path,settings)
    return {settings,status,finished,checks,first,metres,elapsed,events:events.length}
  })
}
export function suite(net,index){
  return pairs.map(([from,to])=>{
    const p=index.path(index.mid(from),index.mid(to))
    const {name,start,end,endpoints,parts}=p
    return {name,start,end,endpoints,from,to,ways:parts.map(p=>p.way),runs:matrixRuns(net,p)}
  })
}
export function compareRoute(old,next){
  if(old?.schema!==next.schema||old.model!==next.model||old.surface!==next.surface||
    JSON.stringify(old.endpoints)!==JSON.stringify(next.endpoints)||
    !Object.keys(next.settings).every(k=>old.settings?.[k]===next.settings[k])||
    !['pass','fail','warn'].includes(old.status)||!Array.isArray(old.events)||old.events.length>10000||
    !Number.isFinite(old.metres)||typeof old.source!=='string')throw Error('Vergleich braucht dieselben Endpunkte und Fahrbedingungen.')
  // Match failures by wheel, code and position, not station. A preceding
  // detour changes all subsequent station numbers on an otherwise equal path.
  const prior=old.events.map(e=>{
    if(!Number.isFinite(e?.x)||!Number.isFinite(e.y)||typeof e.code!=='string')throw Error('Ungültige Ereignisdaten.')
    return e
  })
  const added=[]
  for(const e of next.events){
    const i=prior.findIndex(p=>p.code===e.code&&p.wheel===e.wheel&&Math.hypot(e.x-p.x,e.y-p.y)<=2)
    if(i===-1)added.push(e)
    else prior.splice(i,1)
  }
  return {oldSource:old.source,newSource:next.source,oldStatus:old.status,newStatus:next.status,
    metres:round(next.metres-old.metres),added,absent:prior}
}
