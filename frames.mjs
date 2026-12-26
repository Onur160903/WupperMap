import {model,road,xy} from './network.mjs'
import {camera,createScene} from './scene.mjs'
import {backdrop} from './queue.mjs'
import {credit} from './draft.mjs'

const duration=1600,warmup=280,slowMs=1000/30
const modes={standard:'Standard',eco:'Eco'}
const ids=[1423063705,223677934,302393494,218443502,241095951,12366883,69195967,714434707,243820612]
const fmt=(n,d=1)=>n.toLocaleString('de-DE',{maximumFractionDigits:d})
const tone=fps=>fps>=55?'#63edce':fps>=30?'#ffb35e':'#ff796b'
const round=n=>+n.toFixed(4)
const key=(place,mode)=>place.id+'/'+mode

export function frameSites(net){
  return ids.map(id=>{
    const w=net.roads.find(w=>w[2]===id&&road(w))
    if(!w)throw Error('Strecke '+id+' fehlt im Straßennetz.')
    // Match the projected marker to the midpoint of the very same OSM way
    // used for the camera, independent of how densely its nodes are spaced.
    const line=w[4].map(i=>xy(net,i))
    const lengths=line.map((p,i)=>i?Math.hypot(p[0]-line[i-1][0],p[1]-line[i-1][1]):0)
    const length=lengths.reduce((a,b)=>a+b,0)
    let d=length*.5
    for(let i=1;i<line.length;i++){
      if(lengths[i]>0&&d<=lengths[i]){
        const [x,y]=line[i-1].map((n,j)=>n+(line[i][j]-n)*d/lengths[i])
        return {id,name:w[0],x,y,length}
      }
      d-=lengths[i]
    }
    throw Error('Strecke ohne Ausdehnung.')
  })
}

// Count completed frame intervals. Nearest-rank P95 remains meaningful on a
// slow device with only a few samples. No smoothing or discarded long frames.
export function frameStats(intervals){
  if(!Array.isArray(intervals)||!intervals.length||intervals.some(d=>!Number.isFinite(d)||d<=0))
    throw RangeError('Keine gültigen Bildintervalle.')
  const n=intervals.length,ms=intervals.reduce((a,b)=>a+b,0)
  const sorted=[...intervals].sort((a,b)=>a-b)
  return {frames:n,elapsedMs:ms,fps:n*1000/ms,p95Ms:sorted[Math.ceil(n*.95)-1],
    slow:intervals.filter(d=>d>slowMs).length}
}

export function pairedDelta(a,b){
  if(!a||!b||a.way!==b.way||a.mode!=='standard'||b.mode!=='eco'||
    a.cssWidth!==b.cssWidth||a.cssHeight!==b.cssHeight||a.dpr!==b.dpr)return null
  return b.fps-a.fps
}

export function frameCSV(rows){
  const columns=['way','name','mode','startedAt','cssWidth','cssHeight','dpr','pixelWidth','pixelHeight',
    'triangles','warmupMs','elapsedMs','frames','fps','p95Ms','slow','slowThresholdMs']
  const cell=x=>typeof x==='number'?String(round(x)):'"'+String(x).replaceAll('"','""')+'"'
  return [columns.join(','),...rows.map(r=>columns.map(k=>cell(r[k])).join(','))].join('\r\n')+'\r\n'
}

function write(file,content,type){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([content],{type}));a.download='wuppermap-'+file
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}

function heat(canvas,base,sites,chosen,result){
  const {w,h,image,dpr}=base
  const c=canvas.getContext('2d')
  canvas.width=image.width;canvas.height=image.height
  c.drawImage(image,0,0);c.scale(dpr,dpr)
  const r=Math.max(9,Math.min(w,h)*.034)
  const markers=sites.map(site=>({site,x:base.x(site.x),y:base.y(site.y)}))
  for(const {site,x,y} of markers){
    const row=result(site)
    if(!row)continue
    const radius=r*4.3,color=tone(row.fps)
    const grad=c.createRadialGradient(x,y,0,x,y,radius)
    grad.addColorStop(0,color+'c2');grad.addColorStop(.42,color+'69');grad.addColorStop(1,color+'00')
    c.fillStyle=grad;c.fillRect(x-radius,y-radius,2*radius,2*radius)
  }
  c.textAlign='center';c.textBaseline='middle'
  for(const [index,{site,x,y}] of markers.entries()){
    const row=result(site),active=site===chosen,color=row?tone(row.fps):active?'#e7f4ff':'#a9bfd5'
    const size=row?Math.max(13,r):Math.max(10,r*.78)
    const circle=(a,ink,lw)=>{
      c.beginPath();c.arc(x,y,a,0,Math.PI*2)
      if(lw){c.lineWidth=lw;c.strokeStyle=ink;c.stroke()}
      else{c.fillStyle=ink;c.fill()}
    }
    if(active)circle(size+4,'#f9fcff',1.8)
    circle(size,'#0c1928')
    circle(size,color,1.8)
    c.font='800 '+(size<15?10:12)+'px Manrope,sans-serif'
    c.fillStyle=color;c.fillText(row?String(Math.round(row.fps)):String(index+1),x,y+.5,size*1.72)
  }
  return markers
}

function chart(canvas,row){
  const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(2,devicePixelRatio||1)
  if(!row||w<1||h<1)return
  canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)
  const g=canvas.getContext('2d');g.scale(dpr,dpr)
  const values=row.intervalsMs,scale=(h-5)/Math.max(40,...values)
  const y=ms=>h-ms*scale
  const dx=w/values.length
  for(const [i,t] of values.entries()){
    g.fillStyle=t>slowMs?'#ff796b':'#63edce'
    g.fillRect(i*dx,y(t),Math.max(.7,dx-.52),t*scale)
  }
  g.strokeStyle='#ffcb95';g.setLineDash([3,3])
  g.beginPath();g.moveTo(0,y(slowMs));g.lineTo(w,y(slowMs));g.stroke()
}

const layout=`<div class="obs frames">
 <div class="map">
  <div class="head"><h1 id="frameTitle">Leistung vor Ort</h1><p id="frameLead"></p></div>
  <div class="f-locations"><canvas id="frameMap" aria-label="Messorte in Wuppertal, auch über die Ortsliste wählbar" role="img"></canvas></div>
  <canvas id="sceneView" aria-label="WebGL-Testflug" hidden></canvas>
  <canvas id="frameOther" aria-label="WebGL-Testflug" hidden></canvas>
  <div class="key"><i style="--dot:#a9bfd5">Offen</i><i style="--dot:#63edce">Ab 55 FPS</i><i style="--dot:#ffb35e">30–54</i><i style="--dot:#ff796b">Unter 30</i>
   <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap · Geobasis NRW</a></div>
  <div class="f-live" hidden><div><strong id="frameStage"></strong><progress id="frameProgress" max="1" value="0" aria-label="Testfortschritt"></progress></div><button id="frameStop">Abbrechen</button></div>
 </div>
 <aside>
  <h2>WebGL-Testflug</h2>
  <p>Miss die Bildrate auf diesem Gerät. Halte den Tab sichtbar und die Fenstergröße konstant.</p>
  <div class="row"><button id="frameStandard">Standard</button><button id="frameEco">Eco</button><button id="frameCompare">Beide</button></div>
  <select id="framePlace" aria-label="Ort für Einzelmessung"></select>
  <div class="row"><button class="primary" id="frameSingle">Ort messen</button><button id="frameAll">Alle 9 messen</button></div>
  <p id="frameText" role="status"></p>
  <div class="stats">
    <span>Ø Bilder / Sekunde<strong id="frameFps">–</strong></span>
    <span>P95 Bildzeit<strong id="frameP95">–</strong></span>
    <span>Über 33,3 ms<strong id="frameSlow">–</strong></span>
    <span>Eco minus Standard<strong id="frameDelta">–</strong></span>
  </div>
  <div class="f-detail" hidden><canvas id="frameChart" role="img" aria-label="Bildintervalle, rote Balken über 33,3 Millisekunden"></canvas><small id="frameInfo"></small></div>
  <div class="f-results"><div class="f-headers"><b>Messorte</b><span>Standard</span><span>Eco</span></div><div id="frameRows"></div></div>
  <div class="row"><button id="frameJSON" disabled>JSON · Rohdaten</button><button id="frameCSV" disabled>CSV · Übersicht</button></div>
  <details><summary>Wie wird gemessen?</summary><p>Pro Ort läuft dieselbe Kamerafahrt über einen OSM-Weg. Nach mindestens 280 ms Aufwärmen messen wir für etwa 1,6 Sekunden alle Intervalle zwischen benachbarten Browserbildern (requestAnimationFrame). Ladezeit und Geometrieaufbau liegen davor.</p>
  <p>Ø FPS zählt Intervalle pro Sekunde. 95 % der Abstände sind höchstens so lang wie der P95-Wert. Langsam heißt über 1/30 Sekunde. Die Messung umfasst auch Displaytakt und Browserlast, sie misst keine isolierte GPU-Zeit.</p>
  <p>Eco reduziert Auflösung und Details. Der Vergleich setzt identische Fenstergröße und Pixeldichte voraus. Die Karte zeigt die letzte vollständige Messung je Ort und Profil. Leuchtflächen markieren Stichproben, keine Schätzung für angrenzende Straßen. Die Ergebnisse bleiben lokal bis zum Seitenwechsel.</p></details>
 </aside>
</div>`

export function mountFrames(root,{net,params,notify,sound}){
  const sites=frameSites(net),records=new Map(),controller=new AbortController()
  let selected=sites.find(p=>p.id===Number(params.get('way')))??sites[4]
  let quality=params.has('eco')?'eco':'standard'
  let base=null,markers=[],frame=0,job=null,draw=null
  root.innerHTML=layout
  const host=root.firstElementChild
  const $=id=>host.querySelector('#frame'+id)
  const map=host.querySelector('.map'),live=host.querySelector('.f-live')
  const labels={standard:$('Standard'),eco:$('Eco'),both:$('Compare')}
  const canvases={standard:host.querySelector('#sceneView'),eco:$('Other')}
  const on=(el,type,fn)=>el.addEventListener(type,fn,{signal:controller.signal})
  const get=(p,k)=>records.get(key(p,k))
  const metric=()=>quality==='both'?'eco':quality
  const row=p=>get(p,metric())
  const message=text=>{$('Text').textContent=text}
  function drawMap(){
    if(job)return
    const c=$('Map'),w=c.clientWidth,h=c.clientHeight,dpr=Math.min(2,devicePixelRatio||1)
    if(w<30||h<30)return
    if(!base||base.w!==w||base.h!==h||base.dpr!==dpr)base=backdrop(net,w,h,dpr)
    markers=heat(c,base,sites,selected,row)
    chart($('Chart'),row(selected))
  }
  function show(){
    for(const [k,b] of Object.entries(labels))b.setAttribute('aria-pressed',String(quality===k))
    $('Place').value=selected.id
    $('Title').textContent='Leistung vor Ort'
    const complete=sites.filter(row).length
    $('Lead').textContent=modes[metric()]+' · '+complete+' von 9 Orten gemessen'+(complete?' · Ø FPS':'')
    const r=row(selected),a=get(selected,'standard'),b=get(selected,'eco')
    const delta=pairedDelta(a,b)
    $('Fps').textContent=r?fmt(r.fps):'–'
    $('Fps').style.color=r?tone(r.fps):''
    $('P95').textContent=r?fmt(r.p95Ms)+' ms':'–'
    $('Slow').textContent=r?r.slow+' / '+r.frames:'–'
    $('Delta').textContent=delta===null?'–':(delta>=0?'+':'')+fmt(delta)
    host.querySelector('.f-detail').hidden=!r
    if(r)$('Info').textContent=modes[r.mode]+' · '+r.pixelWidth+' × '+r.pixelHeight+' px · '+fmt(r.triangles,0)+' Dreiecke'+
      (a&&b&&delta===null?' · Unterschiedliche Ansichtsgrößen':'')
    $('Rows').replaceChildren(...sites.map((p,i)=>{
      const button=document.createElement('button')
      button.setAttribute('aria-pressed',String(selected===p))
      button.dataset.way=p.id
      const title=document.createElement('b')
      title.textContent=(i+1)+' · '+p.name;button.append(title)
      for(const mode of Object.keys(modes)){
        const value=document.createElement('span'),res=get(p,mode)
        value.textContent=res?fmt(res.fps):'–'
        if(res)value.style.color=tone(res.fps)
        button.append(value)
      }
      button.onclick=()=>pick(p)
      return button
    }))
    $('CSV').disabled=$('JSON').disabled=!records.size
    drawMap()
  }
  function pick(p){
    if(job)return
    selected=p
    const url=new URL(location.href)
    url.searchParams.set('tool','frames');url.searchParams.set('way',selected.id)
    if(quality==='eco')url.searchParams.set('eco','1')
    else url.searchParams.delete('eco')
    history.replaceState(history.state,'',url)
    sound('select')
    message(row(selected)?modes[metric()]+' · '+selected.name+' · letzte vollständige Messung':
      'Bereit · '+selected.name+' · '+(quality==='both'?'Standard und Eco im Wechsel':'1,6 s je Ort nach Aufwärmen'))
    show()
  }
  $('Place').replaceChildren(...sites.map((p,i)=>new Option((i+1)+' · '+p.name,p.id)))
  $('Place').onchange=()=>pick(sites[$('Place').selectedIndex])
  for(const [k,btn] of Object.entries(labels))btn.onclick=()=>{quality=k;pick(selected)}
  $('Map').onclick=e=>{
    if(job)return
    const r=$('Map').getBoundingClientRect()
    const ranked=markers.map(m=>({...m,d:Math.hypot(m.x-e.clientX+r.left,m.y-e.clientY+r.top)}))
    const near=ranked.sort((a,b)=>a.d-b.d)[0]
    if(near?.d<=Math.max(28,r.width*.028))pick(near.site)
  }
  const exportRows=()=>[...records.values()]
  $('CSV').onclick=()=>write('leistung.csv',frameCSV(exportRows()),'text/csv;charset=utf-8')
  $('JSON').onclick=()=>write('leistung.json',JSON.stringify({schema:'wuppermap/frames/1',credit,
    sourceTime:net.meta.sources.streets,method:'requestAnimationFrame intervals, nearest-rank P95, display limited',
    camera:'night, same single-way flight per quality',warmupMinMs:warmup,durationMinMs:duration,
    samples:exportRows()},null,2),'application/json')
  function dispose(){
    cancelAnimationFrame(frame)
    draw?.dispose();draw=null
  }
  function busy(value){
    host.classList.toggle('f-running',value);live.hidden=!value
    for(const b of host.querySelectorAll('aside button,aside select'))b.disabled=value
    if(!value)for(const canvas of Object.values(canvases))canvas.hidden=true
  }
  function stop(text,success=false){
    if(!job)return
    dispose();job=null;busy(false)
    show();message(text)
    if(!success)notify(text)
    sound(success?'pass':'fail')
  }
  function dimensions(){
    return [map.clientWidth,map.clientHeight,devicePixelRatio||1]
  }
  function guard(){
    if(!job)return false
    if(document.hidden){stop('Tab war verdeckt. Aktuelle Messung verworfen.');return false}
    if(dimensions().some((v,i)=>v!==job.viewport[i])){
      stop('Ansichtsgröße geändert. Aktuelle Messung verworfen.');return false
    }
    return true
  }
  function schedule(fn){
    frame=requestAnimationFrame(ts=>{
      if(!guard())return
      try{fn(ts)}catch(error){stop('Messung beendet. '+error.message)}
    })
  }
  function prepare(){
    const {queue,index,viewport}=job
    const {place,mode}=queue[index],canvas=canvases[mode]
    for(const [name,c] of Object.entries(canvases)){
      c.hidden=c!==canvas
      c.id=name===mode?'sceneView':'frameOther'
    }
    $('Title').textContent=place.name
    $('Lead').textContent=modes[mode]+' · Flug '+(index+1)+' von '+queue.length
    $('Progress').value=index/queue.length
    $('Stage').textContent='Stadtmodell wird geladen'
    message(place.name+' · '+modes[mode]+' · Messung läuft')
    schedule(()=>{
      const p=new URLSearchParams({way:place.id,segment:'1'})
      if(mode==='eco')p.set('eco','1')
      const [data,relief]=model(net,p)
      data.eco=mode==='eco';data.mode=1
      draw=createScene(canvas,data,relief)
      if(!draw){stop('WebGL fehlt. Auf diesem Gerät ist kein Testflug möglich.');return}
      const [width,height,dpr]=viewport
      const length=data.route.at(-1)[3]
      const fly=t=>draw(camera(data.route,length*(.25+.5*t),width,height,1,(t-.5)*.24,1,[0,0],true))
      const intervals=[]
      let first=null,start=null,previous=null,startedAt,lastUpdate=0
      $('Stage').textContent='Aufwärmen'
      const tick=ts=>{
        if(first===null)first=ts
        if(start===null&&ts-first>=warmup){
          start=ts;startedAt=new Date().toISOString()
          $('Stage').textContent='Bildrate messen'
        }
        if(start!==null&&previous!==null&&ts>previous)intervals.push(ts-previous)
        const elapsed=start===null?0:ts-start
        if(elapsed>=duration&&intervals.length){
          const stats=frameStats(intervals)
          const record={way:place.id,name:place.name,mode,startedAt,
            cssWidth:width,cssHeight:height,dpr,pixelWidth:canvas.width,pixelHeight:canvas.height,
            triangles:draw.triangles,warmupMs:start-first,slowThresholdMs:slowMs,...stats,intervalsMs:intervals}
          records.set(key(place,mode),record)
          dispose()
          if(++job.index<queue.length){schedule(prepare);return}
          const all=queue.length>2
          stop((all?'9 Orte gemessen':place.name)+' · '+(quality==='both'?'Standard und Eco · Karte zeigt Eco':modes[mode])+
            (all?'':' · '+fmt(stats.fps)+' FPS'),true)
          return
        }
        if(start!==null)previous=ts
        if(ts-lastUpdate>=120){
          $('Progress').value=(index+elapsed/duration)/queue.length
          lastUpdate=ts
        }
        fly(elapsed/duration)
        schedule(tick)
      }
      fly(0)
      schedule(tick)
    })
  }
  function run(places){
    if(job)return
    if(document.hidden){message('Für den Test muss dieser Tab sichtbar sein.');return}
    const profiles=quality==='both'?['standard','eco']:[quality]
    const queue=places.flatMap(place=>profiles.map(mode=>({place,mode})))
    map.scrollIntoView({block:'nearest',behavior:'instant'})
    busy(true)
    job={viewport:dimensions(),queue,index:0}
    sound('scan')
    prepare()
  }
  const cancel=()=>stop('Abgebrochen. Nur abgeschlossene Flüge bleiben erhalten.')
  $('Single').onclick=()=>run([selected])
  $('All').onclick=()=>run(sites)
  $('Stop').onclick=cancel
  on(window,'keydown',e=>{if(e.key==='Escape')cancel()})
  on(document,'visibilitychange',guard)
  on(window,'pagehide',()=>stop('Seite verlassen. Aktuelle Messung verworfen.'))
  on(window,'resize',()=>{if(job)stop('Fenstergröße geändert. Aktuelle Messung verworfen.')})
  for(const c of Object.values(canvases))on(c,'webglcontextlost',e=>{
    e.preventDefault()
    if(!c.hidden)stop('WebGL-Kontext verloren. Bitte erneut messen.')
  })
  const resize=new ResizeObserver(()=>job?guard():drawMap())
  resize.observe(map)
  message('Bereit · '+selected.name+' · 1,6 s je Ort nach Aufwärmen')
  show()
  return ()=>{controller.abort();resize.disconnect();dispose();job=null;host.remove()}
}
