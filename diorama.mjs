import {road,xy,major} from './network.mjs'

const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))
const tau=Math.PI*2
const gold='#ffb153',mint='#55f1d2',red='#ff675d'
function poly(c,points,fill,stroke,width=1,close=true){
  if(!points.length)return
  c.beginPath()
  c.moveTo(...points[0])
  for(let i=1;i<points.length;i++)c.lineTo(...points[i])
  if(close)c.closePath()
  if(fill){c.fillStyle=fill;c.fill()}
  if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke()}
}
function dot(c,x,y,r,color){
  c.beginPath();c.arc(x,y,r,0,tau);c.fillStyle=color;c.fill()
}
export function resize(canvas){
  const w=canvas.clientWidth,h=canvas.clientHeight,scale=Math.min(devicePixelRatio||1,2)
  if(canvas.width!==Math.round(w*scale)||canvas.height!==Math.round(h*scale)){
    canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale)
  }
  const c=canvas.getContext('2d')
  c.setTransform(scale,0,0,scale,0,0);c.lineJoin='round';c.lineCap='round'
  return [c,w,h]
}

function localScene(net,route){
  let x=0,y=0
  for(const p of route){x+=p[0];y+=p[1]}
  x/=route.length;y/=route.length
  const rad=Math.min(4400,Math.max(520,route.at(-1)[3]*1.8))
  const near=(a,b)=>Math.abs(a-x)<rad&&Math.abs(b-y)<rad
  const roads=[]
  for(const w of net.roads){
    if(!road(w)||!w[4].some(i=>near(net.nodes[i*2]/10,net.nodes[2*i+1]/10)))continue
    roads.push({major:major(w),points:w[4].map(i=>xy(net,i))})
  }
  const points=(a,j=0)=>{
    const pts=[]
    for(let i=j;i<a.length;i+=2)pts.push([a[i],a[i+1]])
    return pts
  }
  const layer=list=>list.filter(a=>a.some((n,i)=>!(i%2)&&near(n,a[i+1]))).map(a=>points(a))
  const blocks=net.blocks.filter(a=>near(a[1],a[2])).map(a=>({h:a[0],pts:points(a,1)}))
  return {x,y,roads,blocks,parks:layer(net.parks),river:layer(net.water),rail:layer(net.rail)}
}

// Orthographic projection. Building footprints stay in the map plane, walls
// are extruded by their model height. The profile below uses the DGM heights.
export function diorama(canvas,overlay,net,seek){
  let item,scene,rotation,initial,zoom=1,split=false,plan=false
  let projected=[],w,h,scale,current=0,marker,drag,frame=0,last=0,focus=null
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  function render(){
    if(!item||!canvas.clientWidth)return
    const [c,W,H]=resize(canvas)
    w=W;h=H
    resize(overlay)
    const {route,edges}=item.base
    const sin=Math.sin(rotation),cos=Math.cos(rotation),tilt=plan?1:.66
    const rotate=([x,y])=>[(x-scene.x)*cos+(y-scene.y)*sin,((x-scene.x)*sin-(y-scene.y)*cos)*tilt]
    const path=route.map(rotate)
    let x=Infinity,y=Infinity,u=-Infinity,v=-Infinity
    for(const [a,b] of path){x=Math.min(x,a);y=Math.min(y,b);u=Math.max(u,a);v=Math.max(v,b)}
    const mobile=w<610
    scale=Math.min(10,Math.min(w*(mobile?.71:.73)/Math.max(20,u-x),h*(mobile?.44:.51)/Math.max(18,v-y)))*zoom
    const center=focus?rotate(focus):[(x+u)/2,(y+v)/2]
    const map=p=>{const [a,b]=rotate(p);return [w*.48+(a-center[0])*scale,h*(mobile?.52:.53)+(b-center[1])*scale]}
    projected=route.map(map)
    const width=clamp(scale*6,7,60)
    c.fillStyle='#132436';c.fillRect(0,0,w,h)
    const grid=scale>2?25:100
    const span=Math.min(10000,Math.max(w,h)/scale*1.6)
    for(let n=-Math.ceil(span/grid);n<=Math.ceil(span/grid);n++){
      const d=n*grid,a=scene.x,b=scene.y
      for(const line of [[[a+d,b-span],[a+d,b+span]],[[a-span,b+d],[a+span,b+d]]]){
        poly(c,line.map(map),null,'#5882a727',.6,false)
      }
    }
    for(const ring of scene.parks)poly(c,ring.map(map),'#193943','#397f8055')
    for(const ring of scene.river)poly(c,ring.map(map),'#0a384f','#4889a999',1.8)
    for(const pts of scene.rail)poly(c,pts.map(map),null,'#546377',1.8,false)
    const visible=pts=>pts.some(([a,b])=>a>-150&&a<w+150&&b>-150&&b<h+150)
    const roads=scene.roads.map(r=>({...r,pts:r.points.map(map)})).filter(r=>visible(r.pts))
    for(const line of roads)poly(c,line.pts,null,'#506b82',clamp((line.major?9:5)*scale,1.9,100),false)
    for(const line of roads)poly(c,line.pts,null,'#223348',clamp((line.major?9:5)*scale-1.6,1,100),false)
    if(scale>.7){
      c.setLineDash([scale*2,scale*2.7])
      for(const r of roads)if(r.major)poly(c,r.pts,null,'#8da9c264',.8,false)
      c.setLineDash([])
    }
    const buildings=[]
    for(const b of scene.blocks){
      const pts=b.pts.map(map)
      if(!visible(pts))continue
      const lift=plan?0:clamp(b.h||7,3,48)*scale*.68
      const roof=pts.map(([a,b])=>[a,b-lift])
      if(lift)poly(c,pts.map(([a,b])=>[a+lift*.48,b+lift*.45]),'#050e1d88')
      buildings.push({pts,roof,lift,depth:Math.max(...pts.map(p=>p[1]))})
    }
    buildings.sort((a,b)=>a.depth-b.depth)
    for(const {pts,roof,lift} of buildings){
      if(lift){
        for(let i=0;i<pts.length;i++){
          const j=(i+1)%pts.length,p=pts[i],q=pts[j]
          const dx=q[0]-p[0],dy=q[1]-p[1],d=Math.hypot(dx,dy)
          if(d<.1)continue
          const light=dx*dy<0
          poly(c,[p,q,roof[j],roof[i]],light?'#233757':'#13233b','#53637f66',.55)
          if(scale>1.3&&lift>9&&d>9){
            const cols=Math.floor(d/(scale*3.3)),rows=Math.floor(lift/(scale*2.8))
            for(let col=0;col<cols;col++){
              const t=(col+.5)/cols
              for(let k=0;k<rows;k++){
                const yy=lift*(k+.5)/rows
                const lit=(Math.floor(d*7)+col*37+k*11+i*7)%29<3
                poly(c,[[p[0]+dx*(t-.21/cols),p[1]+dy*(t-.21/cols)-yy],
                  [p[0]+dx*(t+.21/cols),p[1]+dy*(t+.21/cols)-yy]],null,lit?'#fabe71a8':'#0a132a99',clamp(scale*.84,.7,4.2),false)
              }
            }
          }
        }
      }
      const tone=Math.floor(lift*3)%4
      poly(c,roof,['#385068','#384c69','#425678','#314866'][tone],'#7998b199',.85)
      if(roof.length>2&&lift>18){
        const inset=roof.map(([a,b])=>[a*.9+roof[1][0]*.1,b*.9+roof[1][1]*.1])
        poly(c,inset,null,'#9bafc248',.8)
      }
    }
    const fog=c.createRadialGradient(w*.49,h*.51,0,w*.5,h*.5,Math.max(w,h)*.69)
    fog.addColorStop(0,'#06101a00');fog.addColorStop(.51,'#07152236');fog.addColorStop(1,'#040c18e8')
    c.fillStyle=fog;c.fillRect(0,0,w,h)
    const strips=split?item.proposal.parts.map(p=>p.analysis):[item.base]
    for(const [k,a] of strips.entries()){
      const color=split?(k?mint:gold):gold
      const path=a.route.map(map)
      c.shadowColor=color;c.shadowBlur=scale>1?19:9
      poly(c,path,null,color+'b5',width+3,false);c.shadowBlur=0
      poly(c,path,null,'#282936',width,false)
      if(scale>.98){
        for(let i=1;i<a.edges.length;i++){
          const [l,r]=a.edges[i-1].map(map),[m,n]=a.edges[i].map(map)
          poly(c,[l,r,m],color+'1a',color+'58',.72)
          poly(c,[r,n,m],color+'1a',color+'58',.72)
          poly(c,[l,m],null,color,1.6,false);poly(c,[r,n],null,color,1.6,false)
        }
      }
      c.setLineDash([clamp(scale*1.6,3,12),clamp(scale*1.25,2,9)])
      poly(c,path,null,'#fbedd5',clamp(scale*.34,.9,2),false)
      c.setLineDash([])
      for(let j=0;j<path.length;j++){
        if(a.route[j][4]!==null)dot(c,...path[j],2.2,color)
      }
    }
    if(!split)for(const issue of item.row.issues.filter(p=>p.code==='FOLD')){
      const i=route.findIndex(p=>p[3]>=issue.s-.001)
      if(i>0){
        const [l,r]=edges[i-1].map(map),[m,n]=edges[i].map(map)
        poly(c,[l,r,m],'#ff5448ce','#ffb29c',1.2);poly(c,[r,n,m],'#ff5448ce','#ffb29c',1.2)
      }
    }
    for(const p of [projected[0],projected.at(-1)]){
      dot(c,...p,7,'#0e1a29');dot(c,...p,4,'#fff6dc')
    }
    paint(performance.now())
  }
  function at(s){
    const points=item.base.route
    const j=points.findIndex(p=>p[3]>=s)
    if(j<=0)return j===0?projected[0]:projected.at(-1)
    const t=(s-points[j-1][3])/(points[j][3]-points[j-1][3])
    return projected[j-1].map((n,i)=>n+t*(projected[j][i]-n))
  }
  function paint(time){
    if(!projected.length||!item)return
    const c=overlay.getContext('2d')
    c.clearRect(0,0,w,h)
    const len=item.base.length
    if(len>0&&!reduced.matches){
      for(let j=0;j<2;j++){
        const s=(time/9500+j*.5)%1*len
        c.shadowBlur=12;c.shadowColor='#fff7c0'
        dot(c,...at(s),2.6,'#fffad9');c.shadowBlur=0
      }
    }
    const [x,y]=at(current)
    const color=marker==='fail'?red:marker==='ok'||marker==='split'?mint:gold
    const r=reduced.matches?19:11+(time/85)%18
    dot(c,x,y,r,color+'29');dot(c,x,y,10,'#0a1424');dot(c,x,y,7,color);dot(c,x,y,3,'#fff')
    if(x>-2&&x<w+2&&y>0&&y<h){
      const label=marker==='fail'?'Fehler':marker==='split'?'Teilung':marker==='ok'?'Geprüft':'Station'
      const title=label+'  ·  '+current.toLocaleString('de-DE',{maximumFractionDigits:1})+' m'
      c.font='800 12px Archivo, sans-serif'
      const b=c.measureText(title).width+26
      const top=y>154?Math.max(112,y-78):y+32
      const limit=top<Math.max(201,h*.05+192)?w-67:w-9
      const left=clamp(x-b*.5,9,limit-b)
      poly(c,[[x,y],[clamp(x,left+10,left+b-10),y>154?top+33:top]],null,color,1.25,false)
      c.beginPath();c.roundRect(left,top,b,33,8);c.fillStyle='#08121af5';c.fill()
      c.strokeStyle=color;c.lineWidth=1;c.stroke()
      c.fillStyle=color;c.fillText(title,left+13,top+21)
    }
  }
  function tick(t){
    if(!reduced.matches&&t-last>45){paint(t);last=t}
    if(!reduced.matches)frame=requestAnimationFrame(tick)
  }
  function reset(){
    rotation=initial;zoom=1;focus=null;render()
  }
  overlay.onpointerdown=e=>{
    overlay.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,a:rotation}
  }
  overlay.onpointermove=e=>{
    if(!drag)return
    const dx=e.clientX-drag.x
    if(Math.abs(dx)>4){rotation=drag.a+dx/180;render()}
  }
  overlay.onpointercancel=()=>drag=null
  overlay.onpointerup=e=>{
    if(!drag)return
    if(Math.abs(e.clientX-drag.x)<6){
      const rect=overlay.getBoundingClientRect()
      let best=Infinity,index=0
      projected.forEach(([x,y],i)=>{
        const d=Math.hypot(x-e.clientX+rect.left,y-e.clientY+rect.top)
        if(d<best){best=d;index=i}
      })
      if(best<45)seek(item.base.route[index][3])
    }
    drag=null
  }
  new ResizeObserver(render).observe(canvas)
  reduced.addEventListener('change',()=>{cancelAnimationFrame(frame);render();tick(0)})
  document.fonts.ready.then(render)
  tick(0)
  return {
    load(data){
      item=data;split=false;scene=localScene(net,data.base.route)
      const route=item.base.route,p=route[0]
      let far=p
      for(const a of route)if(Math.hypot(a[0]-p[0],a[1]-p[1])>Math.hypot(far[0]-p[0],far[1]-p[1]))far=a
      initial=Math.atan2(far[1]-p[1],far[0]-p[0])-.61
      current=0;reset()
    },
    set(s,mode,type){
      current=s;marker=type
      if(split!==mode){split=mode;render()}
      else paint(performance.now())
    },
    flat(value){plan=value;render()},
    zoom(k){
      zoom=clamp(zoom*k,.55,10)
      focus=zoom>1.08?item.base.route.find(p=>p[3]>=current)??item.base.route.at(-1):null
      render()
    },reset
  }
}
