import {readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {isDeepStrictEqual} from 'node:util'
import {decode} from './network.mjs'
import {unpackRelease} from './release-core.mjs'
import {splitTrial,differences} from './observations.mjs'
import {pilotComparison,pilotWay} from './pilot.mjs'
import {seamReport} from './seam.mjs'
import {junctions} from './junction.mjs'
import {deckWays} from './deck.mjs'

const file=f=>new URL(f,import.meta.url)
const read=f=>readFileSync(file(f))
const json=f=>JSON.parse(read(f))
const meta=json('city/manifest.json')
const load=k=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[k].map(p=>read('city/'+p)))))
const net={...load('net'),meta,ground:decode(load('ground')),blocks:load('blocks')}
const city=unpackRelease(JSON.parse(gunzipSync(read('city/release.json.gz'))))
const batch=json('pilot.json')
const structures=deckWays(net)
const totals={cases:0,needsJoin:0,originalFails:0,bothClean:0,bothFinished:0,checks:0}
let example
function check(item){
  const seam=seamReport(item)
  const {original,parts,finishAll,cleanAll}=pilotComparison(item,{limit:50,wet:false})
  totals.cases++
  if(seam.needsJoin)totals.needsJoin++
  if(original.status==='fail')totals.originalFails++
  if(cleanAll)totals.bothClean++
  if(finishAll)totals.bothFinished++
  totals.checks+=[original,...parts].reduce((n,r)=>n+r.checks,0)
  if(item.reference&&item.row.way===477145551){
    const first=original.events.find(e=>e.code==='MISS')
    example={way:item.row.way,reference:true,firstMissM:first?.s??null,stopM:original.events.find(e=>e.code==='STOP')?.s??null,travelM:original.travel,
      original:original.status,parts:parts.map(p=>p.status),seamDriven:false,splitM:seam.s,
      leftOpenM:seam.leftOpen,rightOpenM:seam.rightOpen,overlapM2:seam.overlapArea}
  }
}
const trial=splitTrial(net,city,check)
// Save the first blocking station so a small phone report needs no city pack.
const cases=batch.rows.filter(r=>r.status==='fail').map(({way,name,finished})=>{
  const {run}=pilotWay(net,way,{segment:true,limit:batch.limit,wet:batch.wet})
  const first=run.events.find(e=>['MISS','OUT','STEP','STOP'].includes(e.code))
  if(!first||run.status!=='fail'||finished!==run.finished)throw Error('Pilot result changed for '+way)
  return {way,name,finished,code:first.code,s:first.s}
}).sort((a,b)=>a.finished-b.finished||a.s-b.s)
const report={schema:'wuppermap/pulse/1',credit:city.credit,scope:'model-only',city:city.summary,
  network:{junctions:junctions(net).length,bridges:structures.filter(w=>w.kind==='bridge').length,
    tunnels:structures.filter(w=>w.kind==='tunnel').length},
  repairs:json('repairs.json').totals,
  pilot:{...batch.summary,wet:batch.wet,limitKmh:batch.limit,cases},
  splitTrial:{...totals,...differences(city,trial).counts.repaired,seamDriven:false},example}
if(process.argv.includes('--check')){
  if(!isDeepStrictEqual(json('pulse.json'),report))throw Error('Stale pulse.json. Run node pulse.mjs and review the differences.')
}else writeFileSync(file('pulse.json'),JSON.stringify(report,null,2)+'\n')
