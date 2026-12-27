import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {decode,road,xy,length,elevation} from './network.mjs'
import {createCity} from './freifahrt-stadt.mjs'

const meta=JSON.parse(readFileSync('city/manifest.json'))
const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(name=>readFileSync('city/'+name)))))
const net={...load('net'),ground:decode(load('ground')),blocks:load('blocks')}
const world=createCity(net)
const mid=({a,b})=>[(a[0]+b[0])/2,(a[1]+b[1])/2]

test('all drivable OSM ways retain their length and order, including short links',()=>{
  const ways=net.roads.filter(road)
  assert.equal(world.ways.size,ways.length)
  assert.equal(world.stats.ways,17603)
  assert.equal(world.stats.names,2038)
  assert.equal(world.stats.segments,77336)
  assert.equal(world.stats.buildings,meta.buildings)
  let total=0
  for(const w of ways){
    const segments=world.ways.get(w[2]),d=length(net,w[4])
    total+=d
    assert.ok(Math.abs(segments.reduce((n,s)=>n+s.length,0)-d)<1e-8)
    assert.deepEqual(segments[0].a,xy(net,w[4][0]))
    assert.deepEqual(segments.at(-1).b,xy(net,w[4].at(-1)))
    assert.ok(segments.every((s,i)=>s.length>0&&(!i||s.a.every((v,k)=>v===segments[i-1].b[k]))))
  }
  assert.ok(Math.abs(world.stats.metres-total)<1e-5)
})

test('Westkotter Straße has a connected, open turn into Alfredstraße',()=>{
  const west=world.ways.get(241095951)
  const node=20808,point=xy(net,node)
  assert.ok(west.some(s=>s.to===node))
  const here=world.near(...point,0)
  const side=here.roads.find(s=>s.name==='Alfredstraße'&&(s.from===node||s.to===node))
  assert.ok(side)
  assert.ok(world.locate(...point).onRoad)
  assert.equal(world.locate(...mid(side)).road.name,'Alfredstraße')
  assert.equal(world.near(...point,6).rails.length,0)
  const s=west[0],[x,y]=mid(s),yaw=s.yaw
  const at=d=>world.locate(x+d*Math.cos(yaw),y-d*Math.sin(yaw))
  assert.equal(at(3.9).onRoad,true)
  assert.equal(at(4.1).onRoad,false)
  assert.ok(Math.abs(at(4.1).distance-4.1)<1e-8)
  assert.equal(at(0).road,s)
  assert.equal(world.near(x,y,6).rails.filter(r=>r.segment===s.id).length,2)
})

test('city queries preserve packed footprints, land layers and the DGM at map edges',()=>{
  for(let id=0;id<net.blocks.length;id+=157){
    const [height,...points]=net.blocks[id]
    const found=world.near(points[0],points[1],50).buildings.filter(h=>h.id===id)
    assert.equal(found.length,1)
    assert.equal(found[0].height,height)
    assert.deepEqual(found[0].ring.flat(),points)
  }
  for(const key of ['parks','water','rail','river']){
    const polygon=net[key][0]
    assert.equal(world.land(polygon[0],polygon[1],100)[key].filter(p=>p===polygon).length,1)
  }
  for(const p of [[10,10],[23989,19989],[14730.2,14339.4]]){
    assert.equal(world.inside(...p),true)
    assert.equal(world.ground(...p),elevation(net.ground,...p))
  }
  for(const p of [[-500,-500],[23990,19990],[24200,20200]]){
    assert.equal(world.inside(...p),false)
    assert.ok(Number.isFinite(world.ground(...p)))
    assert.equal(world.locate(...p),null)
  }
  assert.throws(()=>world.near(0,0,Infinity),RangeError)
})

// Independently check the entire 8 cm rail envelope. Every point on a rail
// lies within 40 cm of a probe, so test the probes at 48 cm clearance.
function gap(x,y,a,b){
  const dx=b[0]-a[0],dy=b[1]-a[1],span=Math.hypot(dx,dy)
  const d=span&&((x-a[0])*dx+(y-a[1])*dy)/span
  if(d<=0)return Math.hypot(x-a[0],y-a[1])
  if(d>=span)return Math.hypot(x-b[0],y-b[1])
  return Math.abs(dx*(y-a[1])-dy*(x-a[0]))/span
}
test('synthetic rails clear every road, junction and building in the full city pack',()=>{
  const seen=new Set(),degree=new Map()
  for(const parts of world.ways.values())for(const s of parts){
    for(const node of [s.from,s.to])degree.set(node,1+(degree.get(node)||0))
  }
  for(let u=0;u<=24000;u+=600)for(let v=0;v<=20000;v+=600){
    const {rails}=world.near(u,v,300)
    assert.equal(new Set(rails).size,rails.length)
    for(const rail of rails){
      if(seen.has(rail.id))continue
      seen.add(rail.id)
      const {a,b}=rail,n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.8)
      assert.ok(world.ways.get(rail.way).some(s=>s.id===rail.segment))
      for(let i=0;i<=n;i++){
        const x=a[0]+(b[0]-a[0])*i/n,y=a[1]+(b[1]-a[1])*i/n
        const box=world.near(x,y,.48)
        for(const s of box.roads)assert.ok(gap(x,y,s.a,s.b)>s.width/2+.48)
        for(const {ring} of box.buildings){
          let crossings=0
          for(let k=0;k<ring.length;k++){
            const p=ring[k],q=ring[(k+1)%ring.length]
            assert.ok(gap(x,y,p,q)>.48)
            if((p[1]>y)!==(q[1]>y)&&p[0]+(q[0]-p[0])*(y-p[1])/(q[1]-p[1])>x)crossings++
          }
          assert.equal(crossings%2,0)
        }
      }
      const radius=Math.hypot(b[0]-a[0],b[1]-a[1])/2+10
      for(const s of world.near(...mid(rail),radius).roads){
        if(degree.get(s.from)>2)assert.ok(gap(...s.a,a,b)>=10)
        if(degree.get(s.to)>2)assert.ok(gap(...s.b,a,b)>=10)
      }
    }
  }
  assert.equal(seen.size,world.stats.rails)
  assert.equal(seen.size,7036)
})
