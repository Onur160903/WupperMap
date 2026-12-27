import {xy,lineFor} from './network.mjs'

const EPS=1e-9, limit=3, alignment=Math.cos(5*Math.PI/180)
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1]
const xyKey=p=>p[0]+','+p[1]
const edgeKey=(p,q)=>p<q?p+';'+q:q+';'+p
function segments(points){
  return points.slice(1).map((b,i)=>{
    const a=points[i]
    return {a,b,i,key:edgeKey(String(a),String(b)),flat:edgeKey(xyKey(a),xyKey(b))}
  })
}

// Squared distance from a+t(b-a) to a closed target segment is piecewise
// quadratic. Split at the two normal planes through the target endpoints.
// This measures the interiors too, including a shortcut across a hairpin.
function pieces({a,b},{a:c,b:d},out){
  const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2]
  const u=d[0]-c[0],v=d[1]-c[1],w=d[2]-c[2]
  const dx=a[0]-c[0],dy=a[1]-c[1],dz=a[2]-c[2]
  const den=u*u+v*v+w*w
  const p=(dx*u+dy*v+dz*w)/den,q=(x*u+y*v+z*w)/den
  const bounds=[0,1]
  if(q!==0)for(const t of [-p/q,(1-p)/q])if(t>0&&t<1)bounds.push(t)
  bounds.sort((a,b)=>a-b)
  for(let i=1;i<bounds.length;i++){
    const lo=bounds[i-1],hi=bounds[i]
    const projected=p+(lo+hi)*.5*q
    const base=projected<=0?0:projected>=1?1:p,slope=projected<=0||projected>=1?0:q
    const ax=dx-base*u,ay=dy-base*v,az=dz-base*w
    const bx=x-slope*u,by=y-slope*v,bz=z-slope*w
    const speed=bx*bx+by*by+bz*bz
    const t=speed<1e-18?0:-(ax*bx+ay*by+az*bz)/speed
    const r2=(ax+t*bx)**2+(ay+t*by)**2+(az+t*bz)**2
    out.push({lo,hi,t,r2,speed})
  }
}

// Does the union of the target's radius-r capsules cover this entire edge?
function covered(parts,r){
  const spans=[]
  for(const p of parts){
    const rem=r*r-p.r2
    if(rem<0)continue
    const radius=p.speed<1e-18?Infinity:Math.sqrt(rem/p.speed)
    const lo=Math.max(p.lo,p.t-radius),hi=Math.min(p.hi,p.t+radius)
    if(lo<=hi)spans.push([lo,hi])
  }
  spans.sort((a,b)=>a[0]-b[0])
  let cursor=0
  for(const [lo,hi] of spans){
    if(lo>cursor+1e-12)return false
    cursor=Math.max(cursor,hi)
    if(cursor>=1-1e-12)return true
  }
  return false
}

function near({a,b},{a:c,b:d}){
  return Math.min(a[0],b[0])<=Math.max(c[0],d[0])+limit&&Math.min(c[0],d[0])<=Math.max(a[0],b[0])+limit&&
    Math.min(a[1],b[1])<=Math.max(c[1],d[1])+limit&&Math.min(c[1],d[1])<=Math.max(a[1],b[1])+limit
}

function deviation(before,after,oldKeys,newKeys){
  let high=0
  for(const [edges,other,keys] of [[before,after,newKeys],[after,before,oldKeys]]){
    for(const edge of edges){
      if(keys.has(edge.key))continue
      const parts=[],far=[]
      for(const q of other)if(near(edge,q))pieces(edge,q,parts);else far.push(q)
      if(high<=limit&&covered(parts,high+1e-10))continue
      let lo=high,hi=limit
      if(high>limit||!covered(parts,limit+1e-10)){
        for(const q of far)pieces(edge,q,parts)
        if(covered(parts,high+1e-10))continue
        hi=Math.max(limit,high)
        while(!covered(parts,hi))hi*=2
      }
      while(hi-lo>1e-7){
        const mid=(hi+lo)/2
        if(covered(parts,mid))hi=mid
        else lo=mid
      }
      high=hi
    }
  }
  return Math.round(high*1e7)/1e7
}

function aligned(a,b,c,d){
  const x=b[0]-a[0],y=b[1]-a[1],u=d[0]-c[0],v=d[1]-c[1]
  return x*u+y*v>=alignment*Math.hypot(x,y)*Math.hypot(u,v)
}

// A contact signature distinguishes a single point from collinear overlap.
// Comparing the location, not only the way ID, catches a second crossing
// with an already connected side street. XY tests are deliberately conservative.
function contact({a,b},{a:c,b:d}){
  const x=b[0]-a[0],y=b[1]-a[1],u=d[0]-c[0],v=d[1]-c[1]
  const dx=c[0]-a[0],dy=c[1]-a[1],den=x*v-y*u
  const at=t=>Math.round((a[0]+x*t)*1e6)+','+Math.round((a[1]+y*t)*1e6)
  if(Math.abs(den)>EPS){
    const t=(dx*v-dy*u)/den,s=(dx*y-dy*x)/den
    return t>=-EPS&&t<=1+EPS&&s>=-EPS&&s<=1+EPS?at(t):null
  }
  if(Math.abs(dx*y-dy*x)>EPS)return null
  const len=x*x+y*y
  const p=(dx*x+dy*y)/len,q=((dx+u)*x+(dy+v)*y)/len
  const lo=Math.max(0,Math.min(p,q)),hi=Math.min(1,Math.max(p,q))
  if(hi<lo-EPS)return null
  return hi-lo<=EPS?at(lo):edgeKey(at(lo),at(hi))
}

function selfContact(e,f,edges){
  if(e===f)return null
  const key=contact(e,f)
  if(!key||key.includes(';'))return key
  if(Math.abs(e.i-f.i)===1)return null
  if(Math.abs(e.i-f.i)===edges.length-1&&same(edges[0].a,edges.at(-1).b))return null
  return key
}

const valid=points=>Array.isArray(points)&&points.length>=2&&points.every((p,i)=>
  Array.isArray(p)&&p.length===3&&p.every(v=>Number.isFinite(v)&&Math.abs(v)<1e7)&&
  (!i||Math.hypot(p[0]-points[i-1][0],p[1]-points[i-1][1])>=1e-6))

export function makeGuard(net){
  // Include footpaths, tracks and restricted ways. A junction or shared node
  // is a topology constraint even if the simulator never routes a car on it.
  const uses=new Uint32Array(net.nodes.length/2),grid=new Map()
  const cell=n=>Math.floor(n/32)
  function cells({a,b},fn){
    const x0=cell(Math.min(a[0],b[0])),x1=cell(Math.max(a[0],b[0]))
    const y0=cell(Math.min(a[1],b[1])),y1=cell(Math.max(a[1],b[1]))
    for(let i=x0;i<=x1;i++)for(let j=y0;j<=y1;j++)fn(i*65536+j)
  }
  for(const way of net.roads){
    let a
    for(const id of way[4]){
      uses[id]++
      const b=xy(net,id)
      if(a&&!same(a,b)){
        const edge={a,b,way}
        cells(edge,k=>{
          if(!grid.has(k))grid.set(k,[])
          grid.get(k).push(edge)
        })
      }
      a=b
    }
  }
  function locks(way,draft){
    const pts=draft.points
    const protectedXY=new Set(),seen=new Set()
    for(const p of pts){
      const k=xyKey(p)
      if(seen.has(k))protectedXY.add(k)
      seen.add(k)
    }
    // fromWay folds consecutive coincident points. Keep every dense node
    // behind those points when deciding whether this is an extended street.
    let compact=0,previous
    for(const id of way[4]){
      const p=xy(net,id)
      if(!previous||!same(previous,p))compact++
      previous=p
    }
    const ids=pts.length>compact?lineFor(net,way):way[4]
    for(const id of ids)if(uses[id]>1)protectedXY.add(xyKey(xy(net,id)))
    const fixed=new Set()
    pts.forEach((p,i)=>{if(!i||i===pts.length-1||protectedXY.has(xyKey(p)))fixed.add(i)})
    return fixed
  }
  function check(way,base,next,locked){
    const a=base?.points,b=next?.points
    if(!valid(a)||!valid(b))return {ok:false,reason:'Ungültige oder doppelte Punkte.',shift:Infinity}
    const before=segments(a),after=segments(b),oldKeys=new Set(before.map(e=>e.key)),newKeys=new Set(after.map(e=>e.key))
    const shift=deviation(before,after,oldKeys,newKeys)
    const reject=reason=>({ok:false,reason,shift})
    const fixed=locks(way,base)
    for(const i of locked??[])fixed.add(i)
    const protectedXY=new Set()
    for(const i of fixed){
      if(!Number.isInteger(i)||i<0||i>=a.length)return reject('Ungültiger Schutzpunkt.')
      protectedXY.add(xyKey(a[i]))
    }
    const expected=a.filter(p=>protectedXY.has(xyKey(p)))
    const actual=b.filter(p=>protectedXY.has(xyKey(p)))
    if(!same(a[0],b[0])||!same(a.at(-1),b.at(-1)))return reject('Straßenende verschoben.')
    if(expected.length!==actual.length||expected.some((p,i)=>!same(p,actual[i])||p[2]!==actual[i][2]))
      return reject('Geschützter Netzknoten verschoben oder vertauscht.')
    if(shift>limit)return reject('Abweichung über 3 m.')
    if(!aligned(a[0],a[1],b[0],b[1])||!aligned(a.at(-1),a.at(-2),b.at(-1),b.at(-2)))
      return reject('Anschlussrichtung um mehr als 5° geändert.')
    const flat=new Set(),remaining=new Map()
    for(const e of before){
      flat.add(e.flat)
      remaining.set(e.key,(remaining.get(e.key)??0)+1)
    }
    let existingSelf
    for(const e of after){
      // Unchanged edges cannot form a new contact with each other. Account
      // for multiplicity, so a newly retraced copy still gets inspected.
      if(remaining.get(e.key)>0){
        remaining.set(e.key,remaining.get(e.key)-1)
        continue
      }
      for(const f of after){
        const hit=selfContact(e,f,after)
        if(!hit)continue
        if(!existingSelf){
          existingSelf=new Set()
          for(let i=1;i<before.length;i++)for(let j=0;j<i;j++)
            existingSelf.add(selfContact(before[i],before[j],before))
        }
        if(!existingSelf.has(hit))return reject('Neue Selbstkreuzung oder Überlappung.')
      }
      if(oldKeys.has(e.key))continue
      const nearby=new Set()
      cells(e,k=>{for(const other of grid.get(k)??[])nearby.add(other)})
      for(const q of nearby){
        if(q.way[2]===way[2])continue
        if(way[0]&&way[0]===q.way[0]&&flat.has(edgeKey(xyKey(q.a),xyKey(q.b))))continue
        const hit=contact(e,q)
        if(hit&&!before.some(p=>contact(p,q)===hit))return reject('Neue Kreuzung mit Weg '+q.way[2]+'.')
      }
    }
    return {ok:true,reason:'',shift}
  }
  return {locks,check}
}
