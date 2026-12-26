import {readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {road,sample,decode} from './network.mjs'
import {sampleRoad} from './surface.mjs'
import {strict as assert} from 'node:assert'

const meta=JSON.parse(readFileSync('city/manifest.json'))
const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(name=>readFileSync('city/'+name)))))
const net={...load('net'),ground:decode(load('ground'))}
assert.equal(net.roads.length,meta.ways)
assert.equal(net.nodes.length,meta.nodes*2)
assert.equal(net.ground.length,1200000)
assert.equal(load('blocks').length,meta.buildings)
const report={ways:0,metres:0,probes:0,structures:0,flags:[]}
for(const w of net.roads.filter(road)){
  report.ways++
  if(w[3]&3)report.structures++
  const flag=(code,s=0)=>report.flags.push({way:w[2],name:w[0],code,s:Math.round(s)})
  try{
    const points=sample(net,w[4])
    if(points.length<2){flag('ZERO_LENGTH');continue}
    report.metres+=points.at(-1)[3]
    const {report:r}=sampleRoad(points)
    report.probes+=r.checked
    if(!r.ok)flag(r.issues[0].code,r.issues[0].s)
  }catch(e){flag(e.message)}
}
report.metres=Math.round(report.metres)
console.log({...report,flags:report.flags.length},report.flags.slice(0,4))
if(process.argv.includes('--update'))writeFileSync('city/report.json',JSON.stringify(report,null,2)+'\n')
else assert.deepEqual(report,JSON.parse(readFileSync('city/report.json')),'Inspect changes before refreshing the baseline')
