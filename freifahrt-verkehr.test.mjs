import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {decode} from './network.mjs'
import {createCity} from './freifahrt-stadt.mjs'
import {home,startOn,catalogue} from './freifahrt-weg.mjs'
import {blocked,createCar,stepCar} from './freifahrt-physik.mjs'
import {createTraffic,trafficMesh,trafficStart,trafficWorld} from './freifahrt-verkehr.mjs'

const read=f=>readFileSync(new URL(f,import.meta.url))
const meta=JSON.parse(read('city/manifest.json'))
const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(f=>read('city/'+f)))))
const city=createCity({...load('net'),ground:decode(load('ground')),blocks:load('blocks')})
const centre=home(city),right=trafficStart(city,centre)
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
function drive(p=right,eco=false){
  const sim=createTraffic(city,eco),car=createCar(p.x,p.y,p.yaw,city)
  sim.reset(car)
  return {car,sim}
}

test('right-hand start is safe and idempotent on every named street, including narrow and obstructed lanes',()=>{
  const sim=createTraffic(city)
  let shifted=0,unsafe=0,active=0
  for(const {way,name} of catalogue(city)){
    const p=startOn(city,way),q=trafficStart(city,p)
    assert.deepEqual(trafficStart(city,q),q,name)
    assert.equal(city.locate(q.x,q.y).road.way,way,name)
    if(p.road.width<6)assert.deepEqual(q,p,name)
    else if(distance(p,q)>.1){
      shifted++
      assert.ok(Math.abs(distance(p,q)-Math.min(1.8,p.road.width/4))<1e-6,name)
      assert.ok((q.x-p.x)*Math.cos(p.yaw)-(q.y-p.y)*Math.sin(p.yaw)>0,name)
    }else unsafe++
    const state=sim.reset(q)
    if(state.vehicles.some(v=>!v.parked))active++
    assert.ok(state.vehicles.every(v=>distance(v,q)>=14),name)
    for(const light of state.lights){
      const {x,y}=light.post
      assert.equal(city.locate(x,y)?.onRoad,false,name)
      const area=city.near(x,y,.23)
      assert.equal(area.buildings.length+area.rails.length,0,name)
    }
    assert.equal(blocked(trafficWorld(city,state),q.x,q.y,q.yaw),false,name)
    assert.equal(blocked(city,p.x,p.y,p.yaw),false,name)
  }
  assert.ok(shifted>1700&&unsafe>0)
  assert.ok(active>2000)
})

test('tight turns near Achterbergweg stay on the street and respect the yaw rate despite short OSM edges',()=>{
  const {sim,car}=drive(trafficStart(city,startOn(city,256877655)))
  let peak=0
  for(let i=0;i<15*90;i++){
    const before=car.traffic
    const current=sim.step(car)
    for(const a of current.vehicles){
      if(a.parked)continue
      assert.ok(city.locate(a.x,a.y)?.onRoad)
      const b=before.vehicles.find(v=>v.id===a.id)
      if(!b)continue
      const delta=a.yaw-b.yaw
      peak=Math.max(peak,90*Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta))))
      assert.ok(distance(a,b)<=12/90+.001)
    }
  }
  assert.ok(peak>1&&peak<=1.401)
})

test('Westkotter: the oncoming car brakes for red, clears at green and passes on its own lane',()=>{
  const {sim,car}=drive()
  const {signal,vehicles}=car.traffic
  assert.equal(signal.color,'red')
  assert.ok(signal.distance>23&&signal.distance<24)
  const approaching=vehicles.find(a=>!a.parked&&a.y>car.y+50&&Math.abs(a.x-car.x)<5)
  assert.ok(approaching.v>9)
  let last=approaching,closest=Infinity,sawAmber=false
  for(let tick=1;tick<=18*90;tick++){
    const state=sim.step(car)
    const a=state.vehicles.find(v=>v.id===approaching.id)
    assert.ok(Math.abs(a.v-last.v)<=6/90+.0001,'bounded acceleration')
    assert.ok(city.locate(a.x,a.y).onRoad)
    const lamps=state.lights.filter(l=>l.id===signal.id)
    assert.ok(new Set(lamps.filter(l=>l.color==='green').map(l=>l.group)).size<=1)
    if(tick===3*90)assert.ok(a.v>0&&a.v<5&&a.brake&&a.reason==='signal')
    if(tick===5*90){
      assert.equal(a.v,0)
      const lamp=lamps.find(l=>Math.cos(l.yaw-a.yaw)>.98)
      const gap=(lamp.x-a.x)*Math.sin(lamp.yaw)+(lamp.y-a.y)*Math.cos(lamp.yaw)-2.16
      assert.equal(lamp.color,'red')
      assert.ok(gap>=0&&gap<.4,'front bumper before stop stripe')
    }
    if(tick===8*90)assert.ok(state.signal.color==='green'&&a.v>4&&!a.brake)
    if(state.signal.color==='amber')sawAmber=true
    closest=Math.min(closest,distance(car,a))
    last=a
  }
  assert.ok(closest>3.5&&closest<4.2&&last.y<car.y)
  assert.ok(sawAmber)
  assert.equal(car.traffic.signal.color,'red')
})

test('side road yields, queue keeps a gap, then a blinking left turn follows the connected street',()=>{
  const {sim,car}=drive()
  const side=car.traffic.vehicles.filter(v=>!v.parked&&v.x<car.x-20&&v.y>car.y&&v.y<car.y+35)
    .sort((a,b)=>b.x-a.x)
  assert.ok(side.length>=2)
  let start,through,finish
  for(let tick=1;tick<=26*90;tick++){
    const state=sim.step(car)
    const a=state.vehicles.find(v=>v.id===side[0].id),b=state.vehicles.find(v=>v.id===side[1].id)
    assert.ok(distance(a,b)>4.4)
    if(tick===19*90)start=a
    if(tick===23*90)through=a
    if(tick===26*90)finish=a
  }
  assert.equal(start.indicator,-1)
  assert.equal(start.v,0)
  assert.equal(start.reason,'signal')
  assert.equal(city.locate(start.x,start.y).road.name,'Wuppermannstraße')
  assert.ok(through.v>3&&through.indicator===-1&&through.yaw<start.yaw)
  assert.equal(city.locate(finish.x,finish.y).road.name,'Westkotter Straße')
  assert.ok(finish.indicator===0&&finish.yaw<.5&&finish.v>6)
})

test('AI gives the player room; a deliberate driving contact uses swept vehicle physics and never contaminates the city',()=>{
  const {sim,car}=drive(centre)
  for(let i=0;i<15*90;i++)sim.step(car)
  const waiting=car.traffic.vehicles.find(v=>v.reason==='player')
  assert.ok(waiting.v===0&&waiting.brake&&distance(waiting,car)>5)
  const active=trafficWorld(city,car.traffic)
  const parked=car.traffic.vehicles.find(v=>v.parked)
  assert.equal(blocked(active,parked.x,parked.y,parked.yaw),true)
  assert.equal(blocked(city,parked.x,parked.y,parked.yaw),false)
  assert.equal(trafficWorld(city,null),city)
  const next=drive()
  let world
  for(let i=0;i<5*90&&!next.car.hit;i++){
    world=trafficWorld(city,next.sim.step(next.car))
    stepCar(next.car,{gas:true},world)
  }
  assert.equal(next.car.hit?.kind,'traffic')
  assert.ok(next.car.traffic.vehicles.some(a=>!a.parked&&a.id===next.car.hit.id))
  assert.equal(blocked(world,next.car.x,next.car.y,next.car.yaw),false)
})

test('replays retain their own signal, walker and vehicle states; both mesh levels have finite lit geometry',()=>{
  for(const eco of [true,false]){
    const {sim,car}=drive(right,eco)
    const first=car.traffic,copy=structuredClone(first)
    assert.ok(first.walkers.length>0&&first.vehicles.some(a=>a.parked))
    for(let i=0;i<45;i++)sim.step(car)
    assert.ok(distance(first.walkers[0],car.traffic.walkers[0])>.05)
    assert.deepEqual(first,copy)
    assert.deepEqual(sim.reset(car),copy)
    const {bytes,count}=trafficMesh(city,first,eco)
    assert.ok(count%3===0&&count>1000&&bytes.length>count*16)
    const tags=new Set(),points=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4)
    for(let i=0;i<points.length;i+=4){
      assert.ok(Number.isFinite(points[i]+points[i+1]+points[i+2]))
      tags.add(bytes[4*i+15])
    }
    for(const tag of [222,224,225,226,227,255])assert.ok(tags.has(tag))
  }
  assert.equal(trafficMesh(city,null).count,0)
})
