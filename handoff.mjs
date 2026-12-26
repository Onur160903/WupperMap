import {sample,resolve,xy} from './network.mjs'
import {credit,geo,inspectRoute} from './draft.mjs'
import {roadGLB,roadBuffers,roadOffset} from './road-glb.mjs'

const blocking=new Set(['NO_SURFACE','CLEARANCE','HEIGHT_STEP','SAMPLING_GAP','FOLD','GLB_INVALID','DISCONNECTED','UNTESTABLE'])
const names={FOLD:'Gefaltete Fahrbahn',NO_SURFACE:'Boden fehlt',CLEARANCE:'Radabstand zum Boden',HEIGHT_STEP:'Höhensprung',
  SAMPLING_GAP:'Messlücke',GLB_INVALID:'Ungültiges 3D-Modell',DISCONNECTED:'Anschluss fehlt',GRADE:'Starkes Gefälle oder Steigung',
  TURN:'Enge Kurve',BUILDING:'Gebäude im Fahrstreifen',STRUCTURE:'Brücke oder Tunnel',UNTESTABLE:'Keine Messung'}
export const label=p=>names[p.code]||p.code
export const critical=p=>blocking.has(p.code)
export function inspectCase(net,row,reference,context){
  const params=new URLSearchParams({way:row.way})
  if(!reference)params.set('segment','1')
  const {ids,title}=resolve(net,params)
  const name=row.name||title
  function section(nodes){
    const route=sample(net,nodes)
    const draft={name,points:nodes.map(id=>[...xy(net,id),0]),width:6}
    return {draft,analysis:inspectRoute(route,6,context)}
  }
  const whole=section(ids),base=whole.analysis
  const fold=base.issues.find(i=>i.code==='FOLD')
  const splitCandidates=fold?base.issues.filter(i=>i.code==='TURN'&&Math.abs(i.s-fold.s)<20)
    .sort((a,b)=>Math.abs(a.s-fold.s)-Math.abs(b.s-fold.s)):[]
  let proposal=null
  for(const bend of splitCandidates){
    const index=ids.indexOf(base.route[bend.index][4]-1)
    if(index<=0||index>=ids.length-1||bend.s<5||base.length-bend.s<5)continue
    try{
      const parts=[section(ids.slice(0,index+1)),section(ids.slice(index))]
      if(parts.some(p=>p.analysis.issues.some(critical)))continue
      for(const p of parts)roadBuffers(p.analysis)
      const hints=parts.flatMap(({analysis:a},k)=>a.issues.map(i=>({...i,s:i.s+(k?bend.s:0),status:'warn'})))
      const structural=row.issues.filter(i=>i.code==='STRUCTURE')
      if(row.issues.some(i=>i.code==='DISCONNECTED'||i.code==='UNTESTABLE'))continue
      proposal={parts,s:bend.s,angle:bend.delta,hints:[...structural,...hints].sort((a,b)=>a.s-b.s),
        probes:parts.reduce((n,p)=>n+p.analysis.checked,0)}
      break
    }catch{continue}
  }
  return {row,reference,name,params,whole,base,proposal}
}

function crc32(data){
  let crc=-1
  for(const byte of data){
    crc^=byte
    for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)
  }
  return (crc^-1)>>>0
}

// Small, uncompressed UTF-8 ZIP. Names are internal constants, timestamps fixed.
function zip(files){
  const chunks=[],directory=[],encoder=new TextEncoder()
  let offset=0,central=0
  for(const [file,value] of files){
    const name=encoder.encode(file),bytes=value instanceof Uint8Array?value:encoder.encode(value)
    const crc=crc32(bytes)
    function header(isCentral){
      const size=isCentral?46:30,body=new Uint8Array(size+name.length),d=new DataView(body.buffer)
      const w=(p,v)=>d.setUint16(p,v,true),l=(p,v)=>d.setUint32(p,v,true)
      const j=isCentral?6:4
      l(0,isCentral?0x02014b50:0x04034b50)
      if(isCentral){w(4,20);l(42,offset)}
      w(j,20);w(j+2,0x800);w(j+8,33);l(j+10,crc);l(j+14,bytes.length);l(j+18,bytes.length);w(j+22,name.length)
      body.set(name,size)
      return body
    }
    const local=header(false),dir=header(true)
    chunks.push(local,bytes);directory.push(dir)
    offset+=local.length+bytes.length
    central+=dir.length
  }
  const tail=new Uint8Array(22),end=new DataView(tail.buffer)
  end.setUint32(0,0x06054b50,true)
  end.setUint16(8,files.length,true);end.setUint16(10,files.length,true)
  end.setUint32(12,central,true);end.setUint32(16,offset,true)
  return new Blob([...chunks,...directory,tail],{type:'application/zip'})
}

export function evidence(item,split,url){
  const {row,base,proposal,name,whole}=item
  const variant=split&&proposal
  const parts=variant?proposal.parts:[whole]
  const issues=variant?proposal.hints:row.issues
  const files=[['original.geojson',JSON.stringify(geo(whole.draft))]]
  const deck=parts.map(({analysis:a,draft},i)=>{
    const stem='road-'+(i+1)
    const record={length:a.length,probes:a.checked,origin:a.plan.origin,offset:roadOffset(a.plan,base.plan.origin),
      model:null,geometry:stem+'.geojson',measurements:stem+'.json'}
    files.push([record.geometry,JSON.stringify(geo(draft))],[record.measurements,JSON.stringify({...a.run,credit,issues:a.issues})])
    if(!issues.some(critical)){
      // These are independently testable strips. A welded junction requires a host-specific rebuild.
      const glb=roadGLB(a,name+' '+(i+1))
      record.model=stem+'.glb';files.push([record.model,glb])
    }
    return record
  })
  const review={schema:'wuppermap/review/1',name,way:row.way,scope:item.reference?'connected':'segment',credit,url,
    width:6,axes:base.plan.axes,crs:'EPSG:25832 / NHN',original:row.issues,
    splitAt:variant?proposal.s:null,issues,parts:deck}
  const text=['# '+name,'',url,'','OSM '+row.way+' · '+base.length.toFixed(2)+' m · Modellbreite 6 m',
    variant?'Zwei getrennte Fahrbahnmodelle. Den gemeinsamen Knoten und die Übergänge vor der Übernahme in der Ziel-Engine prüfen.':
      'Ausgangsmodell der Straßenprüfung. Bei kritischen Befunden enthält das Paket nur Geometrie und Messdaten.',
    '',...deck.map((d,i)=>'- Abschnitt '+(i+1)+' · '+d.probes+' Messungen · Versatz XYZ in m ['+d.offset.map(v=>v.toFixed(4)).join(', ')+']'),
    '','## Befunde',...issues.map(i=>'- '+label(i)+' · '+i.s.toFixed(1)+' m'+(i.delta==null?'':' · '+i.delta.toFixed(2)+(i.code==='GRADE'?' %':i.code==='TURN'?'°':' m'))),
    ...(issues.length?[]:['Keine Auffälligkeiten in diesem Modelltest.']),'','Richtungen und Anschlüsse in der Ziel-Engine separat prüfen. Die Höhen stammen aus dem Geländemodell. Messungen sind keine reale Testfahrt.',
    '','EPSG:25832 · NHN · '+base.plan.axes,credit,'https://www.openstreetmap.org/copyright','https://opendatacommons.org/licenses/odbl/1-0/']
  files.push(['review.json',JSON.stringify(review,null,2)],['Bericht.md',text.join('\n')+'\n'])
  return zip(files)
}
