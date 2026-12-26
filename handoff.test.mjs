import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {gunzipSync,gzipSync} from 'node:zlib'
import {decode} from './network.mjs'
import {surroundings,credit,fromGeo,geo} from './draft.mjs'
import {unpackRelease} from './release-core.mjs'
import {inspectCase,evidence,critical} from './handoff.mjs'

const read=name=>readFileSync(new URL('./city/'+name,import.meta.url))
const meta=JSON.parse(read('manifest.json'))
const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(read))))
const net={...load('net'),meta,ground:decode(load('ground')),blocks:load('blocks')}
const context=surroundings(net)
const release=unpackRelease(JSON.parse(gunzipSync(read('release.json.gz'))))
const reference=id=>inspectCase(net,release.references.find(r=>r.way===id),true,context)
const loop=reference(477145551)

// Verify the ZIP directory against local records and an independent CRC implementation.
async function archive(item,split,url='https://onur160903.github.io/WupperMap/pruefen.html?ref=1'){
  const zip=evidence(item,split,url)
  assert.equal(zip.type,'application/zip')
  const bytes=Buffer.from(await zip.arrayBuffer()),tail=bytes.length-22
  const word=i=>bytes.readUInt32LE(i),short=i=>bytes.readUInt16LE(i)
  assert.equal(word(tail),0x06054b50)
  const files=new Map()
  let dir=word(tail+16)
  assert.equal(dir+word(tail+12),tail)
  for(let i=0;i<short(tail+10);i++){
    assert.equal(word(dir),0x02014b50)
    const head=word(dir+42),size=word(dir+24),n=short(dir+28)
    assert.equal(word(head),0x04034b50)
    assert.equal(short(head+8),0)
    assert.equal(word(head+22),size)
    const name=bytes.toString('utf8',dir+46,dir+46+n)
    assert.equal(name,bytes.toString('utf8',head+30,head+30+short(head+26)))
    const start=head+30+n+short(head+28),body=bytes.subarray(start,start+size)
    const gzip=gzipSync(body)
    assert.equal(gzip.readUInt32LE(gzip.length-8),word(head+14))
    assert.equal(word(head+14),word(dir+16))
    files.set(name,body)
    dir+=46+n+short(dir+30)+short(dir+32)
  }
  assert.equal(dir,tail)
  assert.equal(files.size,short(tail+10))
  const json=key=>JSON.parse(files.get(key))
  const review=json('review.json')
  assert.equal(review.credit,credit)
  assert.equal(review.scope,item.reference?'connected':'segment')
  assert.deepEqual(review.original,item.row.issues)
  assert.deepEqual(json('original.geojson'),geo(item.whole.draft))
  const report=files.get('Bericht.md').toString()
  assert.ok(report.includes(item.name))
  const pilot=review.pilot
  const runs=[pilot.original,...pilot.parts].filter(Boolean)
  assert.deepEqual([...files.keys()].filter(k=>k.startsWith('pilot-')),runs.map(r=>r.file))
  for(const [part,r] of runs.entries()){
    const trace=json(r.file)
    assert.equal(trace.schema,'wuppermap/pilot/1')
    assert.equal(trace.way,item.row.way)
    assert.equal(trace.segment,!item.reference)
    assert.equal(trace.part,part)
    assert.ok(trace.samples.length>1)
    assert.equal(trace.samples[0][5],0)
    for(const key of ['status','finished','checks','travel','elapsed'])assert.equal(trace[key],r[key])
    assert.ok(report.includes(']('+r.file+')'))
    assert.ok(report.includes(']('+r.link+')'))
    const link=new URL(r.link,'https://local.invalid/')
    assert.equal(link.searchParams.get('tool'),'pilot')
    assert.equal(link.searchParams.get('way'),String(item.row.way))
    assert.equal(link.searchParams.get('pilotpart'),part?String(part):null)
    assert.equal(link.searchParams.get('segment'),item.reference?null:'1')
    assert.equal(link.searchParams.get('s'),String(r.firstLoss??trace.events[0]?.s??0))
  }
  if(split){
    assert.match(report,/Naht ist ungeprüft/)
    assert.match(report,/\[seam\.json\]\(seam\.json\)/)
    assert.deepEqual(json('seam.json'),review.seam)
    assert.equal(review.seam.s,review.splitAt)
  }else{
    assert.equal(review.seam,null)
    assert.equal(files.has('seam.json'),false)
  }
  const parts=split?item.proposal.parts:[item.whole]
  assert.equal(review.parts.length,parts.length)
  for(const [i,d] of review.parts.entries()){
    const {analysis,draft}=parts[i]
    if(d.length>=5)assert.deepEqual(fromGeo(net,json(d.geometry)),draft)
    else assert.deepEqual(json(d.geometry),geo(draft))
    const run=json(d.measurements)
    // JSON normalizes -0 to 0 at the start of a segment.
    const expected=JSON.parse(JSON.stringify(analysis.run))
    assert.deepEqual(run.hits,expected.hits)
    assert.deepEqual(run.plan,expected.plan)
    assert.equal(d.probes,run.hits.length*3)
    const [e,n,h]=d.origin,[x,y,z]=d.offset
    assert.deepEqual(d.origin,run.plan.origin)
    assert.deepEqual([e-x,n+z,h-y],item.base.plan.origin)
    if(d.model){
      const glb=files.get(d.model)
      assert.equal(glb.readUInt32LE(0),0x46546c67)
      const doc=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)))
      const extras=doc.nodes[0].extras.wuppermap
      assert.deepEqual(extras.plan,run.plan)
      assert.ok(extras.endPadding.every(v=>v>0))
      if(split){
        // Independently decode both terminal pairs from the actual GLB bytes.
        const attr=doc.meshes[0].primitives[0].attributes.POSITION
        const {count,bufferView}=doc.accessors[attr]
        const bin=28+glb.readUInt32LE(12)+doc.bufferViews[bufferView].byteOffset
        const edge=i===0?review.seam.a:review.seam.b
        for(const [j,key] of ['left','right'].entries()){
          const index=(i===0?count-2:0)+j
          const point=d.offset.map((v,k)=>v+glb.readFloatLE(bin+12*index+4*k))
          assert.deepEqual(point,edge[key])
        }
      }
    }
  }
  const models=[...files.keys()].filter(k=>k.endsWith('.glb'))
  assert.deepEqual(models,review.parts.map(p=>p.model).filter(Boolean))
  return review
}

test('Bachstraße retains all original findings and withholds the folded GLB',async()=>{
  const review=await archive(loop,false)
  assert.equal(review.parts[0].model,null)
  assert.deepEqual(review.issues.map(p=>p.code),['GRADE','TURN','FOLD','GRADE'])
  assert.deepEqual(review.issues,review.original)
  assert.equal(review.splitAt,null)
  assert.equal(review.pilot.original.status,'fail')
  assert.equal(review.pilot.original.file,'pilot-before.json')
  assert.deepEqual(review.pilot.parts,[])
})

test('the split Bachstraße exports two independent models and compares all three drives',async()=>{
  const review=await archive(loop,true)
  const [a,b]=review.parts
  assert.deepEqual(review.parts.map(p=>p.model),['road-1.glb','road-2.glb'])
  assert.ok(Math.abs(a.length+b.length-loop.base.length)<1e-8)
  assert.equal(review.splitAt,a.length)
  assert.equal(a.probes+b.probes,loop.proposal.probes)
  assert.deepEqual(loop.proposal.parts[0].draft.points.at(-1),loop.proposal.parts[1].draft.points[0])
  assert.equal(review.issues.some(critical),false)
  const grades=review.original.filter(p=>p.code==='GRADE')
  assert.equal(grades.length,2)
  assert.deepEqual(review.issues.map(p=>[p.code,+p.s.toFixed(3)]),grades.map(p=>[p.code,p.s]))
  const {original,parts,finishAll,cleanAll,seamTested}=review.pilot
  assert.equal(original.firstLoss,130.3534)
  assert.equal(original.link,'https://onur160903.github.io/WupperMap/labor.html?tool=pilot&way=477145551&s=130.3534')
  assert.deepEqual(parts.map(p=>p.file),['pilot-a.json','pilot-b.json'])
  assert.deepEqual(parts.map(p=>p.checks),[964,1011])
  assert.ok(finishAll&&cleanAll)
  assert.equal(seamTested,false)
  assert.equal(review.seam.outerSide,'right')
  assert.equal(review.seam.rightOpen.toFixed(2),'5.58')
  assert.equal(review.seam.overlapArea.toFixed(2),'16.31')
})

test('Westkotter Straße keeps its full 1,056-probe model and slope warning',async()=>{
  const item=reference(241095951)
  const review=await archive(item,false)
  assert.equal(review.parts[0].model,'road-1.glb')
  assert.equal(review.parts[0].probes,1056)
  assert.deepEqual(review.issues.map(p=>p.code),['GRADE'])
  assert.equal(item.proposal,null)
  assert.equal(review.pilot.original.status,'pass')
  assert.equal(review.pilot.original.firstLoss,null)
})

test('individual segments support both split replays and relative links',async()=>{
  const row=release.rows.find(r=>r.way===216180568)
  const review=await archive(inspectCase(net,row,false,context),true,'pruefen.html')
  assert.equal(review.pilot.parts.length,2)
  assert.ok(review.pilot.parts.every(p=>p.link.startsWith('labor.html?')))
})

test('links shorter than four metres keep their measurements without a fabricated drive',async()=>{
  const row=release.rows.find(r=>r.way===35903022)
  const review=await archive(inspectCase(net,row,false,context),false)
  assert.deepEqual(review.pilot,{skipped:'TOO_SHORT',original:null,parts:[]})
  assert.ok(review.parts[0].probes>0)
})

test('the release CLI checks the city against the published baseline',()=>{
  const gate=spawnSync(process.execPath,['release.mjs','--check','city/release.json.gz'],
    {cwd:new URL('.',import.meta.url),encoding:'utf8',maxBuffer:16000000})
  assert.equal(gate.status,0,gate.stderr||gate.stdout?.slice(0,2000))
  assert.equal(JSON.parse(gate.stdout).ok,true)
})
