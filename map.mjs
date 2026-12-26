import {inspect} from './route.mjs'

const $ = id => document.getElementById(id)
const fmt = (n, digits = 0) => n.toLocaleString('de-DE', {
  minimumFractionDigits: digits, maximumFractionDigits: digits
})
const clamp = (n, a, b) => Math.min(b, Math.max(a, n))
const lime = '#c7fa65'
const warning = '#ff956f'
const ink = '#0b161b'
const map = $('overlay')
const chart = $('chart')
const slider = $('position')

$('info').onclick = () => $('about').showModal()
try {
  const request = await fetch('./data.json')
  if (!request.ok) throw Error('HTTP ' + request.status)
  start(await request.json())
  $('load').hidden = true
} catch (error) {
  console.error(error)
  $('load').textContent = 'Karte nicht verfügbar. Bitte Seite neu laden.'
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

function start(data) {
  const {route} = data
  let check = inspect(route)
  const first = route[0], last = route.at(-1), total = last[3]
  const city = Object.fromEntries(['parks','water','buildings','rail','roads','major']
    .map((key,i) => [key, layer(data[key], i < 3)]))
  let point = route[Math.floor(route.length * .51)]
  let W, H, scale, zoom = 1, cx = 0, cy = 0, showNodes = false
  let raf = 0
  const screen = ([x,y]) => [W / 2 + (x - cx) * scale, H / 2 - (y - cy) * scale]
  const world = ([x,y]) => [cx + (x - W / 2) / scale, cy - (y - H / 2) / scale]
  const delta = last[2] - first[2]
  const low = Math.floor(Math.min(...route.map(p => p[2])) / 5) * 5
  const high = Math.ceil(Math.max(...route.map(p => p[2])) / 5) * 5
  $('distance').textContent = fmt(total / 1000, 2) + ' km'
  $('length').textContent = fmt(total) + ' m'
  $('ascent').textContent = (delta > 0 ? '+' : '') + fmt(delta, 1) + ' m'
  $('count').textContent = check.raw.length
  $('date').textContent = new Date(data.timestamp).toLocaleDateString('de-DE', {timeZone:'UTC'})
  $('detail').textContent = check.over5 + ' von ' + (check.raw.length - 1) +
    ' Abständen sind länger als fünf Meter. Auch auf geraden Straßen dürfen Knoten weit auseinanderliegen. Entscheidend ist, ob der nächste Knoten über eine Kante erreichbar ist.'
  $('sampling').textContent = 'Für das Profil wurden die verbundenen Abschnitte auf höchstens fünf Meter Abstand unterteilt. An allen ' + route.length + ' Punkten wird die Geländehöhe abgefragt.'
  slider.max = total
  slider.step = '1'

  function drawBase() {
    W = map.clientWidth
    H = map.clientHeight
    scale = Math.min((H - (H < 450 ? 88 : 155)) / 930, (W - 174) / 450) * zoom
    scale = Math.max(.15, scale)
    cx = clamp(cx, -730, 730)
    cy = clamp(cy, -690, 690)
    const ctx = surface($('city'))
    const stroke = (path, tone, size) => {
      ctx.lineWidth = size
      ctx.strokeStyle = tone
      ctx.stroke(path)
    }
    ctx.save()
    ctx.translate(...screen([0,0]))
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
    ctx.save()
    ctx.translate(2,-3)
    ctx.fillStyle = '#0f1d23'
    ctx.fill(city.buildings)
    ctx.restore()
    ctx.fillStyle = '#2c3e47'
    ctx.fill(city.buildings)
    stroke(city.buildings, '#415661', .85)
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
    ctx.strokeStyle = '#17262c'
    ctx.fillStyle = '#acbdc7'
    for (const [i, [name,x,y,angle]] of labels.entries()) {
      if ((scale < .43 && i >= 4) || (scale < .6 && i >= 8) || (scale < .92 && i >= 10)) continue
      ctx.save()
      ctx.translate(...screen([x+374864-data.origin[0], y+5682335-data.origin[1]]))
      ctx.rotate(angle)
      ctx.strokeText(name,0,0)
      ctx.fillText(name,0,0)
      ctx.restore()
    }
    const metres = [200,100,50,20,10,5,2,1].find(m => m*scale <= (W < 480 ? 68 : 110)) || 1
    $('scale').textContent = metres + ' m'
    $('scale').style.width = metres*scale + 'px'
    $('minus').disabled = zoom <= 1
    $('plus').disabled = zoom >= 6
    drawRoute()
  }

  function drawRoute() {
    const ctx = surface(map)
    const thin = W < 500 || H < 500
    const width = thin ? 4 : 6
    const line = layer(check.parts.map(segment => segment.map(screen)))
    ctx.strokeStyle = '#0c1c22'
    ctx.lineWidth = width + 4
    ctx.stroke(line)
    ctx.shadowColor = '#b4ff573b'
    ctx.shadowBlur = 14
    ctx.strokeStyle = lime
    ctx.lineWidth = width
    ctx.stroke(line)
    ctx.shadowBlur = 0
    if (showNodes) {
      for (const p of check.raw) disc(ctx, screen(p), thin ? 2.7 : 3.6, ink, lime, 1.4)
    }
    if (check.gap) {
      const [a,b] = check.gap.map(screen)
      ctx.strokeStyle = warning
      ctx.lineWidth = width
      ctx.setLineDash([3,8])
      ctx.stroke(layer([[a,b]]))
      ctx.setLineDash([])
      for (const edge of [a,b]) disc(ctx, edge, 6, warning, ink, 2)
    }
    const mark = screen(point)
    disc(ctx, mark, thin ? 13 : 18, '#c7fa6538', '#c7fa6580')
    disc(ctx, mark, thin ? 6 : 8, '#fff', ink, 3)
    function label(p, letter, name, side) {
      const [x,y] = screen(p)
      if (x < -5 || x > W+5 || y < -5 || y > H+5) return
      const r = thin ? 11 : 13
      ctx.font = '600 ' + (thin ? 11 : 13) + 'px "Segoe UI", sans-serif'
      const len = Math.ceil(ctx.measureText(name).width)
      const left = side < 0 ? x - len - r - 15 : x + r
      ctx.fillStyle = '#11191ef5'
      ctx.beginPath()
      ctx.roundRect(left-6, y-r, len+26, 2*r, 7)
      ctx.fill()
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = '#fff'
      ctx.fillText(name, left + len/2 + 7, y+.5)
      disc(ctx,[x,y],r,lime,ink,2.4)
      ctx.fillStyle = ink
      ctx.fillText(letter,x,y+.5)
    }
    label(first,'A','Bachstraße',1)
    label(last,'B','Märkische Straße',-1)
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
    gradient.addColorStop(0, '#c7fa655a')
    gradient.addColorStop(1, '#c7fa6504')
    for (const part of check.parts) {
      const curve = part.map(toChart)
      const area = [...curve, [curve.at(-1)[0],h], [curve[0][0],h]]
      ctx.fillStyle = gradient
      ctx.fill(layer([area], true))
      ctx.lineWidth = 2
      ctx.strokeStyle = lime
      ctx.stroke(layer([curve]))
    }
    if (check.gap) {
      const [a,b] = check.gap.map(toChart)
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

  function select(p, follow = false) {
    point = p
    if (follow && zoom > 1) {
      const [x,y] = screen(point)
      if (x < 32 || x > W-60 || y < 36 || y > H-36) {
        cx = p[0]
        cy = p[1]
        drawBase()
      }
    }
    slider.value = Math.round(p[3])
    $('height').textContent = fmt(p[2],1) + ' m'
    $('station').textContent = 'Bei ' + fmt(p[3]) + ' m von ' + fmt(total) + ' m'
    slider.setAttribute('aria-valuetext', $('station').textContent + ', Höhe ' + $('height').textContent)
    drawRoute()
    drawChart()
  }

  function nearest(s) {
    return check.parts.flat().reduce((a,b) => Math.abs(a[3]-s) <= Math.abs(b[3]-s) ? a : b)
  }
  function stop() {
    cancelAnimationFrame(raf)
    raf = 0
    $('play').setAttribute('aria-label','Profil abspielen')
    $('play').querySelector('path').setAttribute('d','M6 3.5v17l14-8.5z')
  }
  $('play').onclick = () => {
    if (raf) return stop()
    if (!check.connected) return
    const from = point === last ? 0 : point[3]
    const startTime = performance.now()
    $('play').setAttribute('aria-label','Pausieren')
    $('play').querySelector('path').setAttribute('d','M5 4h5v16H5zM14 4h5v16h-5z')
    function tick(now) {
      const s = from + (now-startTime)*total/20000
      const next = nearest(s)
      if (next !== point) select(next,true)
      if (s >= total) stop()
      else raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop() })
  slider.oninput = () => { stop(); select(nearest(Number(slider.value)),true) }
  slider.onkeydown = e => {
    const step = {ArrowLeft:-1, ArrowRight:1, ArrowUp:1, ArrowDown:-1}[e.key]
    if (!step) return
    e.preventDefault()
    stop()
    const samples = check.parts.flat()
    select(samples[clamp(samples.indexOf(point)+step,0,samples.length-1)],true)
  }
  $('rewind').onclick = () => { stop(); select(first,true) }

  function reset() {
    zoom = 1
    cx = cy = 0
    drawBase()
  }
  function simulate(enabled) {
    stop()
    check = inspect(route, enabled)
    document.body.classList.toggle('broken', enabled)
    $('state').textContent = check.connected ? 'Durchgehend verbunden' : 'Strecke unterbrochen'
    $('mode').textContent = enabled ? 'Simulation' : 'Original'
    $('reason').textContent = enabled
      ? 'Zwischen Meter ' + fmt(check.gap[0][3]) + ' und ' + fmt(check.gap[1][3]) +
        ' fehlt jetzt die Verbindung. Der rote Bereich markiert die Lücke.'
      : 'Der größte Knotenabstand beträgt ' + fmt(check.longest,1) + ' m. Beide Punkte gehören zum selben Straßenabschnitt.'
    $('simulate').textContent = enabled ? 'Original wiederherstellen' : 'Lücke simulieren'
    $('simulate').setAttribute('aria-pressed',enabled)
    $('play').disabled = !check.connected
    reset()
    select(enabled ? check.gap[0] : point)
  }
  $('simulate').onclick = () => simulate(!check.gap)
  $('nodes').onclick = () => {
    showNodes = !showNodes
    $('nodes').setAttribute('aria-pressed',showNodes)
    drawRoute()
  }
  $('center').onclick = reset
  function zoomTo(factor, anchor) {
    const [x,y] = world(anchor)
    const next = clamp(zoom*factor,1,6)
    if (next === 1) return reset()
    cx = x - (x-cx)*zoom/next
    cy = y - (y-cy)*zoom/next
    zoom = next
    drawBase()
  }
  $('plus').onclick = () => zoomTo(1.5,screen(point))
  $('minus').onclick = () => zoomTo(1/1.5,screen(point))
  map.onwheel = e => {
    if (W <= 760 && !e.ctrlKey) return
    e.preventDefault()
    zoomTo(Math.exp(-clamp(e.deltaY,-150,150)/350), [e.offsetX,e.offsetY])
  }

  const fingers = new Map()
  let moved = false, down
  const gap = () => {
    const [a,b] = [...fingers.values()]
    return Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1]))
  }
  map.onpointerdown = e => {
    if (e.button !== 0 || fingers.size >= 2) return
    stop()
    map.setPointerCapture(e.pointerId)
    fingers.set(e.pointerId,[e.offsetX,e.offsetY])
    down = [e.offsetX,e.offsetY]
    moved = fingers.size > 1
  }
  map.onpointermove = e => {
    const prev = fingers.get(e.pointerId)
    if (!prev) return
    const now = [e.offsetX,e.offsetY]
    if (fingers.size === 2) {
      const before = gap()
      fingers.set(e.pointerId,now)
      const [a,b] = [...fingers.values()]
      zoomTo(gap()/before,[(a[0]+b[0])/2,(a[1]+b[1])/2])
      return
    }
    if (!moved && Math.hypot(now[0]-down[0],now[1]-down[1]) < 4) return
    moved = true
    fingers.set(e.pointerId,now)
    cx -= (now[0]-prev[0])/scale
    cy += (now[1]-prev[1])/scale
    drawBase()
  }
  map.onpointerup = e => {
    if (!fingers.delete(e.pointerId) || moved) return
    const dist = p => {
      const [x,y] = screen(p)
      return Math.hypot(e.offsetX-x,e.offsetY-y)
    }
    const picked = check.parts.flat().reduce((a,b) => dist(a)<dist(b) ? a : b)
    if (dist(picked)<35) select(picked)
  }
  map.onlostpointercapture = map.onpointercancel = e => fingers.delete(e.pointerId)
  const resize = new ResizeObserver(() => { drawBase(); drawChart() })
  resize.observe(map)
  resize.observe(chart)
  simulate(false)
}
