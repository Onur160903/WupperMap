import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {probeRoad} from './probe.mjs'
import {sampleRoad} from './surface.mjs'

const {route} = JSON.parse(readFileSync(new URL('./data.json', import.meta.url)))
const stations = [
  {x:25,y:0,s:0,roadZ:120,structure:'bridge'},
  {x:29,y:0,s:4,roadZ:121,structure:'bridge'}
]

test('a missing deck hit can be located in the host coordinate system', () => {
  const {report} = probeRoad(stations, q => q.x === 25 ? 120 : null)
  assert.equal(report.ok,false)
  assert.deepEqual(report.issues,[{code:'NO_SURFACE',index:1,s:4,structure:'bridge',
    x:29,y:0,roadZ:121,hitZ:null}])
})

test('incompatible units and corrupt hits cannot silently pass', () => {
  assert.throws(() => probeRoad([{...stations[0],x:NaN}], () => 0))
  assert.throws(() => probeRoad(stations, () => undefined))
  const result=probeRoad(stations, () => 98)
  assert.equal(result.report.issues.filter(i=>i.code==='CLEARANCE').length,2)
})

test('nominal and removed mesh variants pass through the same engine adapter', () => {
  const normal=sampleRoad(route)
  assert.deepEqual(normal.report,{ok:true,checked:251,issues:[]})
  const cut=sampleRoad(route,true)
  assert.equal(cut.report.ok,false)
  assert.equal(cut.report.issues.length,5)
  assert.ok(cut.report.issues.every(i=>i.code==='NO_SURFACE' && i.s>=560 && i.s<=590))
})
