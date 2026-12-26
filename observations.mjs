import {unpackRelease,compareReleases} from './release-core.mjs'
import {surroundings} from './draft.mjs'
import {inspectCase} from './handoff.mjs'

const MB=1024*1024
export async function readSnapshot(file){
  if(!file?.size||file.size>16*MB)throw Error('Datei leer oder größer als 16 MB.')
  const [a,b]=new Uint8Array(await file.slice(0,2).arrayBuffer())
  let stream=file.stream()
  if(a===31&&b===139)stream=stream.pipeThrough(new DecompressionStream('gzip'))
  const reader=stream.getReader(),blocks=[]
  let size=0
  for(;;){
    const {value,done}=await reader.read()
    if(done)break
    size+=value.length
    if(size>32*MB){await reader.cancel();throw Error('Entpackt sind maximal 32 MB erlaubt.')}
    blocks.push(value)
  }
  const doc=JSON.parse(await new Blob(blocks).text())
  if(doc?.rows?.length>60000||doc?.references?.length>500)throw Error('Zu viele Einträge.')
  const release=unpackRelease(doc)
  for(const rows of [release.rows,release.references]){
    if(rows.some(r=>r.name.length>240||Math.abs(r.x)>100000||Math.abs(r.y)>100000))
      throw Error('Name oder Koordinaten außerhalb des WupperMap-Bereichs.')
  }
  return release
}

// Only the bundled baseline has the corresponding source geometry here.
// Don't infer proposed edits by running arbitrary older IDs against today's net.
export function splitTrial(net,base,onCase){
  const scene=surroundings(net)
  function project(row,reference){
    if(row.status!=='fail'||!row.issues.some(p=>p.code==='TURN'))return row
    const item=inspectCase(net,row,reference,scene)
    if(!item.proposal)return row
    onCase?.(item)
    const {probes,s,hints}=item.proposal
    const issues=hints.map(({code,s,lane,delta,x,y})=>({code,s:Math.round(s*1000)/1000,lane:lane??null,delta:delta??null,
      x:x??row.x,y:y??row.y,status:'warn'}))
    return {...row,probes,splitAt:s,seamTested:false,status:issues.length?'warn':'pass',issues}
  }
  const rows=base.rows.map(r=>project(r,false)),references=base.references.map(r=>project(r,true))
  const summary={...base.summary,pass:0,warn:0,fail:0,probes:0}
  for(const r of rows){summary[r.status]++;summary.probes+=r.probes}
  return {...base,rows,references,summary,trial:true}
}

export function differences(before,after){
  const {ok,...groups}=compareReleases(before,after)
  const counts={}
  for(const [key,items] of Object.entries(groups)){
    const references=items.filter(r=>r.reference).length
    counts[key]={ways:items.length-references,references}
  }
  return {schema:'wuppermap/comparison/1',credit:before.credit,trial:!!(before.trial||after.trial),
    before:before.summary,after:after.summary,counts,groups,gate:before.trial||after.trial?'scenario':ok?'pass':'review'}
}

export function reviewURL(item,trial=false){
  const q=new URLSearchParams({way:item.way})
  if(item.reference)q.set('ref','1')
  if(trial&&Number.isFinite(item.splitAt))q.set('split','1')
  const s=item.changed?.find(i=>i.status==='fail')?.s??item.changed?.[0]?.s??item.splitAt
  if(Number.isFinite(s))q.set('at',s.toFixed(3))
  return 'pruefen.html?'+q
}
