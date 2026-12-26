import {checkRoad} from './road-check.mjs'

export const lanes=['left','center','right']
const round=n=>+n.toFixed(5)
const vector=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite)
const same=(a,b)=>a.every((v,i)=>v===b[i])
const axes='X east, Y up, Z south (metres)'

// All engine positions share the OBJ frame. Metres, X east, Y up, Z south.
export function makePlan(route,edges,width,spacing=100){
  const [x,y,z]=route[0]
  const origin=[360000+x,5668000+y,z]
  const local=p=>[round(p[0]-x),round(p[2]-z),round(y-p[1])]
  const stations=route.map((p,i)=>{
    const row={s:round(p[3]),center:local(p)}
    for(const [k,lane] of ['left','right'].entries()){
      const q=edges[i][k]
      row[lane]=local([p[0]+(q[0]-p[0])*1.6/width,p[1]+(q[1]-p[1])*1.6/width,p[2]])
    }
    return row
  })
  const checkpoints=[]
  let next=0
  for(let i=0;i<stations.length;i++){
    const {s,center}=stations[i]
    if(s<next&&i!==stations.length-1)continue
    const a=stations[Math.max(i-1,0)].center,b=stations[Math.min(i+1,stations.length-1)].center
    const heading=Math.atan2(b[0]-a[0],a[2]-b[2])*180/Math.PI
    checkpoints.push({s,position:center,bearing:round((heading+360)%360)})
    next+=spacing
  }
  return {schema:'wuppermap/plan/1',origin,axes,width,
    wheelTrack:1.6,spawn:checkpoints[0],checkpoints,stations}
}

function validate(plan){
  if(plan?.schema!=='wuppermap/plan/1'||plan.axes!==axes||!vector(plan.origin)||
    !Number.isFinite(plan.width)||plan.width<3||plan.width>14||plan.wheelTrack!==1.6||
    !Array.isArray(plan.stations)||plan.stations.length<2||plan.stations.length>50000)
    throw Error('Ungültiger WupperMap-Prüfplan.')
  let previous=-1
  for(const p of plan.stations){
    if(!Number.isFinite(p?.s)||p.s<0||p.s<=previous||!lanes.every(k=>vector(p[k])))
      throw Error('Messpunkt oder Reihenfolge ungültig.')
    previous=p.s
  }
  if(plan.stations[0].s!==0)throw Error('Station 0 fehlt.')
}

export function samePlan(a,b){
  validate(a);validate(b)
  return same(a.origin,b.origin)&&a.width===b.width&&a.stations.length===b.stations.length&&
    a.stations.every((p,i)=>p.s===b.stations[i].s&&lanes.every(k=>same(p[k],b.stations[i][k])))
}

// The host must choose which road deck to cast against. Return local Y or null.
export function runPlan(plan,hitAt){
  validate(plan)
  const hits=plan.stations.map((row,index)=>Object.fromEntries(lanes.map(lane=>{
    const [x,roadY,z]=row[lane]
    const y=hitAt({x,roadY,z,s:row.s,lane,index})
    if(y!==null&&!Number.isFinite(y))throw Error('Erwartet wird eine Höhe in Metern oder null.')
    return [lane,y]
  })))
  return {schema:'wuppermap/run/1',plan,hits}
}

export function analyseRun(run){
  let rows
  if(Array.isArray(run)){
    if(run.length<2||run.length>100000)throw Error('2 bis 100.000 Messpunkte erwartet.')
    rows={center:run}
  }else{
    if(run?.schema!=='wuppermap/run/1')throw Error('Bitte eine Messung oder ein JSON-Array auswählen.')
    validate(run.plan)
    if(!Array.isArray(run.hits)||run.hits.length!==run.plan.stations.length)
      throw Error('Messpunkte fehlen.')
    rows=Object.fromEntries(lanes.map(k=>[k,run.plan.stations.map((p,i)=>({
      s:p.s,roadZ:p[k][1],hitZ:run.hits[i]?.[k]
    }))]))
  }
  const issues=[]
  let checked=0
  for(const [lane,samples] of Object.entries(rows)){
    const report=checkRoad(samples)
    checked+=report.checked
    for(const issue of report.issues)issues.push({...issue,lane})
  }
  return {checked,issues:issues.sort((a,b)=>a.s-b.s)}
}

export function compareRuns(before,after){
  const a=analyseRun(before),b=analyseRun(after)
  const comparable=Array.isArray(before)&&Array.isArray(after)?
    before.length===after.length&&before.every((p,i)=>p.s===after[i].s&&
      p.roadZ===after[i].roadZ&&(p.structure??'ground')===(after[i].structure??'ground')):
    !Array.isArray(before)&&!Array.isArray(after)&&samePlan(before.plan,after.plan)
  if(!comparable)throw Error('Andere Referenz oder Messpunkte. Für beide Fahrten denselben Prüfplan verwenden.')
  const id=p=>[p.lane,p.code,p.index].join('/')
  const old=new Map(a.issues.map(p=>[id(p),p])),current=new Map(b.issues.map(p=>[id(p),p]))
  const added=b.issues.filter(p=>!old.has(id(p)))
  const resolved=a.issues.filter(p=>!current.has(id(p)))
  const persistent=b.issues.filter(p=>old.has(id(p))).map(p=>({...p,previousDelta:old.get(id(p)).delta}))
  const worsened=persistent.filter(p=>Number.isFinite(p.delta)&&Math.abs(p.delta)>Math.abs(p.previousDelta)+1e-6)
  return {ok:!added.length&&!worsened.length,checked:b.checked,added,resolved,persistent,worsened}
}
