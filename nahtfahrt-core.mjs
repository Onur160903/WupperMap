import {inspectCase} from './handoff.mjs'
import {seamReport} from './seam.mjs'
import {credit,inspectRoute,surroundings} from './draft.mjs'
import {makePlan} from './tracks.mjs'
import {readSurface} from './repair-core.mjs'
import {roadGLB} from './road-glb.mjs'
import {course,pose,simulate,wheels} from './trial.mjs'
import {recordDrive} from './radlauf.mjs'

const way=477145551,width=6,steps=20
const unit=v=>{const d=Math.hypot(v[0],v[1]);return v.map(x=>x/d)}
const delta=(a,b)=>a.slice(0,3).map((x,i)=>x-b[i])
const add=(a,v,d)=>a.slice(0,3).map((x,i)=>x+d*v[i])
const bezier=(a,b,c,d,t)=>a.slice(0,3).map((x,i)=>x*(1-t)**3+3*b[i]*(1-t)**2*t+3*c[i]*(1-t)*t*t+d[i]*t**3)

// Keep the two endpoint heights and ease the grade to zero at the apex.
// The integral of the grade is proportional to the distance minus half
// the length of each linear ramp. Both spans share the same apex elevation.
function taper(route,first,last,smoothStart,smoothEnd){
  const p=route[first],q=route[last],length=q[3]-p[3]
  const rate=(q[2]-p[2])/(length-.5*(smoothStart+smoothEnd))
  for(let k=first+1;k<last;k++){
    const d=route[k][3]-p[3]
    const head=d<smoothStart?d*d/(2*smoothStart):d-smoothStart/2
    route[k][2]=d>length-smoothEnd?q[2]-rate*(length-d)**2/(2*smoothEnd):p[2]+rate*head
  }
}

// Site-specific alignment for this loop only. Never transfer control handles
// blindly to another hairpin. The five interior sample slots contain one
// mapped node (B). No map node may disappear or change elevation.
function alignment(route,i){
  const A=route[i-3], B=route[i], C=route[i+3]
  if(!A?.[4]||!B?.[4]||!C?.[4]||route.slice(i-2,i+3).some(p=>p!==B&&p[4])||
    route[0][4]!==route.at(-1)[4]||Math.abs(B[3]-128.675)>.01)
    throw Error('Die Stützpunkte der Bachstraße haben sich geändert. Kurvenentwurf prüfen.')
  const enter=unit(delta(A,route[i-4])),leave=unit(delta(route[i+4],C))
  const incoming=unit(delta(B,A)),outgoing=unit(delta(C,B))
  for(let j=0;j<2;j++){
    enter[j]+=.4*(enter[j]-incoming[j])
    leave[j]+=.4*(leave[j]-outgoing[j])
  }
  const chord=unit(delta(C,A)),angle=Math.atan2(chord[1],chord[0])+.2
  const tangent=[Math.cos(angle),Math.sin(angle),0]
  const spans=[[A,add(A,enter,7.75),add(B,tangent,-5),B],[B,add(B,tangent,5),add(C,leave,-7),C]]
  const points=route.slice(0,i-2)
  for(const [a,b,c,d] of spans){
    for(let j=1;j<steps;j++)points.push(bezier(a,b,c,d,j/steps))
    points.push(d)
  }
  points.push(...route.slice(i+4))
  let s=0
  const result=points.map(([x,y,z,_,id],k)=>{
    if(k)s+=Math.hypot(x-points[k-1][0],y-points[k-1][1])
    return [x,y,z,s,id??null]
  })
  taper(result,i-3,i-3+steps,0,1)
  taper(result,i-3+steps,i-3+2*steps,1,0)
  return result
}

// At the *other* end the start and finish are the same map node. Share the
// cross-section at zero distance and rotate the following one progressively.
function closeLoop(a,context){
  const {edges,route}=a
  for(const [i,degrees] of [[0,-36],[1,-17]]){
    const angle=degrees*Math.PI/180,v=[Math.cos(angle),Math.sin(angle),0]
    edges[i]=[add(route[i],v,width/2),add(route[i],v,-width/2)]
    if(edges[i].some(([x,y])=>context.inside(x,y)))throw Error('Fahrbahnrand trifft Gebäude am Start.')
  }
  edges[edges.length-1]=edges[0]
  a.plan=makePlan(route,edges,width)
}

// Inspect both CLOSED borders after the Float32 GLB round trip. A simple
// polygon around an open strip would mistake the common start for a crossing.
export function checkLoop(triangles){
  if(triangles.length<6||triangles.length%2)throw Error('Keine vollständigen Straßenfelder.')
  const same=(a,b)=>a.every((v,i)=>v===b[i])
  const segments=[]
  for(let i=0;i<triangles.length;i+=2){
    const [l,r,u]=triangles[i],[b,v,c]=triangles[i+1],[nextL,nextR]=triangles[(i+2)%triangles.length]
    if(!same(b,r)||!same(c,u)||!same(u,nextL)||!same(v,nextR))throw Error('Offene Naht im GLB.')
    segments.push([l,u],[r,v])
  }
  const sign=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
  for(const [i,[a,b]] of segments.entries())for(let j=i+1;j<segments.length;j++){
    if(j-i===2||j-i===segments.length-2)continue
    const [c,d]=segments[j]
    if([0,1].some(k=>Math.max(a[k],b[k])<Math.min(c[k],d[k])||Math.min(a[k],b[k])>Math.max(c[k],d[k])))continue
    if(sign(a,b,c)*sign(a,b,d)<=0&&sign(c,d,a)*sign(c,d,b)<=0)throw Error('Fahrbahnränder kreuzen sich.')
  }
}

export function bachstrasse(net){
  const context=surroundings(net),item=inspectCase(net,{way,issues:[]},true,context)
  const before=item.base,seam=seamReport(item)
  if(!seam?.needsJoin)throw Error('Kein passender Ausgangsfall für die Nahtfahrt.')
  const i=before.route.findIndex(p=>p[3]===seam.s)
  const after=inspectRoute(alignment(before.route,i),width,context)
  if(after.issues.length||Math.abs(after.length/before.length-1)>.05)throw Error('Kurvenentwurf außerhalb der Prüfgrenzen.')
  closeLoop(after,context)
  const bytes=roadGLB(after,'Bachstraße',{padEnds:false})
  const {triangles,run}=readSurface(bytes.buffer,after)
  checkLoop(triangles)
  after.run=run
  before.triangles=course(before.route,width).triangles
  after.triangles=triangles
  const rows=[]
  for(const reverse of [false,true])for(const wet of [false,true])for(const limit of [30,50,70]){
    const spec={reverse,wet,limit}
    rows.push({before:measure(before,spec),after:measure(after,spec)})
  }
  return {before,after,bytes,seam,rows,apex:after.route[i-3+steps][3]}
}

function record({route,length,triangles,edges},{limit,wet,reverse}){
  const line=reverse?[...route].reverse().map(([x,y,z,s])=>[x,y,z,length-s]):route
  const drive=recordDrive(line,{limit,wet,width,triangles})
  drive.track.edges=edges
  return drive
}

// Keep the first frame's wheel values, not the union of wheels accumulated
// over the entire fault. Release the rest of each recording between tests.
function measure(surface,spec){
  const {run,frames,first}=record(surface,spec)
  const {status,finished,elapsed,topKmh,checks,maxOffset,faultSeconds,events}=run
  const f=frames[first]
  return {...spec,status,finished,elapsed,topKmh,checks,maxOffset,faultSeconds,
    first:f?{code:f.hits.find(p=>p.code)?.code??'STOP',s:f.s,time:f.time,kmh:f.kmh,
      wheels:wheels.filter((_,k)=>f.hits[k].code),hits:f.hits}:null,
    codes:[...new Set(events.map(e=>e.code))]}
}

export function replay(result,index){
  const spec=result.rows[index]?.after
  if(!spec)throw Error('Unbekannte Testfahrt.')
  return {before:record(result.before,spec),after:record(result.after,spec),spec}
}

export function manual({after,spec}){
  const {track}=after,sim=simulate(track,spec.wet)
  function step(seconds,input){
    sim.advance(seconds,input)
    const car=sim.car,p=pose(track.route,car)
    return {...p,s:car.s,time:car.t,kmh:car.v*3.6,steer:car.steer*33,
      hits:track.contact(car,p,undefined,true),target:track.speedAt(car.s+3)*(spec.wet?.84:1)*3.6}
  }
  return {sim,step}
}

export function report({before,after,rows,seam,apex}){
  const stats=a=>({length:a.length,steepestPercent:a.steepest,triangles:a.triangles.length,
    probes:a.checked,issues:a.issues,anchors:new Set(a.route.filter(p=>p[4]).map(p=>p[4])).size})
  return {schema:'wuppermap/nahtfahrt/1',credit,way,width,
    method:'WupperMap pilot, 20 Hz. Original continuous mesh vs reimported GLB. No game telemetry.',
    wheelOrder:wheels,origin:[360000,5668000],crs:'EPSG:25832',
    splitAlternative:{s:seam.s,angle:seam.turnDeg,openRight:seam.rightOpen,overlapArea:seam.overlapArea},
    before:stats(before),after:{...stats(after),apex,plan:after.plan},rows}
}

// Local GLB coordinates, including when driving against the original route.
// One ray per wheel and tick. A null result without a reference means that
// the pilot skipped the ray at a longitudinal boundary.
export function wheelTrace(result,pair){
  const {reverse,wet,limit}=pair.spec
  const [east,north,z]=result.after.route[0]
  const relative=h=>h===null?null:h-z
  const probes=frames=>frames.flatMap(f=>f.hits.map((p,i)=>[
    f.time,f.s,wheels[i],p.x-east,north-p.y,relative(p.reference),relative(p.hit),
    p.code??(p.reference===null?'SKIP':'OK')
  ]))
  return {reverse,wet,limit,hz:20,units:'metres, seconds',axes:'GLB local, +X east, +Y up, +Z south',
    columns:['seconds','station_m','wheel','x','z','reference_y','hit_y','status'],
    originalUntilStop:probes(pair.before.frames.slice(0,pair.before.first<0?undefined:pair.before.first+1)),
    exportedSurface:probes(pair.after.frames)}
}
