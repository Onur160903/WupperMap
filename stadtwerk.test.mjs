import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {load} from './stadtwerk-cli.mjs'
import {road} from './network.mjs'
import {roadGLB} from './road-glb.mjs'
import {readSurface,drives} from './repair-core.mjs'
import {adjust,workshop,assess,batchRows,repairTotals} from './stadtwerk-repair.mjs'
import {networkIndex,drivePath,compareRoute,matrixRuns,pairs} from './stadtwerk-routes.mjs'

const read=file=>JSON.parse(readFileSync(new URL(file,import.meta.url)))
const net=load(),data=read('stadtwerk.json')
const evaluate=workshop(net),index=networkIndex(net)
const ref=data.routes[0],path=index.path(ref.start,ref.end)

test('Wuppertal · nur nachgewiesene Fehler und dieselben ersten 20 Höhenfälle',()=>{
  const rows=batchRows(net,read('stadtcheck-baseline.json'),read('repairs.json'))
  assert.deepEqual(rows.map(r=>r.way),data.rows.map(r=>r.way))
  assert.equal(new Set(rows.map(r=>r.way)).size,rows.length)
  assert.equal(data.source,net.meta.sources.streets)
  assert.deepEqual(repairTotals(data.rows),data.repair)
  const first=rows.filter(r=>!r.known&&r.code==='STEP').slice(0,20)
  const result=first.map(r=>assess(r,evaluate))
  assert.deepEqual(repairTotals(result),data.first20)
  assert.equal(data.first20.cases,20)
  for(const item of result)assert.deepEqual(item,data.rows.find(r=>r.way===item.way))
})
test('Schmitteborn · dieselbe Radposition und zwölf Wiederholungen am wieder eingelesenen GLB',()=>{
  const {report,original,best,trace}=evaluate(83196141)
  assert.equal(report.baseline.failed,12)
  assert.equal(report.fault.wheel,'HR')
  assert.equal(report.fault.code,'STEP')
  assert.equal(report.fault.difference,.357)
  assert.equal(trace[Math.round(report.fault.time*20)][6],'HR')
  assert.equal(best.match.wheel,report.fault.wheel)
  assert.ok(Math.abs(best.match.s-report.fault.s)<.2)
  assert.ok(Math.abs(best.match.difference)<.35)
  assert.ok(best.steepest<=report.baseline.steepest)
  assert.equal(best.failed,0)
  assert.equal(best.clean,3)
  assert.ok(report.attempts.some(r=>r.reasons.some(v=>v.includes('Neuer oder stärkerer Hinweis'))))
  assert.ok(report.attempts.every(r=>r.accepted===!r.reasons.length))
  const glb=roadGLB(best.a,report.name)
  const mesh=readSurface(glb.buffer,best.a)
  assert.deepEqual(drives(best.a,mesh.triangles),best.runs)
  for(const [i,p] of best.a.route.entries()){
    const q=original.route[i]
    assert.deepEqual([p[0],p[1],p[3]],[q[0],q[1],q[3]])
    assert.ok(Math.abs(p[2]-q[2])<=1+1e-8)
  }
})
test('Höhenkorrektur · Kreuzung und Enden bleiben fest',()=>{
  const points=[0,5,0,9,0,7,0].map((z,i)=>[i,0,z,i,i+1])
  const copy=structuredClone(points)
  const fixed=adjust(points,new Set([4]),3,8,1)
  for(const i of [0,3,6])assert.deepEqual(fixed[i],points[i])
  assert.deepEqual(points,copy)
  assert.equal(fixed[1][2],4)
  assert.equal(fixed[5][2],6)
})
test('Kein Export bei abgelehnten Höhen- oder Breitenvarianten',()=>{
  for(const way of [10596869,25668333,29601844]){
    const {report,best}=evaluate(way)
    assert.equal(report.choice,null)
    assert.equal(best,undefined)
    assert.equal(report.geometry,null)
    assert.equal(report.attempts.length,4)
    for(const a of report.attempts)assert.ok(a.reasons.length>0)
  }
  assert.throws(()=>evaluate(-1),/fehlt/)
})
test('Alle Referenzstrecken sind über echte Nachbarknoten verknüpft',()=>{
  assert.equal(pairs.length,10)
  assert.equal(data.routes.length,10)
  for(const [i,[start,end]] of pairs.entries()){
    const p=index.path(index.mid(start),index.mid(end))
    assert.deepEqual(p.parts.map(r=>r.way),data.routes[i].ways)
    assert.deepEqual(p.endpoints,data.routes[i].endpoints)
    // At a junction the first or last travelled edge may belong to a different
    // way than the one providing the start or end node.
    const ways=new Map(net.roads.filter(road).map(w=>[w[2],w[4]]))
    assert.ok(ways.get(start).includes(p.ids[0]))
    assert.ok(ways.get(end).includes(p.ids.at(-1)))
    for(let j=1;j<p.ids.length;j++){
      const a=p.ids[j-1],b=p.ids[j]
      assert.ok(p.parts.some(part=>ways.get(part.way).some((n,k,ids)=>n===a&&(ids[k-1]===b||ids[k+1]===b))))
    }
    assert.ok(p.track.length>100)
    assert.equal(data.routes[i].runs.length,12)
  }
  assert.throws(()=>index.path(ref.start,ref.start),/verschiedene/)
  assert.throws(()=>index.path(-1,ref.end),/verschiedene/)
})
test('Hipkendahl · Fehler, Rückrichtung und unveränderte Prüfreihe',()=>{
  const r=drivePath(net,path)
  assert.deepEqual(matrixRuns(net,path),ref.runs)
  assert.equal(r.first.code,'MISS')
  assert.equal(r.first.wheel,'VL')
  assert.equal(r.first.way,35111852)
  assert.equal(r.first.time,r.trace[r.first.tick][0])
  assert.ok(r.trace[r.first.tick][6].includes(r.first.wheel))
  assert.equal(r.finished,false)
  const back=drivePath(net,index.path(ref.end,ref.start))
  assert.deepEqual(back.endpoints,[...r.endpoints].reverse())
  assert.throws(()=>drivePath(net,path,{limit:100}),/Ungültige/)
  assert.throws(()=>drivePath(net,path,{profile:'constructor'}),/Ungültige/)
  assert.throws(()=>drivePath(net,path,{offset:.123}),/Ungültige/)
})
test('Radsätze und Spurlage ändern nur die Messpunkte',()=>{
  const reference=drivePath(net,path)
  const van=drivePath(net,path,{profile:'van',offset:.5})
  assert.deepEqual(reference.trace.map(p=>p.slice(0,6)),van.trace.map(p=>p.slice(0,6)))
  assert.notDeepEqual(van.events,reference.events)
})
test('Versionsvergleich ordnet pro Rad und Ort höchstens ein Ereignis zu',()=>{
  const r=drivePath(net,path)
  const same=compareRoute(JSON.parse(JSON.stringify(r)),r)
  assert.deepEqual(same.added,[])
  assert.deepEqual(same.absent,[])
  const old=structuredClone(r)
  old.events[0].x+=8
  old.events[1].s+=50
  const delta=compareRoute(old,r)
  assert.equal(delta.added.length,1)
  assert.equal(delta.absent.length,1)
  assert.throws(()=>compareRoute({...old,settings:{...old.settings,wet:true}},r),/Fahrbedingungen/)
  assert.throws(()=>compareRoute({...old,endpoints:[...r.endpoints].reverse()},r),/Fahrbedingungen/)
  assert.throws(()=>compareRoute({...old,events:[null]},r),/Ereignisdaten/)
})
