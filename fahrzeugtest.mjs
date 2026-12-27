import {label} from './handoff.mjs'

const $=id=>document.getElementById(id)
const text=(id,t)=>$(id).textContent=t
const fmt=(n,d=2)=>n.toFixed(d).replace('.',',')
const element=(tag,t,cl)=>{
  const el=document.createElement(tag)
  if(t!==undefined)el.textContent=t
  if(cl)el.className=cl
  return el
}
const params=new URLSearchParams(location.search)
let way=Number(params.get('way')??35111852),variant=params.get('v'),vehicle=params.get('vehicle')||'reference'
let report,studyId=0,searchId=0
const worker=new Worker(new URL('./fahrzeugtest-worker.mjs',import.meta.url),{type:'module'})
const verdicts={pass:'Im Modell fahrbar',review:'Im Spiel nachprüfen',rejected:'Verworfen'}
const stages={network:'Anschlüsse',shape:'Form',export:'3D-Export',drive:'Testfahrt',ready:'Gegenprobe'}
const main=document.querySelector('main')
$('limit').value=params.get('limit')||'30'
$('weather').value=params.get('weather')||'dry'

function load(){
  main.hidden=true
  $('loading').hidden=false
  text('loading','Straße laden, Varianten berechnen und Räder prüfen …')
  $('atlas').href='spieltest.html?way='+way
  worker.postMessage({id:++studyId,settings:{way,limit:Number($('limit').value),wet:$('weather').value==='wet'}})
}

function search(){
  const query=$('query').value.trim()
  searchId++
  $('results').hidden=!query
  if(!query)return
  $('results').replaceChildren(element('p','Suche läuft …'))
  worker.postMessage({id:searchId,query})
}
function results(items){
  const list=$('results')
  list.replaceChildren()
  if(!items.length)list.append(element('p','Keine Treffer. Versuche eine OSM-Nummer.'))
  for(const item of items){
    const button=element('button',item.name)
    button.append(element('small',Math.round(item.metres)+' m · '+item.way+(item.near?' · '+item.near:'')))
    button.onclick=()=>{
      list.hidden=true
      $('query').value=''
      way=item.way
      variant=null
      load()
    }
    list.append(button)
  }
}
$('query').oninput=search
$('query').onfocus=search
$('query').onkeydown=e=>{
  if(e.key==='Enter'&&!$('results').hidden)$('results').querySelector('button')?.click()
}
document.addEventListener('keydown',e=>{if(e.key==='Escape')$('results').hidden=true})
for(const type of ['click','focusin'])document.addEventListener(type,e=>{
  if(!e.target.closest('.finder'))$('results').hidden=true
})
$('limit').onchange=$('weather').onchange=load
$('variant').onchange=e=>{variant=e.target.value;render()}
$('save').onclick=()=>{
  const data={...report,selection:{variant,vehicle}}
  const link=element('a')
  link.download='fahrzeugtest-'+way+'-'+report.limit+'-'+$('weather').value+'.json'
  link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}

// Fixed local artwork, without road names or other user input.
const outlines={
  reference:'M11 27 13 18 21 16 32 8H53L67 16 81 19 84 27Z M27 16 34 10H43V16Z M46 10H52L62 16H46Z',
  compact:'M16 27 17 17 22 7H45Q51 7 62 17L75 20 78 27Z M23 16 26 9H37V16Z M40 9H45L56 16H40Z',
  sport:'M6 27 9 19 29 16Q40 9 51 12L65 18 87 22 89 27Z M34 17Q45 9 60 17Z',
  van:'M2 27 3 3H63L74 17 90 19 93 27Z M56 6H62L70 17H56Z M51 6V25 M5 17H45'
}
function drawing(v){
  const box=element('span',undefined,'car')
  const tyres=[-1,1].map(side=>{
    const x=47+side*v.wheelbase*8.6
    return '<circle cx="'+x+'" cy="27" r="'+(v.radius*17.2)+'"/><circle cx="'+x+'" cy="27" r="1.5"/>'
  }).join('')
  box.innerHTML='<svg viewBox="0 0 96 36" aria-hidden="true"><path d="'+outlines[v.key]+'"/>'+tyres+'</svg>'
  return box
}

function fleet(c){
  $('fleet').replaceChildren()
  for(const v of Object.values(report.vehicles)){
    const row=element('button')
    row.setAttribute('aria-pressed',v.key===vehicle)
    row.append(drawing(v),element('span',v.label))
    for(const result of [report.before.driver,c?.fixed,c?.driver]){
      const n=result?.[v.key].hits
      const cell=element('span',n===undefined?'–':String(n),'reading')
      if(n!==undefined){
        const bar=element('i')
        bar.style.setProperty('--value',(100*n/124)+'%')
        cell.append(bar)
        if(n===124)cell.classList.add('full')
      }
      row.append(cell)
    }
    row.onclick=()=>{vehicle=v.key;render();$('fleet').querySelector('[aria-pressed=true]').focus({preventScroll:true})}
    $('fleet').append(row)
  }
}

function detail(c){
  const v=report.vehicles[vehicle]
  text('vehicle',v.label+' · 0 bis 250 ms')
  text('spec',v.mass+' kg · '+fmt(v.wheelbase)+' m Radstand · '+fmt(v.trackWidth)+' m Spurweite · '+Math.round(v.radius*100)+' cm Radradius')
  const trace=$('trace')
  trace.replaceChildren()
  for(const [name,measure] of [['Vorher',report.before.driver],['Gleicher Start',c?.fixed],['Neue Anfahrt',c?.driver]]){
    if(!measure)continue
    const {initial,ticks}=measure[vehicle]
    const group=element('div')
    group.append(element('b',name),element('small',initial+'/4 am Start'))
    ticks.forEach((values,j)=>{
      const wheel=['VL','VR','HL','HR'][j],hits=values.filter(Boolean).length
      const line=element('div',wheel,'ticks')
      const bars=element('div')
      for(const value of values)bars.append(element('i',undefined,value?'contact':'gap'))
      line.append(bars,element('span',hits+'/31'))
      group.append(line)
    })
    trace.append(group)
  }
  function stats(s){
    const {checks,errors,first,skipped}=s.profiles[vehicle]
    return errors+' Fehler bei '+checks+' Radproben'+(first?' ('+first.wheel+' ab '+fmt(first.s)+' m)':'')+
      (skipped?' · '+skipped+' außerhalb':'')+(s.finished?'':' · Ziel verfehlt')
  }
  text('scan','Fahrlinie vorher · '+stats(report.before.scan)+(c?.scan?'\nFahrlinie nachher · '+stats(c.scan):''))
}

function alternatives(){
  const {candidates,empty,recommended}=report
  const winner=candidates.find(p=>p.key===recommended)
  const ready=candidates.filter(p=>p.stage==='ready').length
  text('count',candidates.length+' Varianten')
  text('ranking',empty||(winner?'Zum Spieltest empfohlen · '+winner.title:
    ready?'Alle zwölf Fahrten bestanden · '+ready+' von '+candidates.length+'. Die Gegenprobe verhindert eine Empfehlung.':
      'Kein Vorschlag besteht alle Prüfungen.'))
  const list=$('options')
  list.replaceChildren()
  for(const c of candidates){
    const row=element('button')
    row.dataset.state=c.verdict
    row.setAttribute('aria-pressed',c.key===variant)
    const head=element('span',c.title)
    head.append(element('b',c.clean===undefined?stages[c.stage]:c.clean+'/12'))
    row.append(head,element('small',verdicts[c.verdict]+' · '+c.reason))
    row.onclick=()=>{
      variant=c.key
      render()
      $('variant').focus({preventScroll:true})
      $('variantLabel').scrollIntoView({block:'nearest'})
    }
    list.append(row)
  }
}

function render(){
  const {name,before,candidates,wet,limit,width,structure}=report
  const c=candidates.find(p=>p.key===variant)??candidates[0]
  variant=c?.key??null
  if(!Object.hasOwn(report.vehicles,vehicle))vehicle='reference'
  const query=new URLSearchParams({way,limit,weather:wet?'wet':'dry'})
  if(variant)query.set('v',variant)
  history.replaceState(null,'','?'+query+'&vehicle='+vehicle)
  $('rad').href='radcheck.html?'+query
  $('atlas').href='spieltest.html?'+(c?.runs?query:new URLSearchParams({way,limit,weather:wet?'wet':'dry'}))
  $('physics').href='physik.html?'+query+'&same=1'
  $('physics').hidden=!c?.runs
  $('rad').hidden=!!c&&!c.runs
  $('repair').hidden=!c
  $('repair').href='reparatur.html?'+query
  text('street',name)
  document.title=name+' · Fahrzeugtest · WupperMap'
  text('segment','OSM '+way+' · '+fmt(before.length,1)+' m · '+width+' m breit'+(structure?' · Brücke oder Tunnel':''))
  $('variantLabel').hidden=!c
  $('variant').value=variant
  $('decision').dataset.state=c?.verdict??'none'
  text('verdict',c?verdicts[c.verdict]+' · '+c.title:'Original geprüft')
  text('why',c?.reason??report.empty)
  const issues=c?.issues??before.issues
  const notes=[...new Set(issues)].map(code=>issues.filter(k=>k===code).length+' × '+label({code}))
  text('warnings',(c?.runs?'Max. Versatz '+fmt(c.shift)+' m · ':'')+(c?.issues?'Variante':'Original')+
    (notes.length?' · '+notes.join(', '):' ohne Geometriehinweis'))
  text('score',before.clean+(c?.runs?' → '+c.clean:''))
  const wheel={VL:'vorn links',VR:'vorn rechts',HL:'hinten links',HR:'hinten rechts'}[before.firstWheel]
  text('point',(wheel?'Erster Radfehler '+wheel:before.atFault?'Abbruch':'Mitte der Fahrt')+' bei '+fmt(before.station)+' m · '+
    fmt(before.kmh,1)+' km/h · Treffer von 124 Proben')
  text('approach',c?.runs?'Neue Anfahrt bei '+fmt(c.station)+' m und '+fmt(c.kmh,1)+' km/h. Die Startpunkte liegen '+
    fmt(c.offset)+' m auseinander.':'Nur die ursprüngliche Fahrbahn wurde gemessen.')
  fleet(c)
  detail(c)
  alternatives()
}

worker.onmessage=({data})=>{
  if(data.results){if(data.id===searchId)results(data.results);return}
  if(data.id!==studyId)return
  if(data.error){text('loading',data.error+' Wähle eine andere Straße.');return}
  report=data.report
  $('variant').replaceChildren(...report.candidates.map(c=>new Option(c.title,c.key)))
  render()
  $('loading').hidden=true
  main.hidden=false
}
worker.onerror=()=>{
  main.hidden=true
  $('loading').hidden=false
  text('loading','Die Messung konnte nicht starten. Öffne WupperMap über den lokalen Webserver oder GitHub Pages.')
}
load()
