import {dist,roundPoint} from './draft.mjs'

const directions=[[-.1,0,'w','West'],[.1,0,'e','Ost'],[0,-.1,'s','Süd'],[0,.1,'n','Nord']]
const xyKey=([x,y])=>x+','+y

// Generate alternatives only. Each nudge must pass the complete repair pipeline.
export function refinements(result,base,locked){
  if(result?.stage!=='drive'||result.clean!==11||result.runs?.length!==12)return []
  const bad=result.runs.filter(r=>r.status!=='pass'||!r.finished)
  if(bad.length!==1||bad[0].first?.code!=='MISS')return []
  const {first,reverse}=bad[0],length=result.analysis.length
  if(!Number.isFinite(first.s)||!Number.isFinite(length)||first.s<0||first.s>length)return []
  const station=reverse?length-first.s:first.s
  const {draft}=result,points=draft.points
  // Smoothing adds and removes vertices. Base indices no longer address this draft.
  const fixed=new Set(Array.from(locked,i=>xyKey(base.points[i])))
  const occupied=new Set(points.map(xyKey))
  const nearby=[]
  let s=0
  for(let i=1;i<points.length-1;i++){
    s+=dist(points[i-1],points[i])
    const gap=Math.abs(s-station)
    if(gap<=7+1e-8&&!fixed.has(xyKey(points[i])))nearby.push({i,gap})
  }
  nearby.sort((a,b)=>a.gap-b.gap||a.i-b.i)
  const out=[]
  for(const {i} of nearby){
    const [x,y,z]=points[i]
    for(const [dx,dy,id,name] of directions){
      const next=roundPoint([x+dx,y+dy,z])
      if(occupied.has(xyKey(next))||fixed.has(xyKey(next)))continue
      const key='refine-'+result.key+'-'+i+'-'+id
      const title='Punkt '+(i+1)+' · 10 cm '+name
      const moved=points.map((p,j)=>j===i?next:p.slice())
      out.push({key,title,draft:{...draft,points:moved}})
      if(out.length===32)return out
    }
  }
  return out
}
