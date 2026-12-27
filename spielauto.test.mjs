import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {decode} from './network.mjs'
import {comparison,collisionWorld} from './fahrphysik.mjs'
import {exportSurface} from './radflaeche.mjs'
import {makeCase,createRecorder,compareDrive,listenCannon} from './spielauto.mjs'
import {demoDrive,demoVehicle} from './spielprobe.mjs'
import {Body,Plane} from './vendor/cannon-es/cannon-es.mjs'

const read=f=>readFileSync(new URL('./city/'+f,import.meta.url))
const meta=JSON.parse(read('manifest.json'))
const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(read))))
const net={...load('net'),meta,blocks:load('blocks'),ground:decode(load('ground'))}
const json=value=>JSON.parse(JSON.stringify(value))
const standard=comparison(net)
function setup(result,i){
  const plan=json(makeCase(result,i))
  const surface=json(exportSurface(result.drives[i].track,result.plans[i]))
  const run=result.runs[i]
  return {plan,surface,run,file:json(demoDrive(plan,surface))}
}
const {plan,surface,run,file}=setup(standard,0)
const count=frames=>frames.flatMap(f=>f.contacts).filter(Boolean).length

test('Hipkendahl from exported car and road alone reproduces both starts, weather and all four wheels',()=>{
  assert.equal(plan.way,35111852)
  assert.equal(plan.pose.speed,standard.pair[0].kmh/3.6)
  assert.equal(plan.pose.steer,-33*Math.PI/180)
  assert.equal(plan.pose.x,run[0].x)
  for(const result of [standard,comparison(net,{same:true}),comparison(net,{wet:true,limit:50})]){
    for(const i of [0,1]){
      const {plan,run,file}=setup(result,i)
      assert.equal(file.source,'test')
      const measured=compareDrive(plan,run,file)
      assert.equal(measured.frames.length,31)
      assert.deepEqual(measured.changes,[])
      assert.ok(measured.maxDrift<1e-8)
      if(!plan.wet)assert.equal(count(measured.frames),i===0?67:plan.start==='driver'?124:99)
    }
  }
})

test('removing the actual road loses all 67 expected contacts, changing one wheel stays local',()=>{
  const empty=demoDrive(plan,{...surface,triangles:[]})
  const result=compareDrive(plan,run,empty)
  assert.equal(count(result.frames),0)
  assert.equal(result.changes.length,67)
  assert.ok(result.maxDrift>.1)
  const altered=json(file)
  altered.frames[0].contacts[1]=true
  altered.frames[6].z+=.4
  const changed=compareDrive(plan,run,altered)
  assert.deepEqual(changed.changes,[{index:0,wheel:'VR',model:false,actual:true}])
  assert.ok(Math.abs(changed.maxDrift-.4)<1e-9)
  assert.throws(()=>demoDrive(plan,{...surface,variant:'opening'}),/Prüffläche/)
  assert.throws(()=>demoDrive(plan,{...surface,triangles:[[[0,0,0]]]}),/Dreiecke/)
})

test('independent 60 Hz simulation differs while exact downsampling yields zero differences',()=>{
  const slow=compareDrive(plan,run,demoDrive(plan,surface,60))
  assert.equal(slow.changes.length,3)
  assert.ok(slow.maxDrift>.03&&slow.maxDrift<.04)
  assert.deepEqual(slow.frames.map(f=>f.tick),Array.from({length:16},(_,i)=>i*2))
  const recorder=createRecorder(json(plan))
  for(let i=0;i<31;i+=2){
    const sample=json(file.frames[i])
    assert.equal(recorder.sample(sample),i===30)
    sample.contacts.fill(false)
  }
  const measured=compareDrive(plan,run,json(recorder.finish()))
  assert.equal(measured.source,'game')
  assert.deepEqual(measured.changes,[])
  assert.equal(measured.frames.length,16)
})

test('30, 59.94, 90 and 240 Hz use actual samples only, including half-tick ties',()=>{
  for(const hz of [30,59.94,90,240]){
    const log=demoDrive(plan,surface,hz)
    const result=compareDrive(plan,run,log)
    assert.equal(result.frames.length,Math.floor(hz*.25)+1)
    assert.equal(log.frames.length,Math.ceil(hz*.25)+1)
    for(const [i,f] of result.frames.entries()){
      assert.equal(f.tick,Math.round(i/hz*120+1e-10))
      assert.deepEqual(f.contacts,log.frames[i].contacts)
    }
    assert.ok(result.frames.at(-1).time<=.25+1e-7)
  }
  assert.throws(()=>demoDrive(plan,surface,29),/Hz/)
})

test('wrong plan, initial state, malformed measurements and timing gaps fail closed',()=>{
  for(const damage of [
    f=>f.plan.way++, f=>f.plan.origin[0]+=.001, f=>f.plan.variant='opening',f=>f.plan.wet=true,
    f=>f.plan.start='fixed', f=>f.plan.limit=50, f=>f.plan.station+=.001, f=>f.plan.axes='west,north,up',
    f=>f.plan.pose.z+=.00001,f=>f.plan.wheels.reverse(), f=>f.plan.duration=.2, f=>delete f.source,
    f=>f.source='reference',f=>f.frames[0].x+=.02, f=>f.frames[0].z+=.02, f=>f.frames[0].yaw+=.003,
    f=>f.frames[0].steer+=.003, f=>f.frames[0].speed+=.03, f=>f.frames[1].contacts[2]=1,
    f=>f.frames[2].time=f.frames[1].time, f=>f.frames[3].yaw=Infinity,f=>f.frames[4].x=NaN,
    f=>f.frames.splice(6,4),f=>f.frames.shift(),f=>f.frames.pop(),f=>f.frames[0].contacts.pop(),
    f=>f.frames.push({...f.frames.at(-1),time:.26})]){
    const bad=json(file)
    damage(bad)
    assert.throws(()=>compareDrive(plan,run,bad),String(damage))
  }
  const close=json(file)
  close.frames[0].yaw+=Math.PI*2
  close.frames[0].z+=.009
  close.frames[0].speed+=.01
  assert.deepEqual(compareDrive(plan,run,close).changes,[])
  assert.throws(()=>compareDrive(plan,standard.runs[1],file),/Referenz/)
  assert.throws(()=>compareDrive(plan,run.slice(1),file),/Referenz/)
})

test('a Node export and a Chrome start differing only by floating point roundoff agree',()=>{
  const browser=json(plan)
  browser.pose.yaw=0.911276999497873
  assert.deepEqual(compareDrive(browser,run,file).changes,[])
  browser.pose.yaw+=1e-8
  assert.throws(()=>compareDrive(browser,run,file),/Fahrplan/)
})

test('Cannon listener observes existing wheel hits, filters a foreign plane and never alters the simulation',()=>{
  function exercise(mask){
    const car=demoVehicle(plan),world=collisionWorld(surface.triangles,[0,0,0])
    const foreign=new Body({shape:new Plane(),mass:0,collisionFilterGroup:2})
    foreign.position.z=plan.pose.z-.5
    world.addBody(foreign)
    assert.throws(()=>listenCannon(plan,car,1),/addToWorld/)
    car.addToWorld(world)
    assert.throws(()=>listenCannon(plan,car,0),/Kollisionsmaske/)
    const recorder=mask?listenCannon(plan,car,mask,'test'):null
    const positions=[]
    world.addEventListener('preStep',()=>positions.push(car.chassisBody.position.toArray()))
    // Pairs of substeps can share world.time. Cannon can also defer a
    // substep on busy hosts, so compare a fixed number of physics samples.
    for(let i=0;i<36&&positions.length<36;i++)world.step(1/120,1/60)
    assert.ok(positions.length>=36)
    const log=recorder?.finish()
    return {log,positions:positions.slice(0,36)}
  }
  const road=exercise(1),other=exercise(2),plain=exercise(null)
  assert.deepEqual(road.positions,plain.positions)
  assert.deepEqual(other.positions,plain.positions)
  assert.equal(road.log.frames.length,31)
  assert.deepEqual(road.log.frames[0].contacts,[false,false,false,false])
  assert.deepEqual(other.log.frames[0].contacts,[true,true,true,true])
  assert.deepEqual(compareDrive(plan,run,road.log).frames.map(f=>f.tick),Array.from({length:31},(_,i)=>i))
})

test('faults in the observer do not throw inside the host physics step and cancellation detaches it',async()=>{
  const car=demoVehicle(plan),world=collisionWorld(surface.triangles,[0,0,0])
  car.addToWorld(world)
  const wrong=json(plan)
  wrong.pose.z+=1
  const before=world._listeners.preStep.length
  const recorder=listenCannon(wrong,car,1)
  assert.doesNotThrow(()=>world.step(1/120))
  assert.ok(recorder.done)
  await Promise.resolve()
  assert.equal(world._listeners.preStep.length,before)
  assert.throws(()=>recorder.finish(),/Startpose/)
  const cancelled=listenCannon(plan,car,1)
  cancelled.stop()
  assert.equal(world._listeners.preStep.length,before)
  assert.throws(()=>cancelled.finish(),/unvollständig/)
})
