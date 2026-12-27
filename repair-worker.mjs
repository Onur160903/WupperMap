import {batch} from './repair-core.mjs'
import {loadCity} from './network.mjs'
import {readSnapshot} from './observations.mjs'

self.onmessage=async()=>{
  try{
    const [net,release]=await Promise.all([loadCity(true),fetch('city/release.json.gz').then(r=>r.blob()).then(readSnapshot)])
    const result=batch(net,release,(done,total)=>postMessage({done,total}))
    postMessage({result})
  }catch{postMessage({error:true})}
}
