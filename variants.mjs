import {dist,roundPoint,inspectDraft} from './draft.mjs'
import {course,autoRun} from './trial.mjs'

// A bounded corner-cutting pass. Only control points within two nodes of
// the selected bend are modified. Both route endpoints are fixed.
function roundBend(draft,index,fraction,range){
  const pts=draft.points,points=[]
  let selection=index
  for(let i=0;i<pts.length;i++){
    const p=pts[i]
    if(i>0&&i<pts.length-1&&Math.abs(i-index)<=range){
      const a=pts[i-1],b=pts[i+1]
      const radius=Math.min(9,Math.min(dist(a,p),dist(p,b))*fraction)
      if(radius>.35){
        for(const q of [a,b]){
          const ratio=radius/dist(p,q)
          const r=roundPoint(p.map((v,k)=>v+(q[k]-v)*ratio))
          r[2]=+r[2].toFixed(4)
          if(i===index&&q===a)selection=points.length
          points.push(r)
        }
        continue
      }
    }
    points.push(p)
  }
  return {draft:{...draft,points},index:selection}
}

export function alternatives(draft,index){
  const a=[{title:'Aktueller Entwurf',draft,index}]
  if(index>0&&index<draft.points.length-1){
    a.push({title:'Ecke abrunden',...roundBend(draft,index,.37,0)})
    a.push({title:'Nachbarkurven glätten',...roundBend(draft,index,.41,2)})
  }
  for(const width of [...new Set([Math.max(3,draft.width-1),Math.max(3,draft.width-2),Math.min(14,draft.width+1)])]){
    if(width!==draft.width)a.push({title:'Breite '+Number(width.toFixed(2)).toLocaleString('de-DE')+' m',draft:{...draft,width},index})
  }
  return a
}

export function evaluate(net,option,context){
  const {draft,index}=option
  const a=inspectDraft(net,draft,context)
  // Keep the dynamic test local to this bend on long routes, up to 200 m
  // either side. The geometry counts always cover the entire draft.
  const centre=a.route.find(p=>p[4]===index+1)[3]
  const windowed=a.length>500
  const rows=windowed?a.route.filter(p=>Math.abs(p[3]-centre)<=200):a.route
  const route=rows.map(([x,y,z,s])=>[x,y,z,s-rows[0][3]])
  const drive=autoRun(course(route,draft.width)).report()
  const count=code=>a.issues.filter(p=>p.code===code).length
  return {...option,windowed,geometry:a.issues.length,folds:count('FOLD'),buildings:count('BUILDING'),
    probes:a.issues.filter(p=>p.lane).length,contact:drive.faultSeconds,completed:drive.finished,
    profile:a.route.map(([x,y])=>[x,y]),distance:a.length}
}
