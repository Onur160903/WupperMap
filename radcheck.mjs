import {loadCity} from './network.mjs'
import {streets,searchStreets,prepareStreet} from './radstrecken.mjs'
import {recordDrive,frameAtTime,frameNear} from './radlauf.mjs'
import {chase} from './radkamera.mjs'
import {inspectWheels,names,shortHit} from './radbild.mjs'
import {timeLabel} from './trial.mjs'

const $=id=>document.getElementById(id)
const text=(el,value)=>{if(el.textContent!==value)el.textContent=value}
const fmt=(n,d=0)=>n.toLocaleString('de-DE',{minimumFractionDigits:d,maximumFractionDigits:d})
const pressed=(button,v)=>button.setAttribute('aria-pressed',String(v))
const page=document.querySelector('main'),query=$('query'),results=$('results')
const params=new URLSearchParams(location.search),views=[$('before'),$('after')]
const types={MISS:'Kein Boden unter dem Rad',OUT:'Rad neben der Fahrbahn',STEP:'Höhensprung am Rad'}
const tips={
  MISS:'Direkt unter diesem Rad fehlt die Fahrfläche. Prüfe, ob die Straße hier eine Lücke oder einen zu engen Rand hat.',
  OUT:'Das Rad ist über den Fahrbahnrand geraten. Prüfe den Kurvenverlauf und die verfügbare Breite.',
  STEP:'Die Fahrfläche liegt mehr als 35 cm über oder unter der erwarteten Höhe. Prüfe überlappende Flächen und das Gefälle.'
}
let net,list,street,proposal,options,drives,side=0,pointers=[0,0],focus=1
let playing=false,raf,prior,elapsed=0,zoom=false,renderer,gl=true
let replay=null,points=[]
const compact=matchMedia('(max-width:830px)'),toggle=document.querySelector('.switch')
function placeToggle(){
  if(compact.matches)document.querySelector('.transport').prepend(toggle)
  else $('note').before(toggle)
}
compact.addEventListener('change',placeToggle)
placeToggle()

function search(){
  const q=query.value.trim(),matches=q?searchStreets(list,q,Infinity):
    [35111852,241095951,139513886].map(id=>list.find(r=>r.way===id)).filter(Boolean)
  const hint=document.createElement('p')
  hint.textContent=!q?'Zum Ausprobieren':matches.length?fmt(matches.length)+' Treffer · Abschnitt wählen':
    'Kein Treffer. Probiere einen kürzeren Namen oder die OSM-Nummer.'
  results.replaceChildren(hint)
  const more=document.createElement('button')
  let shown=0
  function append(){
    const batch=matches.slice(shown,shown+40)
    const buttons=batch.map(resultButton)
    if(shown===0)results.append(more)
    more.before(...buttons)
    if(shown)buttons[0].focus()
    shown+=batch.length
    more.hidden=shown>=matches.length
    text(more,'Weitere Treffer anzeigen · '+fmt(matches.length-shown)+' übrig')
  }
  function resultButton(entry){
    const button=document.createElement('button'),small=document.createElement('small')
    button.textContent=entry.name+' · '+fmt(entry.metres)+' m'
    small.textContent=(entry.near?entry.near+' · ':'')+'OSM '+entry.way
    button.append(small)
    button.onclick=()=>{results.hidden=true;query.value='';query.blur();choose(entry)}
    return button
  }
  more.onclick=append
  append()
  results.hidden=false;results.scrollTop=0
}
query.onfocus=query.oninput=search
query.onclick=()=>{if(results.hidden)search()}
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.finder'))results.hidden=true})
document.querySelector('.finder').onfocusout=e=>{if(!e.currentTarget.contains(e.relatedTarget))results.hidden=true}
document.querySelector('.finder').onkeydown=e=>{
  if(e.key==='Escape'){query.focus();results.hidden=true;return}
  if(e.key==='Enter'&&e.target===query){if(!results.hidden)results.querySelector('button:not([hidden])')?.click();return}
  if(!['ArrowDown','ArrowUp'].includes(e.key))return
  e.preventDefault()
  if(results.hidden)search()
  const items=[query,...results.querySelectorAll('button:not([hidden])')]
  items[(items.indexOf(e.target)+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus()
}

function release(){
  renderer?.dispose()
  renderer=null
}
function halt(){
  playing=false;cancelAnimationFrame(raf)
  if(replay){$('rate').value=replay.rate;$('rate').disabled=false;replay=null}
}
function message(value){
  halt();release()
  page.hidden=true;$('loading').hidden=false;text($('loading'),value)
}
async function choose(entry,variant){
  if(!entry){message('Abschnitt nicht verfügbar oder kürzer als 4 m. Wähle oben eine Straße aus.');return}
  message(entry.name+' wird geprüft …')
  query.disabled=true
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
  try{
    street=entry
    const {before,options:variants}=prepareStreet(net,street.way)
    // Width experiments are explicitly separate from checked repair candidates.
    options=[before,...variants,...[7,8,5].map(width=>({...before,width,key:'width'+width,
      label:'Breite testen · '+width+' m statt 6 m',experiment:true}))]
    const select=$('option')
    select.replaceChildren(...options.slice(1).map(o=>new Option(o.label+(o.winner?' · Empfehlung':''),o.key)))
    if(options.slice(1).some(o=>o.key===variant))select.value=variant
    text($('street'),street.name)
    text($('section'),fmt(street.metres)+' m · OSM '+street.way+(street.structure?' · Brücke oder Tunnel, Höhe unsicher':'')+
      (street.near?' · '+street.near:''))
    document.title=street.name+' · Radcheck · WupperMap'
    $('atlas').href='atlas.html?way='+street.way+'&segment=1'
    measure()
  }catch(error){message(error.message+' Wähle oben einen anderen Abschnitt.')}
  finally{query.disabled=false}
}
function record(option){
  const drive=recordDrive(option.route,{...option,limit:Number($('limit').value),wet:$('weather').value==='wet'})
  // Group consecutive bad ticks. Even the fastest playback cannot skip
  // a one-tick failure or a second wheel joining an existing failure.
  drive.stops=[]
  drive.frames.forEach((f,i)=>{
    const prev=drive.frames[i-1]
    if(f.codes.includes('STOP')||f.hits.some((p,j)=>p.code&&p.code!==prev?.hits[j].code))drive.stops.push(i)
  })
  return drive
}
function measure(keep=false){
  halt();release()
  proposal=options.find(o=>o.key===$('option').value)
  drives=[keep?drives[0]:record(options[0]),record(proposal)]
  const q=new URLSearchParams({way:street.way,v:proposal.key,limit:$('limit').value,weather:$('weather').value})
  history.replaceState(null,'','radcheck.html?'+q)
  $('physics').href='physik.html?'+q
  $('game').href='spieltest.html?'+q
  $('fleet').href='fahrzeugtest.html?'+q
  $('junction').href='knotencheck.html?way='+street.way
  $('cityMap').href='stadtcheck.html?way='+street.way
  $('area').href='gebiet.html?'+new URLSearchParams({way:street.way,n:100,limit:q.get('limit'),weather:q.get('weather')})
  $('details').hidden=!!proposal.experiment
  $('details').href='reparatur.html?'+new URLSearchParams({way:street.way,v:proposal.key})
  page.hidden=false;$('loading').hidden=true
  if(keep){
    side=0;seek(pointers[0],false);selectSide(1)
  }else{
    side=0;restart()
  }
}
function markers(){
  const {frames,stops}=drives[side]
  $('seek').max=frames.length-1
  // Nearby stops share a marker, but each still stops playback.
  const width=$('pins').clientWidth
  let last=-Infinity
  const pins=[]
  for(const i of stops){
    const fraction=i/Math.max(1,frames.length-1)
    if(fraction*width-last<20)continue
    last=fraction*width
    const dot=document.createElement('i')
    dot.textContent='×';dot.style.left=100*fraction+'%'
    pins.push(dot)
  }
  $('pins').replaceChildren(...pins)
}
function seek(index,autoFocus=true){
  const drive=drives[side],f=drive.frames[index]
  pointers[side]=index
  pointers[1-side]=frameNear(drives[1-side],f.s)
  if(autoFocus){
    const prev=drive.frames[index-1]
    const fresh=f.hits.findIndex((p,j)=>p.code&&p.code!==prev?.hits[j].code)
    const bad=f.hits.findIndex(p=>p.code)
    if(fresh>=0)focus=fresh
    else if(bad>=0&&!f.hits[focus].code)focus=bad
  }
  elapsed=f.time
}
function selectSide(next){
  halt()
  if(next!==side)release()
  side=next;zoom=true
  elapsed=drives[side].frames[pointers[side]].time
  markers();paint()
}
function diagnosis(f,pair,ended){
  const {run}=drives[side],hit=f.hits[focus]
  const bad=f.hits.findIndex(p=>p.code),stop=f.codes.includes('STOP')
  const warnings=f.codes.filter(s=>s==='GRIP'||s==='STEER')
  const warning=warnings.map(s=>s==='GRIP'?'Haftgrenze':'Lenkgrenze').join(' und ')
  const count=f.hits.filter(p=>p.hit!==null).length
  let status=playing?'Testfahrt läuft':'Pausiert',title=count+' von 4 Rädern auf der Straße'
  let reason=playing?'Das Auto lenkt selbst und stoppt beim nächsten Fehler.':'Wähle ein Rad oder ziehe den Regler zur gewünschten Stelle.'
  let kind='ok'
  if(bad>=0){
    const wheel=hit.code?focus:bad,code=f.hits[wheel].code
    kind='bad';status='Radfehler'
    title=names[wheel]+' · '+types[code]
    reason=tips[code]+(stop?' Das Auto erreicht das Ziel nicht.':'')
  }else if(stop){
    kind='bad';status='Fahrt beendet';title='Ziel nicht erreicht'
    reason='Der Testfahrer kommt nicht bis zum Ende. An diesem Punkt wurde kein Radfehler gemessen.'
  }else if(ended){
    kind=run.status==='pass'?'ok':'warn';status='Ziel erreicht'
    title=run.status==='pass'?'Fahrt ohne Befund':run.status==='warn'?'Fahrt mit Warnung':'Radfehler auf der Strecke'
    reason=fmt(run.checks)+' Radmessungen. '+(run.status==='pass'?'Alle geprüften Räder hatten Bodenkontakt.':
      run.status==='warn'?'Lenkung oder Haftung war am Limit. Kein Radfehler.':'Mit „Zum Fehler“ springst du zur ersten Problemstelle.')
  }else if(side===1&&pair[0].hits[focus].code&&hit.hit!==null&&Math.abs(pair[0].s-f.s)<1){
    title=names[focus]+' · '+(pair[0].hits[focus].code==='STEP'?'Höhe im Soll':'Wieder Kontakt')
    reason='An dieser Stelle liegt das Rad auf der Fahrfläche. '+(run.status==='pass'?'Diese Fahrt bleibt bis zum Ziel ohne Befund.':'Prüfe auch den weiteren Verlauf.')
  }else if(warning){
    kind='warn';title=warning+' erreicht';reason='Der Testfahrer ist in der Kurve am Limit. Die Radmessung zeigt hier keinen Fehler.'
  }
  $('diagnosis').dataset.kind=kind
  text($('status'),status);text($('where'),fmt(f.s,2)+' m')
  text($('title'),title);text($('reason'),reason)
  for(const [i,p] of f.hits.entries()){
    const b=$('tyres').children[i]
    pressed(b,i===focus);b.dataset.kind=p.code?'bad':p.hit===null?'off':'ok'
    b.setAttribute('aria-label',names[i]+' · '+shortHit(p))
    text(b.firstChild,p.code?'×':p.hit===null?'–':'✓')
  }
  const measurement=hit.reference===null?'außerhalb der Messstrecke':hit.hit===null?'kein Treffer · Soll '+fmt(hit.reference,2)+' m':
    fmt(Math.abs(hit.hit-hit.reference)*100,1)+' cm '+(hit.hit>=hit.reference?'über':'unter')+' Soll'
  text($('measured'),names[focus]+' · '+measurement+(warning?' · '+warning:''))
}
function comparison(pair){
  const gap=Math.abs(pair[0].s-pair[1].s)
  for(const [i,button] of views.entries()){
    pressed(button,i===side)
    text(button.querySelector('small'),(gap>=1&&i!==side?'≈ ':'')+fmt(pair[i].s,2)+' m')
  }
  const outcome=({run,first,frames})=>first<0?(run.status==='pass'?'ohne Befund':'mit Warnung'):
    (frames[first].hits.some(h=>h.code)?'Radfehler':'Abbruch')+' bei '+fmt(frames[first].s,2)+' m'
  const note=proposal.experiment?'Breitenversuch ohne Empfehlung. Vorher '+outcome(drives[0])+', nachher '+outcome(drives[1])+'.':
    (proposal.clean===12?'Alle 12 Modellfahrten ohne Befund. ':proposal.clean+' von 12 Fahrten ohne Befund. Weiter prüfen. ')+
    'Verschiebung bis '+fmt(proposal.shift,2)+' m.'
  text($('note'),gap>=1?'Kein passender Messpunkt. Die Aufnahmen liegen '+fmt(gap,1)+' m auseinander. '+note:note)
}
function draw(pair){
  const f=pair[side]
  if(!zoom&&gl){
    $('world').hidden=false
    renderer??=chase(net,$('world'),drives[side].track,drives[side].run)
    if(!renderer?.draw(f)){gl=false;release()}
  }
  const top=zoom||!gl
  $('world').hidden=top;$('wheels').hidden=!top;$('scale').hidden=!top
  $('view').disabled=!gl
  text($('view'),!gl?'Radansicht · 2D':top?'3D-Fahrt':'Radansicht')
  if(top){
    const visible=Math.abs(pair[0].s-pair[1].s)>=1?[f,f]:pair
    const image=inspectWheels($('wheels'),drives[side].track,visible,side,focus)
    points=image?.points??[]
    if(image)$('scale').style.width=image.scale+'px'
  }
}
function paint(){
  const d=drives[side],at=pointers[side],ended=at===d.frames.length-1
  const pair=drives.map((r,i)=>r.frames[pointers[i]]),f=pair[side]
  text($('side'),side?'Nachher':'Vorher');$('side').dataset.after=!!side
  text($('speed'),fmt(f.kmh)+' km/h')
  text($('distance'),fmt(f.s,2)+' m');text($('total'),'/ '+fmt(d.track.length,1)+' m')
  text($('clock'),timeLabel(f.time))
  $('seek').value=at;$('seek').setAttribute('aria-valuetext',timeLabel(f.time)+' · '+fmt(f.s,2)+' m')
  text($('play'),playing?'Pause':ended?'Neustart':'Weiter')
  text($('fault'),d.first>=0?'Zum Fehler':'Zum Ziel')
  $('replay').hidden=playing||f.time<3
  diagnosis(f,pair,ended);comparison(pair);draw(pair)
}
function loop(now){
  if(!playing)return
  const d=drives[side],at=pointers[side]
  const target=elapsed+Math.max(0,now-prior)*Number($('rate').value)/1000
  prior=now
  const next=Math.min(frameAtTime(d,target),replay?.pair[side]??Infinity)
  const stop=d.stops.find(i=>i>at&&i<=next)
  if(replay&&next===replay.pair[side]&&(stop===undefined||stop===next)){
    const {pair,wheel}=replay
    halt();zoom=true;focus=wheel;pointers=pair;elapsed=d.frames[next].time
  }else if(stop!==undefined){
    halt();zoom=true;seek(stop)
  }else{
    if(next!==at)seek(next,!replay)
    elapsed=target
    if(next===d.frames.length-1)halt()
  }
  if(next!==at||!playing)paint()
  if(playing)raf=requestAnimationFrame(loop)
}
function play(){
  playing=true;paint()
  prior=performance.now();raf=requestAnimationFrame(loop)
}
function restart(){
  halt();focus=1;zoom=false;seek(0);markers()
  if(drives[side].first===0){zoom=true;paint()}else play()
}
$('play').onclick=()=>{
  if(playing){halt();paint()}
  else if(pointers[side]===drives[side].frames.length-1)restart()
  else play()
}
$('reset').onclick=restart
$('replay').onclick=()=>{
  replay={pair:[...pointers],wheel:focus,rate:$('rate').value}
  $('rate').value='1';$('rate').disabled=true
  zoom=false;seek(frameAtTime(drives[side],elapsed-3),false);play()
}
$('seek').oninput=()=>{halt();seek(+$('seek').value);if(drives[side].frames[pointers[side]].hits.some(h=>h.code))zoom=true;paint()}
$('fault').onclick=()=>{
  halt()
  const d=drives[side]
  zoom=d.first>=0;seek(zoom?d.first:d.frames.length-1);markers();paint()
}
$('view').onclick=()=>{zoom=!zoom;paint()}
$('wheels').onclick=e=>{
  const distances=points.map(([x,y])=>Math.hypot(e.offsetX-x,e.offsetY-y))
  const nearest=Math.min(...distances)
  if(nearest<=24)$('tyres').children[distances.indexOf(nearest)].click()
}
for(const [i,button] of views.entries())button.onclick=()=>selectSide(i)
for(const [i,name] of names.entries()){
  const b=document.createElement('button'),icon=document.createElement('b')
  icon.setAttribute('aria-hidden','true')
  b.append(icon,name.replace(' ','\n'))
  b.onclick=()=>{halt();focus=i;zoom=true;paint()}
  $('tyres').append(b)
}
$('option').onchange=()=>measure(true)
$('limit').onchange=$('weather').onchange=()=>measure()
window.addEventListener('resize',()=>{if(drives&&!page.hidden){markers();paint()}})
document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing){halt();paint()}})
if(['30','50','70'].includes(params.get('limit')))$('limit').value=params.get('limit')
if(params.get('weather')==='wet')$('weather').value='wet'
try{
  net=await loadCity(true);list=streets(net);query.disabled=false
  const way=params.has('way')?Number(params.get('way')):35111852
  await choose(list.find(w=>w.way===way),params.get('v'))
}catch(error){message('Stadtdaten konnten nicht geladen werden. '+error.message)}
