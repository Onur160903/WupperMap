import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {spawnSync} from 'node:child_process'
import {decode} from './network.mjs'
import {course} from './trial.mjs'
import {inspectCase} from './handoff.mjs'
import {pilot,pilotBatch,pilotWay,pilotComparison} from './pilot.mjs'

const read=f=>readFileSync(new URL('./city/'+f,import.meta.url))
const meta=JSON.parse(read('manifest.json'))
const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(read))))
const net={...load('net'),ground:decode(load('ground'))}
const line=Array.from({length:41},(_,i)=>[0,i*5,120,i*5])

test('the driver builds speed from rest, holds a straight line and detects right-wheel loss',()=>{
  const dry=pilot(course(line))
  assert.equal(dry.status,'pass')
  assert.equal(dry.maxOffset,0)
  assert.equal(dry.samples[0][5],0)
  assert.ok(dry.topKmh>47&&dry.topKmh<51)
  assert.ok(dry.checks>4*dry.samples.length)
  const gap=pilot(course(line,6,true))
  assert.equal(gap.status,'fail')
  const fault=gap.events.find(e=>e.code==='MISS')
  assert.ok(fault.s>=gap.gap[0]-1.32&&fault.s<=gap.gap[1])
  assert.deepEqual(fault.wheels,['VR','HR'])
  assert.ok(gap.faultSeconds>0)
  assert.throws(()=>pilot(course(line),{limit:Infinity}))
  assert.throws(()=>pilot(course([[0,0,20,0],[0,2,20,2]])))
})

test('the connected Westkotter drive steers, brakes for bends and responds to wet grip',()=>{
  const {run:dry}=pilotWay(net,241095951)
  const {run:wet}=pilotWay(net,241095951,{wet:true})
  assert.equal(dry.status,'pass')
  assert.ok(dry.finished&&wet.finished)
  assert.ok(wet.elapsed>dry.elapsed)
  assert.ok(dry.samples.some(s=>s[7]>1)&&dry.samples.some(s=>s[7]<-1))
  assert.ok(dry.samples.some(s=>s[9]>1))
  assert.ok(dry.samples.every(s=>Math.abs(s[7])<=33))
  assert.ok(dry.samples.some(s=>s[6]<45))
  assert.equal(pilotWay(net,241095951,{segment:true}).run.metres<dry.metres,true)
})

test('the Bachstraße loop loses contact while independently restarted halves finish cleanly',()=>{
  const item=inspectCase(net,{way:477145551,issues:[]},true)
  const {original,parts,finishAll,cleanAll}=pilotComparison(item)
  assert.equal(original.finished,false)
  assert.equal(original.status,'fail')
  assert.ok(original.events.some(e=>e.code==='STEER'&&e.s>126&&e.s<127))
  assert.ok(original.events.some(e=>e.code==='MISS'&&e.s>130&&e.s<131))
  assert.ok(finishAll&&cleanAll)
  assert.equal(parts.length,2)
  assert.ok(Math.abs(parts[0].metres+parts[1].metres-original.metres)<.001)
  for(const p of parts){
    assert.equal(p.limit,original.limit)
    assert.equal(p.wet,original.wet)
    assert.equal(p.samples[0][5],0)
    assert.equal(p.events.length,0)
  }
  assert.equal(pilotComparison(inspectCase(net,{way:24404254,issues:[]},true)).cleanAll,false)
})

test('the 400-segment published batch matches a complete reproducible rerun',()=>{
  const result=pilotBatch(net)
  const stored=JSON.parse(readFileSync(new URL('./pilot.json',import.meta.url)))
  assert.deepEqual(result.summary,stored.summary)
  assert.equal(new Set(result.rows.map(r=>r.way)).size,400)
  for(const [i,row] of result.rows.entries())assert.deepEqual(row,stored.rows[i])
  assert.ok(result.summary.checks>1e6)
  assert.ok(result.summary.fail>0&&result.summary.finished<400)
})

test('strict CLI emits the failure recording and rejects conflicting options',()=>{
  const run=args=>spawnSync(process.execPath,['pilots.mjs',...args],{encoding:'utf8',cwd:new URL('.',import.meta.url)})
  const result=run(['--way','477145551','--strict'])
  assert.equal(result.status,1,result.stderr)
  assert.equal(JSON.parse(result.stdout).status,'fail')
  assert.equal(run(['--count','400','--gap']).status,2)
})
