import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {decode} from './network.mjs'
import {fromWay,inspectDraft,dist} from './draft.mjs'
import {unpackRelease} from './release-core.mjs'
import {makeGuard} from './guard.mjs'
import {repairEngine} from './repair-core.mjs'
import {proposals} from './fixes.mjs'

const read=f=>readFileSync(new URL('./city/'+f,import.meta.url))
const meta=JSON.parse(read('manifest.json'))
const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(read))))
const net={meta,...load('net'),ground:decode(load('ground')),blocks:load('blocks')}
const release=unpackRelease(JSON.parse(gunzipSync(read('release.json.gz'))))
const folds=a=>a.issues.filter(p=>p.code==='FOLD')
const length=pts=>pts.reduce((s,p,i)=>i?s+dist(pts[i-1],p):0,0)

test('a continuous two-bend approach can keep both protected corners and both ends',()=>{
  const draft={name:'Z',width:6,points:[[500,500,0],[580,500,0],[532,564,0],[612,564,0]]}
  const before=inspectDraft(net,draft)
  assert.equal(folds(before).length,2)
  const options=proposals(net,null,draft,new Set([0,1,2,3]),before)
  assert.ok(options.some(o=>!folds(inspectDraft(net,o.draft)).length))
  for(const o of options){
    const fixed=o.draft.points.filter(p=>draft.points.some(q=>dist(p,q)===0))
    assert.deepEqual(fixed,draft.points)
  }
})

test('no change is offered for missing measurements, a clear segment or custom elevation edits',()=>{
  const draft={name:'A',width:6,points:[[500,500,0],[580,500,0],[532,564,1]]}
  const before=inspectDraft(net,draft)
  assert.ok(folds(before).length)
  assert.deepEqual(proposals(net,null,draft,new Set(),before),[])
  draft.points.pop()
  assert.deepEqual(proposals(net,null,draft,new Set(),null),[])
  assert.deepEqual(proposals(net,null,draft,new Set(),inspectDraft(net,draft)),[])
})

test('city candidates preserve decimetres, locks, end directions, length and the three metre corridor',()=>{
  const guard=makeGuard(net),ways=new Map(net.roads.map(w=>[w[2],w]))
  let tested=0
  for(const row of release.rows.filter(r=>r.status==='fail')){
    const w=ways.get(row.way)
    const d=fromWay(net,new URLSearchParams({way:row.way,segment:1}))
    const copy=structuredClone(d)
    const locked=guard.locks(w,d),a=inspectDraft(net,d)
    const options=proposals(net,w,d,locked,a)
    assert.deepEqual(d,copy)
    assert.ok(options.length<=12)
    assert.equal(new Set(options.map(o=>o.key)).size,options.length)
    assert.equal(new Set(options.map(o=>JSON.stringify(o.draft.points))).size,options.length)
    for(const {draft} of options){
      const pts=draft.points
      assert.equal(draft.width,6)
      assert.ok(pts.every(([x,y,z])=>Number.isInteger(10*x)&&Number.isInteger(10*y)&&z===0))
      assert.deepEqual(pts[0],d.points[0])
      assert.deepEqual(pts.at(-1),d.points.at(-1))
      assert.ok(Math.abs(length(pts)/a.length-1)<=.05)
      const g=guard.check(w,d,draft,locked)
      // A new intersection with a separate way is rejected during network review.
      assert.ok(g.ok||g.reason.startsWith('Neue Kreuzung mit Weg '),row.way+' '+g.reason)
      assert.ok(g.shift<=3)
      tested++
    }
  }
  assert.ok(tested>0)
})

test('Hipkendahl keeps its fixed junction and passes twelve runs on the exported mesh',()=>{
  const {base,locked,original,winner}=repairEngine(net).inspect({way:35111852})
  assert.equal(folds(original).length,1)
  assert.ok(locked.has(10))
  assert.ok(winner.draft.points.some(q=>dist(base.points[10],q)===0))
  assert.equal(folds(winner.analysis).length,0)
  assert.equal(winner.runs.length,12)
  assert.ok(winner.runs.every(r=>r.finished&&r.status==='pass'))
  assert.ok(winner.shift<=3)
})
