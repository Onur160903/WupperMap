import {exportSurface} from './radflaeche.mjs'
import {loadCity} from './network.mjs'
import {comparison} from './fahrphysik.mjs'
import {compareHeights} from './radmessung.mjs'
import {inspectWheels,names} from './radbild.mjs'
import {wheels} from './trial.mjs'

const $=id=>document.getElementById(id)
const text=(id,value)=>$(id).textContent=value
const fmt=(n,d=2)=>n.toFixed(d).replace('.',',')
const contacts=f=>f.hits.filter(h=>h.height!==null).length
const ms=t=>Math.round(t*1000/120)
const q=new URLSearchParams(location.search)
const way=Number(q.get('way')||35111852)
const wet=q.get('weather')==='wet', limit=Number(q.get('limit')||30)

function show(net){
  const same=q.get('same')==='1'
  const {drives,pair,runs,plans,after,focus,offset}=comparison(net,{way,wet,limit,same,v:q.get('v')})
  const name=net.roads.find(r=>r[2]===way)[0]||'OSM '+way
  text('street',name)
  document.title=name+' · Fahrphysik · WupperMap'
  const start=drives[0].first<0?'Mitte der Aufnahme':'Erster Stopp'
  const gap=Math.abs(pair[0].s-pair[1].s)
  text('scenario',start+' bei '+fmt(pair[0].s)+' m · Ziel '+limit+' km/h · '+(wet?'Nass':'Trocken')+
    (same?'. Beide Autos starten mit identischer Position, Geschwindigkeit und Lenkung.':
      '. Jedes Auto startet mit der Geschwindigkeit und Lenkung seiner Fahrt.')+
    (gap>=1?' Achtung, die Startstellen liegen '+fmt(gap)+' Streckenmeter auseinander.':''))
  const modeURL=new URL(location.href)
  modeURL.searchParams.delete('same')
  $('driver').href=modeURL
  modeURL.searchParams.set('same','1')
  $('fixed').href=modeURL
  $(same?'fixed':'driver').setAttribute('aria-current','page')
  text('offset',same?'Nur die Fahrbahn wechselt. Der Start bleibt auf der alten Fahrlinie.':
    'Die Startpunkte liegen in der Draufsicht '+fmt(offset)+' m auseinander.')
  $('back').href='radcheck.html?'+new URLSearchParams({way,limit,weather:wet?'wet':'dry',v:after.key})
  $('spieltest').href='spieltest.html?'+new URLSearchParams({way,limit,weather:wet?'wet':'dry',v:after.key,same:same?'1':'0'})
  $('area').href='gebiet.html?'+new URLSearchParams({way,n:100,limit,weather:wet?'wet':'dry'})
  let tick=0,wheel=focus,animation
  const views=[]
  names.forEach((v,i)=>$('wheel').add(new Option(v,i)))
  $('wheel').value=focus
  $('wheel').onchange=()=>{wheel=Number($('wheel').value);draw()}
  const display=runs.map((run,i)=>{
    const [ox,oy]=drives[i].track.route[0]
    const counts=run.map(contacts)
    text('title'+i,[i?after.label:'Original · 6 m',fmt(pair[i].s)+' m',fmt(pair[i].kmh,1)+' km/h'].join(' · '))
    text('total'+i,counts.reduce((a,b)=>a+b)+' von 124 Treffern · Alle vier Räder bei '+counts.filter(n=>n===4).length+' von 31 Messungen')
    for(const n of counts){
      const bar=document.createElement('i')
      bar.classList.toggle('lost',n<4)
      $('ticks'+i).append(bar)
    }
    $('car'+i).onclick=e=>{
      const v=views[i]
      if(!v)return
      const distances=v.points.map(([x,y])=>Math.hypot(x-e.offsetX,y-e.offsetY))
      const d=Math.min(...distances)
      if(d>Math.max(28,.6*v.scale))return
      wheel=distances.indexOf(d);$('wheel').value=wheel;draw()
    }
    return run.map(f=>({...pair[i],x:f.x+ox,y:f.y+oy,yaw:f.yaw,
      hits:f.hits.map(h=>({x:h.x+ox,y:h.y+oy,code:h.height===null?'MISS':null,hit:h.height}))}))
  })
  function draw(){
    const frames=display.map(side=>side[tick])
    $('seek').value=tick
    $('seek').setAttribute('aria-valuetext',ms(tick)+' Millisekunden')
    text('time',ms(tick)+' / 250 ms')
    const labels=[]
    for(const i of [0,1]){
      const n=contacts(runs[i][tick])
      text('count'+i,n+' von 4 Rädern')
      $('count'+i).classList.toggle('lost',n<4)
      const row=$('ticks'+i)
      row.querySelector('.now')?.classList.remove('now')
      row.children[tick].classList.add('now')
      views[i]=inspectWheels($('car'+i),drives[i].track,frames,i,wheel)
      labels.push(frames[i].hits[wheel].hit===null?'kein Kontakt':'Kontakt')
    }
    text('reading',names[wheel]+' · Vorher '+labels[0]+' · Nachher '+labels[1])
  }
  function stop(){
    cancelAnimationFrame(animation);animation=null
    text('play',tick===30?'Noch einmal':'Zeitlupe starten')
  }
  $('play').onclick=()=>{
    if(animation)return stop()
    if(tick===30)tick=0
    const start=performance.now()-tick*100
    text('play','Pause')
    function step(now){
      tick=Math.min(30,Math.max(0,Math.floor((now-start)/100)))
      if(Number($('seek').value)!==tick)draw()
      if(tick===30)stop()
      else animation=requestAnimationFrame(step)
    }
    animation=requestAnimationFrame(step)
  }
  $('seek').oninput=()=>{tick=Number($('seek').value);stop();draw()}
  for(const [i,id] of ['before','after','mesh0','mesh1'].entries())$(id).onclick=()=>{
    const side=i%2,plan=plans[side]
    const payload=i<2?plan:exportSurface(drives[side].track,plan)
    const link=document.createElement('a')
    link.href=URL.createObjectURL(new Blob([JSON.stringify(payload)],{type:'application/json'}))
    link.download=(i<2?'messplan-':'flaeche-')+way+'-'+plan.variant+'-'+plan.start+'.json'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),30000)
  }
  const height=z=>z===null?'kein Treffer':fmt(z,3)+' m'
  let version=0
  $('file').onchange=async()=>{
    const [file]=$('file').files,id=++version
    $('jump').hidden=true
    text('result','')
    if(!file)return
    try{
      if(file.size>500000)throw Error('Die Datei ist größer als 500 kB.')
      const data=JSON.parse(await file.text())
      if(version!==id)return
      const i=data?.plan?.variant==='original'?0:1
      const diff=compareHeights(plans[i],runs[i],data)
      const label=i?'Nachher':'Vorher'
      if(!diff.length)return text('result',label+' · Alle 124 Werte stimmen bis auf 1 cm mit der Testszene überein.')
      const d=diff[0],j=wheels.indexOf(d.wheel)
      text('result',label+' · '+diff.length+' von 124 Werten weichen ab. Erste Abweichung bei '+ms(d.tick)+' ms · '+names[j]+
        ' · Cannon '+height(d.model)+' · Datei '+height(d.value)+' (lokale Höhe).')
      $('jump').hidden=false
      $('jump').onclick=()=>{
        tick=d.tick;wheel=j;$('wheel').value=wheel;stop();draw()
        $('car'+i).scrollIntoView({block:'center'})
      }
    }catch(error){
      if(version===id)text('result',error instanceof SyntaxError?'Die Datei enthält kein gültiges JSON.':error.message)
    }
  }
  $('loading').hidden=true
  document.querySelector('main').hidden=false
  new ResizeObserver(draw).observe(document.querySelector('.lanes'))
  document.fonts.ready.then(draw)
  draw()
}
loadCity(true).then(show).catch(error=>text('loading',error.message+' Wähle im Radcheck einen passenden Abschnitt.'))
