import {backdrop} from './queue.mjs'
import {readSnapshot,splitTrial,differences,reviewURL} from './observations.mjs'

const fmt=v=>v.toLocaleString('de-DE')
const groups={regressions:['Neue Fehler','#ff796b'],repaired:['Entschärft','#63edce'],warnings:['Neue Hinweise','#ffb062'],added:['Neu im Netz','#85b6ff'],removed:['Entfernt','#dc95fe']}
const key=r=>r.way+(r.reference?'/ref':'')
export function mountVersions(root,{net,params,notify,sound}){
  let base,trial,A,B,report,selected,back,points=[],list=[],disposed=false,order=0,limit=60
  const $=id=>root.querySelector('#'+id)
  const controller=new AbortController()
  root.innerHTML=`<section class="obs versions">
    <div class="map">
      <div class="head"><h1>Kartenvergleich</h1><p id="diffNote" role="status">Prüfdaten werden verglichen …</p></div>
      <canvas id="diffMap" aria-label="Änderungen in Wuppertal, auch über die Liste auswählbar"></canvas>
      <div class="key"><i id="diffKey"></i><strong id="diffSpot"></strong>
        <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap · Geobasis NRW</a></div>
    </div>
    <aside>
      <div class="row"><h2 id="diffTitle">Prüfstände</h2><button id="diffReset">Beispiel laden</button></div>
      <p id="diffInfo"></p>
      <div class="stats"><span><strong id="diffOld">–</strong>Fehlerhafte Wege A</span>
      <span><strong id="diffNew">–</strong>Fehlerhafte Wege B</span></div>
      <div class="row"><select id="diffGroup" aria-label="Art der Änderung"></select>
      <button id="diffSwap" title="Prüfstände vertauschen">A ⇄ B</button></div>
      <div><p id="diffCount"></p><input id="diffSearch" type="search" placeholder="Straße oder Weg-ID" aria-label="Straße oder Weg-ID"></div>
      <div class="scroll" id="diffList" aria-label="Geänderte Wege"></div>
      <div><p id="diffDetail"></p><a id="diffLink" class="cta primary" hidden>Im Prüfstand ansehen</a></div>
      <details id="diffFiles"><summary>Eigene Prüfstände laden</summary>
      <p>Zwei Dateien aus dem Release-Check auswählen. Beide bleiben auf diesem Gerät. Format JSON oder JSON.GZ, je bis 16 MB.</p>
      <label class="upl">A · Vorher<input type="file" id="chooseA" accept=".json,.gz"></label>
      <label class="upl">B · Nachher<input type="file" id="chooseB" accept=".json,.gz"></label>
      <button id="diffLoad" class="primary">Dateien vergleichen</button>
      <a href="city/release.json.gz" download>Aktuellen Prüfstand laden</a></details>
      <button id="diffSave" disabled>Vergleich speichern · JSON</button>
    </aside>
  </section>`
  const canvas=$('diffMap'),c=canvas.getContext('2d')
  const known=new Set()
  const color=()=>groups[$('diffGroup').value]?.[1]||'#fff'
  function draw(){
    const w=canvas.clientWidth,h=canvas.clientHeight,d=Math.min(devicePixelRatio,2)
    if(!w||!h)return
    const top=$('diffNote').parentNode.offsetHeight+Math.floor(h*.05)+6
    const height=Math.max(50,h-top-Math.max(58,h*.11))
    if(!back||w!==back.w||height!==back.h||d!==back.dpr){
      canvas.width=w*d;canvas.height=h*d;c.setTransform(d,0,0,d,0,0)
      back=backdrop(net,w,height,d)
    }
    c.clearRect(0,0,w,h)
    c.drawImage(back.image,0,top,w,height)
    points=list.map(r=>({x:back.x(r.x),y:top+back.y(r.y),r}))
    c.fillStyle=color()
    c.strokeStyle='#07111d';c.lineWidth=1.3
    for(const {x,y} of points){
      c.beginPath();c.arc(x,y,points.length>300?2:w<600?3.5:5,0,Math.PI*2);c.fill();c.stroke()
    }
    if(!selected)return
    const x=back.x(selected.x),y=back.y(selected.y)+top
    c.fillStyle='#061521';c.strokeStyle='#fff';c.lineWidth=2
    c.beginPath();c.arc(x,y,10,0,Math.PI*2);c.fill();c.stroke()
    c.fillStyle=color();c.beginPath();c.arc(x,y,5,0,Math.PI*2);c.fill()
    const label=(selected.name||'Weg '+selected.way).slice(0,25)
    c.font='800 13px Archivo,sans-serif'
    const l=Math.min(w-12,Math.ceil(c.measureText(label).width)+24),u=Math.max(6,Math.min(w-6-l,x-l/2))
    const v=y-46<top?y+18:y-46
    c.fillStyle='#061521';c.strokeStyle=color();c.lineWidth=1
    c.beginPath();c.roundRect(u,v,l,29,8);c.fill();c.stroke()
    c.fillStyle='#fff';c.fillText(label,u+12,v+19,l-24)
  }
  function select(row,clicked=false){
    selected=row
    for(const b of $('diffList').querySelectorAll('[data-id]'))b.setAttribute('aria-pressed',String(!!row&&b.dataset.id===key(row)))
    $('diffLink').hidden=!row||!known.has(key(row))
    $('diffSpot').textContent=row?(row.reference?'Route ':'Weg ')+row.way:''
    $('diffDetail').textContent=row?((row.reference?'Referenz · ':'')+(row.name||'Ohne Namen')+' · '+Math.round(row.length)+' m · '+
      (row.splitAt?'Schnitt bei '+row.splitAt.toLocaleString('de-DE',{maximumFractionDigits:2})+' m':(row.changed||row.issues).map(p=>p.code).slice(0,3).join(' · ')||'Kein Befund')):''
    if(row){
      $('diffLink').href=reviewURL(row,report.trial)
      $('diffLink').textContent=row.splitAt?'Teilung im Prüfstand ansehen':'Im aktuellen Netz ansehen'
    }
    if(clicked){
      sound('select')
      if(report.trial){
        params.set('id',key(row));params.set('group',$('diffGroup').value)
        params.set('reverse',A.trial?'1':'0')
        history.replaceState(null,'','?'+params)
      }
    }
    draw()
  }
  canvas.onclick=e=>{
    const {left,top}=canvas.getBoundingClientRect()
    let nearest=24,hit
    for(const {x,y,r} of points){
      const d=Math.hypot(e.clientX-left-x,e.clientY-top-y)
      if(d<nearest){hit=r;nearest=d}
    }
    if(hit){renderList(hit);select(hit,true)}
  }
  function renderList(want){
    const type=$('diffGroup').value
    const search=$('diffSearch').value.toLowerCase().trim()
    list=report.groups[type].filter(r=>!search||r.name.toLowerCase().includes(search)||String(r.way).includes(search))
    const refs=list.filter(r=>r.reference).length
    $('diffCount').textContent=fmt(list.length-refs)+' Wege · '+refs+' Referenz'+(refs===1?'':'en')
    $('diffKey').textContent=groups[type][0]+' · '+fmt(list.length)
    $('diffKey').style.setProperty('--dot',color())
    const box=$('diffList')
    box.replaceChildren()
    const row=list.includes(want)?want:list.find(r=>key(r)===params.get('id'))||list.find(r=>r.reference)||list[0]
    const first=Math.max(0,Math.floor(list.indexOf(row)/limit)*limit)
    function add(label,fn){
      const b=document.createElement('button');b.textContent=label;b.onclick=fn;box.append(b);return b
    }
    if(first)add('Vorherige Treffer',()=>renderList(list[first-limit]))
    for(const r of list.slice(first,first+limit)){
      const b=add(r.name||'Weg '+r.way,()=>select(r,true))
      b.dataset.id=key(r)
      const span=document.createElement('span')
      span.textContent=r.reference?'Referenz':'#'+r.way
      b.append(span)
    }
    if(list.length>first+limit)add('Weitere Treffer',()=>renderList(list[first+limit]))
    if(!list.length)box.textContent='Keine Treffer in dieser Auswahl.'
    select(row)
    const active=box.querySelector('[aria-pressed=true]')
    box.scrollTop=active?active.offsetTop-box.offsetTop:0
  }
  function compare(a,b,initial=false){
    A=a;B=b
    report=differences(a,b)
    const scenario=report.trial
    $('diffOld').textContent=fmt(a.summary.fail);$('diffNew').textContent=fmt(b.summary.fail)
    $('diffTitle').textContent=scenario?'Teilungsversuch':'Dateivergleich'
    $('diffNote').textContent=scenario?(A.trial?'Teilungen → Bestand':'Bestand → Aufgeteilte Fahrbahnen'):
      report.gate==='pass'?'Keine neuen Blockaden oder Löschungen':'Änderungen prüfen'
    $('diffInfo').textContent=scenario?'Nur Geometrie der Einzelteile. Alle Übergänge sind offen. Drei Referenzrouten zählen separat.':
      'Vergleich nach Weg-ID, Station und Fahrspur. Links zeigen das aktuelle Netz. Referenzen zählen separat.'
    groups.repaired[0]=scenario?'Teile geprüft':'Fehler behoben'
    $('diffGroup').replaceChildren()
    for(const [id,[name]] of Object.entries(groups)){
      const n=report.groups[id].length
      $('diffGroup').add(new Option(name+' · '+fmt(n),id))
    }
    $('diffGroup').value=(initial&&Object.hasOwn(groups,params.get('group'))?params.get('group'):null)||
      Object.keys(groups).find(k=>report.groups[k].length)||'regressions'
    $('diffSearch').value=''
    $('diffSave').disabled=false
    renderList()
  }
  $('diffGroup').onchange=()=>renderList()
  $('diffSearch').oninput=()=>renderList()
  $('diffSwap').onclick=()=>{if(report){compare(B,A);sound('select')}}
  $('diffReset').onclick=()=>{
    if(!base)return
    order++
    history.replaceState(null,'','?tool=versions')
    for(const k of ['id','group','reverse'])params.delete(k)
    compare(base,trial);sound('select')
  }
  $('diffLoad').onclick=async()=>{
    const id=++order
    try{
      const files=['chooseA','chooseB'].map(k=>$(k).files[0])
      if(files.includes(undefined))return notify('Wähle für A und B jeweils eine Datei aus.')
      const [a,b]=await Promise.all(files.map(readSnapshot))
      if(id!==order||disposed)return
      history.replaceState(null,'','?tool=versions')
      compare(a,b)
      $('diffFiles').open=false
      sound(report.gate==='pass'?'pass':'fail')
    }catch{if(id===order&&!disposed)notify('Ungültiger Prüfstand. Nutze zwei WupperMap-Release-Dateien bis 16 MB.')}
  }
  $('diffSave').onclick=()=>{
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([JSON.stringify(report)],{type:'application/json'}))
    a.download='WupperMap-Vergleich.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)
    sound('mark')
  }
  const obs=new ResizeObserver(draw);obs.observe(canvas)
  fetch('city/release.json.gz',{signal:controller.signal}).then(async res=>{
    if(!res.ok)throw Error()
    base=await readSnapshot(await res.blob())
    if(disposed)return
    for(const r of base.rows)known.add(String(r.way))
    for(const r of base.references)known.add(r.way+'/ref')
    trial=splitTrial(net,base)
    if(!report)params.get('reverse')==='1'?compare(trial,base,true):compare(base,trial,true)
    else select(selected)
  }).catch(()=>{if(!disposed&&!report)$('diffNote').textContent='Beispiel fehlt. Eigene Prüfstände laden.'})
  return ()=>{disposed=true;controller.abort();obs.disconnect()}
}
