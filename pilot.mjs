import {road,sample,lineFor,length} from './network.mjs'
import {course,frame,wheels} from './trial.mjs'
import {routeAt} from './scene.mjs'
import {credit} from './draft.mjs'

const clamp=(v,lo,hi)=>Math.max(lo,Math.min(v,hi))
const round=v=>+v.toFixed(4)
const dt=.05,base=2.64,steerLimit=33*Math.PI/180
const angle=a=>Math.atan2(Math.sin(a),Math.cos(a))
export const pilotLabels={OUT:'Fahrbahn verlassen',MISS:'Radkontakt fehlt',STEP:'Höhenabweichung',
  STEER:'Lenkgrenze',GRIP:'Haftgrenze',STOP:'Ziel verfehlt'}

// Restrict projection to nearby stations. Parallel streets and the far end of
// a closed loop must not become shortcuts for the controller.
function project(route,x,y,prior){
  let best=Infinity,at=prior.s,index=prior.index
  for(let i=Math.max(0,prior.index-6);i<Math.min(route.length-1,prior.index+7);i++){
    const a=route[i],b=route[i+1],u=b[0]-a[0],v=b[1]-a[1]
    const t=clamp(((x-a[0])*u+(y-a[1])*v)/(u*u+v*v),0,1)
    const s=a[3]+t*(b[3]-a[3])
    if(Math.abs(s-prior.s)>6)continue
    const d=(x-a[0]-u*t)**2+(y-a[1]-v*t)**2
    if(d<best){best=d;at=s;index=i}
  }
  const f=frame(route,at)
  return {s:at,index,...f,offset:(x-f.p[0])*f.uy-(y-f.p[1])*f.ux}
}

// Pure pursuit at the rear axle, rate-limited bicycle steering and bounded grip.
// The car evolves freely in XY. Use the projection for steering and reference
// stations only. A smoothed road normal cannot reconstruct the driven centre.
export function pilot(track,{wet=false,limit=50,onMiss,onTick}={}){
  const {route,length,width}=track
  if(length<4)throw Error('Für den Testfahrer mindestens 4 m wählen.')
  if(!Number.isFinite(limit)||limit<10||limit>100)throw Error('Tempo zwischen 10 und 100 km/h wählen.')
  // Nominal axle clearance on a straight. Check all referenced wheels on the finish tick.
  const [x0,y0]=routeAt(route,.4)
  const [a,b]=routeAt(route,base+.4)
  let yaw=Math.atan2(a-x0,b-y0),x=x0,y=y0,v=0,steer=0
  let rear=project(route,x,y,{s:0,index:0}),center=rear
  let speed=0,lastMove=0,progress=0,peak=0,travel=0,checks=0,badTicks=0,finished=false
  const samples=[],events=[],active=new Map(),end=frame(route,length)
  const grip=wet?4:6.5,braking=wet?4.5:6.5
  const maxTicks=Math.ceil((length/2+12)/dt)
  let tick=0
  for(;tick<=maxTicks;tick++){
    const time=round(tick*dt),sin=Math.sin(yaw),cos=Math.cos(yaw)
    const body={x:x+base*sin/2,y:y+base*cos/2,yaw}
    center=project(route,body.x,body.y,center)
    const car={s:center.s,offset:center.offset,angle:angle(yaw-center.yaw)}
    const hits=track.contact(car,body,onMiss,!!onTick)
    checks+=hits.filter(h=>h.reference!==null).length
    const missing=hits.map((h,i)=>h.code?wheels[i]:null).filter(Boolean)
    if(missing.length)badTicks++
    const ahead=clamp(3.2+.45*v,3.2,12),targetS=rear.s+ahead
    const [tx,ty]=routeAt(route,Math.min(length,targetS))
    const dx=tx-x+end.ux*Math.max(0,targetS-length),dy=ty-y+end.uy*Math.max(0,targetS-length)
    const demand=Math.atan2(2*base*(cos*dx-sin*dy),Math.max(.01,dx*dx+dy*dy))
    // Use the same curvature and braking envelope as the driving scene.
    const desired=Math.min(limit/3.6,track.speedAt(center.s+3)*(wet?.72:.90))
    const force=clamp((desired-v)*2,-braking,3.4),brake=Math.max(0,-force)
    const acceleration=force-clamp(center.grade*9.81,-2,2)-.005*v*v
    const request=v*v*Math.tan(steer)/base
    const flags=new Set(hits.map(h=>h.code).filter(Boolean))
    if(Math.abs(demand)>steerLimit)flags.add('STEER')
    if(Math.abs(request)>grip+.001)flags.add('GRIP')
    peak=Math.max(peak,Math.abs(center.offset))
    speed=Math.max(speed,v)
    if(center.s>progress+.25){progress=center.s;lastMove=tick}
    finished=center.s>=length-base/2-.4&&Math.abs(center.offset)<width/2
    const stop=!finished&&(Math.abs(center.offset)>width/2+2||tick-lastMove>60||tick===maxTicks)
    if(stop)flags.add('STOP')
    let changed=false
    for(const code of active.keys())if(!flags.has(code)){active.delete(code);changed=true}
    for(const code of flags){
      if(!active.has(code)){
        const event={code,s:round(center.s),time,kmh:round(v*3.6),wheels:[]}
        events.push(event);active.set(code,event);changed=true
      }
      const event=active.get(code)
      event.until=time;event.endS=round(center.s)
      hits.forEach((h,i)=>{if(h.code===code&&!event.wheels.includes(wheels[i]))event.wheels.push(wheels[i])})
    }
    if(tick%2===0||changed||finished||stop)samples.push([time,center.s,body.x,body.y,
      yaw,v*3.6,desired*3.6,steer*180/Math.PI,center.offset,brake,missing.length].map(round))
    // The compact public samples skip ticks and round poses. A wheel replay
    // needs the four actual probes, including the final tick, before moving.
    onTick?.({time,s:center.s,...body,kmh:v*3.6,steer:steer*180/Math.PI,brake,hits,codes:[...flags]})
    if(finished||stop)break
    steer+=clamp(clamp(demand,-steerLimit,steerLimit)-steer,-1.7*dt,1.7*dt)
    const k=clamp(Math.tan(steer)/base,-grip/Math.max(.1,v*v),grip/Math.max(.1,v*v))
    const next=Math.max(0,v+acceleration*dt)
    const ds=(v+next)*dt/2/Math.hypot(1,center.grade)
    x+=ds*Math.sin(yaw+k*ds/2);y+=ds*Math.cos(yaw+k*ds/2)
    travel+=ds;yaw=angle(yaw+k*ds);v=next
    rear=project(route,x,y,rear)
  }
  const status=!finished||badTicks?'fail':events.length?'warn':'pass'
  return {schema:'wuppermap/pilot/1',credit,status,finished,wet,limit,width,gap:track.missing,
    metres:round(length),travel:round(travel),elapsed:round(tick*dt),topKmh:round(speed*3.6),
    maxOffset:round(peak),checks,faultSeconds:round(badTicks*dt),events,
    columns:['seconds','station_m','east_m','north_m','yaw_rad','kmh','target_kmh','steer_deg','right_m','brake_m_s2','affected_wheels'],
    origin:[360000,5668000],crs:'EPSG:25832',samples}
}

export function pilotWay(net,way,{segment=false,gap=false,...options}={}){
  const w=net.roads.find(w=>w[2]===way&&road(w))
  if(!w)throw Error('Straße im Datensatz nicht gefunden.')
  const track=course(sample(net,segment?w[4]:lineFor(net,w)),6,gap)
  return {track,run:{...pilot(track,options),way,name:w[0]||'OSM '+way,segment}}
}

// Each part gets a fresh start. This is intentionally not a drive across the seam.
export function pilotComparison(item,{wet=false,limit=50}={}){
  const drive=({analysis,draft},part)=>({
    ...pilot(course(analysis.route,draft.width),{wet,limit}),
    name:item.name,way:item.row.way,segment:!item.reference,part
  })
  const original=drive(item.whole,0)
  const parts=item.proposal?.parts.map((p,i)=>drive(p,i+1))??[]
  const finishAll=parts.length>0&&parts.every(r=>r.finished)
  const cleanAll=finishAll&&parts.every(r=>r.status==='pass')
  return {original,parts,finishAll,cleanAll}
}

// One original OSM segment per name. Prefer long routes. Tie break by way ID.
export function pilotWays(net){
  const best=new Map()
  for(const w of net.roads){
    if(!road(w)||!w[0])continue
    const item={way:w[2],name:w[0],metres:length(net,w[4])},other=best.get(item.name)
    if(item.metres<40)continue
    if(!other||item.metres>other.metres||item.metres===other.metres&&item.way<other.way)best.set(item.name,item)
  }
  return [...best.values()].sort((a,b)=>b.metres-a.metres||a.way-b.way)
}

export function pilotBatch(net,count=400,options={}){
  const ways=pilotWays(net)
  if(!Number.isSafeInteger(count)||count<=0||count>ways.length)throw Error('Anzahl 1–'+ways.length+' wählen.')
  const summary={ways:count,metres:0,travel:0,checks:0,pass:0,warn:0,fail:0,finished:0,codes:{}}
  const rows=ways.slice(0,count).map(({way,name})=>{
    const {run:r}=pilotWay(net,way,{...options,segment:true})
    summary[r.status]++
    if(r.finished)summary.finished++
    for(const k of ['metres','travel','checks'])summary[k]+=r[k]
    const codes=[...new Set(r.events.map(e=>e.code))]
    for(const code of codes)summary.codes[code]=(summary.codes[code]||0)+1
    return {way,name,metres:r.metres,status:r.status,finished:r.finished,checks:r.checks,codes}
  })
  for(const k of ['metres','travel'])summary[k]=round(summary[k])
  return {schema:'wuppermap/pilot-batch/1',credit,wet:options.wet??false,limit:options.limit??50,segment:true,summary,rows}
}
