import {major,road} from './network.mjs'
import {borders} from './surface.mjs'

const red='#ff786d',mint='#63edce',amber='#ffba68',ink='#081420'
const number=new Intl.NumberFormat('de-DE',{maximumFractionDigits:2})
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b))
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const usable=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])
const cache=new WeakMap()

// Keep references to the original city arrays. Only draw geometry intersecting
// the viewport. In particular we don't walk 100,000 buildings on each pinch.
function cityIndex(net){
  if(cache.has(net))return cache.get(net)
  const bins=new Map(),cell=v=>Math.floor(v/240)
  const coords=(item,i)=>item.way?[net.nodes[2*item.line[i]]/10,net.nodes[2*item.line[i]+1]/10]:
    [item.line[i],item.line[i+1]]
  function add(line,type,way){
    const item={line,type,way,start:type===2?1:0,step:way?1:2}
    let l=Infinity,r=-Infinity,b=Infinity,t=-Infinity
    for(let i=item.start;i<line.length;i+=item.step){
      const [x,y]=coords(item,i)
      l=Math.min(l,x);r=Math.max(r,x);b=Math.min(b,y);t=Math.max(t,y)
    }
    Object.assign(item,{l,r,b,t})
    for(let i=cell(l);i<=cell(r);i++)for(let j=cell(b);j<=cell(t);j++){
      const id=i*1000+j
      if(!bins.has(id))bins.set(id,[])
      bins.get(id).push(item)
    }
  }
  for(const [i,key] of ['parks','water','blocks','river','rail'].entries())
    for(const a of net[key]||[])add(a,i)
  for(const w of net.roads||[])add(w[4],major(w)?7:road(w)?6:5,w)
  function draw(c,l,b,r,t,z){
    const paths=Array.from({length:8},()=>new Path2D()),seen=new Set(),labels=[]
    const minimum=[.05,0,.24,0,.1,1.3,0,0]
    for(let i=Math.max(0,cell(l));i<=Math.min(100,cell(r));i++)
      for(let j=Math.max(0,cell(b));j<=Math.min(84,cell(t));j++){
        for(const item of bins.get(i*1000+j)||[]){
          if(z<minimum[item.type]||item.l>r||item.r<l||item.b>t||item.t<b||seen.has(item))continue
          seen.add(item)
          const path=paths[item.type]
          let previous,span=0,label
          for(let k=item.start;k<item.line.length;k+=item.step){
            const p=coords(item,k)
            if(previous){
              path.lineTo(...p)
              if(item.type>=6&&item.way[0]){
                const x=clamp((l+r)/2,Math.min(p[0],previous[0]),Math.max(p[0],previous[0]))
                const dx=p[0]-previous[0],dy=p[1]-previous[1]
                const f=Math.abs(dx)>Math.abs(dy)?(x-previous[0])/dx:
                  dy?clamp(((t+b)/2-previous[1])/dy,0,1):0
                const a=previous[0]+dx*f,h=previous[1]+dy*f,d=Math.hypot(dx,dy)
                if(d>span&&a>l&&a<r&&h>b&&h<t){
                  span=d;label=[item.way[0],a,h,Math.atan2(-dy,dx)]
                }
              }
            }else path.moveTo(...p)
            previous=p
          }
          if(item.type<3)path.closePath()
          if(label&&span*z>50)labels.push(label)
        }
      }
    const stroke=(index,color,w)=>{
      c.strokeStyle=color;c.lineWidth=w;c.stroke(paths[index])
    }
    c.lineJoin=c.lineCap='round'
    for(const [i,color] of ['#13332f','#163e58','#22364a'].entries()){
      c.fillStyle=color;c.fill(paths[i])
    }
    stroke(2,'#374f66',.85/z)
    stroke(3,'#205577',Math.max(9,1/z))
    stroke(4,'#605569',Math.max(1.6,.8/z))
    c.setLineDash([.3,2]);stroke(4,'#93829a',2.4);c.setLineDash([])
    stroke(5,'#2b4151',1)
    for(const [i,size,tone] of [[6,5,'#304558'],[7,8,'#394f64']]){
      stroke(i,'#091523',Math.max(1.8/z,size+.96))
      stroke(i,'#455c71',Math.max(1.35/z,size+.25))
      stroke(i,tone,Math.max(1/z,size))
    }
    return labels
  }
  cache.set(net,draw)
  return draw
}

function line(points){
  const p=new Path2D()
  for(const q of points)p.lineTo(q[0],q[1])
  return p
}

// Reproduce sample()'s horizontal subdivision. Invalid inputs retain their
// centreline and original indices even if no valid pair of edges exists.
function prepare(draft){
  const points=draft?.points||[],width=draft?.width
  const route=[],axis=new Path2D(),out={points,width,axis,length:0}
  let valid=points.length>=2,prev
  for(const q of points){
    if(!usable(q)){prev=null;valid=false;continue}
    if(!out.first)out.first=q
    if(!prev){
      axis.moveTo(q[0],q[1])
      route.push([q[0],q[1],0,out.length])
    }else{
      axis.lineTo(q[0],q[1])
      const d=distance(prev,q)
      if(d<.05||d+out.length>50000)valid=false
      if(valid){
        const n=Math.max(Math.ceil(d/5),points.length===2?6:1)
        for(let i=1;i<=n;i++)route.push([prev[0]+(q[0]-prev[0])*i/n,
          prev[1]+(q[1]-prev[1])*i/n,0,out.length+d*i/n])
      }
      out.length+=d
    }
    prev=q
  }
  if(valid&&Number.isFinite(width)){
    let edges
    try{edges=borders(route,width)}catch{return out}
    const left=edges.map(e=>e[0]),right=edges.map(e=>e[1])
    out.edges=[line(left),line(right)]
    out.fill=line([...left,...right.reverse()])
    out.fill.closePath()
  }
  return out
}

function station(data,s){
  let last=data.first
  for(let i=1;i<data.points.length;i++){
    const a=data.points[i-1],b=data.points[i]
    if(!usable(a)||!usable(b))continue
    const d=distance(a,b)
    if(d&&s<=d)return [a[0]+(b[0]-a[0])*s/d,a[1]+(b[1]-a[1])*s/d]
    s-=d;last=b
  }
  return last
}

function nearest(data,p){
  let best=data.first,delta=Infinity
  for(let i=1;i<data.points.length;i++){
    const a=data.points[i-1],b=data.points[i]
    if(!usable(a)||!usable(b))continue
    const u=b[0]-a[0],v=b[1]-a[1]
    const t=clamp(((p[0]-a[0])*u+(p[1]-a[1])*v)/(u*u+v*v||1),0,1)
    const q=[a[0]+t*u,a[1]+t*v],d=distance(p,q)
    if(d<delta){best=q;delta=d}
  }
  return best
}

export function repairMap(host,net){
  const scene=document.createElement('div')
  scene.className='rmScene'
  scene.innerHTML=`
    <canvas class="rmCanvas" tabindex="0" aria-label="Kartenvergleich. Pfeiltasten verschieben, Plus und Minus zoomen, F fokussiert die Prüfstelle, 0 zeigt die ganze Strecke."></canvas>
    <div class="rmKey">
      <span class="rmOld"><i></i>Original <b></b></span>
      <span class="rmNew"><i></i>Entwurf <b></b></span>
      <span class="rmLock"><i></i>Geschützt</span>
    </div>
    <div class="rmTools" role="group" aria-label="Kartenausschnitt">
      ${[
        ['focus','Zur Prüfstelle','M12 2v5m0 10v5M2 12h5m10 0h5M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0M11 12h2'],
        ['in','Vergrößern','M5 12h14M12 5v14'],['out','Verkleinern','M5 12h14'],
        ['fit','Gesamte Strecke','M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6']
      ].map(([id,label,d])=>`<button type="button" data-rm="${id}" title="${label}" aria-label="${label}">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg></button>`).join('')}
    </div>
    <div class="rmFoot">
      <svg viewBox="0 0 20 24" aria-label="Norden" role="img"><path d="M10 1l8 21-8-5-8 5Z" fill="#e1edfa"/><path d="M10 1v16l8 5Z" fill="#85a4ba"/></svg>
      <span class="rmScale"></span><small>© OpenStreetMap contributors</small>
    </div>`
  host.append(scene)
  const $=sel=>scene.querySelector(sel)
  const canvas=$('.rmCanvas'),c=canvas.getContext('2d'),background=cityIndex(net)
  const old=$('.rmOld'),fresh=$('.rmNew'),lock=$('.rmLock'),scale=$('.rmScale')
  const pointers=new Map(),controller=new AbortController()
  let before,after,locked=new Set(),target,projected,s=0,mode='both'
  let cx=11700,cy=10200,z=1,w=0,h=0,ratio=1,fit='focus',raf=0,disposed=false
  const screen=p=>[w/2+(p[0]-cx)*z,h/2-(p[1]-cy)*z]
  function schedule(){
    if(!raf&&!disposed)raf=requestAnimationFrame(draw)
  }
  function frame(){
    if(!w||!h||!before)return
    if(fit==='focus'&&target){
      const d=projected?distance(projected,target):0
      cx=target[0];cy=target[1]
      z=clamp(Math.min(w-108,h-105)/Math.max(20,(before.width||6)*3.6,d*2.7),.01,45)
    }else if(fit){
      let l=Infinity,r=-Infinity,b=Infinity,t=-Infinity
      for(const draft of [before,after])for(const p of draft?.points||[])if(usable(p)){
        l=Math.min(l,p[0]);r=Math.max(r,p[0]);b=Math.min(b,p[1]);t=Math.max(t,p[1])
      }
      if(Number.isFinite(l)){
        const padding=Math.max(before.width||0,after?.width||0,8)+5
        z=clamp(Math.min((w-115)/(r-l+padding),(h-110)/(t-b+padding)),.01,45)
        cx=(l+r)/2;cy=(b+t)/2
      }
    }
    schedule()
  }
  function focus(){fit='focus';frame()}
  function reset(){fit='all';frame()}
  function move(factor,x,y,u=x,v=y){
    if(!Number.isFinite(factor)||factor<=0)return
    fit=null
    const next=clamp(z*factor,.01,160)
    cx+=(x-w/2)/z-(u-w/2)/next
    cy+=(h/2-y)/z-(h/2-v)/next
    z=next;schedule()
  }
  const zoom=factor=>move(factor,w/2,h/2)
  function draw(){
    raf=0
    if(!before||!w||!h)return
    const a=mode!=='after'||!after,b=!!after&&mode!=='before'
    old.hidden=!a;fresh.hidden=!b;lock.hidden=!locked.size
    c.setTransform(ratio,0,0,ratio,0,0)
    c.fillStyle='#0d1926';c.fillRect(0,0,w,h)
    c.save();c.translate(w/2,h/2);c.scale(z,-z);c.translate(-cx,-cy)
    const rx=w/2/z+15,ry=h/2/z+15
    const labels=background(c,cx-rx,cy-ry,cx+rx,cy+ry,z)
    function stroke(path,tone,size,dash=[]){
      c.strokeStyle=tone;c.lineWidth=size/z;c.setLineDash(dash.map(d=>d/z));c.stroke(path)
    }
    function fill(data,tone){
      if(!data.fill)return
      c.fillStyle='#0a1525bf';c.fill(data.fill,'evenodd')
      c.fillStyle=tone+'37';c.fill(data.fill,'evenodd')
    }
    function outline(data,tone,dashed){
      for(const edge of data.edges||[]){
        stroke(edge,tone+'39',5,dashed?[7,7]:[])
        stroke(edge,tone,1.8,dashed?[7,7]:[])
      }
      stroke(data.axis,tone+'4a',6,dashed?[7,7]:[])
      stroke(data.axis,tone,data.edges?1.55:2.4,dashed?[7,7]:[])
    }
    if(a)fill(before,red)
    if(b)fill(after,mint)
    if(b)outline(after,mint,false)
    if(a)outline(before,red,b)
    c.restore()
    c.textAlign='center';c.textBaseline='middle'
    c.font='600 11px Manrope, sans-serif'
    const shown=[]
    for(const [name,x,y,angle] of labels){
      const [u,v]=screen([x,y])
      if(name===before.name||u<60||u>w-70||v<65||v>h-50||shown.length>=7)continue
      if(shown.some(p=>p.name===name||Math.hypot(p.u-u,p.v-v)<150))continue
      if(target&&distance(screen(target),[u,v])<108)continue
      if(c.measureText(name).width>Math.min(w*.5,190))continue
      shown.push({name,u,v})
      c.save();c.translate(u,v);c.rotate(Math.abs(angle)>Math.PI/2?angle-Math.PI:angle)
      c.lineWidth=3.5;c.strokeStyle='#0b1725';c.fillStyle='#aec3d6'
      c.strokeText(name,0,0);c.fillText(name,0,0);c.restore()
    }
    function dot(x,y,r,color){
      c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill()
    }
    function nodes(data,color){
      if(data.points.length>120&&z<1)return
      for(const p of data.points)if(usable(p)){
        const [x,y]=screen(p)
        if(x<0||x>w||y<0||y>h)continue
        dot(x,y,4.2,ink);dot(x,y,2.7,color)
      }
    }
    if(a)nodes(before,red)
    if(b)nodes(after,mint)
    for(const i of locked){
      const p=before.points[i]
      if(!usable(p))continue
      const [x,y]=screen(p)
      if(x<0||x>w||y<0||y>h)continue
      c.save();c.translate(x,y);c.rotate(Math.PI/4)
      c.fillStyle=ink;c.fillRect(-6,-6,12,12)
      c.fillStyle=amber;c.fillRect(-4.5,-4.5,9,9)
      c.fillStyle=ink;c.fillRect(-2,-2,4,4);c.restore()
    }
    if(target){
      const [x,y]=screen(target)
      if(x>=0&&x<w&&y>=0&&y<h){
        c.save()
        if(a&&b&&projected&&distance(projected,target)*z>20){
          const [u,v]=screen(projected)
          c.setLineDash([3,3]);c.strokeStyle='#f8fbff';c.lineWidth=1.5
          c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke();c.setLineDash([])
          dot(u,v,5,ink);dot(u,v,3,mint)
        }
        c.beginPath();c.arc(x,y,12,0,Math.PI*2)
        c.lineWidth=5;c.strokeStyle=ink;c.stroke()
        c.lineWidth=2;c.strokeStyle='#f7fcff';c.stroke()
        c.font='700 12px Manrope, sans-serif'
        const label='Prüfstelle · '+number.format(s)+' m'
        const size=c.measureText(label).width+21
        const u=clamp(x,10+size/2,w-60-size/2),v=y<105?y+40:y-40
        c.beginPath();c.moveTo(x,y+(v>y?12:-12));c.lineTo(u,v);c.lineWidth=1.2;c.stroke()
        c.beginPath();c.roundRect(u-size/2,v-13,size,26,8)
        c.fillStyle='#edf5fd';c.fill();c.fillStyle='#0b1928';c.fillText(label,u,v)
        c.restore()
      }
    }
    const max=(w<420?62:93)/z,unit=10**Math.floor(Math.log10(max))
    const metres=[5,2,1].find(n=>n*unit<=max)*unit
    scale.style.width=metres*z+'px'
    scale.textContent=metres>=1000?number.format(metres/1000)+' km':number.format(metres)+' m'
  }
  function resize(){
    w=scene.clientWidth;h=scene.clientHeight
    ratio=Math.min(2,window.devicePixelRatio||1)
    canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio)
    frame()
  }
  const observer=new ResizeObserver(resize)
  observer.observe(scene);resize()
  const on=(name,fn)=>canvas.addEventListener(name,fn,{signal:controller.signal,passive:false})
  const pos=e=>{
    const r=canvas.getBoundingClientRect()
    return [e.clientX-r.left,e.clientY-r.top]
  }
  function gesture(){
    const [a,b]=pointers.values()
    return b?[(a[0]+b[0])/2,(a[1]+b[1])/2,Math.max(1,distance(a,b))]:[...a,1]
  }
  on('pointerdown',e=>{
    if(e.button!==0||pointers.size>=2)return
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId,pos(e))
  })
  on('pointermove',e=>{
    if(!pointers.has(e.pointerId))return
    const [x,y,d]=gesture()
    pointers.set(e.pointerId,pos(e))
    const [u,v,n]=gesture()
    move(n/d,x,y,u,v)
  })
  for(const key of ['pointerup','pointercancel','lostpointercapture'])on(key,e=>pointers.delete(e.pointerId))
  on('wheel',e=>{
    e.preventDefault()
    zoomAt(e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?h:1),pos(e))
  })
  function zoomAt(delta,p){move(Math.exp(clamp(-delta*.0018,-1,1)),...p)}
  on('dblclick',e=>move(2,...pos(e)))
  on('keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey)return
    const keys={ArrowLeft:[45,0],ArrowRight:[-45,0],ArrowUp:[0,45],ArrowDown:[0,-45]}
    if(Object.hasOwn(keys,e.key))move(1,0,0,...keys[e.key])
    else if(e.key==='+'||e.key==='=')zoom(1.5)
    else if(e.key==='-')zoom(1/1.5)
    else if(e.key==='0')reset()
    else if(e.key.toLowerCase()==='f')focus()
    else return
    e.preventDefault()
  })
  for(const [name,fn] of Object.entries({focus,fit:reset,in:()=>zoom(1.5),out:()=>zoom(1/1.5)}))
    $('[data-rm="'+name+'"]').onclick=fn
  return {
    set(base,next,indices,at){
      before=prepare(base);after=next?prepare(next):null
      locked=new Set(indices||[])
      s=clamp(Number.isFinite(at)?at:0,0,before.length)
      target=station(before,s);projected=target&&after?nearest(after,target):null
      const describe=d=>d.edges?number.format(d.width)+' m':'nur Achse'
      old.querySelector('b').textContent=describe(before)
      fresh.querySelector('b').textContent=after?describe(after):''
      $('[data-rm="focus"]').disabled=!target
      focus()
    },
    mode(name){if(['both','before','after'].includes(name)){mode=name;schedule()}},
    reset,zoom,
    dispose(){
      disposed=true;cancelAnimationFrame(raf);observer.disconnect()
      controller.abort();pointers.clear();scene.remove()
    }
  }
}
