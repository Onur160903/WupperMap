import {readFileSync as read} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {decode,model,road} from './network.mjs'
import {importLine} from './import.mjs'
import {credit} from './draft.mjs'
import {course,autoRun,recording} from './trial.mjs'

const json=path=>JSON.parse(read(path,'utf8').replace(/^\uFEFF/,''))
function options(args){
  const q=new URLSearchParams()
  for(let i=0;i<args.length;i++){
    const flag=args[i]
    if(!/^--(way|from|part|draft|segment|wet|gap)$/.test(flag)||q.has(flag.slice(2)))
      throw Error('Usage: node drive-check.mjs [--way ID [--from ID] | --draft route.geojson] [--segment] [--part N] [--wet] [--gap]')
    const key=flag.slice(2)
    if(['wet','gap','segment'].includes(key))q.set(key,'1')
    else{
      const value=args[++i]
      if(!value||value.startsWith('--')||(key!=='draft'&&!/^\d+$/.test(value)))throw Error('Invalid '+flag)
      q.set(key,value)
    }
  }
  if((q.has('way')&&q.has('draft'))||((q.has('from')||q.has('segment'))&&!q.has('way'))||
     (q.has('from')&&q.has('segment'))||(q.has('part')&&!q.has('draft')&&!q.has('way')))
    throw Error('Conflicting or incomplete route options.')
  return q
}
function load(q){
  if(!q.has('way')&&!q.has('draft'))return json('data.json')
  const meta=json('city/manifest.json')
  const unpack=k=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[k].map(p=>read('city/'+p)))))
  let net={meta,...unpack('net'),blocks:[],ground:decode(unpack('ground'))}
  if(q.has('draft')){
    net=importLine(net,json(q.get('draft')))
    q.set('way','-1')
  }
  if(q.has('from')&&!net.roads.some(w=>w[2]===Number(q.get('from'))&&road(w)))throw Error('Start way not found.')
  const [data]=model(net,q)
  if(q.has('part')&&Number(q.get('part'))!==data.part)throw Error('Section index out of bounds.')
  return data
}
try{
  const q=options(process.argv.slice(2)),data=load(q)
  const wet=q.has('wet')
  const road=course(data.route,data.width??6,q.has('gap'))
  if(road.length<2.65)throw Error('Section too short for the wheelbase.')
  const sim=autoRun(road,wet)
  const report=recording(sim,data,data.title||'Westkotter Straße',wet?'Regen':'Abend',true)
  console.log(JSON.stringify({credit,...report}))
  process.exitCode=report.finished&&!report.events.length?0:1
}catch(e){
  console.error(e.message)
  process.exitCode=2
}
