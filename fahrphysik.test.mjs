import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {decode} from './network.mjs'
import {measureRoad} from './cannon-host.mjs'
import {comparison,roll,collisionWorld} from './fahrphysik.mjs'
import {measureWheels,compareHeights} from './radmessung.mjs'
import {World,Body,Plane,Vec3,RaycastResult} from './vendor/cannon-es/cannon-es.mjs'

const read=f=>readFileSync(new URL('./city/'+f,import.meta.url))
const meta=JSON.parse(read('manifest.json'))
const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(read))))
const net={...load('net'),meta,blocks:load('blocks'),ground:decode(load('ground'))}
const {pair,runs,plans,focus,after,drives}=comparison(net)
const counts=run=>run.map(f=>f.hits.filter(h=>h.height!==null).length)
test('free vehicle starts exactly at Hipkendahl and reacts to the revised road',()=>{
  assert.equal(after.key,'opening')
  assert.equal(focus,1)
  assert.deepEqual(pair.map(p=>p.s.toFixed(2)),['456.96','457.04'])
  for(const [i,run] of runs.entries()){
    const origin=plans[i].origin
    for(const [j,h] of run[0].hits.entries()){
      assert.ok(Math.abs(h.x+origin[0]-360000-pair[i].hits[j].x)<1e-7)
      assert.ok(Math.abs(h.y+origin[1]-5668000-pair[i].hits[j].y)<1e-7)
    }
    assert.ok(Math.hypot(run[30].x-run[0].x,run[30].y-run[0].y)>1)
    assert.equal(run[30].time,.25)
    assert.equal(plans[i].probes.length,124)
  }
  assert.equal(runs[0][0].hits[1].height,null)
  assert.equal(counts(runs[0])[0],3)
  assert.equal(counts(runs[0]).at(-1),1)
  assert.deepEqual(counts(runs[1]),Array(31).fill(4))
  assert.deepEqual(roll({...drives[1].track,triangles:[]},pair[1])[0].hits.map(h=>h.height),[null,null,null,null])
})

test('hold pose, steering, speed and suspension height fixed across road surfaces',()=>{
  const fixed=comparison(net,{same:true})
  assert.equal(fixed.offset.toFixed(2),'1.61')
  assert.deepEqual(fixed.pair[1],fixed.pair[0])
  assert.deepEqual(fixed.plans[1].probes.slice(0,4),fixed.plans[0].probes.slice(0,4))
  assert.deepEqual(counts(fixed.runs[0]),counts(runs[0]))
  const revised=counts(fixed.runs[1])
  assert.equal(revised[0],2)
  assert.equal(revised.filter(n=>n===4).length,16)
  assert.equal(revised.reduce((a,b)=>a+b),99)
  assert.throws(()=>compareHeights(plans[0],runs[0],{schema:'wuppermap/contacts/1',
    plan:fixed.plans[0],heights:fixed.runs[0].flatMap(f=>f.hits.map(h=>h.height))}),/Variante/)
})

test('replay on separate road colliders matches even the tilted rays, ignoring non-road layers',async()=>{
  for(const [side,{track}] of drives.entries()){
    const world=collisionWorld(track.triangles,track.route[0])
    const plan=JSON.parse(JSON.stringify(plans[side]))
    const other=new Body({shape:new Plane(),mass:0,collisionFilterGroup:2})
    other.position.z=plan.probes[0].top-.2
    world.addBody(other)
    const report=await measureRoad(world,plan,1)
    assert.deepEqual(compareHeights(plan,runs[side],report),[])
    assert.ok(compareHeights(plan,runs[side],await measureRoad(world,plan,2)).length>0)
    assert.throws(()=>measureRoad(world,plan,0))
  }
})

test('the bridge casts 124 real segments in another world, detects a missing road and rejects a different drive',async()=>{
  const world=new World(),ground=new Body({shape:new Plane(),mass:0})
  ground.position.z=plans[0].probes[0].top-.55
  world.addBody(ground)
  const [plan]=plans
  const report=await measureWheels(plan,(from,to)=>{
    const hit=new RaycastResult()
    return world.raycastClosest(new Vec3(...from),new Vec3(...to),{},hit)?hit.hitPointWorld.z:null
  })
  assert.ok(report.heights.some(Number.isFinite))
  const diff=compareHeights(plan,runs[0],report)
  assert.ok(diff.some(d=>d.wheel==='VR'&&d.tick===0))
  assert.throws(()=>compareHeights(plans[1],runs[1],report),/Variante/)
  world.removeBody(ground)
  const empty=await measureWheels(plan,(a,b)=>world.raycastClosest(new Vec3(...a),new Vec3(...b),{},new RaycastResult())?0:null)
  assert.equal(compareHeights(plan,runs[0],empty).length,counts(runs[0]).reduce((a,b)=>a+b))
})

test('accept exact replay and reject truncated, shifted, reordered, non-finite or out-of-range data',async()=>{
  const p=plans[1],r=runs[1]
  const file=JSON.parse(JSON.stringify({schema:'wuppermap/contacts/1',plan:p,heights:r.flatMap(f=>f.hits.map(h=>h.height))}))
  assert.deepEqual(compareHeights(p,r,file),[])
  file.heights[0]+=.011
  assert.equal(compareHeights(p,r,file).length,1)
  for(const corrupt of [f=>f.heights.pop(),f=>f.heights[0]=NaN,f=>f.plan.probes.reverse(),f=>f.plan.origin[2]++,
    f=>f.plan.wet=true,f=>{f.plan.probes[6].x+=.001;f.plan.probes[6].endX+=.001}]){
    const bad=structuredClone(file);corrupt(bad)
    assert.throws(()=>compareHeights(p,r,bad))
  }
  await assert.rejects(()=>measureWheels(p,()=>1e6),/Höhe/)
})
test('measure a fallback street at mid-route and reject unknown variants',()=>{
  const sample=comparison(net,{way:90155538,wet:false,limit:50,v:'width8'})
  assert.equal(sample.plans[1].variant,'width8')
  assert.equal(sample.plans[1].wet,false)
  assert.ok(comparison(net,{way:90155538,wet:true,limit:50}).drives[0].first>=0)
  assert.throws(()=>comparison(net,{limit:80}))
  assert.equal(sample.drives[0].first,-1)
  assert.throws(()=>comparison(net,{v:'no-variant'}))
})
