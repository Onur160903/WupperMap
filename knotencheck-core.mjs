import {road,xy,metres,sample} from './network.mjs'
import {turnPath} from './junction.mjs'
import {faces,borders} from './surface.mjs'
import {rayIndex,wheels} from './trial.mjs'
import {credit,fromWay,inspectDraft} from './draft.mjs'
import {repairEngine} from './repair-core.mjs'
import {compareConnection} from './connection.mjs'
import {makePlan} from './tracks.mjs'
import {seamReport} from './seam.mjs'

// Each physical exit is identified by its neighbour, not its name or way ID.
// Split through roads at the shared node so that both ends have their own mesh.
function makeArm(net,w,index,step){
  const [name,,way,flags,ids]=w,id=ids[index],to=ids[index+step]
  const [x,y]=xy(net,id),[u,v]=xy(net,to),d=Math.hypot(u-x,v-y)
  if(d===0)throw Error('Zwei benachbarte Punkte haben dieselbe Position.')
  const dx=(u-x)/d,dy=(y-v)/d
  const bearing=(Math.atan2(dx,-dy)*180/Math.PI+360)%360
  const chain=[id,to]
  let length=d
  for(let k=index+step*2;length<20&&ids[k]!=null&&ids[k]!==id;k+=step){
    length+=metres(net,chain.at(-1),ids[k])
    chain.push(ids[k])
  }
  const route=sample(net,chain)
  const edges=borders(route,6),triangles=faces(route,edges)
  // Only the two cells adjacent to the junction enter the seam measurement.
  const end=route.slice(0,2),sides=edges.slice(0,2)
  const reverse=end.slice().reverse().map(([x,y,z,s])=>[x,y,z,end[1][3]-s])
  const reversed=sides.slice().reverse().map(([left,right])=>[right,left])
  const incoming={route:reverse,edges:reversed,plan:makePlan(reverse,reversed,6)}
  const outgoing={route:end,edges:sides,plan:makePlan(end,sides,6)}
  return {to:to+1,way,name:name||'OSM '+way,dx,dy,bearing,structure:!!(flags&3),
    endpoint:index===0||index===ids.length-1,starts:index===0,span:length,
    incoming,outgoing,edges,triangles,hit:rayIndex(triangles)}
}

// Keep edge geometry separate from the sampled wheel hits. A pair of
// triangles can have a gaping outside edge even when every wheel found floor.
function seam(site,i,j){
  const a=site.arms[i].incoming,b=site.arms[j].outgoing
  try{
    const data=seamReport({base:a,proposal:{s:a.route.at(-1)[3],parts:[{analysis:a},{analysis:b}]}})
    const {centerGap,leftOpen,rightOpen,overlapArea}=data
    const side=leftOpen>=rightOpen?'left':'right'
    const chord=[data.a[side],data.b[side]].map(([x,,z])=>
      [x+data.origin[0]-360000-site.x,z-data.origin[1]+5668000+site.y])
    return {centerGap,leftOpen,rightOpen,overlapArea,chord}
  }catch(error){
    return {error:error.message}
  }
}

// turnPath uses local screen coordinates (+y south). Wheel rays use the city's
// east/north frame instead. The very same wheel position tests both surfaces.
export function trace(site,i,j){
  const path=turnPath(site,i,j)
  return path.points.map(([x,y,s],frame)=>{
    const a=path.at(s-.1),b=path.at(s+.1)
    const yaw=Math.atan2(b[0]-a[0],a[1]-b[1]),sin=Math.sin(yaw),cos=Math.cos(yaw)
    const probes=wheels.map((wheel,k)=>{
      const f=k<2?1.32:-1.32,r=k%2===0?-.8:.8
      const east=site.x+x+sin*f+cos*r,north=site.y-y+cos*f-sin*r
      let pair=null,all=null,top=null
      site.arms.forEach((arm,n)=>{
        const z=arm.hit(east,north)
        if(z===null)return
        if((n===i||n===j)&&(pair===null||z>pair))pair=z
        if(all===null||z>all){all=z;top=arm.label}
      })
      return {frame,wheel,east,north,pair,all,top,central:Math.hypot(east-site.x,north-site.y)<=3}
    })
    return {x,y,s,yaw,probes}
  })
}

function measure(site,i,j){
  const probes=trace(site,i,j).flatMap(f=>f.probes)
  const open=probes.filter(p=>p.all===null)
  const covered=probes.filter(p=>p.pair===null&&p.all!==null)
  const lift=probes.filter(p=>p.pair!==null&&p.all>p.pair)
    .sort((a,b)=>(b.all-b.pair)-(a.all-a.pair))[0]
  const distance=p=>Math.hypot(p.east-site.x,p.north-site.y)
  const focus=open.find(p=>p.central)??covered.find(p=>p.central)??
    [...open,...covered].sort((a,b)=>distance(a)-distance(b))[0]??lift??null
  return {from:site.arms[i].label,to:site.arms[j].label,
    probes:probes.length,pairMissing:covered.length+open.length,open:open.length,
    covered:covered.length,centralOpen:open.filter(p=>p.central).length,
    centralCovered:covered.filter(p=>p.central).length,maxLift:lift?lift.all-lift.pair:0,
    seam:seam(site,i,j),focus}
}

export function checkWay(net,way){
  const selected=net.roads.find(w=>w[2]===way&&road(w))
  if(!selected)throw Error('Kein passender Straßenabschnitt im Stadtnetz.')
  const ids=selected[4],nodes=new Map(ids.map(id=>[id,new Map()]))
  for(const w of net.roads){
    if(!road(w))continue
    w[4].forEach((id,index)=>{
      const exits=nodes.get(id)
      if(!exits)return
      for(const step of [-1,1]){
        const to=w[4][index+step]
        if(to==null||to===id)continue
        if(!exits.has(to)||w===selected)exits.set(to,{w,index,step})
      }
    })
  }
  const sites=[],skipped=[]
  for(const [id,exits] of nodes){
    const raw=[...exits.values()]
    if(raw.length<2||raw.length===2&&raw.every(a=>a.w===selected))continue
    try{
      const [x,y]=xy(net,id)
      const arms=raw.map(a=>makeArm(net,a.w,a.index,a.step)).sort((a,b)=>a.bearing-b.bearing)
      arms.forEach((a,i)=>{a.label=String.fromCharCode(65+i)})
      const site={node:id+1,x,y,arms,radius:7,moves:[],position:
        id===ids.at(-1)?'Ende':id===ids[0]?'Anfang':'Innen'}
      for(let i=0;i<arms.length;i++)for(let j=0;j<arms.length;j++)
        if(i!==j)site.moves.push(measure(site,i,j))
      sites.push(site)
    }catch(error){
      skipped.push({node:id+1,reason:error.message})
    }
  }
  return {schema:'wuppermap/knotencheck/1',modelOnly:true,way,name:selected[0]||'OSM '+way,
    credit,source:net.meta.sources.streets,crs:'EPSG:25832',origin:[360000,5668000],
    axes:'east, north, elevation (NHN), metres',width:6,sites,skipped}
}

// Independent optional replay of a compatible repaired endpoint. This uses
// actual exported GLB surfaces and the existing simulator, not the cubic path.
export function replay(net,report,site,move){
  const source=site.arms.find(a=>a.label===move.from)
  const target=site.arms.find(a=>a.label===move.to)
  if(site.position!=='Ende'||source.way!==report.way||target.way===report.way||!target.endpoint)
    throw Error('Die Anschlussfahrt braucht das Wegende und einen anschließenden Endpunkt.')
  const engine=repairEngine(net),item=engine.inspect({way:report.way})
  const result=compareConnection(net,item,target.way,engine.context)
  const next=fromWay(net,new URLSearchParams({way:target.way,segment:1}))
  if(result.next.reverse)next.points.reverse()
  next.width=result.width
  const a=item.winner.analysis,b=inspectDraft(net,next,engine.context)
  const seam=seamReport({base:a,proposal:{s:a.length,parts:[item.winner,{analysis:b}]}})
  const runs=group=>group.map(({reverse,wet,limit,status,miss,codes})=>({reverse,wet,limit,status,miss,codes,
    otherHits:miss?site.arms.filter(a=>a!==source&&a!==target)
      .map(a=>({arm:a.label,height:a.hit(miss.x,miss.y)})).filter(a=>a.height!==null):[]}))
  return {node:site.node,from:move.from,to:move.to,variant:result.variant,issues:result.issues,seam,
    separate:runs(result.separate),continuous:runs(result.continuous)}
}

export function serializable(report){
  return {...report,sites:report.sites.map(site=>({...site,
    arms:site.arms.map(({incoming,outgoing,edges,triangles,hit,...meta})=>meta)}))}
}
