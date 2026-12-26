import {loadCity} from './network.mjs'
import {blank,dist,geo,obj,fromGeo,fromWay,inspectDraft,surroundings,credit} from './draft.mjs'
import {editorMap} from './editor-map.mjs'
import {compareRuns,samePlan} from './tracks.mjs'
import {probeObj} from './mesh.mjs'
import {roadGLB} from './road-glb.mjs'
import {lineSlot} from './import.mjs'
import {runLab} from './lab.mjs'

const $=id=>document.getElementById(id)
const num=(n,k=0)=>n.toLocaleString('de-DE',{maximumFractionDigits:k})
const metres=s=>s>=1000?num(s/1000,2)+' km':num(s,1)+' m'
const labels={GRADE:'Starke Steigung',TURN:'Enger Knick',FOLD:'Fahrbahn überlappt',
  BUILDING:'Gebäude im Verlauf',CLEARANCE:'Höhe weicht ab',HEIGHT_STEP:'Höhensprung',
  NO_SURFACE:'Boden fehlt',SAMPLING_GAP:'Messlücke'}
const tracks={left:'Linke Radspur',right:'Rechte Radspur',center:'Mitte'}
const details={GRADE:'Mehr als 14 % im Geländeprofil',TURN:'Richtungswechsel über 65°',FOLD:'Breite oder Kurve anpassen',
  BUILDING:'Grundriss in der Draufsicht',NO_SURFACE:'Kein Treffer',SAMPLING_GAP:'Abstand über 5,01 m'}
let timer
function tell(text,keep=false){
  clearTimeout(timer)
  $('notice').textContent=text;$('notice').hidden=!text
  if(!keep)timer=setTimeout(()=>$('notice').hidden=true,2800)
}
function download(file,data){
  const blob=data instanceof Uint8Array?new Blob([data],{type:'model/gltf-binary'}):
    new Blob([typeof data==='string'?data:JSON.stringify(data,null,2)],
    {type:typeof data==='string'?'text/plain':'application/json'})
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob);a.download='wuppermap-'+file;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
async function read(file){
  if(!file)throw Error('Bitte beide Dateien auswählen.')
  if(file.size>16000000)throw Error('Maximal 16 MB pro Datei.')
  return JSON.parse((await file.text()).replace(/^\uFEFF/,''))
}
function issueRow(issue,action,prefix=''){
  const b=document.createElement('button'),body=document.createElement('span')
  const small=document.createElement('small'),at=document.createElement('b')
  let extra=details[issue.code]||''
  if(issue.code==='GRADE')extra=num(issue.delta,1)+' % im Profil'
  if(issue.code==='TURN')extra=num(issue.delta,1)+'° Richtungswechsel'
  if(issue.lane)extra=tracks[issue.lane]+(Number.isFinite(issue.delta)?' · '+num(issue.delta,2)+' m':'')
  body.textContent=prefix+labels[issue.code];small.textContent=extra
  at.textContent=metres(issue.s)
  body.append(small);b.append(body,at)
  b.className='issue';b.dataset.index=issue.index
  if(action)b.onclick=action
  else b.disabled=true
  return b
}
function chart(result,index){
  const c=$('profile'),w=c.clientWidth,h=c.clientHeight,d=Math.min(devicePixelRatio,2)
  c.width=w*d;c.height=h*d
  const g=c.getContext('2d')
  g.scale(d,d)
  if(!result||!w||!h)return
  const {route,length,issues}=result
  const lo=Math.min(...route.map(q=>q[2])),hi=Math.max(...route.map(q=>q[2]))
  const pos=i=>[6+route[i][3]/length*(w-12),h-6-(h-15)*(route[i][2]-lo)/Math.max(1,hi-lo)]
  const path=new Path2D()
  for(let i=0;i<route.length;i++)path.lineTo(...pos(i))
  g.lineWidth=1;g.strokeStyle='#52647666'
  for(let i=1;i<10;i++){g.beginPath();g.moveTo(w*i/10,0);g.lineTo(w*i/10,h);g.stroke()}
  const grad=g.createLinearGradient(0,0,0,h)
  grad.addColorStop(0,'#43dfc758');grad.addColorStop(1,'#43dfc700')
  const area=new Path2D(path)
  area.lineTo(w-6,h);area.lineTo(6,h);area.closePath()
  g.fillStyle=grad;g.fill(area)
  g.lineWidth=2;g.strokeStyle='#59e4c9';g.stroke(path)
  for(const a of issues){
    const [x,y]=pos(a.index)
    g.fillStyle='#ff7467';g.beginPath();g.arc(x,y,3.8,0,7);g.fill()
  }
  const [x,y]=pos(index)
  g.strokeStyle='#ffedce';g.lineWidth=1.5;g.beginPath();g.moveTo(x,1);g.lineTo(x,h);g.stroke()
  g.fillStyle='#ffba68';g.beginPath();g.arc(x,y,4.2,0,7);g.fill();g.stroke()
}

function boot(net){
  const context=surroundings(net)
  const params=new URLSearchParams(location.search)
  const source=params.get('way')
  const segment=params.get('segment')==='1'&&source!=='-1'
  const lineKey=lineSlot(params)
  const piece=lineKey==='line'?'':'&piece='+params.get('piece')
  const key='wm-workshop/'+(source||'default')+'/'+(params.get('from')||'')+(segment?'/segment':'')+piece
  const saved=()=>{try{return JSON.parse(sessionStorage.getItem(key))}catch{return null}}
  const original=()=>fromWay(net,source?params:new URLSearchParams('way=240916399'))
  function first(){
    const old=saved()
    if(source==='-1'){
      const line=sessionStorage.getItem(lineKey)
      return old?.line===line?old.draft:fromGeo(net,JSON.parse(line))
    }
    if(old?.points&&Array.isArray(old.points)&&old.points.length<=5000)return old
    return original()
  }
  let draft,problem=''
  try{draft=first()}catch{draft=blank();problem='Entwurf nicht verfügbar. GeoJSON laden oder neu zeichnen.'}
  let selection=0,analysis=null,focus=0,editing=draft.points.length<2
  let before=[],after=[],overlay=null,examined=null
  const view=editorMap(net,context,{
    state:()=>({draft,analysis,selection,focus,examined,
      overlay:editing&&$('showOld').getAttribute('aria-pressed')==='true'?overlay:null}),editing:()=>editing,tell,
    select:i=>select(i,false),locate,edit:()=>panel(true),
    replace:(points,i)=>commit({...draft,points},i)
  })
  function persist(){
    try{
      sessionStorage.setItem(key,JSON.stringify(source==='-1'?{line:sessionStorage.getItem(lineKey),draft}:draft))
      $('saved').textContent='Im Tab gespeichert'
    }catch{$('saved').textContent='Nur im Speicher'}
  }
  function panel(edit){
    editing=edit
    $('editTab').setAttribute('aria-pressed',edit)
    $('checkTab').setAttribute('aria-pressed',!edit)
    $('checkPanel').hidden=edit;$('editPanel').hidden=!edit
    if(!edit)view.tool('pan')
    view.queue()
  }
  function position(){
    const p=analysis?.route[focus]
    $('scrub').value=focus
    $('station').textContent=p?num(p[3])+' m · '+num(analysis.grades[focus],1)+' %':''
    $('meters').textContent=p?num(p[2],1)+' m NHN':''
    $('scrub').setAttribute('aria-valuetext',$('station').textContent+' '+$('meters').textContent)
    chart(analysis,focus)
    for(const b of $('findings').children)b.setAttribute('aria-current',String(+b.dataset.index===focus))
    view.queue()
  }
  function locate(i,center=true,issue=null){
    if(!analysis?.route[i])return
    focus=i
    examined=issue??analysis.issues.find(q=>q.index===i&&q.lane)??analysis.issues.find(q=>q.index===i)
    if(center&&examined){
      const others=analysis.issues.filter(p=>p.index!==i||p.lane!==examined.lane||p.code!==examined.code)
      $('findings').replaceChildren(...[examined,...others].slice(0,3).map(buttonFor))
    }
    let a=i,b=i
    while(!analysis.route[a][4])a--
    while(!analysis.route[b][4])b++
    selection=analysis.route[analysis.route[i][3]-analysis.route[a][3]<=analysis.route[b][3]-analysis.route[i][3]?a:b][4]-1
    pointControls()
    panel(false)
    if(center)view.focus(analysis.route[i],examined?.lane?6:1.6)
    position()
  }
  function pointControls(){
    const p=draft.points[selection]
    $('pointTitle').textContent=p?'Punkt '+(selection+1)+' / '+draft.points.length:'Kein Punkt'
    $('lift').disabled=$('remove').disabled=!p
    $('lift').value=p?p[2]:0
    $('back').disabled=selection===0
    $('forward').disabled=selection>=draft.points.length-1
    $('reverse').disabled=$('insert').disabled=draft.points.length<2
    $('hint').textContent=draft.points.length<2?'Mit dem Stift mindestens zwei Punkte setzen.':'Punkte ziehen oder mit dem Stift verlängern. Die Höhe wird zwischen Punkten angepasst.'
  }
  function select(i,center=true){
    if(!draft.points[i])return
    selection=i;examined=null;panel(true);pointControls()
    if(analysis)focus=analysis.route.findIndex(q=>q[4]===i+1)
    if(center)view.focus(draft.points[i],1.4)
    position()
  }
  function buttonFor(item){
    return issueRow(item,()=>{
      $('allDialog').close()
      locate(item.index,true,item)
    })
  }
  function refresh(){
    let error=''
    analysis=examined=overlay=null
    if(draft.points.length>=2){
      try{analysis=inspectDraft(net,draft,context)}
      catch(e){error=e.message}
    }
    $('name').value=draft.name
    $('width').value=draft.width;$('widthValue').textContent=num(draft.width,1)+' m'
    $('variants').disabled=$('drive').disabled=$('preview').disabled=$('export').disabled=!analysis
    $('undo').disabled=!before.length;$('redo').disabled=!after.length
    $('scrub').max=(analysis?.route.length||1)-1
    $('scrub').disabled=!analysis
    $('distance').textContent=analysis?metres(analysis.length):'–'
    $('gates').textContent=analysis?num(analysis.plan.checkpoints.length):'–'
    $('count').textContent=analysis?num(analysis.checked):'–'
    const issues=analysis?.issues||[]
    $('seeAll').hidden=issues.length<3
    $('issuesCount').textContent=issues.length
    $('headline').textContent=!analysis?'Strecke bearbeiten':issues.length?'Prüfstellen':'Keine Auffälligkeiten'
    $('description').textContent=error||(analysis?
      'Max. Gefälle oder Steigung '+num(Math.abs(analysis.steepest),1)+' % · 3 Spuren am Modell.':
      'Mindestens zwei Punkte im Abstand von insgesamt 5 m setzen.')
    if(error)tell(error)
    $('findings').replaceChildren(...issues.slice(0,3).map(buttonFor))
    focus=Math.max(0,analysis?.route.findIndex(p=>p[4]===selection+1)??0)
    position();pointControls()
    $('compare').disabled=false
    $('example').disabled=!analysis
    $('objArea').hidden=!analysis
    $('restore').hidden=source==='-1'||!!problem
    const previous=before.at(-1)
    if(analysis&&previous?.stats){
      overlay=previous.draft
      const [old,now]=[previous.stats,stats()]
      $('effect').textContent='Hinweise '+old.total+' → '+now.total+' · Überlappungen '+old.folds+' → '+now.folds+
        ' · Spurfehler '+old.tracks+' → '+now.tracks
    }
    $('changeBox').hidden=!overlay
  }
  function stats(){
    return analysis&&{total:analysis.issues.length,folds:analysis.issues.filter(p=>p.code==='FOLD').length,
      tracks:analysis.issues.filter(p=>p.lane).length}
  }
  function commit(next,i=selection){
    if(next.points.length>5000)return tell('Höchstens 5.000 Punkte pro Entwurf.')
    for(const [j,p] of next.points.entries()){
      if(p[0]<100||p[0]>23900||p[1]<100||p[1]>19900)return tell('Außerhalb des Geländerasters.')
      if(j&&dist(p,next.points[j-1])<.05){view.queue();return tell('Doppelter Punkt. Bei Bedarf Magnet ausschalten.')}
    }
    if(JSON.stringify(next)===JSON.stringify(draft)){view.queue();return}
    before.push({draft,selection,stats:stats()})
    if(before.length>70)before.shift()
    after=[];draft=next;selection=Math.max(0,Math.min(i,draft.points.length-1))
    persist();refresh()
  }
  function undo(stack,other){
    if(!stack.length)return
    other.push({draft,selection,stats:stats()})
    const previous=stack.pop()
    draft=previous.draft;selection=previous.selection
    persist();refresh();view.tool(draft.points.length?'pan':'pen')
  }
  $('undo').onclick=()=>undo(before,after)
  $('variants').onclick=()=>runLab(net,context,draft,selection,(next,i)=>{
    commit(next,i);panel(true)
    if(analysis&&draft===next){
      view.focus(draft.points[selection],3)
      $('showOld').setAttribute('aria-pressed','true')
      $('showOld').textContent='Vorher ausblenden'
      view.queue()
      tell('Entwurf aktualisiert · Rückgängig mit dem Pfeil')
    }
  })
  $('redo').onclick=()=>undo(after,before)
  $('checkTab').onclick=()=>panel(false)
  $('editTab').onclick=()=>{panel(true);view.tool('pan')}
  $('showOld').onclick=()=>{
    const display=$('showOld').getAttribute('aria-pressed')!=='true'
    $('showOld').setAttribute('aria-pressed',display)
    $('showOld').textContent=display?'Vorher ausblenden':'Vorher einblenden'
    view.queue()
  }
  $('restore').onclick=()=>{commit(original(),0);view.fit();panel(false)}
  $('scrub').oninput=e=>locate(Number(e.target.value),false)
  $('help').onclick=()=>$('guide').showModal()
  $('seeAll').onclick=()=>{
    const list=$('list'),issues=analysis.issues
    list.replaceChildren()
    function add(start){
      list.append(...issues.slice(start,start+100).map(buttonFor))
      if(issues.length>start+100){
        const more=document.createElement('button')
        more.textContent='Mehr anzeigen'
        more.onclick=()=>{more.remove();add(start+100)}
        list.append(more)
      }
    }
    add(0);$('allDialog').showModal()
  }
  $('name').disabled=false
  $('name').onchange=e=>commit({...draft,name:e.target.value.trim()||'Eigener Entwurf'})
  $('width').oninput=e=>$('widthValue').textContent=num(+e.target.value,1)+' m'
  $('width').onchange=e=>commit({...draft,width:+e.target.value})
  $('back').onclick=()=>select(selection-1)
  $('forward').onclick=()=>select(selection+1)
  $('remove').onclick=()=>commit({...draft,points:draft.points.filter((_,i)=>i!==selection)})
  $('reverse').onclick=()=>commit({...draft,points:[...draft.points].reverse()},draft.points.length-1-selection)
  $('lift').onchange=e=>{
    const z=e.target.valueAsNumber
    if(!Number.isFinite(z)||Math.abs(z)>40){pointControls();return tell('Höhe zwischen −40 und 40 m eingeben.')}
    const points=draft.points.slice(),[x,y]=points[selection]
    points[selection]=[x,y,z]
    commit({...draft,points})
  }
  $('new').onclick=()=>{
    commit(blank(),0);panel(true);view.tool('pen')
    tell('Auf die Karte tippen, um die Straße zu zeichnen.')
  }
  $('load').onclick=()=>$('file').click()
  $('file').onchange=async e=>{
    try{
      const data=await read(e.target.files[0])
      commit(fromGeo(net,data),0)
      view.fit();panel(false)
    }catch(err){tell(err.message)}
    e.target.value=''
  }
  document.addEventListener('keydown',e=>{
    if(e.target.tagName==='INPUT'||document.querySelector('dialog[open]'))return
    if((e.ctrlKey||e.metaKey)&&['y','z'].includes(e.key.toLowerCase())){
      e.preventDefault();$(e.shiftKey||e.key.toLowerCase()==='y'?'redo':'undo').click()
    }else if(e.key==='Delete'&&editing)$('remove').click()
    else if(e.key==='Escape')view.tool('pan')
  })
  $('drive').onclick=$('preview').onclick=e=>{
    try{
      sessionStorage.setItem(lineKey,JSON.stringify(geo(draft)))
      if(!piece)sessionStorage.removeItem('wm-workshop/-1/')
      else persist()
      const at=editing?0:analysis.route[focus][3]
      location.href=(e.currentTarget.id==='drive'?'fahren.html?way=-1&at=':'./?way=-1&car=1&at=')+at.toFixed(4)+piece
    }catch{tell('Tab-Speicher nicht verfügbar. Entwurf als GeoJSON sichern.')}
  }
  $('export').onclick=()=>{
    const count=analysis.issues.length
    $('exportNote').textContent=draft.name+' · '+metres(analysis.length)+' · '+(count===1?'1 Hinweis':count+' Hinweise')+'. Vor dem Einbau in der Engine prüfen.'
    const fold=analysis.issues.find(i=>i.code==='FOLD')
    $('glb').disabled=!!fold
    $('glbNote').textContent=fold?'Fahrbahn bei '+metres(fold.s)+' gefaltet. Kurve korrigieren oder Fahrbahn als OBJ prüfen.':
      '3D-Modell, Kartenursprung und Prüfplan in einer Datei'
    $('downloads').showModal()
  }
  $('glb').onclick=()=>{
    try{download('fahrbahn.glb',roadGLB(analysis,draft.name))}
    catch(e){$('glbNote').textContent=e.message}
  }
  $('geojson').onclick=()=>download('strasse.geojson',geo(draft))
  $('mesh').onclick=()=>download('fahrbahn.obj',obj(analysis))
  $('plan').onclick=()=>download('plan.json',{...analysis.plan,credit})
  $('report').onclick=()=>download('modell.json',{...analysis.run,credit,issues:analysis.issues})
  function delta(result,demo,linked){
    const {added,resolved,persistent,worsened}=result
    $('delta').textContent=(demo?'Simulation · nur rechts fehlt ein Treffer.\n':'')+
      added.length+' neu · '+resolved.length+' behoben · '+persistent.length+' weiterhin vorhanden · '+worsened.length+' verschlechtert.\n'+
      (linked?'Antippen zeigt die Position im Entwurf.':'Kein passender Kartenbezug. Ergebnis nur als Liste.')
    const list=$('changes')
    list.replaceChildren()
    const rows=[...added.map(p=>[p,'Neu']),...resolved.map(p=>[p,'Behoben']),...persistent.map(p=>[p,worsened.includes(p)?'Schlechter':'Weiterhin'])]
    for(const [p,status] of rows.slice(0,100)){
      list.append(issueRow(p,linked?()=>{$('compareDialog').close();locate(p.index);tell(status+' · '+labels[p.code]+' · '+tracks[p.lane])}:null,status+' · '))
    }
    if(rows.length>100)list.append('Die ersten 100 Einträge. Alle Ergebnisse im Download.')
    $('saveDiff').hidden=false
    $('saveDiff').onclick=()=>download('vergleich.json',{credit,simulation:demo,...result})
  }
  let version=0
  function clear(){
    version++
    $('saveDiff').hidden=$('saveRun').hidden=true
    $('saveDiff').onclick=$('saveRun').onclick=null
    $('delta').textContent='';$('changes').replaceChildren()
  }
  $('compare').onclick=()=>{clear();$('objArea').open=false;$('compareDialog').showModal()}
  $('objFile').onchange=async e=>{
    const file=e.target.files[0]
    if(!file)return
    e.target.value=''
    clear()
    const id=version
    try{
      if(file.size>16000000)throw Error('Maximal 16 MB pro Datei.')
      const text=await file.text()
      if(id!==version)return
      const run=probeObj(analysis.plan,text)
      delta(compareRuns(analysis.run,run),false,true)
      $('delta').prepend('OBJ · '+num(run.triangles)+' Dreiecke · '+num(analysis.checked)+' Messungen\n')
      $('saveRun').hidden=false
      $('saveRun').onclick=()=>download('obj-messung.json',{...run,credit})
      $('delta').scrollIntoView({block:'nearest'})
    }catch(error){if(id===version)$('delta').textContent=error.message}
  }
  $('oldRun').onchange=$('newRun').onchange=clear
  $('diff').onclick=async()=>{
    clear()
    const id=version
    try{
      const a=await read($('oldRun').files[0]),b=await read($('newRun').files[0])
      if(id===version)delta(compareRuns(a,b),false,!!analysis&&!!a.plan&&samePlan(analysis.plan,a.plan))
    }catch(e){if(id===version)$('delta').textContent=e.message}
  }
  $('example').onclick=()=>{
    clear()
    const a=analysis.run
    const hits=a.hits.slice()
    const i=Math.floor(hits.length/2)
    hits[i]={...hits[i],right:null}
    delta(compareRuns(a,{...a,hits}),true,true)
  }
  new ResizeObserver(position).observe($('graph'))
  $('notice').hidden=true
  panel(editing);refresh()
  const at=Number(params.get('at'))
  if(analysis&&params.has('at')&&at>=0){
    let index=analysis.route.findIndex(p=>p[3]>=at-1e-4)
    if(params.has('trace')){
      if(index<0)index=analysis.route.length-1
      if(index>0&&Math.abs(analysis.route[index-1][3]-at)<Math.abs(analysis.route[index][3]-at))index--
      tell('Fahrt bei '+num(at,1)+' m · nächster Messpunkt bei '+num(analysis.route[index][3],1)+' m')
    }
    if(index>=0){
      const lane=params.get('lane')
      locate(index,true,analysis.issues.find(p=>p.index===index&&p.lane===lane&&p.code==='CLEARANCE'))
    }
  }
  if(!draft.points.length)view.tool('pen')
  if(params.has('lab')&&analysis)$('variants').click()
  if(problem)tell(problem)
}
$('compare').disabled=true
try{boot(await loadCity(true))}
catch(error){console.error(error);tell('Laden fehlgeschlagen. Bitte die Stadtkarte öffnen oder die Seite neu laden.',true)}
