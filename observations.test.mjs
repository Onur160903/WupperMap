import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync,gzipSync} from 'node:zlib'
import {spawnSync} from 'node:child_process'
import {readSnapshot,differences,reviewURL,splitTrial} from './observations.mjs'
import {decode} from './network.mjs'
import {draftIssue,publicLink} from './community.mjs'

const read=f=>readFileSync(new URL('./city/'+f,import.meta.url))
const meta=JSON.parse(read('manifest.json'))
const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(read))))
const net={...load('net'),meta,ground:decode(load('ground')),blocks:load('blocks')}
const zip=read('release.json.gz')
const before=await readSnapshot(new Blob([zip]))

test('gzip and plain snapshots compare equal without user code or a network',async()=>{
  const plain=await readSnapshot(new Blob([gunzipSync(zip)]))
  const diff=differences(before,plain)
  assert.equal(diff.gate,'pass')
  assert.ok(Object.values(diff.groups).every(rows=>!rows.length))
  await assert.rejects(readSnapshot(new Blob(['{}'])))
  await assert.rejects(readSnapshot(new Blob([gzipSync(Buffer.alloc(32*1024*1024+1))])),/32 MB/)
  await assert.rejects(readSnapshot(new Blob([zip.subarray(0,200)])))
})
test('real trial separates 74 ways from one connected reference, without approving seams',()=>{
  const variant=splitTrial(net,before)
  const diff=differences(before,variant)
  assert.equal(diff.gate,'scenario')
  assert.deepEqual(diff.counts.repaired,{ways:74,references:1})
  assert.equal(before.summary.fail,169)
  assert.equal(variant.summary.fail,95)
  assert.ok(diff.groups.repaired.every(r=>r.seamTested===false&&r.probes>0))
  const link=reviewURL(diff.groups.repaired.find(r=>r.reference),true)
  assert.match(link,/way=477145551&ref=1&split=1&at=128.675/)
  assert.deepEqual(differences(variant,before).counts.regressions,diff.counts.repaired)
})
test('bug drafts include only shareable coordinates and require manual submission',()=>{
  const page='https://example.org/labor.html?tool=versions&id=477145551/ref&group=repaired&local=mine#here'
  const result=draftIssue(page,'Test','Abzweigung überprüfen')
  const url=new URL(result.url)
  assert.equal(url.origin,'https://github.com')
  assert.equal(url.pathname,'/Onur160903/WupperMap/issues/new')
  assert.equal(url.searchParams.get('body'),result.body)
  assert.match(result.body,/477145551%2Fref/)
  assert.doesNotMatch(result.body,/example.org|local=mine|#here/)
  assert.ok(!publicLink(page.replace('477145551/ref','arbitrary')).includes('id='))
  assert.throws(()=>draftIssue(page,'Test',''))
})
test('the published model summary matches the network, batch and all separate starts',()=>{
  const child=spawnSync(process.execPath,['pulse.mjs','--check'],{cwd:new URL('.',import.meta.url),encoding:'utf8'})
  assert.equal(child.status,0,child.stderr)
})
