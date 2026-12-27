import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {decode} from './network.mjs'
import {home,startOn} from './freifahrt-weg.mjs'
import {createCity} from './freifahrt-stadt.mjs'
import {createCar,stepCar,corners} from './freifahrt-physik.mjs'
import {obscured,sight} from './freifahrt-blick.mjs'
import {rearView} from './freifahrt-spiegel.mjs'
import {trafficStart,createTraffic,trafficWorld} from './freifahrt-verkehr.mjs'
import {example,recorder,packet,brakeTrial} from './freifahrt-probe.mjs'

const read=f=>readFileSync(new URL(f,import.meta.url))
const meta=JSON.parse(read('city/manifest.json'))
const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(f=>read('city/'+f)))))
const city=createCity({...load('net'),ground:decode(load('ground')),blocks:load('blocks')})
const spawn=p=>createCar(p.x,p.y,p.yaw,city)

test('the rear mirror looks backwards and keeps the driver’s left on the left',()=>{
  const car=spawn(home(city))
  const dot=(a,b)=>a.reduce((n,x,i)=>n+x*b[i],0)
  for(const grade of [-.12,0,.2])for(const yaw of [-1,.4,2.1]){
    Object.assign(car,{grade,yaw,bodySlope:grade,roll:.04})
    const view=sight(city,car,1280,720,4,{}),rear=rearView(car)
    assert.ok(dot(view.right,rear.right)>.99)
    assert.ok(dot(view.forward,rear.forward)<-.95)
    assert.ok(dot(view.up,rear.up)>.95)
    assert.ok(rear.eye.every(Number.isFinite))
  }
})

test('braking before a traffic collision reuses the recorded vehicles up to the final sample',()=>{
  const car=spawn(trafficStart(city,home(city))),history=recorder(),input={gas:true}
  const sim=createTraffic(city)
  sim.reset(car)
  history.add(car,{},3)
  for(let i=0;i<450&&!car.hit;i++){
    sim.step(car)
    stepCar(car,input,trafficWorld(city,car.traffic))
    history.add(car,input,3)
  }
  history.capture()
  const early=brakeTrial(history.clip,city,90),late=brakeTrial(history.clip,city,18)
  assert.equal(car.hit.kind,'traffic')
  assert.equal(late.hit.id,car.hit.id)
  assert.ok(late.hit.speed<car.hit.speed)
  assert.ok(early.stopped)
  assert.equal(early.hit,null)
  assert.ok(early.frames.length>history.clip.length)
  for(const [i,frame] of early.frames.entries()){
    assert.equal(frame.car.traffic,history.clip[Math.min(i,history.clip.length-1)].car.traffic)
  }
  assert.ok(history.clip[0].car.traffic.tick<history.clip.at(-1).car.traffic.tick)
})

test('the driving example uses keyboard controls and comes to rest in Wuppermannstraße',()=>{
  const car=spawn(home(city))
  for(let i=0;i<693;i++){
    assert.equal(stepCar(car,example(i),city),null)
    assert.equal(car.onRoad,true)
    if(i<692)assert.ok(car.v>0)
  }
  assert.equal(car.v,0)
  assert.equal(city.locate(car.x,car.y).road.name,'Wuppermannstraße')
  assert.ok(Math.abs(car.distance-53.556)<.01)
})

test('reverse gear can pull away on the three steep wet starts in the city',()=>{
  for(const id of [342536013,443791214,35918350]){
    const car=spawn(startOn(city,id))
    for(let i=0;i<90;i++)assert.equal(stepCar(car,{brake:true,wet:true},city),null)
    assert.ok(car.v<0&&car.distance>.1)
  }
})

test('four-second rolling capture survives recovery, replays both real contacts and clears on restart',()=>{
  for(const p of [home(city),startOn(city,241095951)]){
    const car=spawn(p),history=recorder()
    for(let i=0;i<600;i++){
      const input=i<400?{}:{gas:true,left:true}
      const hit=stepCar(car,input,city)
      history.add(car,input,3)
      if(hit){history.capture();break}
    }
    const report=JSON.parse(JSON.stringify(packet(history.clip,city)))
    assert.equal(report.samples.length,4*90+1)
    assert.equal(report.street,'Westkotter Straße')
    assert.deepEqual(report.footprint,corners(car))
    assert.equal(report.obstacle.kind,p.road.way===241095951?'rail':'building')
    const copy=report.samples[0].car
    for(const frame of report.samples.slice(1)){
      stepCar(copy,frame.input,city)
      // JSON represents both +0 and -0 as 0.
      assert.deepEqual(JSON.parse(JSON.stringify(copy)),frame.car)
    }
    for(let i=0;i<400;i++){stepCar(car,{brake:true},city);history.add(car,{brake:true},3)}
    history.clear(true)
    assert.deepEqual(history.clip.at(-1).car.hit,report.obstacle)
    history.clear()
    assert.equal(history.clip,null)
  }
})

test('a house in the line of sight raises the camera, with no change to the vehicle',()=>{
  const car=spawn(home(city))
  for(let i=0;i<174;i++)stepCar(car,{gas:true,left:true},city)
  assert.equal(car.hit.kind,'building')
  const before=structuredClone(car)
  const pan={angle:Math.PI,pitch:.16,x:0,y:0,z:0,range:10.8}
  const view=sight(city,car,1200,820,2,pan)
  assert.ok(view.eye[2]>car.z+8)
  assert.equal(obscured(city,car,view.eye),false)
  assert.ok(view.project([car.x,car.y,car.z+1]))
  assert.deepEqual(car,before)
})

test('changing only the brake onset avoids both impacts at 0.5 s, but not at 0.2 s',()=>{
  for(const p of [home(city),startOn(city,241095951)]){
    const car=spawn(p),history=recorder(),input={gas:true,left:true}
    history.add(car,{},3)
    for(let i=0;i<200&&!car.hit;i++){
      stepCar(car,input,city)
      history.add(car,input,3)
    }
    history.capture()
    const source=structuredClone(history.clip)
    assert.throws(()=>brakeTrial(history.clip,city,source.length),RangeError)
    const late=brakeTrial(history.clip,city,18)
    assert.equal(late.hit.id,car.hit.id)
    assert.ok(late.hit.speed<car.hit.speed)
    const early=brakeTrial(history.clip,city,45)
    assert.ok(early.stopped)
    assert.equal(early.hit,null)
    assert.equal(early.frames.at(-1).car.v,0)
    assert.equal(early.distance.toFixed(2),car.hit.kind==='building'?'3.30':'1.02')
    assert.deepEqual(early.frames[early.start],source.at(-46))
    for(const frame of early.frames.slice(early.start+1)){
      assert.equal(frame.input.left,true)
      assert.equal(frame.input.gas,false)
      assert.equal(frame.input.handbrake,true)
    }
    assert.deepEqual(history.clip,source)
  }
})
