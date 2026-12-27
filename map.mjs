import {createAudio} from './audio.mjs'
import {marker,rain,mini} from './drive.mjs'
import {loadCity,model} from './network.mjs'
import {inspect} from './route.mjs'
import {sampleRoad} from './surface.mjs'
import {createScene, camera, routeAt} from './scene.mjs'

const $ = id => document.getElementById(id)
const fmt = (n, digits = 0) => n.toLocaleString('de-DE', {
  minimumFractionDigits: digits, maximumFractionDigits: digits
})
const clamp = (n, a, b) => Math.min(b, Math.max(a, n))
const gold = '#ffae55'
const warning = '#ff7354'
const ink = '#0b161b'
const map = $('overlay')
const chart = $('chart')
const slider = $('position')

const audio=createAudio($('sound'),$('volume'))
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
let notification
function message(label){
  clearTimeout(notification)
  $('effects').hidden=false
  $('effects').textContent=label
  notification=setTimeout(()=>$('effects').hidden=true,1450)
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button,a')
  if(!b||['simulate','audit','bench','play','sound'].includes(b.id))return
  audio.effect('click')
})
$('sound').addEventListener('click',()=>setTimeout(()=>message($('sound').getAttribute('aria-pressed')==='true'?'Ton an':'Ton aus'),60))
$('info').onclick = () => $('about').showModal()
try {
  const params=new URLSearchParams(location.search)
  if(params.has('way')){
    // Imported lines have no matching road in the city used for free driving.
    const way=Number(params.get('way')),from=Number(params.get('from'))
    if(way>0)$('free').href='freifahrt.html?'+new URLSearchParams(from>0?{from,way}:{way})
    else $('free').hidden=true
    $('load').textContent='Stadtmodell und Gelände werden geladen …'
    let net=await loadCity(true)
    if(params.get('way')==='-1'){
      const {importLine,lineSlot}=await import('./import.mjs')
      net=importLine(net,JSON.parse(sessionStorage.getItem(lineSlot(params))))
    }
    start(...model(net,params))
  }else{
  const [request,heights] = await Promise.all([fetch('./data.json'),fetch('./relief.json')])
  if (!request.ok) throw Error('HTTP ' + request.status)
  start(await request.json(),await heights.json())
  }
  $('load').hidden = true
} catch (error) {
  console.error(error)
  $('load').textContent = 'Strecke nicht verfügbar. Bitte über die Stadtkarte neu wählen.'
}

function surface(canvas) {
  const ratio = Math.min(2, window.devicePixelRatio || 1)
  const {clientWidth: w, clientHeight: h} = canvas
  const ctx = canvas.getContext('2d')
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.clearRect(0, 0, w, h)
  ctx.lineCap = ctx.lineJoin = 'round'
  return ctx
}

function layer(lines, close = false) {
  const path = new Path2D()
  for (const line of lines) {
    path.moveTo(...line[0])
    for (let i = 1; i < line.length; i++) path.lineTo(...line[i])
    if (close) path.closePath()
  }
  return path
}

function disc(ctx, [x, y], radius, color, outline, weight = 1) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, 2 * Math.PI)
  ctx.fill()
  if (outline) {
    ctx.strokeStyle = outline
    ctx.lineWidth = weight
    ctx.stroke()
  }
}

function start(data,relief) {
  const {route} = data
  const params=new URLSearchParams(location.search)
  const editor=new URL('werkstatt.html',location.href)
  editor.searchParams.set('way',params.get('way')||'241095951')
  if(params.has('from'))editor.searchParams.set('from',params.get('from'))
  if(params.has('piece'))editor.searchParams.set('piece',params.get('piece'))
  if(params.get('segment')==='1')editor.searchParams.set('segment','1')
  for(const id of ['studio','studioDetails']){
    const link=$(id)
    link.href=editor.href
    if(data.width)link.onclick=()=>{
      editor.searchParams.set('at',(point[3]+data.offset).toFixed(4))
      link.href=editor.href
    }
  }
  if(!data.title)$('studioDetails').textContent='Westkotter Straße im Stadtdatensatz bearbeiten'
  data.mode=Math.max(0,['dusk','night','rain'].indexOf(params.get('sky')))
  let follow=params.has('car')
  const drawMini=mini($('mini'),route)
  data.eco=params.has('eco')
  const other=new URL(location.href)
  if(data.eco)other.searchParams.delete('eco')
  else other.searchParams.set('eco','1')
  for(const id of ['eco','alternate']){
    $(id).href=other.href
    $(id).textContent=data.eco?'Standardmodus laden':'Sparmodus laden'
  }
  if(data.title){
    const h=document.querySelector('h1')
    h.textContent=data.title
    if(data.title.length>19)h.classList.add('long')
    document.title=data.title+' · WupperMap'
    $('map').setAttribute('aria-label','Karte · '+data.title)
    document.querySelector('.title .place').textContent='Wuppertal · '+fmt(data.full/1000,2)+' km gesamt'
    document.querySelector('.row.ends').innerHTML='<span>Start</span><span>Ziel</span>'
    $('original').hidden=true
    $('buildings').textContent=fmt(data.buildings.length)+' Gebäude im Ausschnitt. Die Höhen stammen aus OSM oder sind geschätzt. Gelände im 20-Meter-Raster. Die Straßenbreite ist schematisch.'
    $('browse').href='atlas.html?'+params
    if(data.width)$('buildings').textContent=fmt(data.buildings.length)+' Gebäude im Ausschnitt. Die Entwurfsbreite beträgt '+fmt(data.width,1)+' m. Die Darstellung hebt die Fahrbahn leicht an. Messungen verwenden die Entwurfshöhen.'
    if(data.count>1){
      $('parts').hidden=false
      $('part').textContent='Abschnitt '+(data.part+1)+' / '+data.count
      for(const [id,p] of [['prev',data.part-1],['next',data.part+1]])if(p>=0&&p<data.count){
        const url=new URL(location.href)
        url.searchParams.set('part',p)
        url.searchParams.delete('ride')
        url.searchParams.delete('at')
        $(id).href=url.href
      }
    }
  }
  const check = inspect(route)
  const first = route[0], last = route.at(-1), total = last[3]
  const city = Object.fromEntries(['parks','water','buildings','rail','roads','major']
    .map((key,i) => [key, layer(data[key], i < 3)]))
  let point=first, parts=[route], cut=null, samples, report, showNodes=false
  let W, H, scale, zoom=1, cx=0, cy=0, angle=0, flight=0, raf=0, pan=[0,0]
  let render
  try { render=createScene($('world'),data,relief) }
  catch (error) { console.error(error) }
  let three=Boolean(render)
  let screen
  const skies=['Abend','Nacht','Regen']
  const icons=['M2 17h20M6 20h12M4 13H2m20 0h-2M5 5l2 2m10 0 2-2M12 2v3M6 14a6 6 0 1 1 12 0',
    'M20 14A9 9 0 0 1 10 3a9 9 0 1 0 10 11ZM17 3v6m-3-3h6',
    'M6 14a4 4 0 1 1 1-8 6 6 0 0 1 11 2 3 3 0 0 1 0 6H6M7 17l-2 4m8-4-2 4m8-4-2 4']
  function settings(){
    $('weather').querySelector('path').setAttribute('d',icons[data.mode])
    $('weather').querySelector('span').textContent=skies[data.mode]
    $('weather').setAttribute('aria-label',skies[data.mode]+' · Wetter wechseln')
    $('follow').setAttribute('aria-pressed',String(follow))
    for(const a of [null,$('next'),$('prev'),$('alternate'),$('eco')]){
      if(a&&!a.hasAttribute('href'))continue
      const u=new URL(a?a.href:location.href)
      if(follow)u.searchParams.set('car','1')
      else u.searchParams.delete('car')
      if(data.mode)u.searchParams.set('sky',['dusk','night','rain'][data.mode])
      else u.searchParams.delete('sky')
      if(a)a.href=u.href
      else {
        history.replaceState(null,'',u)
        const run=new URL('fahren.html',location.href)
        for(const k of ['way','from','segment','part','sky','eco','at','piece'])if(u.searchParams.has(k))run.searchParams.set(k,u.searchParams.get(k))
        $('drive').href=run.href
        run.searchParams.set('review','1')
        $('instant').href=run.href
      }
    }
  }
  $('weather').onclick=()=>{
    data.mode=(data.mode+1)%3
    settings();message(skies[data.mode])
    audio.travel(!!raf,data.mode===2)
    drawBase()
  }
  $('follow').onclick=()=>{
    follow=!follow
    angle=0;flight=1;zoom=1
    settings();message(follow?'Fahrzeugansicht':'Flugansicht')
    drawBase()
    if(!raf)stop()
  }
  settings()
  const delta = last[2] - first[2]
  const low = Math.floor(Math.min(...route.map(p => p[2])) / 5) * 5
  const high = Math.max(low+5,Math.ceil(Math.max(...route.map(p => p[2])) / 5) * 5)
  $('distance').textContent = fmt(total / 1000, 2) + ' km'
  $('ascent').textContent = (delta > 0 ? '+' : '') + fmt(delta, 1) + ' m'
  $('date').textContent = new Date(data.timestamp).toLocaleDateString('de-DE', {timeZone:'UTC'})
  $('detail').textContent = check.raw.length + ' Knoten bilden die Strecke. Der größte Abstand beträgt ' +
    fmt(check.longest,1) + ' m. Auch auf geraden Straßen dürfen Knoten weit auseinanderliegen.'
  $('sampling').textContent = 'Das Geländeprofil hat ' + route.length + ' Punkte mit höchstens fünf Metern horizontalem Abstand.'
  if(data.width)$('sampling').textContent='Das Fahrbahnprofil enthält '+route.length+' Punkte mit den Höhenkorrekturen aus der Werkstatt.'
  slider.max = total
  slider.step = '1'
  function flatMap() {
    scale = Math.max(.13, Math.min((H*.59) / 930, (W - 164) / 450)) * zoom
    screen=([x,y])=>[W/2+(x-cx)*scale,H*.42-(y-cy)*scale]
    const ctx = surface($('city'))
    const stroke = (path, tone, size) => {
      ctx.lineWidth = size
      ctx.strokeStyle = tone
      ctx.stroke(path)
    }
    ctx.save()
    ctx.translate(...screen([0,0,0]))
    ctx.scale(scale, -scale)
    ctx.fillStyle = '#224239'
    ctx.fill(city.parks)
    ctx.fillStyle = '#175576'
    ctx.fill(city.water)
    stroke(city.rail, '#3a5054', 3)
    ctx.setLineDash([2,4])
    stroke(city.rail, '#14252c', 1.8)
    ctx.setLineDash([])
    stroke(city.roads, '#101f25', 9)
    stroke(city.major, '#101f25', 16)
    stroke(city.roads, '#394b54', 5.5)
    stroke(city.major, '#52656c', 10)
    if(data.width)stroke(layer([route]),'#258c87',data.width)
    ctx.save()
    ctx.translate(2,-3)
    ctx.fillStyle = '#0f1d23'
    ctx.fill(city.buildings)
    ctx.restore()
    ctx.fillStyle = '#2a3b50'
    ctx.fill(city.buildings)
    stroke(city.buildings, '#465970', .85)
    ctx.restore()
    // OSM street labels relative to the published UTM origin.
    const labels = [
      ['Klingelholl',-265,275,.09],['Bredde',142,-302,.11],
      ['Eintrachtstraße',108,162,-1],['Münzstraße',-399,-121,-.24],
      ['Germanenstraße',170,8,-1.23],['Sternstraße',426,-308,.17],
      ['Lentzestraße',376,249,.12],['Feldstraße',292,-120,-1.1],
      ['Stahlstraße',-351,335,-.65],['Berliner Straße',408,-497,-.15],
      ['Wuppermannstraße',-324,-245,-.24],['Wikingerstraße',528,-334,-1.39]
    ]
    ctx.font = '500 ' + (W > 600 ? 12 : 10) + 'px "Segoe UI", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineWidth = 3
    ctx.strokeStyle = '#17273c'
    ctx.fillStyle = '#acbdc7'
    for (const [i, [name,x,y,angle]] of (data.title?[]:labels).entries()) {
      if ((scale < .43 && i >= 4) || (scale < .6 && i >= 8) || (scale < .92 && i >= 10)) continue
      ctx.save()
      ctx.translate(...screen([x+374864-data.origin[0], y+5682335-data.origin[1]]))
      ctx.rotate(angle)
      ctx.strokeText(name,0,0)
      ctx.fillText(name,0,0)
      ctx.restore()
    }

  }
  function drawBase() {
    W=map.clientWidth
    H=map.clientHeight
    $('world').hidden=!three
    $('city').hidden=three
    $('follow').hidden=$('weather').hidden=!three
    $('dimension').hidden=!render
    $('dimension').textContent=three?'2D':'3D'
    $('viewNote').textContent=render?'':'2D-Ansicht · WebGL nicht verfügbar'
    $('minus').disabled=zoom<=1
    $('plus').disabled=zoom>=4
    if(three) {
      const cam=camera(route,point[3],W,H,flight,angle,zoom,pan,!!data.title,follow)
      render(cam)
      screen=cam.project
    } else flatMap()
    drawRoute()
  }

  function drawRoute() {
    const ctx=surface(map)
    const thin=W<600
    const chase=three&&follow&&flight>.7&&!cut
    const width=chase?3:flight>.5?5:thin?3.5:5
    if(three&&data.mode===2)rain(ctx,W,H,reduced.matches?0:performance.now(),data.eco)
    const valid=p=>p && p[0]>-W*3 && p[0]<W*4 && p[1]>-H*3 && p[1]<H*4
    const path=new Path2D()
    for(const part of parts){
      let drawing=false
      for(const q of part){
        if(chase&&(q[3]<point[3]+3||q[3]>point[3]+170))continue
        const pos=screen(q)
        if(!valid(pos)){drawing=false;continue}
        if(drawing)path.lineTo(pos[0],pos[1])
        else path.moveTo(pos[0],pos[1])
        drawing=true
      }
    }
    ctx.lineWidth=width+3
    ctx.strokeStyle=chase?'#a5622844':'#4b2d26'
    ctx.stroke(path)
    ctx.shadowColor='#ff882edb'
    ctx.shadowBlur=14
    ctx.lineWidth=width
    ctx.strokeStyle='#ff983a'
    ctx.stroke(path)
    ctx.shadowBlur=0
    ctx.strokeStyle='#ffdd98'
    ctx.lineWidth=width*.43
    ctx.stroke(path)
    if(chase)marker(ctx,route,point,screen)
    if(showNodes) for(const node of check.raw) {
      const pos=screen(node)
      if(valid(pos)) disc(ctx,pos,3.8,ink,gold,1.7)
    }
    if(cut) {
      const gap=cut.map(screen)
      if(gap.every(valid)) {
        ctx.strokeStyle='#ff573f'
        ctx.setLineDash([2,6])
        ctx.lineWidth=6
        ctx.stroke(layer([gap]))
        ctx.setLineDash([])
        for(const pos of gap) disc(ctx,pos,6,'#fa6348','#ffdac9',2)
      }
    }
    function caption(p, name, side, color='#f3f6fc') {
      const pos=screen(p)
      if(!valid(pos))return
      const [x,y]=pos
      if(y<55 || y>H*.81 || x<0 || x>W) return
      ctx.font='600 '+(thin?11:13)+'px "Segoe UI", sans-serif'
      const len=ctx.measureText(name).width+24
      let left=side>0?x+12:x-12-len
      if(left<5||left+len>W-50) left=side<0?x+12:x-12-len
      left=clamp(left,6,W-len-8)
      const top=y-(''+name).startsWith('Fehl')*25-16
      ctx.fillStyle='#0a1322ec'
      ctx.strokeStyle='#cedbf032'
      ctx.lineWidth=1
      ctx.beginPath()
      ctx.roundRect(left,top,len,32,12)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle=color
      ctx.textAlign='center'
      ctx.textBaseline='middle'
      ctx.fillText(name,left+len/2,top+15)
      disc(ctx,[x,y],5,gold,ink,2)
    }
    if(flight<.3) {
      caption(first,data.title?'Start':'Bachstraße',1)
      caption(last,data.title?'Ziel':'Märkische Straße',-1)
    }
    const pos=screen(point)
    if(valid(pos)&&!chase) {
      if(cut) caption(point,'Fehlender Boden',1,'#ffb39d')
      disc(ctx,pos,15,cut?'#ff574344':'#ffb35333',cut?warning:'#ffbe6299')
      disc(ctx,pos,7,cut?warning:'#fff',ink,2.4)
    }
  }

  function drawChart() {
    const ctx = surface(chart)
    const w = chart.clientWidth, h = chart.clientHeight
    const toChart = p => [5 + p[3] / total * (w-10), h-6 - (p[2]-low) / (high-low) * (h-15)]
    ctx.strokeStyle = '#344248'
    ctx.lineWidth = 1
    ctx.setLineDash([3,5])
    for (const y of [10, h/2, h-2]) ctx.stroke(layer([[[0,y],[w,y]]]))
    ctx.setLineDash([])
    const gradient = ctx.createLinearGradient(0,0,0,h)
    gradient.addColorStop(0, '#ffab525a')
    gradient.addColorStop(1, '#ffab5204')
    for (const part of parts) {
      const curve = part.map(toChart)
      const area = [...curve, [curve.at(-1)[0],h], [curve[0][0],h]]
      ctx.fillStyle = gradient
      ctx.fill(layer([area], true))
      ctx.lineWidth = 2
      ctx.strokeStyle = gold
      ctx.stroke(layer([curve]))
    }
    if (cut) {
      const [a,b] = cut.map(toChart)
      ctx.fillStyle = '#ff956f25'
      ctx.fillRect(a[0],0,b[0]-a[0],h)
      for (const p of [a,b]) disc(ctx,p,3,warning)
    }
    const [x,y] = toChart(point)
    ctx.lineWidth = 1.25
    ctx.strokeStyle = '#e0ead8'
    ctx.stroke(layer([[[x,2],[x,h]]]))
    disc(ctx,[x,y],4,'white',ink,2)
  }


  function select(s) {
    point=routeAt(route,clamp(s,0,total))
    if(raf){
      drawMini(point)
      $('remaining').textContent=fmt(total-point[3])+' m'
      const ahead=routeAt(route,Math.min(total,point[3]+10))
      const slope=(ahead[2]-point[2])/Math.max(1,ahead[3]-point[3])
      audio.update(Math.min(1,point[3]/30,(total-point[3])/32),slope,
        total/(run?8:33),three&&follow)
    }
    slider.value=Math.round(point[3])
    $('height').textContent=(data.width?'Fahrbahn ':'Gelände ')+fmt(point[2],1)+' m'
    $('station').textContent=fmt(point[3])+' / '+fmt(total)+' m'
    slider.setAttribute('aria-valuetext',$('station').textContent+', '+$('height').textContent)
    if(three) drawBase()
    else drawRoute()
    drawChart()
  }
  let run=null
  function stop(){
    run=null
    cancelAnimationFrame(raf)
    raf=0
    $('trip').hidden=true
    document.body.classList.remove('riding')
    audio.travel(false,false)
    $('play').querySelector('span').textContent=three?(point[3]>0&&point[3]<total?'Weiter':follow?'Losfahren':'Kamerafahrt'):'Profil abspielen'
    $('play').querySelector('path').setAttribute('d','M6 3.5v17l14-8.5z')
  }
  function reset(){
    flight=angle=cx=cy=0
    zoom=1
    pan=[0,0]
    stop()
    drawBase()
  }
  function play(measure=false){
    if(raf){audio.effect('stop');return stop()}
    if(cut) return
    $('result').hidden=true
    if(measure===true)run=[]
    document.body.classList.add('riding')
    $('trip').hidden=false
    audio.effect('lift')
    audio.travel(true,data.mode===2)
    const from=point[3]>=total-.1?0:point[3]
    const transition=three&&flight<1&&!matchMedia('(prefers-reduced-motion: reduce)').matches?Math.max(800,(1-flight)*1550):0
    const initial=flight, startAngle=angle, startZoom=zoom
    let time=0, previous
    $('play').querySelector('span').textContent='Pause'
    $('play').querySelector('path').setAttribute('d','M5 4h5v16H5zM14 4h5v16h-5z')
    function tick(now){
      if(previous){
        if(run&&time>=transition)run.push(now-previous)
        time+=run?now-previous:Math.min(now-previous,130)
      }
      previous=now
      const t=transition?clamp(time/transition,0,1):1
      const f=t*t*(3-2*t)
      flight=three?initial+(1-initial)*f:0
      angle=startAngle*(1-f)
      if(three) zoom=1+(startZoom-1)*(1-f)
      const s=from+Math.max(0,time-transition)*total/(run?8000:33000)
      select(s)
      if(s>=total){
        audio.effect('finish')
        if(run)finish(run)
        else if(data.count>data.part+1){
          const url=new URL($('next').href)
          url.searchParams.set('ride','1')
          audio.carry(url)
          location.replace(url.href)
        }
        stop()
      }
      else raf=requestAnimationFrame(tick)
    }
    raf=requestAnimationFrame(tick)
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})
  $('play').onclick=()=>play()
  $('info').onclick=()=>{stop();$('about').showModal()}
  $('bench').onclick=()=>{
    test(false)
    $('result').hidden=true
    flight=three?1:0
    select(0)
    play(true)
  }
  function finish(frames){
    const ms=frames.reduce((a,b)=>a+b,0)
    if(!ms)return
    const sorted=[...frames].sort((a,b)=>a-b)
    const p95=sorted[Math.ceil(frames.length*.95)-1]
    const fps=1000*frames.length/ms
    const slow=frames.filter(f=>f>50).length
    const canvas=three?$('world'):$('city')
    const record={route:data.title||'Westkotter Straße',part:(data.part||0)+1,
      way:params.get('way'),from:params.get('from'),renderer:three?'WebGL':'2D',
      sky:skies[data.mode],follow,eco:data.eco,width:canvas.width,height:canvas.height,fps,p95,slow,ms,frames,report}
    $('fps').textContent=fmt(fps,1)+' FPS · '+record.renderer
    $('timing').textContent=fmt(ms/1000,1)+' s · '+record.width+' × '+record.height+' px · '+(data.eco?'Sparmodus':'Standard')+
      '. 95 % der Bildabstände lagen bei höchstens '+fmt(p95,1)+' ms. '+slow+' über 50 ms.'
    $('recommend').textContent=(fps<30||p95>50?(data.eco?'Für mehr Reserven 2D wählen.':'Sparmodus ausprobieren.'):'Die Fahrt blieb im Zielbereich.')+' Lokale Browsermessung, keine B7-Bildrate.'
    $('saveRun').onclick=()=>download(record,'wuppermap-fps.json')
    $('metrics').showModal()
  }
  slider.oninput=()=>{
    stop()
    if(cut) test(false)
    if(three) { flight=1;angle=0;zoom=1 }
    select(Number(slider.value))
    stop()
  }
  $('dimension').onclick=()=>{three=!three;reset()}
  $('center').onclick=()=>{reset();select(cut?cut[0][3]:0)}
  function zoomBy(factor){
    stop()
    zoom=clamp(zoom*factor,1,4)
    if(zoom===1)cx=cy=0
    drawBase()
  }
  $('plus').onclick=()=>zoomBy(1.3)
  $('minus').onclick=()=>zoomBy(1/1.3)
  $('nodes').onclick=()=>{
    showNodes=!showNodes
    $('nodes').textContent=showNodes?'OSM-Knoten ausblenden':'OSM-Knoten einblenden'
    $('nodes').setAttribute('aria-pressed',showNodes)
    $('about').close()
    drawRoute()
  }
  $('world').addEventListener('webglcontextlost',event=>{
    event.preventDefault()
    render=null
    three=false
    reset()
  })
  $('world').addEventListener('webglcontextrestored',()=>{
    render=createScene($('world'),data,relief)
    three=Boolean(render)
    reset()
  })

  function test(broken){
    stop()
    const inspection=sampleRoad(route,broken,data.width??6)
    samples=inspection.samples
    report=inspection.report
    audio.effect(report.ok?'check':'warn')
    const missing=report.issues.filter(i=>i.code==='NO_SURFACE')
    cut=null
    parts=[route]
    if(missing.length){
      const a=missing[0].index-1, b=missing.at(-1).index+1
      cut=[route[a],route[b]]
      parts=[route.slice(0,a+1),route.slice(b)]
    }
    document.body.classList.toggle('broken',broken)
    const anomaly=report.issues[0]
    $('simulate').disabled=route.length<5||(!cut&&broken)
    $('bench').disabled=broken
    $('mode').textContent=broken?'Test mit entfernter Fahrbahn':'Fahrbahntest'
    $('state').textContent=report.ok?report.checked+' von '+report.checked+' Treffern':missing.length?missing.length+' Punkte ohne Boden':'Höhe prüfen'
    $('reason').textContent=report.ok?
      'An '+report.checked+' Stellen trifft ein Prüfstrahl von oben die Fahrbahn. Entferne ein Stück, um zu sehen, wo ein Fahrzeug den Boden verlieren könnte.':
      !missing.length?anomaly.code+' bei '+fmt(anomaly.s,1)+' m · Abweichung '+fmt(anomaly.delta,2)+' m. In engen Kurven können sich Flächen überlagern.':
      'Zwischen Meter '+fmt(missing[0].s)+' und '+fmt(missing.at(-1).s)+' treffen die Prüfstrahlen keine Fahrbahn. Die Straßenlinie allein würde diesen Fehler übersehen.'
    $('simulate').textContent=broken?'Wiederherstellen':'Boden entfernen'
    $('simulate').setAttribute('aria-pressed',broken)
    $('play').disabled=broken
    $('instant').hidden=broken
    reset()
    if((cut||anomaly) && three) flight=.98
    select(cut?(cut[0][3]+cut[1][3])/2:anomaly?.s||0)
  }
  $('audit').onclick=()=>{
    if(!$('result').hidden) return $('dismiss').click()
    test(false)
    $('result').hidden=false
    $('dismiss').focus({preventScroll:true})
  }
  $('dismiss').onclick=()=>{
    $('result').hidden=true
    if(cut)test(false)
    $('audit').focus({preventScroll:true})
  }
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!$('result').hidden&&!$('about').open)$('dismiss').click()
  })
  $('simulate').onclick=()=>test(!cut)
  $('report').onclick=()=>download(samples,(data.title?'wuppermap':'westkotter')+(cut?'-gap.json':'-road.json'))
  function download(value,name){
    const blob=new Blob([JSON.stringify(value)],{type:'application/json'})
    const link=document.createElement('a')
    link.href=URL.createObjectURL(blob)
    link.download=name
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),3000)
  }
  map.onwheel=e=>{
    e.preventDefault()
    zoomBy(Math.exp(-clamp(e.deltaY,-150,150)/350))
  }
  const fingers=new Map()
  let moved=false, down
  function spacing() {
    const [a,b]=[...fingers.values()]
    return Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1]))
  }
  map.onpointerdown=e=>{
    if(e.button!==0||fingers.size>=2)return
    stop()
    map.setPointerCapture(e.pointerId)
    fingers.set(e.pointerId,[e.offsetX,e.offsetY])
    down=[e.offsetX,e.offsetY]
    moved=fingers.size>1
  }
  map.onpointermove=e=>{
    const prev=fingers.get(e.pointerId)
    if(!prev)return
    const now=[e.offsetX,e.offsetY]
    if(fingers.size===2) {
      const before=spacing()
      fingers.set(e.pointerId,now)
      zoomBy(spacing()/before)
      return
    }
    if(!moved&&Math.hypot(now[0]-down[0],now[1]-down[1])<4)return
    moved=true
    fingers.set(e.pointerId,now)
    if(three) {
      angle+=(now[0]-prev[0])*.006
      zoom=clamp(zoom*Math.exp((now[1]-prev[1])*.004),1,4)
    } else {
      cx=clamp(cx-(now[0]-prev[0])/scale,-760,760)
      cy=clamp(cy+(now[1]-prev[1])/scale,-670,670)
    }
    drawBase()
  }
  map.onpointerup=e=>{
    if(!fingers.delete(e.pointerId)||moved||cut)return
    const dist=p=>{
      const pos=screen(p)
      return pos?Math.hypot(e.offsetX-pos[0],e.offsetY-pos[1]):Infinity
    }
    const picked=route.reduce((a,b)=>dist(a)<dist(b)?a:b)
    if(dist(picked)<35)select(picked[3])
  }
  map.onlostpointercapture=map.onpointercancel=e=>fingers.delete(e.pointerId)
  const resize=new ResizeObserver(()=>{drawBase();drawChart()})
  resize.observe(map)
  resize.observe(chart)
  reset()
  if(three) flight=follow?1:data.title ? .94 : .82
  const station=Number(params.get('at'))
  select(data.width&&Number.isFinite(station)?Math.max(0,station-data.offset):0)
  if(point[3]>0)stop()
  if(params.has("ride"))play()
  else if(params.has("check"))$('audit').click()
}
