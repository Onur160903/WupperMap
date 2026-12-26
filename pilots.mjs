import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {decode} from './network.mjs'
import {pilotWay,pilotBatch} from './pilot.mjs'

try{
  const args=process.argv.slice(2),opts={}
  function usage(){
    throw Error('Usage: node pilots.mjs [--count N | --way ID [--segment] [--gap]] [--wet] [--limit KMH] [--strict]')
  }
  while(args.length){
    const arg=args.shift()
    if(!/^--(way|count|wet|limit|gap|segment|strict)$/.test(arg))usage()
    const key=arg.slice(2)
    if(Object.hasOwn(opts,key))usage()
    if(['wet','gap','segment','strict'].includes(key))opts[key]=true
    else{
      if(!/^\d+$/.test(args[0]))usage()
      opts[key]=Number(args.shift())
      if(!Number.isSafeInteger(opts[key])||!opts[key])usage()
    }
  }
  if(opts.way&&opts.count||!opts.way&&(opts.gap||opts.segment))usage()
  const read=f=>readFileSync(new URL('./city/'+f,import.meta.url))
  const meta=JSON.parse(read('manifest.json'))
  const unpack=k=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[k].map(read))))
  const net={...unpack('net'),ground:decode(unpack('ground'))}
  const out=opts.way?pilotWay(net,opts.way,opts).run:pilotBatch(net,opts.count,opts)
  console.log(JSON.stringify(out))
  if(opts.strict&&(out.status==='fail'||out.summary?.fail))process.exitCode=1
}catch(e){
  console.error(e.message)
  process.exitCode=2
}
