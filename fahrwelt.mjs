import {createScene} from './scene.mjs'
import {viewFor} from './trial-view.mjs'
import {pose, wheels, reasons} from './trial.mjs'
import {rain} from './drive.mjs'
import {inspectWheels,names} from './radbild.mjs'
import {orbit,run,street} from './fahrwelt-core.mjs'

const $=id=>document.getElementById(id)
const hud=$('hud'),camera=$('camera'),weather=$('weather'),go=$('go'),jump=$('jump')
const auto=$('auto'),wire=$('wire'),touch=$('touch')
const keys=new Set(),query=new URLSearchParams(location.search)
const number=(n,k=0)=>n.toLocaleString('de-DE',{minimumFractionDigits:k,maximumFractionDigits:k})
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))
const initial=()=>({angle:-.81,pitch:.268,range:7.6,x:0,y:0,z:0})
let comparing=false
let gap=query.get('gap')==='1',pan=initial(),anchor,drag
let data,relief,render,drive,track,playing=false,last=0,frames=0,since=0,raf=0,stopped=null
const slots=wheels.map(w=>{
  const slot=document.createElement('div')
  const label=document.createElement('b')
  label.textContent=w
  slot.append(label,document.createTextNode(''))
  $('wheels').append(slot)
  return slot
})
function ctx(canvas){
  const w=canvas.clientWidth,h=canvas.clientHeight,r=Math.min(devicePixelRatio,2)
  if(canvas.width!==Math.round(w*r)||canvas.height!==Math.round(h*r)){
    canvas.width=Math.round(w*r);canvas.height=Math.round(h*r)
  }
  const c=canvas.getContext('2d')
  c.setTransform(r,0,0,r,0,0)
  c.clearRect(0,0,w,h)
  return c
}

// North-up moving detail map, with actual surrounding street lines.
function map(car){
  const plan=$('plan'),c=ctx(plan),w=plan.clientWidth,h=plan.clientHeight
  const factor=h/305
  c.save();c.translate(w*.5,h*.7);c.scale(factor,-factor);c.translate(-car.x,-car.y)
  c.lineCap=c.lineJoin='round'
  for(const [lines,color,size] of [[data.roads,'#c6cfd1',2],[data.major,'#fff',5],[[data.route],'#193ee1',4]]){
    c.strokeStyle=color;c.lineWidth=size/factor;c.beginPath()
    for(const line of lines){
      c.moveTo(...line[0].slice(0,2))
      for(const [x,y] of line)c.lineTo(x,y)
    }
    c.stroke()
  }
  c.translate(car.x,car.y);c.rotate(-car.yaw);c.scale(1/factor,1/factor)
  c.fillStyle='#ff752b';c.strokeStyle='#142045';c.lineWidth=2.3
  c.beginPath();c.moveTo(0,14);c.lineTo(9,-9);c.lineTo(0,-5);c.lineTo(-9,-9);c.closePath();c.fill();c.stroke()
  c.restore()
  const next=track.junctions.find(j=>j.station>car.s+1)
  const text=next?next.name+' · '+number(next.station-car.s)+' m':'Ziel · '+number(track.length-car.s)+' m'
  c.fillStyle='#f8f8f3';c.font='bold 12px Manrope,sans-serif'
  c.fillRect(6,6,c.measureText(text).width+14,23);c.fillStyle='#13161c';c.fillText(text,13,22)
  c.fillText('N ↑',w-29,21)
}

function mesh(c,car,hits,project){
  c.lineWidth=1.2;c.strokeStyle='#86f7ffae'
  for(const t of track.triangles){
    if(Math.hypot(t[0][0]-car.x,t[0][1]-car.y)>60)continue
    const points=t.map(([x,y,z])=>project([x,y,z+.86]))
    if(points.some(p=>!p))continue
    c.beginPath()
    for(const [x,y] of points)c.lineTo(x,y)
    c.closePath();c.stroke()
  }
  const labels=[]
  hits.forEach(({x,y,hit,reference,code},i)=>{
    const a=project([x,y,(hit??reference??car.z)+.86])
    const b=project([x,y,(reference??car.z)+1.55])
    if(!a||!b)return
    c.strokeStyle=c.fillStyle=code?'#ff785a':hit===null?'#ddd':'#65ffda'
    c.lineWidth=2;c.beginPath();c.moveTo(a[0],a[1]);c.lineTo(b[0],b[1]);c.stroke()
    c.beginPath();c.arc(a[0],a[1],5,0,Math.PI*2);c.fill()
    if(labels.some(([x,y])=>Math.abs(x-b[0])<28&&Math.abs(y-b[1])<22))return
    labels.push(b)
    c.fillRect(b[0]-13,b[1]-10,26,20)
    c.fillStyle='#071828';c.font='bold 12px Plex,monospace';c.textAlign='center';c.fillText(wheels[i],b[0],b[1]+4)
  })
}
function draw(){
  if(!drive)return
  const {sim}=drive,w=hud.clientWidth,h=hud.clientHeight
  const car={...sim.car,...pose(track.route,sim.car)}
  const hits=track.contact(car,car,null,true)
  const mode=camera.value
  if(render){
    const c=ctx(hud)
    const view=mode==='top'?orbit(car,w,h,{...initial(),angle:0,pitch:1.33,range:9.5}):
      mode==='follow'?viewFor(track.route,car,w,h,false,car.yaw-car.angle):
      orbit(mode==='free'?anchor:car,w,h,pan)
    render(view,car)
    if(data.mode===2)rain(c,w,h,car.t*1000,data.eco)
    if(wire.checked)mesh(c,car,hits,view.project)
  }else{
    const f={...car,steer:car.steer*.34*180/Math.PI,hits}
    inspectWheels(hud,track,[f,f],0,hits.findIndex(p=>p.code))
  }
  map(car)
  $('metres').textContent=number(car.s)
  $('speed').textContent=number(car.v*3.6)
  const n=hits.filter(p=>p.hit!==null&&!p.code).length
  $('score').textContent=n+' / 4'
  hits.forEach(({hit,reference,code},i)=>{
    const el=slots[i]
    el.className=code?'bad':hit===null?'':'ok'
    el.lastChild.nodeValue=code|| (hit===null?'–':number((hit-reference)*1000)+' mm')
    el.title=names[i]+' · '+(reasons[code]||(hit===null?'Kein Bezug':'Kontakt'))
  })
  const issue=hits.findIndex(p=>p.code)
  $('ab').hidden=!(stopped&&gap&&stopped.code==='MISS')
  if(!$('ab').hidden){
    $('before').setAttribute('aria-pressed',String(!comparing))
    $('after').setAttribute('aria-pressed',String(comparing))
    $('result').textContent=number(car.s,2)+' m · '+names[wheels.indexOf(stopped.wheels[0])]+' · '+n+' von 4 Rädern'
  }
  const msg=issue>=0?(stopped?'Stopp bei '+number(car.s,2)+' m. ':'')+names[issue]+' · '+reasons[hits[issue].code]+'.':
    sim.done?'Im Ziel. '+sim.events.length+' Befunde in '+number(car.t,2)+' Sekunden.':
    n<4?(car.s<2?'Die Hinterräder stehen noch vor der ersten Messfläche.':'Die Vorderräder sind über der Ziellinie.'):
    track.missing?'Rechts fehlt die Fahrbahn von '+number(track.missing[0],2)+' bis '+number(track.missing[1],2)+' m.':'Alle vier Räder treffen die Fahrbahn.'
  if($('status').textContent!==msg)$('status').textContent=msg
}
function hint(){
  $('hint').textContent=stopped&&gap&&stopped.code==='MISS'?'Vorher und Nachher prüfen dieselbe Position. Mit „Weiter“ fährst du auf der ursprünglichen Strecke weiter.':
    !render?'2D-Ansicht. Auf diesem Gerät ist WebGL nicht verfügbar.':
    camera.value==='free'?'Ziehen dreht die Kamera. Umschalt + Ziehen verschiebt sie. U und O ändern die Höhe.':
    !auto.checked?'WASD oder Pfeile zum Fahren. Leertaste für Pause.':
    stopped?'Die markierte Stelle zeigt den ersten Fehler. Mit „Weiter“ fährst du darüber.':
    camera.value==='orbit'?'Zieh am Bild, um das Auto zu drehen. Beim Start folgt die Kamera dem Wagen.':
    'Die Kamera folgt dem Wagen. Mit „Radkontakt“ siehst du die geprüfte Fläche.'
}
function play(next){
  playing=next
  if(!playing){keys.clear();cancelAnimationFrame(raf)}
  if(playing){
    if(comparing)surface(false)
    stopped=null
    if(camera.value==='orbit')camera.value='follow'
    last=since=performance.now();frames=0
    raf=requestAnimationFrame(loop)
  }
  go.textContent=playing?'Pause':drive.sim.done?'Neue Fahrt':drive.sim.car.t?'Weiter':'Fahrt starten'
  touch.hidden=auto.checked
  hint()
}
function loop(t){
  if(!playing)return
  const dt=Math.max(0,(t-last)/1000)
  last=t
  stopped=drive.move(dt,{auto:auto.checked,gas:keys.has('w'),brake:keys.has('s'),steer:Number(keys.has('d'))-Number(keys.has('a'))})
  if(stopped){wire.checked=true;camera.value='top'}
  if(stopped||drive.sim.done)play(false)
  draw()
  frames++
  if(t-since>800){$('perf').textContent=number(1000*frames/(t-since))+' FPS';frames=0;since=t}
  if(playing)raf=requestAnimationFrame(loop)
}
function reset(at=0){
  if(comparing)surface(false)
  data.mode=Number(weather.value)
  drive=run(track,data.mode===2,at)
  stopped=null;pan=initial();camera.value='orbit'
  jump.value=String(at);$('perf').textContent=render?'3D':'2D'
  play(false);draw()
}
// Preview only. The paused simulation retains the original geometry and inputs.
function surface(preview){
  comparing=preview
  render?.dispose()
  data.course=track=street(data.route,gap&&!preview)
  render=createScene($('world'),data,relief)
  $('world').hidden=!render;camera.disabled=!render;wire.disabled=!render
  $('hole').textContent=gap?'Testlücke schließen':'Testlücke einbauen'
  $('stats').textContent=render?number(render.triangles)+' Dreiecke in der Szene · '+(data.eco?'Sparmodus':'Volle Details')+
    ' · Physik mit 90 Schritten pro Sekunde. Die Bildrate wird während der Fahrt gemessen.':'Draufsicht mit vier Radproben.'
}
function build(){
  surface(false)
  reset()
}
function toggle(){
  if(!drive)return
  if(drive.sim.done)reset()
  play(!playing)
}
function rotate(){
  if(!['orbit','free'].includes(camera.value)){camera.value='orbit';pan=initial()}
}
async function boot(){
  ;[data,relief]=await Promise.all(['data','relief'].map(async name=>{
    const r=await fetch(name+'.json')
    if(!r.ok)throw Error('Kartendaten fehlen')
    return r.json()
  }))
  data.eco=matchMedia('(max-width:740px)').matches||query.get('eco')==='1'
  if(['0','1','2','3'].includes(query.get('weather')))weather.value=query.get('weather')
  build()
  for(const {station,name} of track.junctions.slice(2))jump.add(new Option(name,String(station-18)))
  jump.disabled=go.disabled=$('hole').disabled=false
  $('load').hidden=true
  go.onclick=toggle
  $('before').onclick=()=>{if(comparing){surface(false);draw()}}
  $('after').onclick=()=>{if(!comparing){surface(true);draw()}}
  jump.onchange=()=>reset(Number(jump.value))
  $('reset').onclick=()=>reset()
  $('hole').onclick=()=>{
    gap=!gap
    const u=new URL(location.href)
    if(gap)u.searchParams.set('gap','1')
    else u.searchParams.delete('gap')
    history.replaceState(null,'',u)
    build()
  }
  weather.onchange=()=>reset()
  wire.onchange=draw
  auto.onchange=()=>{keys.clear();touch.hidden=auto.checked;hint();draw()}
  camera.onchange=()=>{anchor=pose(track.route,drive.sim.car);pan=initial();hint();draw()}
  hud.onpointerdown=e=>{
    drag=[e.clientX,e.clientY];hud.setPointerCapture(e.pointerId)
  }
  hud.onlostpointercapture=()=>drag=null
  hud.onpointermove=e=>{
    if(!drag||!hud.hasPointerCapture(e.pointerId))return
    const dx=e.clientX-drag[0],dy=e.clientY-drag[1]
    drag=[e.clientX,e.clientY];rotate()
    if(camera.value==='free'&&e.shiftKey){
      const yaw=anchor.yaw+pan.angle,u=Math.cos(yaw),v=Math.sin(yaw)
      pan.x+=(-dx*u+dy*v)*pan.range/400;pan.y+=(dx*v+dy*u)*pan.range/400
    }else{
      pan.angle+=dx*.009;pan.pitch=clamp(pan.pitch+dy*.006,.09,1.52)
    }
    hint();draw()
  }
  hud.addEventListener('wheel',e=>{
    if(camera.value!=='free'&&document.activeElement!==hud)return
    e.preventDefault();rotate();pan.range=clamp(pan.range*Math.exp(e.deltaY*.001),5.4,90);draw()
  },{passive:false})
  const keyOf=e=>({ArrowUp:'w',ArrowDown:'s',ArrowLeft:'a',ArrowRight:'d'})[e.key]||e.key.toLowerCase()
  window.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey||e.target.matches('select,summary'))return
    const key=keyOf(e)
    if(key===' '&&!e.target.matches('button,a,input')){e.preventDefault();if(!e.repeat)toggle();return}
    const delta={j:['x',-1],l:['x',1],k:['y',-1],i:['y',1],u:['z',1],o:['z',-1]}[key]
    if(camera.value==='free'&&delta){
      pan[delta[0]]+=delta[1]*(e.shiftKey?4:.6);draw()
    }
    if(!auto.checked&&['w','a','s','d'].includes(key)){
      e.preventDefault()
      if(!playing&&!drive.sim.done&&!e.repeat)play(true)
      keys.add(key)
    }
  })
  window.addEventListener('keyup',e=>keys.delete(keyOf(e)))
  for(const b of touch.children){
    b.onpointerdown=e=>{
      e.preventDefault();b.setPointerCapture(e.pointerId)
      if(!playing&&!drive.sim.done)play(true)
      keys.add(b.dataset.key)
    }
    b.onlostpointercapture=()=>keys.delete(b.dataset.key)
  }
  window.addEventListener('blur',()=>play(false))
  document.addEventListener('visibilitychange',()=>{if(document.hidden)play(false)})
  new ResizeObserver(draw).observe(hud)
  document.fonts.ready.then(draw)
}
boot().catch(error=>{
  $('load').textContent='Fahrwelt konnte nicht starten. Bitte lade die Seite erneut.'
  console.error(error)
})

// Load the small, CI-verified city report independently of the 3D scene.
async function report(){
  const response=await fetch('stadtwerk.json')
  if(!response.ok)return
  const {repair,first20,totals:t}=await response.json()
  $('found').textContent=repair.proposals+' / '+repair.cases
  $('subset').textContent=first20.proposals+' / '+first20.cases
  $('runs').textContent=t.runs
  $('fails').textContent=t.fail
  for(const n of [t.pass,t.warn,t.fail]){
    const part=document.createElement('span')
    part.style.width=n/t.runs*100+'%'
    $('bar').append(part)
  }
  $('distribution').textContent=t.pass+' ohne Befund · '+t.warn+' mit Hinweis · '+t.fail+' mit Fehler · '+number(t.checks)+' Radproben'
  $('numbers').hidden=false
}
report().catch(()=>{$('numbers').hidden=true})
