import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {decode,sample} from './network.mjs'
import {pilot} from './pilot.mjs'
import {recordDrive,frameAtTime,frameNear} from './radlauf.mjs'

const read=f=>readFileSync(new URL('./city/'+f,import.meta.url))
const meta=JSON.parse(read('manifest.json'))
const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(read))))
const net={...load('net'),ground:decode(load('ground'))}
const segment=id=>sample(net,net.roads.find(w=>w[2]===id)[4])

test('Hipkendahl stops on the first front-right miss before the left wheel follows',()=>{
  const drive=recordDrive(segment(35111852))
  const {run,track,frames,first}=drive
  let probe
  assert.deepEqual(run,pilot(track,{limit:30,onMiss:p=>{probe??=p}}))
  assert.equal(frames.length,run.elapsed*20+1)
  assert.equal(frames.reduce((sum,f)=>sum+f.hits.filter(h=>h.reference!==null).length,0),run.checks)
  const f=frames[first],vr=f.hits[1]
  assert.equal(f.time,55.35)
  assert.equal(+f.s.toFixed(4),456.9554)
  assert.deepEqual(f.hits.map(h=>h.code),[null,'MISS',null,null])
  assert.deepEqual([vr.x,vr.y,vr.hit],[probe.x,probe.y,null])
  assert.deepEqual(run.events.find(e=>e.code==='MISS').wheels,['VR','VL'])
  assert.ok(f.codes.includes('STEER')&&f.codes.includes('GRIP'))
  assert.equal(frameAtTime(drive,f.time-.024),first)
  assert.equal(frameAtTime(drive,f.time-.026),first-1)
  assert.equal(frameAtTime(drive,-1),0)
  assert.equal(frameAtTime(drive,run.elapsed+1),frames.length-1)
})

test('warnings and probes beyond the finish are distinct from height and edge failures',()=>{
  const clean=recordDrive(segment(90155538),{limit:50})
  assert.equal(clean.run.status,'warn')
  assert.equal(clean.first,-1)
  const edge=clean.frames.at(-1).hits.find(h=>h.reference===null)
  assert.ok(Number.isFinite(edge.x)&&Number.isFinite(edge.y))
  assert.equal(edge.code,null)
  for(const [way,code] of [[541948718,'STEP'],[29601844,'OUT']]){
    const {frames,first}=recordDrive(segment(way),{limit:50})
    assert.ok(frames[first].hits.some(h=>h.code===code))
  }
})

test('a tight U-turn on a continuous flat surface can stop without a wheel failure',()=>{
  const route=[[0,0,100,0],[0,10,100,10],[0,20,100,20],[1,20,100,21],[1,10,100,31],[1,0,100,41]]
  const triangles=[[[-100,-100,100],[100,-100,100],[0,100,100]]]
  const drive=recordDrive(route,{triangles})
  const {frames,first}=drive
  assert.equal(first,frames.length-1)
  assert.ok(frames[first].codes.includes('STOP'))
  assert.ok(frames.every(f=>f.hits.every(h=>!h.code)))
  const back=frames.findIndex((f,i)=>i>0&&f.s<frames[i-1].s)
  assert.ok(back>0)
  assert.equal(frameNear(drive,frames[back].s),back)
})
