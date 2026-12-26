import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {connect,road,length,clean,resolve,sample,split,decode,model} from './network.mjs'
import {importLine,importedChecks} from './import.mjs'
import './city-check.mjs'

const meta=JSON.parse(readFileSync('city/manifest.json'))
const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(name=>readFileSync('city/'+name)))))
const net={...load('net'),meta,ground:decode(load('ground')),blocks:[]}
test('crossings at equal coordinates do not create an OSM connection',()=>{
  const n={nodes:[0,0,10,10,10,10,20,20],roads:[['','road',1,0,[0,1]],['','road',2,0,[2,3]]]}
  assert.deepEqual(connect(n,0,3),[])
  n.roads.push(['','road',3,4,[1,2]])
  assert.deepEqual(connect(n,0,3),[])
  n.roads[2][3]=0
  assert.deepEqual(connect(n,0,3),[0,1,2,3])
  assert.equal(road(['','steps',4,0]),false)
})
test('west to east by shared road nodes, sections meet at identical XYZ',()=>{
  const get=name=>net.roads.filter(w=>road(w)&&clean(w[0])===clean(name))
    .sort((a,b)=>length(net,b[4])-length(net,a[4]))[0][2]
  const params=new URLSearchParams({from:get('Vohwinkeler Straße'),way:get('Langerfelder Straße')})
  const {ids}=resolve(net,params)
  const points=sample(net,ids),sections=split(points)
  console.log('West–East',params.toString(),length(net,ids),sections.length)
  assert.ok(length(net,ids)>10000)
  assert.ok(sections.length>10)
  for(let i=1;i<sections.length;i++)assert.deepEqual(sections[i-1].at(-1),sections[i][0])
  for(let i=1;i<points.length;i++)assert.ok(points[i][3]-points[i-1][3]<=5.00001)
  assert.equal(clean('Märkische Straße'),clean('Markische Strasse'))
})
test('GeoJSON stays separate and uses local projected metres',()=>{
  const geo={type:'LineString',coordinates:[[7.148,51.256],[7.15,51.258]]}
  const draft=importLine(net,geo)
  const [data]=model(draft,new URLSearchParams('way=-1'))
  assert.ok(Math.abs(data.route[0][0]+data.origin[0]-370767)<1)
  assert.ok(Math.abs(data.route[0][1]+data.origin[1]-5679923)<1)
  assert.equal(draft.roads.length,net.roads.length+1)
  assert.throws(()=>importLine(net,{...geo,coordinates:[[0,0],[1,1]]}))
  assert.throws(()=>importLine(net,{...geo,coordinates:[geo.coordinates[0],geo.coordinates[0]]}))
})
test('actual measurement input distinguishes missing ground and incomplete uploads',()=>{
  assert.match(importedChecks([{s:0,roadZ:1,hitZ:1},{s:5,roadZ:1,hitZ:null}]),/NO_SURFACE/)
  assert.throws(()=>importedChecks([]))
})
