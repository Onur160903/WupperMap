import {loadCity} from './network.mjs'
import {createCity} from './freifahrt-stadt.mjs'
import {createCar,stepCar} from './freifahrt-physik.mjs'
import {createFreeScene} from './freifahrt-szene.mjs'
import {home,startOn,firstPose,pickRoad,approach,routeTo,guidance,streetName,scenario,readScenario} from './freifahrt-weg.mjs'
import {cartography,mapDialog} from './freifahrt-karte.mjs'
import {sight,outlines} from './freifahrt-blick.mjs'
import {createAudio} from './audio.mjs'
import {rain} from './drive.mjs'
import {recorder,example} from './freifahrt-probe.mjs'
import {replayPanel,paintFrame} from './freifahrt-zeitlupe.mjs'

const $=id=>document.getElementById(id)
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b))
const km=m=>(m/1000).toFixed(2).replace('.',',')+' km'
const metres=m=>m>=1000?km(m):Math.round(m)+' m'
const speed=v=>Math.round(Math.abs(v)*3.6)
const keys={KeyW:'gas',ArrowUp:'gas',KeyS:'brake',ArrowDown:'brake',
  KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right',Space:'handbrake'}
const kinds={building:'Gebäude',rail:'Leitplanke',boundary:'Kartenrand'}
const cockpit=$('cockpit'),hud=$('hud'),world=$('world'),ctx=hud.getContext('2d')
const settings=$('settings'),picker=$('picker')
const paused=()=>settings.open||picker.open||$('replay').open

function drive(city){
  const audio=createAudio($('sound'),$('volume'))
  const drawMap=cartography(city)
  const eco=matchMedia('(pointer:coarse)').matches||innerWidth<740
  let render=createFreeScene(world,city,eco)
  const query=new URLSearchParams(location.search)
  const shared=location.hash.startsWith('#start=')
  const first=shared?readScenario(city,location.hash):firstPose(city,query)
  if(shared)$('weather').value=first.weather
  let car,start,plan,lastHit,hits,routeCheck,running
  let camera=0,pan={x:0,y:0,z:0,pitch:.32,angle:-.6,range:10.8},drag
  let lastTime,accum=0,request,lastInfo=-1,lastMap=-1,notice
  const history=recorder()
  let demo=null
  const down=new Map()
  const wet=()=>Number($('weather').value)===2

  function tell(text,delay=3000){
    clearTimeout(notice)
    $('message').textContent=text;$('message').hidden=false
    notice=setTimeout(()=>{$('message').hidden=true},delay)
  }
  function navigate(dest){
    if(!dest){plan=null;refresh();return true}
    const path=routeTo(city,car,dest)
    if(!path)return false
    plan=path;routeCheck=car.t+2;refresh()
    return true
  }
  function spawn(p,rescue=false){
    const fresh=createCar(p.x,p.y,p.yaw,city)
    if(!rescue){
      start=p;hits=0;lastHit=null;plan=null
      $('hint').hidden=false
    }else{
      fresh.distance=car.distance
      fresh.t=car.t
    }
    demo=null;$('demo').hidden=true
    car=fresh
    history.clear(rescue)
    history.add(car,{},Number($('weather').value))
    if(plan&&!navigate(plan.dest))navigate(null)
    camera=0;pan.followYaw=car.yaw;accum=0;lastTime=null
    $('message').hidden=true
    refresh()
  }
  function recover(){
    let p
    for(const range of [35,160,650]){
      p=pickRoad(city,car.x,car.y,range)
      if(p)break
    }
    if(!p)p=start
    if(Math.cos(p.yaw-car.yaw)<0)p={...p,yaw:p.yaw+Math.PI}
    // Turning around also swaps the unequal front and rear overhangs.
    const safe=startOn(city,p.road.way,[p.x,p.y],p.yaw)||start
    spawn(safe,true);tell('Wieder auf der Straße · '+streetName(safe.road))
  }
  function contact(hit){
    if(lastHit&&lastHit.kind===hit.kind&&lastHit.id===hit.id&&car.t-lastHit.seen<.7){
      lastHit.seen=car.t
      return
    }
    hits++;lastHit={...hit,seen:car.t}
    history.capture()
    audio.effect('contact')
    tell(kinds[hit.kind]+' · '+speed(hit.speed)+' km/h vor Kontakt')
  }

  function info(){
    const at=city.locate(car.x,car.y)
    const name=at?streetName(at.road):''
    $('street').textContent=at?.onRoad?name:name?'Neben '+name:'Im Gelände'
    $('street').title=$('street').textContent
    $('gear').textContent=car.v<0?'R':car.v>0?'D':'N'
    $('speed').textContent=speed(car.v)
    $('scale').firstElementChild.style.width=Math.max(2,Math.abs(car.v)/36*100)+'%'
    $('odo').textContent=km(car.distance)
    $('hits').textContent=hits+(hits===1?' Kontakt':' Kontakte')
    let turn='',next=''
    if(plan){
      let tip=guidance(plan,car)
      if(tip.off&&car.t>=routeCheck&&at?.onRoad){
        routeCheck=car.t+2
        if(navigate(plan.dest))tip=guidance(plan,car)
      }
      turn=tip.message
      next=streetName(plan.dest.road)+' · '+metres(tip.distance)
      if(tip.arrived){tell('Ziel erreicht · '+streetName(plan.dest.road));plan=null}
    }else if(car.v>=0){
      const cross=approach(city,car)
      if(cross){
        turn=(cross.side==='links'?'↰ ':'↱ ')+Math.round(cross.distance)+' m'
        next=cross.name
      }
    }
    $('nav').hidden=!turn
    $('turn').textContent=turn;$('next').textContent=next
  }
  function draw(){
    const w=hud.clientWidth,h=hud.clientHeight
    const ratio=Math.min(eco?1:1.75,devicePixelRatio)
    if(hud.width!==Math.round(w*ratio)||hud.height!==Math.round(h*ratio)){
      hud.width=Math.round(w*ratio);hud.height=Math.round(h*ratio)
    }
    ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h)
    const recent=lastHit&&car.t-lastHit.seen<3?lastHit:null
    if(render){
      const view=sight(city,car,w,h,camera,pan)
      render(view,car,Number($('weather').value))
      if($('debug').checked)outlines(ctx,city,car,view,recent)
    }else drawMap(world,{x:car.x,y:car.y,scale:camera===1?2:6},car,plan,null,recent,true)
    if(wet())rain(ctx,w,h,car.t*1000,eco)
    if(car.t-lastMap>.08||!moving()){
      const scale=clamp($('mini').clientWidth/(155+Math.abs(car.v)*6),.42,1.52)
      drawMap($('mini'),{x:car.x,y:car.y,scale},car,plan,null,recent)
      lastMap=car.t
    }
    if(car.t-lastInfo>.075||!moving()){info();lastInfo=car.t}
  }

  function moving(){return demo!==null||down.size||car.v!==0||car.steer!==0||car.brake||car.settling}
  function tick(now){
    request=null
    if(paused()||document.hidden)return
    if(moving()){
      let input={wet:wet()}
      if(down.size&&demo!==null){demo=null;$('demo').hidden=true}
      for(const key of down.values())input[key]=true
      accum+=lastTime===null?1/90:clamp((now-lastTime)/1000,0,.12)
      while(accum>=1/90){
        if(demo!==null)input=demo.kind==='abbiegen'?example(demo.tick++):{gas:true,left:true}
        const hit=stepCar(car,input,city)
        // Dampen the chase camera at simulation speed, also on slow displays.
        const lag=car.yaw-pan.followYaw
        pan.followYaw+=Math.atan2(Math.sin(lag),Math.cos(lag))*.075
        history.add(car,input,Number($('weather').value))
        if(hit)contact(hit)
        accum-=1/90
        if(demo!==null&&(hit||demo.tick>600&&car.v===0||car.t>12)){
          demo=null;$('demo').hidden=true
          if(hit){
            freeze();draw();showContact()
            return
          }
          tell(car.t>12?'Vorführung beendet.':'Wuppermannstraße erreicht · Du fährst jetzt selbst.')
          break
        }
      }
      if(car.distance>.3)$('hint').hidden=true
      audio.travel(true,wet());running=true
      const scrub=Math.max(0,Math.abs(car.ay)/(input.wet?7:10)-.4)*1.5
      audio.drive(Math.abs(car.v),car.brake,scrub,!!input.gas)
    }
    draw()
    if(moving()){lastTime=now;if(!request)request=requestAnimationFrame(tick)}
    else stop()
  }
  function refresh(){
    lastInfo=-1;lastMap=-1
    if(!request&&!paused()&&!document.hidden)request=requestAnimationFrame(tick)
  }
  function stop(){
    if(request)cancelAnimationFrame(request)
    request=null;lastTime=null;accum=0
    if(running)audio.travel(false,false)
    running=false
  }
  function release(){
    down.clear();drag=null
    document.querySelectorAll('#pedals .down').forEach(b=>b.classList.remove('down'))
  }
  function freeze(){stop();release()}
  function pause(){
    if(paused())return
    freeze()
    $('report').textContent=km(car.distance)+' gefahren · '+$('hits').textContent+
      (lastHit?' · Zuletzt '+kinds[lastHit.kind]+' bei '+speed(lastHit.speed)+' km/h':'')
    $('collision').hidden=!history.clip
    $('share').open=false
    link()
    settings.showModal()
  }
  function link(){
    $('permalink').value=location.origin+location.pathname+scenario(start,plan?.dest,$('weather').value)
    $('copied').textContent=''
  }
  $('permalink').onclick=e=>e.target.select()
  $('copy').onclick=async()=>{
    const field=$('permalink')
    try{
      await navigator.clipboard.writeText(field.value)
      $('copied').textContent='Link kopiert'
    }catch{
      field.select()
      $('copied').textContent='Kopiere den markierten Link.'
    }
  }
  const choose=mapDialog(city,drawMap,()=>car,()=>plan,spawn,navigate)
  function showMap(){if(!paused()){freeze();demo=null;$('demo').hidden=true;choose()}}
  function changeCamera(){
    camera=(camera+1)%(render?4:2)
    tell((render?['Verfolgerkamera','Vogelperspektive','Freie Kamera · ziehen zum Drehen','Motorhaube']:['Nahansicht','Übersicht'])[camera],1600)
    refresh()
  }

  $('camera').onclick=changeCamera
  $('pause').onclick=pause
  $('map').onclick=$('locator').onclick=showMap
  $('recover').onclick=()=>{recover();settings.close()}
  $('resume').onclick=()=>settings.close()
  $('restart').onclick=()=>{
    const dest=plan?.dest
    spawn(start)
    if(dest&&!navigate(dest))tell('Vom Start aus ist das Ziel nicht verbunden.')
    settings.close()
  }
  const review=replayPanel(city,history,
    (sample,hit,reference)=>paintFrame(city,world,ctx,render,drawMap,sample,hit,reference),
    ()=>{draw();pause()})
  function showContact(){review('Original · '+kinds[lastHit.kind]+' · '+speed(lastHit.speed)+' km/h')}
  $('review').onclick=showContact
  function demonstration(kind){
    $('weather').value='3'
    spawn(kind==='leitplanke'?startOn(city,241095951):home(city));settings.close()
    demo={kind,tick:0};$('demo').hidden=false
  }
  $('junction').onclick=()=>demonstration('abbiegen')
  $('wallDemo').onclick=()=>demonstration('haus')
  $('railDemo').onclick=()=>demonstration('leitplanke')
  $('weather').onchange=()=>{demo=null;$('demo').hidden=true;link()}
  $('guard').onclick=()=>{spawn(startOn(city,241095951));settings.close();tell('Gas geben und nach links lenken.',4000)}
  for(const dialog of [settings,picker]){
    dialog.querySelector('.close').onclick=()=>dialog.close()
    dialog.addEventListener('close',refresh)
  }
  const touch=$('touch')
  touch.checked=matchMedia('(any-pointer:coarse)').matches||innerWidth<=680
  touch.onchange=()=>{cockpit.classList.toggle('touch',touch.checked);refresh()}
  touch.onchange()
  for(const b of document.querySelectorAll('#pedals button')){
    b.onpointerdown=e=>{
      e.preventDefault();b.setPointerCapture(e.pointerId)
      down.set(e.pointerId,b.dataset.key);b.classList.add('down');refresh()
    }
    b.onpointerup=b.onpointercancel=b.onlostpointercapture=e=>{
      down.delete(e.pointerId);b.classList.remove('down')
    }
    b.oncontextmenu=e=>e.preventDefault()
  }
  window.addEventListener('keydown',e=>{
    if(paused()||e.metaKey||e.ctrlKey||e.altKey)return
    if(e.code in keys){
      e.preventDefault()
      if(!e.repeat){down.set(e.code,keys[e.code]);refresh()}
    }else if(!e.repeat){
      const action={Escape:pause,KeyP:pause,KeyM:showMap,KeyC:changeCamera,KeyR:recover}[e.code]
      if(action){e.preventDefault();action()}
    }
  })
  window.addEventListener('keyup',e=>down.delete(e.code))
  window.addEventListener('blur',()=>{if(moving())pause();else release()})
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){if(moving())pause();freeze()}
    else refresh()
  })
  window.addEventListener('resize',refresh)
  window.addEventListener('pagehide',freeze)
  window.addEventListener('pageshow',refresh)
  // Opening a different drive in the same tab can be a fragment-only visit.
  window.addEventListener('hashchange',event=>{
    if(location.hash.startsWith('#start=')||new URL(event.oldURL).hash.startsWith('#start='))location.reload()
  })
  hud.onpointerdown=e=>{
    if(!render)return
    hud.setPointerCapture(e.pointerId)
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,...pan}
  }
  hud.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return
    camera=2;pan.angle=drag.angle-(e.clientX-drag.x)*.009
    pan.pitch=clamp(drag.pitch+(e.clientY-drag.y)*.006,.04,1.5)
    refresh()
  }
  hud.onlostpointercapture=()=>{drag=null}
  hud.onwheel=e=>{
    if(!render)return
    e.preventDefault();camera=2;pan.range=clamp(pan.range+Math.sign(e.deltaY),7.2,38);refresh()
  }
  world.addEventListener('webglcontextlost',e=>{e.preventDefault();pause();tell('3D unterbrochen. Bei Bedarf die Seite neu laden.')})
  world.addEventListener('webglcontextrestored',()=>{
    render=createFreeScene(world,city,eco);refresh()
  })
  spawn(first.start)
  if(first.invalid)tell('Ungültiger Link oder Straße belegt. Start auf '+streetName(start.road)+'.')
  else if(first.dest&&!navigate(first.dest))tell('Zwischen diesen Straßen gibt es keine durchgehende Route.')
  else if(!shared&&['abbiegen','haus','leitplanke'].includes(query.get('demo')))demonstration(query.get('demo'))
  if(!render){
    $('debug').parentNode.hidden=true
    tell('WebGL fehlt · Fahrt in der Kartenansicht',6500)
  }
  cockpit.dataset.view=render?'3d':'2d'
  cockpit.hidden=false
  draw()
  $('loading').hidden=true
  document.fonts.ready.then(refresh)
}

try{
  const net=await loadCity(true)
  $('progress').textContent='Straßen und Gebäude werden aufgebaut …'
  drive(createCity(net))
}catch(error){
  console.error(error)
  $('progress').textContent='Die Fahrt konnte nicht geladen werden. Bitte die Seite über HTTP neu öffnen.'
  $('back').hidden=false
}
