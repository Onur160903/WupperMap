// Standalone adapter. No rendering, I/O or dependency on a physics engine.
const wheels=['VL','VR','HL','HR']
const axes='east,north,up'
const poseFields=['x','y','z','yaw','speed','steer']
const duration=.25,epsilon=1e-7
const finitePose=p=>poseFields.every(k=>Number.isFinite(p?.[k]))
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const angle=(a,b)=>Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)))

function validateCase(p){
  if(p?.schema!=='wuppermap/car/1'||p.axes!==axes||p.crs!=='EPSG:25832'||p.duration!==duration||
    !Number.isSafeInteger(p.way)||p.way<1||typeof p.variant!=='string'||!p.variant||
    ![30,50,70].includes(p.limit)||typeof p.wet!=='boolean'||!['fixed','driver'].includes(p.start)||
    !Number.isFinite(p.station)||p.station<0||!Array.isArray(p.origin)||p.origin.length!==3||
    ![...p.origin].every(Number.isFinite)||!Array.isArray(p.wheels)||p.wheels.length!==4||
    wheels.some((w,i)=>w!==p.wheels[i])||!finitePose(p.pose))
    throw Error('Ungültiger Fahrplan. Erwartet werden vier Räder und ein lokaler Start in Metern.')
  return p
}

export function makeCase(result,index){
  if(![0,1].includes(index))throw Error('Bitte Original oder Variante wählen.')
  const {way,variant,wet,limit,start,station,origin}=result.plans[index]
  const {x,y,z}=result.runs[index][0]
  const {yaw,kmh,steer}=result.pair[index]
  return validateCase({schema:'wuppermap/car/1',way,variant,wet,limit,start,station,
    origin:origin.slice(),axes,crs:'EPSG:25832',wheels:wheels.slice(),duration,
    credit:'© OpenStreetMap contributors (ODbL 1.0) · Geobasis NRW (dl-de/zero-2-0)',
    attribution:'https://www.openstreetmap.org/copyright',
    pose:{x,y,z,yaw,speed:kmh/3.6,steer:steer*Math.PI/180}})
}

function sameCase(a,b){
  validateCase(a)
  validateCase(b)
  // Node and browser trigonometry can differ in the last decimal places.
  // Keep this numerical tolerance separate from the measured start limits.
  const differs=(x,y)=>Math.abs(x-y)>1e-9
  if(['way','variant','wet','limit','start'].some(k=>a[k]!==b[k])||differs(a.station,b.station)||
    a.origin.some((n,i)=>n!==b.origin[i])||poseFields.some(k=>differs(a.pose[k],b.pose[k])))
    throw Error('Straße, Variante oder Start im Fahrplan stimmt nicht überein.')
}

function checkSource(source){
  if(!['game','test'].includes(source))throw Error('Unbekannte Quelle der Fahrt.')
}

function checkedFrame(frame,previous,pose){
  if(!finitePose(frame)||!Number.isFinite(frame.time)||!Array.isArray(frame.contacts)||
    frame.contacts.length!==4||wheels.some((_,i)=>typeof frame.contacts[i]!=='boolean'))
    throw Error('Pro Messpunkt sind Zeit, Pose und vier Wahrheitswerte für den Radkontakt nötig.')
  if(!previous){
    if(frame.time!==0)throw Error('Die Messung muss bei 0 Sekunden beginnen.')
    if(distance(frame,pose)>.01||angle(frame.yaw,pose.yaw)>.002||
      Math.abs(frame.speed-pose.speed)>.02||Math.abs(frame.steer-pose.steer)>.002)
      throw Error('Die gemessene Startpose, Geschwindigkeit oder Lenkung weicht vom Fahrplan ab.')
  }else if(previous.time>=duration-epsilon||frame.time<=previous.time||frame.time-previous.time>1/30+epsilon){
    throw Error('Zeitfolge ungültig. Mindestens 30 Hz bis zur ersten Probe ab 250 ms aufzeichnen.')
  }
  const {time,x,y,z,yaw,speed,steer,contacts}=frame
  return {time,x,y,z,yaw,speed,steer,contacts:contacts.slice()}
}

// A rate such as 30 Hz has no sample at 250 ms. Retain the first crossing
// to prove coverage. Never stretch a contact or synthesize the missing sample.
export function createRecorder(plan,source='game'){
  validateCase(plan)
  checkSource(source)
  const copy={...plan,origin:plan.origin.slice(),wheels:plan.wheels.slice(),pose:{...plan.pose}}
  const frames=[]
  return {
    sample(frame){
      const f=checkedFrame(frame,frames.at(-1),copy.pose)
      frames.push(f)
      return f.time>=duration-epsilon
    },
    finish(){
      if(!frames.length||frames.at(-1).time<duration-epsilon)
        throw Error('Fahrt unvollständig. Bitte bis 250 ms aufzeichnen.')
      return {schema:'wuppermap/drive/1',source,plan:copy,frames}
    }
  }
}

export function compareDrive(expectedCase,run,file){
  if(file?.schema!=='wuppermap/drive/1'||!Array.isArray(file.frames))
    throw Error('Erwartet wird eine Fahrzeugmessung im Format wuppermap/drive/1.')
  sameCase(expectedCase,file.plan)
  if(!Array.isArray(run)||run.length!==31||[...run].some((r,t)=>
    r?.time!==t/120||![r.x,r.y,r.z].every(Number.isFinite)||!Array.isArray(r.hits)||r.hits.length!==4||
    wheels.some((_,j)=>r.hits[j]?.height!==null&&!Number.isFinite(r.hits[j]?.height)))||
    distance(expectedCase.pose,run[0])>epsilon||!(angle(expectedCase.pose.yaw,run[0].yaw)<epsilon))
    throw Error('Die 31 Referenzproben der gewählten Fahrt fehlen oder passen nicht zum Start.')
  checkSource(file.source)
  const recorder=createRecorder(expectedCase,file.source)
  for(const frame of file.frames)recorder.sample(frame)
  const frames=[],changes=[]
  let maxDrift=0
  for(const f of recorder.finish().frames){
    if(f.time>duration+epsilon)break
    // Break exact half-frame ties towards the later sample, even after
    // many fractional timesteps accumulated with floating point arithmetic.
    const tick=Math.round(f.time*120+1e-10),model=run[tick],index=frames.length
    frames.push({...f,tick})
    maxDrift=Math.max(maxDrift,distance(f,model))
    f.contacts.forEach((actual,j)=>{
      const hit=model.hits[j].height!==null
      if(hit!==actual)changes.push({index,wheel:wheels[j],model:hit,actual})
    })
  }
  return {frames,changes,maxDrift,source:file.source}
}

// Cannon-es RaycastVehicle only. Register AFTER addToWorld so preStep has
// fresh wheel rays and the corresponding pose before body integration.
export function listenCannon(plan,vehicle,roadMask,source='game'){
  const world=vehicle?.world,info=vehicle?.wheelInfos
  if(!world||!world.hasEventListener('preStep',vehicle.preStepCallback))
    throw Error('Zuerst das Fahrzeug mit addToWorld in die Szene einsetzen.')
  if(vehicle.indexRightAxis!==0||vehicle.indexForwardAxis!==1||vehicle.indexUpAxis!==2||
    info?.length!==4||wheels.some((_,i)=>{
      const p=info[i]?.chassisConnectionPointLocal
      return !(p?.x*(i%2?1:-1)>0&&p.y*(i<2?1:-1)>0)
    }))throw Error('Cannon erwartet Achsen rechts, vorwärts, oben und Radfolge VL, VR, HL, HR.')
  if(!Number.isInteger(roadMask)||roadMask===0||(roadMask|0)!==roadMask)
    throw Error('Eine Kollisionsmaske der Fahrbahn ist erforderlich.')
  const recorder=createRecorder(plan,source)
  const position=vehicle.chassisBody.position,forward=position.clone()
  let elapsed=0,done=false,fault=null
  function stop(){
    done=true
    world.removeEventListener('preStep',capture)
  }
  function capture(){
    if(done)return
    try{
      if(vehicle.world!==world||!(world.dt>0&&Number.isFinite(world.dt)))
        throw Error('Fahrzeug oder Zeitschritt in der Szene fehlt.')
      vehicle.getVehicleAxisWorld(1,forward)
      // CurrentVehicleSpeed is sampled before suspension impulses in Cannon.
      const contacts=info.map(({raycastResult:r})=>Boolean(r.hasHit&&(r.body?.collisionFilterGroup&roadMask)))
      done=recorder.sample({time:elapsed,x:position.x,y:position.y,z:position.z,
        yaw:Math.atan2(forward.x,forward.y),speed:vehicle.currentVehicleSpeedKmHour/3.6,
        steer:-(info[0].steering+info[1].steering)/2,contacts})
      elapsed+=world.dt
    }catch(error){
      // A recording failure must not stop or change the game's physics.
      fault=error
      done=true
    }
    // Cannon traverses a live array. Do not remove listeners mid-dispatch.
    if(done)queueMicrotask(stop)
  }
  world.addEventListener('preStep',capture)
  return {
    get done(){return done},
    stop,
    finish(){
      stop()
      if(fault)throw fault
      return recorder.finish()
    }
  }
}
