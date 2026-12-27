import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync as fs} from 'node:fs'
import {gunzipSync as gz} from 'node:zlib'
import {decode} from './network.mjs'
import {intersect} from './surface.mjs'
import {checkWay,replay,serializable,trace} from './knotencheck-core.mjs'

const read=f=>fs(new URL('city/'+f,import.meta.url))
const meta=JSON.parse(read('manifest.json'))
const load=key=>JSON.parse(gz(Buffer.concat(meta.packs[key].map(read))))
const net={...load('net'),meta,ground:decode(load('ground')),blocks:load('blocks')}
const report=checkWay(net,92881194)
const end=report.sites.find(s=>s.node===26889)
const move=(s,from,to)=>s.moves.find(m=>m.from===from&&m.to===to)

test('street ends and three internal connections have every directed pair exactly once',()=>{
  assert.deepEqual(report.skipped,[])
  assert.deepEqual(report.sites.map(s=>s.node),[53155,53156,53157,53158,26889])
  assert.deepEqual(report.sites.map(s=>s.position),['Anfang','Innen','Innen','Innen','Ende'])
  assert.equal(report.sites.flatMap(s=>s.moves).length,30)
  for(const s of report.sites){
    assert.equal(s.moves.length,6)
    for(const a of s.arms)for(const b of s.arms)
      assert.equal(!!move(s,a.label,b.label),a!==b)
  }
  const saved=JSON.parse(JSON.stringify(serializable(report)))
  assert.equal(saved.modelOnly,true)
  assert.equal(saved.sites[0].arms[0].edges,undefined)
  assert.deepEqual(saved.sites.at(-1).moves,end.moves)
})

test('right and left edge openings reverse when direction changes',()=>{
  assert.deepEqual(end.arms.map(a=>a.way),[92881194,37795914,220840431])
  const ac=move(end,'A','C'),ca=move(end,'C','A')
  assert.ok(ac.seam.centerGap<.001)
  assert.ok(Math.abs(ac.seam.leftOpen-1.308)<.001)
  assert.equal(ac.seam.rightOpen,0)
  assert.ok(Math.abs(ca.seam.rightOpen-ac.seam.leftOpen)<.001)
  assert.equal(ac.centralOpen,0)
  assert.equal(ac.open,5)
  assert.equal(ac.focus.wheel,'HR')
  assert.equal(ca.centralCovered,2)
})

test('third arm really covers a missing wheel, verified against triangles without the spatial index',()=>{
  const ab=move(end,'A','B')
  assert.equal(ab.pairMissing,4)
  assert.equal(ab.centralCovered,2)
  assert.equal(ab.open,2)
  const p=ab.focus
  assert.equal(p.wheel,'VR')
  assert.equal(p.top,'C')
  const heights=end.arms.map(arm=>arm.triangles.map(tri=>intersect(p.east,p.north,tri)).filter(z=>z!==null))
  assert.deepEqual(heights.slice(0,2),[[],[]])
  assert.equal(Math.max(...heights[2]),p.all)
  const frames=trace(end,0,1)
  assert.equal(frames.length,33)
  for(const f of frames){
    const [vl,vr,hl]=f.probes
    const dist=(a,b)=>Math.hypot(a.east-b.east,a.north-b.north)
    assert.ok(Math.abs(dist(vl,vr)-1.6)<1e-8)
    assert.ok(Math.abs(dist(vl,hl)-2.64)<1e-8)
  }
})

test('a four-arm junction and a two-arm street transition in the city pack',()=>{
  const cross=checkWay(net,154867857).sites.find(s=>s.node===73311)
  assert.deepEqual(cross.arms.map(a=>a.name),['Oststraße','Wichlinghauser Straße','Westkotter Straße','Tütersburg'])
  assert.equal(cross.moves.length,12)
  assert.equal(move(cross,'A','B').covered,4)
  assert.equal(move(cross,'A','B').open,0)
  assert.equal(move(cross,'B','A').open,8)
  const joint=checkWay(net,24404254).sites.find(s=>s.node===3909)
  assert.equal(joint.moves.length,2)
  for(const m of [...cross.moves,...joint.moves]){
    assert.equal(m.probes,132)
    assert.equal(m.pairMissing,m.open+m.covered)
  }
})

test('a coincident road with distinct node IDs creates no junction, invalid selection is explicit',()=>{
  const a=net.roads.find(w=>w[2]===92881194)
  const duplicate=a[4].map((_,k)=>net.nodes.length/2+k)
  const nodes=[...net.nodes,...a[4].flatMap(i=>[net.nodes[2*i],net.nodes[2*i+1]])]
  const roads=[a,['Duplicate','residential',1,0,duplicate],['Excluded','service',2,4,[a[4][1],duplicate[0]]]]
  assert.deepEqual(checkWay({...net,nodes,roads},92881194).sites,[])
  assert.throws(()=>checkWay(net,0),/Kein passender/)
})

test('independent repaired GLB run records the missing wheel even when a third arm covers it',()=>{
  const r=replay(net,report,end,move(end,'A','C'))
  assert.equal(r.variant,'reduce')
  assert.ok(Math.abs(r.seam.leftOpen-1.308)<.001)
  assert.equal(r.separate.filter(v=>v.miss).length,12)
  assert.equal(r.continuous.filter(v=>v.miss).length,0)
  assert.equal(r.continuous.filter(v=>v.status==='pass').length,3)
  const first=r.separate[0]
  assert.equal(first.miss.wheel,'VL')
  assert.ok(Math.abs(first.miss.s-151.4853)<.001)
  assert.equal(first.otherHits[0].arm,'B')
  assert.ok(Math.abs(first.otherHits[0].height-248.268)<.001)
  assert.throws(()=>replay(net,report,end,move(end,'C','A')),/Wegende/)
})
