import {metres,xy,road,sample} from './network.mjs'
import {streets} from './radstrecken.mjs'
import {course,wheels} from './trial.mjs'
import {pilot} from './pilot.mjs'
import {credit} from './draft.mjs'

// Each centre is the point halfway along the horizontal polyline. Using a
// node halfway down the array would bias the sample toward dense curves.
function halfway(net,ids,length){
  let left=length/2
  for(let i=1;i<ids.length;i++){
    const d=metres(net,ids[i-1],ids[i])
    if(d&&d>=left){
      const [x,y]=xy(net,ids[i-1]),[u,v]=xy(net,ids[i])
      return [x+(u-x)*left/d,y+(v-y)*left/d]
    }
    left-=d
  }
  throw Error('Ungültige Streckenlänge.')
}

export function areaIndex(net){
  const raw=new Map(net.roads.filter(road).map(w=>[w[2],w[4]]))
  const list=streets(net)
  const entries=list.map(({way,name,metres,structure})=>{
    const ids=raw.get(way)
    return {way,name,structure,ids,centre:halfway(net,ids,metres)}
  })
  return {list,entries}
}

export function selection(index,{way=35111852,n='100',limit=30,weather='dry'}={}){
  const anchor=index.entries.find(r=>r.way===Number(way))
  if(!anchor)throw Error('Dieser Abschnitt ist im Radcheck nicht verfügbar.')
  if(!['25','100','250','1km','city'].includes(String(n)))throw Error('Unbekannter Prüfumfang.')
  if(![30,50,70].includes(Number(limit))||!['wet','dry'].includes(weather))
    throw Error('Unbekannte Fahrbedingungen.')
  const [x,y]=anchor.centre
  // Keep the requested road first even if two ways share a midpoint.
  const order=index.entries.map(r=>({
    entry:r,distance:Math.hypot(r.centre[0]-x,r.centre[1]-y)
  })).sort((a,b)=>a.distance-b.distance||Number(b.entry===anchor)-Number(a.entry===anchor)||a.entry.way-b.entry.way)
  const roads=n==='city'?order:n==='1km'?order.filter(r=>r.distance<=1000):order.slice(0,Number(n))
  const conditions={way:anchor.way,n:String(n),limit:Number(limit),weather}
  return {conditions,roads,anchor}
}

export function replayUrl(way,{limit,weather}){
  return 'radcheck.html?'+new URLSearchParams({way,limit,weather})
}

const precise=v=>+v.toFixed(4)
export function inspectWay(net,{entry,distance},conditions){
  const {way,name,structure,ids}=entry
  const row={way,name,structure,distance:precise(distance),replay:replayUrl(way,conditions)}
  // Capture the first failing tick. A pilot event can acquire more wheels on
  // later ticks, so event.wheels alone cannot reproduce the Radcheck stop.
  let fault=null,warning=null
  const run=pilot(course(sample(net,ids),6),{
    limit:conditions.limit,wet:conditions.weather==='wet',
    onTick({hits,time,s,codes,x,y}){
      if(fault)return
      const i=hits.findIndex(h=>h.code)
      const at={time,s:precise(s)}
      if(i>=0){
        const {code,hit,reference,x,y}=hits[i]
        fault={...at,code,wheel:wheels[i],hit,reference,x:precise(x),y:precise(y)}
      }else if(codes.includes('STOP')){
        fault={...at,code:'STOP',x:precise(x),y:precise(y)}
      }else if(!warning&&codes.length){
        warning={...at,code:codes[0],x:precise(x),y:precise(y)}
      }
    }
  })
  const {status,finished,metres,checks,elapsed}=run
  return {...row,status,finished,metres,checks,elapsed,first:fault??warning}
}

export function areaReport(net,selection,rows){
  if(rows.length!==selection.roads.length||rows.some((r,i)=>r.way!==selection.roads[i].entry.way))
    throw Error('Die Prüfliste ist unvollständig.')
  const totals={pass:0,warn:0,fail:0,checks:0,metres:0}
  for(const row of rows){
    totals[row.status]++
    totals.checks+=row.checks
    totals.metres+=row.metres
  }
  totals.metres=precise(totals.metres)
  return {
    schema:'wuppermap/area/1',credit,source:net.meta.sources.streets,
    crs:'EPSG:25832',origin:[360000,5668000],model:'pilot/1',direction:'stored',
    width:6,...selection.conditions,totals,rows
  }
}
