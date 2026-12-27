import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createCar,stepCar} from './freifahrt-physik.mjs'

const asphalt={
  near:()=>({buildings:[],rails:[]}),ground:()=>0,
  locate:()=>({onRoad:true}),inside:()=>true
}
const spawn=(world=asphalt,v=0)=>({...createCar(0,0,0,world),v})
const run=(car,n,input,world=asphalt)=>{
  for(let i=0;i<n;i++)stepCar(car,input,world)
  return car
}
const gas={gas:true},brake={handbrake:true}
const near=(a,b,tolerance=1e-8)=>assert.ok(Math.abs(a-b)<tolerance,`${a} vs ${b}`)

test('four springs support the car, with load transfer to the rear, front and outside tyres',()=>{
  const car=spawn()
  assert.equal(car.wheels.length,4)
  for(const w of car.wheels){
    near(w.load,1440*9.81/4)
    assert.deepEqual([w.contact,w.travel,w.damper,w.grip,w.omega],[true,0,0,1,0])
  }
  run(car,100,gas)
  assert.ok(car.wheels[2].load>car.wheels[0].load)
  assert.ok(car.wheels.every(w=>w.omega>0&&w.slip>0))
  run(car,20,brake)
  assert.ok(car.wheels[0].load>car.wheels[2].load)
  assert.ok(car.wheels.every(w=>w.slip<0))
  const bend=run(spawn(asphalt,20),60,{right:true})
  const [fl,fr,rl,rr]=bend.wheels
  assert.ok(fl.load>fr.load&&rl.load>rr.load)
  assert.ok(fl.travel>fr.travel&&rl.travel>rr.travel)
  assert.ok(fl.spin>fr.spin&&rl.spin>rr.spin)
  near(fl.load+fr.load+rl.load+rr.load,1440*9.81)
})

test('a one-sided hole unloads individual tyres, then the struts catch the landing and settle',()=>{
  const road={...asphalt,ground:(x,y)=>x>0&&y>2&&y<3?-.12:0}
  const car=spawn(road,16)
  let front=false,rear=false,caught=false,bodyMotion=false
  for(let i=0;i<60;i++){
    stepCar(car,gas,road)
    const [fl,fr,rl,rr]=car.wheels
    assert.ok(fl.contact&&rl.contact)
    for(const w of car.wheels){
      assert.ok(w.z>=w.surface&&w.travel>=-.105&&w.travel<=.125)
      if(!w.contact){
        assert.ok(w.z>w.surface&&w.omega>0)
        assert.equal(w.load,0)
        assert.equal(w.grip,0)
      }
    }
    if(!fr.contact&&!rear&&fr.surface<0){
      front=true
      assert.ok(fr.travel<fl.travel&&fr.damper<0)
      assert.ok(rr.contact)
    }
    if(front&&fr.contact&&fr.damper>0&&fr.load>5000)caught=true
    if(!rr.contact&&fr.contact&&caught)rear=true
    if(car.bodyLean<-.01&&car.heave<-.01)bodyMotion=true
  }
  assert.ok(front&&caught&&rear&&bodyMotion)
  run(car,370,brake,road)
  assert.ok(!car.settling&&car.v===0)
  for(const w of car.wheels){
    assert.equal(w.contact,true)
    near(w.travel,0,1e-5)
    near(w.load,1440*9.81/4,.5)
  }
})

test('a drop leaves the vehicle airborne with no tyre braking, then permits a controlled stop',()=>{
  const road={...asphalt,ground:(x,y)=>y>5?-.55:0}
  const car=spawn(road,22)
  for(let i=0;i<90&&car.wheels.some(w=>w.contact);i++)stepCar(car,gas,road)
  assert.ok(car.wheels.every(w=>!w.contact))
  const {v,yaw}=car
  stepCar(car,{...brake,right:true},road)
  assert.equal(car.v,v)
  assert.equal(car.yaw,yaw)
  assert.deepEqual([car.frontSlip,car.rearSlip],[0,0])
  run(car,480,brake,road)
  assert.ok(car.wheels.every(w=>w.contact&&w.load>0))
  assert.ok(car.v===0&&!car.settling)
  near(car.heave,0,1e-5)
})

test('split grip pulls braking toward the stronger side, including on mirrored wet verges',()=>{
  const split=(side,wet)=>{
    const road={...asphalt,locate:x=>side*x<.5?{onRoad:true}:null}
    return run(spawn(road,20),25,{...brake,wet},road)
  }
  const dry=split(0,false),left=split(-1,false),right=split(1,false),rain=split(1,true)
  assert.ok(dry.distance<right.distance&&right.distance<rain.distance)
  assert.ok(left.yaw>.005&&right.yaw<-.005&&rain.yaw<0)
  near(left.x,-right.x)
  near(left.yaw,-right.yaw)
  assert.deepEqual(right.wheels.map(w=>w.grip),[1,.56,1,.56])
  assert.deepEqual(rain.wheels.map(w=>w.grip),[.72,.56*.72,.72,.56*.72])
  assert.ok(Math.abs(right.wheels[1].slip)>Math.abs(right.wheels[0].slip))
})

test('holding throttle gives understeer, lifting off at the same steering input rotates the rear',()=>{
  const turn={gas:true,right:true}
  const entry=run(spawn(asphalt,20),60,turn)
  // Compare axle slip angles and observed yaw with the rolling geometry.
  function balance(car){
    const steer=car.steer*.34
    const front=steer-Math.atan2(car.tyreSide+1.32*car.tyreYaw,car.v)
    const rear=-Math.atan2(car.tyreSide-1.32*car.tyreYaw,car.v)
    const yaw=car.v*Math.tan(steer)/2.64
    near(car.frontSlip,front)
    near(car.rearSlip,rear)
    return {front,rear,ratio:car.yawRate/yaw}
  }
  const power=balance(run({...entry},60,turn))
  const coast=balance(run({...entry},120,{right:true}))
  assert.ok(power.front>power.rear+.01&&power.ratio<.9)
  assert.ok(coast.rear>coast.front+.01&&coast.ratio>1.1)
  const left=run(spawn(asphalt,20),120,{left:true,gas:true})
  near(left.frontSlip,-power.front)
  near(left.rearSlip,-power.rear)
})

test('inclined rolling starts stay planted, the suspension can rest with a tyre hanging free',()=>{
  const hill={...asphalt,ground:(x,y)=>.15*x+.25*y}
  const car=spawn(hill,22)
  for(let i=0;i<180;i++){
    stepCar(car,gas,hill)
    assert.ok(car.wheels.every(w=>w.contact))
    near(car.bodyLean,.15)
    assert.ok(Math.abs(car.heave)<.01)
  }
  const ledge={...asphalt,ground:(x,y)=>x>0&&y>0?-.5:0}
  const parked=run(spawn(ledge),340,{},ledge)
  assert.ok(!parked.settling)
  assert.ok(parked.wheels.some(w=>!w.contact&&w.load===0))
  near(parked.wheels.reduce((f,w)=>f+w.load,0),1440*9.81,1)
})

test('successive abrupt crests bound body separation from the local wheel plane',()=>{
  const road={...asphalt,ground:(x,y)=>.9*Math.cos(.3*y)+.06*Math.sin(6*x)}
  const car=spawn(road,20)
  let gap=0
  for(let i=0;i<450;i++){
    stepCar(car,gas,road)
    const floor=car.wheels.reduce((f,w)=>f+w.surface,0)/4
    gap=Math.max(gap,car.heave+car.z-floor)
    for(const w of car.wheels)assert.ok(w.z>=w.surface&&w.travel>=-.105&&w.travel<=.125)
  }
  near(gap,.55)
  run(car,610,brake,road)
  assert.ok(!car.settling&&car.v===0)
})

test('gear shifts reduce torque and engine speed, each intermediate value survives JSON replay',()=>{
  const car=spawn()
  assert.deepEqual([car.gear,car.rpm],[1,850])
  const gears=[car.gear]
  let replay,frame,reference
  for(let i=0;i<1100;i++){
    stepCar(car,gas,asphalt)
    assert.ok(car.rpm>=850&&car.rpm<=6950)
    if(replay){
      stepCar(replay,gas,asphalt)
      assert.deepEqual(car,replay)
    }
    if(car.gear!==gears.at(-1)){
      gears.push(car.gear)
      assert.ok(car.shiftTime>0)
      const shift={...car}
      run(shift,6,gas)
      assert.ok(shift.rpm<car.rpm&&shift.ax<car.ax)
      if(car.gear===2){
        frame={...car}
        reference=structuredClone(frame)
        replay=JSON.parse(JSON.stringify(frame))
      }
    }
  }
  assert.deepEqual(gears,[1,2,3,4,5])
  assert.deepEqual(frame,reference)
  run(car,350,brake)
  assert.deepEqual([car.gear,car.rpm,car.v],[1,850,0])
  run(car,50,{brake:true})
  assert.ok(car.gear===-1&&car.v<0&&car.rpm>850)
  assert.ok(car.wheels.every(w=>w.omega<0))
})
