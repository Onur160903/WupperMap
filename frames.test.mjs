import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync as file} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {decode,model} from './network.mjs'
import {frameSites,frameStats,frameCSV,pairedDelta} from './frames.mjs'

test('frame rate counts intervals over elapsed wall time and retains a long stall',()=>{
  const values=[280,...Array(18).fill(10),40]
  const copy=values.slice()
  const row=frameStats(values)
  assert.deepEqual(row,{frames:20,elapsedMs:500,fps:40,p95Ms:40,slow:2})
  assert.deepEqual(values,copy)
  assert.equal(frameStats([1000/30]).slow,0)
  assert.equal(frameStats([1500]).p95Ms,1500)
  for(const a of [null,[],[0],[NaN],[Infinity],[16,-1]])assert.throws(()=>frameStats(a),RangeError)
})

test('quality comparison requires the same site, layout dimensions and pixel ratio',()=>{
  const a={mode:'standard',way:23,cssWidth:990,cssHeight:635,dpr:2,pixelWidth:1630,fps:27.5}
  const b={...a,mode:'eco',fps:49,pixelWidth:830}
  assert.equal(pairedDelta(a,b),21.5)
  for(const patch of [{way:24},{cssWidth:980},{cssHeight:640},{dpr:1},{mode:'standard'}]){
    assert.equal(pairedDelta(a,{...b,...patch}),null)
  }
  assert.equal(pairedDelta(null,b),null)
  assert.equal(pairedDelta(b,a),null)
})

test('CSV preserves sample size, threshold, P95 and escaped names',()=>{
  const row={...frameStats([25,25,50]),mode:'eco',name:'Alte "Straße", West',way:1,startedAt:'2026-01-01T00:00:00Z',
    pixelWidth:815,pixelHeight:522,cssWidth:1280,cssHeight:820,dpr:1,triangles:42000,warmupMs:300,slowThresholdMs:1000/30}
  const csv=frameCSV([row])
  assert.match(csv,/^way,name,mode,startedAt/)
  assert.match(csv,/1,"Alte ""Straße"", West","eco"/)
  assert.ok(csv.endsWith(',42000,300,100,3,30,50,1,33.3333\r\n'))
})

test('nine real, distinct OSM ways produce identical flight routes in both quality modes',()=>{
  const read=name=>file(new URL('./city/'+name,import.meta.url))
  const meta=JSON.parse(read('manifest.json'))
  const unpack=k=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[k].map(read))))
  const net={...unpack('net'),meta,ground:decode(unpack('ground')),blocks:[]}
  const sites=frameSites(net)
  assert.equal(new Set(sites.map(s=>s.id)).size,9)
  assert.equal(new Set(sites.map(s=>s.name)).size,9)
  for(const p of sites){
    const params=new URLSearchParams({way:p.id,segment:'1'})
    const [normal]=model(net,params)
    params.set('eco','1')
    const [eco]=model(net,params)
    assert.equal(p.name,normal.title)
    assert.deepEqual(eco.route,normal.route)
    assert.ok(Math.abs(normal.full-p.length)<1e-6)
    assert.ok(normal.route.some(q=>Math.hypot(q[0]+normal.origin[0]-360000-p.x,q[1]+normal.origin[1]-5668000-p.y)<=2.51))
  }
})
