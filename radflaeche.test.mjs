import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {decode} from './network.mjs'
import {collisionWorld,comparison} from './fahrphysik.mjs'
import {compareHeights} from './radmessung.mjs'
import {exportSurface,measureSurface} from './radflaeche.mjs'

const read=f=>readFileSync(new URL('./city/'+f,import.meta.url))
const meta=JSON.parse(read('manifest.json'))
const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(read))))
const net={...load('net'),meta,blocks:load('blocks'),ground:decode(load('ground'))}
const json=v=>JSON.parse(JSON.stringify(v))
const {drives,plans,runs}=comparison(net)
const surfaces=drives.map(({track},i)=>json(exportSurface(track,plans[i])))

test('diagnostic JSON keeps exact Cannon vertices, order and the folded face on the original',()=>{
  for(const [side,data] of surfaces.entries()){
    assert.match(data.credit,/OpenStreetMap.*ODbL.*Geobasis NRW/)
    assert.equal(data.usage,'diagnostic-only')
    assert.deepEqual(data.origin,plans[side].origin)
    assert.equal(data.triangles.length,[356,384][side])
    const {track}=drives[side]
    const world=collisionWorld(track.triangles,track.route[0])
    const vertices=world.bodies.flatMap(body=>Array.from(body.shapes[0].vertices))
    assert.deepEqual(data.triangles.flat(2),vertices)
    const folded=data.triangles.filter(([a,b,c])=>
      (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])<0)
    assert.equal(folded.length,side===0?1:0)
  }
})

test('each standalone JSON surface reproduces all 124 hits and misses exactly',async()=>{
  for(const [i,data] of surfaces.entries()){
    const plan=json(plans[i])
    const file=json(await measureSurface(data,plan))
    assert.equal(file.heights.length,124)
    assert.equal(file.heights.filter(Number.isFinite).length,[67,124][i])
    assert.deepEqual(file.heights,runs[i].flatMap(frame=>frame.hits.map(h=>h.height)))
    assert.deepEqual(compareHeights(plans[i],runs[i],file),[])
  }
})

test('the same collision geometry also reproduces the controlled original-pose experiment',async()=>{
  const fixed=comparison(net,{same:true})
  for(const [i,data] of surfaces.entries()){
    assert.deepEqual(json(exportSurface(fixed.drives[i].track,fixed.plans[i])),data)
    const file=await measureSurface(data,json(fixed.plans[i]))
    assert.equal(file.heights.filter(Number.isFinite).length,[67,99][i])
    assert.deepEqual(file.heights,fixed.runs[i].flatMap(frame=>frame.hits.map(h=>h.height)))
    assert.throws(()=>compareHeights(plans[i],runs[i],file),/Fahrt/)
  }
})

test('moving an exported surface below all rays changes every previous hit in the new world',async()=>{
  const lowered=json(surfaces[1])
  for(const face of lowered.triangles)for(const p of face)p[2]=Math.fround(p[2]-5)
  const file=await measureSurface(lowered,plans[1])
  assert.deepEqual(file.heights,Array(124).fill(null))
  assert.equal(compareHeights(plans[1],runs[1],file).length,124)
})

test('wrong side, origin, axes, malformed triangles and truncated plans are rejected',async()=>{
  await assert.rejects(measureSurface(surfaces[0],plans[1]),/Variante/)
  for(const corrupt of [
    d=>d.origin[2]++, d=>d.way++, d=>d.axes='east,up,south', d=>d.units='cm',
    d=>d.triangles=[], d=>d.triangles[0].pop(), d=>d.triangles[0][0][0]=NaN,
    d=>d.triangles[0][0][0]=Math.PI
  ]){
    const bad=json(surfaces[0])
    corrupt(bad)
    await assert.rejects(measureSurface(bad,plans[0]))
  }
  const short=json(plans[0])
  short.probes.pop()
  await assert.rejects(measureSurface(surfaces[0],short),/Messplan/)
  const moved=json(plans[0])
  moved.origin[1]++
  assert.throws(()=>exportSurface(drives[0].track,moved),/Ursprung/)
})
