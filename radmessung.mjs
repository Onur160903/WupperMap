// Standalone JS bridge for a loaded collision scene. Metres relative to the
// supplied road origin. Each finite result must belong to this particular ray.
const fields=['x','y','top','endX','endY','bottom']
const wheels=['VL','VR','HL','HR']
function validate(plan){
  if(plan?.schema!=='wuppermap/wheels/1'||plan.axes!=='east,north,up'||
    !Number.isSafeInteger(plan.way)||plan.way<1||typeof plan.variant!=='string'||
    ![30,50,70].includes(plan.limit)||typeof plan.wet!=='boolean'||!['fixed','driver'].includes(plan.start)||!Number.isFinite(plan.station)||
    !Array.isArray(plan.origin)||plan.origin.length!==3||!plan.origin.every(Number.isFinite)||
    !Array.isArray(plan.probes)||plan.probes.length!==124)throw Error('Ungültiger Messplan.')
  for(const [i,p] of plan.probes.entries()){
    if(p?.tick!==Math.floor(i/4)||p.wheel!==wheels[i%4]||!fields.every(k=>Number.isFinite(p[k]))||
      p.top<=p.bottom||Math.abs(Math.hypot(p.x-p.endX,p.y-p.endY,p.top-p.bottom)-.77)>1e-5)
      throw Error('Rad oder Messstrahl ungültig bei Nummer '+(i+1)+'.')
  }
}
function checkHeight(p,z){
  if(z!==null&&(!Number.isFinite(z)||z>p.top+.0001||z<p.bottom-.0001))
    throw Error('Erwartet wird eine Höhe auf dem Messstrahl oder null.')
  return z
}
export async function measureWheels(plan,cast){
  validate(plan)
  const heights=[]
  for(const p of plan.probes){
    const from=[p.x,p.y,p.top],to=[p.endX,p.endY,p.bottom]
    heights.push(checkHeight(p,await cast(from,to,plan.origin.slice(),p.wheel,p.tick)))
  }
  return {schema:'wuppermap/contacts/1',plan,heights}
}

export function compareHeights(expected,run,file){
  validate(expected)
  if(file?.schema!=='wuppermap/contacts/1'||!Array.isArray(file.heights)||file.heights.length!==124)
    throw Error('Erwartet wird eine Messung mit 124 Radwerten.')
  const actual=file.plan
  validate(actual)
  const near=(a,b)=>Math.abs(a-b)<.00001
  if(['way','variant','limit','wet','start'].some(k=>actual[k]!==expected[k])||!near(actual.station,expected.station)||
    !actual.origin.every((v,i)=>near(v,expected.origin[i])))throw Error('Straße, Variante oder Fahrt stimmt nicht überein.')
  const changes=[]
  for(const [i,p] of actual.probes.entries()){
    if(!fields.every(k=>near(p[k],expected.probes[i][k])))throw Error('Andere Messposition bei Nummer '+(i+1)+'.')
    const value=checkHeight(p,file.heights[i]),model=run[p.tick].hits[i%4].height
    if(model===null||value===null?model!==value:Math.abs(value-model)>.01)
      changes.push({tick:p.tick,wheel:p.wheel,value,model})
  }
  return changes
}
