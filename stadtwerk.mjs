import {clean,loadCity,xy} from './network.mjs'
import {workshop} from './stadtwerk-repair.mjs'
import {networkIndex,drivePath,matrixRuns,compareRoute} from './stadtwerk-routes.mjs'
import {roadGLB} from './road-glb.mjs'
import {mapView} from './stadtwerk-map.mjs'
import {player,num,eventName,errors} from './stadtwerk-player.mjs'
import {vehicles} from './fahrzeugtest-core.mjs'

const $=id=>document.getElementById(id)
const text=(id,value)=>{$(id).textContent=value}
const press=(id,on)=>$(id).setAttribute('aria-pressed',String(on))
const params=new URLSearchParams(location.search),trip=params.get('modus')==='route'
const note=value=>text('notice',value)
const statuses={fail:'Fehler',warn:'Hinweis',pass:'Bestanden'}
const number=i=>String(i+1).padStart(2,'0')
function node(tag,copy,cls=''){
  const n=document.createElement(tag)
  n.textContent=copy;n.className=cls
  return n
}
function download(name,data,type='application/json'){
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([type==='application/json'?JSON.stringify(data):data],{type}))
  link.download=name
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
function header(label,title,query){
  text('caption',label);text('heading',title)
  document.title=title+' · WupperMap'
  history.replaceState(null,'','?'+new URLSearchParams(query))
}
function bars(runs){
  const element=node('div','','bars')
  for(const r of runs){
    const box=node('i','',r.status)
    const s=r.settings??r
    box.title=[s.reverse?'Rückwärtsrichtung':'Hinrichtung',s.limit+' km/h',s.wet?'Nass':'Trocken',statuses[r.status]].join(' · ')
    element.append(box)
  }
  element.setAttribute('aria-label',Object.entries(statuses).map(([k,label])=>label+' '+runs.filter(r=>r.status===k).length).join(', '))
  return element
}
function entry(i,title,a,b,c,cls,click){
  const button=node('button','','entry')
  button.append(node('small',number(i)),node('b',title),node('span',a),typeof b==='string'?node('span',b):b,node('em',c,cls))
  button.onclick=()=>{click();$('work').scrollIntoView()}
  $('results').append(button)
}
function ledger(title,subtitle,batch){
  text('ledgerTitle',title);text('snapshot',subtitle)
  $('results').replaceChildren()
  $('batch').hidden=!batch
  $('batch').onclick=()=>download('wuppermap-pruefreihe.json',batch)
}
function busy(rows,show){
  const button=rows?$('scan'):$('suite'),old=button.textContent
  const worker=new Worker(new URL('./stadtwerk-worker.mjs',import.meta.url),{type:'module'})
  const done=()=>{worker.terminate();button.textContent=old;delete button.dataset.running;button.disabled=!!rows&&cases.disabled}
  button.disabled=true
  button.textContent='Prüfe …';button.dataset.running='1'
  note('Prüfung läuft lokal im Hintergrund.')
  worker.onmessage=({data})=>{
    if(data.done){button.textContent=data.done+' / '+rows.length;return}
    done()
    if(data.error)note(data.error)
    else show(data.result)
  }
  worker.onerror=()=>{done();note('Prüfung fehlgeschlagen. Stadtdateien und Verbindung prüfen.')}
  worker.postMessage({rows})
}

function repairs(net,data){
  const evaluate=workshop(net),rows=data.rows
  const twenty=rows.filter(r=>!r.known&&r.code==='STEP').slice(0,20)
  const map=mapView(net,(x,y,z)=>{
    const row=rows.find(r=>Math.hypot(x-r.x,y-r.y)*z<12)
    if(row)open(row)
  })
  const replay=player(map)
  let current,active,candidate,changed=false,selection=[]
  const key=r=>'wuppermap.stadtwerk/1/'+data.source+'/'+r.way
  function decision(r){
    try{return localStorage.getItem(key(r))}
    catch{return null}
  }
  function filter(){
    const query=clean($('search').value)
    const accepts={
      all:()=>true,outside:r=>!r.known,ready:r=>!!r.choice,step:r=>r.code==='STEP',
      twenty:r=>twenty.includes(r),near:r=>Math.hypot(r.x-current.x,r.y-current.y)<=1000,
      saved:r=>decision(r)?.startsWith('take:'),dropped:r=>decision(r)==='drop'
    }[$('group').value]
    selection=rows.filter(r=>accepts(r)&&clean(r.name+r.way).includes(query))
    $('cases').replaceChildren(...selection.map(r=>new Option(r.name+' · '+r.way,r.way)))
    if(selection.includes(current))$('cases').value=current.way
    else $('cases').prepend(new Option(selection.length?'Abschnitt auswählen':'Keine Treffer','',true,true))
    $('cases').disabled=!selection.length
    $('scan').disabled=!selection.length||!!$('scan').dataset.running
    text('count',selection.length+' von '+rows.length+' Abschnitten · '+selection.filter(r=>r.choice).length+' mit Vorschlag')
  }
  function score(title,a){
    const item=node('div',''),stat=node('div','','stat')
    stat.append(node('small',title),node('b',a?a.failed+' / 12':'–',!a?'':a.failed?'fail':'pass'))
    item.append(stat)
    if(a)item.append(bars(a.runs))
    return item
  }
  function display(after,refit=false){
    changed=after&&!!candidate
    const {report,original,trace}=active,choice=candidate?.id
    const query={way:report.way}
    if(changed)query.vorschlag=choice
    else if(decision(report)?.startsWith('take:'))query.ansicht='original'
    header('OSM '+report.way+'   /   '+num(report.metres,1)+' m   /   '+report.fault.code,report.name,query)
    const first={...report.fault,tick:Math.round(report.fault.time*20)}
    replay.show({name:report.name,points:original.route,corrected:candidate?.a.route,
      width:changed?candidate.width:6,events:changed?[]:[first],nearby:rows.filter(r=>r!==current),
      first,changed,match:candidate?.match,trace:changed?candidate.trace:trace,profile:'reference',offset:0,
      triangles:changed?candidate.triangles:active.triangles},refit)
    press('before',!changed);press('after',changed)
    $('after').disabled=!candidate
    $('scores').replaceChildren(score('Original',report.baseline),score('Vorschlag',candidate))
    $('variants').replaceChildren()
    for(const a of report.attempts){
      const fold=node('details',''),title=node('summary',a.title)
      const selected=a.id===choice
      const status=selected?'Ausgewählt':a.accepted?'Geeignet':'Gesperrt'
      title.append(node('span',status,a.accepted?'pass':'fail'))
      fold.append(title)
      const desc=a.accepted?'Max. Höhenänderung '+num(a.dz,2)+' m · '+(12-a.clean)+' Fahrten mit Hinweis':a.reasons.join(' · ')
      fold.append(node('p',desc))
      if(a.accepted&&!selected){
        const button=node('button','Variante ansehen')
        button.onclick=()=>{candidate=active.candidates.find(c=>c.id===a.id);display(true)}
        fold.append(button)
      }
      $('variants').append(fold)
    }
    text('reason',candidate?candidate.title+' · '+(12-candidate.clean)+' Fahrten mit Hinweis. Spitzensteigung '+num(report.baseline.steepest,1)+' % → '+num(candidate.steepest,1)+' %.':'Keine Variante besteht alle Prüfungen. Die gesperrten Varianten zeigen den Grund.')
    const saved=decision(report),taken=saved==='take:'+choice
    $('accept').disabled=!candidate||taken
    $('discard').disabled=!candidate||saved==='drop'
    $('glb').disabled=!candidate||!taken
    text('decision',taken?'Lokal übernommen. Der GLB-Export ist bereit.':saved==='drop'?'Lokal verworfen. Das Original bleibt bestehen.':saved?'Andere Variante übernommen. Für den Export diese Auswahl übernehmen.':candidate?'Die Auswahl bleibt auf diesem Gerät. Übernehmen schaltet den GLB-Export frei.':'Das Original bleibt bestehen.')
  }
  function open(row,specified,original=false){
    try{
      active=evaluate(row.way);current=row
      const saved=decision(row)
      candidate=active.candidates.find(a=>a.id===(specified||saved?.slice(5)))||active.best
      display(!original&&(!!specified||!!saved?.startsWith('take:')),true)
      filter();note('')
    }catch(error){note(error.message);if(!active)throw error}
  }
  function decide(take){
    if(!candidate)return
    try{localStorage.setItem(key(current),take?'take:'+candidate.id:'drop')}
    catch{note('Der Browser blockiert die lokale Speicherung.');return}
    display(take);filter();note('')
  }
  function showRows(list,batch){
    const proposals=list.filter(r=>r.choice).length
    const summary=batch?num(batch.repair.matrixChecks)+' Radprüfungen · '+batch.repair.matrixDrives+' Fahrten':
      'Die ersten 20 Höhenfälle außerhalb des bisherigen Reparaturkatalogs'
    ledger(list.length+' Abschnitte · '+proposals+' mit Vorschlag',summary,batch)
    list.forEach((r,i)=>entry(i,r.name,r.code+' · '+r.wheel,num(r.s,1)+' m',r.choice?r.before+' → 0 Fehler':'Gesperrt',r.choice?'pass':'fail',()=>open(r)))
  }
  $('before').onclick=()=>display(false)
  $('after').onclick=()=>display(true)
  $('accept').onclick=()=>decide(true)
  $('discard').onclick=()=>decide(false)
  $('search').oninput=filter
  $('group').onchange=filter
  $('cases').onchange=()=>{const r=selection.find(r=>r.way===+$('cases').value);if(r)open(r)}
  $('scan').onclick=()=>{
    busy(selection,result=>{
      showRows(result.rows,result)
      note('Fertig. '+result.repair.proposals+' Vorschläge für '+result.repair.cases+' Abschnitte. Ergebnisliste unten.')
    })
  }
  $('glb').onclick=()=>{
    if(candidate&&decision(current)==='take:'+candidate.id)
      download('strasse-'+current.way+'-'+candidate.id+'.glb',roadGLB(candidate.a,current.name),'model/gltf-binary')
  }
  $('report').onclick=()=>{
    const report={...active.report,choice:candidate?.id??null,decision:decision(current),
      traceColumns:['seconds','station_m','east_m','north_m','yaw_rad','kmh','affected_wheels'],
      originalTrace:active.trace,proposedTrace:candidate?.trace??null}
    if(candidate)report.geometry={...report.geometry,points:candidate.a.route.map(p=>p.slice(0,4))}
    download('reparatur-'+report.way+'.json',report)
  }
  open(rows.find(r=>r.way===+params.get('way'))||rows.find(r=>r.way===83196141)||rows[0],
    params.get('vorschlag'),params.get('ansicht')==='original')
  showRows(twenty)
}

function trips(net,data){
  const index=networkIndex(net),list=data.routes
  let path,run,picking=false,origin=null,matrix=false
  const map=mapView(net,(x,y,z)=>{
    if(!picking)return
    let best=null,limit=25/z
    for(const id of index.nodes.keys()){
      const [a,b]=xy(net,id),d=Math.hypot(a-x,b-y)
      if(d<limit){best=id;limit=d}
    }
    if(best===null){text('mapAction','Näher an der Straße wählen');return}
    if(origin===null){
      origin=best
      map.anchor(xy(net,best));text('mapAction','B · Ziel wählen')
    }else select(origin,best)
  })
  const replay=player(map)
  const fields=['limit','wet','profile','offset']
  const settings=()=>({limit:+$('limit').value,wet:$('wet').value==='wet',profile:$('profile').value,offset:+$('offset').value})
  const conditions=s=>({...s,wet:s.wet?'wet':'dry'})
  function pick(on){
    picking=on
    origin=null
    press('choose',on);map.anchor(null)
    $('canvas').classList.toggle('pick',on)
    text('mapAction',on?'A · Start wählen':'')
    text('choose',on?'Auswahl beenden':'Start und Ziel setzen')
    if(on){replay.stop();map.city()}
  }
  function render(s=settings(),refit=false){
    pick(false)
    run=drivePath(net,path,s)
    for(const key of fields)$(key).value=conditions(s)[key]
    $('start').value=run.start;$('end').value=run.end
    $('reference').value=list.findIndex(r=>r.start===run.start&&r.end===run.end)
    header(num(run.metres,1)+' m   /   '+run.parts.length+' Abschnitte   /   '+statuses[run.status],run.name,
      {modus:'route',from:run.start,to:run.end,...conditions(s)})
    text('driveStats',(run.finished?'Ziel erreicht':'Abgebrochen')+' · '+num(run.elapsed,1)+' s · '+num(run.checks)+' Radprüfungen · '+run.events.length+' Ereignisse')
    $('events').replaceChildren(...run.events.map((e,i)=>new Option(eventName(e),i)))
    $('events').disabled=!run.events.length
    if(!run.events.length)$('events').append(new Option('Keine Ereignisse',''))
    replay.show({...run,trip:true,nearby:[],width:6,profile:s.profile,offset:s.offset,triangles:path.track.triangles},refit)
    text('comparison','');note('')
  }
  function select(start,end){
    try{
      path=index.path(start,end)
      render(settings(),true)
      if(matrix)showList(list)
      text('matrixResult','')
    }catch(error){
      if(picking)text('mapAction','Anderes Ziel wählen')
      note(error.message)
      if(!path)throw error
    }
  }
  function showList(routes,batch){
    matrix=false
    $('listAll').hidden=true
    const runs=routes.flatMap(r=>r.runs)
    ledger('Zehn Referenzstrecken',runs.length+' Fahrten · '+num(runs.reduce((n,r)=>n+r.checks,0))+' Radprüfungen · '+runs.filter(r=>r.status==='fail').length+' mit Fehler · '+runs.filter(r=>r.status==='warn').length+' mit Hinweis',batch)
    routes.forEach((r,i)=>{
      const bad=r.runs.filter(t=>t.status==='fail').length
      entry(i,r.name,num(r.runs[0].metres)+' m',bars(r.runs),bad+' / 12 Fehler',bad?'fail':'pass',()=>select(r.start,r.end))
    })
  }
  function showMatrix(){
    matrix=true
    const runs=matrixRuns(net,path)
    const summary=runs.filter(r=>r.status==='fail').length+' Fahrten mit Fehler · '+runs.filter(r=>r.status==='warn').length+' mit Hinweis'
    text('matrixResult',summary+'. Einzelne Fahrten unten auswählen.')
    ledger('Zwölf Fahrten · '+path.name,summary,{schema:'wuppermap/route-series/1',source:run.source,credit:run.credit,modelOnly:true,start:path.start,end:path.end,endpoints:path.endpoints,runs})
    $('listAll').hidden=false
    runs.forEach((r,i)=>{
      const s=r.settings
      entry(i,vehicles[s.profile].label+' · '+s.limit+' km/h · '+(s.wet?'Nass':'Trocken'),s.offset?num(s.offset*100)+' cm':'Mittig',
        r.first?errors[r.first.code]:'Ziel',statuses[r.status],r.status,()=>render(s,true))
    })
  }
  $('reference').replaceChildren(new Option('Eigene Strecke','-1'),...list.map((r,i)=>new Option(number(i)+' · '+r.name,i)))
  $('reference').onchange=()=>{
    const r=list[+$('reference').value]
    if(r)select(r.start,r.end)
    else pick(true)
  }
  $('choose').onclick=()=>pick(!picking)
  $('reverse').onclick=()=>select(path.end,path.start)
  $('nodes').onsubmit=e=>{e.preventDefault();select(+$('start').value,+$('end').value)}
  for(const key of fields){
    const control=$(key)
    if([...control.options].some(o=>o.value===params.get(key)))control.value=params.get(key)
    control.onchange=()=>render()
  }
  $('matrix').onclick=showMatrix
  $('suite').onclick=()=>busy(null,batch=>{
    showList(batch.routes,batch)
    note('Alle zehn Strecken neu berechnet. Ergebnisse und Bericht unten.')
  })
  $('listAll').onclick=()=>showList(list)
  $('report').onclick=()=>download('streckentest-'+run.start+'-'+run.end+'.json',run)
  $('compare').onclick=()=>$('file').click()
  $('file').onchange=async()=>{
    text('comparison','')
    const file=$('file').files[0]
    if(!file)return
    $('file').value=''
    try{
      if(file.size>32*1024*1024)throw Error('Bericht zu groß. Höchstens 32 MiB auswählen.')
      const result=compareRoute(JSON.parse(await file.text()),run)
      note('')
      text('comparison',statuses[result.oldStatus]+' → '+statuses[result.newStatus]+' · '+result.added.length+' neue Ereignisse · '+result.absent.length+' entfallen · Längenänderung '+num(result.metres,1)+' m')
      const button=node('button','↓ Unterschiede als JSON')
      button.onclick=()=>download('streckenvergleich.json',result)
      $('comparison').append(document.createElement('br'),button)
    }catch(error){note(error instanceof SyntaxError?'Ungültige JSON-Datei.':error.message)}
  }
  showList(list)
  try{select(Number(params.get('from')??list[0].start),Number(params.get('to')??list[0].end))}
  catch(error){select(list[0].start,list[0].end);note(error.message+' Erste Referenzstrecke geladen.')}
}

async function start(){
  const [net,data]=await Promise.all([loadCity(true),fetch('./stadtwerk.json').then(r=>r.json())])
  if(net.meta.sources.streets!==data.source)throw Error('Stadtdaten und Prüfung haben unterschiedliche Stände. Seite neu laden.')
  for(const item of document.querySelectorAll('.trip'))item.hidden=!trip
  for(const item of document.querySelectorAll('.fix,#surface'))item.hidden=trip
  if(trip){
    $('tabRepair').removeAttribute('aria-current')
    $('tabRoute').setAttribute('aria-current','page')
    document.body.classList.add('route')
    trips(net,data)
  }else repairs(net,data)
  $('loading').hidden=true
  $('work').hidden=false
}
start().catch(e=>{text('loading','Stadtwerk konnte nicht starten. '+e.message);console.error(e)})
