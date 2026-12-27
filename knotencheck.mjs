import {loadCity} from './network.mjs'
import {streets,searchStreets} from './radstrecken.mjs'
import {checkWay,trace,replay,serializable} from './knotencheck-core.mjs'
import {drawPlan} from './knotencheck-map.mjs'

const $=id=>document.getElementById(id)
const params=new URLSearchParams(location.search)
const wheel={VL:'Vorne links',VR:'Vorne rechts',HL:'Hinten links',HR:'Hinten rechts'}
const local=(n,decimals=2)=>n.toFixed(decimals).replace('.',',')
const tone=m=>m.open?'fail':m.covered?'warn':'pass'
const names=m=>arm(m.from).name+' → '+arm(m.to).name
const route=m=>m.from+' → '+m.to
const arm=label=>site.arms.find(a=>a.label===label)
const description=m=>m.pairMissing?[m.open&&m.open+' offen',m.covered&&m.covered+' verdeckt'].filter(Boolean).join(' · '):'Alle 132 Treffer'
const replays=new Map()
let net,report,site,move,frames,showAll=true

function render(){
  if(!frames)return
  const index=Number($('frame').value),f=frames[index]
  $('step').textContent=(index+1)+' / 33'
  $('all').setAttribute('aria-pressed',String(showAll))
  $('pair').setAttribute('aria-pressed',String(!showAll))
  drawPlan($('canvas'),site,move,frames,index,showAll)
  const probe=f.probes.find(p=>p.all===null)??f.probes.find(p=>p.pair===null)
  $('outcome').textContent=probe?wheel[probe.wheel]+' · '+(probe.all===null?'Keine Fläche unter dem Rad':
    showAll?'Ast '+probe.top+' verdeckt die Lücke bei '+local(probe.all)+' m NHN':'Keine Fläche auf den beiden Ästen'):'Alle vier Räder über einer Modellfläche'
  $('outcome').style.color='var(--'+(!probe?'pass':probe.all===null?'fail':'warn')+')'
  $('detail').textContent=description(move)+' · Im 3-m-Kreis '+move.centralOpen+' offen und '+move.centralCovered+
    ' verdeckt. '+(move.maxLift>.0005?'Zusätzliche Äste erhöhen die gemessene Höhe um bis zu '+local(move.maxLift*100,1)+' cm.':'')
}

function comparison(){
  const available=site.position==='Ende'&&arm(move.from).way===report.way&&arm(move.to).way!==report.way&&arm(move.to).endpoint
  $('comparison').hidden=!available
  if(!available)return
  const result=replays.get(move)
  $('run').disabled=!!result
  if(!result){
    $('result').textContent='Zusatztest mit 12 Modellfahrten je Bauweise auf exportierten Fahrbahnen. Andere Spur als in der Grafik. Erfordert einen geprüften Reparaturvorschlag.'
    return
  }
  if(result.error){$('result').textContent=result.error;return}
  const count=group=>group.filter(r=>r.miss).length
  const first=result.separate.find(r=>r.miss)
  let text='GLB-Modell · Fahrten mit fehlendem Radkontakt bei getrennten Flächen '+count(result.separate)+'/12, durchgehend '+count(result.continuous)+'/12. '
  if(first){
    text+=wheel[first.miss.wheel]+' bei '+local(first.miss.s,3)+' m ('+first.limit+' km/h, '+(first.wet?'nass':'trocken')+'). '
    if(first.otherHits.length)text+='An dieser Stelle liegt die Modellfläche von Ast '+first.otherHits[0].arm+' bei '+local(first.otherHits[0].height,3)+' m NHN.'
  }
  $('result').textContent=text+' Abweichende Spur zum Knotenplan. Weitere Warnungen stehen im Bericht.'
}

function select(m){
  move=m
  frames=trace(site,site.arms.indexOf(arm(m.from)),site.arms.indexOf(arm(m.to)))
  $('movement').textContent=route(m)+' · '+names(m)
  const {leftOpen,rightOpen,error}=m.seam
  const span=Math.max(leftOpen,rightOpen)
  $('seam').textContent=error?'Kante ungeprüft':span<=.001?'Kante geschlossen':
    'Kante '+(leftOpen>=rightOpen?'links':'rechts')
  if(!error&&span>.001){
    const sub=document.createElement('small')
    sub.textContent=local(span,3)+' m offen'
    $('seam').append(sub)
  }
  $('frame').value=m.focus?.frame??16
  $('jump').disabled=!m.pairMissing
  const issues=[]
  if(error)issues.push(error)
  if(site.arms.some(a=>a.structure))issues.push('Brücke oder Tunnel im Geländemodell ohne eigene Bauhöhe.')
  if(site.arms.some(a=>a.span<9))issues.push('Kurzer Ast. Die Spur kann über das Ende reichen.')
  if(m.pairMissing>m.centralOpen+m.centralCovered)issues.push('Fehlende Treffer außerhalb des Kreises. Verlauf der Zufahrt prüfen.')
  $('limitations').textContent=issues.join(' ')
  Array.from($('rows').children).forEach((b,i)=>b.setAttribute('aria-current',String(site.moves[i]===m)))
  history.replaceState(null,'','?'+new URLSearchParams({way:report.way,node:site.node,from:m.from,to:m.to}))
  comparison()
  render()
}

function chooseSite(next,from,to){
  site=next
  $('node').value=site.node
  $('count').textContent=site.moves.length+' Fahrwege'
  $('rows').replaceChildren()
  for(const m of site.moves){
    const b=document.createElement('button'),title=document.createElement('strong')
    const text=document.createElement('span'),count=document.createElement('small')
    b.style.setProperty('--tone','var(--'+tone(m)+')')
    title.textContent=route(m)
    text.textContent=names(m)
    count.textContent=description(m)
    text.append(count)
    b.append(title,text)
    b.onclick=()=>{
      select(m)
      if(matchMedia('(max-width:780px)').matches)document.querySelector('.viewer').scrollIntoView()
    }
    $('rows').append(b)
  }
  const fallback=(site.position==='Ende'&&site.moves.find(m=>arm(m.from).way===report.way&&arm(m.to).starts&&arm(m.to).way!==report.way))||
    site.moves.find(m=>arm(m.from).way===report.way&&m.centralOpen)||
    site.moves.find(m=>arm(m.from).way===report.way&&m.covered)||site.moves[0]
  select(site.moves.find(m=>m.from===from&&m.to===to)??fallback)
  const b=$('rows').querySelector('[aria-current=true]')
  $('rows').scrollTop=b.offsetTop-$('rows').firstElementChild.offsetTop-$('rows').clientHeight/3
}

function ready(list){
  const query=$('query'),matches=$('matches')
  query.disabled=false
  query.oninput=()=>{
    matches.replaceChildren()
    for(const entry of searchStreets(list,query.value)){
      const b=document.createElement('button'),sub=document.createElement('small')
      b.textContent=entry.name
      sub.textContent=[entry.way,Math.round(entry.metres)+' m',entry.near].filter(Boolean).join(' · ')
      b.append(sub)
      b.onclick=()=>location.search='?way='+entry.way
      matches.append(b)
    }
    if(!matches.children.length)matches.textContent='Kein passender Weg.'
    matches.hidden=!query.value.trim()
  }
  query.onkeydown=e=>{
    if(e.key==='Escape')matches.hidden=true
    if(matches.hidden)return
    if(e.key==='Enter')matches.firstElementChild?.click()
    if(e.key==='ArrowDown'){e.preventDefault();matches.firstElementChild?.focus()}
  }
  document.addEventListener('click',e=>{if(!e.target.closest('.finder'))matches.hidden=true})
}

$('all').onclick=()=>{showAll=true;render()}
$('pair').onclick=()=>{showAll=false;render()}
$('frame').oninput=render
$('jump').onclick=()=>{$('frame').value=move.focus.frame;render()}
$('node').onchange=()=>chooseSite(report.sites.find(s=>s.node===Number($('node').value)))
$('run').onclick=()=>{
  $('run').disabled=true
  $('result').textContent='Vorschlag und Fahrbahnen werden geprüft …'
  const here=site,m=move
  setTimeout(()=>{
    try{replays.set(m,replay(net,report,here,m))}
    catch(e){replays.set(m,{node:here.node,from:m.from,to:m.to,error:e.message})}
    comparison()
  },30)
}
$('download').onclick=()=>{
  const data={...serializable(report),selection:{node:site.node,from:move.from,to:move.to,
    frame:Number($('frame').value),frames},replays:[...replays.values()]}
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
  a.download='knotencheck-'+report.way+'.json'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
new ResizeObserver(render).observe($('canvas'))

async function boot(){
  net=await loadCity(true)
  ready(streets(net))
  report=checkWay(net,Number(params.get('way')??92881194))
  $('way').textContent=report.name
  $('game').href='spieltest.html?way='+report.way
  const moves=report.sites.flatMap(s=>s.moves)
  $('subtitle').textContent=report.sites.length+' Knoten · '+moves.length+' Fahrwege · '+
    moves.filter(m=>m.pairMissing).length+' mit fehlenden Treffern auf zwei Ästen · Modell ohne Verkehrsregeln'
  const messages=report.skipped.map(s=>'Knoten '+s.node+' ausgelassen. '+s.reason)
  if(!report.sites.length)messages.push('Kein prüfbarer Übergang an diesem Abschnitt. Wähle eine andere Straße.')
  $('status').textContent=messages.join('\n')
  $('status').hidden=!messages.length
  if(!report.sites.length)return
  for(const s of report.sites){
    const n=s.moves.filter(m=>m.pairMissing).length
    $('node').add(new Option(s.position+' '+s.node+' · '+s.arms.length+' Äste · '+n+' auffällig',s.node))
  }
  $('node').hidden=$('workspace').hidden=false
  const site=report.sites.find(s=>s.node===Number(params.get('node')))||
    report.sites.find(s=>s.position==='Ende')||report.sites[0]
  chooseSite(site,params.get('from'),params.get('to'))
}
boot().catch(error=>{$('status').hidden=false;$('status').textContent=error.message})
