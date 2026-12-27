// Build the same test mesh and wheel records as the browser. No game files.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {join} from 'node:path'
import {decode} from './network.mjs'
import {bachstrasse,report,replay,wheelTrace} from './nahtfahrt-core.mjs'
import {suspension} from './nahtfahrt-cannon.mjs'
import {readSurface} from './repair-core.mjs'
import assert from 'node:assert/strict'

const out=process.argv[2]
if(!out)throw Error('Provide a new output directory.')
const read=file=>readFileSync(new URL('./city/'+file,import.meta.url))
const meta=JSON.parse(read('manifest.json'))
const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(read))))
const model=bachstrasse({...load('net'),meta,blocks:load('blocks'),ground:decode(load('ground'))})
const {bytes,after,rows}=model
const checks=rows.map(({after:spec})=>suspension(after,spec))
assert.equal(checks.length,12)
assert.ok(checks.every(check=>check.status==='pass'))
assert.ok(rows.every(row=>row.before.status==='fail'&&row.after.status==='pass'))
const result={...report(model),suspension:checks,pilotTrace:wheelTrace(model,replay(model,1))}
mkdirSync(out)
const mesh=join(out,'Bachstrasse.glb')
writeFileSync(mesh,bytes,{flag:'wx'})
const stored=readFileSync(mesh)
const buffer=stored.buffer.slice(stored.byteOffset,stored.byteOffset+stored.byteLength)
assert.deepEqual(readSurface(buffer,after).triangles,after.triangles)
const json=join(out,'Bachstrasse.json')
writeFileSync(json,JSON.stringify(result)+'\n',{flag:'wx'})
assert.equal(JSON.parse(readFileSync(json)).pilotTrace.exportedSurface.length,rows[1].after.checks)
console.log(after.triangles.length,'triangles,',rows.length,'driver pairs,',checks.length,'suspension runs')
