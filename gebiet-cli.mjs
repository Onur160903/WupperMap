import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {parseArgs} from 'node:util'
import {decode} from './network.mjs'
import {areaIndex,selection,inspectWay,areaReport} from './gebiet-core.mjs'

try{
  const {values:{summary,strict,...params}}=parseArgs({options:{
    way:{type:'string'},n:{type:'string'},limit:{type:'string'},weather:{type:'string'},
    summary:{type:'boolean'},strict:{type:'boolean'}
  }})
  const read=f=>readFileSync(new URL('city/'+f,import.meta.url))
  const meta=JSON.parse(read('manifest.json'))
  const load=k=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[k].map(read))))
  const net={...load('net'),meta,ground:decode(load('ground'))}
  const area=selection(areaIndex(net),params)
  const rows=area.roads.map(road=>inspectWay(net,road,area.conditions))
  const report=areaReport(net,area,rows)
  console.log(JSON.stringify(summary?report.totals:report,null,2))
  if(strict&&report.totals.fail>0)process.exitCode=1
}catch(error){
  console.error(error.message)
  process.exitCode=2
}
