import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {decode} from './network.mjs'
import {street,profile,drive,scan} from './fahrwerk-core.mjs'
const read=f=>readFileSync(new URL('./city/'+f,import.meta.url))
const meta=JSON.parse(read('manifest.json'))
const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(read))))
const net={...load('net'),meta,blocks:load('blocks'),ground:decode(load('ground'))}

const road=street(net),ref=profile('reference')
const cases={
  reference:[17,49664,13,[9,0,0,4]],
  compact:[14,49516,3,[0,0,0,3]],
  sport:[4,49804,78,[33,9,0,51]],
  van:[14,50240,44,[16,0,0,28]]
}

test('invalid inputs never reach the physics engine',()=>{
  for(const entry of [{mass:Infinity},{length:2},{cg:1},{width:1.55},{travel:.55},{lock:0},{key:'van'},[]])
    assert.throws(()=>profile('reference',entry))
  assert.throws(()=>profile('constructor'))
  assert.throws(()=>street(net,{station:-1}))
  assert.throws(()=>street(net,{limit:0}))
  assert.throws(()=>street(net,{v:'no'}))
  assert.throws(()=>drive({track:{...road.track,length:1}},ref))
})

test('Hipkendahl sweep from -100 to +100 cm at 120 Hz',()=>{
  assert.equal(road.v,'opening')
  assert.equal(road.start.s.toFixed(2),'457.04')
  for(const [key,[count]] of Object.entries(cases)){
    const result=scan(road,profile(key))
    assert.equal(result.clean,count)
    assert.equal(result.frames.length,21)
    for(const [i,f] of result.frames.entries()){
      assert.equal(f.dx,(i-10)/10)
      assert.equal(f.run.length,31)
      assert.equal(f.run.at(-1).time,.25)
      assert.equal(f.run.flatMap(s=>s.hits).length,124)
      assert.equal(f.hits+f.losses.reduce((a,b)=>a+b),124)
    }
    if(key==='reference'){
      assert.deepEqual(result.frames[3].losses,[5,0,0,0])
      assert.equal((result.frames[3].run[0].hits[0].tipGap*1000).toFixed(1),'4.7')
      assert.deepEqual(result.frames.slice(3,6).map(f=>f.state),['miss','edge','full'])
      assert.equal(result.frames.at(-1).state,'edge')
    }
    if(key==='sport'){
      assert.equal(result.frames[10].hits,115)
      assert.equal(result.frames[16].hits,121)
      assert.equal((result.frames[16].run[0].hits[0].tipGap*1000).toFixed(1),'1.4')
      assert.equal(result.frames[17].hits,124)
    }
  }
})

test('original, additional station and mechanical limit use separate inputs',()=>{
  const base=street(net,{v:'original'})
  assert.equal(scan(base,ref).frames[10].hits,67)
  const custom=street(net,{station:452})
  assert.ok(Math.abs(custom.start.s-452)<.2)
  assert.equal(scan(road,profile('reference',{lock:15})).frames[10].steer,-15)
})

test('free 120 Hz bodies reach the end with recorded losses, wheel spacing and real underside samples',()=>{
  for(const [key,[,checks,lost,losses]] of Object.entries(cases)){
    const p=profile(key)
    const result=drive(road,p)
    assert.equal(result.finished,true)
    assert.equal(result.checks,checks)
    assert.equal(result.lost,lost)
    assert.deepEqual(result.losses,losses)
    assert.ok(result.peakSteer>10&&result.peakSteer<=p.lock+.001)
    assert.ok(result.minGap>0)
    assert.ok(result.history.some(f=>f.lowest!==null&&f.lowest>=0&&f.lowest<9))
    const times=new Set(result.history.map(f=>Math.round(f.time*120)))
    assert.equal(times.size,result.history.length)
    for(const e of result.events)assert.ok(times.has(e.tick))
    if(key==='reference'){
      const hit=result.history.find(f=>f.mask!==0)
      assert.equal(hit.s.toFixed(2),'452.00')
      assert.equal(hit.mask,1)
      for(const frame of result.history){
        const [a,b,c]=frame.hits
        const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.top-b.top)
        assert.ok(Math.abs(distance(a,b)-p.trackWidth)<1e-6)
        assert.ok(Math.abs(distance(a,c)-p.wheelbase)<1e-6)
      }
    }
  }
})

test('missing collision mesh causes a real fall, not a successful trajectory',()=>{
  const result=drive({...road,track:{...road.track,triangles:[]}},ref)
  assert.equal(result.finished,false)
  assert.equal(result.reason,'Strecke verlassen')
  assert.equal(result.checks,result.lost*4)
  assert.equal(result.minGap,null)
  assert.ok(result.history[0].hits.every(h=>h.tipGap===null))
  assert.ok(result.history.at(-1).z<result.history[0].z-1.9)
})
