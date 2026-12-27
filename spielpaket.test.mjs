import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {gunzipSync} from 'node:zlib'
import {decode} from './network.mjs'
import {comparison} from './fahrphysik.mjs'
import {exportSurface,measureSurface} from './radflaeche.mjs'
import {demoDrive} from './spielprobe.mjs'
import {makeCase} from './spielauto.mjs'

const root=fileURLToPath(new URL('.',import.meta.url))
const cli=join(root,'spielpaket.mjs')
const exec=(...args)=>spawnSync(process.execPath,args,{encoding:'utf8',timeout:60000})
function workspace(t){
  const base=resolve(tmpdir())
  const dir=mkdtempSync(join(base,'wuppermap-spielpaket-'))
  t.after(()=>{
    assert.equal(dirname(resolve(dir)),base)
    rmSync(dir,{recursive:true})
  })
  return dir
}

test('the exporter refuses an existing empty directory, populated directory or file without writing',t=>{
  const dir=workspace(t)
  const target=join(dir,'Ziel')
  mkdirSync(target)
  for(const args of [[],[target],[target,'extra'],['']])
    assert.equal(exec(cli,...args).status,1)
  assert.deepEqual(readdirSync(target),[])
  const keep=join(target,'spielauto.mjs')
  writeFileSync(keep,'keep',{flag:'wx'})
  for(const dest of [target,keep]){
    const response=exec(cli,dest)
    assert.equal(response.status,1)
    assert.match(response.stderr,/existiert bereits/)
    assert.equal(readFileSync(keep,'utf8'),'keep')
    assert.deepEqual(readdirSync(target),['spielauto.mjs'])
  }
})

test('two exported packages are identical and both diagnostic meshes reproduce the actual wheel and car runs',async t=>{
  const dir=workspace(t)
  const target=join(dir,'Für die Testszene'),second=join(dir,'B')
  const read=f=>readFileSync(join(target,f),'utf8')
  for(const d of [target,second]){
    const build=exec(cli,d)
    assert.equal(build.status,0,build.stderr)
  }
  assert.deepEqual(readdirSync(target).sort(),[
    'README.md','fahrplan-35111852-opening-fixed.json','fahrplan-35111852-original-fixed.json',
    'flaeche-35111852-opening-fixed.json','flaeche-35111852-original-fixed.json',
    'kontrollieren.mjs','spielauto.mjs'
  ])
  for(const name of readdirSync(target)){
    assert.equal(read(name),readFileSync(join(second,name),'utf8'))
    assert.doesNotMatch(read(name),/file:\/\/|[a-z]:\\|\/Users\/|\/home\/|"frames"\s*:/i)
  }
  const check=join(target,'kontrollieren.mjs')
  const offline=exec(check)
  assert.equal(offline.status,0,offline.stderr)
  assert.match(offline.stdout,/Gleiche Startpose bestätigt/)
  const replay=exec(check,root)
  assert.equal(replay.status,0,replay.stderr)
  assert.match(replay.stdout,/67\/124 Kontakte/)
  assert.match(replay.stdout,/99\/124 Kontakte/)
  const adapter=await import(pathToFileURL(join(target,'spielauto.mjs')).href)
  const city=f=>readFileSync(join(root,'city',f))
  const meta=JSON.parse(city('manifest.json'))
  const unpack=k=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[k].map(city))))
  const result=comparison({...unpack('net'),meta,ground:decode(unpack('ground')),blocks:unpack('blocks')},
    {way:35111852,v:'opening',same:true})
  for(const [i,variant] of ['original','opening'].entries()){
    const id='-35111852-'+variant+'-fixed.json'
    const plan=JSON.parse(read('fahrplan'+id))
    const surface=JSON.parse(read('flaeche'+id))
    assert.deepEqual(plan,makeCase(result,i))
    assert.deepEqual(surface,exportSurface(result.drives[i].track,result.plans[i]))
    const measured=await measureSurface(surface,result.plans[i])
    assert.deepEqual(measured.heights,result.runs[i].flatMap(f=>f.hits.map(h=>h.height)))
    const report=adapter.compareDrive(plan,result.runs[i],demoDrive(plan,surface))
    assert.equal(report.source,'test')
    assert.deepEqual(report.changes,[])
    assert.ok(report.maxDrift<1e-8)
  }
  writeFileSync(join(target,'fahrplan-35111852-opening-fixed.json'),'{}')
  const changed=exec(check)
  assert.equal(changed.status,1)
  assert.match(changed.stderr,/verändert oder beschädigt/)
})
