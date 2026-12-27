import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync as fs} from 'node:fs'
import {gunzipSync as gz} from 'node:zlib'
import {decode} from './network.mjs'
import {unpackRelease} from './release-core.mjs'
import {roadGLB} from './road-glb.mjs'
import {fromGeo,geo,inspectDraft,roundPoint,surroundings} from './draft.mjs'
import {course,pose} from './trial.mjs'
import {intersect} from './surface.mjs'
import {pilot} from './pilot.mjs'
import {batch,repairEngine,bundle,report,readSurface,drives,crossesBorder,staticGate,steepMeters} from './repair-core.mjs'

const read=f=>fs(new URL(f,import.meta.url))
const meta=JSON.parse(read('city/manifest.json'))
const load=key=>JSON.parse(gz(Buffer.concat(meta.packs[key].map(name=>read('city/'+name)))))
const net={...load('net'),meta,ground:decode(load('ground')),blocks:load('blocks')}
const city=unpackRelease(JSON.parse(gz(read('city/release.json.gz'))))
const index=JSON.parse(read('repairs.json'))
const engine=repairEngine(net)
const example=engine.inspect({way:35111852})

test('the last front-right probe uses the driven centre on the decoded end triangle',()=>{
  const item=engine.inspect({way:92881194})
  const {analysis:a}=item.results.find(r=>r.key==='reduce')
  const {triangles}=readSurface(roadGLB(a,item.name).buffer,a)
  const track=course(a.route,a.plan.width,false,triangles)
  const run=pilot(track,{limit:30})
  const [time,s,x,y,yaw]=run.samples.at(-1)
  assert.deepEqual([time,s,run.finished,run.checks],[18.8,150.6899,true,1508])

  // Repeat the old projection on exactly the same trajectory, including the final tick.
  let last
  const projected=pilot({...track,contact(car){
    last=car
    return track.contact(car)
  }},{limit:30})
  assert.deepEqual(projected.events.map(e=>[e.code,e.s,e.wheels]),[['MISS',s,['VR']]])
  assert.equal(projected.checks,run.checks)
  const station=last.s+1.32*Math.cos(last.angle)-.8*Math.sin(last.angle)
  assert.ok(a.length-station>.026&&a.length-station<.028)

  // Independent check from the rounded recording. Positive distances are inside.
  const tri=triangles.at(-1),[,b,c]=tri
  function frontRight({x,y,yaw}){
    const u=x+.8*Math.cos(yaw)+1.32*Math.sin(yaw)
    const v=y-.8*Math.sin(yaw)+1.32*Math.cos(yaw)
    const dx=c[0]-b[0],dy=c[1]-b[1]
    return {margin:(dx*(v-b[1])-dy*(u-b[0]))/Math.hypot(dx,dy),hit:intersect(u,v,tri)}
  }
  const old=frontRight(pose(a.route,last)),actual=frontRight({x,y,yaw})
  assert.ok(old.margin<-.008&&old.margin>-.010&&old.hit===null)
  assert.ok(actual.margin>.022&&actual.margin<.024&&Math.abs(actual.hit-248.3163)<.0001)
  assert.equal(run.status,'pass')

  // Do not turn a real hole at the finish into a pass.
  const cut=pilot(course(a.route,a.plan.width,false,triangles.slice(0,-1)),{limit:30})
  assert.equal(cut.status,'fail')
  assert.equal(cut.checks,run.checks)
  assert.ok(cut.events.some(e=>e.code==='MISS'&&e.endS===s&&e.wheels.includes('VR')))
})

test('recompute every critical single way and compare the public index and mobile counts',()=>{
  assert.deepEqual(index.rows.filter(r=>r[7]).map(r=>[r[0],r[7]]),[
    [24696860,'sweep'],[25122512,'reduce'],[27291135,'fine'],[35111852,'opening'],
    [41727105,'sweep'],[92881194,'reduce'],[95110031,'broad'],[121812709,'medium'],
    [136273503,'spline'],[139513886,'refine-local-3-w'],[140938645,'corner'],[154017866,'spline'],
    [203607731,'reduce'],[239789914,'reduce'],[264154496,'refine-anchor-2-w'],[385498469,'radii'],
    [500728235,'anchor'],[758034726,'spline'],[773783495,'local'],[823701695,'medium'],
    [847569506,'local'],[977768429,'sweep'],[1169669196,'reduce']
  ])
  let progress=0
  const result=batch(net,city,(i,n)=>{assert.equal(n,169);assert.equal(i,++progress)})
  assert.equal(progress,169)
  assert.deepEqual(result.rows.map(r=>r[0]),city.rows.filter(r=>r.status==='fail').map(r=>r.way))
  assert.ok(result.rows.every(r=>r[4]>0&&!!r[7]===(r[6]==='ready')))
  assert.deepEqual(result,index)
  assert.deepEqual(result.totals,JSON.parse(read('pulse.json')).repairs)
})

test('only a new full pass unlocks a refinement, and the original failed run remains visible',()=>{
  for(const way of [139513886,264154496]){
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
  assert.ok(example.results.every(r=>!r.refinedFrom))
})

test('newly clear roads and the simpler Obere Rutenbeck draft pass on their exported triangles',()=>{
  for(const way of [27291135,92881194,977768429,500728235]){
    const {winner:w,name}=engine.inspect({way})
    const runs=drives(w.analysis,readSurface(roadGLB(w.analysis,name).buffer,w.analysis).triangles)
    assert.equal(runs.filter(r=>r.finished&&r.status==='pass').length,12)
    assert.deepEqual(runs,w.runs)
  }
})

test('replay superseded drafts even when the parent no longer qualifies for refinement',()=>{
  const context=surroundings(net)
  for(const [way,key,south,misses] of [
    [154906377,'anchor',null,[28.6565,28.6565,28.7524]],
    [301619426,'transition',1,[53.0272,53.0272]],
    [500728235,'anchor',6,[]]
  ]){
    const item=engine.inspect({way})
    const {draft}=item.results.find(o=>o.key===key)
    const points=draft.points.map(([x,y,z],i)=>roundPoint([x,y-(i===south ? .1 : 0),z]))
    const a=inspectDraft(net,{...draft,points},context)
    const runs=drives(a,readSurface(roadGLB(a,item.name).buffer,a).triangles)
    assert.deepEqual(runs.filter(r=>r.status!=='pass').map(r=>r.first),misses.map(s=>({code:'MISS',s})))
    if(misses.length){
      assert.equal(item.winner,null)
      assert.throws(()=>bundle(item),/Keine geprüfte/)
    }else assert.equal(item.winner.key,'anchor')
  }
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
