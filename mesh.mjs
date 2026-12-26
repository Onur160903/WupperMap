import {intersect} from './surface.mjs'
import {runPlan} from './tracks.mjs'

// A deliberately narrow OBJ reader. No external files, scene transforms or materials.
export function readMesh(text){
  if(typeof text!=='string'||text.length>16000000)throw Error('OBJ mit höchstens 16 MB wählen.')
  const vertices=[],faces=[]
  for(const [index,line] of text.split('\n').entries()){
    const [tag,...values]=line.split('#',1)[0].trim().split(/\s+/)
    const fail=reason=>{throw Error('OBJ, Zeile '+(index+1)+' · '+reason)}
    if(tag==='v'){
      const [x,y,z]=values.map(Number)
      if(values.length!==3||![x,y,z].every(v=>Number.isFinite(v)&&Math.abs(v)<=100000))
        fail('Lokale XYZ-Koordinaten in Metern erwartet.')
      if(vertices.length>=150000)fail('Maximal 150.000 Punkte.')
      vertices.push([x,-z,y])
    }else if(tag==='f'){
      if(values.length!==3)fail('Bitte nur Dreiecke exportieren.')
      if(faces.length>=100000)fail('Maximal 100.000 Dreiecke.')
      const tri=values.map(token=>{
        const id=token.split('/',1)[0]
        if(!/^-?[1-9]\d*$/.test(id))fail('Ungültiger Index.')
        const v=vertices[Number(id)>0?Number(id)-1:vertices.length+Number(id)]
        if(!v)fail('Punkt fehlt.')
        return v
      })
      faces.push(tri)
    }else if(!['','vt','vn','s','usemtl','mtllib','g','o'].includes(tag)){
      fail('Nur triangulierte Fahrbahnflächen unterstützt.')
    }
  }
  if(!faces.length)throw Error('OBJ enthält keine Dreiecke.')
  return faces
}

// Bound the index size even if one triangle spans the entire city.
function tree(faces){
  let x=Infinity,y=Infinity,u=-Infinity,v=-Infinity
  for(const tri of faces)for(const p of tri){
    x=Math.min(x,p[0]);y=Math.min(y,p[1]);u=Math.max(u,p[0]);v=Math.max(v,p[1])
  }
  if(faces.length<=12)return {x,y,u,v,faces}
  const k=u-x>v-y?0:1,center=f=>f[0][k]+f[1][k]+f[2][k]
  faces.sort((a,b)=>center(a)-center(b))
  const half=faces.length>>1
  return {x,y,u,v,a:tree(faces.slice(0,half)),b:tree(faces.slice(half))}
}

export function probeObj(plan,text){
  const triangles=readMesh(text),root=tree(triangles),margin=.00002
  let tests=0
  function visit(n,x,y){
    if(x<n.x-margin||x>n.u+margin||y<n.y-margin||y>n.v+margin)return -Infinity
    if(!n.faces)return Math.max(visit(n.a,x,y),visit(n.b,x,y))
    let top=-Infinity
    for(const tri of n.faces){
      if(++tests>8000000)throw Error('Zu viele überlagerte Dreiecke. Bitte nur die Fahrbahn exportieren.')
      const h=intersect(x,y,tri,margin)
      if(h!==null)top=Math.max(top,h)
    }
    return top
  }
  const run=runPlan(plan,({x,z})=>{
    const height=visit(root,x,-z)
    return height===-Infinity?null:+height.toFixed(5)
  })
  return {...run,source:'obj',triangles:triangles.length}
}
