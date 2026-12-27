import {credit} from './draft.mjs'
import {collisionWorld} from './fahrphysik.mjs'
import {measureRoad} from './cannon-host.mjs'

const schema='wuppermap/wheel-surface/1'
const axes='east,north,up'
const triple=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)
const local=p=>triple(p)&&p.every(v=>Math.fround(v)===v)

function validate(data,plan){
  if(plan?.schema!=='wuppermap/wheels/1'||plan.axes!==axes||!triple(plan.origin)||
     !Number.isSafeInteger(plan.way)||plan.way<1||typeof plan.variant!=='string'||!plan.variant)
    throw Error('Ungültiger Messplan.')
  if(data?.schema!==schema||data.axes!==axes||data.units!=='m'||data.crs!=='EPSG:25832'||
     data.encoding!=='float32'||data.usage!=='diagnostic-only')
    throw Error('Keine lokale WupperMap-Prüffläche.')
  if(data.way!==plan.way||data.variant!==plan.variant||!triple(data.origin)||
     data.origin.some((value,i)=>value!==plan.origin[i]))
    throw Error('Straße, Variante oder Ursprung passt nicht zum Messplan.')
  if(!Array.isArray(data.triangles)||!data.triangles.length)throw Error('Die Prüffläche ist leer.')
  for(const [i,face] of data.triangles.entries()){
    if(!Array.isArray(face)||face.length!==3||!face.every(local))
      throw Error('Ungültiges Float32-Dreieck bei Nummer '+(i+1)+'.')
  }
}

// Use the very same local subtraction and Float32 conversion as Cannon's
// Trimesh. A folded surface is a valid diagnostic input. Never reorder its
// vertices, repair normals, weld seams or pass it through the GLB gate.
export function exportSurface(track,plan){
  const [x,y,z]=track.route[0]
  const data={
    schema,usage:'diagnostic-only',warning:'Nur zur Fehlersuche. Keine freigegebene Spielfläche.',
    credit,attribution:'https://www.openstreetmap.org/copyright',
    license:'https://opendatacommons.org/licenses/odbl/1-0/',
    way:plan?.way,variant:plan?.variant,origin:[360000+x,5668000+y,z],
    axes,units:'m',crs:'EPSG:25832',encoding:'float32',
    triangles:track.triangles.map(face=>face.map(p=>[
      Math.fround(p[0]-x),Math.fround(p[1]-y),Math.fround(p[2]-z)
    ]))
  }
  validate(data,plan)
  return data
}

export async function measureSurface(data,plan){
  validate(data,plan)
  // The exported triangles are local already. A second origin subtraction
  // would shift the road away from every probe. Only this road is in layer 1.
  const world=collisionWorld(data.triangles,[0,0,0])
  return measureRoad(world,plan,1)
}
