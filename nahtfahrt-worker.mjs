import {suspension} from './nahtfahrt-cannon.mjs'
self.onmessage=({data:{after,specs}})=>{
  try{
    for(const [index,spec] of specs.entries())self.postMessage({index,result:suspension(after,spec)})
  }catch(error){self.postMessage({error:error.message})}
}
