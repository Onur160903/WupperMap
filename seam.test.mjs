import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {decode} from './network.mjs'
import {inspectRoute,surroundings} from './draft.mjs'
import {inspectCase} from './handoff.mjs'
import {unpackRelease} from './release-core.mjs'
import {seamReport} from './seam.mjs'

const near=(actual,expected,tol=.001)=>assert.ok(Math.abs(actual-expected)<tol,actual+' vs '+expected)
// A points north. B turns right, left, or stays straight on the same axis.
function joint(dx,dy,lift=0){
  const a=inspectRoute([[6000,7000,100,0],[6000,7010,100,10]])
  const b=inspectRoute([[6000,7010,100+lift,0],[6000+dx,7010+dy,100+lift,10]])
  return seamReport({base:a,proposal:{s:10,parts:[{analysis:a},{analysis:b}]}})
}

test('straight shared edges agree within one millimetre despite endpoint padding',()=>{
  assert.equal(seamReport({proposal:null}),null)
  const r=joint(0,10)
  assert.equal(r.needsJoin,false)
  assert.equal(r.outerSide,null)
  near(r.centerGap,0)
  near(r.turnDeg,0)
  near(r.leftOpen,0)
  near(r.rightOpen,0)
  near(r.overlapArea,0)
})

test('right-angle elbows leave an outer chord open and overlap in a 3 m by 3 m square',()=>{
  for(const sign of [-1,1]){
    const r=joint(10*sign,0)
    near(r.turnDeg,sign*90)
    const outer=sign===1?'left':'right',inner=sign===1?'right':'left'
    assert.equal(r.outerSide,outer)
    assert.equal(r.needsJoin,true)
    near(r.widthA,6);near(r.widthB,6)
    near(r.leftGap,Math.sqrt(18));near(r.rightGap,Math.sqrt(18))
    near(r[outer+'Open'],Math.sqrt(18));near(r[inner+'Open'],0)
    near(r.overlapArea,9)
  }
})

test('plan-view coverage is independent of vertical separation',()=>{
  const r=joint(0,10,2)
  near(r.heightStep,2)
  near(r.centerGap,2)
  near(r.leftOpen,0)
  near(r.leftGap,2)
  assert.equal(r.needsJoin,true)
})

test('every city split has finite measurements at the original bend in the shared frame',()=>{
  const read=name=>readFileSync(new URL('./city/'+name,import.meta.url))
  const meta=JSON.parse(read('manifest.json'))
  const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(read))))
  const net={...load('net'),meta,ground:decode(load('ground')),blocks:load('blocks')}
  const context=surroundings(net)
  const release=unpackRelease(JSON.parse(gunzipSync(read('release.json.gz'))))
  let count=0
  for(const ref of [false,true])for(const row of ref?release.references:release.rows){
    if(!row.issues.some(f=>f.code==='FOLD'))continue
    const item=inspectCase(net,row,ref,context),r=seamReport(item)
    if(!item.proposal){assert.equal(r,null);continue}
    count++
    near(Math.abs(r.turnDeg),item.proposal.angle,.01)
    assert.deepEqual(r.origin,item.base.plan.origin)
    near(r.centerGap,0)
    near(r.widthA,6);near(r.widthB,6)
    for(const side of ['left','right']){
      assert.ok(r[side+'Open']>=0&&r[side+'Open']<=r[side+'Gap']+.00001)
    }
    assert.ok(r.needsJoin&&r[r.outerSide+'Open']>0&&r.overlapArea>0)
  }
  assert.equal(count,75)
})
