import {timeLabel} from './trial.mjs'
import {routeAt} from './scene.mjs'
const $=id=>document.getElementById(id)
export const num=(n,d=0)=>n.toLocaleString('de-DE',{minimumFractionDigits:d,maximumFractionDigits:d})
export const wheelNames={VL:'Vorne links',VR:'Vorne rechts',HL:'Hinten links',HR:'Hinten rechts'}
export const errors={MISS:'Kein Kontakt',OUT:'Außerhalb der Straße',STEP:'Höhe weicht ab',GRIP:'Haftgrenze',STEER:'Lenkgrenze',STOP:'Fahrt abgebrochen'}
export const eventName=e=>[wheelNames[e.wheel],errors[e.code],num(e.s,2)+' m'].filter(Boolean).join(' · ')
const difference=e=>e.code==='STEP'?' · '+num((e.hit-e.reference)*100,1)+' cm zur Sollhöhe':''

function chart(data,station){
  const canvas=$('chart'),ctx=canvas.getContext('2d')
  const {points,corrected}=data
  const w=canvas.clientWidth,h=canvas.clientHeight,r=Math.min(devicePixelRatio,2)
  if(!w||!points?.length)return
  canvas.width=Math.round(w*r);canvas.height=Math.round(h*r)
  ctx.scale(r,r)
  let min=Infinity,max=-Infinity
  for(const rows of [points,corrected||[]])for(const p of rows){
    min=Math.min(min,p[2]);max=Math.max(max,p[2])
  }
  min=Math.floor(min);max=Math.max(min+1,Math.ceil(max))
  const x=s=>38+s/points.at(-1)[3]*(w-45),y=z=>h-10-(z-min)/(max-min)*(h-20)
  ctx.font='500 12px Plex,monospace';ctx.textBaseline='middle'
  for(const level of [min,max]){
    ctx.fillStyle='#4d5865';ctx.fillText(String(level),0,y(level))
    ctx.fillStyle='#bcc4cb';ctx.fillRect(38,y(level),w-45,1)
  }
  for(const [path,color,size] of [[points,'#131923',3],[corrected,'#193ee1',2]]){
    if(!path)continue
    ctx.beginPath()
    for(const p of path)ctx.lineTo(x(p[3]),y(p[2]))
    ctx.lineWidth=size;ctx.strokeStyle=color;ctx.stroke()
  }
  ctx.fillStyle='#a6361b';ctx.fillRect(x(station)-1,0,2,h)
  const before=routeAt(points,station)[2],after=corrected&&routeAt(corrected,station)[2]
  $('elevation').textContent=num(before,2)+' m'+(corrected?' → '+num(after,2)+' m':'')
  $('keyNew').hidden=!corrected
}
export function player(map){
  let scene,trace,mark,position,timer,resume=false
  const stop=()=>{clearInterval(timer);timer=null;$('play').textContent='Abfahren'}
  function jump(at,selected){
    position=Math.max(0,Math.min(trace.length-1,at))
    const row=trace[position],[t,s,,,,kmh,missing]=row
    $('time').value=position
    $('timestamp').textContent=timeLabel(t)
    $('dial').textContent=num(kmh,1)+' km/h\n'+num(s,1)+' m'
    const incident=selected??scene.events.find(e=>e.tick===position)
    map.tick(row,scene.changed&&position===mark?scene.match:incident)
    if(!scene.trip)chart(scene,s)
    const focus=incident??scene.first
    if(scene.changed){
      $('verdict').textContent='Kein Radfehler im Vorschlag'
      $('verdict').className='pass'
      const {match,first}=scene
      const span=first.difference!=null&&match.difference!=null?
        num(100*first.difference,1)+' → '+num(100*match.difference,1)+' cm zur Sollhöhe':'Kontakt geprüft'
      $('detail').textContent=wheelNames[first.wheel]+' · '+span+' · Messpunkte '+num(first.s,2)+' / '+num(match.s,2)+' m'
    }else if(focus){
      const live=position===focus.tick
      $('verdict').textContent=(live?'':scene.trip?'Fund · ':'Original · ')+(wheelNames[focus.wheel]||errors[focus.code])
      $('verdict').className=focus.wheel||focus.code==='STOP'?'fail':'warn'
      $('detail').textContent=[focus.wheel?errors[focus.code]:null,num(focus.s,2)+' m'+difference(focus),focus.name].filter(Boolean).join(' · ')
    }else{
      $('verdict').textContent='Ziel ohne Befund erreicht'
      $('verdict').className='pass'
      $('detail').textContent='Alle geprüften Radpositionen innerhalb der Toleranz.'
    }
    if(missing)$('dial').textContent+='\n'+missing+' !'
    if(scene.trip)$('events').value=scene.events.indexOf(focus)
  }
  function show(data,refit=true){
    stop();scene=data;trace=data.trace;resume=false
    mark=data.changed?data.match.tick:data.first?.tick??0
    if(mark<0)mark=trace.length-1
    $('time').max=trace.length-1
    $('jump').disabled=!data.first
    $('jump').textContent=data.changed?'Zur Stelle':'Zum Fund'
    map.set(data,trace[mark],refit)
    jump(mark)
  }
  $('time').oninput=()=>{stop();resume=false;jump(+$('time').value)}
  $('events').onchange=()=>{
    const event=scene.events[+$('events').value]
    stop();resume=false;jump(event.tick,event);map.focus()
  }
  $('jump').onclick=()=>{stop();resume=false;jump(mark);map.focus()}
  $('play').onclick=()=>{
    if(timer){stop();return}
    if(position===trace.length-1||(position===mark&&!resume))jump(0)
    resume=false
    $('play').textContent='Pause'
    timer=setInterval(()=>{
      jump(position+1)
      if(position>=trace.length-1)stop()
      else if(position===mark){
        stop();resume=true;$('play').textContent='Weiter'
      }
    },50)
  }
  new ResizeObserver(()=>{if(scene&&!scene.trip)chart(scene,trace[position][1])}).observe($('chart'))
  return {show,stop}
}
