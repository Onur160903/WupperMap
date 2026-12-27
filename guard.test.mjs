import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync as file} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {fromWay} from './draft.mjs'
import {alternatives} from './variants.mjs'
import {makeGuard} from './guard.mjs'

const draft=points=>({name:'Test',width:6,points:points.map(([x,y,z=0])=>[x,y,z])})
const straight=[[0,0],[4,0],[7,0],[10,0],[16,0]]
function fixture(points=straight,extra=[],others=[]){
  const way=['Test','residential',11,0,points.map((_,i)=>i)]
  const net={roads:[way,...others],nodes:[...points,...extra].flatMap(([x,y])=>[x*10,y*10])}
  const guard=makeGuard(net),base=draft(points),locked=guard.locks(way,base)
  const check=next=>guard.check(way,base,draft(next),locked)
  return {way,base,locked,check,guard}
}

test('Hipkendahl preserves the shared track node even when rounding would remove a fold',()=>{
  const read=name=>file(new URL('./city/'+name,import.meta.url))
  const meta=JSON.parse(read('manifest.json'))
  const net=JSON.parse(gunzipSync(Buffer.concat(meta.packs.net.map(read))))
  const way=net.roads.find(w=>w[2]===35111852)
  const base=fromWay(net,new URLSearchParams({way:way[2],segment:1}))
  const guard=makeGuard(net),locked=guard.locks(way,base)
  assert.deepEqual([...locked],[0,1,2,6,10,28])
  const cases=alternatives(base,10)
  for(const candidate of cases.slice(1,3)){
    const row=guard.check(way,base,candidate.draft,locked)
    assert.equal(row.ok,false)
    assert.match(row.reason,/Netzknoten/)
    assert.ok(Math.abs(row.shift-8.10562)<.00001)
  }
  assert.deepEqual(guard.check(way,base,cases[3].draft,locked),{ok:true,reason:'',shift:0})
})

test('locks follow OSM identity, including restricted side paths and repeated visits',()=>{
  const f=fixture(straight,[[7,4],[4,0],[4,4]],[['Pfad','path',13,4,[2,5]],['over','path',14,4,[6,7]]])
  assert.deepEqual([...f.locked],[0,2,4])
  assert.equal(f.check([[0,0],[4,0],[7,0,.1],[10,0],[16,0]]).ok,false)
  assert.equal(f.check([[0,0],[4,0],[10,0],[16,0]]).ok,false)
  assert.equal(f.guard.check(f.way,f.base,draft([[0,0],[16,0]]),new Set()).ok,false)
  const repeated=fixture([[0,0],[1,0],[2,2],[3,0],[1,0],[0,1]])
  assert.deepEqual([...repeated.locked],[0,1,4,5])
  assert.equal(repeated.check(repeated.base.points).ok,true)
  const changed=[...repeated.base.points]
  changed.splice(4,1)
  assert.equal(repeated.check(changed).ok,false)
})

test('endpoints and tangent directions are protected while collinear subdivision is free',()=>{
  const {check}=fixture()
  assert.equal(check([[0,0],[2,0],[16,0]]).shift,0)
  assert.equal(check([[0,0],[2,0],[16,0]]).ok,true)
  assert.equal(check([[.1,0],[4,0],[16,0]]).ok,false)
  assert.equal(check([[0,0],[4,.1],[10,0],[16,0]]).ok,true)
  assert.match(check([[0,0],[4,.5],[10,0],[16,0]]).reason,/Anschlussrichtung/)
  assert.match(check([[0,0],[4,0],[10,1],[16,0]]).reason,/Anschlussrichtung/)
  assert.equal(check([[0,0],[0,0],[16,0]]).ok,false)
})

test('continuous bidirectional distance sees removed peaks, shortcut interiors and exact limits',()=>{
  const {check}=fixture()
  const peak=h=>[[0,0],[4,0],[7,h],[10,0],[16,0]]
  assert.equal(check(peak(3)).ok,true)
  assert.equal(check(peak(3)).shift,3)
  assert.equal(check(peak(3.01)).ok,false)
  const removed=fixture(peak(3.01)).check(straight)
  assert.equal(removed.ok,false)
  assert.ok(Math.abs(removed.shift-3.01)<.000001)
  const bent=[[0,0],[2,0],[2,8],[6,8],[6,0],[8,0]]
  const shortcut=[...bent.slice(0,2),[6,0],[2,0],...bent.slice(2)]
  // Every control point belongs to both polylines. Only the interior differs.
  assert.ok(Math.abs(fixture(bent).check(shortcut).shift-2)<.000001)
})

test('new crossings, tangency and retracing are rejected, pre-existing crossings survive',()=>{
  const {check}=fixture(straight,[[7,1],[7,5]],[['Querweg','service',22,0,[5,6]]])
  for(const h of [1,2])assert.match(check([[0,0],[4,0],[7,h],[10,0],[16,0]]).reason,/Kreuzung mit Weg 22/)
  const old=fixture(straight,[[7,-2],[7,3]],[['Querweg','service',23,0,[5,6]]])
  assert.equal(old.check([[0,0],[3,0],[11,0],[16,0]]).ok,true)
  const clean=fixture().check
  assert.match(clean([[0,0],[4,0],[8,2],[6,2],[10,0],[16,0]]).reason,/Selbstkreuzung/)
  assert.match(clean([[0,0],[4,0],[7,0],[5,0],[10,0],[16,0]]).reason,/Überlappung/)
})
