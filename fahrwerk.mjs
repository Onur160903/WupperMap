import {profile,settings} from './fahrwerk-core.mjs'
import {vehicles} from './fahrzeugtest-core.mjs'
import {paint} from './fahrwerk-view.mjs'
import {credit} from './draft.mjs'
import {wheels} from './trial.mjs'

const $=id=>document.getElementById(id)
const text=(id,t)=>$(id).textContent=t
const fmt=(n,d=2)=>n.toFixed(d).replace('.',',')
const cm=v=>v<0?-v+' cm links':v>0?v+' cm rechts':'Mitte'
const node=(tag,t,cl)=>{
  const e=document.createElement(tag)
  if(t!=null)e.textContent=t
  if(cl)e.className=cl
  return e
}
const query=new URLSearchParams(location.search)
let key=Object.hasOwn(vehicles,query.get('vehicle'))?query.get('vehicle'):'reference'
const value=id=>query.has(id)?Number(query.get(id)):undefined
const keys=Object.keys(vehicles),custom={}
let invalid=false
for(const name of keys){
  const prefix=key===name?'':name+'.'
  const overrides=Object.fromEntries(Object.keys(settings).filter(k=>query.has(prefix+k)).map(k=>[k,value(prefix+k)]))
  if(Object.keys(overrides).length){
    try{profile(name,overrides);custom[name]=overrides}catch(e){
      invalid=true;text('message',e.message+' Die Serienwerte gelten.');$('setup').open=true
    }
  }
}
let mode=query.get('mode')==='drive'?'drive':'scan',xray=query.get('xray')==='1',topView=query.get('view')==='top'
let id=0,searchId=0,batch={},section,tick=0,raf=0,scale=0,drag=null,stopped=true
const worker=new Worker(new URL('./fahrwerk-worker.mjs',import.meta.url),{type:'module'})
const initial={way:value('way')??35111852,v:query.get('v')||undefined,station:value('station'),
  limit:[30,50,70].includes(value('limit'))?value('limit'):30,wet:query.get('weather')==='wet'}
$('offset').value=String(Math.round((value('dx')||0)/10)*10)
const at=()=>10+Number($('offset').value)/10
const vehicle=()=>batch[key]
const series=()=>mode==='drive'?vehicle()?.drive?.history:vehicle()?.scan?.frames[at()].run
const problem=sample=>sample.hits.some(h=>h.height===null)||(sample.gap!=null&&sample.gap<=0)
const pressed=(id,b)=>$(id).setAttribute('aria-pressed',String(b))
function safety(e){
  pause()
  $('workspace').hidden=true
  $('loading').hidden=false
  const link=node('a','Hipkendahl öffnen')
  link.href='fahrwerk.html'
  $('loading').replaceChildren(node('p',e),link)
}
function updateAddress(){
  if(!section)return
  const params=new URLSearchParams({way:section.way,v:section.v,vehicle:key,limit:section.limit,weather:section.wet?'wet':'dry'})
  $('comparison').href='fahrzeugtest.html?'+params
  $('game').href='spieltest.html?way='+section.way
  if(mode==='drive')params.set('mode','drive')
  if(xray)params.set('xray','1')
  if(topView)params.set('view','top')
  if(at()!==10)params.set('dx',$('offset').value)
  if(section.station!=null)params.set('station',section.station)
  for(const [name,edits] of Object.entries(custom))
    for(const [k,v] of Object.entries(edits))params.set(name===key?k:name+'.'+k,v)
  if(location.search!=='?'+params)history.replaceState(null,'','?'+params)
}

function start(setup){
  pause();tick=0
  $('apply').disabled=$('reset').disabled=$('report').disabled=true
  $('loading').hidden=false
  $('workspace').hidden=true
  text('loading','Die Fahrbahn und 21 Fahrlinien werden für jedes Fahrzeug geprüft …')
  section=null;batch={}
  worker.postMessage({id:++id,setup,key,edits:custom[key],custom})
}
function results(items){
  const area=$('results')
  area.replaceChildren()
  if(!items.length)area.append(node('p','Keine passende Straße.'))
  for(const r of items){
    const option=node('button',r.name+' · '+fmt(r.metres,0)+' m · OSM '+r.way)
    option.onclick=()=>{
      area.hidden=true;$('query').value=''
      start({way:r.way,limit:+$('limit').value||30,wet:$('weather').value==='wet'})
    }
    area.append(option)
  }
}
$('query').oninput=()=>{
  const search=$('query').value.trim()
  const id=++searchId
  $('results').hidden=!search
  if(search){
    text('results','Straßensuche läuft …')
    worker.postMessage({id,search})
  }
}
$('query').onkeydown=e=>{
  if(e.key==='Escape')$('results').hidden=true
  if(e.key==='Enter'&&!$('results').hidden)$('results').querySelector('button')?.click()
}
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.finder'))$('results').hidden=true})
worker.onerror=e=>safety(e.message||'Die Berechnung ist fehlgeschlagen.')
worker.onmessage=({data})=>{
  if(data.results){if(data.id===searchId)results(data.results);return}
  if(data.id!==id)return
  if(data.error){safety(data.error);return}
  if(data.meta){
    section=data.meta
    text('name',section.name)
    $('limit').value=section.limit
    $('weather').value=section.wet?'wet':'dry'
    $('variant').replaceChildren(...section.variants.map(({key,label})=>new Option(label,key)))
    $('variant').value=section.v
    const max=Math.floor(section.length*100)/100
    $('target').max=max
    $('target').value=Math.min(max,Number(section.start.s.toFixed(2)))
    text('range','Streckenlänge '+fmt(section.length)+' m. Der aktuelle Messpunkt liegt bei '+fmt(section.start.s)+' m.')
    updateAddress()
    return
  }
  if(data.done){
    $('apply').disabled=$('reset').disabled=$('report').disabled=false
    text('progress','')
    if(!invalid)text('message','Vergleich abgeschlossen.')
    return
  }
  if(data.scan)batch[data.p.key]={p:data.p,scan:data.scan}
  if(data.drive)batch[data.p.key].drive=data.drive
  const done=Object.values(batch).filter(b=>b.drive).length
  text('progress','Durchfahrten berechnet · '+done+' von 4')
  if(data.p.key===key&&data.scan){
    $('loading').hidden=true;$('workspace').hidden=false
    $('apply').disabled=$('reset').disabled=$('report').disabled=true
    form()
  }
  if(data.p.key===key&&(mode==='drive'||data.scan))render()
  else table()
}
for(const id of ['variant','weather','limit'])$(id).onchange=()=>{
  start({way:section.way,v:$('variant').value,station:id==='variant'?undefined:section.station,
    limit:+$('limit').value,wet:$('weather').value==='wet'})
}

function measure(station){
  const {way,v,limit,wet}=section
  mode='scan'
  $('offset').value='0'
  start({way,v,limit,wet,station})
}
$('sample').onclick=()=>measure(series()[tick].s)
$('stationForm').onsubmit=e=>{e.preventDefault();measure(Number($('target').value))}
$('standard').onclick=()=>measure(undefined)

function cursors(){
  const now=series()?.[tick]?.time??0
  for(const el of $('profiles').querySelectorAll('[data-duration]')){
    el.style.left=Math.min(100,100*now/Number(el.dataset.duration))+'%'
  }
}
function table(){
  const rows=[]
  for(const k of keys){
    const study=batch[k]
    const b=node('button',null,'profile'),label=vehicles[k].label+(custom[k]?' *':'')
    const plot=node('span',null,'plot'),counter=node('span','…','tally')
    b.type='button';b.disabled=!study
    b.setAttribute('aria-pressed',String(k===key))
    if(mode==='scan'&&study){
      const {scan}=study
      counter.textContent=scan.clean+' / 21'
      for(const [i,f] of scan.frames.entries()){
        const col=node('i',null,f.state+(at()===i?' active':''))
        col.title=cm(Math.round(f.dx*100))+' · '+f.hits+' / 124'
        col.dataset.index=i
        plot.append(col)
      }
      b.setAttribute('aria-label',label+', '+scan.clean+' von 21 Linien mit vollständigem Kontakt')
    }else if(mode==='drive'&&study?.drive){
      const run=study.drive
      if(run.error)counter.textContent='Zu kurz'
      else{
        const t=run.checks/4
        const stripe=node('b')
        stripe.className='full'
        for(const [j,event] of run.events.entries()){
          if(event.mask===0)continue
          const col=node('i',null,event.mask&15?'miss':'edge')
          col.style.left=Math.min(99,100*event.tick/t)+'%'
          col.style.width=100*((run.events[j+1]?.tick??t)-event.tick)/t+'%'
          stripe.append(col)
        }
        const cursor=node('em')
        cursor.dataset.duration=run.history.at(-1).time||1/120
        stripe.append(cursor)
        stripe.title=run.reason+' · '+fmt(run.history.at(-1).time,1)+' s'
        plot.append(stripe)
        counter.textContent=fmt(run.lost/120,3)+' s'
        b.setAttribute('aria-label',label+', '+run.reason+', Kontaktverlust für '+counter.textContent)
        if(!run.finished)counter.textContent='Stopp'
      }
    }
    b.append(node('span',label),plot,counter)
    b.onclick=e=>{
      pause()
      if(e.target.dataset.index!=null)$('offset').value=10*(Number(e.target.dataset.index)-10)
      const time=mode==='drive'?series()?.[tick]?.time:0
      key=k;tick=0
      if(time&&series()){
        const frames=series(),end=frames.findIndex(f=>f.time>=time)
        tick=end<0?frames.length-1:end
      }
      form();render()
      $('profiles').children[keys.indexOf(key)]?.focus({preventScroll:true})
    }
    rows.push(b)
  }
  $('profiles').replaceChildren(...rows)
  if(mode==='drive')cursors()
}

function render(){
  const driving=mode==='drive'
  const study=vehicle()
  if(!section||!study)return
  $('display').toggleAttribute('data-drive',driving)
  $('short').hidden=$('shift').hidden=driving
  $('long').hidden=!driving
  pressed('sweep',!driving);pressed('continuous',driving)
  pressed('xray',xray);pressed('top',topView)
  text('metric',driving?'Zeit ohne Vollkontakt':'Linien mit vollem Kontakt')
  text('current',study.p.label+(custom[key]?' *':''))
  $('legend').replaceChildren(...(driving?['Kontakt','Boden','Verlust']:['Kontakt','Rand','Verlust','Ungeprüft']).map(t=>node('li',t)))
  table();updateAddress()
  const frames=series()
  const ready=!!frames
  $('floor').hidden=!driving||!ready
  for(const id of ['play','seek','fault'])$(id).disabled=!ready
  $('busy').hidden=ready
  if(!ready){
    $('diagnosis').hidden=true
    text('busy',study.drive?.error||'Fahrwerk über die ganze Strecke berechnen …')
    for(const id of ['speed','steer','station','time','score','detail','wheels','wheelcount'])text(id,'')
    return
  }
  if(!driving){
    const f=study.scan.frames[at()]
    text('value',cm(Math.round(100*f.dx)))
    text('score',f.hits+' von 124 Radtreffern')
    const fails=f.losses.map((n,i)=>n?[wheels[i],n].join(' × '):null).filter(Boolean)
    text('detail',fails.length?'Ohne Kontakt bei '+cm(Math.round(100*f.dx))+'. '+fails.join(' · '):
      f.state==='edge'?'Alle Treffer an der Grenze des geprüften Bereichs.':'Auch beide benachbarten Fahrlinien haben durchgehend Kontakt.')
  }else{
    const d=study.drive
    const n=d.losses.reduce((a,b)=>a+b,0)
    text('score',d.reason+' bei '+fmt(frames.at(-1).s)+' m')
    text('detail',n+' von '+d.checks.toLocaleString('de-DE')+' Radproben fehlen. Kleinster Bodenabstand '+(d.minGap===null?'unbekannt':fmt(100*d.minGap,1)+' cm')+'.')
  }
  $('seek').max=frames.length-1
  $('fault').disabled=!frames.some(problem)
  text('fault',$('fault').disabled?'Kein Fehler':'Zum ersten Fehler')
  draw()
}
function draw(){
  const frames=series()
  if(!frames||!section)return
  const driving=mode==='drive',study=vehicle(),p=study.p
  const pose=frames[tick]
  if(!pose)return
  $('seek').value=tick
  text('time',driving?fmt(pose.time,2)+' s':fmt(pose.time*1000,1)+' ms')
  const f={...pose,steer:driving?pose.steer:study.scan.frames[at()].steer}
  text('speed',fmt(driving?f.kmh:section.start.kmh,1)+' km/h')
  text('steer',fmt(f.steer,1)+'°')
  text('station',fmt(driving?f.s:section.start.s)+' m')
  if(driving){
    text('clearance','Unterboden '+(pose.gap===null?'ohne Messwert':fmt(pose.gap*100,1)+' cm'))
    cursors()
  }
  text('wheelcount',f.hits.filter(h=>h.height!==null).length+' von 4 Rädern mit Kontakt')
  const diagnosis=[]
  for(const [i,h] of f.hits.entries()){
    if(h.height!==null)continue
    const name=['Vorne links','Vorne rechts','Hinten links','Hinten rechts'][i]
    diagnosis.push(h.tipGap===null?name+' liegt unter der Strahlspitze keine Fahrbahn.':
      h.tipGap>0?name+' endet der Radstrahl '+fmt(h.tipGap*1000,1)+' mm über der Fahrbahn.':
      name+' fehlt der Treffer trotz Fahrbahn an der Strahlspitze.')
  }
  if(pose.gap!=null&&pose.gap<=0)diagnosis.push('Der Unterboden berührt oder durchdringt die Fahrbahn.')
  $('diagnosis').hidden=!diagnosis.length
  text('diagnosis',diagnosis.join(' '))
  scale=paint($('scene'),section,p,f,driving?null:study.scan,at(),xray,topView)
  const cells=f.hits.map((h,i)=>{
    const spring=h.spring??Math.max(p.restLength-p.travel,
      (h.top-h.height)*(p.radius+p.restLength)/(h.top-h.bottom)-p.radius)
    const miss=h.height===null
    const label=node('span',null,miss?'miss':'')
    label.append(node('b',wheels[i]),miss?'Verlust':fmt(100*(p.restLength-spring),1)+' cm')
    return label
  })
  $('wheels').replaceChildren(...cells)
}
function pause(){
  cancelAnimationFrame(raf);raf=0;stopped=true;text('play','Abspielen')
}
$('play').onclick=()=>{
  if(!stopped){pause();return}
  const frames=series()
  if(!frames)return
  if(tick===frames.length-1)tick=0
  const next=frames.findIndex((f,i)=>i>tick&&problem(f)&&!problem(frames[i-1]))
  const end=next>=0?next:frames.length-1
  const first=frames[tick].time,start=performance.now(),factor=mode==='drive'?1:.1
  stopped=false;text('play','Pause')
  function animate(now){
    const target=first+factor*(now-start)/1000
    while(tick<end&&frames[tick+1].time<=target)tick++
    draw()
    if(tick===end)pause()
    else raf=requestAnimationFrame(animate)
  }
  raf=requestAnimationFrame(animate)
}
$('fault').onclick=()=>{pause();tick=Math.max(0,series().findIndex(problem));draw()}
$('seek').oninput=()=>{pause();tick=Number($('seek').value);draw()}
$('offset').oninput=()=>{pause();tick=0;render()}
$('zero').onclick=()=>{$('offset').value=0;$('offset').oninput()}
$('sweep').onclick=()=>{pause();mode='scan';tick=0;render()}
$('continuous').onclick=()=>{pause();mode='drive';tick=0;render()}
$('top').onclick=()=>{topView=!topView;pressed('top',topView);updateAddress();draw()}
$('xray').onclick=()=>{xray=!xray;pressed('xray',xray);updateAddress();draw()}
const scene=$('scene')
scene.onpointerdown=e=>{
  if(mode==='drive'||!scale||!e.isPrimary||e.button!==0)return
  scene.setPointerCapture(e.pointerId)
  drag={x:e.clientX,cm:+$('offset').value,id:e.pointerId}
}
scene.onpointermove=e=>{
  if(!drag||drag.id!==e.pointerId)return
  const x=Number($('offset').value)
  $('offset').value=drag.cm+10*Math.round(10*(e.clientX-drag.x)/scale)
  if(x!==Number($('offset').value))$('offset').oninput()
}
scene.onlostpointercapture=()=>drag=null
new ResizeObserver(draw).observe(scene)
document.fonts.ready.then(draw)

function form(){
  const p=vehicle().p
  text('change',p.label+' · '+fmt((p.rideHeight-p.height/2)*100,1)+' cm Bodenfreiheit beim Start. Änderungen markieren wir mit einem Stern.')
  $('fields').replaceChildren(...Object.entries(settings).map(([k,[name,unit,min,max,step]])=>{
    const row=node('label',name+(unit?' ('+unit+')':''))
    const control=node('input')
    Object.assign(control,{type:'number',name:k,value:p[k],min,max,step,required:true})
    row.append(control)
    return row
  }))
}
$('tune').onclick=()=>$('setup').open=true
function change(edits){
  try{profile(key,edits)}catch(e){text('message',e.message);return}
  invalid=false
  pause();tick=0
  if(Object.keys(edits).length)custom[key]=edits
  else delete custom[key]
  text('message','Fahrzeug wird geprüft …')
  $('apply').disabled=$('reset').disabled=$('report').disabled=true
  worker.postMessage({id:++id,key,edits})
}
$('form').onsubmit=e=>{
  e.preventDefault()
  const edits={},base=profile(key)
  for(const [k,v] of new FormData($('form')))if(base[k]!==Number(v))edits[k]=Number(v)
  change(edits)
}
$('reset').onclick=()=>change({})
$('report').onclick=()=>{
  const {triangles,...road}=section
  const studies=Object.values(batch).map(({p,scan,drive})=>{
    const {history,...summary}=drive
    return {p,lines:scan.frames.map(({run,...f})=>f),clean:scan.clean,continuous:summary}
  })
  const report={schema:'wuppermap/fahrwerk/1',credit,modelOnly:true,hz:120,road,studies,
    wheels,selected:{key,mode,measurement:mode==='drive'?vehicle().drive:vehicle().scan.frames[at()]}}
  const a=node('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(report)],{type:'application/json'}))
  a.download='fahrwerk-'+section.way+'-'+key+'.json'
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
start(initial)
