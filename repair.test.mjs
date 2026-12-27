import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync as fs} from 'node:fs'
import {gunzipSync as gz} from 'node:zlib'
import {decode} from './network.mjs'
import {unpackRelease} from './release-core.mjs'
import {roadGLB} from './road-glb.mjs'
import {fromGeo,geo} from './draft.mjs'
import {course} from './trial.mjs'
import {batch,repairEngine,bundle,report,readSurface,drives,crossesBorder,staticGate,steepMeters} from './repair-core.mjs'

const read=f=>fs(new URL(f,import.meta.url))
const meta=JSON.parse(read('city/manifest.json'))
const load=key=>JSON.parse(gz(Buffer.concat(meta.packs[key].map(name=>read('city/'+name)))))
const net={...load('net'),meta,ground:decode(load('ground')),blocks:load('blocks')}
const city=unpackRelease(JSON.parse(gz(read('city/release.json.gz'))))
const index=JSON.parse(read('repairs.json'))
const engine=repairEngine(net)
const example=engine.inspect({way:35111852})

test('recompute every critical single way and compare the public index and mobile counts',()=>{
  const ready=index.rows.filter(r=>r[7]).map(r=>r[0])
  const prior=[24696860,25122512,35111852,41727105,95110031,121812709,136273503,140938645,
    154017866,154906377,203607731,239789914,385498469,758034726,773783495,823701695,847569506,1169669196]
  assert.deepEqual(ready,[...prior,139513886,264154496,301619426,500728235].sort((a,b)=>a-b))
  let progress=0
  const result=batch(net,city,(i,n)=>{assert.equal(n,169);assert.equal(i,++progress)})
  assert.equal(progress,169)
  assert.deepEqual(result.rows.map(r=>r[0]),city.rows.filter(r=>r.status==='fail').map(r=>r.way))
  assert.ok(result.rows.every(r=>r[4]>0&&!!r[7]===(r[6]==='ready')))
  assert.deepEqual(result,index)
  assert.deepEqual(result.totals,JSON.parse(read('pulse.json')).repairs)
})

test('only a new full pass unlocks a refinement, and the original failed run remains visible',()=>{
  for(const way of [139513886,264154496,301619426,500728235]){
    const item=engine.inspect({way}),w=item.winner
    const parent=item.results.find(o=>o.key===w.refinedFrom)
    assert.equal(parent.clean,11)
    assert.equal(w.clean,12)
    assert.equal(report(item).proposal.refinedFrom,parent.key)
    assert.equal(new Set(item.results.map(r=>r.key)).size,item.results.length)
    assert.deepEqual(drives(w.analysis,readSurface(roadGLB(w.analysis,item.name).buffer,w.analysis).triangles),w.runs)
    const deltas=w.draft.points.map(([x,y],i)=>Math.hypot(x-parent.draft.points[i][0],y-parent.draft.points[i][1])).filter(Boolean)
    assert.equal(deltas.length,1)
    assert.ok(Math.abs(deltas[0]-.1)<1e-8)
  }
  const unresolved=engine.inspect({way:92881194})
  assert.equal(unresolved.winner,null)
  assert.ok(unresolved.results.some(r=>r.refinedFrom))
  assert.throws(()=>bundle(unresolved),/Keine geprüfte/)
  assert.ok(example.results.every(r=>!r.refinedFrom))
})

test('a corner cut that removes a shared node never reaches driving or export',()=>{
  const r=example.results.find(r=>r.key==='cut')
  assert.equal(r.stage,'network')
  assert.match(r.reason,/Netzknoten/)
  assert.equal(r.shift.toFixed(2),'8.11')
  assert.equal(r.runs,undefined)
  const {base,winner,locked}=example
  assert.equal(locked.size,6)
  assert.deepEqual(winner.draft.points.filter(p=>[...locked].some(i=>p[0]===base.points[i][0]&&p[1]===base.points[i][1])),
    [...locked].sort((a,b)=>a-b).map(i=>base.points[i]))
  assert.deepEqual(fromGeo(net,geo(winner.draft)).points,winner.draft.points)
  assert.ok(example.baseline.every(r=>r.status==='fail'))
  assert.ok(steepMeters(winner.analysis)<steepMeters(example.original))
  assert.equal(report(example).proposal.buildingSamples,10)
})

test('drive both ways on one binary surface and reject a damaged GLB',async()=>{
  const {analysis,runs}=example.winner
  const bytes=roadGLB(analysis,example.name)
  const {triangles}=readSurface(bytes.buffer,analysis)
  assert.deepEqual(drives(analysis,triangles),runs)
  assert.equal(new Set(runs.map(r=>[r.reverse,r.wet,r.limit].join())).size,12)
  assert.ok(runs.every(r=>r.finished&&r.checks>0&&!r.first&&r.status==='pass'))
  assert.throws(()=>course(analysis.route,6,true,triangles))
  const view=new DataView(bytes.buffer)
  const start=28+view.getUint32(12,true)
  view.setFloat32(start+4,999,true)
  assert.throws(()=>readSurface(bytes.buffer,analysis))
  const zip=new Uint8Array(await bundle(example).arrayBuffer())
  assert.deepEqual([...zip.slice(0,4)],[80,75,3,4])
  assert.ok(read('hipkendahl.zip').equals(zip),'The public Hipkendahl package must match the candidate exactly')
})

test('self-crossing edges, displaced warnings, steeper slopes and extra building hits block approval',()=>{
  assert.equal(crossesBorder([[[0,0],[0,2]],[[2,0],[2,2]]]),false)
  assert.equal(crossesBorder([[[0,0],[0,2]],[[2,2],[2,0]]]),true)
  const before=example.original,after=example.winner.analysis
  assert.equal(staticGate(before,after),'')
  assert.match(staticGate(before,{...after,steepest:-21}),/Spitzensteigung/)
  assert.match(staticGate(before,{...after,grades:after.grades.map((v,i)=>i?15:v)}),/Streckenmeter/)
  assert.match(staticGate(before,{...after,buildingHits:after.buildingHits.map(()=>true)}),/Gebäude/)
  assert.match(staticGate(before,{...after,issues:[{code:'BUILDING',index:0}]}),/Hinweis/)
})

test('withheld cases remain diagnosable without generating a geometry package',()=>{
  for(const way of [35050616,251734878,index.rows.find(r=>r[6]==='drive')[0]]){
    const item=engine.inspect({way})
    assert.equal(item.winner,null)
    assert.equal(report(item).proposal,null)
    assert.ok(report(item).attempts.length)
    assert.throws(()=>bundle(item),/Keine geprüfte/)
  }
})
