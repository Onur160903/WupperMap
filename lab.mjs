import {alternatives,evaluate} from './variants.mjs'

const $=id=>document.getElementById(id)
const num=(v,n=1)=>v.toLocaleString('de-DE',{maximumFractionDigits:n})
function sketch(base,option,index){
  const c=$('sketch'),w=c.clientWidth,h=c.clientHeight,k=Math.min(devicePixelRatio,2)
  c.width=w*k;c.height=h*k
  const g=c.getContext('2d')
  g.scale(k,k)
  const [x,y]=base.draft.points[index],scale=Math.min(w/52,h/34)
  const screen=p=>[w/2+(p[0]-x)*scale,h/2-(p[1]-y)*scale]
  g.strokeStyle='#1b2b3c';g.lineWidth=1
  const spacing=scale*5
  g.beginPath()
  for(let i=w/2%spacing;i<w;i+=spacing){g.moveTo(i,0);g.lineTo(i,h)}
  for(let i=h/2%spacing;i<h;i+=spacing){g.moveTo(0,i);g.lineTo(w,i)}
  g.stroke()
  g.lineJoin='round';g.lineCap='round'
  for(const [a,tone] of [[base,'#ffb35f'],[option,'#61eed3']]){
    const path=new Path2D()
    for(const p of a.profile)path.lineTo(...screen(p))
    g.lineWidth=a.draft.width*scale
    g.strokeStyle=tone+'55';g.stroke(path)
    g.lineWidth=1.5;g.strokeStyle=tone;g.stroke(path)
    for(const p of a.draft.points){
      g.beginPath();g.arc(...screen(p),3.7,0,Math.PI*2);g.fillStyle='#132437';g.fill();g.stroke()
    }
  }
  g.beginPath();g.arc(w/2,h/2,8,0,Math.PI*2);g.strokeStyle='#fff';g.stroke()
  $('labWidth').textContent=num(base.draft.width)+' m → '+num(option.draft.width)+' m'
}

let version=0
export async function runLab(net,context,draft,index,apply){
  const token=++version,lab=$('lab'),rows=$('options'),use=$('applyVariant')
  const candidates=alternatives(draft,index)
  rows.replaceChildren()
  use.disabled=true;use.onclick=null
  $('labText').textContent=$('labWidth').textContent=''
  $('sketch').getContext('2d').clearRect(0,0,$('sketch').width,$('sketch').height)
  lab.showModal();lab.scrollTop=0
  let base,chosen,errors=0
  const buttons=[]
  function select(a,b){
    for(const button of buttons)button.setAttribute('aria-pressed',String(button===b))
    chosen=a;sketch(base,a,index)
    $('labText').textContent=a.folds+' Überlappungen · '+a.probes+' Spurfehler · '+a.buildings+(a.buildings===1?' Gebäudehinweis':' Gebäudehinweise')+' · '+num(a.distance)+' m'
    use.disabled=a===base||!a.completed
  }
  use.onclick=()=>{lab.close();apply(chosen.draft,chosen.index)}
  for(const [i,candidate] of candidates.entries()){
    if(!lab.open||token!==version)return
    $('labSummary').textContent='Testfahrt '+(i+1)+' von '+candidates.length+' · '+candidate.title
    await new Promise(r=>setTimeout(r,16))
    if(!lab.open||token!==version)return
    let a
    try{a=evaluate(net,candidate,context)}
    catch{
      if(!i){$('labSummary').textContent='Ausgangsform konnte nicht geprüft werden.';return}
      errors++;continue
    }
    if(!base)base=a
    const button=document.createElement('button')
    button.className='labColumns'
    button.style.setProperty('--bar',Math.min(100,a.contact/Math.max(1,base.contact)*54)+'%')
    for(const value of [a.title,a.geometry,a.completed?num(a.contact,2)+' s':'Zeitlimit']){
      const span=document.createElement('span')
      span.textContent=value;button.append(span)
    }
    button.onclick=()=>select(a,button)
    button.setAttribute('aria-pressed','false')
    rows.append(button);buttons.push(button)
    if(i===0)select(a,button)
  }
  if(!lab.open||token!==version)return
  $('labSummary').textContent='Punkt '+(index+1)+' · '+(base.windowed?'Fahrt bis 200 m vor und hinter dem Punkt':'Fahrt über die ganze Strecke')+
    (errors?' · '+errors+' ungültige Formen übersprungen':'')+'. Wähle eine Zeile für die Vorschau.'
}
