import {seamReport} from './seam.mjs'
import {pilotComparison} from './pilot.mjs'
import {loadCity} from './network.mjs'
import {geo,surroundings} from './draft.mjs'
import {inspectCase,critical,evidence,label} from './handoff.mjs'
import {unpackRelease} from './release-core.mjs'
import {openQueue} from './queue.mjs'
import {diorama,resize} from './diorama.mjs'
import {createCues} from './audio.mjs'
import {openIssue} from './community.mjs'

const $=id=>document.getElementById(id)
const fmt=(n,d=0)=>n.toLocaleString('de-DE',{minimumFractionDigits:d,maximumFractionDigits:d})
const active=(el,value)=>el.setAttribute('aria-pressed',String(value))
const tones=createCues()
const warning='#ffb05b',error='#ff786b',ok='#64edcf'
let item,net,report,context,map,split=false,at=0,cursor=null,timer,playing=false,anim,marker
function notice(s){
  $('notice').textContent=s;$('notice').hidden=false
  clearTimeout(timer);timer=setTimeout(()=>$('notice').hidden=true,3600)
}
function values(){return split?item.proposal.hints:item.row.issues}
function count(){return split?item.proposal.probes:item.row.probes}
function link(){
  const url=new URL('pruefen.html',location.href)
  url.search=new URLSearchParams({way:item.row.way,at:at.toFixed(3)})
  if(item.reference)url.searchParams.set('ref','1')
  if(split)url.searchParams.set('split','1')
  return url.href
}
function displayIssue(p){
  const n=p.delta
  if(n==null)return label(p)
  if(p.code==='GRADE')return (n<0?'Gefälle ':'Steigung ')+fmt(Math.abs(n),1)+' %'
  if(p.code==='TURN')return 'Enge Kurve · '+fmt(n,1)+'°'
  return label(p)+' · '+fmt(n,2)+' m'
}

function profile(){
  if(!item||!$('plot').clientWidth)return
  const [c,w,h]=resize($('plot'))
  const route=item.base.route,lo=Math.min(...route.map(p=>p[2])),hi=Math.max(...route.map(p=>p[2]))
  const x=s=>4+s/item.base.length*(w-8),y=z=>h-7-(z-lo)/Math.max(.15,hi-lo)*(h-18)
  c.clearRect(0,0,w,h)
  c.strokeStyle='#4b627b6b';c.lineWidth=1
  for(let i=0;i<11;i++){const u=4+(w-8)*i/10;c.beginPath();c.moveTo(u,7);c.lineTo(u,h-4);c.stroke()}
  const g=c.createLinearGradient(0,0,0,h)
  g.addColorStop(0,'#ffb05b5e');g.addColorStop(1,'#ffb05b06')
  c.beginPath()
  for(const p of route)c.lineTo(x(p[3]),y(p[2]))
  c.strokeStyle=split?ok:'#ffba70';c.lineWidth=1.8;c.stroke()
  c.lineTo(w-4,h);c.lineTo(4,h);c.fillStyle=g;c.fill()
  for(const p of values()){
    const u=x(p.s),v=y(height(p.s))
    c.fillStyle=critical(p)?error:warning
    c.beginPath();c.arc(u,v,critical(p)?4.5:3,0,Math.PI*2);c.fill()
  }
  const u=x(at),v=y(height(at))
  c.beginPath();c.moveTo(u,3);c.lineTo(u,h);c.lineWidth=1.25;c.strokeStyle='#fff';c.stroke()
  c.beginPath();c.arc(u,v,4,0,Math.PI*2);c.fillStyle='white';c.fill()
}
function height(s){
  const a=item.base.route,i=a.findIndex(p=>p[3]>=s)
  if(i<0)return a.at(-1)[2]
  if(i===0)return a[0][2]
  return a[i-1][2]+(a[i][2]-a[i-1][2])*(s-a[i-1][3])/(a[i][3]-a[i-1][3])
}

function seek(s,selected){
  at=Math.min(item.base.length,Math.max(0,s))
  const issues=values()
  cursor=selected??issues.find(p=>Math.abs(p.s-at)<.1)
  marker=cursor?(critical(cursor)?'fail':'warn'):'ok'
  if(split){
    if(Math.abs(at-item.proposal.s)<.01)marker='split'
    active($('partA'),at<=item.proposal.s)
    active($('partB'),at>item.proposal.s)
  }
  if(!cursor&&!split&&item.row.status!=='pass')marker='station'
  map.set(at,split,marker)
  $('distance').textContent=fmt(at,1)+' / '+fmt(item.base.length,1)+' m'
  $('elevation').textContent=fmt(height(at),1)+' m NHN'
  $('seek').value=at
  for(const [j,el] of [...$('findings').children].entries())active(el,issues[j]===cursor)
  profile()
}
function stop(){
  playing=false;cancelAnimationFrame(anim);active($('play'),false)
  $('play').setAttribute('aria-label','Messpunkte abspielen')
}
function play(){
  if(playing){stop();return}
  playing=true;active($('play'),true);$('play').setAttribute('aria-label','Wiedergabe pausieren')
  const start=performance.now(),len=item.base.length
  let previous=-1,step=start-100
  tones.play('scan')
  function run(now){
    if(!playing)return
    if(now-step>=30){
      step=now
      const next=Math.min(1,(now-start)/Math.min(19000,Math.max(6000,len*29)))*len
      const hit=values().find(p=>p.s>previous&&p.s<=next)
      if(hit)tones.play(critical(hit)?'fail':'mark')
      previous=next
      seek(next,hit)
      if(next>=len){
        stop()
        const bad=values().find(critical)
        if(bad)seek(bad.s,bad)
        tones.play(bad?'fail':'pass')
        return
      }
    }
    anim=requestAnimationFrame(run)
  }
  anim=requestAnimationFrame(run)
}
function explainSeam(){
  const panel=$('joint')
  panel.hidden=!split
  if(!split)return
  const joint=seamReport(item),{a,b,cells}=joint
  const origin=a.center
  const vertices=cells.flat(2)
  const scale=68/Math.max(...vertices.map(v=>Math.hypot(v[0]-origin[0],v[2]-origin[2])))
  const point=p=>[(p[0]-origin[0])*scale+76,(p[2]-origin[2])*scale+76].join(',')
  const faces=cells.map((pair,i)=>pair.map(face=>'<polygon points="'+face.map(point).join(' ')+'" fill="'+(i?'#62ebd3':'#83adff')+'" fill-opacity=".52"/>').join('')).join('')
  const line=(u,v,color,dash='')=>'<polyline points="'+point(u)+' '+point(v)+'" stroke="'+color+'" stroke-width="2.25" stroke-dasharray="'+dash+'"/>'
  panel.querySelector('svg').innerHTML=faces+line(a.left,a.right,'#afcaff')+line(b.left,b.right,ok)+
    (joint.leftOpen>.001?line(a.left,b.left,error,'4 3'):'')+(joint.rightOpen>.001?line(a.right,b.right,error,'4 3'):'')
  $('joinLeft').textContent=fmt(joint.leftOpen,2)+' m'
  $('joinRight').textContent=fmt(joint.rightOpen,2)+' m'
  $('joinArea').textContent=fmt(joint.overlapArea,2)+' m²'
  const test=pilotComparison(item)
  panel.querySelector('.runs').replaceChildren()
  for(const [k,r] of [test.original,...test.parts].entries()){
    const btn=document.createElement('a')
    const event=r.events.find(e=>e.code==='MISS')??r.events[0]
    btn.href='labor.html?tool=pilot&'+item.params+(k?'&pilotpart='+k:'')+(event?'&s='+event.s:'')
    btn.textContent=['Original','Teil A','Teil B'][k]+' · '+({pass:'OK',warn:'Hinweis',fail:'Fehler'})[r.status]
    btn.className=r.status
    panel.querySelector('.runs').append(btn)
  }
}
function describe(){
  explainSeam()
  const issues=values(),fails=issues.filter(critical).length
  const {proposal}=item,has=!!proposal
  $('verdict').textContent=fails?'Prüfung blockiert':split?'Anschluss offen':issues.length?'Mit Hinweisen':'Modell unauffällig'
  $('verdict').style.setProperty('--state',fails?error:split||issues.length?warning:ok)
  $('counter').textContent=fmt(count())+' Messungen'
  $('strip').replaceChildren()
  const buckets=44
  const bins=Array.from({length:buckets},()=>document.createElement('span'))
  for(const b of bins)b.className='pass'
  for(const p of issues){
    const i=Math.min(buckets-1,Math.floor(buckets*p.s/item.base.length))
    if(bins[i].className!=='fail')bins[i].className=critical(p)?'fail':'warn'
  }
  $('strip').append(...bins)
  $('reason').textContent=split?'Beide Teile bestehen die Geometrieprüfung. Der gemeinsame Anschluss bei '+fmt(proposal.s,1)+' m bleibt im Spiel zu prüfen.':
    has?'In der '+fmt(proposal.angle,1)+'°-Kurve überlappt sich die Fahrbahn. Prüfe, ob zwei getrennte Abschnitte das Problem lösen.':
    fails?'Der markierte Abschnitt hat einen kritischen Befund. Öffne den Entwurf in der Werkstatt, um Breite und Verlauf zu prüfen.':
    issues.length?'Die Fahrbahn hat keine kritischen Befunde. Prüfe die Hinweise vor der Übernahme ins Spiel.':
    'Alle drei Messspuren treffen die Modellfahrbahn. Die Fahrphysik und die Anschlüsse benötigen einen eigenen Test im Spiel.'
  $('try').textContent=has?(split?'Original ansehen':'Teilung testen'):'Messpunkte abspielen'
  $('preview').hidden=!has
  $('targets').hidden=!split
  active($('original'),!split);active($('split'),split)
  $('summary').textContent=fails+' kritisch · '+(issues.length-fails)+(issues.length-fails===1?' Hinweis':' Hinweise')
  const list=$('findings')
  list.replaceChildren()
  for(const p of issues){
    const btn=document.createElement('button'),text=document.createElement('b'),m=document.createElement('span')
    btn.className='finding';btn.style.setProperty('--state',critical(p)?error:warning)
    text.textContent=displayIssue(p);m.textContent=fmt(p.s,1)+' m'
    btn.append(text,m);list.append(btn)
    btn.onclick=()=>{stop();seek(p.s,p);tones.play(critical(p)?'fail':'mark');history.replaceState(null,'',link());map.reset()}
  }
  $('contents').textContent=fails?'GeoJSON, Messdaten und Bericht · GLB gesperrt':
    split?'2 GLB-Dateien, GeoJSON, Nahtmaße, drei Fahrprotokolle und Bericht':'3D-Modell als GLB, GeoJSON, Messdaten und Bericht'
  $('edit').disabled=item.base.length<5||item.whole.draft.points.length>5000
  $('run').disabled=false
}
function change(use,initial=false){
  stop()
  split=!!(use&&item.proposal)
  describe()
  const q=values().find(critical)??values()[0]
  seek(split?item.proposal.s:q?.s??0)
  if(!initial){tones.play(split?'pass':'select');history.replaceState(null,'',link());map.reset()}
}
function load(row,ref,variant=false,distance){
  stop()
  $('repairLink').hidden=!!ref||row.status!=='fail'
  $('repairLink').href='reparatur.html?way='+row.way
  item=inspectCase(net,row,ref,context)
  $('street').textContent=item.name
  $('street').classList.toggle('long',item.name.length>18)
  $('scope').textContent=ref?'Referenzstrecke':'Abschnitt '+row.way
  $('meta').textContent=fmt(item.base.length,1)+' m Länge   ·   6 m Breite'
  $('seek').max=item.base.length
  $('editor').href='werkstatt.html?'+item.params
  $('drive').href='fahren.html?'+item.params
  $('pilotLink').href='labor.html?tool=pilot&'+item.params
  document.title=item.name+' · WupperMap Prüfstand'
  map.load(item)
  change(variant,true)
  if(Number.isFinite(distance))seek(distance)
  document.querySelector('aside').scrollTop=0
  window.scrollTo(0,0)
}
function select(row,ref){
  load(row,ref)
  history.pushState(null,'',link())
  tones.play('select')
}
function restore(){
  const args=new URLSearchParams(location.search)
  const ref=args.get('ref')==='1'||!args.has('way')
  const row=(ref?report.references:report.rows).find(r=>r.way===Number(args.get('way')||477145551))
  const valid=!!row
  load(row||report.references[2],valid?ref:true,args.get('split')==='1',args.has('at')?Number(args.get('at')):NaN)
  if(!valid)notice('Abschnitt nicht gefunden. Bachstraße als Referenz geöffnet.')
}
function transfer(target){
  if(split){
    const k=at>item.proposal.s?1:0
    const part=item.proposal.parts[k].draft
    try{
      const piece=item.row.way+'-'+(k+1)
      sessionStorage.setItem('line/'+piece,JSON.stringify(geo({...part,name:part.name+' · Teil '+(k?'B':'A')})))
      location.href=target+'?way=-1&piece='+piece+'&at='+Math.max(0,at-(k?item.proposal.s:0)).toFixed(4)
    }catch{notice('Tab-Speicher gesperrt. Nutze das Prüfpaket.')}
  }else location.href=target+'?'+item.params+'&at='+at.toFixed(4)
}

$('help').onclick=()=>$('explain').showModal()
$('example').onclick=()=>{$('explain').close();if(report)select(report.references[2],true)}
$('sound').onclick=async()=>{
  const enabled=$('sound').getAttribute('aria-pressed')==='true'
  if(enabled)tones.disable()
  else if(!await tones.enable()){notice('Ton ist hier nicht verfügbar.');return}
  active($('sound'),!enabled)
  $('sound').setAttribute('aria-label',enabled?'Ton einschalten':'Ton ausschalten')
  if(!enabled)tones.play('select')
}
async function start(){
  const data=fetch('city/release.json.gz').then(async response=>{
    if(!response.ok)throw Error('Prüfliste fehlt')
    return unpackRelease(await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json())
  })
  ;[net,report]=await Promise.all([loadCity(true),data])
  context=surroundings(net)
  $('loading').hidden=true;$('lab').hidden=false
  map=diorama($('model'),$('overlay'),net,s=>{stop();seek(s);tones.play('select')})
  restore()
  new ResizeObserver(profile).observe($('chart'))
  $('total').textContent=fmt(report.summary.ways)
  $('list').disabled=false
  let suggestions
  $('list').onclick=$('locate').onclick=()=>{
    stop();tones.play('select')
    suggestions??=new Set(report.rows.filter(r=>r.status==='fail'&&r.issues.some(p=>p.code==='TURN')&&
      inspectCase(net,r,false,context).proposal).map(r=>r.way))
    openQueue($('queue'),report,net,select,suggestions)
  }
  if(new URLSearchParams(location.search).has('liste'))$('list').click()
  $('seek').oninput=e=>{stop();seek(Number(e.target.value))}
  $('seek').onchange=()=>history.replaceState(null,'',link())
  $('original').onclick=()=>change(false)
  $('split').onclick=()=>change(true)
  for(const [i,id] of ['partA','partB'].entries())$(id).onclick=()=>{
    stop();map.reset();seek((item.proposal.s+(i?item.base.length:0))/2)
    history.replaceState(null,'',link());tones.play('select')
  }
  $('try').onclick=()=>item.proposal?change(!split):play()
  $('play').onclick=play
  $('reset').onclick=map.reset
  $('in').onclick=()=>map.zoom(1.48)
  $('out').onclick=()=>map.zoom(1/1.48)
  $('angle').onclick=()=>{
    const b=$('angle'),flat=b.textContent==='2D'
    b.textContent=flat?'3D':'2D';active(b,flat);map.flat(flat)
    b.setAttribute('aria-label',flat?'Zur Schrägansicht wechseln':'Zur Draufsicht wechseln')
  }
  $('save').onclick=()=>{
    try{
      const blob=evidence(item,split,link()),a=document.createElement('a')
      a.href=URL.createObjectURL(blob)
      a.download='WupperMap-'+item.row.way+(split?'-geteilt':'')+'.zip'
      a.click();tones.play('select')
      setTimeout(()=>URL.revokeObjectURL(a.href),12000)
    }catch(e){notice(e.message)}
  }
  $('reportLink').onclick=()=>openIssue(link())
  $('share').onclick=async()=>{
    try{await navigator.clipboard.writeText(link());notice('Link mit Messposition kopiert.')}
    catch{history.replaceState(null,'',link());notice('Der aktuelle Link steht in der Adresszeile.')}
  }
  $('edit').onclick=()=>transfer('werkstatt.html')
  $('run').onclick=()=>transfer('fahren.html')
  window.addEventListener('popstate',restore)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})
  window.addEventListener('pagehide',()=>{stop();tones.disable();active($('sound'),false);$('sound').setAttribute('aria-label','Ton einschalten')})
}
start().catch(e=>{
  $('lab').hidden=true;$('loading').hidden=false
  $('loading').textContent='Prüfstand konnte nicht geladen werden. '
  const retry=document.createElement('button')
  retry.textContent='Erneut versuchen';retry.onclick=()=>location.reload()
  $('loading').append(retry);console.error(e)
})
