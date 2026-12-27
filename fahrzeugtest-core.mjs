import {referenceProfile,roll} from './fahrphysik.mjs'
import {road,sample} from './network.mjs'
import {credit,inspectRoute} from './draft.mjs'
import {critical} from './handoff.mjs'
import {repairEngine,readSurface,drives} from './repair-core.mjs'
import {roadGLB} from './road-glb.mjs'
import {recordDrive,frameNear} from './radlauf.mjs'
import {pilotLabels} from './pilot.mjs'
import {frame,rayIndex,wheels} from './trial.mjs'
import {routeAt} from './scene.mjs'

// Fictional test bodies. Lengths in metres, mass in kg. Height is the box height.
const vehicle=(key,label,settings)=>Object.freeze({...referenceProfile,...settings,key,label})
export const vehicles=Object.freeze({
  reference:vehicle('reference','Referenz',{}),
  compact:vehicle('compact','Kleinwagen',{
    mass:950,width:1.64,length:3.52,height:.36,trackWidth:1.44,wheelbase:2.32,radius:.29,
    restLength:.4,travel:.33,stiffness:30,compression:4.1,relaxation:3,rideHeight:.52
  }),
  sport:vehicle('sport','Sportwagen',{
    mass:1450,width:1.94,length:4.42,height:.32,trackWidth:1.74,wheelbase:2.74,radius:.34,
    restLength:.31,travel:.21,stiffness:51,compression:5.8,relaxation:4.5,rideHeight:.51
  }),
  van:vehicle('van','Transporter',{
    mass:2150,width:2.06,length:5.2,height:.5,trackWidth:1.8,wheelbase:3.3,radius:.37,
    restLength:.55,travel:.46,stiffness:37,compression:5,relaxation:3.6,rideHeight:.71
  })
})

const profiles=read=>Object.fromEntries(Object.values(vehicles).map(v=>[v.key,read(v)]))
const engines=new WeakMap()
const good=r=>r.finished&&r.status==='pass'
const codes=a=>a.issues.map(p=>p.code)

// Compare wheel geometry on the recorded pilot line at 20 Hz. Match the
// longitudinal bounds and height tolerance of trial.course().contact.
function scan({track,frames,run}){
  const cast=rayIndex(track.triangles)
  const totals=profiles(()=>({checks:0,errors:0,skipped:0,first:null}))
  for(const f of frames){
    const angle=f.yaw-frame(track.route,f.s).yaw
    const sin=Math.sin(f.yaw),cos=Math.cos(f.yaw)
    for(const v of Object.values(vehicles)){
      const stats=totals[v.key]
      for(const [i,wheel] of wheels.entries()){
        const ax=(i%2?1:-1)*v.trackWidth/2,ay=(i<2?1:-1)*v.wheelbase/2
        const s=f.s+ay*Math.cos(angle)-ax*Math.sin(angle)
        if(s<.01||s>track.length-.01){stats.skipped++;continue}
        const z=cast(f.x+cos*ax+sin*ay,f.y-sin*ax+cos*ay)
        stats.checks++
        if(z===null||Math.abs(z-routeAt(track.route,s)[2])>.35){
          stats.first??={s:f.s,wheel,reason:z===null?'Radkontakt fehlt':'Höhe weicht ab'}
          stats.errors++
        }
      }
    }
  }
  return {finished:run.finished,profiles:totals}
}

// A hit is a Cannon ray intersection, not a claim about a wheel load.
function measure(track,start,wet){
  return profiles(v=>{
    const samples=roll(track,start,wet,v)
    const ticks=wheels.map((_,i)=>samples.map(t=>Number.isFinite(t.hits[i].height)))
    return {hits:ticks.flat().filter(Boolean).length,initial:ticks.filter(a=>a[0]).length,ticks}
  })
}

function failures(probes){
  return Object.values(vehicles).filter(v=>probes[v.key].hits!==124).map(v=>v.label)
}

function evaluate(option,before,start,settings,name,structure){
  const {key,title,stage,reason,shift,analysis,runs,clean}=option
  const result={key,title,stage,reason,shift,issues:analysis?codes(analysis):null,verdict:'rejected'}
  if(!runs)return result
  const {triangles}=readSurface(roadGLB(analysis,name).buffer,analysis)
  const drive=recordDrive(analysis.route,{...settings,triangles})
  const own=drive.frames[frameNear(drive,start.s)]
  const gap=Math.abs(own.s-start.s)
  Object.assign(result,{runs,clean,station:own.s,kmh:own.kmh,gap,offset:Math.hypot(own.x-start.x,own.y-start.y),
    length:analysis.length,scan:scan(drive),fixed:measure(drive.track,start,settings.wet),
    driver:measure(drive.track,own,settings.wet)})
  const failed=runs.find(r=>!good(r))
  if(stage!=='ready'||clean!==12||runs.length!==12||failed){
    if(failed)result.reason+=' '+(failed.reverse?'Rückfahrt':'Hinfahrt')+' bei '+failed.limit+' km/h, '+
      (failed.wet?'nass':'trocken')+' · '+(pilotLabels[failed.first?.code]||'Ziel verfehlt')+
      (failed.first?' bei '+failed.first.s.toFixed(1).replace('.',',')+' m':'')+'.'
    return result
  }
  const fixed=failures(result.fixed),driver=failures(result.driver)
  const errors=Object.values(vehicles).filter(v=>{
    const r=result.scan.profiles[v.key]
    return !r.checks||r.errors
  }).map(v=>v.label)
  const warnings=[]
  if(gap>1)warnings.push('Vergleichsstelle um mehr als 1 m verfehlt.')
  if(fixed.length)warnings.push(fixed.length===4?'Bei gleichem Start verlieren alle vier Fahrzeuge zeitweise Radkontakt.':
    'Lücken bei gleichem Start · '+fixed.join(', ')+'.')
  if(driver.length)warnings.push('Lücken nach neuer Anfahrt · '+driver.join(', ')+'.')
  if(!good(drive.run)||errors.length)warnings.push('Fahrlinie prüfen · '+(errors.join(', ')||'Pilot mit Befund')+'.')
  if(structure)warnings.push('Brücke oder Tunnel im Höhenmodell prüfen.')
  if(!before.critical||analysis.issues.some(critical))warnings.push('Keine belegte Behebung des kritischen Befunds.')
  return {...result,verdict:warnings.length?'review':'pass',
    reason:warnings.join(' ')||'Kritischer Befund behoben. Alle vier Fahrzeuge bestehen beide Startarten und die Streckenprüfung.'}
}

// No width tricks or new line edits here. The workshop owns every proposal
// and all hard gates. The additional tests can only downgrade its verdict.
export function vehicleStudy(net,{way=35111852,limit=30,wet=false}={}){
  if(![30,50,70].includes(limit)||typeof wet!=='boolean')throw Error('Tempo oder Wetter ungültig.')
  const roadData=net.roads.find(r=>r[2]===way&&road(r))
  if(!roadData)throw Error('Straße im Datensatz nicht gefunden.')
  const route=sample(net,roadData[4]),length=route.at(-1)[3]
  if(length<4)throw Error('Für den Testfahrer mindestens 4 m wählen.')
  if(!engines.has(net))engines.set(net,repairEngine(net))
  const engine=engines.get(net)
  const width=6,settings={limit,wet,width},structure=!!(roadData[3]&3)
  const initial=inspectRoute(route,width,engine.context)
  const item=length>=5&&initial.issues.some(critical)?engine.inspect({way}):null
  const a=item?.original??initial,runs=item?.baseline??drives(a)
  const drive=recordDrive(a.route,settings)
  const start=drive.frames[drive.first<0?Math.floor(drive.frames.length/2):drive.first]
  const before={issues:codes(a),critical:a.issues.filter(critical).length,length:a.length,
    clean:runs.filter(good).length,runs,station:start.s,kmh:start.kmh,atFault:drive.first>=0,
    firstWheel:wheels[start.hits.findIndex(h=>h.code)]??null,
    scan:scan(drive),driver:measure(drive.track,start,wet)}
  const candidates=(item?.results??[]).map(o=>evaluate(o,before,start,settings,item.name,structure))
  const rank={pass:0,review:1,rejected:2}
  candidates.sort((a,b)=>rank[a.verdict]-rank[b.verdict]||(b.clean??-1)-(a.clean??-1)||
    (a.issues?.length??Infinity)-(b.issues?.length??Infinity)||a.shift-b.shift||
    Math.abs(a.length-length)-Math.abs(b.length-length))
  const best=candidates[0]
  return {schema:'wuppermap/vehicle-study/1',credit,modelOnly:true,way,name:roadData[0]||'OSM '+way,
    ...settings,structure,vehicles,before,candidates,recommended:best?.verdict==='pass'?best.key:null,
    empty:candidates.length?'':length<5?'Reparaturen brauchen mindestens 5 m Strecke.':
      before.critical?'Keine Variante für diese Geometrie gefunden.':'Kein kritischer Geometriefehler. Keine Änderung vorgeschlagen.'}
}
