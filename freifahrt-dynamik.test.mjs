import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createCar,stepCar,blocked} from './freifahrt-physik.mjs'

const asphalt={
  near:()=>({buildings:[],rails:[]}),ground:()=>0,
  locate:()=>({onRoad:true}),inside:()=>true
}
const start=v=>({...createCar(0,0,0,asphalt),v})
const drive=(car,ticks,input,world=asphalt)=>{
  for(let i=0;i<ticks;i++)stepCar(car,input,world)
  return car
}
const gas={gas:true},turn={gas:true,right:true}

test('power falls off at speed, chassis squats, dives and settles without moving the tyres',()=>{
  const car=drive(start(0),45,gas)
  assert.ok(car.ax>5.6&&car.pitch>.01)
  const fast=drive(start(30),45,gas)
  assert.ok(fast.ax>0&&fast.ax<2&&fast.pitch<car.pitch)
  drive(car,20,{brake:true})
  assert.ok(car.ax< -10&&car.pitch< -.02)
  drive(car,4,{handbrake:true})
  assert.equal(car.v,0)
  assert.equal(car.settling,true)
  const {x,y,distance}=car
  drive(car,110,{})
  assert.deepEqual([car.x,car.y,car.distance],[x,y,distance])
  assert.deepEqual([car.settling,car.pitch,car.pitchRate],[false,0,0])
})

test('yaw and roll build up symmetrically and unwind after the wheels have centred',()=>{
  const car=drive(start(20),1,turn)
  assert.ok(car.yawRate>0&&car.yawRate<.1&&Math.abs(car.roll)<.001)
  drive(car,59,turn)
  assert.ok(car.yawRate>.30&&car.roll< -.03&&car.lateral<0)
  const other=drive(start(20),60,{gas:true,left:true})
  for(const key of ['x','yaw','yawRate','roll','ay','lateral'])assert.equal(car[key],-other[key])
  const heading=car.yaw
  drive(car,6,{})
  assert.equal(car.steer,0)
  assert.ok(car.yaw>heading&&car.yawRate>.05&&car.roll< -.015)
  drive(car,194,{})
  for(const key of ['yawRate','lateral','roll'])assert.ok(Math.abs(car[key])<.001)
})

test('cornering grip decreases under heavy braking and in rain, straight braking recovers yaw',()=>{
  const car=drive(start(20),60,turn)
  const dry=drive({...car},20,{right:true})
  const wet=drive({...car},20,{right:true,wet:true})
  const braking=drive({...car},20,{brake:true,right:true})
  assert.ok(dry.ay>7&&wet.ay<dry.ay&&braking.ay<4&&braking.ay>0)
  assert.ok(braking.yawRate<dry.yawRate&&braking.yawRate>0)
  const heading=car.yaw
  drive(car,90,{brake:true})
  assert.ok(car.v>10&&car.yaw>heading&&car.yaw-heading<.1)
  assert.ok(Math.abs(car.yawRate)<.01)
})

test('a mid-turn JSON sample reproduces countersteering and the same 90 Hz wall contact',()=>{
  const wall={id:7,ring:[[-80,50],[80,50],[80,51],[-80,51]]}
  const world={...asphalt,near:()=>({buildings:[wall],rails:[]})}
  const car=drive(start(23),60,turn,world)
  const replay=JSON.parse(JSON.stringify(car))
  for(let tick=61;tick<=170;tick++){
    const input=tick<=110?{gas:true,left:true}:gas
    stepCar(car,input,world)
    stepCar(replay,input,world)
    assert.deepEqual(replay,car)
    if(tick<170)assert.equal(car.hit,null)
  }
  assert.equal(car.hit.kind,'building')
  assert.equal(car.hit.id,7)
  assert.ok(car.hit.speed>27&&car.pitchRate< -.4)
  assert.equal(blocked(world,car.x,car.y,car.yaw),false)
  assert.deepEqual([car.v,car.yawRate,car.lateral],[0,0,0])
  drive(car,120,{},world)
  assert.deepEqual([car.pitch,car.roll,car.settling],[0,0,false])
})
