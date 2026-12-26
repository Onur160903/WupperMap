import {road,lineFor,sample} from './network.mjs'
import {inspectRoute,surroundings,credit} from './draft.mjs'
import {roadBuffers} from './road-glb.mjs'

const schema='wuppermap/release/1'
const width=6
const referenceIds=[241095951,24404254,477145551]
const critical=new Set(['NO_SURFACE','CLEARANCE','HEIGHT_STEP','SAMPLING_GAP','FOLD','GLB_INVALID','DISCONNECTED'])
const codes=[...critical,'GRADE','TURN','BUILDING','STRUCTURE','UNTESTABLE']
const lanes=[null,'left','center','right']
const round=(v,scale=10)=>Math.round(v*scale)/scale
const severity=code=>critical.has(code)?'fail':'warn'

function row(way,name,length,probes,x,y,issues){
  const first=issues.find(p=>p.status==='fail')??issues[0]
  return {way,name,length,probes,x:first?.x??x,y:first?.y??y,status:first?.status??'pass',issues}
}

function report(rows,references,source){
  const summary={ways:rows.length,metres:0,probes:0,pass:0,warn:0,fail:0,skipped:0}
  for(const r of rows){
    summary[r.status]++
    summary.metres+=r.length
    summary.probes+=r.probes
    if(!r.probes)summary.skipped++
  }
  summary.metres=Math.round(summary.metres)
  return {schema,credit,width,source,rows,references,summary}
}

// Use exactly the workshop model, including its 3 wheel probes per station.
// Short junction links have no minimum length here. A missing test is never a pass.
function inspect(net,context,[name,,way,flags],ids,broken){
  const points=sample(net,ids)
  const length=round(points.at(-1)[3],1000)
  const [x,y]=points[Math.floor(points.length/2)]
  const issues=[]
  function flag({code,index=0,s=0,lane=null,delta=null}){
    const p=points[index]
    issues.push({code,s:round(s,1000),lane,delta:delta===null?null:round(delta,100000),
      x:round(p[0]),y:round(p[1]),status:severity(code)})
  }
  if(broken)flag({code:'DISCONNECTED'})
  if(flags&3)flag({code:'STRUCTURE'})
  let probes=0,analysis
  if(points.length>=2){
    try{analysis=inspectRoute(points,width,context)}
    catch(e){
      if(!e.message.includes('180°'))throw e
    }
  }
  if(analysis){
    probes=analysis.checked
    analysis.issues.forEach(flag)
    // An existing FOLD already explains why the mesh cannot be exported.
    if(!issues.some(p=>p.code==='FOLD')){
      try{roadBuffers(analysis)}
      catch(e){
        if(!e.message.includes('gefaltet'))throw e
        flag({code:'GLB_INVALID'})
      }
    }
  }else flag({code:'UNTESTABLE'})
  return row(way,name,length,probes,round(x),round(y),issues)
}

export function scanRelease(net){
  const context=surroundings(net)
  const ways=net.roads.filter(road).sort((a,b)=>a[2]-b[2])
  const rows=ways.map(w=>inspect(net,context,w,w[4],false))
  const references=[]
  let last
  for(const id of referenceIds){
    const way=ways.find(w=>w[2]===id)
    if(!way)continue // A missing reference is reported as removed during comparison.
    const ids=lineFor(net,way)
    const broken=last!==undefined&&last!==ids[0]
    references.push(inspect(net,context,way,ids,broken))
    last=ids.at(-1)
  }
  return report(rows,references,net.meta?.sources?.streets??null)
}

// Compact JSON tuples. Delta-coded way IDs, length/station in mm, XY in dm.
// Omit repeated issue locations at the selected display point.
export function packRelease(data){
  const dm=v=>Math.round(v*10),mm=v=>Math.round(v*1000)
  function encode(r){
    const out=[r.way,r.name,mm(r.length),r.probes,dm(r.x),dm(r.y)]
    for(const p of r.issues){
      const flag=[p.code,mm(p.s),p.lane,p.delta]
      if(p.x!==r.x||p.y!==r.y)flag.push(dm(p.x),dm(p.y))
      while(flag.at(-1)===null)flag.pop()
      out.push(flag)
    }
    return out
  }
  function group(rows){
    return rows.map((r,i)=>{
      const line=encode(r)
      if(i)line[0]-=rows[i-1].way
      return line
    })
  }
  return {schema,width,source:data.source,credit,rows:group(data.rows),references:group(data.references)}
}

export function unpackRelease(data){
  function check(valid){if(!valid)throw Error('Invalid WupperMap release snapshot')}
  check(data?.schema===schema&&data.width===width&&data.credit===credit&&
    Array.isArray(data.rows)&&data.rows.length>0&&Array.isArray(data.references))
  const integer=Number.isSafeInteger
  function group(rows){
    const seen=new Set()
    let way=0
    return rows.map(line=>{
      check(Array.isArray(line))
      const [step,name,length,probes,x,y,...issues]=line
      check(integer(step))
      way+=step
      check(integer(way)&&way>0&&!seen.has(way)&&typeof name==='string'&&
        [length,probes,x,y].every(integer)&&length>=0&&probes>=0&&probes%3===0)
      seen.add(way)
      const flags=issues.map(flag=>{
        check(Array.isArray(flag)&&[2,3,4,6].includes(flag.length))
        const [code,s,lane=null,delta=null,u=x,v=y]=flag
        check(codes.includes(code)&&integer(s)&&s>=0&&s<=length&&lanes.includes(lane)&&
          (delta===null||Number.isFinite(delta))&&integer(u)&&integer(v))
        return {code,s:s/1000,lane,delta,x:u/10,y:v/10,status:severity(code)}
      })
      check((probes===0)===flags.some(f=>f.code==='UNTESTABLE'))
      return row(way,name,length/1000,probes,x/10,y/10,flags)
    })
  }
  return report(group(data.rows),group(data.references),data.source)
}

// A release may contain known failures. Compare individual lane/station findings
// so another failure on an already failing road still blocks the release.
export function compareReleases(before,after){
  if([before,after].some(d=>d?.schema!==schema||d.width!==width))throw Error('Different release formats')
  const regressions=[],removed=[],added=[],repaired=[],warnings=[]
  const key=p=>[p.code,p.s,p.lane].join('/')
  function compare(a,b,reference){
    const old=new Map(a.map(r=>[r.way,r]))
    for(const now of b){
      const prev=old.get(now.way)
      old.delete(now.way)
      const item={...now,reference}
      if(!prev)added.push(item)
      const known=new Map(prev?.issues.map(p=>[key(p),p]))
      const changed=now.issues.filter(p=>{
        const prior=known.get(key(p))
        return !prior||Math.abs(p.delta)>Math.abs(prior.delta)
      })
      if(changed.some(p=>p.status==='fail')||(!now.probes&&prev?.probes))
        regressions.push({...item,changed})
      if(changed.some(p=>p.status==='warn'))warnings.push({...item,changed})
      if(prev?.status==='fail'&&now.status!=='fail'&&now.probes)repaired.push(item)
    }
    for(const r of old.values())removed.push({...r,reference})
  }
  compare(before.rows,after.rows,false)
  compare(before.references,after.references,true)
  return {ok:!regressions.length&&!removed.length,regressions,removed,added,repaired,warnings}
}
