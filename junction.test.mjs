import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {decode,xy} from './network.mjs'
import {junctions,planFor,readPlan,turnPath,lane,traffic} from './junction.mjs'

const city=name=>readFileSync(new URL('./city/'+name,import.meta.url))
const meta=JSON.parse(city('manifest.json'))
const unpack=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(city))))
const net={...unpack('net'),ground:decode(unpack('ground')),meta}
const sites=junctions(net)
const bach=sites.find(s=>s.node===3905)
const ost=sites.find(s=>s.node===73311)

test('real shared node at Bachstraße, including the measured approach angles and terrain',()=>{
  assert.ok(sites.length>10000)
  assert.equal(ost.arms.length,4)
  assert.deepEqual(bach.arms.map(a=>a.name),['Bachstraße','Mühlenweg','Westkotter Straße'])
  assert.ok(Math.abs(bach.z-157.02)<.1)
  assert.deepEqual([bach.x,bach.y],xy(net,bach.node-1))
  for(const a of bach.arms){
    const [x,y]=xy(net,a.to-1)
    const [u,v]=lane(a,Math.hypot(x-bach.x,y-bach.y),0)
    assert.ok(Math.hypot(x-bach.x-u,y-bach.y+v)<1e-8)
  }
})

test('equal positions, non-road ways and access restrictions cannot create a junction',()=>{
  const data={...net,nodes:[1000,1000,2000,1000,1000,2000,1000,1000,1000,500],
    roads:[['A','road',1,0,[1,0,2]],['B','road',2,0,[3,4]],
      ['','road',3,4,[0,4]],['','steps',4,0,[0,4]]]}
  assert.equal(junctions(data).length,0)
  data.roads[2][3]=0
  assert.equal(junctions(data).length,1)
})

test('JSON plan preserves edits and rejects mismatched networks and unsafe settings',()=>{
  const p=planFor(ost)
  p.turns[1][2]=false;p.amber=4;p.green[0]=23
  assert.deepEqual(readPlan(ost,JSON.parse(JSON.stringify(p))),p)
  assert.throws(()=>readPlan(bach,p))
  for(const invalid of [{source:'different'},{exits:[]},{green:[2,3]},{amber:0},{demand:1e6},{clear:-1}]){
    assert.throws(()=>readPlan(ost,{...p,...invalid}))
  }
  p.turns[1][1]=true
  assert.throws(()=>readPlan(ost,p))
  p.turns[1].fill(false)
  assert.throws(()=>readPlan(ost,p))
})

test('curve geometry connects the correct offset lanes continuously in metres',()=>{
  for(const s of [bach,ost]){
    s.arms.forEach((a,i)=>s.arms.forEach((b,j)=>{
      if(i===j)return
      const path=turnPath(s,i,j)
      assert.deepEqual(path.at(0),lane(a,s.radius,-1.6))
      assert.deepEqual(path.at(path.length),lane(b,s.radius,1.6))
      for(let d=-1;d<path.length+1;d+=.1){
        const [u,v]=path.at(d),[x,y]=path.at(d+.1)
        assert.ok(Math.hypot(u-x,v-y)<=.100001)
      }
    }))
  }
})

test('green, amber, all red and next green respect edited times with zero inflow',()=>{
  const plan=planFor(ost);plan.demand=0;plan.green[0]=11;plan.amber=4;plan.clear=3
  const sim=traffic(ost,plan)
  sim.advance(10);assert.equal(sim.phase,'green')
  sim.advance(1);assert.equal(sim.phase,'amber')
  sim.advance(4);assert.equal(sim.phase,'clear')
  sim.advance(3);assert.equal(sim.phase,'green')
  assert.equal(sim.arm,1)
  assert.equal(sim.arrived,0)
  assert.throws(()=>sim.advance(NaN))
})

test('high demand creates a queue without admitting conflicting or forbidden turns',()=>{
  const plan=planFor(ost)
  plan.demand=1800;plan.turns[0][1]=false
  const sim=traffic(ost,plan)
  for(let i=0;i<30*120;i++){
    sim.advance(1/30)
    const inside=sim.cars.filter(c=>c.s>=-2.3&&c.s<=c.path.length+2.5)
    assert.ok(inside.length<=1)
    assert.equal(inside[0]??null,sim.active)
    if(sim.active){
      assert.equal(sim.active.from,sim.arm)
      assert.ok(plan.turns[sim.arm][sim.active.to])
    }
    const tails=[]
    for(const c of sim.cars)if(!c.entered){
      if(tails[c.from]!==undefined)assert.ok(tails[c.from]-c.s>=5.7999)
      tails[c.from]=c.s
    }
  }
  assert.ok(sim.served>10&&sim.waiting>10&&sim.wait>0)
})

test('simulation is independent of animation frame rate',()=>{
  const snapshot=fps=>{
    const sim=traffic(bach,planFor(bach))
    for(let i=0;i<fps*90;i++)sim.advance(1/fps)
    return [sim.time,sim.phase,sim.arm,sim.wait,sim.arrived,sim.served,sim.waiting,
      sim.cars.map(c=>[c.from,c.to,c.speed,c.s])]
  }
  assert.deepEqual(snapshot(24),snapshot(60))
  assert.deepEqual(snapshot(30),snapshot(144))
})
