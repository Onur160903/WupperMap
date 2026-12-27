import {readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {pathToFileURL} from 'node:url'
import {parseArgs} from 'node:util'
import {decode} from './network.mjs'
import {credit} from './draft.mjs'
import {workshop,batchRows,assess,repairTotals} from './stadtwerk-repair.mjs'
import {networkIndex,suite,drivePath,compareRoute} from './stadtwerk-routes.mjs'

const read=f=>readFileSync(new URL(f,import.meta.url))
const json=f=>JSON.parse(read(f))
export function load(){
  const meta=json('city/manifest.json')
  const unpack=k=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[k].map(f=>read('city/'+f)))))
  return {...unpack('net'),meta,blocks:unpack('blocks'),ground:decode(unpack('ground'))}
}

export function build(net){
  const evaluate=workshop(net)
  const rows=batchRows(net,json('stadtcheck-baseline.json'),json('repairs.json')).map(row=>assess(row,evaluate))
  const steps=rows.filter(r=>!r.known&&r.code==='STEP').slice(0,20)
  const routes=suite(net,networkIndex(net))
  const runs=routes.flatMap(r=>r.runs)
  const totals={runs:runs.length,checks:runs.reduce((n,r)=>n+r.checks,0)}
  for(const key of ['pass','warn','fail'])totals[key]=runs.filter(r=>r.status===key).length
  return {schema:'wuppermap/stadtwerk-city/1',source:net.meta.sources.streets,credit,modelOnly:true,
    origin:[360000,5668000],crs:'EPSG:25832',repair:repairTotals(rows),first20:repairTotals(steps),totals,rows,routes}
}
function main(){
  const flag={type:'boolean'},arg={type:'string'}
  const {values:v}=parseArgs({options:{way:arg,from:arg,to:arg,limit:arg,profile:arg,offset:arg,wet:flag,compare:arg,
    check:flag,write:flag,summary:flag}})
  const net=load()
  if(v.way!==undefined){
    if(Object.keys(v).length!==1)throw Error('Für Einzelprüfung nur --way angeben.')
    return workshop(net)(Number(v.way)).report
  }
  if(v.from!==undefined||v.to!==undefined){
    if(v.check||v.write||v.summary)throw Error('Für Streckentests --from, --to und Fahrbedingungen verwenden.')
    const index=networkIndex(net)
    const result=drivePath(net,index.path(Number(v.from),Number(v.to)),{limit:Number(v.limit??30),
      profile:v.profile??'reference',wet:!!v.wet,offset:Number(v.offset??0)})
    return v.compare?compareRoute(JSON.parse(readFileSync(v.compare)),result):result
  }
  if(Object.keys(v).some(k=>!['check','write','summary'].includes(k))||v.check&&v.write)
    throw Error('Für die Stadt --check oder --write und optional --summary verwenden.')
  const data=build(net)
  const {routes,rows,...totals}=data
  if(v.check&&JSON.stringify(json('stadtwerk.json'))!==JSON.stringify(data))throw Error('Stadtwerk-Ergebnisse weichen ab.')
  if(v.write){
    // One row per road and reference path. Keep future reviews local to the changed roads.
    const lines=list=>list.map(x=>JSON.stringify(x)).join(',\n')
    writeFileSync(new URL('stadtwerk.json',import.meta.url),JSON.stringify(totals).slice(0,-1)+
      ',"rows":[\n'+lines(rows)+'\n],"routes":[\n'+lines(routes)+'\n]}\n')
  }
  return v.check||v.summary||v.write?totals:data
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  try{console.log(JSON.stringify(main()))}
  catch(e){console.error(e.message);process.exitCode=1}
}
