import {loadCity,clean} from './network.mjs'
import {repairEngine,brief,bundle,report,steepMeters} from './repair-core.mjs'
import {repairMap} from './repair-map.mjs'
import {connections,compareConnection} from './connection.mjs'
import {pilotLabels} from './pilot.mjs'
import {geo} from './draft.mjs'
import {critical,label} from './handoff.mjs'

const $=id=>document.getElementById(id)
const fmt=(n,d=0)=>n.toLocaleString('de-DE',{minimumFractionDigits:d,maximumFractionDigits:d})
const pressed=(button,v)=>button.setAttribute('aria-pressed',String(v))
const button=(text,action)=>{
  const el=document.createElement('button')
  el.textContent=text;el.onclick=action;return el
}
const status={pass:'OK',warn:'Hinweis',fail:'Fehler'}
const stage={ready:'Vorschlag',network:'Knoten prüfen',shape:'Form prüfen',export:'Export prüfen',drive:'Fahrt prüfen',none:'Manuell prüfen'}
let data,rows,item,view,engine,city,pick,filter='all',worker,timer,consistent=false,mismatch=false
function say(s){
  $('toast').textContent=s;$('toast').hidden=false
  clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,3200)
}
function download(file,value){
  const blob=value instanceof Blob?value:new Blob([JSON.stringify(value,null,2)],{type:'application/json'})
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob);a.download=file;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),12000)
}
function updateURL(next){
  const q=new URLSearchParams({way:item.way})
  if(pick)q.set('v',pick.key)
  if(next)q.set('next',next)
  history.replaceState(null,'','?'+q)
}
function clearJoin(){
  $('joinResults').hidden=true
  $('joinReport').onclick=null
  $('oneStrip').onclick=$('twoStrips').onclick=null
  $('joinCounts').replaceChildren()
  $('joinStatus').textContent=''
  updateURL()
}
function prepareJoin(allowed){
  clearJoin()
  const options=allowed?connections(city,item):[]
  $('toJoin').hidden=$('join').hidden=!options.length
  $('toJoin').textContent=options.length===1?'1 Anschluss testen ↓':options.length+' Anschlüsse testen ↓'
  $('joinFrom').textContent='Von '+item.name+' ohne Neustart über die Naht. Beide Modelle fahren dieselbe Strecke.'
  $('neighbour').replaceChildren(...options.map(o=>{
    const name=o.name==='OSM '+o.way?o.name:o.name+' · '+o.way
    return new Option(name+(o.reverse?' · umgekehrt':''),o.way)
  }))
  if(allowed&&!options.length)$('handover').textContent+=' Kein weiterer Weg beginnt oder endet am Endknoten.'
}
function joinRow(text,runs){
  const row=$('joinCounts').insertRow(),heading=document.createElement('th')
  heading.scope='row';heading.textContent=text;row.append(heading)
  for(const key of ['pass','warn','fail']){
    const n=runs.filter(r=>r.status===key).length,cell=row.insertCell()
    cell.textContent=n
    if(n)cell.className=key
  }
}
function drawJoin({x,y,radius,incoming,outgoing,continuous},miss,merged){
  pressed($('oneStrip'),merged);pressed($('twoStrips'),!merged)
  const canvas=$('joinPlan'),c=canvas.getContext('2d')
  const scale=canvas.width/(2*radius),cx=canvas.width/2,cy=canvas.height/2
  const east=u=>cx+(u-x)*scale,north=v=>cy-(v-y)*scale
  c.fillStyle='#07111e';c.fillRect(0,0,canvas.width,canvas.height)
  c.fillStyle='#162739'
  for(let i=-radius;i<=radius;i++){
    c.fillRect(cx+i*scale,0,2,canvas.height)
    c.fillRect(0,cy+i*scale,canvas.width,2)
  }
  function road(triangles,color){
    c.beginPath()
    for(const tri of triangles){
      c.moveTo(east(tri[0][0]),north(tri[0][1]))
      for(const [u,v] of tri.slice(1))c.lineTo(east(u),north(v))
      c.closePath()
    }
    c.fillStyle=color+'42';c.fill()
    c.strokeStyle=color+'ac';c.lineWidth=2;c.stroke()
  }
  if(merged)road(continuous,'#64edcf')
  else{road(incoming,'#64edcf');road(outgoing,'#86baff')}
  c.fillStyle='#f2f7fc';c.fillRect(cx-6,cy-6,12,12)
  const visible=miss&&Math.abs(east(miss.x)-cx)<cx-14&&Math.abs(north(miss.y)-cy)<cy-14
  if(visible){
    const u=east(miss.x),v=north(miss.y)
    c.beginPath();c.arc(u,v,17,0,Math.PI*2)
    c.strokeStyle='#07111e';c.lineWidth=12;c.stroke()
    c.strokeStyle='#ff9478';c.lineWidth=7;c.stroke()
    c.fillStyle='#ff9478';c.fillRect(u-3,v-3,6,6)
  }
  c.fillStyle='#07111eee';c.fillRect(16,canvas.height-72,198,56)
  c.fillStyle='#f2f7fc';c.fillRect(32,canvas.height-46,scale,5)
  c.font='600 32px Manrope, sans-serif';c.fillText('1 m',128,canvas.height-32)
  const key='Quadrat · Netzknoten'+(visible?'   /   Kreis · Radmesspunkt':miss?'   /   Radmesspunkt außerhalb des Ausschnitts':'')
  $('planKey').textContent=key
  canvas.setAttribute('aria-label',(merged?'Durchgehende Fahrfläche':'Zwei getrennte Fahrflächen')+' am Endknoten, Norden oben. '+key)
}
function testJoin(){
  clearJoin()
  if(!consistent||!pick||pick!==item.winner)return
  const next=Number($('neighbour').value)
  try{
    const result=compareConnection(city,item,next,engine.context)
    const {separate,continuous,at,length,issues}=result
    joinRow('Getrennt',separate)
    joinRow('Durchgehend',continuous)
    const lost=separate.filter(r=>r.codes.includes('MISS')).length
    const event=separate.find(r=>r.miss)
    const draw=merged=>drawJoin(result.plan,event?.miss,merged)
    $('twoStrips').onclick=()=>draw(false)
    $('oneStrip').onclick=()=>draw(true)
    draw(false)
    let note='Getrennte Flächen · '+lost+' von 12 Fahrten mit Kontaktverlust.'
    if(event){
      const {reverse,wet,limit,miss}=event
      const wheel={VL:'Vorderrad links',VR:'Vorderrad rechts',HL:'Hinterrad links',HR:'Hinterrad rechts'}
      note+=' '+(reverse?'Rückfahrt':'Hinfahrt')+', '+(wet?'nass':'trocken')+', '+limit+' km/h Zieltempo. '+wheel[miss.wheel]+' ohne Kontakt bei '+fmt(miss.s,2)+' m ab Fahrtbeginn.'
    }
    $('joinStatus').textContent=fmt(length,2)+' m Strecke · Naht bei '+fmt(at,2)+' m auf der Hinfahrt'
    $('joinEvent').textContent=note
    $('joinIssues').textContent=issues.length?'Streckenbefunde · '+[...new Set(issues)].map(code=>label({code})).join(', '):'Keine statischen Befunde auf der gemeinsamen Strecke.'
    $('joinReport').onclick=()=>download('Anschluss-'+result.way+'-'+next+'.json',result)
    $('joinResults').hidden=false
    updateURL(next)
  }catch(e){
    $('joinStatus').textContent='Vergleich offen. '+e.message
  }
}
function modes(name){
  for(const b of document.querySelectorAll('[data-mode]')){
    b.disabled=!pick&&b.dataset.mode!=='before'
    pressed(b,b.dataset.mode===name)
  }
  view.mode(name)
}
function matrix(){
  const box=$('matrix')
  box.innerHTML='<span>Strecke</span><b>30</b><b>50</b><b>70</b>'
  const phase=['Hin · trocken','Hin · nass','Rück · trocken','Rück · nass']
  const line=r=>r?(!r.first?'OK':pilotLabels[r.first.code]+' bei '+fmt(r.first.s,2)+' m'):'ungeprüft'
  const unit=r=>{
    const i=document.createElement('i')
    i.className=r?.status||''
    i.textContent=r?({pass:'✓',warn:'!',fail:'×'})[r.status]:'–'
    return i
  }
  let first
  item.baseline.forEach((a,i)=>{
    const b=pick?.runs?.[i],group=phase[Math.floor(i/3)]
    if(i%3===0){
      const label=document.createElement('span')
      label.textContent=group;box.append(label)
    }
    const key=button('',()=>{
      for(const btn of box.querySelectorAll('button'))pressed(btn,btn===key)
      $('details').textContent=group+' · '+a.limit+' km/h. Original '+line(a)+'. Variante '+line(b)+'.'
    })
    key.setAttribute('aria-label',group+', '+a.limit+' km/h, Original '+status[a.status]+', Variante '+(b?status[b.status]:'ungeprüft'))
    key.append(unit(a),'→',unit(b));box.append(key)
    if(!first||b&&b.status!=='pass'&&!first.dataset.warning){
      first=key
      if(b&&b.status!=='pass')first.dataset.warning='1'
    }
  })
  first.click()
  $('score').textContent=item.baseline.filter(r=>r.status==='pass').length+' → '+(pick?.runs?pick.clean:'–')+' / 12'
}
function select(key){
  pick=item.results.find(o=>o.key===key)??item.shown
  const allowed=!!pick&&pick===item.winner&&consistent
  const alt=pick?.stage==='ready'&&!allowed
  $('variant').value=pick?.key??''
  const check=new URLSearchParams({way:item.way})
  if(pick?.runs)check.set('v',pick.key)
  $('radcheck').href='radcheck.html?'+check
  $('radcheck').textContent=pick?.runs?'Radcheck':'Radcheck · nur Original'
  const parent=pick?.refinedFrom&&item.results.find(o=>o.key===pick.refinedFrom)
  const child=pick&&item.winner?.refinedFrom===pick.key?item.winner:null
  const jump=parent||child
  $('compareStep').hidden=!jump
  if(jump){
    $('compareStep').textContent=(parent?'Vor der Feinkorrektur':'Nach der Feinkorrektur')+' · '+jump.clean+'/12 ansehen'
    $('compareStep').onclick=()=>select(jump.key)
  }
  $('verdict').textContent=allowed?'Vorschlag':alt?'Alternative':'Offen'
  $('verdict').className=allowed?'good':''
  $('why').textContent=!consistent?'Die Prüfdaten weichen vom gespeicherten Stand ab. Export gesperrt.':
    !pick?'Kein lokaler Entwurf hält die Vorgaben ein. Anschluss von Hand prüfen.':
    allowed&&parent?'Ein Punkt um 10 cm versetzt. Alle zwölf Fahrten auf dem exportierten Modell ohne Befund.':
    allowed?'Geometrie geprüft. Alle zwölf Fahrten auf dem exportierten Modell ohne Befund.':
    alt?'Bestanden. Für die Übergabe ist der bestplatzierte Entwurf ausgewählt.':
    pick.stage==='drive'?pick.reason+' Lenken, Haftung oder Radkontakt prüfen.':pick.reason
  const faults=a=>a.issues.filter(critical).length
  $('faults').textContent=faults(item.original)+' → '+(pick?.analysis?faults(pick.analysis):'–')
  $('shift').textContent=Number.isFinite(pick?.shift)?fmt(pick.shift,2)+' m':'–'
  $('fixed').textContent=fmt(item.locked.size)
  $('pack').disabled=$('apply').disabled=!allowed
  $('handover').textContent=allowed?'ZIP mit GLB, GeoJSON, Messplan und Fahrprotokollen. Anschlüsse im Zielspiel prüfen.':
    'Nur der beste geprüfte Vorschlag lässt sich übernehmen. Das Prüfprotokoll bleibt verfügbar.'
  $('warnings').hidden=!pick?.analysis
  $('warnings').open=false
  if(pick?.analysis){
    const a=pick.analysis,prev=item.original
    const diff=f=>fmt(f(prev),2)+' → '+fmt(f(a),2)
    $('remaining').textContent='Befunde der Variante ('+a.issues.length+') und Steigungen'
    $('slopes').textContent='Maximale Steigung oder Gefälle '+diff(x=>Math.abs(x.steepest))+' %. Strecke über 14 % von '+diff(steepMeters)+' m.'
    $('observations').replaceChildren(...a.issues.map(i=>{
      const li=document.createElement('li')
      li.textContent=label(i)+' · '+fmt(i.s,2)+' m'
      return li
    }))
  }
  matrix()
  view.set(item.base,pick?.draft??null,item.locked,item.s)
  modes(pick?'both':'before')
  prepareJoin(allowed)
}
function show(row,initialKey){
  const result=engine.inspect({way:row[0]})
  item=result
  consistent=!mismatch&&JSON.stringify(brief(result))===JSON.stringify(row)
  $('location').textContent='Weg '+item.way+' · '+fmt(item.s,2)+' m'
  $('street').textContent=item.name
  document.title=item.name+' · Straßenreparatur'
  $('origin').href='pruefen.html?way='+item.way+'&at='+item.s.toFixed(3)
  $('variant').replaceChildren()
  const ranked=[...item.results].sort((a,b)=>Number(b===item.shown)-Number(a===item.shown))
  for(const r of ranked)$('variant').add(new Option(r.title+' · '+(r===item.winner?'Auswahl':r.stage==='ready'?'Alternative':stage[r.stage]),r.key))
  if(!ranked.length)$('variant').add(new Option('Keine geeignete Variante',''))
  $('variant').disabled=!ranked.length
  $('choice').textContent=ranked.length===1?'1 Variante':ranked.length+' Varianten'
  select(initialKey)
  document.querySelector('aside').scrollTop=0
  window.scrollTo(0,0)
}
function matching(){
  const q=clean($('query').value)
  return rows.filter(r=>(filter==='all'||(r[6]==='ready')===(filter==='ready'))&&(!q||clean(r[1]).includes(q)||String(r[0]).includes(q)))
}
function populate(){
  const box=$('results'),list=matching()
  box.replaceChildren()
  for(const r of list){
    const b=button('',()=>{$('picker').close();show(r)})
    const d=document.createElement('div'),id=document.createElement('small'),label=document.createElement('span')
    d.textContent=r[1]
    id.textContent='#'+r[0]+' · '+r[3]+' Varianten'
    label.textContent=stage[r[6]];label.className=r[6]==='ready'?'pass':'warn'
    d.append(id);b.append(d,label);box.append(b)
  }
  if(!list.length)box.textContent='Kein passender Weg.'
  box.scrollTop=0
}
function move(step){
  let list=matching()
  if(!list.some(r=>r[0]===item.way))list=rows
  const index=list.findIndex(r=>r[0]===item.way)
  show(list[(index+step+list.length)%list.length])
}
function stop(message){
  worker?.terminate();worker=null
  $('progress').textContent=message
  $('rerun').textContent='Alle erneut prüfen'
}
function run(){
  if(worker){stop('Prüfung abgebrochen. Der gespeicherte Stand bleibt erhalten.');return}
  $('progress').textContent='Stadtmodell wird geladen …'
  $('rerun').textContent='Abbrechen'
  try{
    worker=new Worker('./repair-worker.mjs',{type:'module'})
    worker.onmessage=e=>{
      const {error,done,total,result}=e.data
      if(error)return stop('Prüfung fehlgeschlagen. Die veröffentlichten Ergebnisse bleiben verfügbar.')
      if(!result){$('progress').textContent=done+' / '+total+' Abschnitte geprüft';return}
      if(JSON.stringify(data)!==JSON.stringify(result)){
        mismatch=true;consistent=false;select(pick?.key)
        stop('Abweichung erkannt. Seite neu laden und Datenstand prüfen.')
      }else stop('Bestätigt · '+totalCount()+' Abschnitte, '+fmt(result.totals.drives)+' Fahrten. Alle Ergebnisse stimmen überein.')
    }
    worker.onerror=()=>stop('Prüfung konnte nicht gestartet werden.')
    worker.postMessage('check')
  }catch{stop('Hintergrundprüfung auf diesem Gerät nicht verfügbar.')}
}
function totalCount(){return fmt(data.totals.sections)}
async function start(){
  const [net,index]=await Promise.all([loadCity(true),fetch('repairs.json',{cache:'no-cache'}).then(r=>r.json())])
  if(index.schema!=='wuppermap/repairs/1'||index.source!==net.meta.sources.streets||!index.rows.length)throw Error('Datenstand')
  city=net;data=index;engine=repairEngine(net)
  rows=[...data.rows].sort((a,b)=>Number(b[6]==='ready')-Number(a[6]==='ready')||a[5]-b[5]||a[0]-b[0])
  $('loading').hidden=true;document.querySelector('main').hidden=false
  view=repairMap($('map'),net)
  const q=new URLSearchParams(location.search)
  const initial=rows.find(r=>r[0]===Number(q.get('way')))
  show(initial??rows.find(r=>r[0]===35111852&&r[6]==='ready')??rows[0],q.get('v'))
  $('toJoin').onclick=()=>{$('join').scrollIntoView();$('neighbour').focus({preventScroll:true})}
  $('neighbour').onchange=clearJoin
  $('compareJoin').onclick=testJoin
  if(initial&&q.has('next')&&!$('join').hidden&&(!q.has('v')||q.get('v')===pick.key)){
    const option=[...$('neighbour').options].find(o=>o.value===q.get('next'))
    if(option){
      option.selected=true
      testJoin()
      $('join').scrollIntoView()
    }else say('Dieser Anschluss ist für den Abschnitt nicht verfügbar.')
  }
  if(!initial&&q.has('way'))say('Abschnitt nicht im Prüflauf. Beispiel geladen.')
  $('all').disabled=false
  $('all').textContent=totalCount()+' Abschnitte'
  const t=data.totals
  $('stats').textContent=fmt(t.candidates)+' Varianten · '+fmt(t.drives)+' Fahrten · '+fmt(t.wheelChecks)+' Radprüfungen'
  const filters=[...document.querySelectorAll('[data-filter]')]
  for(const [i,b] of filters.entries()){
    b.textContent+=' '+[t.sections,t.recommended,t.review][i]
    pressed(b,i===0)
    b.onclick=()=>{filter=b.dataset.filter;for(const x of filters)pressed(x,b===x);populate()}
  }
  $('all').onclick=()=>{populate();$('picker').showModal()}
  $('close').onclick=()=>$('picker').close()
  $('query').oninput=populate
  $('prev').onclick=()=>move(-1);$('next').onclick=()=>move(1)
  $('variant').onchange=e=>select(e.target.value)
  for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>modes(b.dataset.mode)
  $('share').onclick=async()=>{
    try{await navigator.clipboard.writeText(location.href);say('Link zur Variante kopiert.')}
    catch{say('Die aktuelle Adresse enthält die gewählte Variante.')}
  }
  $('apply').onclick=()=>{
    if(!consistent||!pick||pick!==item.winner)return
    try{
      const piece='7'+String(Date.now()).slice(-12)+'-2'
      const slot='line/'+piece
      const value=JSON.stringify(geo(pick.draft))
      sessionStorage.setItem(slot,value)
      location.href='werkstatt.html?way=-1&piece='+piece+'&at='+item.s.toFixed(3)
    }catch{say('Tab-Speicher nicht verfügbar. Nutze das Prüfpaket.')}
  }
  $('pack').onclick=()=>{
    if(consistent&&pick&&pick===item.winner)download('WupperMap-'+item.way+'.zip',bundle(item))
  }
  $('export').onclick=()=>download('Pruefung-'+item.way+'.json',report(item))
  $('batch').onclick=()=>download('WupperMap-Reparaturen.json',data)
  $('rerun').onclick=run
  window.addEventListener('pagehide',e=>{if(worker)stop('Prüfung beendet.');if(!e.persisted)view.dispose()})
}
start().catch(e=>{
  console.error(e);$('loading').hidden=false;document.querySelector('main').hidden=true
  $('loading').textContent='Prüfergebnisse konnten nicht geladen werden. '
  $('loading').append(button('Neu laden',()=>location.reload()))
})
