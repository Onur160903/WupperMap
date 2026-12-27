import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {decode} from './network.mjs'
import {createCity} from './freifahrt-stadt.mjs'
import {cityStream,freeTile,freeVehicle} from './freifahrt-szene.mjs'
import {createCar} from './freifahrt-physik.mjs'
import {vehicleBuffer} from './motorsport.mjs'

const meta=JSON.parse(readFileSync('city/manifest.json'))
const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(name=>readFileSync('city/'+name)))))
const world=createCity({...load('net'),ground:decode(load('ground')),blocks:load('blocks')})
const west=world.ways.get(241095951)[0]
const cell=x=>Math.floor((x+50)/100)

// Inspect the actual packed XYZ/RGBA buffer passed to WebGL. Allow two
// millimetres for float32 precision at the eastern edge of the city.
function vertices({bytes,count},filter=()=>true){
  const data=new Float32Array(bytes.buffer,bytes.byteOffset,count*4)
  const out=[]
  for(let i=0;i<count;i++){
    const tag=bytes[i*16+15]
    if(filter(tag))out.push([data[i*4],data[i*4+1],data[i*4+2]])
  }
  return out
}
const near=(x,y)=>Math.abs(x-y)<.002
const includes=(vertices,x,y,z)=>vertices.some(([u,v,w])=>near(x,u)&&near(y,v)&&near(z,w))

test('Westkotter Straße uses the collision footprints, both beam faces and the measured slope',()=>{
  const mesh=freeTile(world,...west.a.map(cell))
  assert.equal(mesh.count%3,0)
  assert.ok(mesh.bytes.length>mesh.count*16)
  const all=vertices(mesh)
  assert.ok(all.every(p=>p.every(Number.isFinite)))
  const area=world.near(...west.a,50)
  const barriers=area.rails.filter(r=>r.segment===west.id)
  assert.equal(barriers.length,2)
  for(const {a,b} of barriers)for(const p of [a,b])for(const side of [-.08,.08]){
    const x=p[0]+Math.cos(west.yaw)*side,y=p[1]-Math.sin(west.yaw)*side
    assert.ok(includes(all,x,y,world.ground(x,y)+.84+.78))
  }
  const house=area.buildings.find(b=>b.id===24531)
  const top=Math.max(...house.ring.map(p=>world.ground(...p)))+.84+house.height
  for(const [x,y] of house.ring)assert.ok(all.some(([u,v])=>near(x,u)&&near(y,v)))
  assert.ok(all.some(p=>near(p[2],top)))
  assert.ok(vertices(mesh,tag=>tag>=96&&tag<=107).length>0)
  const road=vertices(mesh,tag=>tag===84)
  for(const [x,y,z] of road)assert.ok(near(z,world.ground(x,y)+.84))
  for(const side of [-1,1]){
    const x=west.a[0]+Math.cos(west.yaw)*side*west.width/2
    const y=west.a[1]-Math.sin(west.yaw)*side*west.width/2
    assert.ok(includes(road,x,y,world.ground(x,y)+.84))
  }
})

test('all four tyres follow the Westkotter cross slope without shifting the collision footprint',()=>{
  const [x,y]=west.a.map((v,i)=>(v+west.b[i])/2)
  const car=createCar(x,y,west.yaw,world)
  const base=vertices(vehicleBuffer()(car)),body=freeVehicle(world)(car)
  const planar=([x,y])=>[x,y]
  assert.deepEqual(vertices(body).map(planar),base.map(planar))
  const s=Math.sin(car.yaw),c=Math.cos(car.yaw),gaps=[Infinity,Infinity,Infinity,Infinity]
  for(const [u,v,w] of vertices(body,tag=>tag===222)){
    const front=s*(u-x)+c*(v-y)>0,right=c*(u-x)-s*(v-y)>0
    const index=(front?2:0)+(right?1:0)
    gaps[index]=Math.min(gaps[index],w-world.ground(u,v)-.84)
  }
  assert.ok(gaps.every(h=>Math.abs(h)<.01))
})

test('turning the camera brings nearby buildings back, distant tiles stay hidden',()=>{
  const mesh=freeTile(world,...west.a.map(cell))
  const [x,y]=west.a,view={eye:[x,y+145,world.ground(x,y)+3],forward:[0,1,0],
    up:[0,0,1],right:[1,0,0],lens:[1,1]}
  assert.equal(mesh.visible(view),false)
  view.forward=[0,-1,0]
  assert.equal(mesh.visible(view),true)
  view.eye[1]+=1000
  assert.equal(mesh.visible(view),false)
})

test('a 653 m segment keeps continuous asphalt across all tile boundaries, with both round caps',()=>{
  const road=world.ways.get(106253673).find(r=>r.length>650)
  const [x,y]=road.a,dx=Math.sin(road.yaw),dy=Math.cos(road.yaw),r=road.width/2
  const steps=Math.ceil(road.length/32)
  const tiles=new Set()
  for(let j=0;j<steps;j++){
    const s=road.length*(j+.5)/steps
    tiles.add(cell(x+dx*s)+10000*cell(y+dy*s))
  }
  assert.ok(tiles.size>5)
  const asphalt=[...tiles].flatMap(k=>vertices(freeTile(world,k%10000,Math.floor(k/10000)),tag=>tag===84))
  for(const d of [-r,road.length+r]){
    const u=x+dx*d,v=y+dy*d
    assert.ok(includes(asphalt,u,v,world.ground(u,v)+.84))
  }
  // Follow both road edges and the centre, counting the intervals covered
  // by triangles, not just vertices at the endpoints of the long way.
  for(const side of [-r,0,r]){
    const intervals=[]
    for(let i=0;i<asphalt.length;i+=3){
      const axis=asphalt.slice(i,i+3)
        .filter(([u,v])=>near((u-x)*dy-(v-y)*dx,side))
        .map(([u,v])=>(u-x)*dx+(v-y)*dy)
      if(axis.length>=2)intervals.push([Math.min(...axis),Math.max(...axis)])
    }
    let end=0
    for(const [a,b] of intervals.sort((p,q)=>p[0]-q[0]))if(a<=end+.002)end=Math.max(end,b)
    assert.ok(end>=road.length-.002)
  }
})

test('the city stream reuses buffers and releases every evicted tile once, including after a jump',()=>{
  const stream=cityStream(world,true),active=new Set()
  const upload=mesh=>{
    const part={mesh,dispose(){assert.equal(active.delete(part),true)}}
    active.add(part)
    return part
  }
  const [x,y]=west.a
  const initial=stream({x,y},upload)
  assert.equal(initial.length,25)
  assert.equal(stream({x:x+.01,y,yaw:3},upload),initial)
  const next=stream({x:x+100,y},upload)
  assert.equal(initial.filter(part=>active.has(part)).length,20)
  assert.equal(active.size,25)
  const distant=stream({x:x-5000,y:y-2000},upload)
  assert.equal(active.size,25)
  assert.ok(distant.every(p=>active.has(p)))
  assert.ok(next.every(p=>!active.has(p)))
  const returned=stream({x,y},upload)
  assert.deepEqual(returned[12].mesh.bytes,initial[12].mesh.bytes)
  for(const part of returned)part.dispose()
  assert.equal(active.size,0)
})
