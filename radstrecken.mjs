import {clean,length,road,sample} from './network.mjs'
import {inspectRoute} from './draft.mjs'
import {critical} from './handoff.mjs'
import {readSurface,repairEngine} from './repair-core.mjs'
import {roadGLB} from './road-glb.mjs'

// Keep every individual way selectable, even when a street has several arms.
// Only shared nodes identify nearby streets. A crossing bridge is not a turn.
export function streets(net){
  const ways=net.roads.filter(road),names=new Map()
  for(const [name,,,,ids] of ways)if(name)for(const id of ids){
    if(!names.has(id))names.set(id,new Set())
    names.get(id).add(name)
  }
  const list=[]
  for(const [title,,way,flags,ids] of ways){
    const metres=length(net,ids)
    if(metres<4)continue
    const nearby=new Set()
    for(const id of ids)for(const other of names.get(id)??[])if(other!==title)nearby.add(other)
    const cross=[...nearby],name=title||'OSM '+way
    const near=cross.length>1?cross[0]+' · '+cross.at(-1):cross[0]??''
    const spelled=clean(name.toLowerCase().replaceAll('ä','ae').replaceAll('ö','oe').replaceAll('ü','ue'))
    list.push({way,name,metres,near,structure:!!(flags&3),term:clean(name),spelled})
  }
  return list
}

export function searchStreets(list,query,max=8){
  const q=clean(String(query)).replace(/^(?:osm|#)(?=\d)/,'')
  if(!q)return []
  const byId=/^\d+$/.test(q)
  const full=q.endsWith('str')?q+'asse':q
  const matches=[]
  for(const item of list){
    const {term,spelled,way}=item
    const id=String(way)
    if(byId){
      if(id.startsWith(q))matches.push({item,rank:id===q?0:1})
    }else if(term.includes(q)||spelled.includes(q)){
      const exact=term===full||spelled===full
      const prefix=term.startsWith(q)||spelled.startsWith(q)
      matches.push({item,rank:exact?0:prefix?1:2})
    }
  }
  matches.sort((a,b)=>a.rank-b.rank||b.item.metres-a.item.metres||a.item.way-b.item.way)
  return matches.slice(0,max).map(m=>m.item)
}

// Reuse the city-wide building and junction indices across selections.
const engines=new WeakMap()
export function prepareStreet(net,way){
  const w=net.roads.find(r=>r[2]===Number(way)&&road(r))
  if(!w)throw Error('Straße im Datensatz nicht gefunden.')
  const route=sample(net,w[4]),width=6,metres=route.at(-1)[3]
  if(metres<4)throw Error('Für den Testfahrer mindestens 4 m wählen.')
  const before={key:'original',label:'Original',route,width,triangles:null}
  // The driver can test 4 m links. The repair workshop starts at 5 m.
  if(metres<5||!inspectRoute(route,width).issues.some(critical))return {before,options:[]}
  if(!engines.has(net))engines.set(net,repairEngine(net))
  const {results,winner,name}=engines.get(net).inspect({way:w[2]})
  // Only proposals which passed the network, shape and GLB gates have runs.
  // Keep the remaining driving failures visible as comparisons, never winners.
  const options=results.filter(p=>p.runs).map(p=>{
    const a=p.analysis
    const {triangles}=readSurface(roadGLB(a,name).buffer,a)
    return {key:p.key,label:p.title,route:a.route,width:a.plan.width,triangles,
      clean:p.clean,shift:p.shift,winner:p===winner}
  })
  options.sort((a,b)=>Number(b.winner)-Number(a.winner)||b.clean-a.clean||a.shift-b.shift)
  return {before,options}
}
