import {importLine,importedChecks} from './import.mjs'
import {loadCity,road,major,clean,xy,resolve,length} from './network.mjs'
const $=id=>document.getElementById(id)
const c=$('atlas'),ctx=c.getContext('2d'),query=$('query'),list=$('list')
const places=[['Elberfeld',10767,11923],['Barmen',14439,13612],['Vohwinkel',5042,9289],
  ['Cronenberg',9367,6284],['Ronsdorf',14316,8608],['Beyenburg',21352,10777],
  ['Langerfeld',18077,13969],['Uellendahl',11267,15137],['Sonnborn',7099,10459],['Oberbarmen',15979,13797]]
const fmt=n=>n.toLocaleString('de-DE')
try{
  const [net,report,tracks]=await Promise.all([loadCity(),fetch('city/report.json').then(r=>r.json()),fetch('city/tracks.json').then(r=>r.json())])
  init(net,report,tracks)
}catch(e){console.error(e);$('summary').textContent='Fehler beim Laden. Bitte Seite neu laden.'}

function init(net,report,tracks){
  const paths=Array.from({length:8},()=>new Path2D())
  function trace(p,a){
    p.moveTo(a[0],a[1])
    for(let i=2;i<a.length;i+=2)p.lineTo(a[i],a[i+1])
  }
  for(const [i,key] of ['parks','water','rail','river','outline'].entries())
    for(const a of net[key])trace(paths[i],a)
  const ways=net.roads.filter(road),byName=new Map()
  for(const w of net.roads){
    trace(paths[major(w)?7:road(w)?6:5],w[4].flatMap(i=>xy(net,i)))
    if(!road(w)||!w[0])continue
    const prior=byName.get(w[0])
    if(!prior||length(net,w[4])>length(net,prior[4]))byName.set(w[0],w)
  }
  const names=[...byName].sort((a,b)=>a[0].localeCompare(b[0],'de'))
  const byId=new Map(ways.map(w=>[w[2],w]))
  function station(row){
    const w=byId.get(row.way),a=w[4]
    let remaining=row.s
    for(let i=1;i<a.length;i++){
      const [x,y]=xy(net,a[i-1]),[u,v]=xy(net,a[i])
      const d=Math.hypot(u-x,v-y)
      if(d&&d>=remaining)return {row,w,x:x+(u-x)*remaining/d,y:y+(v-y)*remaining/d}
      remaining-=d
    }
    const [x,y]=xy(net,a.at(-1))
    return {row,w,x,y}
  }
  const sets={height:tracks.flags.map(station),bend:tracks.folds.map(station),none:[]}
  let layer='height'
  function switchLayer(name){
    layer=name
    for(const button of document.querySelectorAll('#layers button'))
      button.setAttribute('aria-pressed',String(button.dataset.layer===layer))
    queue()
  }
  for(const button of document.querySelectorAll('#layers button'))button.onclick=()=>switchLayer(button.dataset.layer)
  function showSpots(){
    const groups=[]
    if(!from&&!active)for(const loc of sets[layer]){
      const [u,v]=screen(loc.x,loc.y)
      if(u<0||u>W||v<0||v>H)continue
      const nearby=groups.find(g=>Math.hypot(g.u-u,g.v-v)<35)
      if(nearby)nearby.items.push(loc)
      else groups.push({u,v,items:[loc]})
    }
    const host=$('spots')
    while(host.children.length>groups.length)host.lastChild.remove()
    groups.forEach(({u,v,items},i)=>{
      const {row,w}=items[0],many=items.length>1
      const b=host.children[i]||host.appendChild(document.createElement('button'))
      b.style.left=u+'px';b.style.top=v+'px';b.className=layer
      b.textContent=many?items.length:'!'
      b.title=many?items.length+' Prüfstellen vergrößern':(row.name||'OSM '+row.way)+' · '+fmt(Math.round(row.s))+' m'
      b.setAttribute('aria-label',b.title)
      b.onclick=()=>{
        if(many&&z<4){
          x=items.reduce((s,p)=>s+p.x,0)/items.length;y=items.reduce((s,p)=>s+p.y,0)/items.length
          z=Math.min(4,z*3.3);queue();return
        }
        if(many){
          list.replaceChildren(...items.map(({row,w})=>{
            const item=document.createElement('button')
            item.textContent=(row.name||'OSM '+row.way)+' · '+fmt(Math.round(row.s))+' m'
            item.onclick=()=>choose(w,row)
            return item
          }))
          list.hidden=false
        }else choose(w,row)
      }
    })
    $('layers').hidden=!!from||!!active
  }
  let x,y,z,W,H,active,from,highlight,ids,queued=false
  const screen=(a,b)=>[W/2+(a-x)*z,H*.46-(b-y)*z]
  const fit=()=>Math.min((W-38)/21200,(H-230)/16700)
  function draw(){
    queued=false
    const d=Math.min(2,devicePixelRatio||1)
    ctx.setTransform(d,0,0,d,0,0)
    ctx.clearRect(0,0,W,H)
    ctx.save()
    ctx.translate(...screen(0,0));ctx.scale(z,-z)
    ctx.lineJoin=ctx.lineCap='round'
    const stroke=(p,color,width)=>{ctx.lineWidth=width/z;ctx.strokeStyle=color;ctx.stroke(p)}
    ctx.fillStyle='#153739';ctx.fill(paths[0])
    ctx.fillStyle='#175a76';ctx.fill(paths[1])
    stroke(paths[2],'#445064',.8)
    if(z>.11)stroke(paths[5],'#465268',.6)
    stroke(paths[6],'#48607a',Math.max(.7,4*z))
    stroke(paths[7],'#101f31',Math.max(2.6,10*z))
    stroke(paths[7],'#92a7bc',Math.max(1.15,7*z))
    stroke(paths[3],'#4db4d8',Math.max(2.2,12*z))
    ctx.setLineDash([6/z,6/z]);stroke(paths[4],'#a0c4dd91',1);ctx.setLineDash([])
    if(highlight){
      stroke(highlight,'#552b1c',8)
      ctx.shadowColor='#ff913a';ctx.shadowBlur=15
      stroke(highlight,'#ff9341',5.5);ctx.shadowBlur=0
      stroke(highlight,'#ffe0a6',2)
    }
    ctx.restore()
    ctx.textAlign='center';ctx.textBaseline='middle'
    ctx.lineWidth=4;ctx.strokeStyle='#091624'
    const boxes=[]
    function label(name,X,Y,size,color){
      const [a,b]=screen(X,Y)
      if(a<0||b<(W<851?128:85)||a>W||b>H-25)return
      ctx.font='600 '+size+'px "Segoe UI",sans-serif'
      const l=ctx.measureText(name).width/2+6
      if(a<l||a>W-l||boxes.some(([px,py,r])=>Math.abs(a-px)<r+l+9&&Math.abs(b-py)<size+16))return
      boxes.push([a,b,l]);ctx.fillStyle=color
      ctx.strokeText(name,a,b);ctx.fillText(name,a,b)
    }
    for(const [i,p] of places.entries())label(...p,i<2?W<600?14:19:W<600?11:14,i<2?'white':'#d0deec')
    if(z>.17)for(const [name,w] of names){
      const a=w[4]
      label(name,...xy(net,a[Math.floor(a.length/2)]),12,'#cad7e4')
    }
    if(ids?.length)for(const i of [ids[0],ids.at(-1)]){
      ctx.beginPath();ctx.arc(...screen(...xy(net,i)),6,0,Math.PI*2)
      ctx.fillStyle='#ffd598';ctx.stroke();ctx.fill()
    }
    const bar=[5000,2000,1000,500,200,100,50,20,10].find(v=>v*z<Math.min(110,W*.21))||10
    $('scale').style.width=bar*z+'px';$('scale').textContent=bar>=1000?bar/1000+' km':bar+' m'
    showSpots()
  }
  function queue(){if(!queued){queued=true;requestAnimationFrame(draw)}}
  // Fit the whole line either above or beside the action panel, including
  // on phones where the four actions take two rows or the viewport rotates.
  function frameSelection(){
    const points=ids.map(i=>xy(net,i))
    const xs=points.map(p=>p[0]),ys=points.map(p=>p[1])
    const loX=Math.min(...xs),hiX=Math.max(...xs),loY=Math.min(...ys),hiY=Math.max(...ys)
    const panel=$('choice'),finder=query.closest('.finder')
    const top=finder.offsetTop+finder.offsetHeight,right=$('fit').parentElement.offsetLeft
    const scale=(w,h)=>Math.min((w-32)/Math.max(1,hiX-loX),(h-32)/Math.max(1,hiY-loY))
    const side=panel.offsetLeft+panel.offsetWidth
    const beside=scale(right-side,H-36-top)>scale(right,panel.offsetTop-top)
    const left=beside?side:0,bottom=beside?H-36:panel.offsetTop
    z=Math.max(fit(),Math.min(2,scale(right-left,bottom-top)))
    x=(loX+hiX)/2+(W/2-(left+right)/2)/z
    y=(loY+hiY)/2+((top+bottom)/2-H*.46)/z
  }
  function resize(){
    W=c.clientWidth;H=c.clientHeight
    const d=Math.min(2,devicePixelRatio||1)
    c.width=W*d;c.height=H*d
    if(!z)reset()
    if(highlight)frameSelection()
    queue()
  }
  $('import').onclick=()=>$('files').showModal()
  $('file').onchange=async e=>{
    const f=e.target.files[0]
    if(!f)return
    try{
      if(f.size>4000000)throw Error('Datei ist größer als 4 MB.')
      const json=JSON.parse(await f.text())
      if(Array.isArray(json))$('verdict').textContent=importedChecks(json)
      else{
        importLine(net,json)
        sessionStorage.setItem('line',JSON.stringify(json))
        location.href='./?way=-1'
      }
    }catch(error){$('verdict').textContent='Prüfung abgebrochen · '+error.message}
    e.target.value=''
  }
  function reset(){
    x=11800;y=10200;z=fit()
    active=from=highlight=ids=null;query.value='';list.hidden=true
    $('street').textContent='Wuppertal';$('kind').textContent='Stadtkarte · '+fmt(names.length)+' Straßennamen'
    $('summary').textContent='Straße suchen oder direkt auf der Karte antippen.'
    $('actions').hidden=$('radcheck').hidden=true
    $('build').href='werkstatt.html'
    $('build').querySelector('span').textContent='Straßenwerkstatt öffnen'
    history.replaceState(null,'','atlas.html')
    queue()
  }
  function choose(w,issue=null,single=false){
    active=w
    const params=new URLSearchParams({way:w[2]})
    if(issue||single)params.set('segment','1')
    if(from)params.set('from',from[2])
    const line=resolve(net,params)
    ids=line.ids
    const d=length(net,ids)
    const distance=d<4?'unter 4 m':d<1000?Math.round(d)+' m':fmt(Math.round(d/10)/100)+' km'
    $('street').textContent=line.title
    $('kind').textContent=from?'Teststrecke · ohne Verkehrsregeln':'Wuppertal · Straßenabschnitt'
    $('summary').textContent=d?distance+' · '+(from?'Über gemeinsame Knoten verbunden':'OSM '+w[2]+(w[3]&3?' · Brücke / Tunnel':'')):'Keine Verbindung. Anderes Ziel wählen.'
    $('actions').hidden=false
    $('start').textContent=from?'Neuer Start':'Als Start'
    $('open').hidden=!d;$('open').href='./?'+params
    $('drive').hidden=!d;$('drive').href='fahren.html?'+params
    $('free').hidden=!d
    $('free').href='freifahrt.html?'+new URLSearchParams(from?{from:from[2],way:w[2]}:{way:w[2]})
    // A named street may include several OSM ways. Radcheck tests one way.
    $('radcheck').hidden=!!from||ids.length!==w[4].length||d<4
    if(!$('radcheck').hidden)$('radcheck').href='radcheck.html?way='+w[2]
    $('build').href=d?'werkstatt.html?'+params:'werkstatt.html'
    $('build').querySelector('span').textContent=d?'Strecke bearbeiten':'Straßenwerkstatt öffnen'
    if(issue){
      params.set('at',issue.s)
      if(issue.lane)params.set('lane',issue.lane)
      $('build').href='werkstatt.html?'+params+'&lab=1'
      $('build').querySelector('span').textContent='Im Kurvenlabor vergleichen'
      $('kind').textContent='Modellprüfung · '+fmt(Math.round(issue.s*10)/10)+' m'
      $('summary').textContent=issue.lane?lanes[issue.lane]+' · '+fmt(Math.round(issue.delta*1000)/10)+' cm Höhenabweichung':'Mindestens ein Dreieck der Fahrbahn kippt um.'
    }
    highlight=null
    list.hidden=true;query.value='';query.blur()
    if(d){
      highlight=new Path2D()
      trace(highlight,ids.flatMap(i=>xy(net,i)))
      frameSelection()
      history.replaceState(null,'','atlas.html?'+params)
    }
    queue()
  }
  function search(){
    const term=clean(query.value)
    list.replaceChildren();list.hidden=false
    function add(name,hint,fn){
      const b=document.createElement('button'),small=document.createElement('small')
      b.textContent=name;small.textContent=hint;b.append(small)
      b.onclick=fn;list.append(b)
    }
    for(const [name,a,b] of places)if(clean(name).includes(term))add(name,'Stadtteil',()=>{
      list.hidden=true;query.blur();query.value='';x=a;y=b;z=.27;queue()
    })
    if(term){
      const items=names.filter(([name])=>clean(name).includes(term)).sort((a,b)=>clean(a[0]).indexOf(term)-clean(b[0]).indexOf(term))
      for(const [name,w] of items.slice(0,20))add(name,'Straße',()=>choose(w))
      if(!list.children.length)add('Keine Fahrstraße gefunden','Zurück',()=>{list.hidden=true;query.value=''})
    }
  }
  query.disabled=false;query.oninput=query.onfocus=search
  query.onkeydown=e=>{
    if(e.key==='Enter')list.firstChild?.click()
    if(e.key==='Escape'){query.blur();list.hidden=true}
  }
  document.addEventListener('pointerdown',e=>{if(!e.target.closest('.finder'))list.hidden=true})
  $('start').onclick=()=>{
    from=active;highlight=null;ids=null
    $('kind').textContent='Start festgelegt';$('street').textContent=from[0]||'OSM '+from[2]
    $('summary').textContent='Jetzt eine zweite Straße als Ziel wählen.'
    $('build').href='werkstatt.html?way='+from[2]
    $('build').querySelector('span').textContent='Startstraße bearbeiten'
    $('actions').hidden=$('radcheck').hidden=true;x=11800;y=10200;z=fit();queue()
  }
  function zoom(k,a=W/2,b=H*.46){
    const old=z
    z=Math.min(4,Math.max(fit(),z*k))
    x+=(a-W/2)*(1/old-1/z);y-=(b-H*.46)*(1/old-1/z);queue()
  }
  $('up').onclick=()=>zoom(1.7);$('down').onclick=()=>zoom(1/1.7);$('fit').onclick=reset
  c.onwheel=e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.0018),e.offsetX,e.offsetY)}
  c.onkeydown=e=>{
    if(!e.key.startsWith('Arrow'))return
    e.preventDefault();x+=((e.key==='ArrowRight')-(e.key==='ArrowLeft'))*60/z
    y+=((e.key==='ArrowUp')-(e.key==='ArrowDown'))*60/z;queue()
  }
  const fingers=new Map()
  let moved=false,origin
  const span=()=>{const [a,b]=fingers.values();return Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1]))}
  c.onpointerdown=e=>{
    if(fingers.size>1)return
    c.setPointerCapture(e.pointerId);origin=[e.offsetX,e.offsetY]
    fingers.set(e.pointerId,origin);moved=fingers.size===2
  }
  c.onpointermove=e=>{
    const p=fingers.get(e.pointerId)
    if(!p)return
    const a=e.offsetX,b=e.offsetY
    if(!moved&&Math.hypot(a-origin[0],b-origin[1])<5)return
    moved=true
    const before=fingers.size===2?span():0
    fingers.set(e.pointerId,[a,b])
    if(before)return zoom(span()/before,a,b)
    x=Math.max(0,Math.min(24000,x-(a-p[0])/z));y=Math.max(0,Math.min(20000,y+(b-p[1])/z));queue()
  }
  c.onlostpointercapture=c.onpointercancel=e=>fingers.delete(e.pointerId)
  c.onpointerup=e=>{
    if(!fingers.delete(e.pointerId)||moved)return
    const a=x+(e.offsetX-W/2)/z,b=y-(e.offsetY-H*.46)/z
    let best=16/z,selected
    for(const w of ways){
      const ids=w[4]
      for(let j=1;j<ids.length;j++){
        const [u,v]=xy(net,ids[j-1]),[r,s]=xy(net,ids[j]),dx=r-u,dy=s-v
        const t=Math.max(0,Math.min(1,((a-u)*dx+(b-v)*dy)/(dx*dx+dy*dy||1)))
        const d=Math.hypot(a-u-t*dx,b-v-t*dy)
        if(d<best){best=d;selected=w}
      }
    }
    if(selected)choose(selected)
    else zoom(1.8,e.offsetX,e.offsetY)
  }
  $('flag').textContent=fmt(tracks.flags.length)+' Prüfstelle'+(tracks.flags.length===1?'':'n')
  $('flag').onclick=()=>$('stats').showModal()
  $('numbers').textContent=fmt(tracks.ways)+' Abschnitte · '+fmt(Math.round(report.metres/1000))+' km · '+fmt(tracks.probes)+' Messungen. Auf '+fmt(tracks.counts.CLEARANCE||0)+' Abschnitten weicht die gemessene Höhe um mehr als 35 cm ab.'
  $('middle').textContent=fmt(report.probes)+' Messungen · '+fmt(report.flags.length)+(report.flags.length===1?' auffälliger Abschnitt. ':' auffällige Abschnitte. ')+fmt(report.structures)+' Abschnitte sind als Brücke oder Tunnel markiert.'
  const lanes={left:'Links',center:'Mitte',right:'Rechts'}
  function reviewLink(row){
    const a=document.createElement('a'),title=document.createElement('b'),info=document.createElement('small')
    a.href='werkstatt.html?'+new URLSearchParams({way:row.way,segment:1,at:row.s,lane:row.lane||''})
    title.textContent=row.name||'OSM '+row.way
    info.textContent=fmt(Math.round(row.s*10)/10)+' m'
    if(row.lane)info.textContent+=' · '+lanes[row.lane]+' · '+(row.delta===null?'kein Boden':fmt(Math.round(row.delta*1000)/10)+' cm')
    a.append(title,info)
    return a
  }
  $('review').replaceChildren(...tracks.flags.map(reviewLink))
  $('foldTitle').textContent=fmt(tracks.folds.length)+' Abschnitte mit umgekippten Dreiecken'
  function filterFolds(){
    const key=clean($('foldSearch').value)
    const rows=tracks.folds.filter(row=>clean(row.name+' '+row.way).includes(key))
    $('foldList').replaceChildren(...rows.map(reviewLink))
    if(!rows.length)$('foldList').textContent='Kein Treffer'
  }
  $('foldSearch').oninput=filterFolds
  filterFolds()
  for(const issue of report.flags){
    const b=document.createElement('button')
    b.textContent='OSM '+issue.way+' · '+issue.code+' bei '+issue.s+' m'
    b.onclick=()=>{$('stats').close();from=null;choose(ways.find(w=>w[2]===issue.way))}
    $('issues').append(b)
  }
  const params=new URLSearchParams(location.search)
  resize();new ResizeObserver(resize).observe(c)
  from=ways.find(w=>w[2]===Number(params.get('from')))
  const w=ways.find(w=>w[2]===Number(params.get('way')))
  if(params.get('layer')==='bend'||params.get('layer')==='none')switchLayer(params.get('layer'))
  if(w){
    const single=params.get('segment')==='1'
    const issue=single&&params.has('at')?[...tracks.flags,...tracks.folds].find(p=>p.way===w[2]&&p.s===Number(params.get('at'))):null
    choose(w,issue,single)
  }
  if(params.has('review'))$('flag').click()
}
