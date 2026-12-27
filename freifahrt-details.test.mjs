import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {decode} from './network.mjs'
import {createCity} from './freifahrt-stadt.mjs'
import {freeTile} from './freifahrt-szene.mjs'
import {home} from './freifahrt-weg.mjs'

const meta=JSON.parse(readFileSync('city/manifest.json'))
const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(name=>readFileSync('city/'+name)))))
const world=createCity({...load('net'),ground:decode(load('ground')),blocks:load('blocks')})
const start=home(world)
const house=world.near(start.x,start.y,15).buildings.find(b=>b.id===28168)
const original=structuredClone(house.ring)
const desktop=freeTile(world,146,141),eco=freeTile(world,146,141,true)

test('street furniture, shop signs and foliage stay put when the tile streams back in',()=>{
  assert.deepEqual(freeTile(world,146,141).bytes,desktop.bytes)
  const tags=new Set()
  for(let offset=15;offset<desktop.count*16;offset+=16)tags.add(desktop.bytes[offset])
  assert.ok(tags.has(59)&&tags.has(60))
  const plaques=[...tags].filter(t=>t>=120&&t<152)
  assert.ok(plaques.length>=4)
  for(const tag of [64,...plaques]){
    const base=tag&~3
    for(let i=0;i<4;i++)assert.ok(tags.has(base+i))
  }
})

// Inspect the actual packed WebGL output in metres.
function* points({bytes,count},filter){
  const data=new Float32Array(bytes.buffer,bytes.byteOffset,count*4)
  for(let i=0;i<count;i++){
    const k=16*i+12
    if(filter(bytes[k+3],bytes[k],bytes[k+1],bytes[k+2]))yield [data[i*4],data[i*4+1],data[i*4+2]]
  }
}

test('Westkotter Straße keeps its collision footprint and projects a canopy above the entrance',()=>{
  assert.deepEqual(house.ring,original)
  const [a,b]=house.ring
  const length=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[0]-a[0])/length,dy=(b[1]-a[1])/length
  for(const mesh of [desktop,eco]){
    const canopy=[]
    for(const [x,y,z] of points(mesh,tag=>tag===51)){
      const depth=(x-a[0])*dy-(y-a[1])*dx
      if(Math.abs(depth-1.07)<.003)canopy.push([(x-a[0])*dx+(y-a[1])*dy,z])
    }
    assert.ok(canopy.length>=6)
    const span=i=>Math.max(...canopy.map(p=>p[i]))-Math.min(...canopy.map(p=>p[i]))
    assert.ok(Math.abs(span(0)-2.64)<.004)
    assert.ok(Math.abs(span(1)-.14)<.004)
  }
})

test('Street trees clear the carriageway and the eco tile reduces geometry',()=>{
  assert.ok(eco.count<desktop.count)
  assert.ok(desktop.count/3<12000)
  for(const mesh of [desktop,eco]){
    const trunks=[...points(mesh,(_,r,g,b)=>r===57&&g===48&&b===40)]
    assert.ok(trunks.length>=12)
    for(const [x,y] of trunks){
      const hit=world.locate(x,y)
      assert.ok(hit.distance>hit.road.width/2+2.8)
    }
  }
})
