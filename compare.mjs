import {readFile} from 'node:fs/promises'
import {compareRuns} from './tracks.mjs'
import {probeObj} from './mesh.mjs'

async function read(path){
  const data=await readFile(path,'utf8')
  return JSON.parse(data.replace(/^\uFEFF/,''))
}
try{
  const args=process.argv.slice(2)
  if(args.length!==2)throw Error('Usage: node compare.mjs before.json after.json|road.obj')
  const before=await read(args[0])
  const after=/\.obj$/i.test(args[1])?
    probeObj(before.plan,await readFile(args[1],'utf8')):await read(args[1])
  const result=compareRuns(before,after)
  if(after.source==='obj')result.triangles=after.triangles
  console.log(JSON.stringify(result,null,2))
  process.exitCode=result.ok?0:1
}catch(err){
  console.error(err.message)
  process.exitCode=2
}
