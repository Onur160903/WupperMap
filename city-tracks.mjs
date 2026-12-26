import {readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {strict as assert} from 'node:assert'
import {decode,road,sample} from './network.mjs'
import {inspectRoute,surroundings,credit} from './draft.mjs'

const file='city/tracks.json'
const meta=JSON.parse(readFileSync('city/manifest.json'))
const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(name=>readFileSync('city/'+name)))))
const net={...load('net'),ground:decode(load('ground')),blocks:load('blocks')}
const context=surroundings(net)
const summary={credit,width:6,wheelTrack:1.6,ways:0,probes:0,counts:{},flags:[],folds:[]}
for(const [name,,way,,ids] of net.roads.filter(road)){
  const a=inspectRoute(sample(net,ids),summary.width,context)
  summary.ways++
  summary.probes+=a.checked
  for(const key of new Set(a.issues.map(p=>p.code)))summary.counts[key]=(summary.counts[key]||0)+1
  const hits=a.issues.filter(p=>p.lane)
  if(hits.length){
    const severe=hits.filter(p=>p.code==='CLEARANCE'||p.code==='NO_SURFACE')
    const worst=(severe.length?severe:hits).reduce((a,b)=>Math.abs(a.delta??Infinity)>=Math.abs(b.delta??Infinity)?a:b)
    summary.flags.push({way,name,s:worst.s,lane:worst.lane,code:worst.code,delta:worst.delta==null?null:+worst.delta.toFixed(5),
      lanes:[...new Set(hits.map(p=>p.lane))]})
  }
  const fold=a.issues.find(p=>p.code==='FOLD')
  if(fold)summary.folds.push({way,name,s:+fold.s.toFixed(5)})
}
summary.flags.sort((a,b)=>Math.abs(b.delta??Infinity)-Math.abs(a.delta??Infinity)||a.way-b.way)
console.log('City wheel tracks',summary.ways,summary.probes,summary.counts,summary.flags.length)
if(process.argv.includes('--update'))writeFileSync(file,JSON.stringify(summary,null,2)+'\n')
else assert.deepEqual(summary,JSON.parse(readFileSync(file)),'Inspect city track changes before updating')
