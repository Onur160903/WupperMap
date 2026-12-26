import {roadBuffers,roadOffset} from './road-glb.mjs'

const round=x=>+x.toFixed(7)
const distance=(a,b)=>Math.hypot(...a.map((v,k)=>b[k]-v))
// Surface triangles have an upward normal. Nonnegative is inside in XZ.
const side=(a,b,p)=>(b[2]-a[2])*(p[0]-a[0])-(b[0]-a[0])*(p[2]-a[2])
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t)

// Intersect two triangles in plan view by clipping against each half-plane.
function area(subject,clip){
  let poly=subject
  for(let i=0;i<3;i++){
    const a=clip[i],b=clip[(i+1)%3],out=[]
    for(const [j,p] of poly.entries()){
      const q=poly[(j+1)%poly.length],u=side(a,b,p),v=side(a,b,q)
      if(u>=0)out.push(p)
      if((u>=0)!==(v>=0))out.push(mix(p,q,u/(u-v)))
    }
    poly=out
  }
  let sum=0
  for(let j=2;j<poly.length;j++)sum+=side(poly[0],poly[j-1],poly[j])
  return Math.abs(sum)/2
}

// An edge-to-edge chord can be fully covered on the inside of a corner.
// Subtract the union of projected triangle intervals before reporting a gap.
function uncovered(p,q,triangles){
  const spans=[]
  for(const tri of triangles){
    let lo=0,hi=1
    for(let i=0;i<3;i++){
      const a=tri[i],b=tri[(i+1)%3],u=side(a,b,p),v=side(a,b,q)
      if(u<0&&v<0){lo=2;break}
      if(u<0)lo=Math.max(lo,u/(u-v))
      if(v<0)hi=Math.min(hi,u/(u-v))
    }
    if(hi>lo)spans.push([lo,hi])
  }
  let end=0,open=0
  for(const [lo,hi] of spans.sort((a,b)=>a[0]-b[0])){
    open+=Math.max(0,lo-end)
    end=Math.max(end,hi)
  }
  return (open+1-end)*Math.hypot(q[0]-p[0],q[2]-p[2])
}

// Use the actual padded float32 positions sent to the GLB writer. Both
// terminal mesh cells are shifted into the first road's local XYZ frame.
function terminal(part,origin,last){
  const a=part.analysis
  const {positions:p,indices}=roadBuffers(a)
  const offset=roadOffset(a.plan,origin)
  const point=i=>offset.map((v,j)=>p[i*3+j]+v)
  const count=p.length/3,start=last?count-2:0
  const left=point(start),right=point(start+1)
  const cells=Array.from(last?indices.slice(-6):indices.slice(0,6),point)
  return {edge:{left,right,center:mix(left,right,.5)},faces:[cells.slice(0,3),cells.slice(3)]}
}

export function seamReport(item){
  if(!item.proposal)return null
  const {parts,s}=item.proposal,origin=item.base.plan.origin
  const {edge:a,faces:first}=terminal(parts[0],origin,true)
  const {edge:b,faces:second}=terminal(parts[1],origin,false)
  const tris=[...first,...second]
  const yaw=e=>Math.atan2(e.right[2]-e.left[2],e.right[0]-e.left[0])
  const delta=yaw(b)-yaw(a)
  const turnDeg=Math.atan2(Math.sin(delta),Math.cos(delta))*180/Math.PI
  const outerSide=Math.abs(turnDeg)<.001?null:turnDeg>0?'left':'right'
  const leftGap=distance(a.left,b.left),rightGap=distance(a.right,b.right)
  const leftOpen=uncovered(a.left,b.left,tris),rightOpen=uncovered(a.right,b.right,tris)
  let overlapArea=0
  for(const p of first)for(const q of second)overlapArea+=area(p,q)
  return {schema:'wuppermap/seam/1',s,origin,axes:item.base.plan.axes,
    scope:'adjacent-cells-xz',cells:[first,second],turnDeg:round(turnDeg),outerSide,
    widthA:round(distance(a.left,a.right)),widthB:round(distance(b.left,b.right)),
    centerGap:round(distance(a.center,b.center)),heightStep:round(b.center[1]-a.center[1]),
    leftGap:round(leftGap),rightGap:round(rightGap),leftOpen:round(leftOpen),rightOpen:round(rightOpen),
    overlapArea:round(overlapArea),needsJoin:Math.max(leftGap,rightGap)>.001,a,b}
}
