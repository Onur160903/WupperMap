import {road,sample} from './network.mjs'
import {credit,inspectRoute,surroundings,dist} from './draft.mjs'
import {roadGLB} from './road-glb.mjs'
import {critical,label} from './handoff.mjs'
import {readSurface,drives,crossesBorder,steepMeters} from './repair-core.mjs'
import {course,wheels} from './trial.mjs'
import {pilot} from './pilot.mjs'

const round=x=>+x.toFixed(4)
const codes=a=>[...new Set(a.issues.map(p=>p.code))]
const errors=r=>r.filter(d=>d.status==='fail').length
const sumChecks=r=>r.reduce((n,d)=>n+d.checks,0)
const name=w=>w[0]||'OSM '+w[2]

// Preserve all plan positions, all junctions and both end heights. Limit
// smoothing to a local chord on each side of the measured event. Retain the
// underlying terrain as a separate reference for grading and export.
export function adjust(route,locks,s,radius,gain){
  let start=0,end=0
  const stop=i=>!i||i===route.length-1||locks.has(route[i][4])
  return route.map((p,i)=>{
    if(stop(i)){start=i;end=i;return p}
    if(end<=i){
      end=i+1
      while(!stop(end))end++
    }
    const distance=Math.abs(p[3]-s)
    if(distance>=2*radius)return p
    let l=i-1,r=i+1
    while(l>start&&p[3]-route[l][3]<radius)l--
    while(r<end&&route[r][3]-p[3]<radius)r++
    const a=route[l],b=route[r]
    const z=a[2]+(b[2]-a[2])*(p[3]-a[3])/(b[3]-a[3])
    const fade=Math.min(1,2-distance/radius)
    const dz=Math.max(-1,Math.min(1,(z-p[2])*gain*fade))
    return [p[0],p[1],p[2]+dz,p[3],p[4]]
  })
}

function changeGuard(before,after){
  const issues=[]
  if(after.issues.some(critical))issues.push('Kritische Geometrie · '+label(after.issues.find(critical)))
  if(crossesBorder(after.edges))issues.push('Überlappende Straßenränder')
  if(Math.abs(after.steepest)>Math.abs(before.steepest)+1e-6)issues.push('Höhere Spitzensteigung')
  if(steepMeters(after)>steepMeters(before)+1e-6)issues.push('Mehr Meter über 14 % Steigung oder Gefälle')
  if(after.buildingHits.some((v,i)=>v&&!before.buildingHits[i]))issues.push('Neue Überschneidung mit Gebäude')
  const prior=before.issues.filter(p=>!critical(p))
  for(const p of after.issues.filter(p=>!critical(p))){
    const i=prior.findIndex(q=>q.code===p.code&&dist(before.route[q.index],after.route[p.index])<=5&&
      Math.abs(p.delta??0)<=Math.abs(q.delta??0)+1e-6)
    if(i===-1)issues.push('Neuer oder stärkerer Hinweis · '+label(p))
    else prior.splice(i,1)
  }
  return [...new Set(issues)]
}
function diagnose(track,compare){
  let first=null,match=null
  const trace=[]
  const run=pilot(track,{limit:30,onTick({s,time,x,y,yaw,kmh,hits}) {
    const j=hits.findIndex(h=>h.code)
    const h=hits[j]
    if(h&&!first)first={s:round(s),time,wheel:wheels[j],code:h.code,hit:h.hit,reference:h.reference,
      x:round(h.x),y:round(h.y),difference:h.hit===null?null:round(h.hit-h.reference)}
    if(compare&&(!match||Math.abs(s-compare.s)<Math.abs(match.s-compare.s))){
      const {x,y,hit,reference,code}=hits[wheels.indexOf(compare.wheel)]
      match={tick:trace.length,wheel:compare.wheel,s:round(s),time,x:round(x),y:round(y),code,hit,reference,
        difference:hit===null||reference===null?null:round(hit-reference)}
    }
    trace.push([time,round(s),round(x),round(y),round(yaw),round(kmh),hits.map((v,i)=>v.code?wheels[i]:'').filter(Boolean).join(' ')])
  }})
  return {first,status:run.status,trace,match}
}
const measures=(a,runs)=>({width:a.plan.width,steepest:round(Math.abs(a.steepest)),steepMetres:round(steepMeters(a)),
  buildings:a.buildingHits.filter(Boolean).length,issues:codes(a),failed:errors(runs),
  clean:runs.filter(r=>r.status==='pass').length,checks:sumChecks(runs),runs})
export function workshop(net){
  const ways=new Map(net.roads.filter(road).map(w=>[w[2],w])),context=surroundings(net)
  const locks=new Set(),seen=new Set()
  for(const w of net.roads.filter(road))for(const id of w[4]){
    if(seen.has(id))locks.add(id+1)
    seen.add(id)
  }
  function evaluate(way){
    const w=ways.get(way)
    if(!w)throw Error('Abschnitt fehlt im Straßennetz.')
    const route=sample(net,w[4])
    const original=inspectRoute(route,6,context)
    const originalTrack=course(route)
    const before=diagnose(originalTrack)
    const fault=before.first
    if(!fault)throw Error('Kein Radfehler bei 30 km/h im trockenen Modell.')
    const trials=drives(original)
    const attempts=[],seen=new Set()
    const variants=fault.code==='STEP'
      ?[[8,.6],[12,1],[24,1],[40,1]].map(([r,g])=>({
          id:'z'+r,title:'Höhenprofil ±'+r+' m',path:adjust(route,locks,fault.s,r,g),width:6}))
      :[5,6.5,7,8].map(width=>({id:'b'+width,title:'Breite '+String(width).replace('.',',')+' m',path:route,width}))
    for(const {id,title,path,width} of variants){
      const dz=Math.max(...path.map((p,i)=>Math.abs(p[2]-route[i][2])))
      const key=width+','+path.map(p=>round(p[2])).join(',')
      const result={id,title,width,dz:round(dz),reasons:[],accepted:false}
      attempts.push(result)
      const block=reason=>result.reasons.push(reason)
      if(!dz&&width===6){block('Alle Höhen im Bereich sind festgelegt.');continue}
      if(seen.has(key)){block('Geometrie schon geprüft.');continue}
      seen.add(key)
      const a=inspectRoute(path,width,context)
      result.reasons.push(...changeGuard(original,a))
      if(w[3]&3)block('Bauwerk braucht eigene Höhenmessung.')
      const track=course(path,width)
      const single=diagnose(track)
      result.first=single.first
      result.status=single.status
      if(single.status==='fail')block('Fehler in der ersten Testfahrt')
      if(result.reasons.length)continue
      let surface
      try{surface=readSurface(roadGLB(a,name(w)).buffer,a)}
      catch(e){block(e.message);continue}
      const runs=drives(a,surface.triangles)
      Object.assign(result,measures(a,runs))
      if(result.failed)block('Radfehler oder Abbruch im Export')
      if(runs.some((r,i)=>r.codes.some(code=>!trials[i].codes.includes(code))))block('Neue Meldung bei mindestens einer Testfahrt')
      result.accepted=result.reasons.length===0
      if(result.accepted){
        const {trace,match}=diagnose(course(path,width,false,surface.triangles),fault)
        if(match.difference===null||Math.abs(match.s-fault.s)>.5){
          result.accepted=false
          block('Kein vergleichbarer Messpunkt am betroffenen Rad')
          continue
        }
        Object.assign(result,{a,trace,match,triangles:surface.triangles})
      }
    }
    const cost=a=>Math.abs(a.width-6)+a.dz
    const best=attempts.filter(x=>x.accepted).sort((a,b)=>b.clean-a.clean||cost(a)-cost(b))[0]
    const report={schema:'wuppermap/stadtwerk/1',source:net.meta.sources.streets,credit,modelOnly:true,
      crs:'EPSG:25832',origin:[360000,5668000],way,name:name(w),fault,metres:round(original.length),
      baseline:measures(original,trials),attempts:attempts.map(({a,trace,triangles,...r})=>r),choice:best?.id??null,
      geometry:best?{columns:['east','north','height','station'],points:best.a.route.map(p=>p.slice(0,4))}:null}
    return {report,original,best,candidates:attempts.filter(x=>x.accepted),trace:before.trace,triangles:originalTrack.triangles}
  }
  return evaluate
}
export function batchRows(net,baseline,repairs){
  const known=new Set(repairs.rows.map(row=>row[0]))
  const ways=new Map(net.roads.filter(road).map(w=>[w[2],w]))
  return baseline.rows.filter(x=>x.status==='fail').map(({way,first})=>{
    const w=ways.get(way)
    if(!w)throw Error('Fehlender Abschnitt '+way)
    return {way,name:name(w),...first,known:known.has(way)}
  })
}
export function assess(row,evaluate){
  const {report:r}=evaluate(row.way)
  const best=r.attempts.find(a=>a.id===r.choice)
  return {...row,choice:r.choice,before:r.baseline.failed,after:best?.failed??null,
    attempts:r.attempts.length,drives:12+r.attempts.filter(a=>a.runs).length*12,
    checks:r.baseline.checks+r.attempts.reduce((n,a)=>n+(a.checks??0),0)}
}
export function repairTotals(rows){
  const sum=k=>rows.reduce((n,r)=>n+r[k],0)
  return {cases:rows.length,outside:rows.filter(r=>!r.known).length,
    proposals:rows.filter(r=>r.choice).length,attempts:sum('attempts'),matrixDrives:sum('drives'),matrixChecks:sum('checks')}
}
