import {dist,roundPoint,closest} from './draft.mjs'

const move=(p,v,d)=>[p[0]+v[0]*d,p[1]+v[1]*d,p[2]]
const unit=(a,b)=>[(b[0]-a[0])/dist(a,b),(b[1]-a[1])/dist(a,b)]
const normal=v=>[-v[1],v[0]]
const turn=(p,q,r)=>{
  const u=unit(p,q),v=unit(q,r)
  return Math.atan2(u[0]*v[1]-u[1]*v[0],u[0]*v[0]+u[1]*v[1])
}
const angle=(u,v)=>Math.abs(Math.atan2(u[0]*v[1]-u[1]*v[0],u[0]*v[0]+u[1]*v[1]))
const length=p=>p.reduce((sum,q,i)=>i?sum+dist(p[i-1],q):0,0)
const radians=Math.PI/180

// Thin very close, redundant vertices only near a reported fold. Protected
// control points, the initial tangent and the final tangent are retained.
function simplify(nodes,tolerance){
  const copy=nodes.slice()
  for(let i=1;i<copy.length-1;i++){
    const {p,locked,near}=copy[i],a=copy[i-1].p,b=copy[i+1].p
    if(locked||near>5||dist(a,b)<.1||Math.min(dist(a,p),dist(p,b))>3.5)continue
    if(closest([a,b],p).d>tolerance)continue
    if(i===1&&angle(unit(a,p),unit(a,b))>4*radians)continue
    if(i===copy.length-2&&angle(unit(p,b),unit(a,b))>4*radians)continue
    copy.splice(i,1)
    i=Math.max(0,i-2)
  }
  return copy
}

// Place a circular arc through (locked), or slightly inside (free), the bend.
// The two cubic lateral transitions join the unmodified straight sections
// with zero lateral derivative. Adjacent repairs cannot consume the same leg.
function arcs(nodes,radius,fraction,span,followRadius=radius){
  const edits=new Map(),used=new Map(),candidates=[]
  for(let i=1;i<nodes.length-1;i++){
    if(nodes[i].near>5)continue
    const a=nodes[i-1].p,p=nodes[i].p,b=nodes[i+1].p
    const theta=turn(a,p,b)
    if(Math.abs(theta)>10*radians)candidates.push({i,theta})
  }
  for(const {i,theta} of candidates.sort((a,b)=>Math.abs(b.theta)-Math.abs(a.theta))){
    const {p,locked}=nodes[i],a=nodes[i-1].p,b=nodes[i+1].p
    const u=unit(a,p),v=unit(p,b)
    const h=Math.abs(theta)/2,sign=Math.sign(theta)
    const c=Math.cos(h),s=Math.sin(h)
    if(c<.04)continue
    const axis=unit([0,0],[u[0]+v[0],u[1]+v[1]])
    const inside=normal(axis).map(t=>t*sign)
    const available=Math.min(dist(a,p)-(used.get(i-1)||0),dist(p,b)-(used.get(i)||0))
    let r=Math.abs(theta)<45*radians?followRadius:radius,delta=0,trim=0,side=0,ramp=0
    while(r>=3.3){
      delta=locked?0:Math.min(r*(1/c-1)*fraction,2.7)
      trim=(r+delta)*s
      side=r-(r+delta)*c
      ramp=side<.05?0:Math.max(3,Math.sqrt(6*side*span))
      if(trim+ramp+1.25<=available&&side<=2.85)break
      r-=.25
    }
    if(r<3.3)continue
    const center=move(p,inside,r+delta)
    const intervals=Math.max(1,Math.ceil(h*r/2.5))
    const path=[]
    const approach=(dir,heading,j)=>{
      const t=j/steps
      const node=move(p,dir,trim+ramp*t)
      return move(node,normal(heading),-sign*side*(1-t*t*(3-2*t)))
    }
    const steps=Math.ceil(ramp/2.5)
    for(let j=steps;j>0;j--)path.push(approach(u.map(t=>-t),u,j))
    for(let j=-intervals;j<=intervals;j++){
      const phi=h*j/intervals
      path.push(!j&&locked?p:move(move(center,axis,r*Math.sin(phi)),inside,-r*Math.cos(phi)))
    }
    for(let j=1;j<=steps;j++)path.push(approach(v,v,j))
    edits.set(i,path)
    used.set(i-1,(used.get(i-1)||0)+trim+ramp)
    used.set(i,(used.get(i)||0)+trim+ramp)
  }
  return nodes.flatMap(({p},i)=>edits.get(i)??[p])
}

// Local fairing for short segments. Long approaches get interior handles
// before relaxation. The window ends and all shared nodes stay fixed.
function fair(nodes,passes,step){
  const work=[]
  for(let i=0;i<nodes.length;i++){
    const n=nodes[i],prev=nodes[i-1]
    if(i&&(n.near<6||prev.near<6)){
      const d=dist(prev.p,n.p),u=unit(prev.p,n.p)
      const count=Math.floor(d/step)
      for(let j=1;j<count;j++){
        const s=j*d/count
        const reach=Math.min(n.near+d-s,prev.near+s)
        if(reach>14)continue
        const p=move(prev.p,u,s)
        work.push({p,locked:reach>11||i===1&&j===1||i===nodes.length-1&&j===count-1})
      }
    }
    work.push({...n,locked:n.locked||n.near>10})
  }
  let pts=work.map(n=>n.p)
  for(let pass=0;pass<passes;pass++){
    pts=pts.map((p,i)=>{
      if(work[i].locked)return p
      const a=pts[i-1],b=pts[i+1],d=dist(a,b)
      if(d<.1)return p
      const target=move(a,unit(a,b),d*dist(a,p)/(dist(a,p)+dist(p,b)))
      const q=p.map((v,k)=>v+.55*(target[k]-v))
      const start=work[i].p
      return dist(q,start)>2.65?move(start,unit(start,q),2.65):q
    })
  }
  return pts
}

// Two circular segments share a tangent at the fixed point. A smaller
// entry radius and a larger exit radius (or vice versa) give more room
// to unwind the steering on one side. Each approaches the original line
// with a cubic offset. Also round remaining pronounced bends on this way.
function compound(nodes,reverse){
  const keep=new Set()
  const secondary=nodes.map((n,i)=>{
    if(!i||i===nodes.length-1)return n
    const theta=Math.abs(turn(nodes[i-1].p,n.p,nodes[i+1].p))
    if(n.near<5&&theta>70*radians)keep.add(n.p)
    const followsSharpTurn=i>=2&&theta>=20*radians&&theta<45*radians&&
      Math.abs(turn(nodes[i-2].p,nodes[i-1].p,n.p))>=60*radians
    return {...n,near:theta>=60*radians||followsSharpTurn||n.near<5?0:Infinity}
  })
  if(!keep.size)return []
  const path=arcs(secondary.map((n,i)=>
    [-1,0,1].some(k=>keep.has(nodes[i+k]?.p))?{...n,near:Infinity}:n),7,1,7,5)
  const out=[]
  for(const [i,p] of path.entries()){
    if(!keep.has(p)){out.push(p);continue}
    const theta=turn(path[i-1],p,path[i+1]),half=Math.abs(theta)/2
    function branch(q,side){
      const entry=reverse?side===1:side===-1
      const beta=half+(entry?7:-7)*radians
      const r=Math.min(entry?4.1:6.5,3/(1-Math.cos(beta)))
      const shift=r*(1-Math.cos(beta)),trim=r*Math.sin(beta),span=Math.sqrt(54*shift)
      if(r<3.35||trim+span+1.25>dist(p,q))return null
      const v=unit(p,q),n=normal(v),points=[]
      const at=(d,h)=>move(move(p,v,d),n,h*side*Math.sign(theta))
      const count=Math.ceil(beta*r/2.4),steps=Math.ceil(span/2.4)
      for(let j=1;j<=count;j++){
        const a=beta*(1-j/count)
        points.push(at(trim-r*Math.sin(a),r*(Math.cos(beta)-Math.cos(a))))
      }
      for(let j=1;j<=steps;j++){
        const t=j/steps
        points.push(at(trim+span*t,-shift*(1-3*t*t+2*t*t*t)))
      }
      return points
    }
    const before=branch(path[i-1],-1),after=branch(path[i+1],1)
    if(!before||!after)out.push(p)
    else out.push(...before.reverse(),p,...after)
  }
  return out
}

// Ease onto very short locked edges by giving the neighbouring long edge
// a pair of cubic handles. The short edge dominates the shared tangent.
function cubic(nodes,reach){
  const pts=nodes.map(n=>n.p)
  const tangents=pts.map((p,i)=>{
    if(!i||i===pts.length-1||nodes[i].near>5)return null
    const a=pts[i-1],b=pts[i+1],u=unit(a,p)
    const bend=turn(a,p,b),left=dist(a,p),right=dist(p,b)
    const alpha=bend*left**2/(left**2+right**2)
    return [u[0]*Math.cos(alpha)-u[1]*Math.sin(alpha),u[1]*Math.cos(alpha)+u[0]*Math.sin(alpha)]
  })
  const line=[pts[0]]
  for(let i=1;i<pts.length;i++){
    const a=pts[i-1],b=pts[i],d=dist(a,b),v=unit(a,b)
    const left=tangents[i-1],right=tangents[i]
    if((!left&&!right)||d<2.8){line.push(b);continue}
    const span=Math.min(reach,(i===1||i===pts.length-1)?d-1.6:d)
    if(span<2.5){line.push(b);continue}
    const p=!left&&d>span+1?move(b,v,-span):a
    const q=!right&&d>span+1?move(a,v,span):b
    const l=dist(p,q)
    const n=Math.max(2,Math.round(l/2.1))
    if(p!==a)line.push(p)
    const h=move(p,left||v,l*.38),k=move(q,right||v,-l*.38)
    for(let j=1;j<n;j++){
      const t=j/n,u=1-t
      line.push([...[0,1].map(axis=>p[axis]*u**3+3*h[axis]*u*u*t+3*k[axis]*u*t*t+q[axis]*t**3),p[2]])
    }
    if(q!==b)line.push(q)
    line.push(b)
  }
  return line
}

// Proposals are geometric candidates, not certifications. Validate overlay,
// topology and driving in both directions against the same source road.
export function proposals(net,way,draft,locked,original){
  const pts=draft.points
  if(!original||pts.length<3||draft.width!==6||pts.some(p=>p[2]!==pts[0][2]))return []
  const folds=original.issues.filter(p=>p.code==='FOLD')
  if(!folds.length)return []
  const stations=folds.map(({index:i})=>[original.route[i-1][3],original.route[i][3]])
  let s=0
  const nodes=pts.map((p,i)=>{
    if(i)s+=dist(p,pts[i-1])
    return {p,locked:!i||i===pts.length-1||locked.has(i),
      near:Math.min(...stations.map(([lo,hi])=>Math.max(0,lo-s,s-hi)))}
  })
  const results=[],seen=new Set([JSON.stringify(pts)])
  const first=a=>unit(a[0],a[1]),last=a=>unit(a.at(-2),a.at(-1))
  const fixed=nodes.filter(n=>n.locked)
  function add(key,title,points){
    if(points.length<2||results.length>=12)return
    points=points.map(roundPoint)
    const fingerprint=JSON.stringify(points)
    if(seen.has(fingerprint)||points.length>5000||points.length<2)return
    seen.add(fingerprint)
    if(points.some((p,i)=>i&&dist(p,points[i-1])<.05))return
    const l=length(points)
    if(l<Math.max(5,.95*original.length)||l>Math.min(50000,1.05*original.length))return
    if(angle(first(pts),first(points))>5*radians||angle(last(pts),last(points))>5*radians)return
    let j=0
    for(const p of points)if(j<fixed.length&&dist(p,fixed[j].p)===0)j++
    if(j!==fixed.length)return
    if(points.some(p=>closest(pts,p).d>3)||pts.some(p=>closest(points,p).d>3))return
    results.push({key,title,draft:{...draft,points}})
  }
  const sparse=simplify(nodes,1.35)
  add('reduce','Kurze Kanten bündeln',sparse.map(n=>n.p))
  add('local','Kleine Korrektur',fair(nodes,3,2.4))
  add('corner','Kurve abrunden',arcs(nodes,4.7,1,6))
  add('balanced','Bogen mit Anlauf',arcs(sparse,5.6,.6,8))
  add('smooth','Kurvenzug glätten',fair(sparse,9,2.6))
  add('broad','Weiter Bogen',arcs(nodes,7,.35,11))
  add('transition','Kurzen Übergang glätten',fair(nodes,18,2.1))
  add('gentle','Sanfter Verlauf',fair(simplify(nodes,2.25),22,3))
  add('opening','Öffnende Kurve',compound(nodes,false))
  add('closing','Schließende Kurve',compound(nodes,true))
  add('anchor','Anschluss an Festpunkte',cubic(nodes,13))
  add('spline','Geglätteter Anschluss',cubic(sparse,9))
  const sweep=sparse.map((n,i)=>i&&i<sparse.length-1&&
    Math.abs(turn(sparse[i-1].p,n.p,sparse[i+1].p))>38*radians?{...n,near:0}:n)
  add('radii','Kurvenfolge ausrunden',arcs(sweep,10,1,7))
  add('sweep','Kurvenfolge verbinden',cubic(sweep,16))
  add('fine','Nahe Stützpunkte glätten',fair(sparse,5,3.8))
  add('medium','Mittlerer Radius',arcs(sparse,7,1,9))
  return results
}
