import {clean} from './network.mjs'
import {junctions,planFor,readPlan,traffic,lane} from './junction.mjs'

const alpha=i=>'ABCDEF'[i]
const fmt=(x,n=0)=>x.toLocaleString('de-DE',{maximumFractionDigits:n})
const mint='#63edce',orange='#ffaf58',red='#ff796b'
const lights={green:mint,amber:orange,clear:red}
const words={green:'Grün',amber:'Gelb',clear:'Räumzeit'}
const warmup=68

function box(c,x,y,w,h,r,color){
  c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,r);c.fill()
}
function dot(c,x,y,r,color){
  c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()
}
function path(c,points,width,color){
  c.beginPath()
  for(const [x,y] of points)c.lineTo(x,y)
  c.strokeStyle=color;c.lineWidth=width;c.stroke()
}

// Static street and building layer, cached separately from cars and signals.
function mapBase(canvas,site,blocks){
  const w=canvas.clientWidth,h=canvas.clientHeight
  const dpr=Math.min(devicePixelRatio||1,2)
  const bg=document.createElement('canvas'),c=bg.getContext('2d')
  bg.width=canvas.width=Math.round(w*dpr);bg.height=canvas.height=Math.round(h*dpr)
  const r=site.radius,scale=Math.max(.4,Math.min(w-16,h-161)/(2*(r+21)))
  const cx=w/2,cy=h/2+2
  const transform=[dpr*scale,0,0,dpr*scale,dpr*cx,dpr*cy]
  c.fillStyle='#0c1926';c.fillRect(0,0,bg.width,bg.height)
  c.setTransform(...transform)
  for(let i=-100;i<=100;i+=5){
    path(c,[[i,-100],[i,100]],.055,'#1b2b39')
    path(c,[[-100,i],[100,i]],.055,'#1b2b39')
  }
  for(const b of blocks){
    c.beginPath()
    for(let i=1;i<b.length;i+=2)c.lineTo(b[i]-site.x,site.y-b[i+1])
    c.closePath()
    c.fillStyle='#162b39';c.fill();c.strokeStyle='#263f50';c.lineWidth=.11;c.stroke()
  }
  for(const [width,color] of [[10,'#09131e'],[9.5,'#314450'],[8.75,'#667882'],[8.4,'#1f2c39']]){
    dot(c,0,0,r*.78+width/2-3.1,color)
    for(const a of site.arms)path(c,[[0,0],lane(a,220,0)],width,color)
  }
  for(const a of site.arms){
    c.save()
    c.rotate(Math.atan2(a.dy,a.dx))
    for(const y of [-3.34,3.34])path(c,[[r,y],[220,y]],.1,'#93a8b4')
    for(let s=r;s<120;s+=4)path(c,[[s,0],[s+2,0]],.12,'#8e9da7')
    for(const y of [-1.6,1.6]){
      path(c,[[r,y],[220,y]],1.8,'#16232d77')
      const direction=Math.sign(y)
      c.save();c.translate(r+7,y);c.scale(direction,1)
      path(c,[[-1.4,0],[1,0]],.18,'#8ca2b6')
      path(c,[[.15,-.58],[1,0],[.15,.58]],.18,'#8ca2b6')
      c.restore()
    }
    for(let i=-3;i<=3;i++)box(c,r+1,i*.92-.21,1.55,.42,.04,'#d7e3ed69')
    box(c,r,-3.3,.24,3.3,.02,'#e5edf1')
    c.restore()
  }
  return {bg,transform,scale,cx,cy,w,h,dpr}
}

function vehicle(c,car){
  const [x,y]=car.path.at(car.s),[u,v]=car.path.at(car.s+.12)
  const paint=['#d7e6f4','#ff9c52','#7b9ee3','#e77069','#4eb5ad','#bfc9d3'][car.id%6]
  c.save();c.translate(x,y);c.rotate(Math.atan2(v-y,u-x))
  box(c,-2.16,-.72,4.52,1.98,.61,'#010812ae')
  box(c,-2.1,-.91,4.2,1.82,.47,paint)
  box(c,-1.59,-.76,2.77,1.52,.36,'#0f2234')
  box(c,-1.04,-.7,1.53,1.4,.25,paint)
  box(c,-.9,-.6,1.25,.17,.08,'#ffffff3b')
  for(const side of [-.61,.61]){
    box(c,1.87,side-.16,.21,.32,.07,'#fff6ce')
    box(c,-2.1,side-.18,.23,.36,.04,car.speed<1?'#ff3f35':'#90372d')
    if(car.speed<1)dot(c,-2.12,side,.37,'#ff55364d')
  }
  c.restore()
}

function paint(c,base,site,sim,selected){
  const {bg,transform,scale,cx,cy,w,h,dpr}=base
  c.setTransform(1,0,0,1,0,0);c.drawImage(bg,0,0)
  c.setTransform(...transform)
  c.lineCap=c.lineJoin='round'
  for(const p of sim.paths[selected])if(p){
    path(c,p.points,.62,'#ffaf581d')
    c.setLineDash([.48,.5]);path(c,p.points,.15,orange);c.setLineDash([])
  }
  if(sim.active)path(c,sim.active.path.points,.39,'#63edce96')
  for(const car of sim.cars)if(Math.abs(car.s)<120)vehicle(c,car)
  c.setTransform(dpr,0,0,dpr,0,0)
  for(const [i,a] of site.arms.entries()){
    const color=i===sim.arm?lights[sim.phase]:red
    const [x,y]=lane(a,site.radius+1,-4.25)
    const dotSize=Math.min(4.4,Math.max(2.5,scale*.41))
    c.save();c.translate(cx+x*scale,cy+y*scale)
    box(c,-dotSize*1.65,-dotSize*4.52,dotSize*3.3,dotSize*9.04,dotSize*1.4,'#020a10')
    for(const [k,value] of [red,orange,mint].entries()){
      const offset=(k-1)*dotSize*2.7
      if(value===color)dot(c,0,offset,dotSize*1.9,value+'42')
      dot(c,0,offset,dotSize,value===color?color:'#314253')
    }
    c.restore()
    const [u,v]=lane(a,site.radius+13,-5.7)
    const px=cx+u*scale,py=cy+v*scale
    dot(c,px,py,14,i===selected?orange:'#435868')
    dot(c,px,py,12,i===selected?'#4a321f':'#101c29')
    c.font='700 14px Archivo, sans-serif';c.textAlign='center';c.textBaseline='middle'
    c.fillStyle=i===selected?orange:'#eef4fa';c.fillText(alpha(i),px,py)
  }
  const g=c.createLinearGradient(0,0,0,h)
  g.addColorStop(0,'#08111cf2');g.addColorStop(.24,'#08111c00')
  g.addColorStop(.74,'#08111c00');g.addColorStop(1,'#08111cf5')
  c.fillStyle=g;c.fillRect(0,0,w,h)
}

export function mountJunction(root,{net,params,notify,sound}){
  const catalog=junctions(net)
  const byId=new Map(catalog.map(s=>[s.node,s]))
  const names=catalog.map(s=>clean(s.name+' '+s.node))
  root.innerHTML=`
    <div class="jLab">
      <section class="jScene" aria-label="Kreuzungssimulation">
        <canvas id="jCanvas" role="img" aria-label="Modell mit Fahrspuren, Ampeln und Fahrzeugen. Norden ist oben."></canvas>
        <div class="jHead">
          <div><small id="jCoords"></small><h2 id="jTitle"></h2></div>
          <div class="jNorth"><svg viewBox="0 0 24 24"><path d="M12 2L4 22l8-5 8 5Z"/></svg>N</div>
        </div>
        <div class="jFoot">
          <div class="jLive"><strong id="jPhase"></strong><span id="jFlow" title="Durchsatz seit Simulationsbeginn"></span><span id="jClock"></span></div>
          <div class="jPlay">
            <button id="jToggle"></button>
            <select id="jSpeed" aria-label="Zeitfaktor"><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option></select>
            <span class="jStat"><strong id="jWaiting">0</strong>Wartend</span>
            <span class="jStat"><strong id="jServed">0</strong>Passiert</span>
            <span class="jStat"><strong id="jDelay">0 s</strong>Ø Halt</span>
          </div>
        </div>
      </section>
      <aside class="jPanel">
        <section>
          <div class="jLine"><h3>Netzknoten</h3><span id="jCount"></span></div>
          <input type="search" id="jSearch" aria-label="Straße oder Knotennummer suchen" placeholder="Straße oder Knotennummer" autocomplete="off">
          <select id="jSite" aria-label="Netzknoten auswählen"></select>
          <p>Reale Knoten und Anschlusswinkel. Fahrspuren, Abbieger und Ampeln sind ein Modell, keine Verkehrsführung.</p>
        </section>
        <section>
          <h3>Zufahrt bearbeiten</h3>
          <div id="jArms"></div>
          <div class="jLine"><strong id="jStreet"></strong><span id="jAngle"></span></div>
          <div id="jTurns"></div>
        </section>
        <section>
          <div class="jLine"><h3>Signalplan</h3><span id="jCycle"></span></div>
          <div id="jTimeline"></div>
          ${[['Green','Grün dieser Zufahrt',5,45,1],['Amber','Gelb',2,5,1],
            ['Clear','Alle rot',1,6,1],['Demand','Zufluss gesamt',0,1800,30]].map(([key,title,min,max,step])=>
            `<label class="jSlide"><span>${title}</span><output id="j${key}Val"></output>
              <input id="j${key}" type="range" min="${min}" max="${max}" step="${step}" aria-label="${title}"></label>`).join('')}
          <p>Jeweils eine Zufahrt hat Grün. Das nächste Fahrzeug wartet, bis die Kreuzung frei ist. Änderungen starten den Vergleich mit 68 s Vorlauf neu.</p>
        </section>
        <section>
          <div class="jFiles"><button id="jReset">Standard</button>
            <button id="jOpen">Import</button><button id="jExport">Export</button></div>
          <input type="file" id="jImport" accept=".json,application/json" hidden>
          <p id="jSaved" role="status"></p>
        </section>
      </aside>
    </div>`
  const $=id=>root.querySelector('#j'+id)
  const canvas=$('Canvas'),ctx=canvas.getContext('2d')
  let site,plan,sim,base,blocks,selected=0,last,raf,ended=false
  let running=!matchMedia('(prefers-reduced-motion: reduce)').matches
  const key=()=>`wm-junction-v1/${site.source}/${site.node}`
  function show(id,value){
    const el=$(id)
    if(el.textContent!==String(value))el.textContent=value
  }
  function display(){
    if(!base)return
    paint(ctx,base,site,sim,selected)
    $('Phase').style.color=lights[sim.phase]
    show('Phase',sim.remaining?(sim.phase==='clear'?'Alle':alpha(sim.arm))+' · '+words[sim.phase]+' · '+Math.ceil(sim.remaining)+' s':'Kreuzung räumt')
    show('Flow',fmt(sim.served*3600/sim.time)+' Fz/h')
    show('Clock',Math.floor(sim.time/60)+':'+String(Math.floor(sim.time%60)).padStart(2,'0'))
    show('Waiting',sim.waiting)
    show('Served',sim.served)
    show('Delay',fmt(sim.wait,1)+' s')
  }
  function resize(){
    if(ended||!site||!canvas.clientWidth)return
    base=mapBase(canvas,site,blocks)
    display()
  }
  function tick(now){
    if(!running||ended||document.hidden)return
    if(last!=null&&now-last<1000/31){raf=requestAnimationFrame(tick);return}
    const before=sim.phase
    if(last!=null)sim.advance(Math.min(.2,(now-last)/1000)*Number($('Speed').value))
    if(before!==sim.phase)sound(sim.phase==='clear'?'relay':sim.phase)
    last=now;display();raf=requestAnimationFrame(tick)
  }
  function run(){
    cancelAnimationFrame(raf);last=null
    $('Toggle').textContent=running?'Pause':'Start'
    if(running&&!document.hidden)raf=requestAnimationFrame(tick)
  }
  function timeline(){
    const cycle=plan.green.reduce((a,b)=>a+b+plan.amber+plan.clear,0)
    $('Cycle').textContent='Mind. '+cycle+' s'
    $('Timeline').replaceChildren()
    plan.green.forEach((value,i)=>{
      const part=document.createElement('span')
      part.style.flex=value+plan.amber+plan.clear
      const scale=100/(value+plan.amber+plan.clear)
      part.style.background=`linear-gradient(90deg, #317f74 ${value*scale}%, #ac6e32 0 ${(value+plan.amber)*scale}%, #964a4c 0)`
      part.textContent=alpha(i)
      part.title=alpha(i)+' · '+value+' s Grün'
      $('Timeline').append(part)
    })
  }
  function updateControls(){
    for(const [k,v] of [['Green',plan.green[selected]],['Amber',plan.amber],['Clear',plan.clear],['Demand',plan.demand]]){
      $(k).value=v
      $(k+'Val').textContent=fmt(v)+(k==='Demand'?' Fz/h':' s')
    }
    timeline()
  }
  function commit(){
    sim=traffic(site,plan);sim.advance(warmup);last=null
    try{
      localStorage.setItem(key(),JSON.stringify(plan))
      $('Saved').textContent='Plan für Knoten '+site.node+' lokal gespeichert.'
    }catch{$('Saved').textContent='Speichern nicht verfügbar. Plan als JSON exportieren.'}
    display()
  }
  function edit(i){
    selected=i
    const arm=site.arms[i]
    $('Street').textContent=arm.name||'OSM '+arm.way
    $('Angle').textContent=fmt(arm.bearing)+'°'
    for(const b of $('Arms').children)b.setAttribute('aria-pressed',String(Number(b.dataset.inlet)===i))
    $('Turns').replaceChildren()
    site.arms.forEach((out,j)=>{
      if(i===j)return
      const b=document.createElement('button')
      b.dataset.turn=j
      b.innerHTML='<b></b><span></span><i></i>'
      b.firstChild.textContent=alpha(i)+' → '+alpha(j)
      b.children[1].textContent=out.name||'OSM '+out.way
      function sync(){
        b.setAttribute('aria-pressed',String(plan.turns[i][j]))
        b.lastChild.textContent=plan.turns[i][j]?'Frei':'Gesperrt'
      }
      sync()
      b.onclick=()=>{
        const row=plan.turns[i]
        if(row[j]&&row.filter(Boolean).length===1){
          notify('Mindestens eine Ausfahrt offen lassen.');sound('fail');return
        }
        row[j]=!row[j];sync();commit();sound('relay')
      }
      $('Turns').append(b)
    })
    updateControls();display()
  }
  function results(){
    const query=clean($('Search').value)
    const hits=query?catalog.filter((s,i)=>names[i].includes(query)):catalog
    const visible=hits.slice(0,100)
    if(hits.includes(site)&&!visible.includes(site))visible.unshift(site)
    $('Site').replaceChildren()
    if(!visible.length)$('Site').add(new Option('Keine Treffer',''))
    for(const s of visible)$('Site').add(new Option(s.node+' · '+s.name,s.node))
    $('Site').disabled=!visible.length
    if(visible.includes(site))$('Site').value=site.node
    else if(visible.length){
      $('Site').add(new Option('Treffer auswählen',''),0)
      $('Site').value=''
    }
    $('Count').textContent=(hits.length>100?visible.length+' / ':'')+fmt(hits.length)
  }
  function load(next,incoming){
    site=next
    plan=incoming||planFor(site)
    $('Saved').textContent='Eigene Änderungen bleiben auf diesem Gerät.'
    if(!incoming)try{
      const data=localStorage.getItem(key())
      if(data){plan=readPlan(site,JSON.parse(data));$('Saved').textContent='Lokaler Plan geladen.'}
    }catch{$('Saved').textContent='Lokaler Plan nicht lesbar. Standard aktiv.'}
    $('Search').value=''
    results()
    $('Title').textContent=site.name
    $('Coords').textContent='Knoten '+site.node+' · DGM '+fmt(site.z,1)+' m · Modell'
    const url=new URL(location.href)
    url.searchParams.set('tool','junction');url.searchParams.set('node',site.node)
    history.replaceState(history.state,'',url)
    $('Arms').replaceChildren()
    site.arms.forEach((a,i)=>{
      const b=document.createElement('button')
      b.dataset.inlet=i;b.textContent=alpha(i)
      b.setAttribute('aria-label','Zufahrt '+alpha(i)+' '+a.name)
      b.onclick=()=>{edit(i);sound('select')}
      $('Arms').append(b)
    })
    blocks=net.blocks.filter(b=>Math.abs(b[1]-site.x)<180&&Math.abs(b[2]-site.y)<180)
    sim=traffic(site,plan);sim.advance(warmup);last=null
    base=null;edit(0);resize()
  }
  $('Toggle').onclick=()=>{running=!running;run();sound('select')}
  $('Search').oninput=results
  $('Site').onchange=e=>{const s=byId.get(Number(e.target.value));if(s){load(s);sound('select')}}
  for(const k of ['Green','Amber','Clear','Demand']){
    $(k).oninput=()=>{
      const v=Number($(k).value)
      if(k==='Green')plan.green[selected]=v
      else plan[k.toLowerCase()]=v
      updateControls();commit()
    }
    $(k).onchange=()=>sound('select')
  }
  $('Reset').onclick=()=>{plan=planFor(site);commit();edit(0);sound('select')}
  $('Export').onclick=()=>{
    const link=document.createElement('a')
    link.href=URL.createObjectURL(new Blob([JSON.stringify(plan,null,2)],{type:'application/json'}))
    link.download='wuppermap-knoten-'+site.node+'.json';link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);sound('pass')
  }
  $('Open').onclick=()=>$('Import').click()
  $('Import').onchange=async e=>{
    const file=e.target.files[0];e.target.value=''
    if(!file)return
    try{
      if(file.size>32768)throw Error('Datei größer als 32 KB.')
      const data=JSON.parse((await file.text()).replace(/^\uFEFF/,''))
      if(ended)return
      const s=byId.get(data?.node)
      if(!s)throw Error('Knoten fehlt im Modell.')
      const next=readPlan(s,data)
      load(s,next);commit();sound('pass');notify('Signalplan importiert.')
    }catch(err){
      if(!ended){notify(err instanceof SyntaxError?'Ungültige JSON-Datei.':err.message);sound('fail')}
    }
  }
  canvas.onclick=e=>{
    const rect=canvas.getBoundingClientRect()
    site.arms.forEach((a,i)=>{
      const [x,y]=lane(a,site.radius+13,-5.7)
      if(Math.hypot(e.clientX-rect.left-base.cx-x*base.scale,e.clientY-rect.top-base.cy-y*base.scale)<21){
        edit(i);sound('select')
      }
    })
  }
  const requested=byId.get(Number(params.get('node')))
  load(requested||catalog[0])
  if(params.has('node')&&!requested)notify('Knoten nicht verfügbar. Beispiel geladen.')
  const observer=new ResizeObserver(resize);observer.observe(canvas)
  document.addEventListener('visibilitychange',run);run()
  return ()=>{
    ended=true;cancelAnimationFrame(raf);observer.disconnect()
    document.removeEventListener('visibilitychange',run)
    root.replaceChildren()
  }
}
