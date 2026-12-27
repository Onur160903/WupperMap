import {bachstrasse,manual,replay,report,wheelTrace} from './nahtfahrt-core.mjs'
import {loadCity} from './network.mjs'
import {viewer} from './nahtfahrt-view.mjs'
import {frameAtTime} from './radlauf.mjs'
import {names,shortHit} from './radbild.mjs'
import {timeLabel,wheels} from './trial.mjs'

const $=id=>document.getElementById(id)
const num=(n,k=2)=>n.toLocaleString('de-DE',{maximumFractionDigits:k,minimumFractionDigits:k})
const metre=s=>num(s)+' m'
const time=t=>num(t)+' s'
const state=(el,text)=>{if(el.textContent!==text)el.textContent=text}
function save(name,body,type='application/json'){
  const url=URL.createObjectURL(new Blob([type==='application/json'?JSON.stringify(body,null,2):body],{type}))
  const a=document.createElement('a')
  a.href=url;a.download='bachstrasse-'+name;a.click()
  setTimeout(()=>URL.revokeObjectURL(url),2000)
}

function protocol(result,choose,current){
  const {before,after,rows,seam}=result
  const passes=side=>rows.filter(r=>r[side].status==='pass').length
  const total=rows.reduce((n,r)=>n+r.after.checks,0)
  $('finding').textContent='Der Testfahrer schafft auf der alten Fahrbahn '+passes('before')+' von '+rows.length+' Fahrten fehlerfrei. Auf der verbundenen Strecke sind es '+passes('after')+' von '+rows.length+' bei '+num(total,0)+' Radprüfungen. Die Strecke wächst von '+metre(before.length)+' auf '+metre(after.length)+'. Alle ursprünglichen Kartenpunkte bleiben erhalten.'
  $('gap').textContent=metre(seam.rightOpen)
  $('glb').onclick=()=>save('verbunden.glb',result.bytes,'model/gltf-binary')
  const cells=rows.map(({before:a,after:b},i)=>{
    const row=$('matrix').insertRow(),spec=(b.reverse?'Zurück':'Hin')+' · '+(b.wet?'nass':'trocken')
    row.insertCell().textContent=spec
    const button=document.createElement('button')
    button.textContent=b.limit
    button.setAttribute('aria-label',spec+' mit '+b.limit+' km/h anzeigen')
    button.onclick=()=>{
      choose(i)
      $('screen').scrollIntoView({block:'start'})
      $('play').focus({preventScroll:true})
    }
    row.insertCell().append(button)
    const fault=row.insertCell()
    fault.textContent=a.first?metre(a.first.s):'–'
    if(a.first)fault.className='bad'
    const finish=row.insertCell()
    finish.textContent=b.finished?time(b.elapsed):'Stopp'
    finish.className=b.status==='pass'?'good':'bad'
    const physics=row.insertCell()
    physics.textContent='…'
    return physics
  })
  const results=[]
  let worker
  const finish=message=>{
    worker?.terminate()
    $('physics').textContent=message
    $('json').disabled=false
  }
  $('json').onclick=()=>save('protokoll.json',{...report(result),pilotTrace:wheelTrace(result,current()),
    cannon:{profile:'reference',hz:120,complete:results.length===rows.length,results}})
  const unavailable=()=>finish('Die zusätzliche Federungsprüfung ist unvollständig. Das Protokoll enthält nur vorliegende Messwerte.')
  $('physics').textContent='Cannon prüft dieselbe Fahrbahn mit Federung …'
  try{
    worker=new Worker(new URL('./nahtfahrt-worker.mjs',import.meta.url),{type:'module'})
    worker.onerror=unavailable
    worker.onmessage=({data:{index,result:test,error}})=>{
      if(error){unavailable();return}
      results[index]=test
      const cell=cells[index],pass=test.status==='pass'
      cell.textContent=pass?time(test.seconds):test.finished?'Kontaktfehler':'Stopp'
      cell.className=pass?'good':'bad'
      if(index+1===rows.length){
        const full=results.filter(t=>t.status==='pass').length
        const hits=results.reduce((n,t)=>n+t.checks,0)
        finish('Mit Federung schafft der Referenzwagen '+full+' von '+rows.length+' Fahrten ohne Kontaktverlust oder Berührung des Unterbodens. Cannon hat dafür '+num(hits,0)+' Radmessungen am exportierten Modell durchgeführt.')
      }
    }
    const {route,length,triangles}=after
    worker.postMessage({after:{route,length,triangles},specs:rows.map(r=>r.after)})
  }catch{unavailable()}
}

function init(result){
  let pair,mode='split',playing=false,cursor=0,stopAt=0,driver,pose,raf=0,prior=0
  const draw=viewer(result,$('view'),$('map'),i=>{selectWheel(i);render()})
  const buttons=[...document.querySelectorAll('[data-mode]')]
  const keys=[...document.querySelectorAll('[data-key]')]
  const wheelButtons=[...document.querySelectorAll('[data-wheel]')]
  let selected=1
  function selectWheel(i){
    selected=i
    wheelButtons.forEach((b,k)=>b.setAttribute('aria-pressed',String(i===k)))
  }
  wheelButtons.forEach((b,i)=>b.onclick=()=>{selectWheel(i);render()})
  const pressed=new Set()
  const clear=()=>{pressed.clear();keys.forEach(k=>k.classList.remove('down'))}
  const manualMode=()=>mode==='manual'
  const finish=()=>pair.after.run.elapsed
  const clock=$('clock')
  const elements=['A · Original','B · Verbunden'].map(label=>{
    const block=document.createElement('div')
    block.className='block'
    const head=document.createElement('div'),name=document.createElement('b'),value=document.createElement('span')
    const summary=document.createElement('strong'),probe=document.createElement('div')
    const predicted=document.createElement('span'),actual=document.createElement('span'),separator=document.createElement('i')
    separator.textContent=' · '
    probe.append(predicted,separator,actual)
    probe.className='probe'
    name.textContent=label;head.append(name,value);block.append(head,summary,probe);$('contacts').append(block)
    return {block,value,summary,predicted,separator,actual}
  })
  function updateBlock(i,f){
    const {block,value,summary,predicted,separator,actual}=elements[i]
    const hits=f.hits.filter(h=>h.reference!==null),bad=f.hits.findIndex(h=>h.code),p=f.hits[selected]
    const faults=wheels.filter((_,k)=>f.hits[k].code)
    state(value,metre(f.s))
    const fault=faults.length>1?faults.join(' + ')+' · '+(faults.length===f.hits.filter(h=>h.code==='MISS').length?'Kein Kontakt':'Radfehler'):
      bad>=0?names[bad]+' · '+shortHit(f.hits[bad]):''
    state(summary,fault||(hits.length===4?'4 Räder am Boden':hits.length+' Räder geprüft'))
    state(predicted,wheels[selected]+' · '+(p.reference===null?'Keine Referenz':'Soll '+metre(p.reference)))
    separator.hidden=p.reference===null
    state(actual,p.reference===null?'':p.hit===null?'Kein Treffer':'Ist '+metre(p.hit))
    block.className='block '+(bad>=0?'bad':hits.length===4?'good':'')
  }
  const reading=f=>num(f.kmh,0)+' km/h · '+time(f.time)
  function render(){
    const run=manualMode(),at=Math.min(stopAt,cursor)
    const a=pair.before.frames[frameAtTime(pair.before,at)]
    const b=run?pose:pair.after.frames[frameAtTime(pair.after,cursor)]
    draw(a,b,mode,$('wire').checked,selected)
    state($('a-data'),reading(mode==='split'?a:b))
    state($('b-data'),run?'Kurvenziel '+num(b.target,0)+' km/h':mode==='ghost'?'A · '+time(a.time):reading(b))
    state($('station'),metre(b.s))
    updateBlock(0,a);updateBlock(1,b)
    if(run){
      state($('pause'),driver.sim.done?'Beendet':playing?'Pause':'Weiter')
      $('pause').disabled=driver.sim.done
      state($('stage'),driver.sim.done?'Fahrt beendet':'Deine Fahrt')
      const first=driver.sim.events[0]
      state($('note'),driver.sim.done?(driver.sim.car.s===result.after.length?'Ziel nach '+timeLabel(b.time)+'.':'Zeitlimit erreicht.')+
        (first?' Erster Fehler bei '+metre(first.s)+'.':' Kein gemeldeter Radfehler.'):
        first?'Erster Radfehler bei '+metre(first.s)+' ('+first.wheels.join(', ')+').':'Halte Gas gedrückt. Bremse vor der Kehre auf das angezeigte Kurvenziel ab.')
      return
    }
    clock.value=b.time
    state($('time'),timeLabel(b.time))
    state($('play'),playing?'Pause':cursor===0||cursor>=finish()?'Starten':cursor===stopAt?'Weiterfahren':'Abspielen')
    const stopped=cursor>=stopAt
    state($('stage'),cursor>=finish()?'Im Ziel':stopped?'Die Kehre':'Anfahrt')
    state($('note'),cursor>=finish()?'B erreicht nach '+time(finish())+' das Ziel. A steht am ersten Radfehler.':
      stopped?'A stoppt beim ersten Radfehler. B fährt auf der neuen Linie weiter.':'Beide starten gleichzeitig. Beim ersten Radfehler hält das Bild an.')
  }
  function pause(){
    cancelAnimationFrame(raf);raf=0;playing=false;clear();render()
  }
  function tick(now){
    raf=0
    const dt=Math.max(0,Math.min(.1,(now-prior)/1000))
    prior=now
    if(manualMode()){
      if(!pose.time&&!pressed.has('w'))return
      pose=driver.step(dt,{gas:pressed.has('w'),brake:pressed.has('s'),
        steer:Number(pressed.has('d'))-Number(pressed.has('a'))})
      if(driver.sim.done){pause();return}
    }else{
      const next=cursor+dt*($('slow').checked?.25:1)
      if(cursor<stopAt&&next>=stopAt){cursor=stopAt;pause();return}
      cursor=Math.min(finish(),next)
      if(cursor>=finish()){pause();return}
    }
    render()
    raf=requestAnimationFrame(tick)
  }
  function play(){
    if(playing||manualMode()&&driver.sim.done)return
    if(!manualMode()&&cursor>=finish())cursor=0
    playing=true;prior=performance.now();render()
    if(!manualMode()||pose.time)raf=requestAnimationFrame(tick)
  }
  function resetManual(){
    cancelAnimationFrame(raf);raf=0;playing=false;clear()
    driver=manual(pair);pose=driver.step(0,{})
    play()
  }
  function switchMode(next){
    cancelAnimationFrame(raf);playing=false;clear();mode=next
    const run=manualMode(),single=mode!=='split'
    $('manual').hidden=!run;$('replay').hidden=run
    $('speed').disabled=run
    $('screen').classList.toggle('single',single)
    $('left').textContent=single?'B · Verbunden':'A · Original'
    $('right').hidden=run
    $('right').textContent=single?'A · Geist':'B · Verbunden'
    elements[0].block.hidden=run
    $('hint').textContent=run?'WASD oder Pfeiltasten steuern Gas, Bremse und Lenkung. Die Spurhilfe zentriert dich. In der freien Fahrt gilt kein Tempolimit.':
      single?'Der helle Geist zeigt A auf dem Asphalt von B. Jeder Wagen folgt seiner eigenen Linie.':'Tippe auf ein Rad, um die Höhen zu vergleichen. Rot bedeutet Radfehler, Grün steht für Kontakt.'
    buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)))
    if(run)resetManual()
    else render()
  }
  function choose(index){
    pair=replay(result,index)
    const {reverse,wet,limit}=pair.spec
    $('direction').value=+reverse
    $('weather').value=+wet
    $('speed').selectedIndex=[30,50,70].indexOf(limit)
    stopAt=pair.before.frames[pair.before.first]?.time??pair.before.run.elapsed
    selectWheel(Math.max(0,pair.before.frames[pair.before.first]?.hits.findIndex(h=>h.code)??0))
    cursor=stopAt
    clock.max=finish()
    ;[...$('matrix').rows].forEach((row,i)=>{
      row.classList.toggle('current',i===index)
      row.querySelector('button').setAttribute('aria-current',String(i===index))
    })
    switchMode(mode)
    const url=new URL(location.href)
    url.searchParams.set('fahrt',index+1)
    history.replaceState(null,'',url)
  }

  buttons.forEach(b=>b.onclick=()=>{if(mode!==b.dataset.mode)switchMode(b.dataset.mode)})
  $('wire').onchange=render
  for(const id of ['direction','weather','speed']){
    $(id).onchange=()=>choose(6*Number($('direction').value)+3*Number($('weather').value)+$('speed').selectedIndex)
  }
  $('play').onclick=$('pause').onclick=()=>playing?pause():play()
  $('again').onclick=resetManual
  $('reset').onclick=()=>{cursor=0;pause()}
  $('bend').onclick=()=>{pause();cursor=Math.max(0,stopAt-2.5);play()}
  $('fault').onclick=()=>{cursor=stopAt;pause()}
  $('save').onclick=()=>save('eigene-fahrt.json',{...driver.sim.report(),reverse:pair.spec.reverse,route:'Bachstraße · verbunden'})
  clock.oninput=()=>{cursor=+clock.value;pause()}

  const arrows={ArrowUp:'w',ArrowDown:'s',ArrowLeft:'a',ArrowRight:'d'}
  const key=(id,down)=>{
    if(!manualMode()||!playing)return
    if(down)pressed.add(id)
    else pressed.delete(id)
    if(!pose.time&&id==='w'&&down&&!raf){
      prior=performance.now()
      raf=requestAnimationFrame(tick)
    }
    keys.find(k=>k.dataset.key===id).classList.toggle('down',down)
  }
  for(const type of ['keydown','keyup'])window.addEventListener(type,e=>{
    if(!manualMode()||type==='keydown'&&(e.ctrlKey||e.altKey||e.metaKey||e.target.matches('select,input')))return
    const id=arrows[e.key]||e.key.toLowerCase()
    if(!['w','a','s','d'].includes(id))return
    e.preventDefault();key(id,type==='keydown')
  })
  keys.forEach(k=>{
    k.onpointerdown=e=>{k.setPointerCapture(e.pointerId);key(k.dataset.key,true)}
    k.onlostpointercapture=()=>key(k.dataset.key,false)
    k.oncontextmenu=e=>e.preventDefault()
  })
  window.addEventListener('blur',()=>{if(playing)pause()})
  $('lab').hidden=false;$('load').hidden=true
  protocol(result,i=>{if(manualMode())mode='split';choose(i)},()=>pair)
  const selection=Number(new URLSearchParams(location.search).get('fahrt'))-1
  choose(Number.isInteger(selection)&&result.rows[selection]?selection:1)
  new ResizeObserver(render).observe($('screen'))
  document.fonts.ready.then(render)
}

try{
  init(bachstrasse(await loadCity(true)))
}catch(error){
  $('lab').hidden=true;$('load').hidden=false
  $('load').textContent='Teststrecke nicht verfügbar. '+error.message+' Bitte lade die Seite über den lokalen Webserver oder GitHub Pages.'
  console.error(error)
}
