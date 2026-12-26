import {test} from 'node:test'
import assert from 'node:assert/strict'
import {scanRelease,packRelease,unpackRelease,compareReleases} from './release-core.mjs'

const ground=new Int16Array(1200000)
const network=roads=>scanRelease({ground,blocks:[],nodes:[1000,1000,1010,1000,1010,1010,1050,1000],roads})
const way=(id,ids,flags=0)=>['Straße '+id,'secondary',id,flags,ids]
const straight=way(10,[0,1]),bend=way(10,[0,1,2]),other=way(12,[1,3])
const clean=network([straight,other])
const broken=network([other,bend])

test('short links are tested, zero length is uncovered and grade separation requires review',()=>{
  const data=network([way(20,[1,3],1),way(16,[0,0]),straight])
  assert.deepEqual(data.rows.map(r=>r.status),['pass','warn','warn'])
  assert.equal(data.rows[0].length,1)
  assert.equal(data.rows[0].probes,21)
  assert.equal(data.rows[1].issues[0].code,'UNTESTABLE')
  assert.equal(data.rows[2].issues[0].code,'STRUCTURE')
  assert.equal(data.summary.skipped,1)
  assert.equal(data.summary.probes,42)
})

test('compact snapshots retain every flag and coordinate and reject duplicate IDs or unknown codes',()=>{
  const data=packRelease(broken)
  assert.deepEqual(unpackRelease(JSON.parse(JSON.stringify(data))),broken)
  assert.deepEqual(packRelease(network([bend,other])),data)
  const dupe=structuredClone(data)
  dupe.rows[1][0]=0
  assert.throws(()=>unpackRelease(dupe))
  data.rows[0][6][0]='UNKNOWN'
  assert.throws(()=>unpackRelease(data))
})

test('a folded road fails the gate, its repair clears it, known failures are stable',()=>{
  const result=compareReleases(clean,broken)
  assert.equal(result.ok,false)
  assert.deepEqual(result.regressions.map(r=>r.way),[10])
  const fold=result.regressions[0].changed.find(f=>f.code==='FOLD')
  assert.equal(fold.s,1)
  assert.deepEqual([fold.x,fold.y],[101,100])
  const repair=compareReleases(broken,clean)
  assert.equal(repair.ok,true)
  assert.deepEqual(repair.repaired.map(r=>r.way),[10])
  assert.equal(compareReleases(broken,broken).ok,true)
})

test('new and removed IDs, lost coverage and a new error on a failing way are detected separately',()=>{
  const added=compareReleases(network([other]),broken)
  assert.equal(added.ok,false)
  assert.equal(added.added[0].way,10)
  const missing=compareReleases(clean,network([straight]))
  assert.equal(missing.ok,false)
  assert.equal(missing.removed[0].way,12)
  const skipped=compareReleases(broken,network([way(10,[0,0]),other]))
  assert.equal(skipped.ok,false)
  assert.equal(skipped.repaired.length,0)
  const worse=structuredClone(broken)
  worse.rows[0].issues.push({code:'CLEARANCE',status:'fail',lane:'right',s:1,delta:.4,x:101,y:100})
  assert.equal(compareReleases(broken,worse).ok,false)
  const deeper=structuredClone(worse)
  deeper.rows[0].issues.at(-1).delta=-.5
  assert.equal(compareReleases(worse,deeper).ok,false)
})

test('the reference seam is a separate check, even when individual OSM ways pass',()=>{
  const first=way(241095951,[0,1]),next=way(24404254,[1,3])
  const joined=network([first,next])
  const split=network([first,way(24404254,[2,3])])
  assert.equal(split.summary.pass,2)
  assert.equal(split.references[1].issues[0].code,'DISCONNECTED')
  const result=compareReleases(joined,split)
  assert.equal(result.ok,false)
  assert.equal(result.regressions[0].reference,true)
  assert.deepEqual(unpackRelease(packRelease(split)),split)
})
