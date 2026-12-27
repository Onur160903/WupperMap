import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {decode} from './network.mjs'
import {vehicleStudy} from './fahrzeugtest-core.mjs'
import {credit} from './draft.mjs'

// The public repair index supplies only the list of affected way IDs.
// Recompute the proposals and compare the reference scan with the pilot.
const read=f=>readFileSync(new URL(f,import.meta.url))
const meta=JSON.parse(read('city/manifest.json'))
const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(f=>read('city/'+f)))))
const net={...load('net'),meta,blocks:load('blocks'),ground:decode(load('ground'))}
const {rows}=JSON.parse(read('repairs.json'))
const result={schema:'wuppermap/vehicle-batch/1',credit,modelOnly:true,limit:30,wet:false,
  count:rows.length,pass:0,review:0,rejected:0,empty:0,proposals:0,scans:0,rows:[]}
for(const [way] of rows){
  const r=vehicleStudy(net,{way,limit:result.limit,wet:result.wet})
  const best=r.candidates[0],verdict=best?.verdict??'empty'
  result[verdict]++
  result.proposals+=r.candidates.length
  for(const entry of [r.before,...r.candidates.filter(c=>c.runs)]){
    const run=entry.runs.find(t=>!t.reverse&&t.limit===result.limit&&t.wet===result.wet)
    const s=entry.scan.profiles.reference
    if(run.checks!==s.checks||run.finished!==entry.scan.finished||
       Boolean(s.errors)!==run.codes.some(code=>['OUT','MISS','STEP'].includes(code)))
      throw Error('Referenzprüfung weicht vom Piloten ab · '+way+' · '+(entry.key||'Original'))
    result.scans++
  }
  result.rows.push({way,name:r.name,verdict,recommended:r.recommended,first:best?.key??null,
    reason:best?.reason||r.empty,issues:best?.issues??r.before.issues})
}
if(process.argv.includes('--summary'))delete result.rows
console.log(JSON.stringify(result,null,2))
