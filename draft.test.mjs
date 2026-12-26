import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {gunzipSync} from 'node:zlib'
import {decode,model} from './network.mjs'
import {fromWay,geo,fromGeo,surroundings,inspectDraft,closest,obj} from './draft.mjs'
import {compareRuns,runPlan,samePlan,analyseRun} from './tracks.mjs'
import {probeObj,readMesh} from './mesh.mjs'
import {importLine} from './import.mjs'
import './city-tracks.mjs'

const read=path=>readFileSync('city/'+path)
const meta=JSON.parse(read('manifest.json'))
const load=key=>JSON.parse(gunzipSync(Buffer.concat(meta.packs[key].map(read))))
const net={...load('net'),meta,ground:decode(load('ground')),blocks:load('blocks')}
const city=surroundings(net)
const way=id=>fromWay(net,new URLSearchParams({way:id}))
const flat={ground:new Int16Array(1200000).fill(1500)}
const line={name:'Ramp',width:8,points:[[12000,12000,0],[12000,12150,15],[12000,12230,15]]}
const ramp=inspectDraft(flat,line)
const hole=plan=>runPlan(plan,({index,lane,roadY})=>index===5&&lane==='right'?null:roadY)

test('importing a saved Westkotter draft preserves all control points, width and offsets',()=>{
  const draft=way(241095951)
  draft.width=6.5
  draft.points[3][2]=-1.75
  const saved=JSON.parse(JSON.stringify(geo(draft)))
  assert.deepEqual(fromGeo(net,saved),draft)
  const n=importLine(net,saved)
  const a=inspectDraft(net,draft,city)
  const [data]=model(n,new URLSearchParams('way=-1&at=1186'))
  assert.equal(data.part,1)
  assert.equal(data.width,6.5)
  assert.equal(data.full,a.length)
  const first=a.route.find(p=>p[3]===data.offset)
  assert.equal(first[2],data.route[0][2])
  assert.equal(data.origin[0]+data.route[0][0],360000+first[0])
  assert.equal(data.origin[1]+data.route[0][1],5668000+first[1])
  for(const key of [{width:1},{offsets:[1,41]},{offsets:line.points.map(()=>NaN)}]){
    const bad=geo(line)
    Object.assign(bad.properties.wuppermap,key)
    assert.throws(()=>fromGeo(net,bad))
  }
})

test('plan and OBJ share a local origin, right-handed axes, upward faces, spacing and UVs',()=>{
  const {plan,route,run}=ramp
  assert.deepEqual(plan.origin,[372000,5680000,150])
  assert.deepEqual(plan.spawn,{s:0,position:[0,0,0],bearing:0})
  assert.deepEqual(plan.checkpoints.map(q=>q.s),[0,100,200,230])
  assert.deepEqual(plan.stations[1].left,[-.8,.5,-5])
  assert.deepEqual(plan.stations[1].right,[.8,.5,-5])
  assert.deepEqual(plan.stations.at(-1).center,[0,15,-230])
  const text=obj(ramp)
  assert.equal(text.match(/^vt /gm).length,route.length*2)
  assert.equal(text.match(/^v /gm).length,route.length*2)
  const faces=readMesh(text)
  assert.equal(faces.length,(route.length-1)*2)
  for(const [a,b,c] of faces){
    assert.ok((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])>0)
  }
  assert.deepEqual(probeObj(plan,text).hits,run.hits)
  assert.deepEqual(analyseRun(run),{checked:141,issues:[]})
})

test('three Wuppertal meshes survive independent OBJ reads, including the tight bend',()=>{
  let total=0
  for(const id of [717470328,241095951,240916399]){
    const a=inspectDraft(net,way(id),city)
    const actual=probeObj(a.plan,obj(a)),diff=compareRuns(a.run,actual)
    assert.equal(diff.ok,true)
    assert.equal(diff.resolved.length,0)
    total+=diff.checked
  }
  assert.equal(total,1788)
})

test('all city review links resolve to the original segment and station',()=>{
  const {flags,folds}=JSON.parse(read('tracks.json'))
  assert.equal(flags.filter(p=>!p.lanes.includes('center')).length,4)
  for(const p of [...flags,...folds]){
    const draft=fromWay(net,new URLSearchParams({way:p.way,segment:1}))
    const a=inspectDraft(net,draft,city)
    assert.ok(a.issues.some(f=>f.code===(p.code||'FOLD')&&f.lane===p.lane&&Math.abs(f.s-p.s)<.00001))
  }
})

test('the 40.9 m fold has different left, centre and right hits and responds to width',()=>{
  const draft=way(717470328)
  const a=inspectDraft(net,draft,city)
  assert.equal(a.issues.length,16)
  const fold=a.issues.find(p=>p.code==='FOLD')
  assert.equal(fold.s.toFixed(1),'40.9')
  assert.deepEqual(a.issues.filter(p=>p.code==='CLEARANCE').map(p=>[p.lane,p.delta.toFixed(2)]),
    [['left','0.56'],['center','0.76'],['right','0.96']])
  const b=inspectDraft(net,{...draft,width:4},city)
  assert.equal(b.issues.length,6)
  assert.equal(b.issues.some(p=>['CLEARANCE','FOLD'].includes(p.code)),false)
  assert.throws(()=>compareRuns(a.run,b.run),/Referenz/)
})

test('the building check sees the edge even with the centre outside, snap respects radius',()=>{
  const ctx=surroundings({blocks:[[5,12003,12005,12005,12005,12005,12016,12003,12016]],
    roads:[['test','road',7,0,[0,1]]],nodes:[120000,120000,120000,120300]})
  assert.equal(ctx.inside(12000,12010),false)
  assert.deepEqual(ctx.nearby([12006,12001]),[12000,12000])
  assert.equal(ctx.nearby([12007,12001],6),null)
  const a=inspectDraft(flat,line,ctx)
  assert.equal(a.issues.filter(p=>p.code==='BUILDING').length,1)
  assert.ok(!inspectDraft(flat,{...line,width:4},ctx).issues.length)
  assert.deepEqual(closest(line.points,[12001,12050]),{d:1,i:1,q:[12000,12050,5]})
})

test('a hole on one wheel fails and reversing the comparison reports the repair',()=>{
  const broken=hole(ramp.plan)
  const diff=compareRuns(ramp.run,broken)
  assert.equal(diff.ok,false)
  assert.deepEqual(diff.added.map(p=>[p.code,p.lane,p.s]),[['NO_SURFACE','right',25]])
  const fixed=compareRuns(broken,ramp.run)
  assert.equal(fixed.ok,true)
  assert.deepEqual(fixed.resolved,diff.added)
  assert.equal(compareRuns(broken,broken).persistent.length,1)
})

test('existing deviations get worse even when the number of findings is unchanged',()=>{
  const run=delta=>runPlan(ramp.plan,({lane,roadY})=>roadY+(lane==='left'?delta:0))
  const diff=compareRuns(run(-.4),run(-.6))
  assert.equal(diff.added.length,0)
  assert.equal(diff.worsened.length,ramp.route.length)
  assert.equal(diff.ok,false)
  assert.equal(compareRuns(run(-.7),run(-.6)).ok,true)
})

test('changed stations, invalid results and mismatched reference systems are rejected',()=>{
  for(const change of [p=>p.origin[2]++,p=>p.stations[1].right[0]++,p=>p.stations[2].s++,
      p=>p.axes='Y down',p=>p.wheelTrack=2]){
    const r=structuredClone(ramp.run)
    change(r.plan)
    assert.throws(()=>compareRuns(ramp.run,r))
  }
  assert.equal(samePlan(ramp.plan,structuredClone(ramp.plan)),true)
  assert.throws(()=>runPlan(ramp.plan,()=>undefined))
  assert.throws(()=>analyseRun({...ramp.run,hits:[]}))
  assert.throws(()=>analyseRun({...ramp.run,hits:ramp.run.hits.map(()=>({left:null,center:2}))}))
  const legacy=[{s:0,roadZ:1,hitZ:1},{s:5,roadZ:1,hitZ:1}]
  assert.equal(compareRuns(legacy,[legacy[0],{...legacy[1],hitZ:null}]).added[0].lane,'center')
  assert.throws(()=>compareRuns(legacy,[legacy[0],{...legacy[1],s:6}]))
  assert.throws(()=>compareRuns(legacy,ramp.run))
})

test('invalid lines and unsupported OBJ data never yield a successful measurement',()=>{
  assert.throws(()=>fromGeo(net,geo({...line,points:[line.points[0],line.points[1],line.points[0]]})),/180°/)
  for(const points of [[],line.points.slice(0,1),[line.points[0],line.points[0]],
    [line.points[0],line.points[1],line.points[0]],[[1,1,1],[2,2,2]]])
    assert.throws(()=>inspectDraft(flat,{...line,points}))
  const vertices='v 0 0 0\nv 1 0 0\nv 0 1 1\n'
  assert.equal(readMesh(vertices+'f -1 -2 -3').length,1)
  for(const face of ['','f 1 2 3 4','f 1 2 0','f -5 -1 1','f 1 2 7','v 1 Infinity 3','call extra.obj'])
    assert.throws(()=>readMesh(vertices+face))
})

test('removing faces from an OBJ leaves a measurable gap, CLI distinguishes bad input',()=>{
  const dir=mkdtempSync(join(tmpdir(),'wuppermap-'))
  try{
    const before=join(dir,'before.json'),after=join(dir,'after.obj')
    const cli=()=>spawnSync(process.execPath,['compare.mjs',before,after],{encoding:'utf8'})
    writeFileSync(before,JSON.stringify(ramp.run))
    const text=obj(ramp)
    writeFileSync(after,text)
    assert.equal(cli().status,0)
    let id=0
    writeFileSync(after,text.split('\n').filter(l=>!l.startsWith('f ')||![9,10,11,12].includes(++id)).join('\n'))
    const bad=cli()
    assert.equal(bad.status,1)
    assert.deepEqual(JSON.parse(bad.stdout).added.map(p=>p.s),[25,25,25])
    writeFileSync(after,'v 1 2 3')
    assert.equal(cli().status,2)
  }finally{rmSync(dir,{recursive:true,force:true})}
})
