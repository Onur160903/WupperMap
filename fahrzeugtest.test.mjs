import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {decode} from './network.mjs'
import {comparison,roll} from './fahrphysik.mjs'
import {vehicles,vehicleStudy} from './fahrzeugtest-core.mjs'
import {repairEngine} from './repair-core.mjs'

const read=f=>readFileSync(new URL('./city/'+f,import.meta.url))
const meta=JSON.parse(read('manifest.json'))
const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(read))))
const net={...load('net'),meta,blocks:load('blocks'),ground:decode(load('ground'))}
const study=vehicleStudy(net)
const opening=study.candidates[0]

test('unchanged reference vehicle and actual wheel positions across test bodies',()=>{
  const {drives,pair,runs}=comparison(net)
  const track=drives[0].track,start=pair[0]
  assert.deepEqual(roll(track,start,false,vehicles.reference),runs[0])
  for(const v of Object.values(vehicles)){
    const [frame]=roll(track,start,false,v)
    const dist=(i,j)=>Math.hypot(frame.hits[i].x-frame.hits[j].x,frame.hits[i].y-frame.hits[j].y)
    assert.ok(Math.abs(dist(0,1)-v.trackWidth)<1e-8)
    assert.ok(Math.abs(dist(0,2)-v.wheelbase)<1e-8)
  }
  for(const bad of [{mass:0},{trackWidth:4},{length:.1},{travel:NaN},null])
    assert.throws(()=>roll(track,start,false,bad),/Fahrzeugprofil/)
})

test('Hipkendahl keeps the same-start counterexample despite a perfect driver score',()=>{
  assert.equal(study.way,35111852)
  assert.equal(study.before.station.toFixed(2),'456.96')
  assert.equal(study.before.firstWheel,'VR')
  assert.equal(study.before.clean,0)
  assert.equal(opening.key,'opening')
  assert.equal(opening.clean,12)
  assert.equal(opening.offset.toFixed(2),'1.61')
  assert.equal(opening.station.toFixed(2),'457.04')
  assert.equal(opening.verdict,'review')
  assert.match(opening.reason,/Sportwagen/)
  assert.equal(study.recommended,null)
  assert.deepEqual(Object.keys(vehicles).map(v=>
    [study.before.driver[v].hits,opening.fixed[v].hits,opening.driver[v].hits]),
    [[67,99,124],[84,84,124],[62,72,115],[65,102,124]])
  assert.equal(opening.fixed.reference.initial,2)
  assert.equal(opening.driver.sport.ticks[0].filter(Boolean).length,22)
  assert.equal(study.before.scan.profiles.van.first.wheel,'VR')
  assert.ok(study.before.scan.profiles.van.first.s<study.before.station)
  assert.equal(opening.scan.profiles.van.errors,0)
  assert.equal(opening.scan.profiles.van.skipped,3)
})

test('workshop candidates keep every rejection and run against the decoded GLB only after approval',()=>{
  const item=repairEngine(net).inspect({way:study.way})
  assert.equal(study.candidates.length,13)
  assert.equal(study.candidates.length,item.results.length)
  for(const c of study.candidates){
    const original=item.results.find(o=>o.key===c.key)
    assert.equal(c.stage,original.stage)
    assert.deepEqual(c.runs,original.runs)
    if(c.stage!=='ready')assert.equal(c.verdict,'rejected')
    if(!original.runs){
      assert.equal(c.reason,original.reason)
      assert.equal(c.fixed,undefined)
      assert.equal(c.driver,undefined)
    }
  }
  assert.match(study.candidates.find(c=>c.key==='cut').reason,/Netzknoten/)
  for(const o of [study.before,...study.candidates.filter(c=>c.runs)]){
    const reference=o.runs.find(r=>!r.reverse&&!r.wet&&r.limit===30)
    assert.equal(o.scan.profiles.reference.checks,reference.checks)
    assert.equal(o.scan.finished,reference.finished)
    assert.equal(o.scan.profiles.reference.errors>0,reference.codes.some(code=>['OUT','MISS','STEP'].includes(code)))
  }
})

test('Uellendahl compares refinements and retains a building warning on a passing candidate',()=>{
  const r=vehicleStudy(net,{way:139513886})
  assert.equal(r.recommended,'refine-local-3-w')
  assert.equal(r.candidates.length,22)
  const c=r.candidates[0]
  assert.equal(c.verdict,'pass')
  assert.deepEqual(c.issues,['BUILDING'])
  assert.equal(c.runs.length,12)
  assert.ok(c.runs.every(r=>r.status==='pass'&&r.finished))
  for(const key of Object.keys(vehicles)){
    assert.equal(c.fixed[key].hits,124)
    assert.equal(c.driver[key].hits,124)
    assert.equal(c.scan.profiles[key].errors,0)
  }
  assert.equal(r.candidates.find(o=>o.key==='local').verdict,'rejected')
})

test('a different speed and weather can veto a suggestion without changing its twelve pilot runs',()=>{
  const dry=vehicleStudy(net,{way:92881194})
  const wet=vehicleStudy(net,{way:92881194,limit:70,wet:true})
  assert.equal(dry.recommended,'reduce')
  assert.equal(wet.recommended,null)
  assert.deepEqual(dry.candidates[0].runs,wet.candidates[0].runs)
  assert.equal(wet.candidates[0].verdict,'review')
})

test('ordinary roads, short links and invalid requests never invent a repair',()=>{
  for(const way of [220840431,25092118]){
    const r=vehicleStudy(net,{way})
    assert.equal(r.recommended,null)
    assert.equal(r.candidates.length,0)
    assert.equal(r.before.driver.van.ticks.length,4)
    assert.equal(r.before.driver.van.ticks[0].length,31)
    assert.ok(r.empty)
  }
  assert.throws(()=>vehicleStudy(net,{way:-1}),/gefunden/)
  assert.throws(()=>vehicleStudy(net,{limit:80}),/Tempo/)
  assert.throws(()=>vehicleStudy(net,{wet:1}),/Wetter/)
})
