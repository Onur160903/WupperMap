import {readFileSync,writeFileSync} from 'node:fs'
import {gzipSync,gunzipSync} from 'node:zlib'
import {decode} from './network.mjs'
import {scanRelease,packRelease,unpackRelease,compareReleases} from './release-core.mjs'

function scan(){
  const read=name=>readFileSync(new URL('./city/'+name,import.meta.url))
  const meta=JSON.parse(read('manifest.json'))
  const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(read))))
  const net={...load('net'),meta,ground:decode(load('ground')),blocks:load('blocks')}
  if(net.roads.length!==meta.ways||net.nodes.length!==meta.nodes*2||
    net.ground.length!==1200000||net.blocks.length!==meta.buildings)throw Error('Incomplete city data')
  return scanRelease(net)
}

function snapshot(path){
  const bytes=readFileSync(path==='-'?0:path)
  return unpackRelease(JSON.parse(gunzipSync(bytes,{maxOutputLength:32000000})))
}

function main(args){
  const [mode,file,other]=args
  if(args.length===0||mode==='--json'&&args.length===1){
    const data=scan()
    console.log(JSON.stringify(mode==='--json'?data:data.summary))
    return
  }
  if(mode==='--write'&&args.length===2&&file.endsWith('.json.gz')){
    const packed=packRelease(scan())
    const {summary}=unpackRelease(packed)
    const bytes=gzipSync(JSON.stringify(packed),{level:9})
    writeFileSync(file,bytes)
    console.log(JSON.stringify({bytes:bytes.length,summary}))
    return
  }
  if(mode==='--check'&&args.length===2||mode==='--compare'&&args.length===3){
    const before=snapshot(file),after=other?snapshot(other):scan()
    const result=compareReleases(before,after)
    console.log(JSON.stringify({summary:after.summary,...result}))
    if(!result.ok)process.exitCode=1
    return
  }
  throw Error('Usage: node release.mjs [--json | --write report.json.gz | --check baseline.json.gz | --compare baseline.json.gz candidate.json.gz]')
}

try{main(process.argv.slice(2))}
catch(e){console.error(e.message);process.exitCode=2}
