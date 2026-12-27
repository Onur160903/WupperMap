import {test} from 'node:test'
import assert from 'node:assert/strict'
import {vehicleBuffer} from './motorsport.mjs'
import {corners} from './freifahrt-physik.mjs'

const car={x:0,y:0,z:-.84,v:0,grade:0,steer:0,s:0,pitch:0,roll:0,yaw:0,gear:1,rpm:850}
const wheels=()=>[0,1,2,3].map(()=>({spin:0,slip:0,contact:true}))
const renderer=()=>vehicleBuffer({detail:true})

test('the detailed body, mirrors, diffuser and rolling wheels stay inside the flat collision envelope',()=>{
  const draw=renderer()
  const [[xmin,ymax],[xmax],[,ymin]]=corners(car)
  for(const steer of [-1,0,1])for(const cockpit of [false,true]){
    const {bytes,count}=draw({...car,steer,v:37,s:7.43},cockpit)
    const p=new Float32Array(bytes.buffer)
    const low=Array(4).fill(Infinity)
    for(let i=0;i<4*count;i+=4){
      const x=p[i],y=p[i+1],z=p[i+2]
      assert.ok(x>=xmin&&x<=xmax&&y>=ymin&&y<=ymax&&Number.isFinite(z))
      if(bytes[4*i+15]!==222)continue
      const k=(y>0?0:2)+(x<0?0:1)
      low[k]=Math.min(low[k],z)
    }
    for(const z of low)assert.ok(z>=-.00001&&z<.002)
  }
})

test('only clear coat and glazing have smooth normals, transformed with the car, including after camera changes',()=>{
  const draw=renderer()
  for(const cockpit of [false,true,false]){
    const a=draw(car,cockpit),normals=a.normals.slice(),tags=new Set()
    const b=draw({...car,yaw:Math.PI/2},cockpit)
    assert.equal(a.bytes.buffer,b.bytes.buffer)
    assert.equal(a.normals.buffer,b.normals.buffer)
    assert.equal(a.normals.length,3*a.count)
    assert.equal(a.bytes.length,16*(a.count+2))
    assert.ok(a.bytes.length<1.2e6)
    for(let i=0;i<b.count;i++){
      const tag=b.bytes[i*16+15],j=3*i
      tags.add(tag)
      const x=normals[j],y=normals[j+1],z=normals[j+2]
      const expected=tag===224||tag===225?1:0
      assert.ok(Math.abs(Math.hypot(x,y,z)-expected)<1e-5)
      assert.ok(Math.abs(b.normals[j]-y)<1e-5&&Math.abs(b.normals[j+1]+x)<1e-5)
    }
    for(const tag of [222,223,224,225,226,227,255])assert.ok(tags.has(tag))
    assert.equal(tags.has(228),cockpit)
    assert.equal(tags.has(229),cockpit)
  }
})

test('rear camera spans a single planar mirror with four distinct, correctly oriented UV corners',()=>{
  const {bytes,count}=renderer()(car,true)
  const points=new Float32Array(bytes.buffer),corners=new Set()
  let total=0
  for(let i=0;i<count;i++){
    const j=i*16,k=i*4
    if(bytes[j+15]!==229)continue
    const x=points[k]+.032,z=points[k+2]-1.297
    assert.ok(Math.abs(points[k+1]-(.316-.277*x-.152*z))<1e-6)
    assert.equal(bytes[j+12],x>0?255:0)
    assert.equal(bytes[j+13],z>0?255:0)
    corners.add(bytes[j+12]*256+bytes[j+13])
    total++
  }
  assert.equal(corners.size,4)
  assert.equal(total,6)
})

test('individual wheel spin changes only the selected wheel, leaving brake calipers in place',()=>{
  const draw=renderer(),state=wheels()
  const start=draw({...car,wheels:state})
  const base=new Float32Array(start.bytes.buffer).slice()
  for(let k=0;k<4;k++){
    state[k].spin=1.2
    const {bytes,count}=draw({...car,wheels:state}),p=new Float32Array(bytes.buffer)
    let moved=0,brakes=0
    for(let j=0;j<count;j++){
      const i=4*j
      const same=p[i]===base[i]&&p[i+1]===base[i+1]&&p[i+2]===base[i+2]
      if(bytes[j*16+15]===222&&bytes[j*16+12]===0xde){
        assert.ok(same)
        brakes++
      }
      if(same)continue
      assert.equal(bytes[j*16+15],222)
      assert.equal((p[i+1]>0?0:2)+(p[i]<0?0:1),k)
      moved++
    }
    assert.ok(moved>1000&&brakes>0)
    state[k].spin=0
  }
})

test('brake lights, active spoiler and in-car indicators follow their own inputs',()=>{
  const draw=renderer()
  const lighting=state=>{
    const {bytes,count}=draw({...car,...state})
    const p=new Float32Array(bytes.buffer)
    const glow=[0,1].map(i=>bytes[(count+i)*16+12])
    let centre=-Infinity
    for(let i=0;i<count;i++){
      if(bytes[i*16+15]===255&&p[i*4+1]<-2.2&&Math.abs(p[i*4])<.22){
        centre=Math.max(centre,p[i*4+2])
      }
    }
    return {glow,centre}
  }
  const moving=lighting({}),braking=lighting({brake:true})
  assert.ok(braking.glow.every((g,i)=>g>moving.glow[i]))
  assert.ok(Math.abs(lighting({v:32}).centre-moving.centre-.113)<.001)
  const dashboard=change=>{
    const {bytes,count}=draw({...car,v:12,wheels:wheels(),...change},true)
    const colours=[]
    for(let i=0;i<count;i++)if(bytes[16*i+15]===228)colours.push(bytes[16*i+12],bytes[16*i+13])
    return colours
  }
  const normal=dashboard({})
  for(const change of [{gear:2},{gear:-1},{rpm:6900},{v:13},{wheels:[{spin:0,contact:false}]}]){
    assert.notDeepEqual(dashboard(change),normal)
  }
})
