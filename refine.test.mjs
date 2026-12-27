import test from 'node:test'
import assert from 'node:assert/strict'
import {refinements} from './refine.mjs'

function caseAt(s,reverse=false,metres=[0,3,10,14,20,25,30]){
  const draft={name:'Kurve',width:6,points:metres.map(x=>[x,0,0])}
  const runs=Array.from({length:12},()=>({status:'pass',finished:true,first:null}))
  runs[7]={status:'fail',finished:true,first:{code:'MISS',s},reverse}
  return {key:'anchor',draft,analysis:{length:metres.at(-1)},stage:'drive',clean:11,runs}
}

test('one decimetre per alternative, no shared geometry or displaced base locks',()=>{
  const r=caseAt(10)
  // The protected third base vertex is the fourth point in the candidate.
  const base={...r.draft,points:r.draft.points.filter(p=>p[0]!==3)}
  const locked=new Set([0,2,5])
  const before=structuredClone({r,base,locked})
  const options=refinements(r,base,locked)
  assert.equal(options.length,8)
  assert.deepEqual(options,refinements(r,base,locked))
  assert.deepEqual({r,base,locked},before)
  for(const {key,draft} of options){
    assert.match(key,/^[a-z0-9-]+$/)
    assert.equal(draft.width,base.width)
    const changed=draft.points.filter(([x,y,z],i)=>{
      const p=r.draft.points[i]
      assert.equal(p[2],z)
      const d=Math.hypot(p[0]-x,p[1]-y)
      if(d===0)return false
      assert.ok(Math.abs(d-.1)<1e-8)
      assert.ok(i===1||i===2)
      return true
    })
    assert.equal(changed.length,1)
  }
  options[0].draft.points[0][0]=200
  assert.equal(options[1].draft.points[0][0],0)
  assert.deepEqual({r,base,locked},before)
})

test('reverse drive mirrors station along the candidate before applying the seven metre window',()=>{
  const r=caseAt(5,true),locked=new Set([0,6])
  const candidates=refinements(r,r.draft,locked)
  assert.equal(candidates.length,8)
  assert.deepEqual(candidates,refinements(caseAt(25),r.draft,locked))
  assert.ok(candidates.every(c=>c.key.includes('-4-')||c.key.includes('-5-')))
  assert.ok(candidates[0].key.includes('-5-'))
})

test('dense geometry keeps nearest variants first, capped at 32 unique drafts',()=>{
  const r=caseAt(5,false,Array.from({length:21},(_,i)=>i/2))
  const candidates=refinements(r,r.draft,new Set())
  assert.equal(candidates.length,32)
  assert.equal(new Set(candidates.map(a=>a.key)).size,32)
  assert.equal(new Set(candidates.map(a=>JSON.stringify(a.draft.points))).size,32)
  assert.deepEqual(candidates.slice(0,4).map(a=>a.key),['w','e','s','n'].map(k=>'refine-anchor-10-'+k))
  assert.ok(candidates.every(c=>c.draft.points.at(0)[0]===0&&c.draft.points.at(-1)[0]===10))
})

test('only a single located miss can start refinement, with no moves onto another vertex',()=>{
  const r=caseAt(1,false,[0,1,1.1,10])
  const locked=new Set([0,2,3])
  assert.equal(refinements(r,r.draft,locked).length,3)
  for(const change of [{stage:'shape'},{clean:10},{clean:12},{runs:[]}]){
    assert.deepEqual(refinements({...r,...change},r.draft,locked),[])
  }
  for(const first of [null,{code:'GRIP',s:1},{code:'MISS',s:NaN},{code:'MISS',s:11}]){
    r.runs[7].first=first
    assert.deepEqual(refinements(r,r.draft,locked),[])
  }
})
