import {loadCity} from './network.mjs'
import {streets,searchStreets} from './radstrecken.mjs'
import {vehicles} from './fahrzeugtest-core.mjs'
import {profile,street,scan,drive} from './fahrwerk-core.mjs'

let city,section,roads
self.onmessage=async({data:{id,search,setup,key,edits,custom}})=>{
  try{
    city??=loadCity(true)
    const net=await city
    if(search!=null){
      roads??=streets(net)
      self.postMessage({id,results:searchStreets(roads,search,6)})
      return
    }
    const p=profile(key,edits)
    if(setup){
      const road=street(net,setup)
      section=road
      const {track,...meta}=road
      self.postMessage({id,meta:{...meta,origin:track.route[0],length:track.length,triangles:track.triangles}})
    }
    const configs=[p,...(setup?Object.keys(vehicles).filter(k=>k!==key).map(k=>profile(k,custom?.[k])):[])]
    for(const config of configs)self.postMessage({id,p:config,scan:scan(section,config)})
    for(const config of configs){
      try{
        self.postMessage({id,p:config,drive:drive(section,config)})
      }catch(e){self.postMessage({id,p:config,drive:{error:e.message}})}
    }
    self.postMessage({id,done:true})
  }catch(e){self.postMessage({id,error:e.message})}
}
