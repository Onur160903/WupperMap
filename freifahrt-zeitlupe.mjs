import {sight,outlines} from './freifahrt-blick.mjs'
import {packet,brakeTrial} from './freifahrt-probe.mjs'
import {corners} from './freifahrt-physik.mjs'

const $=id=>document.getElementById(id)
export function replayPanel(city,history,paint,back){
  const panel=$('replay'),frame=$('frame'),play=$('play')
  const earlier=$('earlier'),outcome=$('outcome')
  let elapsed,animation,previous,trial
  function redraw(){
    const i=Number(frame.value)
    const sample=(trial?.frames??history.clip)[i]
    const t=(i+1-history.clip.length)/90
    $('clock').textContent=(t>0?'+':'')+t.toFixed(2).replace('.',',')+' s'
    const original=history.clip.at(-1).car
    paint(sample,trial?trial.hit:original.hit,trial?original:null)
  }
  function stop(){
    cancelAnimationFrame(animation)
    animation=0;play.textContent='Zeitlupe'
  }
  function advance(now){
    if(previous!==null)elapsed+=Math.min(now-previous,140)*.045
    previous=now
    frame.value=Math.floor(elapsed)
    redraw()
    if(elapsed>=Number(frame.max))stop()
    else animation=requestAnimationFrame(advance)
  }
  play.onclick=()=>{
    if(animation)return stop()
    if(frame.value===frame.max)frame.value=0
    elapsed=Number(frame.value);previous=null;play.textContent='Stopp'
    animation=requestAnimationFrame(advance)
  }
  frame.oninput=()=>{stop();redraw()}
  earlier.onchange=()=>{
    stop()
    trial=earlier.value==='0'?null:brakeTrial(history.clip,city,Number(earlier.value))
    frame.value=frame.max=(trial?.frames??history.clip).length-1
    outcome.classList.toggle('impact',!!trial?.hit)
    if(!trial)outcome.textContent='Rot markiert den Kontakt.'
    else{
      const length=trial.distance.toFixed(2).replace('.',',')+' m'
      outcome.textContent=trial.hit?'Kontakt nach '+length+' · '+Math.round(trial.hit.speed*3.6)+' km/h'
        :trial.stopped?'Stopp nach '+length+' ohne Kontakt':'Noch in Fahrt nach '+length
    }
    redraw()
  }
  panel.querySelector('.close').onclick=()=>panel.close()
  panel.onclose=()=>{
    stop();$('cockpit').classList.remove('review')
    back()
  }
  window.addEventListener('resize',()=>{if(panel.open)redraw()})
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})
  $('save').onclick=()=>{
    const blob=new Blob([JSON.stringify(packet(history.clip,city))],{type:'application/json'})
    const a=document.createElement('a')
    a.href=URL.createObjectURL(blob);a.download='wuppermap-kontakt.json';a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }
  return title=>{
    $('settings').close();$('cockpit').classList.add('review')
    $('replayTitle').textContent=title
    panel.showModal()
    earlier.value='0'
    for(const option of earlier.options)option.disabled=Number(option.value)>=history.clip.length
    $('braking').hidden=history.clip.length<=18
    earlier.onchange()
  }
}

export function paintFrame(city,world,ctx,render,map,{car,weather},hit,reference){
  const w=world.clientWidth,h=world.clientHeight
  const ratio=Math.min(1.75,devicePixelRatio)
  const hud=ctx.canvas
  hud.width=Math.round(w*ratio);hud.height=Math.round(h*ratio)
  ctx.setTransform(ratio,0,0,ratio,0,0)
  let project=([x,y])=>[w/2+(x-car.x)*12,h/2-(y-car.y)*12]
  if(render){
    const view=sight(city,car,w,h,2,{x:0,y:0,z:0,pitch:1.42,angle:0,range:16})
    render(view,car,weather)
    outlines(ctx,city,car,view,hit)
    project=([x,y])=>view.project([x,y,city.ground(x,y)+.94])
  }else map(world,{x:car.x,y:car.y,scale:12},car,null,null,hit,true)
  // Keep the original footprint visible as a reference in the brake trial.
  if(!reference)return
  const points=corners(reference).map(project)
  if(points.some(p=>!p))return
  ctx.save()
  ctx.beginPath()
  for(const [x,y] of points)ctx.lineTo(x,y)
  ctx.closePath()
  ctx.fillStyle='rgba(255,87,68,.19)';ctx.fill()
  ctx.strokeStyle='#ff8373';ctx.lineWidth=2;ctx.setLineDash([6,4]);ctx.stroke()
  ctx.restore()
}
