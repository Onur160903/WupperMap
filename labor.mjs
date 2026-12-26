import {loadCity} from './network.mjs'
import {createAudio} from './audio.mjs'
import {openIssue,publicLink} from './community.mjs'
const $=id=>document.getElementById(id)
const modules={
  junction:()=>import('./junction-view.mjs').then(m=>m.mountJunction),
  deck:()=>import('./deck-view.mjs').then(m=>m.mountDeck),
  pilot:()=>import('./pilot-view.mjs').then(m=>m.mountPilot),
  frames:()=>import('./frames.mjs').then(m=>m.mountFrames),
  versions:()=>import('./observe.mjs').then(m=>m.mountVersions)
}
const volume=document.createElement('input')
volume.type='range';volume.value=38
volume.setAttribute('aria-label','Lautstärke im Labor')
const audio=createAudio($('labSound'),volume)
const sound=audio.effect
const city=loadCity(true)
let seq=0,cleanup,timer
function notify(s){
  $('toast').textContent=s
  $('toast').hidden=false
  clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,3500)
}
const tabs=[...document.querySelectorAll('#labnav [data-tool]')]
async function show(){
  const current=++seq
  const params=new URLSearchParams(location.search)
  const key=params.get('tool')
  const tool=Object.hasOwn(modules,key)?key:'junction'
  cleanup?.();cleanup=null
  $('stage').removeAttribute('class')
  $('stage').innerHTML='<div class="waiting" role="status">Straßenmodell wird vorbereitet …</div>'
  for(const b of tabs){
    const active=b.dataset.tool===tool
    b.setAttribute('aria-pressed',String(active))
    if(active)document.title=b.textContent+' · WupperMap'
  }
  try{
    const [net,mount]=await Promise.all([city,modules[tool]()])
    if(current!==seq)return
    const stage=$('stage')
    stage.replaceChildren()
    const root=document.createElement('div')
    root.className='labor-tool'
    stage.append(root)
    cleanup=mount(root,{net,params,notify,sound,audio,volume})
  }catch(e){
    if(current!==seq)return
    console.error(e)
    $('stage').innerHTML='<div class="waiting">Kein Zugriff auf das Modell. <a href="">Erneut laden</a></div>'
  }
}
for(const b of tabs)b.onclick=()=>{
  if(b.getAttribute('aria-pressed')==='true')return
  sound('select')
  history.pushState(null,'','?tool='+b.dataset.tool)
  window.scrollTo(0,0)
  show()
}
$('community').onclick=()=>openIssue(location.href)
$('copy').onclick=async()=>{
  try{
    await navigator.clipboard.writeText(publicLink(location.href));notify('Link zur Kartenstelle kopiert.')
  }catch{notify('Kopiere den Link aus der Adresszeile.')}
}
window.addEventListener('popstate',show)
window.addEventListener('pagehide',e=>{
  if(!e.persisted){cleanup?.();audio.dispose()}
})
show()
