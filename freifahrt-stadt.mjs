// Metres east and north from the city pack origin. The local terrain is one
// continuous height field, including at bridges. No extra graph edges are made.
import {road,major,xy,elevation} from './network.mjs'

const clamp=(v,lo,hi)=>Math.max(lo,Math.min(v,hi))
const inside=(x,y)=>x>=10&&y>=10&&x<23990&&y<19990

// Each box can cross several cells. A query stamp avoids allocating a Set
// every physics tick and keeps large buildings and long roads unique.
function grid(size){
  const cells=new Map()
  let stamp=0,minI=Infinity,minJ=Infinity,maxI=-Infinity,maxJ=-Infinity
  const cell=x=>Math.floor(x/size)
  function add(data,x,y,u,v){
    const box={data,x,y,u,v,seen:0}
    minI=Math.min(minI,cell(x));minJ=Math.min(minJ,cell(y))
    maxI=Math.max(maxI,cell(u));maxJ=Math.max(maxJ,cell(v))
    for(let i=cell(x);i<=cell(u);i++)for(let j=cell(y);j<=cell(v);j++){
      const key=i+10000*j
      if(!cells.has(key))cells.set(key,[])
      cells.get(key).push(box)
    }
  }
  function line(data,r){
    const {a,b}=data
    add(data,Math.min(a[0],b[0])-r,Math.min(a[1],b[1])-r,
      Math.max(a[0],b[0])+r,Math.max(a[1],b[1])+r)
  }
  function polygon(data,p,start){
    let x=Infinity,y=Infinity,u=-Infinity,v=-Infinity
    for(let i=start;i<p.length;i+=2){
      x=Math.min(x,p[i]);y=Math.min(y,p[i+1])
      u=Math.max(u,p[i]);v=Math.max(v,p[i+1])
    }
    add(data,x,y,u,v)
  }
  function visit(x,y,r,emit){
    if(!Number.isFinite(x+y+r)||r<0)throw RangeError('Ungültiger Kartenausschnitt')
    const left=x-r,right=x+r,bottom=y-r,top=y+r
    stamp++
    const loI=Math.max(minI,cell(left)),loJ=Math.max(minJ,cell(bottom))
    const hiI=Math.min(maxI,cell(right)),hiJ=Math.min(maxJ,cell(top))
    for(let i=loI;i<=hiI;i++)for(let j=loJ;j<=hiJ;j++){
      const items=cells.get(i+j*10000)
      if(!items)continue
      for(const box of items){
        if(box.seen===stamp)continue
        box.seen=stamp
        if(box.x<=right&&box.u>=left&&box.y<=top&&box.v>=bottom)emit(box.data)
      }
    }
  }
  return {line,polygon,visit}
}

function landIndex(net){
  const land=grid(160)
  for(const key of ['parks','water','river','rail']){
    for(const points of net[key]||[])land.polygon({key,points},points,0)
  }
  return (x,y,r)=>{
    const out={parks:[],water:[],river:[],rail:[]}
    land.visit(x,y,r,({key,points})=>out[key].push(points))
    return out
  }
}

function distance2(p,a,b){
  const dx=b[0]-a[0],dy=b[1]-a[1],x=p[0]-a[0],y=p[1]-a[1]
  const t=clamp((x*dx+y*dy)/(dx*dx+dy*dy||1),0,1)
  return (x-dx*t)**2+(y-dy*t)**2
}
const side=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])

// Reject actual crossings as well as near-parallel spans and end caps.
function tooClose(a,b,c,d,r){
  return (side(a,b,c)*side(a,b,d)<0&&side(c,d,a)*side(c,d,b)<0)||
    distance2(a,c,d)<r*r||distance2(b,c,d)<r*r||distance2(c,a,b)<r*r||distance2(d,a,b)<r*r
}

function hitsBuilding(a,b,ring){
  let interior=false
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const c=ring[j],d=ring[i]
    if(tooClose(a,b,c,d,.55))return true
    if((c[1]>a[1])!==(d[1]>a[1])&&a[0]<c[0]+(a[1]-c[1])*(d[0]-c[0])/(d[1]-c[1]))interior=!interior
  }
  return interior
}

// The OSM pack contains no guardrail inventory. These are synthetic test
// barriers alongside bridges, highways and long main-road straights only.
function addRails(candidates,degree,near,rails){
  let count=0
  for(const s of candidates){
    const {a,b,length,from,to}=s
    const start=degree[from]>2?11:2,end=length-(degree[to]>2?11:2)
    if(end-start<8)continue
    const dx=(b[0]-a[0])/length,dy=(b[1]-a[1])/length
    for(const side of [-1,1]){
      const offset=side*(s.width/2+.85)
      const point=t=>[a[0]+dx*t+dy*offset,a[1]+dy*t-dx*offset]
      const centre=point((start+end)/2),p=point(start),q=point(end)
      const box=near(...centre,(end-start)/2+11)
      if(box.roads.some(r=>r!==s&&(tooClose(p,q,r.a,r.b,r.width/2+.6)||
        (degree[r.from]>2&&distance2(r.a,p,q)<100)||(degree[r.to]>2&&distance2(r.b,p,q)<100))))continue
      if(box.buildings.some(h=>hitsBuilding(p,q,h.ring)))continue
      if(box.rails.some(r=>tooClose(p,q,r.a,r.b,1)))continue
      rails.line({id:++count,a:p,b:q,segment:s.id,way:s.way},.08)
    }
  }
  return count
}

export function createCity(net){
  const roads=grid(48),buildings=grid(48),rails=grid(48)
  const ways=new Map(),names=new Set(),degree=new Uint16Array(net.nodes.length/2),candidates=[]
  let metres=0,segments=0
  for(const w of net.roads){
    if(!road(w))continue
    const [name,kind,way,flags,nodes]=w,main=major(w),parts=[]
    // Widths are model assumptions. The pack carries highway class, not lane geometry.
    const width=main?8:(kind==='service'||kind==='living_street'?4.5:6)
    for(let i=1;i<nodes.length;i++){
      const from=nodes[i-1],to=nodes[i],a=xy(net,from),b=xy(net,to)
      const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy)
      if(!length)continue
      const s={id:++segments,way,name,major:main,a,b,width,from,to,length,yaw:Math.atan2(dx,dy)}
      metres+=length
      degree[from]++;degree[to]++
      parts.push(s)
      roads.line(s,width/2)
      if(!(flags&2)&&((flags&1)||/^(motorway|trunk)/.test(kind)||(main&&length>=40)))candidates.push(s)
    }
    if(!parts.length)continue
    ways.set(way,parts)
    if(name)names.add(name)
  }

  // Keep the packed flat rings until a building actually enters a query.
  for(let id=0;id<net.blocks.length;id++)buildings.polygon({id,height:net.blocks[id][0],ring:null},net.blocks[id],1)
  function near(x,y,r){
    const out={roads:[],buildings:[],rails:[]}
    roads.visit(x,y,r,s=>out.roads.push(s))
    buildings.visit(x,y,r,h=>{
      if(!h.ring){
        const p=net.blocks[h.id]
        h.ring=[]
        for(let i=1;i<p.length;i+=2)h.ring.push([p[i],p[i+1]])
      }
      out.buildings.push(h)
    })
    rails.visit(x,y,r,s=>out.rails.push(s))
    return out
  }

  function locate(x,y){
    let best=null,limit=30*30
    roads.visit(x,y,30,s=>{
      const dx=s.b[0]-s.a[0],dy=s.b[1]-s.a[1]
      const t=clamp(((x-s.a[0])*dx+(y-s.a[1])*dy)/(s.length*s.length),0,1)
      const u=s.a[0]+t*dx,v=s.a[1]+t*dy,d2=(x-u)**2+(y-v)**2
      if(d2>900)return
      // When carriageways overlap, prefer a surface actually under the car.
      const onRoad=d2<=s.width*s.width/4
      if(best&&(best.onRoad!==onRoad?best.onRoad:d2>limit||d2===limit&&s.id>best.road.id))return
      limit=d2
      best={onRoad,road:s,x:u,y:v,distance:Math.sqrt(d2),yaw:s.yaw}
    })
    return best
  }
  const railCount=addRails(candidates,degree,near,rails)
  const stats={ways:ways.size,names:names.size,segments,metres,buildings:net.blocks.length,rails:railCount}
  const ground=(x,y)=>elevation(net.ground,clamp(x,10,23990-1e-6),clamp(y,10,19990-1e-6))
  return {net,stats,ways,inside,ground,land:landIndex(net),locate,near}
}
