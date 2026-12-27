const $=id=>document.getElementById(id)
const fmt=(n,d=0)=>n.toLocaleString('de-DE',{minimumFractionDigits:d,maximumFractionDigits:d})
const labels={MISS:'Radkontakt fehlt',STEP:'Höhenabweichung',OUT:'Fahrbahn verlassen',STOP:'Ziel verfehlt'}
function render(data){
  const {city,pilot:p,splitTrial:t,example:x}=data
  if(data.schema!=='wuppermap/pulse/1'||data.scope!=='model-only'||!Array.isArray(p.cases)||
     p.cases.length!==p.fail||p.pass+p.warn+p.fail!==p.ways||city.pass+city.fail+city.warn!==city.ways)
    throw Error('Prüfdaten inkonsistent')
  $('cityFail').textContent=fmt(city.fail)
  $('batchFail').textContent=fmt(p.fail)
  $('openJoins').textContent=fmt(t.needsJoin)
  const r=data.repairs
  if(r&&r.sections===city.fail&&r.review+r.recommended===r.sections)
    $('fixLink').textContent=fmt(r.recommended)+' Reparaturvorschläge · '+fmt(r.review)+' offen ↗'
  $('conditions').textContent=fmt(p.ways)+' Abschnitte · '+(p.wet?'Nässe':'Trocken')+' · Ziel '+p.limitKmh+' km/h'
  for(const [color,n,name] of [['mint',p.pass,'ohne Befund'],['orange',p.warn,'Hinweise'],['red',p.fail,'Fehler']]){
    const bar=document.createElement('span'),label=document.createElement('span')
    label.textContent=fmt(n)+' '+name
    label.style.color=bar.style.background='var(--'+color+')'
    bar.style.flexGrow=n
    $('bar').append(bar);$('legend').append(label)
  }
  for(const row of p.cases){
    const link=document.createElement('a'),name=document.createElement('span')
    const desc=document.createElement('small'),where=document.createElement('em')
    link.href='labor.html?'+new URLSearchParams({tool:'pilot',way:row.way,segment:1,s:row.s,limit:p.limitKmh,wet:+p.wet})
    name.textContent=row.name
    desc.textContent=labels[row.code]+(row.finished?'':' · Abbruch')
    name.append(desc)
    where.textContent=fmt(row.s,2)+' m ↗'
    link.append(name,where);$('failList').append(link)
  }
  $('finished').textContent=fmt(p.finished)+' Fahrzeuge erreichen das Ziel. Auch bei einer vollständigen Fahrt können einzelne Räder die Fahrbahn verfehlen.'
  if(x&&[x.firstMissM,x.stopM,x.splitM].every(Number.isFinite)){
    $('where').textContent=fmt(x.firstMissM,2)+' m'
    $('replay').href='labor.html?'+new URLSearchParams({tool:'pilot',way:x.way,s:x.firstMissM})
    const start=x.splitM,end=x.stopM
    for(const [s,name,color] of [[start,'Schnitt','#64edcf'],[x.firstMissM,'Kontakt fehlt','#ff8475'],[end,'Stopp','#ffb05b']]){
      const pos=34+252*(s-start)/Math.max(.001,end-start)
      $('stations').insertAdjacentHTML('beforeend',`<g transform="translate(${pos},0)" fill="${color}" text-anchor="middle">
        <text y="19">${name}</text><path d="M0 28V51" stroke="${color}"/><circle cy="56" r="5"/>
        <text y="80">${fmt(s,2)} m</text></g>`)
    }
    $('edge').textContent='Bei der Teilung bleiben rechts '+fmt(x.rightOpenM,2)+' m entlang der Randverbindung offen. Die angrenzenden Flächen überlappen sich in der Draufsicht um '+fmt(x.overlapM2,2)+' m².'
  }else $('replay').closest('section').hidden=true
  $('scope').textContent=fmt(city.ways)+' Wege wurden geometrisch geprüft. Bei '+t.ways+' Wegen und '+t.references+(t.references===1?' Referenzroute':' Referenzrouten')+' starten die Teilfahrten separat.'
  document.querySelector('article').hidden=false
  $('status').hidden=true
}
fetch('pulse.json',{cache:'no-cache'}).then(r=>r.json()).then(render).catch(()=>{
  $('status').textContent='Prüfbericht nicht verfügbar. Bitte lade die Seite erneut.'
})
