import {deckWays,deckSite,deckModel,deckLine,deckAnalysis,deckDefaults,deckDefault} from './deck.mjs'
import {elevation} from './network.mjs'
import {borders} from './surface.mjs'
import {roadGLB} from './road-glb.mjs'

const fmt=(n,d=1)=>n.toLocaleString('de-DE',{maximumFractionDigits:d})
const m=n=>fmt(n)+' m'
const gap=n=>n===null?'Ebene offen':m(Math.abs(n))+(n<0?' Überlappung':' frei')
const cap=(x,a,b)=>Math.max(a,Math.min(x,b))
const mint='#63edce',orange='#ffaf58',red='#ff796b'
const kindLabel=k=>k==='bridge'?'Brücke':'Tunnel'
const controls=[
  ['lift','shift','Fahrbahn versetzen',-25,25,.1],
  ['ramp','ramp','Rampenlänge je Ende',0,160,1],
  ['target','target','Gewünschte lichte Höhe',2,8,.1],
  ['slab','slab','Baustärke',.2,3,.1],
  ['width','width','Fahrbahnbreite',3,14,.1]
]

function draw(canvas,net,site,model,angle,section,selected){
  const w=canvas.clientWidth,h=canvas.clientHeight,ratio=Math.min(devicePixelRatio||1,2)
  if(!w||!h)return
  canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio)
  const g=canvas.getContext('2d')
  g.scale(ratio,ratio)
  const {rows,route,cuts,settings}=model
  const {target,slab,width}=settings
  const bridge=site.kind==='bridge',span=site.span
  const cut=cuts[selected]??model.critical
  const anchor=cut?.s??span*.5
  const length=route.at(-1)[3]
  const band=cap(length*.157,10,110)
  const lo=Math.min(...rows.flatMap(p=>[p[2],p[4]]))-3
  const hi=Math.max(...rows.flatMap(p=>[p[2]+(bridge?1:target+slab),p[4]]))+2
  const exaggeration=cap(.38*length/(hi-lo),1,3)
  const center=site.raw[0],end=site.raw.at(-1)
  const yaw=Math.atan2(end[1]-center[1],end[0]-center[0])
  const a=Math.cos(yaw+angle),b=Math.sin(yaw+angle)
  const tilt=.54,side=Math.sin(tilt),up=Math.cos(tilt)
  const ground=(x,y)=>elevation(net.ground,cap(x,10,23989),cap(y,10,19989))
  const raw=([x,y,z,s])=>{
    if(section)return [s,-(z-lo)*exaggeration]
    const dx=x-center[0],dy=y-center[1]
    return [dx*a+dy*b,-(-dx*b+dy*a)*side-(z-lo)*up*exaggeration]
  }
  const axes=rows.map((p,i)=>{
    const l=rows[Math.max(i-1,0)],r=rows[Math.min(i+1,rows.length-1)]
    const t=Math.atan2(r[1]-l[1],r[0]-l[0])
    return [-Math.sin(t),Math.cos(t)]
  })
  const at=(i,t,z)=>{
    const p=rows[i],x=p[0]+t*axes[i][0],y=p[1]+t*axes[i][1]
    return [x,y,z??ground(x,y),p[3]]
  }
  const cols=section?1:13
  const floor=rows.map((p,i)=>Array.from({length:cols},(_,k)=>at(i,k*band/12)))
  const pts=rows.flatMap((p,i)=>[...floor[i],at(i,0,lo-3),at(i,0,p[2]+(bridge?1:target+slab))]).map(raw)
  const xx=pts.map(p=>p[0]),yy=pts.map(p=>p[1])
  const minX=Math.min(...xx),maxX=Math.max(...xx),minY=Math.min(...yy),maxY=Math.max(...yy)
  const pad=w<500?15:42,top=w<500?52:80,base=h-(w<500?60:75)
  const scale=Math.min((w-2*pad)/(maxX-minX||1),(base-top)/(maxY-minY||1))
  const point=p=>{
    const [x,y]=raw(p)
    return [w/2+(x-(minX+maxX)/2)*scale,(top+base)/2+(y-(minY+maxY)/2)*scale]
  }
  function path(ps,fill,stroke,lw=1){
    g.beginPath()
    for(const p of ps)g.lineTo(...point(p))
    if(fill){g.closePath();g.fillStyle=fill;g.fill()}
    if(stroke){g.strokeStyle=stroke;g.lineWidth=lw;g.stroke()}
  }
  const bg=g.createRadialGradient(w*.57,h*.45,1,w*.52,h*.5,Math.max(w,h)*.7)
  bg.addColorStop(0,'#183748');bg.addColorStop(1,'#07101b')
  g.fillStyle=bg;g.fillRect(0,0,w,h)
  g.fillStyle='#98c3ce20'
  for(let i=8;i<w;i+=21)for(let j=12;j<h;j+=21)g.fillRect(i,j,1.15,1.15)
  g.lineJoin='round';g.lineCap='round'
  const stride=Math.max(1,Math.floor(rows.length/160))
  for(let i=stride;i<rows.length+stride;i+=stride){
    const l=i-stride,r=Math.min(rows.length-1,i)
    if(l===r)break
    for(let k=cols-1;k>0;k--){
      const A=floor[l][k],B=floor[r][k],C=floor[r][k-1],D=floor[l][k-1]
      const slope=(A[2]-D[2])/(band/12)
      const tone=cap(20+14*slope+8*(A[2]-lo)/(hi-lo),14,36)
      path([A,B,C,D],'hsl(184 36% '+tone+'%)','#89d1c32d',.56)
    }
  }
  const front=rows.map(([x,y,,s,z])=>[x,y,z,s])
  const groundFill=g.createLinearGradient(0,top,0,base)
  groundFill.addColorStop(0,'#37616e');groundFill.addColorStop(1,'#0b1c2a')
  path([...front,...rows.slice().reverse().map(([x,y,,s])=>[x,y,lo-3,s])],groundFill,'#75aeb951')
  for(let i=0;i<rows.length;i+=Math.max(1,Math.ceil(rows.length/90))){
    path([at(i,0,lo-3),front[i]],null,'#81c2bf25',.8)
  }
  path(front,null,'#95c9bf',1.45)
  if(section){
    // Axes use the very same height scale as the geometry, even in an
    // exaggerated profile. Labels refer to model NHN, never surveyed levels.
    const increment=[1,2,5,10,20,50,100].find(d=>d*exaggeration*scale>=35)??100
    const ticks=Math.ceil(lo/increment)*increment
    g.font='600 10px Manrope, sans-serif';g.textAlign='left'
    for(let z=ticks;z<=hi;z+=increment){
      const y=point([0,0,z,0])[1]
      g.fillStyle='#cee8ee';g.fillText(fmt(z,0)+' m',10,y+3)
      g.strokeStyle='#c1e0f638';g.lineWidth=.8
      g.beginPath();g.moveTo(50,y);g.lineTo(w-12,y);g.stroke()
    }
  }
  if(!section)for(const cut of cuts){
    let previous=null
    for(let j=1;j<cut.line.length;j++){
      const p=cut.line[j-1],q=cut.line[j],n=Math.max(1,Math.ceil(Math.hypot(p[0]-q[0],p[1]-q[1])/3))
      for(let k=0;k<=n;k++){
        const x=p[0]+(q[0]-p[0])*k/n,y=p[1]+(q[1]-p[1])*k/n
        const dx=x-cut.x,dy=y-cut.y
        if(Math.hypot(dx,dy)>band*.96||-Math.sin(yaw)*dx+Math.cos(yaw)*dy<-1){previous=null;continue}
        const q3=[x,y,ground(x,y)]
        if(previous){
          path([previous,q3],null,'#1b2431',cap(scale*6,4,22))
          path([previous,q3],null,cut.kind==='ground'?orange:'#8d9eb7',cap(scale*1.6,1.8,5))
        }
        previous=q3
      }
    }
  }
  const edges=borders(route,width)
  const lane=(i,offset,dz=0)=>{
    const p=rows[i],e=edges[i],j=offset<0?1:0
    return [p[0]+(e[j][0]-p[0])*Math.abs(offset),p[1]+(e[j][1]-p[1])*Math.abs(offset),p[2]+dz,p[3]]
  }
  const strip=(l,r,s,z,t,h,fill,stroke)=>path([lane(l,s,z),lane(r,s,z),lane(r,t,h),lane(l,t,h)],fill,stroke,.55)
  const body=(p)=>p[3]>=0&&p[3]<=span
  if(bridge){
    let next=27
    for(let i=1;i<rows.length;i++){
      const p=rows[i]
      if(p[3]<next||span-p[3]<20)continue
      if(p[2]-p[4]>slab+1.5&&cuts.every(c=>Math.abs(p[3]-c.s)>10)){
        const column=[lane(i,.18,p[4]-p[2]),lane(i,.18,-slab)]
        path(column,null,'#152633',cap(scale*2.7,3,14))
        path(column,null,'#6795a5',cap(scale*1.6,1,7))
        path([lane(i,-.8,-slab),lane(i,.8,-slab)],null,'#86aeb7',cap(scale*1.2,1.2,5))
        next=p[3]+35
      }
    }
  }
  for(let i=1;i<rows.length;i++){
    const l=i-1,inSpan=body(rows[i])&&body(rows[l])
    if(inSpan&&!bridge){
      strip(l,i,1,0,1,target,'#071422')
      strip(l,i,1,target,-1,target,'#296676')
      strip(l,i,-1,target,-1,target+slab,'#4a8f97')
      path([lane(l,-1,target+slab),lane(i,-1,target+slab)],null,'#93b7c8',1.5)
      if(i%3===0)path([lane(i,1,0),lane(i,1,target),lane(i,-1,target)],null,'#75dccc80',1.6)
    }
    strip(l,i,-1,0,-1,-slab,'#397a82','#41868b')
    if(!section){
      strip(l,i,1,0,-1,0,'#203946','#203946')
      path([lane(l,1),lane(i,1)],null,'#c8fff3',1)
      if(i%2)path([lane(l,0),lane(i,0)],null,'#e6f4f8',1.15)
    }
  }
  g.shadowColor=mint;g.shadowBlur=8
  path(rows.map((p,i)=>lane(i,-1)),null,'#69b1c2',section?2.3:1.55)
  path(rows.map((p,i)=>lane(i,-1)).filter((p,i)=>body(rows[i])),null,mint,section?3:2.4)
  g.shadowBlur=0
  for(const s of [0,span]){
    const i=rows.findIndex(p=>p[3]===s)
    if(i===-1)continue
    const foot=lane(i,-1),head=lane(i,-1,bridge?0:target)
    if(!section)path([foot,head,lane(i,1,bridge?0:target),lane(i,1)],null,'#dcfff3',2.2)
    const [x,y]=point(foot)
    g.beginPath();g.arc(x,y,3.8,0,Math.PI*2);g.fillStyle='#092a34';g.fill();g.strokeStyle=mint;g.lineWidth=1.5;g.stroke()
  }
  for(const [index,c] of cuts.entries()){
    if(c===cut)continue
    const rgb=c.status==='conflict'?red:orange
    const u=[c.x,c.y,c.ground,c.s]
    const [x,y]=point(u)
    g.beginPath();g.arc(x,y,3.8,0,Math.PI*2);g.fillStyle=rgb;g.fill()
    path([u,[c.x,c.y,c.deck,c.s]],null,rgb+'96',1.5)
  }
  let j=0
  for(let i=1;i<rows.length;i++)if(Math.abs(rows[i][3]-anchor)<Math.abs(rows[j][3]-anchor))j=i
  const [x,y,z,s,dgm]=rows[j]
  const issue=cut?.status==='conflict',ink=issue?red:cut?orange:mint
  const u=cut?[cut.x,cut.y,cut.ground,cut.s]:[x,y,dgm,s]
  const v=cut?[cut.x,cut.y,cut.deck,cut.s]:[x,y,z,s]
  const [px,py]=point(v),[,gy]=point(u)
  g.setLineDash([4,3]);path([u,v],null,ink,1.7);g.setLineDash([])
  for(const p of [u,v]){g.beginPath();g.arc(...point(p),4.6,0,Math.PI*2);g.fillStyle=ink;g.fill();g.strokeStyle='#091825';g.lineWidth=1.5;g.stroke()}
  const text=cut?gap(cut.available):'Δ Gelände '+m(z-dgm)
  g.font='700 13px Manrope, sans-serif'
  const tw=g.measureText(text).width+24,tx=cap(px-tw*.5,8,w-8-tw),ty=cap(Math.min(py,gy)-46,48,base-35)
  g.strokeStyle=ink;g.beginPath();g.moveTo(px,Math.min(py,gy)-6);g.lineTo(tx+tw*.5,ty+30);g.stroke()
  g.beginPath();g.roundRect(tx,ty,tw,30,7);g.fillStyle='#071420';g.fill();g.strokeStyle=ink+'99';g.stroke()
  g.fillStyle=ink;g.textAlign='center';g.fillText(text,tx+tw*.5,ty+20)
  g.textAlign='left';g.font='600 11px Manrope, sans-serif';g.fillStyle='#a8bed0'
  g.fillText('Höhen × '+fmt(exaggeration)+'   ·   '+m(length)+' mit Rampen',16,h-49)
}

function save(name,data){
  const binary=data instanceof Uint8Array
  const blob=new Blob([binary?data:JSON.stringify(data,null,2)],{type:binary?'model/gltf-binary':'application/json'})
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob);a.download='wuppermap-'+name;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}

export function mountDeck(root,{net,params,notify,sound}){
  const ways=deckWays(net)
  let current=ways.find(w=>w.id===Number(params.get('way')))??ways.find(w=>w.id===deckDefault)??ways[0]
  if(!current)throw Error('Keine Bauwerke im Kartenausschnitt.')
  if(params.has('way')&&current.id!==Number(params.get('way')))notify('Keine OSM-Brücke und kein Tunnel an diesem Weg. Beispiel geladen.')
  root.innerHTML=`<div class="deck">
    <div class="dk-drawing">
      <canvas id="deck-canvas" aria-label="Bauwerk mit Umgebung und Gelände im Schnitt"></canvas>
      <div class="dk-bar"><strong id="deck-title"></strong><button id="deck-view">Längsschnitt</button></div>
      <div class="dk-legend"><span>Fahrbahn</span><span>Querweg</span><span>Gelände</span></div>
      <div class="dk-turn"><label for="deck-angle">Ansicht drehen</label><input id="deck-angle" type="range" min="-60" max="60" value="-25" step="1"></div>
    </div>
    <aside class="dk-panel">
      <div class="dk-heading"><h2>Bauwerke</h2><button id="deck-reset">Zurücksetzen</button></div>
      <div class="dk-pick">
        <select id="deck-kind" aria-label="Bauart"><option value="bridge">Brücken</option><option value="tunnel">Tunnel</option></select>
        <select id="deck-way" aria-label="Bauwerk"></select>
      </div>
      <p class="dk-sub" id="deck-note"></p>
      <div class="dk-figures">
        <div><small>Lichte Höhe*</small><strong id="deck-gap"></strong></div>
        <div><small>Max. Neigung</small><strong id="deck-grade"></strong></div>
      </div>
      <div id="deck-status" role="status"></div>
      <select id="deck-cross" aria-label="Querung hervorheben"></select>
      <button id="deck-apply">Auf Zielhöhe anpassen</button>
      <div class="dk-sliders">${controls.map(([id,,name,min,max,step])=>
        '<label for="deck-'+id+'">'+name+'<output id="dk-'+id+'"></output><input type="range" id="deck-'+id+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>').join('')}</div>
      <p class="dk-sub" id="deck-ramps"></p>
      <div class="dk-actions">
        <button id="deck-edit">In Werkstatt öffnen</button>
        <button id="deck-glb">Fahrbahn · GLB</button><button id="deck-plan">Prüfplan · JSON</button>
        <button id="deck-geo">GeoJSON</button><button id="deck-scan">Modell prüfen</button>
      </div>
      <p id="deck-check" role="status"></p>
      <details class="dk-info"><summary>Modellannahmen und Grenzen</summary>
        <p>Die OSM-Markierung bestimmt die Bauart. Das Höhenraster von Geobasis NRW liefert Gelände in 20-m-Abständen. Vermessene Deck- oder Tunnelhöhen fehlen.</p>
        <p>Die Fahrbahn verbindet die Geländehöhen an den Enden geradlinig im Höhenprofil. Der Regler verschiebt sie in Metern. Kubische Rampen folgen eindeutig anschließenden OSM-Wegen derselben Art und desselben Namens. Sie enden auf dem Gelände.</p>
        <p>* Verfügbare Höhe an Kreuzungen der Straßenachsen, nach Abzug der Baustärke. Querwege ohne Bauwerksmarkierung liegen im Modell auf dem Gelände. Andere Bauwerke bleiben offen. Die Tunnelhülle zeigt den Zielwert. Portale, Stützen und Lagen im Gelände sind schematisch.</p>
        <p>GLB und Werkstatt übernehmen die Fahrbahn samt Rampen. Der Prüfplan enthält die Annahmen und Querungen. Testwerte gelten nur im Modell. Keine Bau- oder Navigationsdaten.</p>
        <a id="deck-osm" target="_blank" rel="noopener">Originalweg bei OpenStreetMap</a>
      </details>
    </aside>
  </div>`
  const host=root.firstElementChild
  const $=name=>host.querySelector('#deck-'+name)
  let site,model,section=false,picked=-1,frame=0
  const paint=()=>{
    cancelAnimationFrame(frame)
    frame=requestAnimationFrame(()=>draw($('canvas'),net,site,model,Number($('angle').value)*Math.PI/180,section,picked))
  }
  function update(){
    const settings={}
    for(const [id,key] of controls){
      const value=Number($(id).value)
      settings[key]=value
      host.querySelector('#dk-'+id).textContent=(key==='shift'&&value>0?'+':'')+m(value)
    }
    model=deckModel(net,site,settings)
    const {ramps,peak,cuts,critical,compatible,recommended}=model
    const unknown=cuts.filter(c=>c.available===null).length
    const bad=cuts.filter(c=>c.status==='conflict').length
    const active=cuts[picked]??critical
    $('gap').textContent=active?.available!=null?m(active.available):'Offen'
    $('gap').style.color=active?.available==null?orange:active.status==='conflict'?red:mint
    $('grade').textContent=fmt(peak)+' %'
    $('grade').style.color=peak>14?red:''
    $('status').textContent=cuts.length?[bad?bad+' unter Ziel':'',unknown?unknown+' Ebenen offen':'',
      bad||unknown?'':'Ziel an allen Querungen erreicht'].filter(Boolean).join(' · '):'Keine kreuzende Straßenachse im Ausschnitt.'
    $('status').style.color=bad?red:unknown||!cuts.length?orange:mint
    $('cross').hidden=!cuts.length
    $('cross').replaceChildren(...cuts.map((c,i)=>new Option(c.name+' · '+m(c.s)+' · '+gap(c.available),i)))
    $('cross').selectedIndex=cuts.indexOf(active)
    $('apply').hidden=!bad||recommended===settings.shift
    $('ramps').textContent='Rampen '+ramps.map(n=>m(n)).join(' / ')+'. '+(Math.min(...ramps)<.1?'Anschluss offen. ':'')+
      (peak>14?'Steigung über 14 % prüfen. ':'')+(!compatible?'Außerhalb der Werkstattgrenzen (5 m Mindestlänge, ±40 m Korrektur).':'')
    $('geo').disabled=$('edit').disabled=!compatible
    $('check').textContent=''
    paint()
  }
  function reset(){
    for(const [id,key] of controls)$(id).value=deckDefaults[key]
    picked=-1
    update()
  }
  function choose(){
    site=deckSite(net,current.id)
    $('kind').value=current.kind
    $('way').replaceChildren(...ways.filter(w=>w.kind===current.kind).map(w=>new Option(w.name+' · '+m(w.length)+' · '+w.id,w.id)))
    $('way').value=current.id
    $('title').textContent=current.name
    $('note').textContent=kindLabel(site.kind)+' · '+m(site.span)+' · '+site.cuts.length+' '+(site.cuts.length===1?'Querung':'Querungen')+'. Höhen sind Modellwerte.'
    $('osm').href='https://www.openstreetmap.org/way/'+current.id
    const url=new URL(location.href)
    url.searchParams.set('tool','deck');url.searchParams.set('way',current.id)
    history.replaceState(history.state,'',url)
    reset()
  }
  $('kind').onchange=()=>{
    const preferred=$('kind').value==='bridge'?deckDefault:38992599
    current=ways.find(w=>w.id===preferred)??ways.find(w=>w.kind===$('kind').value)
    choose();sound('select')
  }
  $('way').onchange=()=>{current=ways.find(w=>w.id===Number($('way').value));choose();sound('select')}
  $('reset').onclick=()=>{reset();sound('select')}
  $('cross').onchange=()=>{picked=$('cross').selectedIndex;update();sound('select')}
  $('apply').onclick=()=>{$('lift').value=model.recommended;picked=-1;update();sound('joint')}
  for(const [id] of controls)$(id).oninput=update
  $('angle').oninput=paint
  $('view').onclick=()=>{
    section=!section;$('view').textContent=section?'3D-Ansicht':'Längsschnitt'
    host.querySelector('.dk-turn').hidden=section;paint();sound('select')
  }
  for(const id of ['edit','glb','plan','geo','scan'])$(id).onclick=()=>{
    try{
      const base='bauwerk-'+site.id
      if(id==='edit'){
        const piece='8'+site.id+'-1'
        sessionStorage.setItem('line/'+piece,JSON.stringify(deckLine(model)))
        location.href='werkstatt.html?way=-1&piece='+piece
        return
      }
      if(id==='geo')save(base+'.geojson',deckLine(model))
      else{
        const analysis=deckAnalysis(model)
        if(id==='glb')save(base+'.glb',roadGLB(analysis,model.draft.name))
        if(id==='plan')save(base+'-plan.json',analysis.plan)
        if(id==='scan'){
          const conflict=model.cuts.filter(c=>c.status==='conflict').length
          $('check').textContent=analysis.checked+' Messpunkte · '+analysis.issues.length+' Fahrbahnhinweise · '+conflict+' Höhenkonflikte. '+
            [...new Set(analysis.issues.map(i=>i.code))].join(', ')
          sound(analysis.issues.length||conflict?'fail':'pass')
          return
        }
      }
      notify('Modell exportiert.');sound('pass')
    }catch(error){$('check').textContent=error.message;notify(error.message);sound('fail')}
  }
  choose()
  const observer=new ResizeObserver(paint)
  observer.observe($('canvas'))
  return ()=>{observer.disconnect();cancelAnimationFrame(frame);host.remove()}
}
