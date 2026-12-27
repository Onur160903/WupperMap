import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync as fs} from 'node:fs'
import {gunzipSync as gz} from 'node:zlib'
import {decode,elevation,length,road,xy} from './network.mjs'
import {fromWay,inspectDraft,surroundings} from './draft.mjs'
import {roadGLB} from './road-glb.mjs'
import {drives,readSurface,repairEngine} from './repair-core.mjs'
import {seamReport} from './seam.mjs'
import {course,wheels,rayIndex} from './trial.mjs'
import {pilot} from './pilot.mjs'
import {connections,compareConnection} from './connection.mjs'

const read=f=>fs(new URL('city/'+f,import.meta.url))
const meta=JSON.parse(read('manifest.json'))
const load=key=>JSON.parse(gz(Buffer.concat(meta.packs[key].map(read))))
const net={...load('net'),meta,ground:decode(load('ground')),blocks:load('blocks')}
const mesh=a=>readSurface(roadGLB(a,'Connection test').buffer,a).triangles
const engine=repairEngine(net)
const item=engine.inspect({way:92881194})

test('drive from 92881194 reduce onto 220840431 without a reset on three model surfaces',t=>{
  const ids=id=>net.roads.find(w=>w[2]===id&&road(w))[4]
  const node=ids(92881194).at(-1)
  assert.equal(ids(220840431)[0],node)
  assert.equal(ids(37795914).at(-1),node)
  const point=xy(net,node),height=elevation(net.ground,...point)
  assert.ok(Number.isFinite(height))

  const first=item.results.find(r=>r.key==='reduce')
  const context=surroundings(net)
  const inspect=d=>inspectDraft(net,d,context)
  const segment=way=>fromWay(net,new URLSearchParams({way,segment:1}))
  const a=first.analysis,next=segment(220840431),b=inspect(next),third=inspect(segment(37795914))
  for(const p of [a.route.at(-1),b.route[0],third.route.at(-1)])
    assert.deepEqual(p.slice(0,3),[...point,height])
  const full=inspect({...first.draft,points:[...first.draft.points,...next.points.slice(1)]})
  assert.ok(Math.abs(full.length-a.length-b.length)<1e-6)
  assert.deepEqual(full.issues.map(i=>i.code),['BUILDING'])

  // Keep the entire driving course fixed. Only the collision triangles change.
  const seam=seamReport({base:a,proposal:{s:a.length,parts:[first,{analysis:b}]}})
  assert.ok(seam.centerGap<.001&&Math.abs(seam.leftOpen-1.308)<.001)
  const separate=[...mesh(a),...mesh(b)],continuous=mesh(full),arms=[...separate,...mesh(third)]
  const track=triangles=>course(full.route,full.plan.width,false,triangles)
  const two=track(separate),one=track(continuous),three=track(arms)

  // Compare the reported heights at the exact same wheel poses before the run
  // summaries discard them. The third arm covers both gaps at a different height.
  const gaps=[]
  let probes=0,different=0,maxDelta=0
  const run=pilot({...two,contact(car,body){
    const hits=two.contact(car,body),joined=one.contact(car,body),covered=three.contact(car,body)
    for(const [i,h] of hits.entries()){
      if(h.reference===null)continue
      const z=joined[i].hit,armZ=covered[i].hit
      assert.ok(Number.isFinite(z)&&Number.isFinite(armZ))
      probes++
      if(z!==armZ)different++
      maxDelta=Math.max(maxDelta,Math.abs(z-armZ))
      if(h.code==='MISS')gaps.push([wheels[i],z,armZ])
    }
    return hits
  }},{wet:false,limit:30})
  assert.deepEqual(run.events.map(e=>[e.code,e.s,e.wheels]),[
    ['MISS',151.4853,['VL']],['MISS',153.6366,['HL']]])
  assert.deepEqual(gaps,[['VL',248.3167,248.2679],['HL',248.3167,248.2933]])
  assert.equal(probes,run.checks)
  assert.deepEqual([probes,different],[1948,87])
  assert.ok(Math.abs(maxDelta-.0488)<1e-6)
  const pair=drives(full,separate)
  assert.ok(pair.every(r=>r.finished&&r.status==='fail'&&r.codes.includes('MISS')))

  const merged=drives(full,continuous)
  const junction=drives(full,arms)
  assert.deepEqual(junction,merged)
  assert.deepEqual(pair.map(r=>r.checks),merged.map(r=>r.checks))
  assert.equal(merged.length,12)
  assert.deepEqual(merged.filter(r=>r.status==='pass').map(r=>[r.reverse,r.wet,r.limit]),
    [[false,false,30],[false,false,70],[true,false,30]])
  assert.equal(merged.filter(r=>r.status==='warn'&&r.codes.join()==='GRIP').length,9)
  t.diagnostic('Two GLBs leave '+seam.leftOpen.toFixed(3)+' m of the outer chord open. All 12 drives lose contact.')
  t.diagnostic(`At 30 km/h forward on dry pavement, ${different} of ${probes} reported wheel heights differ by up to ${(maxDelta*1000).toFixed(1)} mm between one GLB and three arms.`)
  t.diagnostic('One continuous GLB or three separate arms yield 3 passes and 9 grip warnings. No host junction mesh or game validation is available.')
})

test('the browser comparison follows only the selected road past the repaired endpoint',()=>{
  assert.deepEqual(connections(net,item),[
    {way:220840431,name:'OSM 220840431',reverse:false},
    {way:37795914,name:'Gustav-Heinemann-Straße',reverse:true}])
  const result=compareConnection(net,item,220840431)
  assert.deepEqual([result.modelOnly,result.way,result.variant,result.next.way,result.width],
    [true,92881194,'reduce',220840431,6])
  assert.ok(Math.abs(result.at-152.2561)<.0001)
  assert.ok(Math.abs(result.length-194.1626)<.0001)
  assert.deepEqual(result.issues,['BUILDING'])
  assert.equal(result.separate.length,12)
  assert.ok(result.separate.every(r=>r.finished&&r.status==='fail'&&r.codes.includes('MISS')))
  const dry=result.separate.find(r=>!r.reverse&&!r.wet&&r.limit===30)
  assert.deepEqual(dry.first,{code:'MISS',s:151.4853})
  assert.equal(dry.checks,1948)
  // The marker is the actual front wheel sample. The vehicle centre is
  // still on the approach when the probe misses the two separate surfaces.
  const {x,y,wheel,s}=dry.miss
  assert.equal(wheel,'VL')
  assert.equal(s,dry.first.s)
  const {incoming,outgoing,continuous}=result.plan
  assert.equal(rayIndex([...incoming,...outgoing])(x,y),null)
  assert.ok(Math.abs(rayIndex(continuous)(x,y)-248.3167)<.0001)
  assert.ok(result.continuous.every(r=>r.miss===null))
  assert.deepEqual(result.continuous.map(r=>r.checks),result.separate.map(r=>r.checks))
  assert.equal(result.continuous.filter(r=>r.status==='pass').length,3)
  assert.equal(result.continuous.filter(r=>r.status==='warn'&&r.codes.join()==='GRIP').length,9)
})

test('end-to-end roads run away from the node without reversing the network or the repair',()=>{
  const ids=net.roads.find(w=>w[2]===37795914)[4]
  const before=[...ids],points=structuredClone(item.winner.draft.points)
  const result=compareConnection(net,item,37795914,surroundings(net))
  assert.ok(Math.abs(result.length-result.at-length(net,ids))<1e-6)
  assert.deepEqual(result.issues,['TURN','BUILDING','GRADE','TURN'])
  assert.deepEqual(result.separate[0].first,{code:'GRIP',s:147.3896})
  assert.equal(result.separate.filter(r=>r.status==='fail').length,5)
  assert.equal(result.continuous.filter(r=>r.status==='fail').length,3)
  assert.deepEqual(ids,before)
  assert.deepEqual(item.winner.draft.points,points)
})

test('missing data, unrelated ways and invalid joined surfaces give no comparison',()=>{
  const unresolved=engine.inspect({way:25314606})
  assert.equal(unresolved.winner,null)
  assert.deepEqual(connections(net,unresolved),[])
  assert.throws(()=>compareConnection(net,unresolved,220840431),/keinen geprüften Vorschlag/)
  // The same road, a neighbour at the start and one at an interior node.
  for(const way of [92881194,233962115,959760392])
    assert.throws(()=>compareConnection(net,item,way),/nicht direkt am Endknoten/)
  const short=structuredClone(item)
  short.winner.draft.points.pop()
  assert.throws(()=>compareConnection(net,short,220840431),/gemeinsamen Netzknoten/)
  const missing=Float32Array.from(net.ground)
  const [x,y]=item.winner.draft.points.at(-1)
  missing[Math.floor((x-10)/20)+1200*Math.floor((y-10)/20)]=NaN
  for(const ground of [null,net.ground.subarray(0,100),missing])
    assert.throws(()=>compareConnection({...net,ground},item,220840431),/Geländehöhen/)
  assert.throws(()=>compareConnection({...net,blocks:null},item,220840431),/Gebäudegrundrisse/)
  const hipkendahl=engine.inspect({way:35111852})
  assert.throws(()=>compareConnection(net,hipkendahl,723123385),/Fahrbahnränder.*kreuzen/)
})
