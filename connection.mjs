import {road} from './network.mjs'
import {credit,fromWay,inspectDraft,surroundings} from './draft.mjs'
import {roadGLB} from './road-glb.mjs'
import {crossesBorder,drives,readSurface} from './repair-core.mjs'

// Only shared node IDs establish a connection. A nearby road or an interior
// junction would require a different course. Prefer the original way direction.
export function connections(net,item){
  if(!item?.winner)return []
  const source=net.roads.find(w=>w[2]===item.way&&road(w))
  if(!source)return []
  const end=source[4].at(-1),options=[]
  for(const w of net.roads){
    if(w[2]===item.way||!road(w))continue
    const [name,,way,,ids]=w
    if(ids[0]!==end&&ids.at(-1)!==end)continue
    options.push({way,name:name||'OSM '+way,reverse:ids[0]!==end})
  }
  return options.sort((a,b)=>a.reverse-b.reverse||a.way-b.way)
}

function surface(analysis,name){
  if(crossesBorder(analysis.edges))throw Error('Die Fahrbahnränder der Teststrecke kreuzen sich.')
  return readSurface(roadGLB(analysis,name).buffer,analysis).triangles
}

export function compareConnection(net,item,way,context){
  if(!item?.winner)throw Error('Für diesen Weg gibt es keinen geprüften Vorschlag.')
  const option=connections(net,item).find(c=>c.way===way)
  if(!option)throw Error('Dieser Weg schließt nicht direkt am Endknoten an.')
  // The city pack decodes to a 1200 x 1000 Int16 grid. Check alternate grids
  // for missing values before the mesh builder treats a NaN as a bad bend.
  const {ground}=net
  if(ground?.length!==1200000||(!(ground instanceof Int16Array)&&!ground.every(Number.isFinite)))
    throw Error('Die Geländehöhen für die Anschlussfahrt fehlen oder sind unvollständig.')
  const first=item.winner.draft
  const next=fromWay(net,new URLSearchParams({way,segment:1}))
  if(option.reverse)next.points.reverse()
  next.width=first.width
  if(!next.points[0].every((v,i)=>v===first.points.at(-1)?.[i]))
    throw Error('Der Vorschlag endet nicht am gemeinsamen Netzknoten.')

  if(!context&&!Array.isArray(net.blocks))throw Error('Die Gebäudegrundrisse für die Streckenprüfung fehlen.')
  context??=surroundings(net)
  const inspect=d=>inspectDraft(net,d,context)
  const a=inspect(first),b=inspect(next)
  const full=inspect({...first,points:[...first.points,...next.points.slice(1)]})
  // Both comparisons drive the same continuous route without a reset. Only
  // the triangles change. No third arm can silently cover an open seam.
  const incoming=surface(a,first.name),outgoing=surface(b,next.name)
  const separate=[...incoming,...outgoing]
  const continuous=surface(full,first.name)
  // Keep the original decoded vertices for the junction plan. A triangle can
  // span the viewport even when all its vertices are outside the crop.
  const [x,y]=a.route.at(-1),radius=6
  const crop=tris=>tris.filter(t=>![0,1].some(i=>{
    const c=i?y:x
    return t.every(p=>p[i]<c-radius)||t.every(p=>p[i]>c+radius)
  }))
  return {schema:'wuppermap/connection/1',modelOnly:true,credit,source:net.meta.sources.streets,
    way:item.way,variant:item.winner.key,next:option,width:first.width,
    crs:'EPSG:25832',origin:[360000,5668000],axes:'east, north, elevation (NHN), metres',
    plan:{x,y,radius,incoming:crop(incoming),outgoing:crop(outgoing),continuous:crop(continuous)},
    separate:drives(full,separate,{recordMiss:true}),continuous:drives(full,continuous,{recordMiss:true}),
    length:full.length,at:a.length,issues:full.issues.map(p=>p.code)}
}
