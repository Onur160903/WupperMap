import {borders,faces,intersect} from './surface.mjs'
import {geographic,importLine} from './import.mjs'
import {road,xy,resolve,sample} from './network.mjs'
import {makePlan,runPlan,analyseRun} from './tracks.mjs'

export const credit='© OpenStreetMap contributors (ODbL 1.0) · Geobasis NRW (dl-de/zero-2-0)'
export const blank=()=>({name:'Eigener Entwurf',points:[],width:6})
export const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
export const roundPoint=([x,y,z=0])=>[Math.round(x*10)/10,Math.round(y*10)/10,z]
export function fromWay(net,params){
  const {ids,title}=resolve(net,params)
  const points=[]
  for(const id of ids){
    const p=xy(net,id)
    if(!points.length||dist(p,points.at(-1))>0)points.push([...p,0])
  }
  if(points.length<2)throw Error('Keine verbundene Strecke.')
  return {name:title.slice(0,80),points,width:6}
}
export function fromGeo(net,json){
  const n=importLine(net,json),{name,width,offsets}=n.draft
  return {name,width,points:n.roads.at(-1)[4].map((id,i)=>[...xy(n,id),offsets[i]])}
}
export function geo(draft){
  return {type:'Feature',properties:{credit,wuppermap:{name:draft.name,width:draft.width,
    offsets:draft.points.map(p=>p[2])}},geometry:{type:'LineString',coordinates:draft.points.map(geographic)}}
}

const cell=32
function bins(){
  const map=new Map()
  const key=(i,j)=>i*10000+j
  return {
    add(a,b,c,d,value){
      for(let i=Math.floor(a/cell);i<=Math.floor(c/cell);i++)
        for(let j=Math.floor(b/cell);j<=Math.floor(d/cell);j++){
          const k=key(i,j)
          if(!map.has(k))map.set(k,[])
          map.get(k).push(value)
        }
    },
    get(x,y){return map.get(key(Math.floor(x/cell),Math.floor(y/cell)))||[]}
  }
}
function contains(ring,x,y){
  let inside=false
  for(let i=1,j=ring.length-2;i<ring.length;j=i,i+=2){
    const a=ring[i],b=ring[i+1],u=ring[j],v=ring[j+1]
    if((b>y)!==(v>y)&&x<(u-a)*(y-b)/(v-b)+a)inside=!inside
  }
  return inside
}
export function surroundings(net){
  const buildings=bins(),junctions=bins(),seen=new Set()
  for(const ring of net.blocks){
    let x=Infinity,y=Infinity,u=-Infinity,v=-Infinity
    for(let i=1;i<ring.length;i+=2){
      x=Math.min(x,ring[i]);y=Math.min(y,ring[i+1])
      u=Math.max(u,ring[i]);v=Math.max(v,ring[i+1])
    }
    buildings.add(x,y,u,v,ring)
  }
  for(const way of net.roads)if(road(way))for(const id of way[4]){
    if(seen.has(id))continue
    seen.add(id)
    const p=xy(net,id),[x,y]=p
    junctions.add(x-12,y-12,x+12,y+12,p)
  }
  return {
    inside(x,y){return buildings.get(x,y).some(ring=>contains(ring,x,y))},
    nearby(p,r=12){
      let nearest=null
      for(const q of junctions.get(...p)){
        const d=dist(q,p)
        if(d<=r){nearest=q;r=d}
      }
      return nearest
    }
  }
}

function probeMesh(route,edges,plan){
  const grid=bins()
  for(const tri of faces(route,edges)){
    const [a,b,c]=tri
    grid.add(Math.min(a[0],b[0],c[0]),Math.min(a[1],b[1],c[1]),
      Math.max(a[0],b[0],c[0]),Math.max(a[1],b[1],c[1]),tri)
  }
  const run=runPlan(plan,({lane,index:i})=>{
    const p=route[i]
    const edge=edges[i][lane==='left'?0:1],t=lane==='center'?0:1.6/plan.width
    const x=p[0]+(edge[0]-p[0])*t,y=p[1]+(edge[1]-p[1])*t
    let best=null
    for(const tri of grid.get(x,y)){
      const z=intersect(x,y,tri)
      if(z!==null&&(best===null||z>best))best=z
    }
    return best===null?null:+(best-route[0][2]).toFixed(5)
  })
  return {...run,source:'generated-strip'}
}

export function inspectDraft(net,draft,context){
  const {width,points}=draft
  if(points.length<2||points.length>5000)throw Error('2 bis 5.000 Punkte wählen.')
  let length=0
  for(const [i,p] of points.entries()){
    if(!Array.isArray(p)||p.length!==3||!p.every(Number.isFinite)||p[0]<100||p[0]>23900||p[1]<100||p[1]>19900||Math.abs(p[2])>40)
      throw Error('Punkt außerhalb des Geländerasters.')
    if(i){
      const d=dist(points[i-1],p)
      if(d<.05)throw Error('Zwei Punkte liegen aufeinander.')
      length+=d
    }
  }
  if(length<5||length>50000)throw Error('Streckenlänge zwischen 5 m und 50 km wählen.')
  if(!Number.isFinite(width)||width<3||width>14)throw Error('Breite zwischen 3 m und 14 m wählen.')
  const nodes=points.flatMap(([x,y])=>[x*10,y*10])
  const route=sample({nodes,ground:net.ground},points.map((_,i)=>i),points.map(p=>p[2]))
  return inspectRoute(route,width,context)
}

// City-wide scans also include short junction links below the drawing minimum.
export function inspectRoute(route,width=6,context){
  const length=route.at(-1)[3]
  let edges
  try{edges=borders(route,width)}catch{throw Error('Die Linie kehrt um 180° um. Verschiebe oder entferne den Wendepunkt.')}
  const plan=makePlan(route,edges,width)
  const run=probeMesh(route,edges,plan)
  const report=analyseRun(run)
  const issues=[...report.issues]
  const grades=[0]
  let steepest=0
  function flag(code,i,delta){
    issues.push({code,s:route[i][3],index:i,delta})
  }
  const buildingHits=[]
  for(let i=0;i<route.length;i++){
    const p=route[i]
    const hit=!!context&&[p,...edges[i]].some(q=>context.inside(q[0],q[1]))
    buildingHits.push(hit)
    if(hit&&!buildingHits[i-1])flag('BUILDING',i)
    if(!i)continue
    const a=route[i-1]
    const grade=100*(p[2]-a[2])/(p[3]-a[3])
    grades.push(grade)
    if(Math.abs(grade)>Math.abs(steepest))steepest=grade
    if(Math.abs(grade)>14&&Math.abs(grades[i-1])<=14)flag('GRADE',i,grade)
    if(i<route.length-1){
      const b=route[i+1]
      const cos=((p[0]-a[0])*(b[0]-p[0])+(p[1]-a[1])*(b[1]-p[1]))/(dist(a,p)*dist(b,p))
      const turn=Math.acos(Math.max(-1,Math.min(1,cos)))*180/Math.PI
      if(turn>65)flag('TURN',i,turn)
    }
    const [l,r]=edges[i-1],[u,v]=edges[i]
    const signed=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0])
    if(signed(l,r,u)<=0||signed(r,v,u)<=0)flag('FOLD',i)
  }
  issues.sort((a,b)=>a.s-b.s)
  return {route,edges,plan,run,grades,steepest,buildingHits,length,issues,checked:report.checked}
}

// OBJ vertex pairs alternate left and right. Preserve the same diagonal used by faces().
export function obj({edges,route}){
  const [x,y,z]=route[0]
  const rows=['# '+credit,'# metres, X east Y up Z south','# EPSG:25832 '+(360000+x)+' '+(5668000+y)+' '+z,'o WupperMap']
  for(const e of edges)for(const p of e)rows.push('v '+[p[0]-x,p[2]-z,y-p[1]].map(n=>n.toFixed(5)).join(' '))
  for(const [,,,s] of route)rows.push('vt 0 '+(s/5).toFixed(5),'vt 1 '+(s/5).toFixed(5))
  const f=(...ids)=>rows.push('f '+ids.map(i=>i+'/'+i).join(' '))
  for(let i=1;i<edges.length*2-1;i+=2){f(i,i+1,i+2);f(i+1,i+3,i+2)}
  return rows.join('\n')+'\n'
}

export function closest(points,p){
  let best={d:Infinity}
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],x=b[0]-a[0],y=b[1]-a[1]
    const t=Math.max(0,Math.min(1,((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y||1)))
    const q=[a[0]+t*x,a[1]+t*y,a[2]+t*(b[2]-a[2])]
    const d=dist(q,p)
    if(d<best.d)best={d,i,q}
  }
  return best
}
