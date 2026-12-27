import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {decode} from './network.mjs'
import {changes,cityIndex,priorities,scan,validate} from './stadtcheck-core.mjs'

const read=f=>readFileSync(new URL('./city/'+f,import.meta.url))
const meta=JSON.parse(read('manifest.json'))
const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(read))))
const net={...load('net'),meta,ground:decode(load('ground'))}
const baseline=JSON.parse(readFileSync(new URL('./stadtcheck-baseline.json',import.meta.url)))
const {sections,byWay}=cityIndex(net,baseline)
const filteredRows=status=>baseline.rows.filter(row=>row.status===status)
const [failed,second,third,fourth]=filteredRows('fail')
const [passed,other]=filteredRows('pass')
const [warned]=filteredRows('warn')

test('each status filter partitions the whole city without losing duplicate street names',()=>{
  assert.equal(byWay.size,baseline.rows.length)
  for(const key of ['all','fail','warn','pass']){
    const cells=priorities(sections,key)
    const ids=cells.flatMap(c=>c.items.map(r=>r.way))
    const expected=baseline.rows.filter(row=>key==='all'||key===row.status).map(row=>row.way)
    assert.deepEqual(ids.sort((a,b)=>a-b),expected)
    for(const cell of cells){
      assert.equal(cell.items.length,cell.pass+cell.warn+cell.fail)
      for(const row of cell.items){
        assert.equal(Math.floor(row.point[0]/1000),cell.x)
        assert.equal(Math.floor(row.point[1]/1000),cell.y)
      }
    }
    const metric=key==='all'?'fail':key
    assert.ok(cells.every((cell,i)=>!i||cell[metric]<=cells[i-1][metric]))
    const ranked=priorities(sections.slice().reverse(),key)
    const top=c=>[c.grid,c.items[0].way]
    assert.deepEqual(ranked.map(top),cells.map(top))
  }
})

test('real pilot replays agree with stored first findings, including Hipkendahl',()=>{
  const ids=new Set([35111852,29601844,failed.way,passed.way,warned.way])
  const part=scan({...net,roads:net.roads.filter(r=>ids.has(r[2]))})
  const expected=baseline.rows.filter(r=>ids.has(r.way))
  assert.deepEqual(JSON.parse(JSON.stringify(part.rows)),expected)
  const hip=byWay.get(35111852)
  assert.deepEqual([hip.first.code,hip.first.wheel,hip.first.s,hip.grid],['MISS','VR',456.96,'L9'])
})

test('unchanged data or reordered ways do not create findings',()=>{
  const reordered={...baseline,rows:baseline.rows.slice().reverse()}
  assert.deepEqual(Object.values(changes(baseline,reordered)).flat(),[])
})

test('new, resolved, moved and removed findings remain distinct even at an equal failure count',()=>{
  const newer=structuredClone(baseline)
  const map=new Map(newer.rows.map(row=>[row.way,row]))
  Object.assign(map.get(passed.way),{status:'fail',first:failed.first})
  Object.assign(map.get(failed.way),{status:'pass'})
  delete map.get(failed.way).first
  map.get(second.way).first.x+=1
  const replacement=1+Math.max(...map.keys())
  map.get(third.way).way=replacement
  const diff=changes(baseline,newer)
  assert.deepEqual(diff.newFailures.map(row=>row.way),[passed.way,replacement])
  assert.deepEqual(diff.fixed.map(row=>row.way),[failed.way])
  assert.deepEqual(diff.moved.map(row=>row.way),[second.way])
  assert.deepEqual(diff.removed.map(row=>row.way),[third.way])
  assert.equal(diff.removed[0].after,null)
})

test('a wheel fault replacing an abort is new, clean additions and warning changes are separate',()=>{
  const before=structuredClone(baseline)
  const map=new Map(before.rows.map(r=>[r.way,r]))
  const first=map.get(fourth.way).first
  first.code='STOP'
  delete first.wheel
  Object.assign(map.get(warned.way),{status:'pass'})
  delete map.get(warned.way).first
  Object.assign(map.get(other.way),{status:'warn',first:warned.first})
  before.rows=before.rows.filter(r=>r.way!==passed.way)
  before.totals.pass--
  const diff=changes(before,baseline)
  assert.deepEqual(diff.newFailures.map(r=>r.way),[fourth.way])
  assert.deepEqual(diff.newWarnings.map(r=>r.way),[warned.way])
  assert.deepEqual(diff.clearedWarnings.map(r=>r.way),[other.way])
  assert.deepEqual(diff.addedClean.map(r=>r.way),[passed.way])
})

test('invalid, incomplete and mismatched reference files fail closed',()=>{
  assert.throws(()=>validate({...baseline,limit:70}),/Prüfbedingungen/)
  assert.throws(()=>validate({...baseline,rows:[failed,failed]}),/Doppelter/)
  assert.throws(()=>validate({...baseline,rows:[{...failed,first:null}]}),/Befund/)
  assert.throws(()=>validate({...baseline,rows:[failed]}),/Summen/)
  assert.throws(()=>cityIndex(net,{...baseline,source:'other'}),/Stände/)
})
