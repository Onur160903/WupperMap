import {road,xy,length,elevation} from './network.mjs'
import {dist,geo,inspectRoute,credit} from './draft.mjs'

const mix=(x,y,t)=>x+(y-x)*t
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))
const label=w=>w[0]||({motorway:'Autobahn',motorway_link:'Auffahrt',trunk:'Schnellstraße',
  service:'Zufahrt',residential:'Wohnstraße'}[w[1]]||'Straße')
const kind=w=>w[3]&1?'bridge':w[3]&2?'tunnel':'ground'
const valid=w=>road(w)&&w[4].length>1
export const deckDefault=7919918
export function deckWays(net){
  return net.roads.filter(w=>valid(w)&&(w[3]&3)&&length(net,w[4])>0)
    .map(w=>({id:w[2],kind:kind(w),name:label(w),length:length(net,w[4])}))
    .sort((a,b)=>a.name.localeCompare(b.name,'de')||b.length-a.length)
}

// Only continue over shared OSM nodes on the same road. No invented straight
// ramps across a junction, a second structure or a missing road section.
function approach(net,way,ids,joints){
  const out=[],seen=new Set(ids)
  let end=ids.at(-1),d=0
  while(d<160){
    const choices=[]
    for(const w of joints.get(end)||[]){
      if(kind(w)!=='ground'||w[0]!==way[0]||w[1]!==way[1])continue
      const i=w[4].indexOf(end)
      for(const to of [w[4][i-1],w[4][i+1]])if(to!==undefined&&!seen.has(to))choices.push(to)
    }
    if(choices.length!==1)break
    const to=choices[0],p=xy(net,to)
    d+=dist(xy(net,end),p)
    if(d>0)out.push(p)
    seen.add(to);end=to
  }
  return out
}

function cross(a,b,c,d){
  const dx=b[0]-a[0],dy=b[1]-a[1],u=d[0]-c[0],v=d[1]-c[1]
  const den=dx*v-dy*u
  if(Math.abs(den)<1e-8)return null
  const x=c[0]-a[0],y=c[1]-a[1]
  const t=(x*v-y*u)/den,r=(x*dy-y*dx)/den
  if(t<0||t>1||r<0||r>1)return null
  return t
}

function trace(net,points,limit=Infinity){
  const rows=[]
  let s=0
  function add(x,y){
    x=Math.round(10*x)/10;y=Math.round(10*y)/10
    const d=rows.length?dist([x,y],rows.at(-1)):0
    if(rows.length&&!d)return
    s+=d
    rows.push([x,y,elevation(net.ground,x,y),s])
  }
  add(...points[0])
  for(let i=1;i<points.length&&s<limit;i++){
    const a=points[i-1],b=points[i],d=dist(a,b)
    if(!d)continue
    const span=Math.min(limit-s,d),steps=Math.ceil(span/4)
    for(let j=1;j<=steps;j++){
      const t=span/d*j/steps
      add(mix(a[0],b[0],t),mix(a[1],b[1],t))
    }
    if(span<d)break
  }
  return rows
}

export function deckSite(net,id){
  const way=net.roads.find(w=>w[2]===id&&valid(w)&&(w[3]&3))
  if(!way)throw Error('Kein markiertes Bauwerk unter dieser Weg-ID.')
  const ids=way[4],line=ids.map(i=>xy(net,i)),raw=trace(net,line)
  const span=raw.at(-1)[3]
  if(!span)throw Error('Dieser Weg hat keine Ausdehnung.')
  const x=line.map(p=>p[0]),y=line.map(p=>p[1])
  const xmin=Math.min(...x),xmax=Math.max(...x),ymin=Math.min(...y),ymax=Math.max(...y)
  const joints=new Map(),cuts=[],stations=[0]
  for(let i=1;i<line.length;i++)stations.push(stations[i-1]+dist(line[i-1],line[i]))
  const ratio=span/stations.at(-1)
  for(const w of net.roads){
    if(w===way||!valid(w))continue
    const refs=w[4]
    let c=xy(net,refs[0])
    for(let i=0;i<refs.length;i++){
      const node=refs[i],q=xy(net,node)
      if(Math.min(Math.abs(q[0]-line[0][0])+Math.abs(q[1]-line[0][1]),
        Math.abs(q[0]-line.at(-1)[0])+Math.abs(q[1]-line.at(-1)[1]))<350){
        if(!joints.has(node))joints.set(node,[])
        joints.get(node).push(w)
      }
      const a=c;c=q
      if(!i||Math.max(a[0],q[0])<xmin||Math.min(a[0],q[0])>xmax||
        Math.max(a[1],q[1])<ymin||Math.min(a[1],q[1])>ymax)continue
      for(let j=1;j<line.length;j++){
        const t=cross(line[j-1],line[j],a,q)
        if(t===null)continue
        const joint=t===0?ids[j-1]:t===1?ids[j]:null
        if(joint!==null&&(joint===node||joint===refs[i-1]))continue
        const s=mix(stations[j-1],stations[j],t)*ratio
        if(cuts.some(k=>k.id===w[2]&&Math.abs(k.s-s)<.1))continue
        const x=mix(line[j-1][0],line[j][0],t),y=mix(line[j-1][1],line[j][1],t)
        cuts.push({id:w[2],name:label(w),kind:kind(w),s,x,y,ground:elevation(net.ground,x,y),
          line:refs.map(k=>xy(net,k))})
      }
    }
  }
  cuts.sort((a,b)=>a.s-b.s)
  const left=approach(net,way,[...ids].reverse(),joints),right=approach(net,way,ids,joints)
  return {id,name:label(way),kind:kind(way),span,raw,left,right,cuts,
    timestamp:net.meta?.sources?.streets}
}

export const deckDefaults={shift:0,ramp:65,width:6,target:4.5,slab:.8}
export function deckModel(net,site,input={}){
  const settings={...deckDefaults,...input}
  for(const [k,a,b] of [['shift',-25,25],['ramp',0,160],['width',3,14],['target',2,8],['slab',.2,3]]){
    const v=settings[k]
    if(!Number.isFinite(v)||v<a||v>b)throw RangeError('Ungültiger Modellwert für '+k)
  }
  const {shift,ramp,target,width,slab}=settings
  const {raw,span,kind,id,name}=site
  const start=raw[0],end=raw.at(-1),sign=kind==='bridge'?1:-1
  const grade=(end[2]-start[2])/span
  const z=s=>start[2]+s*grade+shift
  function join(anchor,path,dir){
    const points=trace(net,[anchor,...path],ramp)
    const len=points.at(-1)[3]
    if(!len)return []
    const finish=points.at(-1)[2],entry=anchor[2]+shift
    // Cubic Hermite matches deck grade at the abutment and terrain height
    // at the outer end, with a bounded estimate for the terrain tangent.
    const prev=points.at(-2)
    const slope=clamp((finish-prev[2])/(len-prev[3]),-.14,.14)
    return points.slice(1).map(([x,y,g,d])=>{
      const t=d/len,u=1-t
      const height=mix(entry,finish,t*t*(3-2*t))+len*t*u*(u*dir*grade-t*slope)
      return [x,y,height,dir<0?-d:span+d,g]
    })
  }
  const left=join(start,site.left,-1).reverse(),right=join(end,site.right,1)
  const rows=[...left,...raw.map(([x,y,g,s])=>[x,y,z(s),s,g]),...right]
  const ramps=[Math.abs(rows[0][3]),rows.at(-1)[3]-span]
  const route=rows.map(([x,y,h,s])=>[x,y,h,s+ramps[0]])
  const cuts=site.cuts.map(({s,ground,kind:other,...rest})=>{
    const available=other==='ground'?sign*(z(s)-ground)-slab:null
    return {...rest,s,ground,kind:other,available,deck:z(s),
      status:available===null?'unknown':available<target?'conflict':'model'}
  })
  const known=cuts.filter(c=>c.available!==null).sort((a,b)=>a.available-b.available)
  const critical=known[0]||cuts[0]
  const station=critical?.s??span/2
  const peak=Math.max(...rows.slice(1).map((p,i)=>100*Math.abs((p[2]-rows[i][2])/(p[3]-rows[i][3]))))
  const maxOffset=Math.max(...rows.map(p=>Math.abs(p[2]-p[4])))
  const compatible=maxOffset<=40&&route.at(-1)[3]>=5&&rows.every(([x,y])=>x>=100&&x<=23900&&y>=100&&y<=19900)
  const recommended=known.length?clamp(shift+sign*Math.ceil(Math.max(0,target-known[0].available)*10)/10,-25,25):null
  const draft={name:(name+' · '+(sign===1?'Brücke':'Tunnel')+' '+id).slice(0,80),width,
    points:rows.map(([x,y,h,,g])=>[x,y,h-g])}
  const review={schema:'wuppermap/structure/1',credit,sourceTime:site.timestamp,id,name,kind,
    basis:'OSM axis, 20 m DGM terrain. Linear chord and cubic approaches. Model only. No surveyed road elevations.',
    span,settings,ramps,peakGradePercent:peak,maxOffset,compatible,
    crossings:cuts.map(({line,x,y,s,...q})=>({...q,s:s+ramps[0],east:360000+x,north:5668000+y}))}
  return {rows,route,cuts,critical,station,ramps,peak,compatible,recommended,draft,review,settings}
}

export function deckAnalysis(model){
  const analysis=inspectRoute(model.route,model.settings.width)
  analysis.plan.structure=model.review
  return analysis
}
export function deckLine(model){
  if(!model.compatible)throw Error('Außerhalb der Werkstattgrenzen. GLB oder Prüfplan verwenden.')
  const line=geo(model.draft)
  line.properties.structure=model.review
  return line
}
