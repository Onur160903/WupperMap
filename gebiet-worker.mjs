import {loadCity,neighbourhood,xy} from './network.mjs'
import {areaIndex,selection,inspectWay,areaReport} from './gebiet-core.mjs'

// Keep the full city and the 20 Hz simulation off the UI thread.
let latest=0
async function check(net,index,{id,params}){
  latest=id
  const area=selection(index,params)
  const rows=[]
  for(const item of area.roads){
    rows.push(inspectWay(net,item,area.conditions))
    if(rows.length%20===0){
      postMessage({type:'progress',id,done:rows.length,total:area.roads.length})
      await new Promise(resolve=>setTimeout(resolve,0))
      if(latest!==id)return
    }
  }
  const lines=area.roads.map(({entry})=>entry.ids.map(i=>xy(net,i)))
  const centres=area.roads.map(({entry})=>entry.centre)
  const [x,y]=area.anchor.centre
  let extent=0
  for(const line of lines)for(const [u,v] of line)
    extent=Math.max(extent,Math.abs(x-u),Math.abs(y-v))
  const {cx,cy,data}=neighbourhood(net,[x,y],Math.ceil((extent+400)/20)*20)
  const report=areaReport(net,area,rows)
  postMessage({type:'result',id,report,map:{cx,cy,data,lines,centres}})
}

loadCity(true).then(net=>{
  const index=areaIndex(net)
  self.onmessage=({data})=>check(net,index,data).catch(e=>postMessage({type:'error',id:data.id,message:e.message}))
  postMessage({type:'ready',list:index.list})
}).catch(()=>postMessage({type:'error',message:'Stadtdaten konnten nicht geladen werden. Bitte lade die Seite neu.'}))
