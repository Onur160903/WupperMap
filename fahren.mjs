import {course,simulate,interpolate,reasons,timeLabel,autoRun,recording,openRecording} from './trial.mjs'
import {display} from './trial-view.mjs'
import {createAudio} from './audio.mjs'
import {loadCity,model,elevation} from './network.mjs'
import {importLine,lineSlot} from './import.mjs'
import {credit,geo,roundPoint} from './draft.mjs'

const $=id=>document.getElementById(id)
const text=(id,value)=>{const el=$(id);if(el.textContent!==String(value))el.textContent=value}
const fmt=(n,d=0)=>n.toLocaleString('de-DE',{maximumFractionDigits:d})
const params=new URLSearchParams(location.search)
const audio=createAudio($('sound'),$('volume'))
const exit=new URL('./',location.href)
for(const key of ['way','from','part','sky','eco','segment','at','piece'])if(params.has(key))
  exit.searchParams.set(key,params.get(key))
$('exit').href=$('overview').href=exit.href
const sky=Math.max(0,['dusk','night','rain'].indexOf(params.get('sky')))
const gap=params.has('gap')
const isDraft=params.get('way')==='-1'
function change(key,value){
  const u=new URL(location.href)
  if(value===null)u.searchParams.delete(key)
  else u.searchParams.set(key,value)
  u.searchParams.delete('auto')
  u.searchParams.delete('review')
  return u.href
}
function download(data){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}))
  a.download='wuppermap-testfahrt.json';a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
let net
async function start(){
  if(!params.has('way')){
    const load=name=>fetch(name).then(r=>{if(!r.ok)throw Error('Strecke fehlt');return r.json()})
    return Promise.all([load('data.json'),load('relief.json')])
  }
  net=await loadCity(true)
  if(isDraft)net=importLine(net,JSON.parse(sessionStorage.getItem(lineSlot(params))))
  return model(net,params)
}

function boot(data,relief){
  const name=data.title||'Westkotter Straße'
  $('street').textContent=name
  document.title=name+' · WupperMap Testfahrt'
  data.eco=params.has('eco')
  data.mode=sky
  const road=data.course=course(data.route,data.width??6,gap)
  const {length,gates}=road
  if(length<2.65){
    text('loading','Dieser Abschnitt ist kürzer als der Radstand. Bitte in der Stadtkarte eine längere Strecke wählen.')
    return
  }
  const view=display(data,relief,$('world'),$('hud'),$('radar'))
  $('camera').hidden=!view.webgl
  const id=[data.timestamp,params.get('way')||'westkotter',params.get('from'),params.get('segment'),data.part||0,sky,length].join('/')
  const key='wm-clean-v1/'+id
  // Only keep the best clean manual sector splits of built-in routes on this device.
  let best
  try{
    if(!gap&&!isDraft){
      const saved=JSON.parse(localStorage.getItem(key))
      if(saved?.length===gates.length&&saved.every(Number.isFinite))best=saved
    }
  }catch{}
  const label=['Abend','Nacht','Regen'][sky]
  text('type',(view.webgl?'':'2D · ')+label+' · '+fmt(length/1000,2)+' km')
  text('goal',gap?'Rechte Spur prüfen':gates.length+(gates.length===1?' Tor':' Tore')+' bis zum Ziel')
  if(gap)text('controlsText','Rechts fehlt ein Stück Fahrbahn. Starte den Testlauf oder gib Gas.')
  else if(matchMedia('(pointer:coarse)').matches)text('controlsText','Gas halten zum Starten. Die Lenkhilfe folgt der Straße.')
  else text('controlsText','W halten zum Starten. Mit A und D lenken, mit S bremsen.')
  for(const s of gates){
    const pin=document.createElement('i');pin.style.left=s/length*100+'%';$('gauge').append(pin)
  }
  for(const b of document.querySelectorAll('[data-sky]')){
    const k=Number(b.dataset.sky)
    b.setAttribute('aria-pressed',String(k===sky))
    b.onclick=()=>{if(k!==sky)location.href=change('sky',['dusk','night','rain'][k])}
  }
  $('gap').href=change('gap',gap?null:'1')
  text('gap',gap?'Ohne Lücke':'Lückentest')
  $('quality').href=change('eco',data.eco?null:'1')
  text('quality',data.eco?'Standardgrafik':'Sparmodus')
  if(data.part+1<data.count){
    const next=new URL(change('part',data.part+1));next.searchParams.delete('at')
    $('next').href=next.href;text('next','Abschnitt '+(data.part+2))
  }
  let sim,phase,overhead=false,automatic=false,raf=0,previous=0,position=0
  let playing=false,samples,badges,notice,record=false,imported=false
  const held=new Set(),pads=new Map()
  const modal=$('panel')
  const touching=key=>held.has(key)||[...pads.values()].includes(key)
  function controls(){
    for(const k of ['gas','brake','left','right'])$(k).classList.toggle('down',touching(k))
    return {auto:automatic,gas:touching('gas'),brake:touching('brake'),
      steer:Number(touching('right'))-Number(touching('left'))}
  }
  function release(){pads.clear();held.clear();controls()}
  function show(msg,warn=false){
    clearTimeout(notice)
    $('alerts').hidden=false;text('alerts',msg)
    $('alerts').classList.toggle('warn',warn)
    notice=setTimeout(()=>$('alerts').hidden=true,1800)
  }
  function paint(car,freeze=false){
    const replay=phase==='review',m=car.s
    const hits=replay?road.contact(car):sim.hits
    const check=hits.find(q=>q.code)
    const gear=Math.min(6,1+Math.floor(car.v/6.4))
    const events=replay?sim.events.filter(e=>e.time<=car.t+.01):sim.events
    const g=replay?gates.filter(q=>q<=m).length:car.gate
    text('timer',timeLabel(car.t))
    text('number',Math.round(car.v*3.6))
    text('gear',car.v>.1?'D'+gear:'N')
    $('arc').setAttribute('stroke-dasharray',Math.round(car.v*3.6)+' 130')
    $('done').style.width=m/length*100+'%'
    text('gates',g+'/'+gates.length)
    text('distance',fmt(Math.max(0,length-m))+' m')
    text('contact',check?reasons[check.code]:phase==='idle'?'Bereit':automatic?'Automatik':overhead?'Draufsicht':'Lenkhilfe')
    $('contact').style.color=check?'#ff8b79':''
    text('findings',events.length?events.length+' Einträge':view.webgl?label+' · '+(data.eco?'Sparmodus':'3D'):label+' · 2D')
    for(let i=0;i<4;i++){
      const p=hits[i]
      $('wheels').children[i].className=p?.code?'bad':p?.hit!=null?'ok':''
    }
    const turn=road.hints.find(q=>q.s>=m-1)
    if(turn&&turn.s-m<160){
      text('corner',fmt(Math.max(0,turn.s-m))+' m')
      text('limit','Kurve '+(turn.curve>0?'rechts':'links'))
      $('direction').setAttribute('d',turn.curve>0?'M5 21V12Q5 8 9 8H20m-6-5 6 5-6 5':'M19 21V12Q19 8 15 8H4m6-5-6 5 6 5')
    }else{
      text('corner',fmt(Math.max(0,(gates[g]??length)-m))+' m')
      text('limit',g>=gates.length-1?'Ziel':'Nächstes Tor')
      $('direction').setAttribute('d','M12 21V4m-7 7 7-7 7 7')
    }
    if(replay){
      text('replayAt',timeLabel(car.t))
      text('replayNote',fmt(m,1)+' m · '+fmt(car.v*3.6)+' km/h')
      $('seek').value=car.t
    }
    view.draw(car,overhead,events,freeze)
  }
  function halt(){
    cancelAnimationFrame(raf);raf=previous=0
    release();audio.travel(false,false)
  }
  function reset(){
    halt()
    sim=simulate(road,sky===2);automatic=false;assisted=false;playing=false;record=imported=false
    phase='idle';badges=0
    document.body.classList.remove('review')
    document.body.classList.add('idle')
    $('intro').hidden=$('menu').disabled=false
    $('replay').hidden=$('flag').disabled=$('alerts').hidden=true
    text('delta','')
    if(best)text('goal','Bestzeit '+timeLabel(best.at(-1)))
    paint(sim.car,true)
  }
  function begin(auto){
    phase='run';automatic=auto
    document.body.classList.remove('idle')
    $('intro').hidden=true;$('flag').disabled=false
    if(sim.car.t===0)audio.effect('start')
    audio.travel(true,sky===2)
    if(auto)show('Testlauf · zum Übernehmen Gas geben')
    previous=0;raf=requestAnimationFrame(loop)
  }
  function loop(now){
    const dt=previous?Math.min(.2,(now-previous)/1000):0
    previous=now
    const gate=sim.car.gate
    const input=controls()
    sim.advance(dt,input)
    const c=sim.car
    audio.drive(c.v,c.brake,c.slip,input.auto?null:input.gas)
    if(c.gate>gate&&!sim.done){
      const split=sim.splits.at(-1)
      if(best&&!automatic){
        const diff=split.time-best[c.gate-1]
        text('delta',(diff>0?'+':'')+fmt(diff,2)+' s')
        $('delta').style.color=diff>0?'#ffab84':'#69f2d4'
      }
      show('Tor '+c.gate+' · '+timeLabel(split.time));audio.effect('check')
    }
    if(sim.events.length>badges){
      const e=sim.events.at(-1);badges=sim.events.length
      show(reasons[e.code]+' · '+fmt(e.s,1)+' m',e.code!=='MARK')
      audio.effect(e.code==='MARK'?'mark':'warn')
    }
    paint(c)
    if(sim.done){
      halt();phase='end'
      if(c.s>=length&&!isDraft&&!gap&&!automatic&&!assisted&&!sim.events.some(e=>e.code!=='MARK')&&(!best||best.at(-1)>c.t)){
        record=true;best=sim.splits.map(q=>q.time)
        try{localStorage.setItem(key,JSON.stringify(best))}catch{}
      }
      audio.effect('finish');panel()
    }else raf=requestAnimationFrame(loop)
  }
  function panel(){
    halt()
    if(phase==='run')phase='pause'
    const finished=phase==='end'
    const report=sim.report()
    const active=phase!=='idle'
    text('status',(imported?'Geladene Fahrt':gap?'Lückentest':automatic?'Automatischer Test':'Testfahrt')+' · '+label)
    text('result',finished?(report.finished?record?'Neue Bestzeit':'Ziel erreicht':imported?'Teilfahrt':'Zeitlimit erreicht'):active?'Pause':'Fahrt einrichten')
    text('summary',name+' · '+fmt(sim.car.s,1)+' / '+fmt(length)+' m'+(data.count>1?' · Abschnitt '+(data.part+1)+'/'+data.count:''))
    text('summaryData',active?timeLabel(sim.car.t)+' · max. '+fmt(report.topKmh)+' km/h · '+fmt(report.faultSeconds,2)+' s mit Befund':'Spurweite 1,60 m · Breite '+fmt(road.width,1)+' m')
    $('next').hidden=!finished||!$('next').hasAttribute('href')
    $('resume').hidden=finished
    text('resume',active?'Weiterfahren':'Zur Strecke')
    $('restart').hidden=!active
    $('results').hidden=!active
    $('tools').hidden=active
    $('fileStatus').hidden=true
    $('save').hidden=imported
    $('watch').disabled=sim.samples.length<2
    $('log').replaceChildren()
    const faults=sim.events.filter(e=>e.code!=='MARK').length
    text('logTitle',faults+' Befunde · '+(sim.events.length-faults)+' Markierungen')
    for(const e of sim.events){
      const b=document.createElement('button')
      b.textContent=reasons[e.code]+(e.wheels.length?' · '+e.wheels.join(' '):'')
      const at=document.createElement('b');at.textContent=fmt(e.s,1)+' m'
      b.append(at);b.onclick=()=>review(e.time)
      $('log').append(b)
    }
    $('splits').replaceChildren()
    for(const split of sim.splits){
      const line=document.createElement('div')
      line.textContent=fmt(split.s)+' m · '+timeLabel(split.time)
      $('splits').append(line)
    }
    $('splits').parentNode.hidden=!sim.splits.length
    if(!modal.open)modal.showModal()
    modal.scrollTop=0
  }
  function resume(){
    if(phase==='end')return
    modal.close()
    if(phase==='pause')begin(automatic)
  }
  function replayAt(t){
    position=Math.min(t,sim.car.t)
    const car=interpolate(samples,position)
    if(playing)audio.drive(car.v,car.brake,car.slip)
    paint(car,true)
    const event=sim.events.find(e=>e.time-.05<=position&&position<=Math.max(e.until||0,e.time+.24))
    if(event)text('replayNote',reasons[event.code]+' · '+fmt(event.s,1)+' m')
  }
  function review(t=0){
    halt();modal.close()
    phase='review';playing=false
    document.body.classList.add('review')
    $('replay').hidden=false
    samples=sim.samples.slice()
    const c=sim.car
    if(samples.at(-1)[0]<c.t)samples.push([c.t,c.s,c.v,c.offset,c.angle,c.steer,+c.brake,c.slip])
    $('seek').max=c.t
    $('pins').replaceChildren()
    for(const e of sim.events){
      const pin=document.createElement('i');pin.style.left=(100*e.time/Math.max(.01,c.t))+'%'
      if(e.code==='MARK')pin.style.background='#ffcb70'
      $('pins').append(pin)
    }
    text('replayPlay','Start')
    replayAt(t)
  }
  function stopReplay(){
    playing=false;halt();text('replayPlay','Start')
  }
  function back(){
    stopReplay();$('replay').hidden=true
    document.body.classList.remove('review')
    phase=sim.done?'end':'pause';paint(sim.car,true);panel()
  }
  function replayLoop(now){
    const sec=previous?(now-previous)/1000:0
    previous=now;replayAt(position+sec)
    if(position>=sim.car.t)stopReplay()
    else raf=requestAnimationFrame(replayLoop)
  }
  $('replayPlay').onclick=()=>{
    if(playing)return stopReplay()
    if(position>=sim.car.t-.005)position=0
    text('replayPlay','Pause');playing=true
    audio.travel(true,sky===2)
    previous=0;raf=requestAnimationFrame(replayLoop)
  }
  $('seek').oninput=e=>{stopReplay();replayAt(+e.target.value)}
  $('save').onclick=()=>download({credit,...recording(sim,data,name,label,automatic,assisted)})
  function inspect(run,loaded=false){
    sim=run;phase='end';imported=loaded;automatic=!loaded
    $('intro').hidden=$('flag').disabled=true
    document.body.classList.remove('idle')
    paint(sim.car,true)
    if(sim.events.length)review(sim.events[0].time)
    else panel()
  }
  $('instant').onclick=()=>inspect(autoRun(road,sky===2))
  $('openRun').onclick=()=>$('recording').click()
  $('recording').onchange=async e=>{
    const file=e.target.files[0];e.target.value=''
    if(!file)return
    try{
      if(file.size>8000000)throw Error('Datei ist größer als 8 MB.')
      const report=JSON.parse((await file.text()).replace(/^\uFEFF/,''))
      if(phase==='idle'&&modal.open)inspect(openRecording(report,data,sky===2),true)
    }catch(error){
      $('fileStatus').hidden=false
      text('fileStatus',error instanceof SyntaxError?'Ungültige JSON-Datei.':error.message)
    }
  }
  $('edit').onclick=async()=>{
    stopReplay()
    const s=interpolate(samples,position).s
    const u=new URL('werkstatt.html',location.href)
    $('edit').disabled=true
    try{
      if(!params.has('way')){
        // The reference uses a cropped 10 m terrain grid. Transfer its sampled
        // profile as offsets from the city grid, preserving the original extent.
        if(!net)net=await loadCity(true)
        const points=data.route.map(([x,y,z])=>{
          const [a,b]=roundPoint([x+data.origin[0]-360000,y+data.origin[1]-5668000])
          return [a,b,z-elevation(net.ground,a,b)]
        })
        const feature=geo({points,width:road.width,name})
        importLine(net,feature)
        sessionStorage.setItem('line',JSON.stringify(feature))
        sessionStorage.removeItem('wm-workshop/-1/')
        u.searchParams.set('way','-1')
      }else{
        for(const k of ['way','from','segment','piece'])if(params.has(k))u.searchParams.set(k,params.get(k))
      }
      u.searchParams.set('at',(s+(data.offset||0)).toFixed(4))
      u.searchParams.set('trace','1')
      location.href=u.href
    }catch{show('Übergabe fehlgeschlagen. Messdaten als JSON sichern.',true)}
    finally{$('edit').disabled=false}
  }
  $('watch').onclick=()=>review(0)
  $('back').onclick=back
  $('menu').onclick=()=>phase==='review'?back():panel()
  $('resume').onclick=resume
  modal.oncancel=e=>{e.preventDefault();resume()}
  $('restart').onclick=()=>{modal.close();reset()}
  $('auto').onclick=()=>{if(phase==='idle')begin(true)}
  $('camera').onclick=()=>{
    overhead=!overhead
    $('camera').setAttribute('aria-pressed',String(overhead))
    if(phase==='review')replayAt(position)
    else paint(sim.car,true)
  }
  $('flag').onclick=()=>{if(phase==='run')sim.mark()}
  function down(key){
    if(modal.open||phase==='review'||phase==='end')return
    if(phase==='idle'&&key==='gas')begin(false)
    if(phase==='run'&&automatic){
      // Mixing automatic and manual inputs disqualifies this run for a best time.
      automatic=false;assisted=true
      show('Fahrzeug übernommen')
    }
    controls()
  }
  let assisted=false
  for(const key of ['left','right','gas','brake']){
    const b=$(key)
    b.onpointerdown=e=>{
      if(e.button!==0)return
      e.preventDefault();b.setPointerCapture(e.pointerId);pads.set(e.pointerId,key);down(key)
    }
    b.onpointercancel=b.onpointerup=b.onlostpointercapture=e=>{pads.delete(e.pointerId);controls()}
    b.oncontextmenu=e=>e.preventDefault()
  }
  const keys={KeyW:'gas',ArrowUp:'gas',KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right',KeyS:'brake',ArrowDown:'brake',Space:'brake'}
  document.addEventListener('keydown',e=>{
    if(modal.open||e.altKey||e.ctrlKey||e.metaKey)return
    if(e.code==='Escape'){e.preventDefault();$('menu').click();return}
    if(e.target.tagName==='INPUT')return
    if(e.code==='KeyC'&&!e.repeat&&!$('camera').hidden)$('camera').click()
    if(e.code==='KeyM'&&!e.repeat)$('flag').click()
    if(!keys[e.code]||phase==='review')return
    if(e.code==='Space'&&e.target.tagName==='BUTTON'&&phase!=='run')return
    e.preventDefault()
    if(!e.repeat){held.add(keys[e.code]);down(keys[e.code])}
  })
  document.addEventListener('keyup',e=>{held.delete(keys[e.code]);controls()})
  function pauseHidden(){
    release()
    if(phase==='run')panel()
    if(phase==='review')stopReplay()
  }
  window.addEventListener('blur',pauseHidden)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseHidden()})
  new ResizeObserver(()=>{
    if(phase==='review')replayAt(position)
    else if(phase!=='run')paint(sim.car,true)
  }).observe($('hud'))
  $('loading').hidden=true
  document.body.classList.add('ready')
  reset()
  if(params.has('review'))inspect(autoRun(road,sky===2))
  else if(params.has('auto'))begin(true)
}

try{boot(...await start())}
catch(e){
  console.error(e)
  $('loading').hidden=false
  text('loading','Strecke nicht verfügbar. Über den Pfeil zurück zur Karte.')
}
