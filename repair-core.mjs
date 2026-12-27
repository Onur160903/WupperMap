import {credit,dist,fromWay,fromGeo,geo,inspectDraft,surroundings} from './draft.mjs'
import {critical,zip} from './handoff.mjs'
import {roadGLB} from './road-glb.mjs'
import {readRoadGLB} from './road-webgl.mjs'
import {runPlan,analyseRun,samePlan} from './tracks.mjs'
import {course,rayIndex} from './trial.mjs'
import {pilot} from './pilot.mjs'
import {makeGuard} from './guard.mjs'
import {proposals} from './fixes.mjs'
import {refinements} from './refine.mjs'
import {alternatives} from './variants.mjs'

const round=v=>+v.toFixed(3)
const blocking=a=>a.issues.filter(critical).length
const codes=a=>a.issues.map(p=>p.code)
const note=(stage,reason)=>({stage,reason})
const bySeverity={drive:0,export:1,surface:2,shape:3,network:4,none:5}
const samePoints=(a,b)=>a.width===b.width&&JSON.stringify(a.points)===JSON.stringify(b.points)

// Recast the probes against the binary exported positions, including float32
// rounding and index order. Both directions use these same surface triangles.
export function readSurface(buffer,a){
  const {positions:p,indices,meta:{plan}}=readRoadGLB(buffer)
  if(!samePlan(plan,a.plan))throw Error('Messplan stimmt nicht überein.')
  const [x,y,z]=a.route[0]
  const vertices=Array.from({length:p.length/3},(_,i)=>[x+p[i*3],y-p[i*3+2],z+p[i*3+1]])
  const triangles=[]
  for(let i=0;i<indices.length;i+=3){
    const u=vertices[indices[i]],v=vertices[indices[i+1]],w=vertices[indices[i+2]]
    if((v[0]-u[0])*(w[1]-u[1])<=(v[1]-u[1])*(w[0]-u[0]))throw Error('Gefaltetes Dreieck im Export.')
    triangles.push([u,v,w])
  }
  const cast=rayIndex(triangles)
  const run=runPlan(plan,({x:u,z:v})=>{
    const height=cast(x+u,y-v)
    return height===null?null:height-z
  })
  const check=analyseRun(run)
  if(check.issues.length||check.checked!==a.checked)throw Error('Radspuren auf dem GLB weichen ab.')
  return {triangles,run}
}

// A positive triangle orientation alone doesn't rule out a strip curling
// back across itself. Reject crossings or touching non-neighbour boundaries.
export function crossesBorder(edges){
  const loop=[...edges.map(e=>e[0]),...edges.map(e=>e[1]).reverse()]
  const sign=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
  for(let i=0;i<loop.length;i++){
    const a=loop[i],b=loop[(i+1)%loop.length]
    for(let j=i+2;j<loop.length;j++){
      if(!i&&j===loop.length-1)continue
      const u=loop[j],v=loop[(j+1)%loop.length]
      if(Math.max(a[0],b[0])<Math.min(u[0],v[0])||Math.min(a[0],b[0])>Math.max(u[0],v[0])||
        Math.max(a[1],b[1])<Math.min(u[1],v[1])||Math.min(a[1],b[1])>Math.max(u[1],v[1]))continue
      if(sign(a,b,u)*sign(a,b,v)<=0&&sign(u,v,a)*sign(u,v,b)<=0)return true
    }
  }
  return false
}

export function drives(a,triangles=null,{recordMiss=false}={}){
  const result=[]
  const forward=course(a.route,a.plan.width,false,triangles)
  for(const reverse of [false,true]){
    const track=reverse?course([...a.route].reverse().map(([x,y,z,s])=>[x,y,z,a.length-s]),
      a.plan.width,false,forward.triangles):forward
    for(const wet of [false,true])for(const limit of [30,50,70]){
      let miss=null
      const onMiss=recordMiss?probe=>{miss??=probe}:undefined
      const r=pilot(track,{limit,wet,onMiss})
      const bad=r.events.find(e=>e.wheels.length)||r.events[0]
      result.push({reverse,wet,limit,status:r.status,finished:r.finished,checks:r.checks,...(recordMiss?{miss}:{}),
        first:bad?{code:bad.code,s:bad.s}:null,codes:[...new Set(r.events.map(e=>e.code))],maxOffset:r.maxOffset})
    }
  }
  return result
}

export const steepMeters=a=>a.grades.reduce((n,v,i)=>Math.abs(v)>14?n+a.route[i][3]-a.route[i-1][3]:n,0)
export function staticGate(before,after){
  if(!blocking(before))return 'Ausgangsform ohne kritischen Befund.'
  if(blocking(after))return 'Kritischer Geometriefehler bleibt.'
  if(Math.abs(after.length/before.length-1)>.05)return 'Längenänderung über 5 %.'
  if(crossesBorder(after.edges))return 'Fahrbahnränder kreuzen sich.'
  if(Math.abs(after.steepest)>Math.max(14,Math.abs(before.steepest))+1e-6)return 'Höhere Spitzensteigung über 14 %.'
  if(steepMeters(after)>steepMeters(before)+1e-6)return 'Mehr Streckenmeter mit über 14 % Steigung oder Gefälle.'
  if(after.buildingHits.filter(Boolean).length>before.buildingHits.filter(Boolean).length)
    return 'Mehr Messpunkte in Gebäudegrundrissen.'
  const prior=before.issues.filter(q=>!critical(q))
  // Match each remaining warning at most once, near its original position.
  // Never trade one warning for an unrelated one farther along the street.
  for(const p of after.issues){
    const k=prior.findIndex(q=>q.code===p.code&&dist(before.route[q.index],after.route[p.index])<=5&&
      Math.abs(p.delta??0)<=Math.abs(q.delta??0)+1e-6)
    if(k<0)return 'Neuer oder stärkerer Hinweis · '+p.code
    prior.splice(k,1)
  }
  return ''
}

export function repairEngine(net){
  const guard=makeGuard(net),context=surroundings(net),ways=new Map(net.roads.map(w=>[w[2],w]))
  function inspect(row){
    const way=ways.get(row.way)
    if(!way)throw Error('Abschnitt fehlt im Netz.')
    const base=fromWay(net,new URLSearchParams({way:row.way,segment:1}))
    const locked=guard.locks(way,base)
    const original=inspectDraft(net,base,context)
    const baseline=drives(original)
    const s=original.issues.find(p=>p.code==='FOLD')?.s??original.issues.find(critical)?.s??0
    const list=proposals(net,way,base,locked,original)
    // Keep an unsafe cut visible as a diagnostic even if the only bend
    // is a protected junction the constrained generator cannot move.
    const bend=original.issues.filter(p=>p.code==='TURN').sort((a,b)=>Math.abs(a.s-s)-Math.abs(b.s-s))[0]
    if(bend){
      const index=original.route[bend.index][4]-1
      if(locked.has(index)&&index>0&&index<base.points.length-1){
        const cut=alternatives(base,index)[1]
        if(!list.some(p=>samePoints(p.draft,cut.draft))&&!samePoints(base,cut.draft))
          list.push({key:'cut',title:'Ecke abrunden',draft:cut.draft})
      }
    }
    function evaluate(option){
      const {draft}=option
      const g=guard.check(way,base,draft,locked)
      const part={...option,shift:g.shift,stage:'network',reason:g.reason}
      if(!g.ok)return part
      if(draft.width!==base.width||draft.points.some(p=>p[2]!==0))return {...part,reason:'Breite oder Höhen verändert.'}
      if(!samePoints(draft,fromGeo(net,geo(draft))))return {...part,reason:'GeoJSON verändert die Linie.'}
      const a=inspectDraft(net,draft,context)
      const reason=staticGate(original,a)
      if(reason)return {...part,analysis:a,...note('shape',reason)}
      let surface
      try{
        const bytes=roadGLB(a,base.name)
        surface=readSurface(bytes.buffer,a)
      }catch(e){return {...part,analysis:a,...note('export',e.message)}}
      const runs=drives(a,surface.triangles)
      const clean=runs.filter(r=>r.status==='pass'&&r.finished).length
      const success=clean===12
      return {...part,analysis:a,runs,clean,...(success?note('ready','Alle zwölf Fahrten ohne Befund.'):
        note('drive',clean+' von 12 Fahrten ohne Befund.'))}
    }
    function testOption(opt){
      try{return evaluate(opt)}catch(e){
        if(!/Doppelter Punkt|Zwei Punkte|Länge muss|Streckenlänge|kehrt .*180/.test(e.message))throw e
        return {...opt,...note('shape',e.message)}
      }
    }
    const results=list.map(testOption)
    // Only try one local search per unresolved way. The failed drive guides
    // the search, but every new candidate still starts at the network gate.
    if(!results.some(r=>r.stage==='ready')){
      const parent=results.filter(r=>r.stage==='drive'&&r.clean===11&&r.runs.some(v=>v.first?.code==='MISS'))
        .sort((a,b)=>a.analysis.issues.length-b.analysis.issues.length||a.shift-b.shift)[0]
      if(parent){
        const seen=new Set([base,...list.map(o=>o.draft)].map(d=>JSON.stringify(d.points)))
        for(const candidate of refinements(parent,base,locked)){
          const key=JSON.stringify(candidate.draft.points)
          if(seen.has(key))continue
          seen.add(key)
          results.push(testOption({...candidate,refinedFrom:parent.key}))
        }
      }
    }
    const ranked=results.filter(p=>p.stage==='ready').sort((a,b)=>
      a.analysis.issues.length-b.analysis.issues.length||a.shift-b.shift||Math.abs(a.analysis.length-original.length)-Math.abs(b.analysis.length-original.length))
    const winner=ranked[0]??null
    const shown=winner??[...results].sort((a,b)=>bySeverity[a.stage]-bySeverity[b.stage]||(b.clean??0)-(a.clean??0))[0]??null
    return {way:row.way,name:base.name,s,base,locked,original,baseline,results,winner,shown}
  }
  return {inspect,context}
}

export function brief(item){
  const {way,name,results,winner,shown,original,baseline,s}=item
  const tested=results.filter(r=>r.runs)
  return [way,name,round(s),results.length,blocking(original),baseline.filter(r=>r.status==='pass').length,
    shown?.stage??'none',winner?.key??null,tested.length,tested.reduce((n,r)=>n+r.runs.reduce((m,v)=>m+v.checks,0),0),
    baseline.reduce((n,r)=>n+r.checks,0)]
}
export function batch(net,release,onProgress){
  const engine=repairEngine(net)
  const blocked=release.rows.filter(r=>r.status==='fail')
  const rows=blocked.map((row,i)=>{
    const data=brief(engine.inspect(row))
    onProgress?.(i+1,blocked.length)
    return data
  })
  const sum=i=>rows.reduce((n,r)=>n+r[i],0)
  const totals={sections:rows.length,candidates:sum(3),roadTests:sum(8),drives:12*(rows.length+sum(8)),
    wheelChecks:sum(9)+sum(10),recommended:rows.filter(r=>r[6]==='ready').length}
  totals.review=totals.sections-totals.recommended
  return {schema:'wuppermap/repairs/1',credit,modelOnly:true,source:net.meta.sources.streets,
    columns:['way','name','station','variants','criticalBefore','clearBefore','stage','choice','tested','checksAfter','checksBefore'],
    totals,rows}
}

export function report(item){
  const {way,name,base,locked,original,baseline,winner:w,results}=item
  const info=a=>({length:round(a.length),probes:a.checked,peakGradePct:round(Math.abs(a.steepest)),
    buildingSamples:a.buildingHits.filter(Boolean).length,steepMeters:round(steepMeters(a)),
    issues:a.issues.map(i=>({code:i.code,s:round(i.s)}))})
  return {schema:'wuppermap/repair/1',credit,modelOnly:true,way,name,
    locks:[...locked].map(i=>({index:i,local:base.points[i]})),
    original:{...info(original),runs:baseline},
    attempts:results.map(r=>({key:r.key,title:r.title,stage:r.stage,reason:r.reason,refinedFrom:r.refinedFrom,
      shift:r.shift,issues:r.analysis?codes(r.analysis):undefined,runs:r.runs})),
    proposal:w?{key:w.key,refinedFrom:w.refinedFrom,shift:w.shift,...info(w.analysis),runs:w.runs}:null}
}

export function bundle(item){
  const w=item.winner
  if(!w)throw Error('Keine geprüfte Variante verfügbar.')
  const url='https://onur160903.github.io/WupperMap/reparatur.html?way='+item.way
  const data=roadGLB(w.analysis,item.name)
  const {run}=readSurface(data.buffer,w.analysis)
  const json=JSON.stringify
  return zip([['original.geojson',json(geo(item.base))],['candidate.geojson',json(geo(w.draft))],
    ['candidate.glb',data],['review.json',json(report(item))],['probes.json',json(run)],
    ['Bericht.md',['# '+item.name+' · '+item.way,'',url,'',
      'Vorschlag für eine einzelne Straße im WupperMap-Modell. Der Kartenbestand bleibt unverändert.',
      'Die Enden und '+Math.max(0,item.locked.size-2)+' geschützte Zwischenpunkte bleiben erhalten.',
      'Die zwölf Fahrten prüfen beide Richtungen bei 30, 50 und 70 km/h Zieltempo, trocken und nass.',
      'Verbleibende Hinweise stehen in review.json. GLB-Koordinaten und Messplan stehen in probes.json.',
      'In der Ziel-Engine die Anschlussflächen, Gebäude und Fahrtrichtungen prüfen. An beiden Enden ohne Neustart über die Naht fahren.',
      '',credit,'https://www.openstreetmap.org/copyright','https://opendatacommons.org/licenses/odbl/1-0/'].join('\n')]])
}
