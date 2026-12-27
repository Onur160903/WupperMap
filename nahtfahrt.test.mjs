import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {decode} from './network.mjs'
import {bachstrasse,checkLoop,manual,replay,report,wheelTrace} from './nahtfahrt-core.mjs'
import {rayIndex} from './trial.mjs'
import {suspension} from './nahtfahrt-cannon.mjs'
import {readRoadGLB} from './road-webgl.mjs'
import {readSurface} from './repair-core.mjs'
import {inspectCase} from './handoff.mjs'

const read=f=>readFileSync(new URL('./city/'+f,import.meta.url))
const meta=JSON.parse(read('manifest.json'))
const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(read))))
const net={...load('net'),meta,blocks:load('blocks'),ground:decode(load('ground'))}
const result=bachstrasse(net),{before,after,rows,bytes,seam}=result

test('Bachstraße retains all original map nodes and height anchors',()=>{
  const source=inspectCase(net,{way:477145551,issues:[]},true).base
  const anchors=a=>a.route.filter(p=>p[4]).map(([x,y,z,_,id])=>[x,y,z,id])
  assert.deepEqual(before.route,source.route)
  assert.deepEqual(anchors(after),anchors(source))
  assert.equal(anchors(after).length,16)
  assert.equal(new Set(anchors(after).map(p=>p[3])).size,15)
  assert.equal(seam.rightOpen.toFixed(2),'5.58')
  assert.equal(seam.overlapArea.toFixed(2),'16.31')
  assert.equal(after.length.toFixed(3),'262.503')
  assert.equal(result.apex.toFixed(3),'131.449')
  assert.ok(Math.abs(after.steepest)<14)
  assert.deepEqual(after.issues,[])
  assert.deepEqual(after.edges[0],after.edges.at(-1))
  assert.ok(after.edges.every(([p,q])=>Math.abs(Math.hypot(p[0]-q[0],p[1]-q[1])-6)<1e-6))
})

test('Unpadded GLB round trip checks both closed borders and every shared vertex',()=>{
  const {meta}=readRoadGLB(bytes.buffer)
  assert.deepEqual(meta.endPadding,[0,0])
  assert.deepEqual(meta.plan,after.plan)
  assert.deepEqual(readSurface(bytes.buffer,after).triangles,after.triangles)
  assert.equal(after.checked,279)
  assert.equal(after.triangles.length,184)
  checkLoop(after.triangles)
  const open=structuredClone(after.triangles)
  open[0][0]=[...open[0][0]]
  open[0][0][2]+=.00001
  assert.throws(()=>checkLoop(open),/Offene Naht/)
  const folded=structuredClone(after.triangles)
  folded[2][0][0]-=50
  assert.throws(()=>checkLoop(folded),/kreuzen/)
})

test('All 12 pairs use the same exported surface and exact contact times',()=>{
  assert.equal(rows.length,12)
  assert.equal(new Set(rows.map(({after:r})=>[r.reverse,r.wet,r.limit].join())).size,12)
  assert.equal(rows.reduce((n,r)=>n+r.after.checks,0),27515)
  for(const [i,row] of rows.entries()){
    assert.equal(row.before.status,'fail')
    assert.equal(row.before.first.code,'MISS')
    assert.equal(row.after.status,'pass')
    assert.equal(row.after.finished,true)
    const pair=replay(result,i),{frames,first}=pair.before
    assert.equal(frames[first].s.toFixed(4),row.before.first.s.toFixed(4))
    assert.deepEqual(frames[first].hits,row.before.first.hits)
    assert.equal(frames[first].time,row.before.first.time)
    assert.equal(row.after.elapsed,pair.after.frames.at(-1).time)
    assert.equal(pair.after.first,-1)
    assert.equal(pair.after.track.triangles,after.triangles)
    assert.equal(pair.after.run.checks,row.after.checks)
    assert.ok(pair.after.frames.every((f,k)=>Math.abs(f.time-k/20)<1e-6))
    assert.ok(pair.after.frames.at(-1).s>after.length-1.72)
    assert.ok(pair.after.frames.some(f=>Math.abs(f.s-result.apex)<.2))
    if(i===1){
      assert.equal(frames[first].time,12.95)
      assert.equal(frames[first].s.toFixed(2),'130.35')
      assert.equal(frames[first].hits[1].code,'MISS')
      assert.ok(pair.after.frames[first].hits.every(p=>Number.isFinite(p.hit)&&!p.code))
    }
  }
  assert.throws(()=>replay(result,12))
  assert.deepEqual(JSON.parse(JSON.stringify(report(result))).rows,rows)
})

test('Independent 120 Hz suspension makes 12 complete passes on reloaded GLB',()=>{
  const runs=rows.map(({after:spec})=>suspension(after,spec))
  assert.equal(runs.reduce((n,t)=>n+t.checks,0),170748)
  for(const test of runs){
    assert.equal(test.reason,'Ziel')
    assert.equal(test.status,'pass')
    assert.deepEqual(test.losses,[0,0,0,0])
    assert.equal(test.lost,0)
    assert.ok(test.minGap>0)
  }
})

test('Every exported wheel ray reproduces its local GLB height in both directions',()=>{
  const {positions:p,indices}=readRoadGLB(bytes.buffer)
  const triangles=[]
  const point=i=>[p[3*i],-p[3*i+2],p[3*i+1]]
  for(let i=0;i<indices.length;i+=3)triangles.push([point(indices[i]),point(indices[i+1]),point(indices[i+2])])
  const cast=rayIndex(triangles)
  for(const [i,row] of rows.entries()){
    const trace=wheelTrace(result,replay(result,i))
    assert.equal(trace.originalUntilStop.at(-1)[0],row.before.first.time)
    assert.equal(trace.exportedSurface.length,4*(Math.round(20*row.after.elapsed)+1))
    let count=0
    for(const [,,,x,z,reference,y,status] of trace.exportedSurface){
      if(status==='SKIP'){assert.equal(reference,null);continue}
      const actual=cast(x,-z)
      assert.equal(status,'OK')
      assert.ok(Number.isFinite(actual)&&Math.abs(actual-y)<.000051)
      count++
    }
    assert.equal(count,row.after.checks)
  }
})

test('Manual input changes speed and lane, reports genuine departures and can finish',()=>{
  const pair=replay(result,1)
  const drive=manual(pair)
  for(let i=0;i<30;i++)drive.step(.1,{gas:true,steer:1})
  assert.ok(drive.sim.car.offset>2.2)
  assert.ok(drive.sim.events.some(e=>e.code==='OUT'))
  const speed=drive.sim.car.v
  assert.ok(drive.step(.2,{brake:true}).kmh<speed*3.6)
  const safe=manual(pair)
  for(let i=0;i<800&&!safe.sim.done;i++)safe.step(.1,{auto:true})
  const run=safe.sim.report()
  assert.ok(run.finished)
  assert.equal(run.faultSeconds,0)
})
