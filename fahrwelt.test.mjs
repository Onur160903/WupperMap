import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {vehicleBuffer} from './motorsport.mjs'
import {pose,autoRun} from './trial.mjs'
import {run,street,orbit} from './fahrwelt-core.mjs'
const read=f=>readFileSync(new URL(f,import.meta.url))
const data=JSON.parse(read('data.json'))

test('each side street shares a mapped node with the main route, on the indicated side',()=>{
  const {packs}=JSON.parse(read('city/manifest.json'))
  const {roads,nodes}=JSON.parse(gunzipSync(Buffer.concat(packs.net.map(f=>read('city/'+f)))))
  const main=new Set(roads.filter(r=>data.ways.includes(r[2])).flatMap(r=>r[4]))
  const {route,junctions}=street(data.route)
  assert.equal(new Set(junctions.map(j=>j.station)).size,7)
  const point=i=>[nodes[2*i]/10+360000-data.origin[0],nodes[2*i+1]/10+5668000-data.origin[1]]
  for(const {way,name,station,side} of junctions){
    const road=roads.find(r=>r[2]===way)
    assert.equal(name,road[0])
    const ids=road[4],i=ids.findIndex(n=>main.has(n))
    assert.ok(i>=0)
    const [x,y]=point(ids[i]),[u,v]=point(ids[i+1]??ids[i-1])
    const j=route.findIndex(p=>p[3]===station),p=route[j],q=route[j+1]
    assert.ok(Math.hypot(x-p[0],y-p[1])<.08)
    assert.equal(side,Math.sign((q[1]-p[1])*(u-x)-(q[0]-p[0])*(v-y)))
  }
})

test('the first bad step is independent of render speed and isolated to the right front',()=>{
  const track=street(data.route,true)
  for(const hz of [6,30,60,144]){
    const {sim,move}=run(track,false)
    let stop
    while(!sim.done&&!stop)stop=move(1/hz,{auto:true})
    assert.equal(stop.s,70.3424)
    assert.equal(stop.time,5.2667)
    assert.deepEqual(stop.wheels,['VR'])
    assert.deepEqual(sim.hits.map(p=>p.code),[null,'MISS',null,null])
    const car=pose(data.route,sim.car)
    const {project}=orbit(car,300,330,{pitch:1.33,range:9.5,angle:0,x:0,y:0,z:0})
    const marks=track.contact(sim.car,car,null,true).map(p=>project([p.x,p.y,p.reference+1.55]))
    for(const a of marks)for(const b of marks)if(a!==b)assert.ok(Math.hypot(a[0]-b[0],a[1]-b[1])>32)
    while(!sim.done)move(1/hz,{auto:true})
    assert.equal(sim.events.length,1)
  }
  for(const wet of [false,true])assert.deepEqual(autoRun(street(data.route),wet).events,[])
})

test('braking cannot move wheel centres or lift a tyre off level ground',()=>{
  const buffer=vehicleBuffer()
  for(const steer of [-1,0,1])for(const brake of [false,true]){
    const {bytes,count}=buffer({x:0,y:0,z:0,v:15,grade:0,steer,yaw:0,brake,s:0})
    assert.equal(bytes.length,16*(count+2))
    const hubs=Array.from({length:4},()=>[])
    const v=new Float32Array(bytes.buffer)
    for(let i=0;i<count*4;i+=4)if(bytes[4*i+15]===222){
      hubs[(v[i]>0?1:0)+(v[i+1]<0?2:0)].push([v[i],v[i+1],v[i+2]])
    }
    for(const [index,points] of hubs.entries()){
      assert.ok(points.length>200)
      const centre=k=>(Math.min(...points.map(p=>p[k]))+Math.max(...points.map(p=>p[k])))/2
      assert.ok(Math.abs(centre(0)-(index%2?.8:-.8))<.01)
      assert.ok(Math.abs(centre(1)-(index<2?1.32:-1.32))<.01)
      assert.ok(Math.abs(Math.min(...points.map(p=>p[2]))-.84)<1e-5)
    }
  }
})
