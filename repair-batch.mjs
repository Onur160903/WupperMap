import {readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {isDeepStrictEqual} from 'node:util'
import {decode} from './network.mjs'
import {unpackRelease} from './release-core.mjs'
import {repairEngine,batch,report,bundle} from './repair-core.mjs'
import {compareConnection} from './connection.mjs'

const file=f=>new URL(f,import.meta.url)
const read=f=>readFileSync(file(f))
const meta=JSON.parse(read('city/manifest.json'))
const load=k=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[k].map(p=>read('city/'+p)))))
const net={...load('net'),meta,ground:decode(load('ground')),blocks:load('blocks')}
const city=unpackRelease(JSON.parse(gunzipSync(read('city/release.json.gz'))))
const args=process.argv.slice(2)
try{
  if(args[0]==='--way'&&(args.length===2||args.length===4&&['--zip','--connect'].includes(args[2]))){
    const row=city.rows.find(r=>r.way===Number(args[1])&&r.status==='fail')
    if(!row)throw Error('Choose a critical individual way from repairs.json.')
    const engine=repairEngine(net),item=engine.inspect(row)
    if(args[2]==='--zip'){
      if(!item.winner)throw Error('No eligible candidate. ZIP not created.')
      writeFileSync(args[3],new Uint8Array(await bundle(item).arrayBuffer()),{flag:'wx'})
    }
    const result=args[2]==='--connect'?compareConnection(net,item,Number(args[3]),engine.context):report(item)
    console.log(JSON.stringify(result,null,2))
  }else if(!args.length||args.length===1&&['--write','--check'].includes(args[0])){
    const result=batch(net,city)
    if(args[0]==='--write')writeFileSync(file('repairs.json'),JSON.stringify(result)+'\n')
    if(args[0]==='--check'&&!isDeepStrictEqual(result,JSON.parse(read('repairs.json'))))
      throw Error('The published proposals differ from a fresh run.')
    console.log(JSON.stringify(result.totals))
  }else throw Error('node repair-batch.mjs [--write | --check | --way ID [--zip NEW_PATH | --connect NEXT_ID]]')
}catch(e){
  console.error(e.message)
  process.exitCode=1
}
