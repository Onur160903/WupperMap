import {loadCity} from './network.mjs'
import {streets,searchStreets,prepareStreet} from './radstrecken.mjs'
import {comparison} from './fahrphysik.mjs'
import {exportSurface} from './radflaeche.mjs'
import {makeCase,compareDrive} from './spielauto.mjs'
import {demoDrive} from './spielprobe.mjs'
import {inspectWheels,names} from './radbild.mjs'

const $=id=>document.getElementById(id)
const text=(id,s)=>$(id).textContent=s
const fmt=(n,d=2)=>n.toFixed(d).replace('.',',')
const contact=b=>b?'Kontakt':'kein Kontakt'
const query=new URLSearchParams(location.search)
let way=Number(query.get('way')||35111852),side=Number(query.get('side')==='1')
let net,list,result,focus,view,revision=0
let records=[null,null]
const plan=()=>makeCase(result,side)
const surface=()=>exportSurface(result.drives[side].track,result.plans[side])
const game=()=>records[side]
const frames=()=>game()?.frames??result.runs[side]
const rows=names.map((label,j)=>{
  const row=document.createElement('button')
  row.type='button'
  row.innerHTML='<span></span><i></i><i></i>'
  row.firstChild.textContent=label
  row.onclick=()=>{focus=j;draw()}
  $('traces').append(row)
  return row
})
function draw(){
  if(!result)return
  const i=Number($('seek').value),sample=frames()[i],tick=sample.tick??i
  const ref=result.runs[side][tick]
  const pair=result.runs.map((run,k)=>{
    const [ox,oy]=result.drives[k].track.route[0],f=run[tick]
    return {...result.pair[k],x:f.x+ox,y:f.y+oy,yaw:f.yaw,
      hits:f.hits.map(h=>({x:h.x+ox,y:h.y+oy,code:h.height===null?'MISS':null,hit:h.height}))}
  })
  view=inspectWheels($('car'),result.drives[side].track,pair,side,focus)
  const ms=fmt(sample.time*1000,1)+' ms'
  text('time',ms)
  $('seek').setAttribute('aria-valuetext',ms)
  text('count',ref.hits.filter(h=>h.height!==null).length+' von 4 Rädern im Modell')
  const label=j=>'Modell '+contact(ref.hits[j].height!==null)+(game()?' · Messung '+contact(sample.contacts[j]):'')
  text('selected',names[focus]+' · '+label(focus))
  rows.forEach((row,j)=>{
    row.setAttribute('aria-pressed',j===focus)
    row.setAttribute('aria-label',names[j]+' · '+label(j))
    row.style.setProperty('--pos',(i+.5)*100/frames().length+'%')
  })
}
function render(){
  const p=plan(),record=game()
  for(const [i,id] of ['before','after'].entries())$(id).setAttribute('aria-pressed',i===side)
  const url=new URL(location.href)
  url.searchParams.set('side',side)
  history.replaceState(null,'',url)
  text('station',fmt(p.station)+' m')
  text('speed','Start '+fmt(3.6*p.pose.speed,1)+' km/h')
  const score=result.runs[side].reduce((n,f)=>n+f.hits.filter(h=>h.height!==null).length,0)
  text('score',score+' / 124 Treffer')
  text('planInfo',(side?'Nachher · '+result.after.label:'Vorher · Original')+' · '+
    (p.start==='fixed'?'Startpose und Lenkung bleiben gleich.':'Startpunkte liegen '+fmt(result.offset)+' m auseinander.'))
  const sequence=frames()
  $('seek').max=sequence.length-1
  $('seek').value=0
  rows.forEach((row,j)=>{
    for(const [k,track] of [...row.querySelectorAll('i')].entries()){
      track.replaceChildren()
      if(k&&!record)continue
      const points=document.createDocumentFragment()
      sequence.forEach((f,i)=>{
        const hit=k?f.contacts[j]:result.runs[side][f.tick??i].hits[j].height!==null
        const part=document.createElement('b')
        part.className=hit?'hit':'lost'
        points.appendChild(part)
      })
      track.append(points)
    }
  })
  $('more').hidden=!record
  $('diff').hidden=!record?.changes.length
  $('verdict').className=''
  if(record){
    text('verdict',(record.source==='test'?'Testszene':'Spiel laut Datei')+' · '+record.changes.length+' von '+sequence.length*4+
      ' Kontakten weichen ab. Größter Positionsunterschied '+fmt(record.maxDrift*100)+' cm.')
    if(record.changes.length)firstDiff()
  }else text('verdict','Noch keine Messung für diese Fahrbahn.')
  draw()
}
function firstDiff(){
  const first=game()?.changes[0]
  if(!first)return
  $('seek').value=first.index
  focus=plan().wheels.indexOf(first.wheel)
  draw()
}
function measurement(data,error){
  records[side]=null
  try{
    if(error)throw error
    if(data!==undefined)records[side]=compareDrive(plan(),result.runs[side],data)
    render()
  }catch(e){
    render()
    text('verdict','Messung abgelehnt. '+e.message)
    $('verdict').className='invalid'
  }
}
function selectStreet(v){
  const main=document.querySelector('main')
  revision++
  result=null
  records=[null,null]
  main.hidden=true
  $('error').hidden=true
  const street=list.find(s=>s.way===way)
  text('street',street?.name||'Abschnitt fehlt')
  text('section',street?'OSM '+way+' · '+fmt(street.metres,0)+' m · Referenz mit 120 Hz':'Bitte eine andere Straße suchen.')
  try{
    const options=prepareStreet(net,way).options
    $('variant').replaceChildren()
    for(const opt of options)$('variant').add(new Option(opt.label,opt.key))
    for(const w of [7,8,5])$('variant').add(new Option('Breitenversuch · '+w+' m','width'+w))
    if(v)$('variant').value=v
    if(!$('variant').value)throw Error('Variante unbekannt. Wähle die Straße erneut aus.')
    const same=$('start').value==='fixed',limit=Number($('limit').value),weather=$('weather').value
    result=comparison(net,{way,limit,wet:weather==='wet',same,v:$('variant').value})
    focus=result.focus
    const params=new URLSearchParams({way,v:result.after.key,limit,weather,same:same?'1':'0'})
    history.replaceState(null,'','?'+params)
    $('slow').href='physik.html?'+params
    $('rad').href='radcheck.html?'+params
    $('cars').href=$('repair').href='fahrzeugtest.html?'+params
    $('city').href='stadtcheck.html?way='+way
    $('joins').href='knotencheck.html?way='+way
    document.title=street.name+' · Spieltest · WupperMap'
    main.hidden=false
    render()
  }catch(e){
    text('error',e.message)
    $('error').hidden=false
  }
}
function search(){
  const input=$('query'),menu=$('results'),term=input.value.trim()
  menu.replaceChildren()
  menu.hidden=!term
  if(!term)return
  for(const s of searchStreets(list,term)){
    const b=document.createElement('button')
    b.textContent=s.name+' · '+Math.round(s.metres)+' m · '+s.way+(s.near?' · '+s.near:'')
    b.onclick=()=>{
      menu.hidden=true
      input.value=''
      way=s.way
      side=0
      selectStreet()
    }
    menu.append(b)
  }
  if(!menu.childElementCount)text('results','Kein Treffer. Versuche eine OSM-Nummer.')
}
function save(kind,data){
  const p=plan(),a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}))
  a.download=[kind,p.way,p.variant,p.start].join('-')+'.json'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
$('query').oninput=search
document.addEventListener('keydown',e=>{if(e.key==='Escape')$('results').hidden=true})
document.addEventListener('click',e=>{if(!e.target.closest('.finder'))$('results').hidden=true})
$('seek').oninput=draw
$('car').onclick=e=>{
  if(!view)return
  const d=view.points.map(([x,y])=>Math.hypot(x-e.offsetX,y-e.offsetY)),min=Math.min(...d)
  if(min<Math.max(28,.6*view.scale)){focus=d.indexOf(min);draw()}
}
for(const [i,id] of ['before','after'].entries())$(id).onclick=()=>{side=i;revision++;render()}
for(const id of ['variant','start','limit','weather'])$(id).onchange=()=>selectStreet($('variant').value)
$('plan').onclick=()=>save('fahrplan',plan())
$('surface').onclick=()=>save('flaeche',surface())
$('demo').onclick=()=>{
  revision++
  try{measurement(demoDrive(plan(),surface(),60))}catch(e){measurement(null,e)}
}
$('open').onclick=()=>$('file').click()
$('file').onchange=async()=>{
  const file=$('file').files[0]
  if(!file)return
  $('file').value=''
  const id=++revision
  try{
    if(file.size>2_000_000)throw Error('Maximal 2 MB pro Messung.')
    const content=await file.text()
    if(id!==revision)return
    let data
    try{data=JSON.parse(content)}catch{throw Error('Die Datei enthält kein gültiges JSON.')}
    if(!Array.isArray(data?.frames)||data.frames.length>2000)throw Error('1 bis 2.000 Messpunkte als JSON erforderlich.')
    measurement(data)
  }catch(e){if(id===revision)measurement(null,e)}
}
$('reset').onclick=()=>{revision++;measurement()}
$('diff').onclick=firstDiff
new ResizeObserver(draw).observe($('car'))
$('start').value=query.get('same')==='0'?'driver':'fixed'
for(const id of ['limit','weather']){
  const value=query.get(id)
  if([...$(id).options].some(opt=>opt.value===value))$(id).value=value
}
try{
  net=await loadCity(true)
  list=streets(net)
  $('query').disabled=false
  selectStreet(query.get('v'))
}catch{
  text('section','Die Straßen fehlen. Bitte die Verbindung prüfen und die Seite neu laden.')
}
