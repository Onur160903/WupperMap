import {areaIndex,inspectWay} from './gebiet-core.mjs'
import {credit} from './draft.mjs'

const settings={schema:'wuppermap/city-wheel-check/1',model:'pilot/1',direction:'stored',
  limit:30,weather:'dry',width:6,crs:'EPSG:25832'}
const cm=n=>+n.toFixed(2)
const counts=()=>({pass:0,warn:0,fail:0})

// No anchor here. Losing the demo street must produce a removal, not abort
// an otherwise valid scan. Compare stable OSM way numbers across snapshots.
export function scan(net){
  const totals={...counts(),checks:0}
  const entries=areaIndex(net).entries.sort((a,b)=>a.way-b.way)
  const rows=entries.map(entry=>{
    const {way,status,first,checks}=inspectWay(net,{entry,distance:0},settings)
    totals[status]++
    totals.checks+=checks
    const row={way,status}
    if(first){
      const {code,wheel,s,x,y}=first
      row.first={code,wheel,s:cm(s),x:cm(x),y:cm(y)}
    }
    return row
  })
  return { ...settings,origin:[360000,5668000],source:net.meta.sources.streets,credit,totals,rows }
}

export function validate(data){
  if(Object.keys(settings).some(k=>data?.[k]!==settings[k])||
     JSON.stringify(data.origin)!=='[360000,5668000]'||typeof data.source!=='string'||
     !Array.isArray(data.rows)||!data.rows.length)
    throw Error('Ungültige Referenz oder abweichende Prüfbedingungen.')
  const seen=new Set(),sum=counts()
  for(const {way,status,first} of data.rows){
    if(!Number.isSafeInteger(way)||way<1||seen.has(way)||!Object.hasOwn(sum,status))
      throw Error('Doppelter oder ungültiger Abschnitt in der Referenz.')
    seen.add(way)
    sum[status]++
    if(status==='pass'?!first:first&&[first.s,first.x,first.y].every(Number.isFinite)&&first.s>=0&&(
      status==='warn'?['STEER','GRIP'].includes(first.code):
      first.code==='STOP'||(['MISS','OUT','STEP'].includes(first.code)&&['VL','VR','HL','HR'].includes(first.wheel))
    ))continue
    throw Error('Ungültiger erster Befund für OSM '+way+'.')
  }
  if(Object.keys(sum).some(key=>sum[key]!==data.totals?.[key])||
     !Number.isSafeInteger(data.totals.checks)||data.totals.checks<1)
    throw Error('Summen der Referenz stimmen nicht.')
  return data
}

export function changes(before,after){
  const previous=new Map(validate(before).rows.map(r=>[r.way,r]))
  const diff={newFailures:[],fixed:[],moved:[],removed:[],newWarnings:[],clearedWarnings:[],addedClean:[]}
  for(const row of validate(after).rows){
    const was=previous.get(row.way)
    previous.delete(row.way)
    const pair={way:row.way,before:was??null,after:row}
    if(row.status==='fail'&&(was?.status!=='fail'||(was.first.code==='STOP'&&row.first.wheel)))
      diff.newFailures.push(pair)
    else if(was?.status==='fail'&&row.status!=='fail')diff.fixed.push(pair)
    else if(row.status==='warn'&&was?.status!=='warn')diff.newWarnings.push(pair)
    else if(was?.status==='warn'&&row.status==='pass')diff.clearedWarnings.push(pair)
    else if(!was)diff.addedClean.push(pair)
    else if(['code','wheel','s','x','y'].some(k=>was.first?.[k]!==row.first?.[k]))diff.moved.push(pair)
  }
  for(const was of previous.values())diff.removed.push({way:was.way,before:was,after:null})
  return diff
}

// Assign each way to exactly one square. A long street can cross several
// squares. Its first finding matters more than the centre of its geometry.
export function cityIndex(net,baseline){
  const {entries,list}=areaIndex(net)
  const rows=validate(baseline).rows
  if(baseline.source!==net.meta.sources.streets||rows.length!==entries.length)
    throw Error('Straßennetz und Prüfergebnisse haben unterschiedliche Stände.')
  const results=new Map(rows.map(r=>[r.way,r]))
  const sections=entries.map((entry,i)=>{
    const row=results.get(entry.way)
    if(!row)throw Error('Fehlendes Ergebnis für OSM '+entry.way+'.')
    const point=row.first?[row.first.x,row.first.y]:entry.centre
    const x=Math.floor(point[0]/1000),y=Math.floor(point[1]/1000)
    return {...list[i],...row,ids:entry.ids,centre:entry.centre,point,x,y,grid:String.fromCharCode(65+x)+(y+1)}
  })
  return {sections,byWay:new Map(sections.map(row=>[row.way,row]))}
}

export function priorities(sections,filter='all'){
  const cells=new Map()
  for(const row of sections){
    if(filter!=='all'&&filter!==row.status)continue
    const {grid,x,y}=row
    if(!cells.has(grid))cells.set(grid,{grid,x,y,...counts(),items:[]})
    const cell=cells.get(grid)
    cell[row.status]++
    cell.items.push(row)
  }
  const rank={fail:0,warn:1,pass:2}
  const order=[...cells.values()].sort((a,b)=>b.fail-a.fail||b.warn-a.warn||b.pass-a.pass||
    a.x-b.x||a.y-b.y)
  for(const cell of order){
    cell.items.sort((a,b)=>rank[a.status]-rank[b.status]||
      Number(a.name.startsWith('OSM '))-Number(b.name.startsWith('OSM '))||a.way-b.way)
  }
  return order
}
