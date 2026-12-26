import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {gunzipSync,gzipSync} from 'node:zlib'
import {decode} from './network.mjs'
import {surroundings,credit,fromGeo} from './draft.mjs'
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
async function archive(item,split){
  const zip=evidence(item,split,'https://onur160903.github.io/WupperMap/')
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
  assert.equal(review.scope,'connected')
  assert.deepEqual(review.original,item.row.issues)
  assert.deepEqual(fromGeo(net,json('original.geojson')),item.whole.draft)
  assert.ok(files.get('Bericht.md').toString().includes(item.name))
  const parts=split?item.proposal.parts:[item.whole]
  assert.equal(review.parts.length,parts.length)
  for(const [i,d] of review.parts.entries()){
    const {analysis,draft}=parts[i]
    assert.deepEqual(fromGeo(net,json(d.geometry)),draft)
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
})

test('the split Bachstraße exports two unpadded models at a common junction and retains both grades',async()=>{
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
})

test('Westkotter Straße keeps its full 1,056-probe model and slope warning',async()=>{
  const item=reference(241095951)
  const review=await archive(item,false)
  assert.equal(review.parts[0].model,'road-1.glb')
  assert.equal(review.parts[0].probes,1056)
  assert.deepEqual(review.issues.map(p=>p.code),['GRADE'])
  assert.equal(item.proposal,null)
})

test('the release CLI checks the city against the published baseline',()=>{
  const gate=spawnSync(process.execPath,['release.mjs','--check','city/release.json.gz'],
    {cwd:new URL('.',import.meta.url),encoding:'utf8',maxBuffer:16000000})
  assert.equal(gate.status,0,gate.stderr||gate.stdout?.slice(0,2000))
  assert.equal(JSON.parse(gate.stdout).ok,true)
})
