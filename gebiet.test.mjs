import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {decode,sample} from './network.mjs'
import {recordDrive} from './radlauf.mjs'
import {wheels} from './trial.mjs'
import {areaIndex,selection,inspectWay,areaReport} from './gebiet-core.mjs'

const read=f=>readFileSync(new URL('city/'+f,import.meta.url))
const meta=JSON.parse(read('manifest.json'))
const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(read))))
const net={...load('net'),meta,ground:decode(load('ground'))}
const index=areaIndex(net)
const area=selection(index)
const rows=area.roads.map(road=>inspectWay(net,road,area.conditions))

test('Hipkendahl batch covers 100 distinct original ways and accounts for every wheel probe',()=>{
  const report=areaReport(net,area,rows)
  assert.equal(new Set(rows.map(r=>r.way)).size,100)
  assert.deepEqual(rows.slice(0,2).map(r=>r.way),[35111852,723123385])
  assert.equal(report.source,meta.sources.streets)
  assert.match(report.credit,/OpenStreetMap.*Geobasis NRW/)
  assert.deepEqual(report.totals,{pass:90,warn:7,fail:3,checks:86709,metres:8379.3477})
  assert.deepEqual(rows.filter(r=>r.status==='fail').map(r=>[r.way,r.first.wheel,r.first.code]),[
    [35111852,'VR','MISS'],[1055011005,'HL','MISS'],[29601844,'VL','OUT']
  ])
  for(const [i,row] of rows.entries()){
    assert.ok(!i||row.distance>=rows[i-1].distance)
    if(row.status==='pass')assert.equal(row.first,null)
    if(row.status==='warn')assert.ok(['GRIP','STEER'].includes(row.first.code))
  }
})

test('each failing road replays at the same tick, wheel and position as the single Radcheck',()=>{
  for(const [i,row] of rows.entries()){
    if(row.status!=='fail')continue
    const {frames,first,run}=recordDrive(sample(net,area.roads[i].entry.ids))
    const {s,time,hits}=frames[first],k=hits.findIndex(h=>h.code)
    assert.equal(row.checks,run.checks)
    assert.equal(row.finished,run.finished)
    assert.equal(row.replay,'radcheck.html?way='+row.way+'&limit=30&weather=dry')
    assert.deepEqual(row.first,{...hits[k],time,s:+s.toFixed(4),wheel:wheels[k],
      x:+hits[k].x.toFixed(4),y:+hits[k].y.toFixed(4)})
  }
})

test('wet and 50 km/h change real wheel observations as well as replay links',()=>{
  const {roads,conditions}=selection(index,{way:'35111852',limit:'50',weather:'wet',n:'25'})
  assert.deepEqual(roads,area.roads.slice(0,25))
  const wet=inspectWay(net,roads[0],conditions)
  assert.equal(wet.first.s,456.6724)
  assert.equal(wet.first.time,39.75)
  assert.equal(rows[0].first.s,456.9554)
  assert.equal(wet.replay,'radcheck.html?way=35111852&limit=50&weather=wet')
})

test('one kilometre includes every qualifying midpoint, even beyond the 250-way preset',()=>{
  const {roads,anchor}=selection(index,{n:'1km'})
  const [x,y]=anchor.centre
  const inside=index.entries.filter(({centre:[u,v]})=>Math.hypot(u-x,v-y)<=1000)
  assert.equal(roads.length,334)
  assert.deepEqual(new Set(roads.map(r=>r.entry.way)),new Set(inside.map(r=>r.way)))
  assert.deepEqual(roads.slice(0,250),selection(index,{n:250}).roads)
  const other=selection(index,{way:241095951,n:'1km'})
  assert.equal(other.roads.length,838)
  assert.equal(other.roads[0].entry.name,'Westkotter Straße')
  const city=selection(index,{n:'city'})
  assert.equal(city.roads.length,17442)
  assert.equal(new Set(city.roads.map(r=>r.entry.way)).size,index.list.length)
  assert.deepEqual(city.roads.slice(0,334),roads)
})

test('invalid inputs and partial or misordered batches never become success reports',()=>{
  for(const options of [{way:0},{n:'101'},{limit:'15'},{weather:'?'}])
    assert.throws(()=>selection(index,options))
  assert.throws(()=>areaReport(net,area,rows.slice(1)),/unvollständig/)
  assert.throws(()=>areaReport(net,area,[...rows].reverse()),/unvollständig/)
})
