import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {decode} from './network.mjs'
import {vehicleBuffer} from './motorsport.mjs'
import {createCity} from './freifahrt-stadt.mjs'
import {home,startOn} from './freifahrt-weg.mjs'
import {blocked,corners,createCar,stepCar} from './freifahrt-physik.mjs'

const gas={gas:true},left={gas:true,left:true},right={gas:true,right:true}
function field({buildings=[],rails=[],...overrides}={}){
  return {near:()=>({buildings,rails}),ground:()=>0,locate:()=>({onRoad:true}),inside:()=>true,...overrides}
}
function drive(world,car,n,input){
  for(let i=0;i<n;i++){
    assert.equal(stepCar(car,input,world),car.hit)
    assert.equal(blocked(world,car.x,car.y,car.yaw),false)
  }
  return car
}

test('flat-ground envelope encloses the rendered body, tyres at full lock and rear diffuser',()=>{
  const buffer=vehicleBuffer(),world=field()
  const [[xmin,ymax],[xmax],[,ymin],[xlast,ylast]]=corners(createCar(0,0,0,world))
  assert.deepEqual([xmin,xmax,ymin,ymax],[-1.038,1.038,-2.420,2.314])
  assert.deepEqual([xlast,ylast],[xmin,ymin])
  for(const steer of [-1,0,1])for(const s of [0,.5,1.3]){
    const {bytes,count}=buffer({...createCar(0,0,0,world),steer,s,v:8})
    const p=new Float32Array(bytes.buffer)
    for(let i=0;i<count*4;i+=4){
      assert.ok(p[i]>=xmin&&p[i]<=xmax)
      assert.ok(p[i+1]>=ymin&&p[i+1]<=ymax)
    }
  }
})

test('steering is continuous and symmetric, returns to centre and reverses yaw in reverse',()=>{
  const world=field(),spawn=()=>createCar(0,0,0,world)
  const a=drive(world,spawn(),135,left),b=drive(world,spawn(),135,right)
  assert.ok(a.x<-3&&a.y>3&&a.yaw<-.6)
  assert.equal(a.x,-b.x)
  assert.equal(a.y,b.y)
  assert.equal(a.yaw,-b.yaw)
  drive(world,b,18,{})
  const {yaw,v}=b
  assert.equal(b.steer,0)
  drive(world,b,18,{})
  assert.equal(b.yaw,yaw)
  assert.ok(b.v<v)
  const c=drive(world,spawn(),90,{brake:true,right:true})
  assert.ok(c.v<0&&c.y<0&&c.yaw<0)
  assert.equal(c.s,-c.distance)
  drive(world,c,180,gas)
  assert.ok(c.v>0&&c.distance>Math.abs(c.s))
  drive(world,c,180,{gas:true,handbrake:true})
  assert.equal(c.v,0)
  assert.equal(c.brake,true)
})

test('terrain, traction and rain change acceleration, turning and braking distances',()=>{
  const dry=field(),hills=field({ground:(x,y)=>100+.2*y}),grass=field({locate:()=>null})
  const uphill=drive(hills,createCar(0,0,0,hills),180,gas)
  assert.equal(uphill.z,hills.ground(uphill.x,uphill.y))
  assert.ok(Math.abs(uphill.grade-.2)<1e-10)
  const flat=drive(dry,createCar(0,0,0,dry),180,gas)
  assert.ok(uphill.v<flat.v)
  const rain=drive(dry,createCar(0,0,0,dry),180,{...gas,wet:true})
  assert.ok(rain.v<flat.v)
  const off=drive(grass,createCar(0,0,0,grass),450,gas)
  assert.ok(!off.onRoad&&off.v<=7&&off.distance>20)
  const run=input=>drive(dry,{...createCar(0,0,0,dry),v:20},90,input)
  assert.ok(run({right:true,wet:true}).yaw<run({right:true}).yaw)
  assert.ok(run({brake:true,wet:true}).distance>run({brake:true}).distance)
})

test('spawn checks the entire rotated footprint, even inside a large concave building',()=>{
  const ring=[[-30,-20],[30,-20],[30,20],[2,20],[2,-4],[-2,-4],[-2,20],[-30,20],[-30,-20]]
  const world=field({buildings:[{id:7,ring}]})
  assert.equal(blocked(world,0,0,0),false)
  assert.equal(blocked(world,0,0,Math.PI/2),true)
  assert.equal(blocked(world,0,0,Math.PI/4),true)
  assert.throws(()=>createCar(15,0,0,world),RangeError)
  assert.throws(()=>createCar(NaN,0,0,world),RangeError)
})

test('a top-speed sweep hits the first wall, stops at the lamps and leaves room to reverse',()=>{
  const wall=(id,y)=>({id,ring:[[-4,y],[4,y],[4,y+.01],[-4,y+.01]]})
  const world=field({buildings:[wall(5,2.50),wall(6,2.45)]})
  const car=createCar(0,0,0,world)
  car.v=36
  const hit=stepCar(car,gas,world)
  assert.equal(hit.kind,'building')
  assert.equal(hit.id,6)
  assert.ok(hit.speed>35.9)
  assert.equal(hit.y,2.45)
  assert.equal(car.v,0)
  assert.ok(car.y>0&&Math.abs(car.y+2.314-2.45)<.001)
  drive(world,car,120,gas)
  assert.ok(car.y+2.314<2.45)
  drive(world,car,90,{brake:true})
  assert.ok(car.y<-1&&car.v<0)
  assert.equal(car.hit,null)
})

test('a grazing sweep catches a corner even when both endpoint poses would be clear',()=>{
  const pin={id:1,ring:[[-1.036,2.35],[-1.035,2.35],[-1.036,2.351]]}
  const world=field({buildings:[pin]})
  const car=createCar(0,0,0,world)
  car.v=36
  const free=drive(field(),{...car},1,right)
  assert.equal(blocked(world,free.x,free.y,free.yaw),false)
  assert.equal(stepCar(car,right,world)?.id,1)
  assert.ok(car.distance<free.distance)
})

test('guardrails have 8 cm rounded caps, including a direct impact at high speed',()=>{
  const world=field({rails:[{id:19,a:[0,2.6],b:[0,14]}]})
  assert.equal(blocked(world,-1.038-.06,2.6-2.314-.06,0),false)
  assert.equal(blocked(world,-1.038-.05,2.6-2.314-.05,0),true)
  const car=createCar(0,0,0,world)
  car.v=36
  const hit=stepCar(car,gas,world)
  assert.equal(hit.kind,'rail')
  assert.equal(hit.id,19)
  assert.equal(car.v,0)
  assert.ok(Math.abs(car.y+2.314+.08-2.6)<.001)
})

test('a shallow impact slides down the rail and steering away releases the car',()=>{
  const world=field({rails:[{id:9,a:[2,-20],b:[2,30]}]})
  const car=createCar(0,0,.25,world)
  car.v=10
  drive(world,car,80,gas)
  assert.equal(car.hit.kind,'rail')
  assert.ok(car.y>8&&car.v>5)
  drive(world,car,100,left)
  assert.equal(car.hit,null)
  assert.ok(car.x<0)
})

test('turning into a rail catches the swinging front corner and reports its location',()=>{
  const world=field({rails:[{id:11,a:[1.145,-8],b:[1.145,8]}]})
  const car=createCar(0,0,0,world)
  car.steer=1
  car.v=7
  const hit=stepCar(car,right,world)
  assert.equal(hit.kind,'rail')
  assert.ok(Math.abs(hit.y-(car.y+2.314))<.02)
  assert.ok(car.x>0&&car.v>0)
  assert.equal(car.yaw,0)
  assert.equal(blocked(world,car.x,car.y,car.yaw),false)
})

test('no corner crosses the terrain boundary and the car can back away',()=>{
  const world=field({inside:(x,y)=>y<5})
  const car=drive(world,createCar(0,0,0,world),150,gas)
  assert.equal(car.hit.kind,'boundary')
  assert.ok(car.y>2.6&&car.y+2.314<5)
  drive(world,car,60,{brake:true})
  assert.ok(car.y<2)
  assert.equal(car.hit,null)
})

test('dry keyboard drives in the Wuppertal pack turn left, hit a real footprint and reach a test rail',()=>{
  const read=f=>readFileSync(new URL(f,import.meta.url))
  const meta=JSON.parse(read('city/manifest.json'))
  const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(f=>read('city/'+f)))))
  const city=createCity({...load('net'),ground:decode(load('ground')),blocks:load('blocks')})
  const spawn=({x,y,yaw})=>createCar(x,y,yaw,city)
  const car=spawn(home(city))
  assert.equal(city.locate(car.x,car.y).road.name,'Westkotter Straße')
  for(const [ticks,input] of [[250,gas],[50,{brake:true}],[180,{left:true}],[120,gas]]){
    for(let i=0;i<ticks;i++){
      assert.equal(stepCar(car,input,city),null)
      assert.equal(car.onRoad,true)
    }
  }
  const end=city.locate(car.x,car.y)
  assert.equal(end.road.name,'Wuppermannstraße')
  assert.ok(end.distance<.3&&Math.cos(car.yaw-end.road.yaw)>.99)
  for(const [start,ticks,kind] of [[home(city),174,'building'],[startOn(city,241095951),128,'rail']]){
    const testCar=spawn(start)
    for(let i=1;i<ticks;i++)assert.equal(stepCar(testCar,left,city),null)
    const hit=stepCar(testCar,left,city)
    assert.equal(hit.kind,kind)
    assert.ok(hit.speed>6&&hit.speed<8)
    assert.ok(city.near(hit.x,hit.y,.1)[kind+'s'].some(item=>item.id===hit.id))
    assert.equal(blocked(city,testCar.x,testCar.y,testCar.yaw),false)
    drive(city,testCar,100,{brake:true})
    assert.ok(testCar.v<0&&!testCar.hit)
  }
})
