import {test} from 'node:test'
import assert from 'node:assert/strict'
import {buildings} from './buildings.mjs'
import {circuit,vehicleBuffer} from './motorsport.mjs'
import {course} from './trial.mjs'

test('paired window corners share a diagonal, and Eco keeps glass on nearby buildings',()=>{
  const house=[[0,0],[12,0],[12,10],[0,10]]
  const blocks=[house,house.map(([x,y])=>[x-103,y])]
  function panes(eco){
    const glass=[]
    buildings({buildings:blocks,route:[[-4,-3]],eco},{heights:[14,14]},()=>120,
      (a,b,c,material,shade,uv)=>{
        if(uv)glass.push({points:[a,b,c],uv,material,shade})
      })
    return glass
  }
  const normal=panes(false),eco=panes(true)
  assert.ok(eco.length>0&&eco.length<normal.length)
  assert.deepEqual(normal.filter(q=>q.points[0][0]>-50),eco)
  for(let i=0;i<normal.length;i+=2){
    const a=normal[i],b=normal[i+1]
    assert.deepEqual(a.uv,[0,1,3])
    assert.deepEqual(b.uv,[0,3,2])
    assert.equal(a.material,b.material)
    assert.equal(a.shade,b.shade)
    assert.deepEqual(a.points[0],b.points[0])
    assert.deepEqual(a.points[2],b.points[1])
  }
})

test('lamp peaks lie at the physical posts, including beside a missing lane',()=>{
  for(const size of [3,65]){
    const route=Array.from({length:size},(_,i)=>[0,i*3,120,i*3])
    const track=course(route,6,true)
    const lamps=[],vertices=[]
    circuit(track,(a,b,c,material,shade,details)=>{
      if(material!=='tarmac'||!details)return
      for(const [index,[x,y]] of [a,b,c].entries()){
        const [u,power]=details[index]
        assert.equal(u,.5+x/6)
        vertices.push([y,power])
      }
    },lamps)
    assert.equal(vertices.length,track.triangles.length*3)
    const posts=lamps.filter(([,power])=>power===1.2).map(([p])=>p[1])
    assert.equal(!!posts.length,size>3)
    for(const [s,power] of vertices){
      assert.equal(power===1,posts.includes(s))
      assert.ok(power>=0&&power<=1)
      if(!posts.length)assert.equal(power,0)
    }
  }
})

test('braking reuses the bounded vehicle buffer and increases both tail light outputs',()=>{
  const render=vehicleBuffer()
  const car={x:51,y:82,z:126,grade:.06,v:20,steer:.3,s:58,yaw:1.9}
  const rolling=render(car)
  const read=body=>[0,1].map(i=>body.bytes[16*(body.count+i)+12])
  const base=read(rolling)
  const braking=render({...car,brake:true})
  assert.equal(rolling.bytes.buffer,braking.bytes.buffer)
  assert.equal(braking.bytes.byteLength,16*(braking.count+2))
  assert.ok(braking.bytes.buffer.byteLength<=65536)
  assert.ok(read(braking).every((v,i)=>v>base[i]))
})
