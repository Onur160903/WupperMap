import {loadCity} from './network.mjs'
import {workshop,assess,repairTotals} from './stadtwerk-repair.mjs'
import {networkIndex,suite} from './stadtwerk-routes.mjs'
import {credit} from './draft.mjs'

self.onmessage=async({data})=>{
  try{
    const net=await loadCity(true)
    const result={schema:'wuppermap/stadtwerk-batch/1',source:net.meta.sources.streets,credit,modelOnly:true,
      origin:[360000,5668000],crs:'EPSG:25832'}
    if(data.rows){
      const evaluate=workshop(net)
      result.rows=data.rows.map((row,i)=>{
        const output=assess(row,evaluate)
        self.postMessage({done:i+1})
        return output
      })
      result.repair=repairTotals(result.rows)
    }else result.routes=suite(net,networkIndex(net))
    self.postMessage({result})
  }catch(error){self.postMessage({error:error.message})}
}
