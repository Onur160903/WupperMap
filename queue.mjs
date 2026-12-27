import {clean,major,road} from './network.mjs'

const colors={fail:'#ff786b',warn:'#ffb05b',pass:'#64edcf'}
const labels={fail:'Kritisch',warn:'Hinweis',pass:'Unauffällig'}
const issues={
  NO_SURFACE:'Fahrbahn fehlt',CLEARANCE:'Abstand',HEIGHT_STEP:'Höhensprung',
  SAMPLING_GAP:'Messlücke',FOLD:'Faltung',GLB_INVALID:'3D-Export',
  DISCONNECTED:'Verbindung fehlt',GRADE:'Steigung',TURN:'Kurve',
  BUILDING:'Gebäude',STRUCTURE:'Bauwerk',UNTESTABLE:'Nicht prüfbar'
}
const fmt=n=>n.toLocaleString('de-DE',{maximumFractionDigits:0})
const size=8
const sessions=new WeakMap()

// Draw a fixed city overview once per resize. Only markers change on search.
export function backdrop(net,w,h,dpr){
  const image=document.createElement('canvas')
  image.width=Math.round(w*dpr);image.height=Math.round(h*dpr)
  const c=image.getContext('2d')
  const scale=Math.min((w-24)/21400,(h-20)/17500)
  const x=v=>w/2+(v-11700)*scale,y=v=>h/2-(v-10100)*scale
  c.scale(dpr,dpr)
  c.lineJoin=c.lineCap='round'
  function layer(lines,color,width){
    c.beginPath()
    for(const a of lines){
      c.moveTo(x(a[0]),y(a[1]))
      for(let i=2;i<a.length;i+=2)c.lineTo(x(a[i]),y(a[i+1]))
    }
    if(width){c.strokeStyle=color;c.lineWidth=width;c.stroke()}
    else{c.fillStyle=color;c.fill()}
  }
  layer(net.parks,'#102c30')
  layer(net.water,'#174359')
  layer(net.outline,'#425970',1)
  for(const main of [false,true]){
    c.beginPath()
    for(const way of net.roads){
      if(!road(way)||major(way)!==main)continue
      let first=true
      for(const i of way[4]){
        const u=x(net.nodes[i*2]/10),v=y(net.nodes[i*2+1]/10)
        if(first)c.moveTo(u,v)
        else c.lineTo(u,v)
        first=false
      }
    }
    c.strokeStyle=main?'#51667e':'#2f4155'
    c.lineWidth=main?1.3:.65;c.stroke()
  }
  layer(net.river,'#327997',1.8)
  if(w>360&&h>260){
    c.font='650 11px Archivo, sans-serif';c.textAlign='center'
    c.lineWidth=4;c.strokeStyle='#0a1521';c.fillStyle='#b8c8d8'
    for(const [name,a,b] of [['Barmen',14439,13612],['Elberfeld',10767,11923],
      ['Vohwinkel',5042,9289],['Cronenberg',9367,6284],['Ronsdorf',14316,8608]]){
      c.strokeText(name,x(a),y(b));c.fillText(name,x(a),y(b))
    }
  }
  return {image,x,y,dpr,w,h}
}

export function openQueue(dialog,report,net,onSelect,suggestions=new Set()){
  sessions.get(dialog)?.()
  const controller=new AbortController()
  const listen=(el,event,handler)=>el.addEventListener(event,handler,{signal:controller.signal})
  const {summary,rows,references}=report
  const filters=[['fail','Kritisch',summary.fail],['proposal','Teilung testen',suggestions.size],['warn','Hinweise',summary.warn],
    ['pass','Unauffällig',summary.pass],['refs','Referenzen',references.length],['all','Alle',rows.length]]
  dialog.setAttribute('aria-labelledby','qTitle')
  dialog.innerHTML=`
    <header class="qHead">
      <div><h2 id="qTitle">Prüfliste <span>Wuppertal</span></h2>
        <p>${fmt(rows.length)} Abschnitte · ${fmt(summary.metres/1000)} km · ${fmt(summary.probes)} Messpunkte</p></div>
      <button id="qClose" aria-label="Prüfliste schließen" autofocus>
        <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>
      </button>
    </header>
    <div class="qFilters" role="group" aria-label="Abschnitte filtern">
      ${filters.map(([id,label,n])=>`<button data-filter="${id}">${label} <b>${fmt(n)}</b></button>`).join('')}
    </div>
    <div class="qBody">
      <section class="qGeo" aria-label="Stadtübersicht">
        <div class="qFrame">
          <canvas id="qMap" role="img" aria-label="Karte der gefilterten Abschnitte. Auswahl auch über die Liste möglich."></canvas>
          <i id="qSpot" hidden></i>
        </div>
        <div class="qCaption"><span id="qTip">Punkt auswählen</span><small>© OpenStreetMap contributors</small></div>
      </section>
      <section class="qPanel" aria-label="Gefilterte Abschnitte">
        <label class="qSearch"><svg viewBox="0 0 24 24"><circle cx="10" cy="10" r="6.8"/><path d="M15 15l6 6"/></svg>
          <input type="search" id="qSearch" aria-label="Straße oder OSM-ID suchen" placeholder="Straße oder OSM-ID" autocomplete="off"></label>
        <div id="qList"></div>
        <div class="qFoot"><span id="qCount" role="status"></span>
          <button id="qPrev" aria-label="Vorige Seite"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
          <span id="qPage" aria-live="polite"></span>
          <button id="qNext" aria-label="Nächste Seite"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>
        </div>
      </section>
    </div>`
  const $=id=>dialog.querySelector('#q'+id)
  const canvas=$('Map'),ctx=canvas.getContext('2d'),list=$('List'),search=$('Search')
  const filterButtons=dialog.querySelectorAll('[data-filter]')
  let filter='fail',page=0,results=[],base
  const names=new Map([...rows,...references].map(r=>[r,clean(r.name+' '+r.way)]))
  const title=r=>r.name||'OSM '+r.way
  const pages=()=>Math.max(1,Math.ceil(results.length/size))
  function select(row){
    const ref=filter==='refs'
    dispose()
    dialog.close()
    onSelect(row,ref)
  }
  function point(row){
    $('Spot').hidden=!row
    $('Tip').textContent=row?title(row)+' · '+labels[row.status]:results.length?'Punkt auswählen':'Keine Treffer'
    if(row&&base){
      $('Spot').style.left=base.x(row.x)+'px'
      $('Spot').style.top=base.y(row.y)+'px'
    }
  }
  function draw(){
    const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(2,window.devicePixelRatio||1)
    if(w<30||h<30)return
    if(!base||w!==base.w||h!==base.h||dpr!==base.dpr){
      base=backdrop(net,w,h,dpr)
      canvas.width=base.image.width;canvas.height=base.image.height
    }
    ctx.setTransform(1,0,0,1,0,0)
    ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(base.image,0,0)
    ctx.scale(dpr,dpr)
    const radius=results.length<20?5:results.length<300?w>360?3:2:1.55
    for(const key of ['pass','warn','fail']){
      const big=key==='fail'||results.length<300
      const r=big?Math.max(radius,w>360?3:2):radius
      ctx.beginPath()
      for(const row of results){
        if(row.status!==key)continue
        const u=base.x(row.x),v=base.y(row.y)
        ctx.moveTo(u+r,v);ctx.arc(u,v,r,0,Math.PI*2)
      }
      if(big){ctx.lineWidth=2;ctx.strokeStyle='#0b1421';ctx.stroke()}
      ctx.fillStyle=colors[key]+(big?'ff':filter==='all'?'85':'c5');ctx.fill()
    }
  }
  function nearest(e){
    if(!base)return
    const rect=canvas.getBoundingClientRect()
    let best,distance=16**2
    for(const r of results){
      const d=(base.x(r.x)-e.clientX+rect.left)**2+(base.y(r.y)-e.clientY+rect.top)**2
      if(d<distance){best=r;distance=d}
    }
    return best
  }
  function render(){
    point(null)
    list.replaceChildren()
    for(const row of results.slice(page*size,(page+1)*size)){
      const button=document.createElement('button')
      button.dataset.way=row.way
      button.dataset.status=row.status
      const issue=row.issues.find(p=>p.status===row.status)
      button.innerHTML='<i></i><span><strong></strong><small></small></span><b></b><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>'
      button.querySelector('strong').textContent=title(row)
      button.querySelector('small').textContent=[labels[row.status],issues[issue?.code],row.name?'OSM '+row.way:null].filter(Boolean).join(' · ')
      button.querySelector('b').textContent=fmt(row.length)+' m'
      button.onclick=()=>select(row)
      button.onpointerenter=button.onfocus=()=>point(row)
      button.onpointerleave=button.onblur=()=>point(null)
      list.append(button)
    }
    if(!results.length)list.innerHTML='<p>Keine Treffer. Suche oder Filter ändern.</p>'
    list.scrollTop=0
    $('Count').textContent=fmt(results.length)+' Treffer'
    $('Page').textContent=page+1+' / '+fmt(pages())
    $('Prev').disabled=!page
    $('Next').disabled=page+1>=pages()
  }
  function apply(){
    const q=clean(search.value)
    for(const b of filterButtons)b.setAttribute('aria-pressed',String(b.dataset.filter===filter))
    results=(filter==='refs'?references:rows).filter(r=>
      (filter==='refs'||filter==='all'||r.status===filter||filter==='proposal'&&suggestions.has(r.way))&&(!q||names.get(r).includes(q)))
    page=0
    render();draw()
  }
  const observer=new ResizeObserver(draw)
  function dispose(){
    controller.abort()
    observer.disconnect()
    list.replaceChildren()
    sessions.delete(dialog)
  }
  sessions.set(dialog,dispose)
  listen(dialog,'close',()=>{if(!dialog.open)dispose()})
  listen($('Close'),'click',()=>dialog.close())
  listen($('Prev'),'click',()=>{if(page>0){page--;render()}})
  listen($('Next'),'click',()=>{if(page+1<pages()){page++;render()}})
  listen(search,'input',apply)
  for(const b of filterButtons)listen(b,'click',()=>{filter=b.dataset.filter;apply()})
  listen(canvas,'pointermove',e=>point(nearest(e)))
  listen(canvas,'pointerleave',()=>point(null))
  listen(canvas,'click',e=>{const r=nearest(e);if(r)select(r)})
  if(!dialog.open)dialog.showModal()
  apply()
  observer.observe(canvas)
}
