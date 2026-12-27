import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {decode,resolve,road,xy} from './network.mjs'
import {createCity} from './freifahrt-stadt.mjs'
import {blocked} from './freifahrt-physik.mjs'
import {scenario,readScenario} from './freifahrt-weg.mjs'
import {approach,catalogue,firstPose,guidance,home,lookup,pickRoad,project,routeTo,startOn,streetName} from './freifahrt-weg.mjs'

const read=f=>readFileSync(new URL(f,import.meta.url))
const meta=JSON.parse(read('city/manifest.json'))
const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(f=>read('city/'+f)))))
const net={...load('net'),ground:decode(load('ground')),blocks:load('blocks')}
const city=createCity(net),index=catalogue(city),start=home(city)
const point=({x,y})=>[x,y]
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)

// Independently label the connected components once instead of running
// thousands of route searches. Intersections require a shared OSM node.
function components(){
  const parent=Int32Array.from({length:net.nodes.length/2},(_,i)=>i)
  function root(i){
    while(i!==parent[i]){
      parent[i]=parent[parent[i]]
      i=parent[i]
    }
    return i
  }
  for(const w of net.roads)if(road(w)){
    const nodes=w[4]
    for(const id of nodes)parent[root(id)]=root(nodes[0])
  }
  return root
}

test('all named search results have a free spawn, including streets on separate road networks',()=>{
  assert.equal(index.length,2038)
  assert.equal(new Set(index.map(r=>r.name)).size,index.length)
  const root=components(),main=root(start.road.from),islands=new Set()
  let reachable=0
  for(const {name,way} of index){
    assert.ok(lookup(index,name).some(r=>r.way===way),name)
    const pose=startOn(city,way)
    assert.ok(pose,name)
    assert.equal(blocked(city,pose.x,pose.y,pose.yaw),false,name)
    const loc=city.locate(pose.x,pose.y)
    assert.ok(loc?.onRoad,name)
    assert.equal(loc.road.way,way,name)
    assert.equal(loc.road.name,name)
    const group=root(loc.road.from)
    if(group===main)reachable++
    else islands.add(group)
  }
  assert.equal(reachable,1945)
  assert.equal(islands.size,18)
})

test('street search normalizes spelling and punctuation, limits results and labels unnamed ways',()=>{
  assert.equal(lookup(index,'FRIEDRICH EBERT STRASSE')[0].name,'Friedrich-Ebert-Straße')
  assert.equal(lookup(index,'Grunental')[0].name,'Grünental')
  assert.equal(lookup(index,'Westkotter Strasse')[0].way,241095951)
  assert.equal(lookup(index,'straße').length,20)
  assert.deepEqual(lookup(index,'Unbekannte Teststraße 99999'),[])
  const [unnamed]=[...city.ways.values()].find(parts=>!parts[0].name)
  assert.equal(streetName(unnamed),'Weg '+unnamed.way)
})

test('map picking and recovery use the closest segment and preserve the requested heading',()=>{
  const pick=pickRoad(city,start.x+1,start.y,4)
  assert.equal(pick.road.way,start.road.way)
  assert.ok(distance(pick,start)<1)
  const opposite=startOn(city,pick.road.way,point(pick),start.yaw+Math.PI)
  assert.ok(distance(pick,opposite)<1e-6)
  assert.ok(Math.cos(opposite.yaw-start.yaw)<-.99)
  assert.equal(pickRoad(city,0,0,10),null)
  assert.equal(approach(city,{x:0,y:0,yaw:0}),null)
  assert.equal(routeTo(city,{x:0,y:0},start),null)
})

test('the Barmen start announces the same left turn with and without a route',()=>{
  const car=Object.freeze({...start}),dest=startOn(city,143522936)
  const turn=approach(city,car),plan=routeTo(city,car,dest)
  assert.equal(turn.name,'Wuppermannstraße')
  assert.equal(turn.side,'links')
  assert.equal(Math.round(turn.distance),32)
  assert.equal(Math.round(plan.total),222)
  assert.equal(guidance(plan,car).message,'Links in 32 m')
  assert.equal(guidance(plan,{...car,yaw:car.yaw+Math.PI}).message,'Umdrehen')
  assert.equal(guidance(plan,{...car,x:car.x+100}).off,true)
  assert.equal(guidance(plan,dest).arrived,true)
})

test('two-point atlas links use the same nodes and turn right into Alfredstraße',()=>{
  const query=new URLSearchParams('from=241095951&way=34073651')
  const {start,dest,invalid}=firstPose(city,query)
  assert.equal(invalid,false)
  const plan=routeTo(city,start,dest)
  assert.deepEqual(plan.points,resolve(net,query).ids.map(id=>xy(net,id)))
  assert.equal(Math.round(plan.total),34)
  assert.equal(guidance(plan,start).message,'Rechts in 26 m')
  const [x,y]=plan.points.at(-2)
  assert.ok(!guidance(plan,{x,y,yaw:start.yaw}).arrived)
  assert.ok(guidance(plan,dest).arrived)
  assert.equal(approach(city,start).name,'Alfredstraße')
  assert.equal(approach(city,start).side,'rechts')
})

test('invalid links fall back safely and a blocked Schrubburg midpoint moves to a free spot',()=>{
  const open=q=>firstPose(city,new URLSearchParams(q))
  assert.deepEqual(open(''),{start,dest:null,invalid:false})
  assert.deepEqual(open('way=241095951'),{start:startOn(city,241095951),dest:null,invalid:false})
  for(const q of ['way=invalid','way=36334855','way=34073651&from=-1']){
    assert.deepEqual(open(q),{start,dest:null,invalid:true})
  }
  const bad=open('from=241095951&way=0')
  assert.ok(bad.invalid&&!bad.dest&&bad.start.road.way===241095951)
  const pose=open('from=31313780&way=34073651').start
  const road=city.ways.get(31313780).find(r=>r.from===16959)
  assert.equal(blocked(city,...road.a,road.yaw),true)
  assert.equal(pose.road.way,road.way)
  assert.equal(blocked(city,pose.x,pose.y,pose.yaw),false)
  assert.ok(distance(pose,{x:road.a[0],y:road.a[1]})<3)
})

test('drive links reproduce the exact road, heading, target and weather on this snapshot',()=>{
  const dest=startOn(city,35111852)
  for(const a of [start,startOn(city,241095951),startOn(city,start.road.way,point(start),start.yaw+Math.PI)]){
    for(const b of [dest,null]){
      const link=scenario(a,b,2)
      assert.deepEqual(readScenario(city,link),{start:a,dest:b,weather:'2',invalid:false})
    }
  }
  const valid=scenario(start,dest,3)
  for(const bad of [valid.replace('wetter=3','wetter=-2'),valid.replace(String(start.x),'Infinity'),
    valid.replace(String(start.y),'15'),valid.replace('ziel=','ziel=0,'),valid.replace('start=','start=9')]){
    assert.deepEqual(readScenario(city,bad),{start,dest:null,weather:'3',invalid:true})
  }
})

test('partial and zero-length trips on the same segment do not detour via endpoints',()=>{
  const a=startOn(city,143522936,[14600,14105],Math.PI)
  const b=startOn(city,143522936,[14586,14103],Math.PI)
  const plan=routeTo(city,a,b)
  assert.equal(plan.legs.length,1)
  assert.ok(Math.abs(plan.total-distance(a,b))<1e-6)
  assert.equal(guidance(plan,a).message,'Geradeaus')
  const stationary=routeTo(city,a,a)
  assert.equal(stationary.total,0)
  assert.equal(guidance(stationary,a).arrived,true)
})

test('Hipkendahl follows real segments throughout and disconnected destinations stay disconnected',()=>{
  const plan=routeTo(city,start,startOn(city,35111852))
  assert.equal(Math.round(plan.total),8590)
  let metres=0
  for(const {a,b,s,d} of plan.legs){
    assert.equal(s,metres)
    assert.ok(d>0)
    const roads=city.near(...a,.01).roads
    assert.ok(roads.some(r=>project(a,r.a,r.b).distance<1e-6&&project(b,r.a,r.b).distance<1e-6))
    metres+=d
  }
  assert.equal(metres,plan.total)
  assert.equal(routeTo(city,start,startOn(city,42557249)),null)
  const upper=startOn(city,25616398),lower=startOn(city,25616392)
  assert.equal(Math.round(routeTo(city,upper,lower).total),310)
})
