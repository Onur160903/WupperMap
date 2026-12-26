export function publicLink(href){
  const u=new URL(href)
  const tool=['junction','deck','pilot','frames','versions'].find(t=>t===u.searchParams.get('tool'))
  const check=u.pathname.endsWith('/pruefen.html')
  const target=new URL((check?'pruefen':'labor')+'.html','https://onur160903.github.io/WupperMap/')
  if(!check)target.searchParams.set('tool',tool||'junction')
  for(const key of ['way','node','at','ref','split','segment','wet','limit','gap','eco','s','pilotpart']){
    const value=u.searchParams.get(key)
    if(value!==null&&/^\d{0,14}(?:\.\d{1,5})?$/.test(value))target.searchParams.set(key,value||'1')
  }
  if(tool==='versions'){
    const id=u.searchParams.get('id'),group=u.searchParams.get('group')
    if(/^\d{1,15}(?:\/ref)?$/.test(id))target.searchParams.set('id',id)
    if(['added','removed','repaired','warnings','regressions'].includes(group))target.searchParams.set('group',group)
    if(u.searchParams.get('reverse')==='1')target.searchParams.set('reverse','1')
  }
  return target.href
}

export function draftIssue(href,kind,text){
  const link=publicLink(href)
  const detail=text.trim().slice(0,480)
  if(detail.length<8)throw Error('Bitte beschreibe den Fehler genauer.')
  const title='[WupperMap] '+kind
  const body=['### Stelle im Modell',link,'','### Beobachtung',...detail.split(/\r?\n/).map(s=>'    '+s),'',
    '### Nachstellen','Den Link in WupperMap öffnen und die markierte Stelle prüfen.',
    'Eine Beobachtung im Modell muss im Zielspiel gesondert bestätigt werden.'].join('\n')
  const url=new URL('https://github.com/Onur160903/WupperMap/issues/new')
  url.searchParams.set('title',title);url.searchParams.set('body',body)
  return {title,body,url:url.href}
}

export function openIssue(href){
  let dialog=document.getElementById('reportIssue')
  if(!dialog){dialog=document.createElement('dialog');dialog.id='reportIssue';document.body.append(dialog)}
  dialog.setAttribute('aria-labelledby','issueTitle')
  dialog.innerHTML=`
    <form method="dialog"><button class="dismiss" aria-label="Schließen">×</button></form>
    <h2 id="issueTitle">Stelle melden</h2>
    <p>WupperMap · Öffentlicher Fehlerbericht</p>
    <label>Kategorie<select id="issueType"><option>Fahrbahn und Radkontakt</option><option>Höhe oder Bauwerk</option><option>Verkehr und Kreuzung</option><option>Darstellung und Leistung</option><option>Bedienung</option></select></label>
    <label>Was ist passiert?<textarea id="issueText" rows="4" maxlength="480" placeholder="Was hast du gemacht? Was sollte stattdessen passieren?"></textarea></label>
    <small>Der Link enthält die öffentliche Kartenstelle. Eigene Entwürfe und lokale Einstellungen bleiben auf deinem Gerät. Keine Namen, privaten Adressen oder Zugangsdaten eintragen.</small>
    <details><summary>Link zur Karte prüfen</summary><code id="issueURL"></code></details>
    <p id="issueMsg" role="status">GitHub öffnet einen Entwurf. Erst dort kannst du ihn öffentlich absenden.</p>
    <div><button id="issueSave">Lokal sichern</button><button id="issueSend">GitHub-Entwurf ↗</button></div>`
  const $=s=>dialog.querySelector('#issue'+s)
  $('URL').textContent=publicLink(href)
  for(const save of [true,false])$(save?'Save':'Send').onclick=()=>{
    try{
      const data=draftIssue(href,$('Type').value,$('Text').value)
      if(!save){
        const a=document.createElement('a')
        a.target='_blank';a.rel='noopener noreferrer';a.href=data.url;a.click()
      }else{
        const a=document.createElement('a')
        a.href=URL.createObjectURL(new Blob(['# '+data.title+'\n\n'+data.body],{type:'text/markdown;charset=utf-8'}))
        a.download='WupperMap-Befund.md';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),7000)
        $('Msg').textContent='Bericht lokal gesichert.'
      }
    }catch(e){$('Msg').textContent=e.message}
  }
  dialog.showModal()
}
