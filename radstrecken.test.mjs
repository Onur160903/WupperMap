import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {decode,length,road} from './network.mjs'
import {pilot} from './pilot.mjs'
import {course} from './trial.mjs'
import {streets,searchStreets,prepareStreet} from './radstrecken.mjs'

const read=f=>readFileSync(new URL(f,import.meta.url))
const meta=JSON.parse(read('city/manifest.json'))
const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(name=>read('city/'+name)))))
const net={...load('net'),meta,ground:decode(load('ground')),blocks:load('blocks')}
const list=streets(net)
const drive=p=>pilot(course(p.route,p.width,false,p.triangles),{limit:30})

test('street search keeps every testable way, including unnamed roads and repeated names',()=>{
  assert.deepEqual(list.map(r=>r.way),net.roads.filter(w=>road(w)&&length(net,w[4])>=4).map(w=>w[2]))
  const sections=searchStreets(list,'hipken')
  assert.deepEqual(sections.map(s=>s.way),[35111852,723123385])
  assert.equal(sections[0].near,'Hahnerberger Straße')
  assert.equal(searchStreets(list,'OSM 723123385')[0],sections[1])
  assert.equal(searchStreets(list,4218645)[0].name,'OSM 4218645')
  assert.deepEqual(searchStreets(list,'   '),[])
  assert.deepEqual(searchStreets(list,'Kein Straßenname im Netz'),[])
})

test('umlauts, German transliteration and the street abbreviation find the same sections',()=>{
  const matches=searchStreets(list,'Südstraße',Infinity)
  assert.ok(matches.length>8)
  assert.deepEqual(searchStreets(list,'SUEDSTR.'),matches.slice(0,8))
  assert.deepEqual(searchStreets(list,'sudstrasse',2),matches.slice(0,2))
  assert.equal(searchStreets(list,'Westkotter Str.')[0].way,241095951)
})

test('Hipkendahl replays the original miss and the proposed GLB without changing the source',()=>{
  const {before,options}=prepareStreet(net,35111852)
  const winner=options[0]
  assert.equal(before.width,6)
  assert.equal(before.triangles,null)
  assert.equal(drive(before).events.find(e=>e.wheels.length).code,'MISS')
  assert.deepEqual([winner.key,winner.winner,winner.clean],['opening',true,12])
  assert.ok(winner.triangles.length>0)
  assert.equal(drive(winner).status,'pass')
  assert.ok(options.slice(1).every(p=>!p.winner&&p.clean<12))
})

test('unresolved proposals, rejected geometry and short links never masquerade as repairs',()=>{
  const open=prepareStreet(net,25668333)
  assert.equal(open.options.length,1)
  assert.equal(open.options[0].winner,false)
  for(const way of [25314606,241095951,25092118]){
    const {before,options}=prepareStreet(net,way)
    assert.deepEqual(options,[])
    assert.ok(drive(before).checks>0)
  }
  assert.throws(()=>prepareStreet(net,0),/nicht gefunden/)
  const short=net.roads.find(w=>road(w)&&length(net,w[4])<4)
  assert.throws(()=>prepareStreet(net,short[2]),/mindestens 4 m/)
})
