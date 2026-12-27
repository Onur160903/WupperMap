import {loadCity} from './network.mjs'
import {searchStreets} from './radstrecken.mjs'
import {replayUrl} from './gebiet-core.mjs'
import {pilotLabels} from './pilot.mjs'
import {wheels} from './trial.mjs'
import {names} from './radbild.mjs'
import {cityIndex,priorities} from './stadtcheck-core.mjs'
import {streetMap} from './stadtcheck-map.mjs'

const $=id=>document.getElementById(id)
const text=(id,value)=>{$(id).textContent=value}
const states={fail:'Fehler',warn:'Hinweis',pass:'Ohne Befund'}
const icons={fail:'×',warn:'!',pass:'✓'}
const fmt=(n,d=0)=>n.toLocaleString('de-DE',{minimumFractionDigits:d,maximumFractionDigits:d})
const tone=key=>'var(--'+(key==='all'?'text':key)+')'
function outcome(row){
  const f=row.first
  if(!f)return 'Ohne Befund auf '+fmt(row.metres)+' m'
  const wheel=f.wheel?names[wheels.indexOf(f.wheel)]+' · ':''
  return wheel+pilotLabels[f.code]+' bei '+fmt(f.s,2)+' m'
}

function search(sections,onChoose){
  const input=$('query'),results=$('matches')
  input.disabled=false
  function find(){
    results.replaceChildren()
    results.hidden=!input.value.trim()
    if(results.hidden)return
    const found=searchStreets(sections,input.value,Infinity)
    if(!found.length){results.textContent='Kein Treffer. Versuche eine Straße oder OSM-Nummer.';return}
    let start=0
    function more(){
      const buttons=found.slice(start,start+12).map(row=>{
        const b=document.createElement('button'),details=document.createElement('small')
        b.textContent=row.name+' · '+fmt(row.metres)+' m'
        details.textContent=[states[row.status],row.near,'OSM '+row.way].filter(Boolean).join(' · ')
        b.append(details)
        b.onclick=()=>{
          results.hidden=true
          input.value=''
          input.blur()
          onChoose(row)
        }
        return b
      })
      results.append(...buttons)
      if(start)buttons[0].focus()
      start+=buttons.length
      if(start<found.length){
        const b=document.createElement('button')
        b.textContent='Weitere Treffer · '+fmt(found.length-start)+' übrig'
        b.onclick=()=>{b.remove();more()}
        results.append(b)
      }
    }
    more()
  }
  input.oninput=find
  input.onfocus=find
  input.onkeydown=e=>{
    if(results.hidden)return
    const first=results.querySelector('button')
    if(e.key==='ArrowDown'){e.preventDefault();first?.focus()}
    if(e.key==='Enter'){e.preventDefault();first?.click()}
  }
  for(const name of ['pointerdown','focusin'])document.addEventListener(name,e=>{
    if(!e.target.closest('.finder'))results.hidden=true
  })
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!results.hidden){input.focus();results.hidden=true}
  })
}

function show(net,data){
  const {sections,byWay}=cityIndex(net,data)
  const buttons=[...$('filters').children],params=new URLSearchParams(location.search)
  const initial=byWay.get(Number(params.get('way')))
  const demo=byWay.get(35111852)
  let filter='all',order,selected,cell,active
  const map=streetMap($('canvas'),net,sections,row=>{
    if(cell&&cell.grid!==row.grid){
      cell=order.find(item=>item.grid===row.grid)
      list()
    }
    choose(row,'keep',true)
  })
  function choose(row,mode,scroll=false){
    $('status').hidden=true
    selected=row
    text('streetId',states[row.status]+' · Feld '+row.grid+' · OSM '+row.way)
    text('name',row.name)
    text('outcome',outcome(row))
    $('outcome').style.setProperty('--tone',tone(row.status))
    $('replay').href=replayUrl(row.way,data)
    $('game').href='spieltest.html?way='+row.way
    $('area').href='gebiet.html?way='+row.way+'&n=100'
    active?.removeAttribute('aria-current')
    active=$('item'+(cell?row.way:row.grid))
    active.setAttribute('aria-current','true')
    if(scroll){
      const offset=active.offsetTop-$('rows').offsetTop
      $('rows').scrollTop=offset-($('rows').clientHeight-active.offsetHeight)/2
    }
    $('context').hidden=!cell
    if(cell)text('context','Feld '+cell.grid)
    map.show(row,filter,cell,mode)
    const q=new URLSearchParams()
    if(mode!=='city'||row!==demo&&row!==order[0].items[0]){
      q.set('way',row.way)
      if(mode==='city')q.set('view','city')
    }
    if(filter!=='all')q.set('filter',filter)
    if(mode==='grid')q.set('grid',cell.grid)
    history.replaceState(null,'','stadtcheck.html'+(q.size?'?'+q:''))
  }
  function street(row){
    if(!cell||cell.grid!==row.grid){
      cell=order.find(group=>group.grid===row.grid)
      list()
    }
    choose(row,'street',true)
  }
  function reveal(){
    if(matchMedia('(max-width:780px)').matches)document.querySelector('.viewer').scrollIntoView({block:'start'})
  }
  function item(id,label,detail,badge,key,total){
    const button=document.createElement('button'),icon=document.createElement('i')
    const title=document.createElement('span'),sub=document.createElement('small')
    button.id='item'+id
    icon.textContent=badge
    title.textContent=label
    sub.textContent=detail
    title.append(sub)
    button.append(icon,title)
    button.style.setProperty('--tone',tone(key))
    if(total!==undefined){
      const n=document.createElement('strong')
      n.textContent=fmt(total)
      button.append(n)
    }
    return button
  }
  function list(){
    $('back').hidden=!cell
    const entries=cell?cell.items:order
    const label=filter==='all'||filter==='fail'?'Fehler':filter==='warn'?'Hinweise':'Abschnitte'
    text('heading',cell?'Feld '+cell.grid:filter==='pass'?'Ohne Befund':'Wo zuerst testen?')
    text('hint',cell?fmt(entries.length)+' Abschnitte · Wähle eine Straße.':
      fmt(entries.length)+' Rasterfelder · '+label+' je 1 km²')
    const rows=entries.map((entry,i)=>{
      if(cell){
        const b=item(entry.way,entry.name,outcome(entry),icons[entry.status],entry.status)
        b.setAttribute('aria-label',states[entry.status]+' · '+entry.name+' · OSM '+entry.way+' · '+outcome(entry))
        b.className='section'
        b.onclick=()=>{choose(entry,'street');reveal()}
        return b
      }
      const top=entry.items[0],key=filter==='all'?'fail':filter
      const title=top.name.startsWith('OSM ')&&top.near?'Nahe '+top.near:top.name
      const summary=filter==='all'?fmt(entry.warn)+' Hinweise · '+fmt(entry.items.length)+' gesamt':
        'Rang '+(i+1)+' · '+label
      const b=item(entry.grid,title,summary,entry.grid,key,entry[key])
      b.onpointerenter=e=>{if(e.pointerType==='mouse')map.preview(entry)}
      b.onpointerleave=()=>map.preview(null)
      b.onclick=()=>{
        cell=entry
        list()
        choose(top,'grid')
        $('back').focus({preventScroll:true})
        reveal()
      }
      return b
    })
    $('rows').replaceChildren(...rows)
    $('rows').scrollTop=0
  }
  function setFilter(key){
    filter=key
    cell=null
    for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.filter===key))
    order=priorities(sections,key)
    list()
  }
  function reset(){
    if(cell){cell=null;list()}
    choose(selected,'city')
  }
  $('back').onclick=()=>{reset();active.focus({preventScroll:true})}
  $('reset').onclick=reset
  for(const b of buttons){
    const key=b.dataset.filter
    const count=key==='all'?sections.length:data.totals[key]
    b.querySelector('b').textContent=fmt(count)
    b.disabled=!count
    b.style.setProperty('--tone',tone(key))
    b.onclick=()=>{
      setFilter(key)
      choose(key==='all'||selected.status===key?selected:order[0].items[0],'city')
    }
  }
  search(sections,row=>{
    if(filter!=='all'&&filter!==row.status)setFilter('all')
    street(row)
  })
  text('conditions',fmt(data.totals.checks)+' Radprüfungen · Kartendaten vom '+
    new Date(data.source).toLocaleDateString('de-DE',{timeZone:'UTC'})+'.')
  $('ready').hidden=false
  $('status').hidden=true
  const key=params.get('filter')
  setFilter(data.totals[key]>0&&Object.hasOwn(states,key)&&(!initial||initial.status===key)?key:'all')
  if(initial&&initial.grid===params.get('grid')){
    cell=order.find(group=>group.grid===initial.grid)
    list()
    choose(initial,'grid')
  }else if(initial&&params.get('view')==='city')choose(initial,'city')
  else if(initial)street(initial)
  else{
    choose(demo&&(filter==='all'||filter===demo.status)?demo:order[0].items[0],'city')
    if(params.has('way')){
      $('status').hidden=false
      text('status','Dieser Abschnitt fehlt im Stadtcheck. Wähle eine Straße aus der Übersicht.')
    }
  }
}
async function load(){
  const response=await fetch('./stadtcheck-baseline.json')
  if(!response.ok)throw Error('Prüfergebnisse nicht verfügbar.')
  return response.json()
}
Promise.all([loadCity(),load()]).then(([net,data])=>show(net,data)).catch(error=>{
  $('ready').hidden=true
  $('status').hidden=false
  text('status',error.message+' Bitte die Seite über den lokalen Server neu laden.')
})
