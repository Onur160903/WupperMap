import {borders,faces,intersect} from './surface.mjs'
import {routeAt} from './scene.mjs'

const clamp=(v,a,b)=>Math.max(a,Math.min(v,b))
const round=v=>+v.toFixed(4)
const dt=1/90
export const wheels=['VL','VR','HL','HR']
export const reasons={OUT:'Fahrbahn verlassen',MISS:'Bodenkontakt fehlt',STEP:'Höhe weicht ab',MARK:'Markierung'}
export function timeLabel(t){
  const cs=Math.round(t*100)
  return Math.floor(cs/6000)+':'+(Math.floor(cs/100)%60).toString().padStart(2,'0')+','+String(cs%100).padStart(2,'0')
}

// Metres in the viewer's east/north/up frame. Positive offset is to the right.
export function frame(route,s,spread=2.3){
  const at=d=>routeAt(route,clamp(d,0,route.at(-1)[3]))
  const p=at(s),a=at(s-spread),b=at(s+spread)
  const dx=b[0]-a[0],dy=b[1]-a[1]
  const yaw=Math.atan2(dx,dy)
  const grade=(b[2]-a[2])/Math.max(.01,b[3]-a[3])
  return {p,yaw,grade,ux:Math.sin(yaw),uy:Math.cos(yaw)}
}
export function pose(route,car){
  const {p,yaw,ux,uy,grade}=frame(route,car.s)
  return {x:p[0]+uy*car.offset,y:p[1]-ux*car.offset,z:p[2],yaw:yaw+car.angle,grade}
}

export function rayIndex(triangles){
  const index=new Map(),cell=x=>Math.floor(x/10)
  const key=(a,b)=>a*10000+b
  for(const tri of triangles){
    const xs=tri.map(q=>q[0]),ys=tri.map(q=>q[1])
    for(let i=cell(Math.min(...xs));i<=cell(Math.max(...xs));i++)
      for(let j=cell(Math.min(...ys));j<=cell(Math.max(...ys));j++){
        const id=key(i,j)
        if(!index.has(id))index.set(id,[])
        index.get(id).push(tri)
      }
  }
  return (x,y)=>{
    let best=null
    for(const tri of index.get(key(cell(x),cell(y)))||[]){
      const z=intersect(x,y,tri)
      if(z!==null&&(best===null||z>best))best=z
    }
    return best
  }
}

// A fixed-size car samples a rigid 2.64 m wheelbase, with 1.60 m between wheels.
// The optional fault removes a strip on the right, with independent triangles.
export function course(route,width=6,gap=false,surface=null){
  if(surface&&gap)throw Error('Keine Testlücke auf einem importierten Mesh.')
  if(route.length<2||width<3||width>14||!Number.isFinite(width))throw Error('Ungültige Teststrecke')
  const length=route.at(-1)[3],edges=borders(route,width)
  const gates=[]
  for(let s=100;s<length-15;s+=100)gates.push(s)
  gates.push(length)
  const triangles=surface??[]
  let missing=null
  const gapStart=Math.min(75,length*.42)
  if(!surface)for(let i=1;i<route.length;i++){
    const a=route[i-1],b=route[i],s=(a[3]+b[3])/2
    const cut=gap&&s>=gapStart-2.5&&s<=gapStart+Math.min(length*.24,9)
    const pair=(p,j)=>cut?[edges[j][0],p]:edges[j]
    triangles.push(...faces([a,b],[pair(a,i-1),pair(b,i)]))
    if(cut)missing=[missing?.[0]??a[3],b[3]]
  }
  const cast=rayIndex(triangles)
  // The driving scene is defined in road coordinates. The autonomous pilot
  // supplies its measured world pose directly, without a lossy round trip.
  function contact(car,{x,y,yaw}=pose(route,car),onMiss,withPoints=false){
    const sin=Math.sin(yaw),cos=Math.cos(yaw)
    return wheels.map((_,i)=>{
      const ax=i%2?.8:-.8,ay=i<2?1.32:-1.32
      const step=ay*Math.cos(car.angle)-ax*Math.sin(car.angle)
      const u=x+cos*ax+sin*ay,v=y-sin*ax+cos*ay
      const reading={code:null,hit:null,reference:null}
      if(withPoints){reading.x=u;reading.y=v}
      // Outside the longitudinal extent there is no reference surface.
      if(car.s+step<.01||car.s+step>length-.01)return reading
      const reference=routeAt(route,car.s+step)[2]
      const hit=cast(u,v)
      const outside=Math.abs(car.offset+ax*Math.cos(car.angle)+ay*Math.sin(car.angle))>width/2
      const code=hit===null?(outside?'OUT':'MISS'):Math.abs(hit-reference)>.35?'STEP':null
      if(code==='MISS'&&onMiss)onMiss({wheel:wheels[i],s:round(car.s),x:u,y:v,reference})
      reading.code=code
      reading.hit=hit===null?null:round(hit)
      reading.reference=round(reference)
      return reading
    })
  }
  // Estimate the path curvature in 2 m bins and propagate braking distance backwards.
  const n=Math.ceil(length/2)+1
  const curve=new Float64Array(n),speed=new Float64Array(n),hints=[]
  for(let i=n-1;i>=0;i--){
    const d=Math.min(length,2*i)
    const a=frame(route,Math.max(0,d-4)).yaw,b=frame(route,Math.min(length,d+4)).yaw
    curve[i]=Math.atan2(Math.sin(b-a),Math.cos(b-a))/8
    const v=Math.sqrt(4.5/Math.max(.00001,Math.abs(curve[i])))
    speed[i]=clamp(Math.min(v,i+1<n?Math.sqrt(speed[i+1]**2+4*5.2):30),3,30)
  }
  for(let i=1;i<n-1;i++)if(Math.abs(curve[i])>.015&&Math.abs(curve[i])>=Math.abs(curve[i-1])&&Math.abs(curve[i])>Math.abs(curve[i+1])){
    const last=hints.at(-1)
    if(last&&2*i-last.s<25&&Math.sign(last.curve)===Math.sign(curve[i])){
      if(Math.abs(last.curve)>Math.abs(curve[i]))continue
      hints.pop()
    }
    hints.push({s:i*2,curve:curve[i],limit:Math.round(3.6*speed[i])})
  }
  return {route,width,length,gates,triangles,edges,missing,contact,hints,
    speedAt:s=>speed[clamp(Math.round(s/2),0,n-1)],curveAt:s=>curve[clamp(Math.round(s/2),0,n-1)]}
}

export function simulate(track,wet=false){
  const {length,route,width,contact,gates}=track
  const car={s:0,offset:0,angle:0,v:0,steer:0,t:0,gate:0,brake:false,slip:0}
  const samples=[],events=[],splits=[]
  const active=new Map()
  let remainder=0,tick=0,maxSpeed=0,offTime=0,prevValues=[]
  const record=()=>samples.push([car.t,car.s,car.v,car.offset,car.angle,car.steer,Number(car.brake),car.slip].map(round))
  function mark(code='MARK',points=[]){
    const e={s:round(car.s),time:round(car.t),kmh:round(car.v*3.6),offset:round(car.offset),code,
      wheels:wheels.filter((w,i)=>points[i]?.code===code),measurements:points}
    events.push(e)
    return e
  }
  record()
  function step(input){
    const i=track.curveAt(car.s),adv=track.speedAt(car.s+3)*(wet?.84:1)
    const v=car.v,auto=!!input.auto
    const gas=auto?clamp((adv-v)*2,0,1):Number(!!input.gas)
    const brake=auto?clamp((v-adv)*1.5,0,1):Number(!!input.brake)
    const grade=frame(route,car.s).grade
    const acceleration=(brake?0:gas*6.8)-(wet?7.3:9.8)*brake-.6-.0048*v*v-
      (v>.2||gas?clamp(grade*9.81,-3,3):0)
    car.v=clamp(v+acceleration*dt,0,35)
    car.brake=brake>.08
    const steer=auto?0:clamp(input.steer||0,-1,1)
    car.steer+=(steer-car.steer)*Math.min(1,dt*11)
    // Route-relative steering assist. Holding a direction changes the lateral
    // target. Releasing eases back to centre. Above grip, the car drifts out.
    const grip=wet?5.4:7.6
    const overload=i*v*v-clamp(i*v*v,-grip,grip)
    const target=car.steer*width*.55
    const desire=clamp((target-car.offset)*.24,-.39,.39)
    const yaw=clamp((desire-car.angle)*5,-1.3,1.3)-clamp(overload/Math.max(3,v),-1.6,1.6)
    car.angle=clamp(car.angle+yaw*dt*Math.min(1,v/2),-.53,.53)
    car.slip=clamp(Math.abs(overload)/11,0,1)
    const limit=width/2+1
    car.offset=clamp(car.offset+Math.sin(car.angle)*car.v*dt,-limit,limit)
    if(Math.abs(car.offset)+.8>width/2)car.v*=1-dt*1.35
    car.s=Math.min(length,car.s+car.v*Math.cos(car.angle)*dt/Math.hypot(1,grade))
    tick++
    car.t=tick*dt
    while(car.gate<gates.length&&car.s>=gates[car.gate]){
      splits.push({s:round(gates[car.gate]),time:round(car.t)})
      car.gate++
    }
    maxSpeed=Math.max(maxSpeed,car.v)
    prevValues=contact(car)
    const codes=[...new Set(prevValues.map(p=>p.code).filter(Boolean))]
    for(const code of active.keys())if(!codes.includes(code))active.delete(code)
    for(const code of codes){
      if(!active.has(code))active.set(code,mark(code,prevValues))
      const event=active.get(code)
      event.until=round(car.t)
      event.endS=round(car.s)
      for(const [i,p] of prevValues.entries())if(p.code===code&&!event.wheels.includes(wheels[i]))event.wheels.push(wheels[i])
    }
    if(codes.length)offTime+=dt
    if(tick%9===0||car.s===length)record()
  }
  function advance(seconds,input={}){
    if(!Number.isFinite(seconds)||seconds<0)throw Error('Invalid simulation time')
    remainder+=Math.min(.25,seconds)
    while(remainder>=dt-1e-10&&car.s<length&&tick<90*600){
      step(input);remainder-=dt
    }
  }
  function report(){
    const trace=samples.slice()
    if(trace.at(-1)[0]<round(car.t))trace.push([car.t,car.s,car.v,car.offset,car.angle,car.steer,Number(car.brake),car.slip].map(round))
    return {schema:'wuppermap/drive/1',wet,width,length:round(length),gap:track.missing,
      elapsed:round(car.t),finished:car.s>=length,topKmh:round(maxSpeed*3.6),faultSeconds:round(offTime),
      splits,events,columns:['seconds','metres','m/s','right_m','yaw_rad','steer','brake','slip'],samples:trace}
  }
  return {advance,car,mark,events,samples,splits,report,
    get done(){return car.s>=length||tick>=90*600},get hits(){return prevValues}}
}

export function autoRun(track,wet=false){
  const sim=simulate(track,wet)
  while(!sim.done)sim.advance(.25,{auto:true})
  return sim
}

export function recording(sim,data,name,weather,automatic,assisted=false){
  return {...sim.report(),name,weather,automatic,assisted,origin:data.origin,section:(data.part||0)+1,
    start:data.offset??0,route:data.route.map(p=>p.slice(0,4))}
}

// Only allow a replay on its own course. Imported timelines are read-only and
// cannot set a best time. Recalculate contact during scrubbing, even on imports.
export function openRecording(r,data,wet){
  const {course:road}=data
  const eq=(a,b)=>Array.isArray(a)&&a.length===b.length&&a.every((n,i)=>n===b[i])
  if(r?.schema!=='wuppermap/drive/1'||!eq(r.origin,data.origin)||r.width!==road.width||
    r.start!==(data.offset??0)||r.length!==round(road.length)||!Array.isArray(r.route)||
    r.route.length!==data.route.length||!r.route.every((p,i)=>eq(p,data.route[i].slice(0,4))))
    throw Error('Bitte dieselbe Strecke und denselben Abschnitt öffnen.')
  if(r.wet!==wet||JSON.stringify(r.gap)!==JSON.stringify(road.missing))
    throw Error('Regen und Testlücke müssen zur Aufzeichnung passen.')
  const invalid=()=>{throw Error('Aufzeichnung beschädigt oder unvollständig.')}
  const {samples,events,splits}=r
  if(!Array.isArray(samples)||samples.length<2||samples.length>6002||
    !Array.isArray(events)||events.length>6000||!Array.isArray(splits)||splits.length>road.gates.length||
    ![r.elapsed,r.topKmh,r.faultSeconds].every(Number.isFinite)||r.elapsed<=0||r.elapsed>600||
    r.topKmh<0||r.topKmh>126.01||r.faultSeconds<0||r.faultSeconds>r.elapsed)invalid()
  let t=-1,s=0
  for(const a of samples){
    if(!Array.isArray(a)||a.length!==8||!a.every(Number.isFinite)||a[0]<=t||a[1]<s||
       a[1]>road.length+.001||Math.abs(a[3])>road.width/2+1.01||Math.abs(a[4])>.54||
       a[2]<0||a[2]>35||Math.abs(a[5])>1||![0,1].includes(a[6])||a[7]<0||a[7]>1)invalid()
    t=a[0];s=a[1]
  }
  if(samples[0][0]!==0||t!==r.elapsed)invalid()
  for(const e of events){
    if(!Object.hasOwn(reasons,e?.code)||typeof e.code!=='string'||!Number.isFinite(e.time)||e.time<0||e.time>t||
      !Number.isFinite(e.s)||e.s<0||e.s>road.length+.001||!Array.isArray(e.wheels)||
      e.wheels.length>4||!e.wheels.every(w=>wheels.includes(w)))invalid()
  }
  for(const [i,p] of splits.entries())if(p?.s!==round(road.gates[i])||!Number.isFinite(p.time)||p.time<0||p.time>t)invalid()
  const car=interpolate(samples,t)
  car.gate=splits.length
  return {car,done:true,samples,events,splits,hits:road.contact(car),report:()=>r}
}

export function interpolate(samples,x,byDistance=false){
  const k=byDistance?1:0
  let i=0,j=samples.length-1
  while(j-i>1){
    const m=(i+j)>>1
    if(samples[m][k]<x)i=m
    else j=m
  }
  const a=samples[i],b=samples[j],f=clamp((x-a[k])/(b[k]-a[k]||1),0,1)
  const [t,s,v,offset,angle,steer,brake,slip]=a.map((y,n)=>y+(b[n]-y)*f)
  return {t,s,v,offset,angle,steer,brake:brake>.5,slip}
}
