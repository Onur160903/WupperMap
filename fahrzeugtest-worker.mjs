import {loadCity} from './network.mjs'
import {streets,searchStreets} from './radstrecken.mjs'
import {vehicleStudy} from './fahrzeugtest-core.mjs'

let city
self.onmessage=async({data:{id,query,settings}})=>{
  try{
    city??=loadCity(true).then(net=>({net,list:streets(net)}))
    const {net,list}=await city
    if(query!==undefined)self.postMessage({id,results:searchStreets(list,query)})
    else self.postMessage({id,report:vehicleStudy(net,settings)})
  }catch(e){
    self.postMessage({id,error:e.message})
  }
}
