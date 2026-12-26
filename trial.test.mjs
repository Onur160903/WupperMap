import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {course,autoRun,simulate,pose,recording,openRecording,interpolate,timeLabel} from './trial.mjs'
import {vehicleBuffer,circuit} from './motorsport.mjs'
import {geo} from './draft.mjs'
import {alternatives,evaluate} from './variants.mjs'

const source=JSON.parse(readFileSync('data.json'))
const straight=Array.from({length:41},(_,i)=>[0,i*5,150,i*5])
const track=course(straight)
const dry=autoRun(course(source.route))
const gap=course(source.route,6,true)
const problem=autoRun(gap)
const saved=recording(problem,source,'Westkotter Straße','Abend',true)

test('reference passes all 11 gates and no wheel loses contact on ordinary laps',()=>{
  assert.equal(dry.splits.length,11)
  assert.equal(dry.car.s,source.route.at(-1)[3])
  assert.deepEqual(dry.events,[])
  const rain=autoRun(course(source.route),true)
  assert.ok(rain.car.t>dry.car.t)
  assert.deepEqual(rain.events,[])
  assert.equal(rain.report().finished,true)
})

test('the optional right-side gap catches front and rear wheels at distinct stations',()=>{
  assert.equal(problem.events.length,1)
  const {wheels,s,endS,measurements,code}=problem.events[0]
  assert.deepEqual(wheels,['VR','HR'])
  assert.equal(code,'MISS')
  assert.equal(measurements[1].hit,null)
  assert.ok(measurements[3].hit>0)
  assert.ok(s<gap.missing[0]&&Math.abs(gap.missing[0]-s-1.32)<.28)
  assert.ok(endS>gap.missing[1]&&Math.abs(endS-gap.missing[1]-1.32)<.28)
  assert.ok(saved.faultSeconds>0)
  assert.equal(problem.car.t,dry.car.t)
})

test('fixed simulation ticks reproduce the same ride at 30, 60 and 120 fps',()=>{
  const results=[30,60,120].map(rate=>{
    const sim=simulate(track)
    for(let i=0;i<5*rate;i++)sim.advance(1/rate,{gas:true,steer:i<rate?1:0})
    return sim.report()
  })
  assert.deepEqual(results[0],results[1])
  assert.deepEqual(results[0],results[2])
  assert.equal(timeLabel(59.999),'1:00,00')
})

test('steering, releasing, braking and user marks are independent of wheel events',()=>{
  const sim=simulate(track)
  for(let n=0;n<12;n++)sim.advance(.25,{gas:true,steer:1})
  assert.ok(pose(straight,sim.car).x>2)
  assert.equal(sim.events[0].code,'OUT')
  assert.deepEqual(sim.events[0].wheels,['VR','HR'])
  sim.mark()
  for(let n=0;n<10;n++)sim.advance(.25,{gas:true})
  assert.ok(Math.abs(sim.car.offset)<.2)
  for(let n=0;n<12;n++)sim.advance(.25,{brake:true})
  assert.equal(sim.car.v,0)
  assert.equal(sim.events[1].code,'MARK')
  assert.throws(()=>sim.advance(NaN))
  assert.throws(()=>course(straight,1))
})

test('edge wheels outside the longitudinal track extent have no reference',()=>{
  const start=track.contact(simulate(track).car)
  assert.equal(start[0].hit,150)
  assert.equal(start[2].hit,null)
  assert.equal(start[2].reference,null)
  assert.equal(start[2].code,null)
})

test('a saved recording scrubs on the same road only and cannot resume driving',()=>{
  const data={...source,course:gap}
  const parsed=openRecording(JSON.parse(JSON.stringify(saved)),data,false)
  assert.equal(parsed.done,true)
  assert.equal(parsed.advance,undefined)
  const s=interpolate(parsed.samples,5).s
  assert.ok(Math.abs(interpolate(parsed.samples,s,true).t-5)<.001)
  assert.throws(()=>openRecording(saved,data,true))
  assert.throws(()=>openRecording(saved,{...source,course:course(source.route)},false))
  for(const change of [r=>r.samples[1][0]=-3,r=>r.samples[1][2]=Infinity,r=>r.samples[1][3]=50,
    r=>r.route[5][0]++,r=>r.origin[1]++,r=>r.events[0].code='unknown',r=>r.events[0].wheels.push('bad'),
    r=>r.splits[2].s=0,r=>r.samples.pop()]){
    const bad=structuredClone(saved)
    change(bad)
    assert.throws(()=>openRecording(bad,data,false))
  }
})

test('a paused partial recording includes the last fraction of a tenth',()=>{
  const sim=simulate(track)
  sim.advance(.187,{gas:true})
  const data={course:track,origin:[360000,5668000],route:straight}
  const run=recording(sim,data,'Local','Abend',false)
  assert.equal(run.samples.at(-1)[0],run.elapsed)
  assert.equal(openRecording(run,data,false).report().finished,false)
})

test('mesh generation is finite and road paint never changes the collision layer',()=>{
  let count=0
  const geometry=JSON.stringify(gap.triangles)
  circuit(gap,(a,b,c,material)=>{
    assert.ok([...a,...b,...c].every(Number.isFinite),material)
    count++
  },[])
  assert.ok(count>1000)
  assert.equal(JSON.stringify(gap.triangles),geometry)
  const car=problem.car
  const result=vehicleBuffer()({...car,...pose(gap.route,car)})
  assert.equal(result.count%3,0)
  assert.equal(result.bytes.length,(result.count+2)*16)
  const vertices=new Float32Array(result.bytes.buffer,0,result.count*4)
  assert.ok(vertices.every((v,i)=>i%4===3||Number.isFinite(v)))
})

test('variant geometry is reversible, with different corner and width alternatives',()=>{
  const draft={name:'Test',width:6,points:[[12000,12000,0],[12000,12040,0],[12040,12040,0]]}
  const copy=structuredClone(draft)
  const options=alternatives(draft,1)
  assert.equal(options.length,6)
  assert.ok(options.some(q=>q.draft.width===4))
  const net={ground:new Int16Array(1200000).fill(1500)}
  for(const v of options){
    assert.deepEqual(v.draft.points[0],draft.points[0])
    assert.deepEqual(v.draft.points.at(-1),draft.points.at(-1))
    assert.ok(evaluate(net,v).completed)
  }
  assert.deepEqual(draft,copy)
  assert.equal(alternatives(draft,0).length,4)
})

test('offline drive checker fails on contact loss and invalid inputs, accepts GeoJSON',()=>{
  const cli=(...args)=>spawnSync(process.execPath,['drive-check.mjs',...args],{encoding:'utf8',maxBuffer:4000000})
  assert.equal(cli().status,0)
  const broken=cli('--gap','--wet')
  assert.equal(broken.status,1)
  assert.deepEqual(JSON.parse(broken.stdout).events[0].wheels,['VR','HR'])
  assert.equal(cli('--part','2').status,2)
  assert.equal(cli('--way','missing').status,2)
  const folder=mkdtempSync(join(tmpdir(),'wupper-drive-'))
  try{
    const path=join(folder,'road.geojson')
    writeFileSync(path,JSON.stringify(geo({name:'Test',width:6,points:[[12000,12000,0],[12000,12100,0]]})))
    const result=cli('--draft',path)
    assert.equal(result.status,0,result.stderr)
    assert.equal(JSON.parse(result.stdout).name,'Test')
  }finally{rmSync(folder,{recursive:true,force:true})}
})
