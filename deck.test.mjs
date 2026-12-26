import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync as read} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {decode} from './network.mjs'
import {fromGeo,inspectDraft} from './draft.mjs'
import {samePlan} from './tracks.mjs'
import {roadGLB} from './road-glb.mjs'
import {deckWays,deckModel,deckSite,deckAnalysis,deckLine} from './deck.mjs'

const file=name=>read(new URL('./city/'+name,import.meta.url))
const meta=JSON.parse(file('manifest.json'))
const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(file))))
const net={...load('net'),meta,ground:decode(load('ground'))}

test('published structures include both types, real transverse roads and DGM ramps',()=>{
  const ways=deckWays(net)
  assert.equal(ways.filter(w=>w.kind==='bridge').length,389)
  assert.equal(ways.filter(w=>w.kind==='tunnel').length,200)
  const site=deckSite(net,7919918)
  const model=deckModel(net,site,{shift:1.75,ramp:45})
  assert.equal(site.name,'Parkstraße')
  assert.equal(site.cuts.length,2)
  assert.ok(site.span>294&&site.span<296)
  assert.ok(model.ramps.every(n=>Math.abs(n-45)<.1))
  assert.equal(model.route[0][3],0)
  for(const p of [model.rows[0],model.rows.at(-1)])assert.equal(p[2],p[4])
  const ends=model.rows.filter(p=>p[3]===0||p[3]===site.span)
  assert.equal(ends.length,2)
  for(const p of ends)assert.ok(Math.abs((p[2]-p[4])-1.75)<1e-8)
  const base=deckModel(net,site)
  assert.ok(Math.abs(model.critical.available-base.critical.available-1.75)<1e-8)
  assert.equal(deckModel(net,site,{ramp:0}).route.length,site.raw.length)
})

test('tunnel adjustment lowers the floor and preserves the exact road in all exports',()=>{
  const site=deckSite(net,38992599)
  const base=deckModel(net,site)
  assert.equal(base.critical.status,'conflict')
  assert.ok(base.recommended<0)
  const deep=deckModel(net,site,{shift:base.recommended})
  assert.ok(deep.cuts.every(c=>c.available>=deep.settings.target))
  const model=deckAnalysis(deep)
  const line=deckLine(deep)
  const draft=fromGeo(net,line)
  const restored=inspectDraft(net,draft)
  assert.ok(samePlan(model.plan,restored.plan))
  const glb=roadGLB(model)
  const size=new DataView(glb.buffer).getUint32(12,true)
  const doc=JSON.parse(new TextDecoder().decode(glb.slice(20,20+size)))
  const report=doc.nodes[0].extras.wuppermap.plan.structure
  assert.deepEqual(report,line.properties.structure)
  assert.equal(report.crossings[0].s,site.cuts[0].s+deep.ramps[0])
})

test('deep cuts keep the real profile and prevent incompatible workshop exports',()=>{
  const model=deckModel(net,deckSite(net,24492773))
  assert.ok(model.review.maxOffset>40)
  assert.throws(()=>deckLine(model),/Werkstatt/)
  assert.ok(roadGLB(deckAnalysis(model)).length>1000)
  assert.throws(()=>deckSite(net,0),/Bauwerk/)
})

test('OSM joins are excluded, stacked structures remain unresolved, identical XY is not connectivity',()=>{
  const custom={nodes:[10000,10000,11000,10000,10500,9800,10500,10200,11000,9800,11000,10200],
    ground:new Int16Array(1200000).fill(1000),
    roads:[['axis','residential',1,1,[0,1]],['lower','residential',2,2,[2,3]],
      ['join','residential',3,0,[4,1]],['cross','residential',4,0,[4,5]]]}
  const site=deckSite(custom,1)
  assert.deepEqual(site.cuts.map(c=>c.id),[2,4])
  const model=deckModel(custom,site,{shift:5,slab:1})
  assert.equal(model.cuts[0].available,null)
  assert.equal(model.cuts[0].status,'unknown')
  assert.equal(model.cuts[1].available,4)
  assert.deepEqual(model.ramps,[0,0])
  for(const input of [{width:Infinity},{slab:-1},{target:NaN},{shift:32},{ramp:300}]){
    assert.throws(()=>deckModel(custom,site,input),RangeError)
  }
})
