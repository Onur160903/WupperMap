import {pilot,pilotWay,pilotLabels} from './pilot.mjs'
import {routeAt} from './scene.mjs'
import {course} from './trial.mjs'
import {inspectCase} from './handoff.mjs'

const mint='#63edce',orange='#ffaf58',red='#ff796b',ink='#f2f7fb'
const unit=(n,d=0)=>n.toLocaleString('de-DE',{minimumFractionDigits:d,maximumFractionDigits:d})
const color=code=>['STEER','GRIP'].includes(code)?orange:red
const state={pass:'Ohne Befund',warn:'Fahrgrenze erreicht',fail:'Prüfen'}
const refs=[477145551,241095951,24404254]
function prepare(canvas){
  const w=canvas.clientWidth,h=canvas.clientHeight,k=Math.min(2,devicePixelRatio||1)
  if(canvas.width!==Math.round(w*k)||canvas.height!==Math.round(h*k)){
    canvas.width=Math.round(w*k);canvas.height=Math.round(h*k)
  }
  const c=canvas.getContext('2d')
  c.setTransform(k,0,0,k,0,0)
  c.clearRect(0,0,w,h)
  return {c,w,h}
}

function graph(canvas,run){
  const {c,w,h}=prepare(canvas)
  const sy=(h-5)/Math.max(run.limit,run.topKmh),sx=w/run.elapsed
  for(const [key,stroke] of [[6,orange],[5,mint]]){
    c.beginPath()
    for(const a of run.samples)c.lineTo(a[0]*sx,h-2-a[key]*sy)
    c.lineWidth=1.8;c.strokeStyle=stroke;c.stroke()
    if(key===5){
      c.lineTo(w,h);c.lineTo(0,h);c.closePath()
      c.fillStyle='#63edce20';c.fill()
    }
  }
  for(const e of run.events){
    c.fillStyle=color(e.code)
    c.fillRect(e.time*sx,0,Math.max(2,(e.until-e.time)*sx),4)
  }
}

function paint(canvas,track,run,i,zoom,streets){
  const {c,w,h}=prepare(canvas)
  const a=run.samples[i],route=track.route
  const path=route.map(p=>p.slice(0,2))
  const xs=path.map(p=>p[0]),ys=path.map(p=>p[1])
  const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys)
  const x=zoom?a[2]:(x0+x1)/2,y=zoom?a[3]:(y0+y1)/2
  const scale=zoom?Math.min(w,h)/62:Math.min((w-52)/(x1-x0+8),(h-48)/(y1-y0+8))
  const X=u=>w/2+(u-x)*scale,Y=v=>h/2-(v-y)*scale
  const line=(points,stroke,width,dash=[])=>{
    c.beginPath()
    for(const p of points)c.lineTo(X(p[0]),Y(p[1]))
    c.strokeStyle=stroke;c.lineWidth=width;c.setLineDash(dash);c.stroke()
    c.setLineDash([])
  }
  c.lineCap='round';c.lineJoin='round'
  const step=scale<.7?200:scale<3?50:10
  c.strokeStyle='#23405155';c.lineWidth=1;c.beginPath()
  for(let u=X(0)%(step*scale);u<w;u+=step*scale){c.moveTo(u,0);c.lineTo(u,h)}
  for(let v=Y(0)%(step*scale);v<h;v+=step*scale){c.moveTo(0,v);c.lineTo(w,v)}
  c.stroke()
  for(const s of streets)line(s,'#233c4d',Math.max(1.5,2.1*scale))
  line(path,'#8195a3',Math.max(9,scale*6+2))
  line(path,'#2d4252',Math.max(7,scale*6))
  line(path,'#bcccd8',1.25,[6,6])
  if(track.missing){
    const points=track.missing.map(s=>routeAt(route,s))
    line(points,'#ff796b88',Math.max(8,scale*5))
  }
  const trail=run.samples.map(t=>[t[2],t[3]])
  line(trail,'#63edce70',3)
  line(trail.slice(0,i+1),mint,3)
  for(const e of run.events){
    const p=routeAt(route,e.s)
    c.beginPath();c.arc(X(p[0]),Y(p[1]),5,0,7)
    c.fillStyle=color(e.code);c.fill();c.strokeStyle='#08111c';c.lineWidth=1.3;c.stroke()
  }
  c.save();c.translate(X(a[2]),Y(a[3]));c.rotate(a[4])
  const k=Math.max(scale,4)
  c.scale(k,k);c.shadowBlur=14;c.shadowColor=a[10]?red:mint
  c.fillStyle=a[10]?red:ink;c.beginPath();c.roundRect(-.98,-2.16,1.96,4.32,.42);c.fill()
  c.shadowBlur=0;c.fillStyle='#152838';c.fillRect(-.8,-1.3,1.6,.7);c.fillRect(-.78,.85,1.56,.54)
  c.fillStyle=a[9]?red:mint;c.fillRect(-.75,1.72,1.5,.25)
  c.restore()
  c.fillStyle='#a8bed0';c.font='11px Manrope, sans-serif';c.fillText(step+' m',14,h-14)
  c.fillRect(14,h-9,step*scale,1.5)
}

function surroundings(net,track){
  const x=track.route.map(p=>p[0]),y=track.route.map(p=>p[1])
  const lo=Math.min(...x)-120,hi=Math.max(...x)+120,bot=Math.min(...y)-120,top=Math.max(...y)+120
  const streets=[]
  for(const w of net.roads){
    const p=id=>[net.nodes[2*id]/10,net.nodes[2*id+1]/10]
    if(w[4].some(id=>{const [u,v]=p(id);return u>=lo&&u<=hi&&v>=bot&&v<=top}))
      streets.push(w[4].map(p))
  }
  return streets
}

export function mountPilot(root,{net,params,notify,sound,audio,volume}){
  root.innerHTML=`<div class="pilot">
    <div class="p-left">
      <div class="p-head"><div><span class="p-kicker" id="pilot-scope"></span><h2 id="pilot-title"></h2></div>
        <button id="pilot-zoom" type="button">Übersicht</button></div>
      <canvas id="pilot-map" aria-label="Fahrweg aus der Vogelperspektive mit markierten Befunden"></canvas>
      <div class="p-controls">
        <div class="p-strip"><strong id="pilot-speed"></strong><span id="pilot-steer"></span><span id="pilot-hit"></span></div>
        <div class="p-key"><span>Fahrt</span><span>Zieltempo</span><span>Befund</span><output id="pilot-t"></output></div>
        <div class="p-track"><canvas id="pilot-speedgraph" aria-label="Tempo und Zieltempo über die Zeit"></canvas><i></i></div>
        <div class="p-line"><button id="pilot-run" type="button">Abspielen</button>
        <input id="pilot-time" type="range" min="0" step="1" aria-label="Wiedergabezeit">
        <button id="pilot-rate" type="button" aria-label="Abspieltempo">1×</button></div>
      </div>
    </div>
    <div class="p-side">
      <div class="p-kicker">Autonomer Modelltest</div><h2>Testfahrer</h2>
      <label>Prüfstrecke<select id="pilot-road"></select></label>
      <label id="pilot-split" hidden>Kurvenvergleich<select id="pilot-variant"><option value="0">Original · durchgehend</option>
        <option value="1">Teil A · bis zur Kurve</option><option value="2">Teil B · ab der Kurve</option></select>
        <small>Getrennte Starts. Die Fahrt über den Anschluss bleibt offen.</small></label>
      <div class="p-line">
        <label>Tempo<select id="pilot-limit"><option>30</option><option selected>50</option><option>70</option></select></label>
        <label>Fahrbahn<select id="pilot-weather"><option value="dry">Trocken</option><option value="wet">Nass</option></select></label>
      </div>
      <label class="p-check"><input type="checkbox" id="pilot-gap"> Testlücke rechts einbauen</label>
      <label id="pilot-volume">Lautstärke im Labor</label>
      <section id="pilot-result" aria-live="polite"></section>
      <div id="pilot-events"></div>
      <a href="bericht.html" class="p-report">Alle kritischen Fahrten ansehen ↗</a>
      <button id="pilot-save" type="button">Fahrprotokoll speichern · JSON</button>
      <div id="pilot-batch"></div>
      <details><summary>Wie fährt das Auto?</summary>
        <p>Der Fahrer lenkt auf einen Punkt 3,2 bis 12 m voraus und bremst vor Kurven. Das Einspurmodell rechnet 20 Mal pro Sekunde mit 2,64 m Radstand, höchstens 33° Lenkeinschlag und weniger Haftung bei Nässe.</p>
        <p>Vier Räder prüfen die 6 m breite Modellfahrbahn. Fehlender Kontakt, über 35 cm Höhenabweichung oder Abbruch zählen als Fehler. Lenk- und Haftgrenzen sind Hinweise. Ein offener Straßenrand kann einzelne Messungen beeinflussen. Gelände und Fahrdynamik sind Näherungen.</p>
      </details>
    </div></div>`
  const $=id=>root.querySelector('#pilot-'+id)
  const road=$('road'),slider=$('time'),map=$('map'),plot=$('speedgraph')
  const play=$('run'),choice=$('limit'),weather=$('weather'),gap=$('gap')
  let track,run,streets,zoom=true,frame=0,rate=1,dead=false,review
  const variant=$('variant')
  $('volume').append(volume)
  const stop=()=>{audio.travel(false);cancelAnimationFrame(frame);frame=0;play.textContent='Abspielen'}
  function show(i){
    const a=run.samples[i]
    slider.value=i
    $('speed').textContent=unit(a[5])+' km/h'
    $('steer').textContent='Lenkung '+unit(a[7])+'°'
    $('hit').textContent=a[10]?(a[10]===1?'1 Rad prüfen':a[10]+' Räder prüfen'):a[9]?'Bremst':'Kontakt ok'
    $('hit').style.color=a[10]?red:mint
    $('t').textContent=unit(a[0],1)+' s · '+unit(a[1],2)+' m'
    plot.nextElementSibling.style.left=(100*a[0]/run.elapsed)+'%'
    paint(map,track,run,i,zoom,streets)
  }
  function jump(t){
    stop()
    show(Math.max(0,run.samples.findIndex(a=>a[0]>=t)))
  }
  function remember(){
    const url=new URL(location.href)
    url.searchParams.set('s',String(run.samples[+slider.value][1]))
    history.replaceState(history.state,'',url)
  }
  function execute(requestedStation=null){
    stop()
    const [id,seg]=road.value.split('/')
    const options={wet:weather.value==='wet',limit:Number(choice.value),segment:seg==='1',gap:gap.checked}
    let next
    try{
      const way=Number(id)
      if(review?.row.way!==way||review.reference===options.segment){
        const nextCase=inspectCase(net,{way,issues:[]},!options.segment)
        if(run)variant.value='0'
        review=nextCase
      }
      $('split').hidden=!review.proposal
      if(!review.proposal)variant.value='0'
      const part=Number(variant.value)
      if(part){
        const section=review.proposal?.parts[part-1]
        if(!section)throw Error('Teilung nicht verfügbar.')
        const road=course(section.analysis.route,6,options.gap)
        next={track:road,run:{...pilot(road,options),way,segment:options.segment,part,name:review.name+' · '+(part===1?'A':'B')}}
      }else next=pilotWay(net,way,options)
    }
    catch(e){
      notify(e.message)
      if(!run&&id!=='241095951'){road.value='241095951';execute()}
      else if(!run)throw e
      else{
        road.value=run.way+(run.segment?'/1':'')
        variant.value=String(run.part||0)
        review=inspectCase(net,{way:run.way,issues:[]},!run.segment)
        $('split').hidden=!review.proposal
        choice.value=String(run.limit);weather.value=run.wet?'wet':'dry';gap.checked=!!run.gap
      }
      return
    }
    run=next.run;track=next.track;streets=surroundings(net,track)
    const url=new URL(location.href)
    url.searchParams.set('tool','pilot');url.searchParams.set('way',id)
    url.searchParams.delete('s')
    const q={segment:seg,pilotpart:run.part,wet:options.wet&&'1',limit:options.limit!==50&&String(options.limit),gap:options.gap&&'1'}
    for(const [k,v] of Object.entries(q))v?url.searchParams.set(k,v):url.searchParams.delete(k)
    history.replaceState(history.state,'',url)
    $('title').textContent=run.name
    $('scope').textContent=(run.segment?'Einzelsegment':'Strecke')+' · '+unit(run.metres,1)+' m'
    slider.max=run.samples.length-1
    $('result').innerHTML=`<strong style="color:${run.status==='pass'?mint:run.status==='warn'?orange:red}">${state[run.status]}</strong>
      <span>${run.finished?'Ziel erreicht':'Abgebrochen'} · ${unit(run.travel,1)} m gefahren</span>
      <span>${unit(run.checks)} Radprüfungen · ${unit(run.maxOffset,2)} m max. Versatz</span>`
    $('events').replaceChildren()
    for(const e of run.events){
      const b=document.createElement('button')
      b.type='button';b.style.borderLeft='3px solid '+color(e.code)
      b.textContent=pilotLabels[e.code]+' · '+unit(e.s,1)+' m'+(e.wheels.length?' · '+e.wheels.join(' '):'')
      b.onclick=()=>{zoom=true;$('zoom').textContent='Übersicht';jump(e.time);remember();sound('mark')}
      $('events').append(b)
    }
    graph(plot,run)
    const focus=run.events.find(e=>e.wheels.length)?.time??run.events[0]?.time??0
    if(Number.isFinite(requestedStation)&&requestedStation>=0){
      const nearest=run.samples.reduce((a,b)=>Math.abs(a[1]-requestedStation)<=Math.abs(b[1]-requestedStation)?a:b)
      jump(nearest[0]);remember()
    }else jump(Math.max(0,focus-1.6))
  }
  const options=new Set()
  function add(id,segment,title,group=road){
    const value=id+(segment?'/1':'')
    if(options.has(value))return
    const name=net.roads.find(w=>w[2]===id)?.[0]||'OSM '+id
    group.append(new Option(title||name,value))
    options.add(value)
  }
  for(const [i,id] of refs.entries())add(id,false,['Bachstraße · Schleife','Westkotter Straße','Bachstraße · Anschluss'][i])
  const requested=Number(params.get('way')),segment=params.get('segment')==='1'
  if(requested){
    add(requested,segment)
    road.value=requested+(segment?'/1':'')
  }
  if(['30','50','70'].includes(params.get('limit')))choice.value=params.get('limit')
  if(['1','2'].includes(params.get('pilotpart')))variant.value=params.get('pilotpart')
  gap.checked=params.get('gap')==='1'
  weather.value=params.get('wet')==='1'?'wet':'dry'
  for(const el of [road,variant,choice,weather,gap])el.onchange=()=>{execute();sound('scan')}
  slider.oninput=()=>{stop();show(+slider.value)}
  slider.onchange=remember
  $('zoom').onclick=()=>{zoom=!zoom;$('zoom').textContent=zoom?'Übersicht':'Nahansicht';show(+slider.value)}
  $('rate').onclick=()=>{rate=rate===4?1:rate*2;$('rate').textContent=rate+'×'}
  play.onclick=()=>{
    if(frame){stop();remember();return}
    let time=+slider.value===+slider.max?0:run.samples[+slider.value][0],then=performance.now()
    let i=time?+slider.value:0
    audio.travel(true,run.wet);sound('start')
    show(i);play.textContent='Pause'
    function step(now){
      time+=Math.min(.2,(now-then)/1000)*rate;then=now
      const old=i
      while(i<run.samples.length-1&&run.samples[i+1][0]<=time)i++
      if(i!==old){
        const a=run.samples[i],prev=run.samples[old]
        if(a[10]&&!prev[10])sound('contact')
        const slip=run.events.some(e=>e.code==='GRIP'&&e.time<=a[0]&&e.until>=a[0])
        audio.drive(a[5]/3.6,a[9]>0,slip?.8:0,null)
        show(i)
      }
      if(i===run.samples.length-1){stop();remember();sound(run.status==='fail'?'fail':'pass')}
      else frame=requestAnimationFrame(step)
    }
    frame=requestAnimationFrame(step)
  }
  $('save').onclick=()=>{
    const link=document.createElement('a')
    link.href=URL.createObjectURL(new Blob([JSON.stringify(run)],{type:'application/json'}))
    link.download='pilot-'+run.way+(run.part?'-'+run.part:'')+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000)
  }
  execute(params.has('s')?Number(params.get('s')):null)
  const resize=new ResizeObserver(()=>{if(!dead){graph(plot,run);show(+slider.value)}})
  resize.observe(map)
  const controller=new AbortController()
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&frame){stop();remember()}},{signal:controller.signal})
  fetch('./pilot.json',{signal:controller.signal}).then(r=>r.json()).then(({summary:s,rows})=>{
    if(dead)return
    for(const status of ['fail','warn','pass']){
      const group=document.createElement('optgroup')
      group.label=state[status]+' · Einzelsegmente'
      for(const row of rows.filter(r=>r.status===status).sort((a,b)=>a.name.localeCompare(b.name,'de')))
        add(row.way,true,row.name+' · '+unit(row.metres)+' m',group)
      road.append(group)
    }
    $('batch').textContent='Serientest · '+s.ways+' Abschnitte bei trockenem Wetter, Ziel 50 km/h. '+s.pass+' ohne Befund, '+s.warn+' mit Hinweisen, '+s.fail+' mit Fehlern. Alle im Streckenmenü.'
  }).catch(()=>{if(!dead)$('batch').textContent='Serientest gerade nicht verfügbar.'})
  return ()=>{dead=true;stop();controller.abort();resize.disconnect();root.replaceChildren()}
}
