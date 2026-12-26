import {test} from 'node:test'
import assert from 'node:assert/strict'
import {credit,inspectRoute} from './draft.mjs'
import {intersect} from './surface.mjs'
import {roadBuffers,roadGLB,roadOffset} from './road-glb.mjs'
import {readRoadGLB} from './road-webgl.mjs'
import {readFileSync} from 'node:fs'

const ramp=inspectRoute([[24,60,150,0],[24,70,152,10]],6)

test('downloadable Westkotter road supports all 1,056 original probes within 1 mm',()=>{
  const file=readFileSync(new URL('./westkotter.glb',import.meta.url))
  const {positions:p,indices,meta}=readRoadGLB(Uint8Array.from(file).buffer)
  const faces=[]
  const vertex=i=>[p[3*i],-p[3*i+2],p[3*i+1]]
  for(let i=0;i<indices.length;i+=3)faces.push(Array.from(indices.subarray(i,i+3),vertex))
  assert.equal(faces.length,702)
  assert.equal(meta.plan.stations.length,352)
  for(const row of meta.plan.stations)for(const key of ['left','center','right']){
    const [x,y,z]=row[key]
    let best=-Infinity
    for(const face of faces){
      const height=intersect(x,-z,face,0)
      if(height!==null)best=Math.max(best,height)
    }
    assert.ok(Math.abs(best-y)<.001,key+' at '+row.s+' m')
  }
})

test('standalone WebGL reader restores every attribute and rejects broken or foreign layouts',()=>{
  const glb=roadGLB(ramp),road=readRoadGLB(glb.buffer),raw=roadBuffers(ramp)
  for(const field of ['positions','normals','uv','indices'])assert.deepEqual(road[field],raw[field])
  assert.deepEqual(road.meta.plan,ramp.plan)
  assert.throws(()=>readRoadGLB(glb.buffer.slice(0,-4)))
  const invalid=glb.slice()
  new DataView(invalid.buffer).setUint32(glb.length-4,4,true)
  assert.throws(()=>readRoadGLB(invalid.buffer))
  const other=glb.slice()
  other[0]=0
  assert.throws(()=>readRoadGLB(other.buffer))
  const badPoint=glb.slice(),view=new DataView(badPoint.buffer)
  view.setFloat32(view.getUint32(12,true)+28,Infinity,true)
  assert.throws(()=>readRoadGLB(badPoint.buffer))
})

test('GLB v2 stores a self-contained indexed road and UTF-8 test plan',()=>{
  const name='Brücke · Straße'
  const bytes=roadGLB(ramp,name)
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const word=i=>view.getUint32(i,true)
  assert.deepEqual([word(0),word(4),word(8),word(16)],[0x46546c67,2,bytes.length,0x4e4f534a])
  const end=20+word(12)
  assert.equal(end%4,0)
  assert.equal(word(end+4),0x004e4942)
  assert.equal(end+8+word(end),bytes.length)
  const doc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.slice(20,end)))
  assert.equal(doc.asset.version,'2.0')
  assert.deepEqual(doc.buffers,[{byteLength:word(end)}])
  const node=doc.nodes[doc.scenes[doc.scene].nodes[0]]
  assert.equal(node.name,name)
  const meta=node.extras.wuppermap
  assert.equal(meta.schema,'wuppermap/road/1')
  assert.equal(meta.horizontalCRS,'EPSG:25832')
  assert.equal(meta.credit,credit)
  assert.deepEqual(meta.plan,ramp.plan)
  assert.deepEqual(meta.issues,ramp.issues)
  const {attributes,indices}=doc.meshes[node.mesh].primitives[0]
  const raw=roadBuffers(ramp)
  assert.deepEqual(meta.endPadding,raw.endPadding)
  for(const [id,array] of [[attributes.POSITION,raw.positions],[attributes.NORMAL,raw.normals],
    [attributes.TEXCOORD_0,raw.uv],[indices,raw.indices]]){
    const acc=doc.accessors[id],part=doc.bufferViews[acc.bufferView]
    assert.equal(part.byteLength,array.byteLength)
    assert.equal(acc.count,id===indices?6:4)
    assert.equal(acc.componentType,id===indices?5125:5126)
    const start=end+8+part.byteOffset
    array.forEach((v,i)=>assert.equal(id===indices?word(start+i*4):view.getFloat32(start+i*4,true),v))
  }
})

test('triangle winding, slope normals and UVs follow the local X east, Y up, Z south frame',()=>{
  const {positions,normals,uv,indices}=roadBuffers(ramp,{padEnds:false})
  assert.deepEqual([...positions],[-3,0,0,3,0,0,-3,2,-10,3,2,-10])
  assert.deepEqual([...indices],[0,1,2,1,3,2])
  assert.deepEqual([...uv],[0,0,1,0,0,2,1,2])
  for(let i=0;i<normals.length;i+=3){
    const [x,y,z]=normals.slice(i,i+3)
    assert.ok(y>0&&Math.abs(2*y-10*z)<1e-6&&Math.abs(Math.hypot(x,y,z)-1)<1e-6)
  }
  assert.deepEqual(roadOffset(ramp.plan,[360000,5668000,100]),[24,50,-60])
  assert.throws(()=>roadOffset(ramp.plan,[0,NaN,0]))
})

test('unpadded neighbours meet at the same two seam vertices',()=>{
  const next=inspectRoute([[24,70,152,0],[24,80,154,10]],6)
  const offset=roadOffset(next.plan,ramp.plan.origin)
  const a=roadBuffers(ramp,{padEnds:false}),b=roadBuffers(next,{padEnds:false})
  assert.deepEqual(a.endPadding,[0,0])
  assert.deepEqual(a.positions.slice(-6),b.positions.slice(0,6).map((v,i)=>v+offset[i%3]))
})

function hits({positions:p,indices},[x,,z]){
  const at=i=>[p[3*i],-p[3*i+2],p[3*i+1]]
  for(let i=0;i<indices.length;i+=3){
    const tri=Array.from(indices.slice(i,i+3),at)
    if(intersect(x,-z,tri)!==null)return true
  }
  return false
}

test('open ends keep all six rounded plan probes on a diagonal float32 strip',()=>{
  const road=inspectRoute([[0,0,10,0],[11,10,11,Math.hypot(11,10)]],6)
  const points=road.plan.stations.flatMap(r=>[r.left,r.center,r.right])
  const exact=roadBuffers(road,{padEnds:false}),padded=roadBuffers(road)
  assert.ok(points.some(p=>!hits(exact,p)))
  assert.ok(points.every(p=>hits(padded,p)))
  assert.ok(padded.endPadding.every(v=>v>0&&v<.001))
})

test('a folded bend cannot be exported as a drivable road',()=>{
  const bend=inspectRoute([[0,0,0,0],[0,1,0,1],[1,1,0,2]],6)
  assert.ok(bend.issues.some(i=>i.code==='FOLD'))
  assert.throws(()=>roadGLB(bend),/gefaltet/)
})
