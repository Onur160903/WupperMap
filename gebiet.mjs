import {searchStreets} from './radstrecken.mjs'
import {pilotLabels} from './pilot.mjs'
import {wheels} from './trial.mjs'
import {names} from './radbild.mjs'
import {areaMap} from './gebiet-map.mjs'

const $=id=>document.getElementById(id)
const fmt=(n,d=0)=>n.toLocaleString('de-DE',{minimumFractionDigits:d,maximumFractionDigits:d})
const params=new URLSearchParams(location.search)
const query=$('query'),matches=$('matches'),filters=[...$('filters').children]
const states={fail:'Fehler',warn:'Hinweis',pass:'Ohne Befund'}
const icons={fail:'×',warn:'!',pass:'✓'}
let list,anchor,report,worker,draw,selected,filter,job=0

function message(value){
  $('workspace').hidden=true
  $('status').hidden=false
  $('status').textContent=value
}
function search(){
  const found=searchStreets(list,query.value,Infinity)
  matches.replaceChildren()
  matches.hidden=!query.value.trim()
  if(!found.length){matches.textContent='Kein Treffer. Versuche einen Namen oder eine OSM-Nummer.';return}
  let shown=0
  function more(){
    const buttons=found.slice(shown,shown+12).map(entry=>{
      const b=document.createElement('button'),small=document.createElement('small')
      b.textContent=entry.name+' · '+fmt(entry.metres)+' m'
      small.textContent=(entry.near?entry.near+' · ':'')+'OSM '+entry.way
      b.append(small)
      b.onclick=()=>{
        matches.hidden=true;query.value='';anchor=entry
        begin()
      }
      return b
    })
    matches.append(...buttons)
    if(shown)buttons[0].focus()
    shown+=buttons.length
    if(shown<found.length){
      const b=document.createElement('button')
      b.textContent='Weitere Treffer · '+fmt(found.length-shown)+' übrig'
      b.onclick=()=>{b.remove();more()}
      matches.append(b)
    }
  }
  more()
}
query.oninput=search
query.onfocus=()=>{if(query.value)search()}
query.onkeydown=e=>{
  if(matches.hidden)return
  const first=matches.querySelector('button')
  if(e.key==='ArrowDown'){e.preventDefault();first?.focus()}
  if(e.key==='Enter'){e.preventDefault();first?.click()}
}
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!matches.hidden){query.focus();matches.hidden=true}
})
for(const name of ['pointerdown','focusin'])document.addEventListener(name,e=>{
  if(!e.target.closest('.finder'))matches.hidden=true
})

function begin(){
  $('settings').disabled=false
  const options={way:anchor.way,n:$('n').value,limit:$('limit').value,weather:$('weather').value}
  $('area').textContent='Rund um '+anchor.name
  $('subtitle').textContent='Zentrum · OSM '+anchor.way
  $('single').href='radcheck.html?'+new URLSearchParams({way:anchor.way,limit:options.limit,weather:options.weather})
  $('single').title=anchor.name+' im Radcheck öffnen'
  document.title=anchor.name+' · Gebietsprüfung · WupperMap'
  const search=new URLSearchParams(options)
  if(!job&&params.has('filter'))search.set('filter',params.get('filter'))
  if(!job&&params.has('pick'))search.set('pick',params.get('pick'))
  history.replaceState(null,'','gebiet.html?'+search)
  message('Der Testfahrer prüft die Abschnitte …')
  worker.postMessage({id:++job,params:options})
}
function summary(row,short=false){
  const p=row.first
  if(!p)return (short?'':fmt(row.metres)+' m · ')+fmt(row.checks)+' Radprüfungen'
  const wheel=p.wheel?names[wheels.indexOf(p.wheel)]+' · ':''
  return wheel+pilotLabels[p.code]+' bei '+fmt(p.s,2)+'\u00a0m'
}

const buttons=new Map()
function choose(row,fromMap=false){
  buttons.get(selected)?.removeAttribute('aria-current')
  selected=row
  const current=buttons.get(row)
  current.setAttribute('aria-current','true')
  if(fromMap){
    const pane=$('rows')
    pane.scrollTop+=current.getBoundingClientRect().top-pane.getBoundingClientRect().top-1
  }
  $('outcome').style.setProperty('--tone','var(--'+row.status+')')
  $('outcome').textContent=states[row.status]+' · '+summary(row,true)
  $('name').textContent=row.name
  $('detail').textContent='OSM '+row.way+' · '+fmt(row.metres)+' m'+(row.structure?' · Brücke oder Tunnel, Höhe unsicher':'')
  $('replay').href=row.replay
  const {way,n,limit,weather}=report
  const url=new URLSearchParams({way,n,limit,weather})
  if(filter!=='all')url.set('filter',filter)
  if(current!==$('rows').firstElementChild)url.set('pick',row.way)
  history.replaceState(null,'','gebiet.html?'+url)
  draw(row,filter)
}
function render(key,pick){
  filter=key
  const rank={fail:0,warn:1,pass:2}
  const rows=report.rows.filter(row=>key==='all'||row.status===key)
  rows.sort((a,b)=>rank[a.status]-rank[b.status])
  for(const button of filters){
    const k=button.dataset.filter,count=k==='all'?report.rows.length:report.totals[k]
    button.disabled=!count
    button.style.setProperty('--tone','var(--'+(k==='all'?'text':k)+')')
    button.setAttribute('aria-pressed',String(key===k))
    button.querySelector('b').textContent=fmt(count)
  }
  buttons.clear()
  $('rows').replaceChildren(...rows.map(row=>{
    const button=document.createElement('button'),icon=document.createElement('i')
    const title=document.createElement('span'),detail=document.createElement('small')
    title.textContent=row.name
    detail.textContent=summary(row)
    title.append(detail)
    icon.textContent=icons[row.status];icon.setAttribute('aria-hidden','true')
    button.style.setProperty('--tone','var(--'+row.status+')')
    button.setAttribute('aria-label',states[row.status]+' · '+row.name+' · OSM '+row.way+' · '+summary(row))
    button.append(icon,title)
    button.onclick=()=>{
      choose(row)
      if(matchMedia('(max-width:780px)').matches)document.querySelector('.viewer').scrollIntoView({block:'end'})
    }
    buttons.set(row,button)
    return button
  }))
  $('rows').scrollTop=0
  const restored=rows.find(row=>row.way===pick)
  choose(restored??rows[0],!!restored)
}
for(const b of filters)b.onclick=()=>render(b.dataset.filter)
$('settings').onchange=begin
$('download').onclick=()=>{
  const link=document.createElement('a')
  link.download=['WupperMap',report.way,report.n,report.limit,report.weather].join('-')+'.json'
  link.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)+'\n'],{type:'application/json'}))
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}

function receive({data}){
  if(data.id!==undefined&&data.id!==job)return
  if(data.type==='error'){message(data.message);return}
  if(data.type==='ready'){
    list=data.list
    anchor=list.find(r=>r.way===(params.has('way')?Number(params.get('way')):35111852))
    query.disabled=false
    if(!anchor){message('Abschnitt nicht gefunden. Bitte suche oben eine Straße.');return}
    for(const key of ['n','limit','weather']){
      if(!params.has(key))continue
      if([...$(key).options].some(o=>o.value===params.get(key)))$(key).value=params.get(key)
      else{message('Ungültige Einstellungen. Bitte wähle oben eine Straße.');return}
    }
    begin()
  }else if(data.type==='progress'){
    message(fmt(data.done)+' von '+fmt(data.total)+' Abschnitten geprüft …')
  }else if(data.type==='result'){
    report=data.report
    $('status').hidden=true;$('workspace').hidden=false
    const t=report.totals
    $('subtitle').textContent=fmt(report.rows.length)+' Abschnitte · '+fmt(t.metres/1000,2)+' km · '+fmt(t.checks)+' Radprüfungen im Modell'
    draw=areaMap($('canvas'),data.map,report,row=>choose(row,true))
    const current=new URLSearchParams(location.search)
    const key=current.get('filter')
    render(Object.hasOwn(states,key)&&t[key]?key:'all',Number(current.get('pick')))
  }
}
new ResizeObserver(()=>{if(draw&&!$('workspace').hidden)draw(selected,filter)}).observe($('canvas'))
try{
  worker=new Worker(new URL('./gebiet-worker.mjs',import.meta.url),{type:'module'})
  worker.onmessage=receive
  worker.onerror=()=>message('Die Prüfung konnte nicht gestartet werden. Bitte lade die Seite neu.')
}catch{message('Bitte öffne die Seite über einen Webserver mit einem aktuellen Browser.')}
