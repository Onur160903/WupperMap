import {road,major,xy} from './network.mjs'
import {dist,closest,roundPoint} from './draft.mjs'

const $=id=>document.getElementById(id)
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(n,hi))
function buildMap(net){
  const paths={},names=new Map(),blocks=new Map()
  function add(p,line,start=0){
    p.moveTo(line[start],line[start+1])
    for(let i=start+2;i<line.length;i+=2)p.lineTo(line[i],line[i+1])
  }
  for(const name of ['parks','water','rail','river','roads','major','trails']){
    paths[name]=new Path2D()
    if(name!=='roads')for(const a of net[name]||[])add(paths[name],a)
  }
  for(const w of net.roads){
    const type=major(w)?'major':road(w)?'roads':'trails'
    add(paths[type],w[4].flatMap(id=>xy(net,id)))
    if(w[0]&&type!=='trails'&&w[4].length>(names.get(w[0])?.length||0))names.set(w[0],w[4])
  }
  for(const a of net.blocks){
    const x=Math.floor(a[1]/250),y=Math.floor(a[2]/250),key=x*1000+y
    if(!blocks.has(key))blocks.set(key,new Path2D())
    const p=blocks.get(key)
    add(p,a,1);p.closePath()
  }
  return (ctx,screen,w,h,x,y,z)=>{
    ctx.save()
    ctx.translate(...screen([0,0]))
    ctx.scale(z,-z)
    ctx.lineJoin=ctx.lineCap='round'
    const stroke=(path,tone,size)=>{ctx.lineWidth=size;ctx.strokeStyle=tone;ctx.stroke(path)}
    ctx.fillStyle='#153837';ctx.fill(paths.parks)
    ctx.fillStyle='#184464';ctx.fill(paths.water)
    stroke(paths.river,'#1b5779',Math.max(14,2/z))
    stroke(paths.rail,'#4e4e63',Math.max(2,.8/z))
    if(z>.11){
      ctx.fillStyle='#2c4054'
      const lo=Math.floor((y-h*.6/z)/250)-1,hi=Math.ceil((y+h*.55/z)/250)+1
      for(let i=Math.floor((x-w*.5/z)/250)-1;i<=Math.ceil((x+w*.5/z)/250)+1;i++){
        for(let j=lo;j<=hi;j++){
          const p=blocks.get(i*1000+j)
          if(!p)continue
          ctx.fill(p)
          if(z>.33)stroke(p,'#41576b',.72/z)
        }
      }
      stroke(paths.trails,'#425467',Math.max(.7/z,1))
    }
    for(const [key,size,color] of [['roads',5,'#465e73'],['major',10,'#64798b']]){
      stroke(paths[key],'#0c1825',Math.max(2/z,size+1.6))
      stroke(paths[key],color,Math.max(1/z,size))
    }
    ctx.restore()
    if(z<.065)return
    const used=[]
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='500 12px "Segoe UI",sans-serif'
    ctx.lineWidth=3.5;ctx.fillStyle='#a6bfd0';ctx.strokeStyle='#102236'
    for(const [name,ids] of names){
      const [u,v]=screen(xy(net,ids[Math.floor(ids.length/2)]))
      if(u<0||u>w||v<60||v>h-65)continue
      const l=ctx.measureText(name).width*.5+10
      if(u<l||u>w-l||used.some(([a,b,r])=>Math.abs(u-a)<r+l&&Math.abs(v-b)<32))continue
      used.push([u,v,l]);ctx.strokeText(name,u,v);ctx.fillText(name,u,v)
    }
  }
}

export function editorMap(net,context,app){
  const canvas=$('surface'),ctx=canvas.getContext('2d'),base=buildMap(net)
  let x=14400,y=13600,z=.75,W,H,mode='pan',snap=true,scheduled=false,drag=null,ghost=null
  const screen=p=>[W/2+(p[0]-x)*z,H*.445-(p[1]-y)*z]
  const local=(u,v)=>[x+(u-W/2)/z,y-(v-H*.445)/z]
  function circle(p,r,fill,line,width=2){
    ctx.beginPath();ctx.arc(...screen(p),r,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill()
    if(line){ctx.strokeStyle=line;ctx.lineWidth=width;ctx.stroke()}
  }
  function line(a,color,width,glow=false){
    ctx.beginPath()
    for(const p of a)ctx.lineTo(...screen(p))
    ctx.lineWidth=width;ctx.strokeStyle=color
    if(glow){ctx.shadowColor='#32ebd3a0';ctx.shadowBlur=14}
    ctx.stroke();ctx.shadowBlur=0
  }
  function render(){
    scheduled=false
    const ratio=Math.min(2,devicePixelRatio||1)
    ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,W,H)
    base(ctx,screen,W,H,x,y,z)
    const {draft,analysis,selection,focus,overlay,examined}=app.state()
    const points=drag?.preview||draft.points
    const result=drag?.preview?null:analysis
    ctx.lineCap=ctx.lineJoin='round'
    const size=Math.max(7,draft.width*z)
    line(points,'#042029',size+4)
    line(points,'#3ad9c894',size,true)
    line(points,'#90ffea',Math.max(1.7,Math.min(size*.28,4)))
    if(overlay){
      ctx.setLineDash([6,5])
      line(overlay.points,'#ffc16b66',Math.max(4,overlay.width*z))
      line(overlay.points,'#ffdb98',1.8)
      ctx.setLineDash([])
    }
    if(result){
      if(z>1.3){
        line(result.edges.map(a=>a[0]),'#a4fff2',1.35)
        line(result.edges.map(a=>a[1]),'#a4fff2',1.35)
      }
      for(const check of result.plan.checkpoints.slice(1,-1)){
        const pos=[result.route[0][0]+check.position[0],result.route[0][1]-check.position[2]]
        if(z<.22)continue
        ctx.save();ctx.translate(...screen(pos));ctx.rotate(Math.PI/4)
        ctx.fillStyle='#ffae52';ctx.fillRect(-4,-4,8,8)
        ctx.lineWidth=1.5;ctx.strokeStyle='#302219';ctx.strokeRect(-4,-4,8,8);ctx.restore()
      }
    }
    if(mode!=='pan'||app.editing()){
      let last=null
      for(const [i,p] of points.entries()){
        if(i!==selection&&last&&dist(p,last)*z<9)continue
        if(i!==selection)circle(p,4.2,'#102435','#8effee',1.6)
        last=p
      }
    }
    if(result){
      const used=new Set()
      for(const issue of result.issues){
        if(used.has(issue.index))continue
        used.add(issue.index)
        const p=result.route[issue.index]
        circle(p,12,'#ff746644');circle(p,5.6,'#ff7160','#391d23')
      }
    }
    for(const [i,label] of [[0,'A'],[points.length-1,'B']]){
      if(!points[i]||(!i&&label==='B'))continue
      const [u,v]=screen(points[i])
      const offset=label==='A'?-18:18
      circle(points[i],5,'#fefaff','#0b1c28')
      ctx.beginPath();ctx.arc(u+offset,v-12,11,0,Math.PI*2)
      ctx.fillStyle=i?'#ffbf74':'#6be8d5';ctx.fill()
      ctx.fillStyle='#091c2a';ctx.font='bold 12px system-ui';ctx.textAlign='center';ctx.textBaseline='middle'
      ctx.fillText(label,u+offset,v-12)
    }
    if(app.editing()&&points[selection]){
      circle(points[selection],11,'#172a39','#fff',2)
      circle(points[selection],5,'#6be8d5')
    }else if(result?.route[focus]){
      let p=result.route[focus]
      if(examined?.lane&&examined.index===focus){
        const q=result.plan.stations[focus][examined.lane]
        p=[result.route[0][0]+q[0],result.route[0][1]-q[2]]
      }
      circle(p,13,'#0b152248','#fff',2)
      circle(p,3.8,'#fff')
    }
    if(ghost)circle(ghost,8,'#5be3cb50','#5be3cb')
    const unit=[5000,2000,1000,500,200,100,50,20,10,5,2,1].find(m=>m*z<Math.min(W*.18,110))||1
    $('scale').textContent=unit>=1000?unit/1000+' km':unit+' m'
    $('scale').style.width=unit*z+'px'
  }
  function queue(){if(!scheduled){scheduled=true;requestAnimationFrame(render)}}
  function fit(){
    const a=app.state().draft.points
    if(!a.length)return
    const xs=a.map(p=>p[0]),ys=a.map(p=>p[1])
    x=(Math.min(...xs)+Math.max(...xs))/2
    y=(Math.min(...ys)+Math.max(...ys))/2
    z=clamp(Math.min((W-136)/Math.max(1,Math.max(...xs)-Math.min(...xs)),
      (H-(W<760?195:275))/Math.max(1,Math.max(...ys)-Math.min(...ys))),.01,4)
    queue()
  }
  function resize(){
    W=canvas.clientWidth;H=canvas.clientHeight
    const ratio=Math.min(2,devicePixelRatio||1)
    canvas.width=W*ratio;canvas.height=H*ratio;queue()
  }
  function zoom(k,u=W/2,v=H*.445){
    const a=local(u,v)
    z=clamp(z*k,.01,12)
    const b=local(u,v)
    x+=a[0]-b[0];y+=a[1]-b[1];queue()
  }
  function focus(p,level=1){
    if(!p)return
    x=p[0];y=p[1];z=Math.max(z,level);queue()
  }
  function tool(id){
    mode=id;ghost=null
    canvas.dataset.mode=id
    for(const b of ['pen','insert','pan'])$(b).setAttribute('aria-pressed',String(mode===b))
    queue()
  }
  function target(u,v){
    const p=local(u,v)
    const q=snap&&context.nearby(p,Math.min(12,13/z))
    return q||p
  }
  function handle(u,v){
    const {draft,selection}=app.state()
    const p=local(u,v)
    let best=16/z,id=-1
    for(const [i,q] of draft.points.entries()){
      const d=dist(q,p)
      if(d<best){best=d;id=i}
    }
    if(draft.points[selection]&&dist(p,draft.points[selection])*z<10)id=selection
    return id
  }
  const fingers=new Map()
  let moved=false,origin
  const span=()=>{const [a,b]=fingers.values();return Math.max(1,dist(a,b))}
  canvas.onpointerdown=e=>{
    if(e.button!==0||fingers.size>=2)return
    canvas.setPointerCapture(e.pointerId)
    origin=[e.offsetX,e.offsetY];fingers.set(e.pointerId,origin)
    moved=fingers.size===2;ghost=null
    const id=handle(...origin)
    drag=!moved&&mode==='pan'&&id>=0&&app.editing()?{id}:null
  }
  canvas.onpointermove=e=>{
    const a=e.offsetX,b=e.offsetY,prev=fingers.get(e.pointerId)
    if(!prev){
      if(mode==='pen'&&e.pointerType==='mouse'){ghost=target(a,b);queue()}
      return
    }
    if(!moved&&dist(origin,[a,b])<4)return
    moved=true
    const before=fingers.size===2?span():0
    fingers.set(e.pointerId,[a,b])
    if(before)return zoom(span()/before,a,b)
    if(drag){
      const points=app.state().draft.points
      drag.preview=points.slice()
      drag.preview[drag.id]=roundPoint([...target(a,b),points[drag.id][2]])
    }else{
      x=clamp(x-(a-prev[0])/z,0,24000);y=clamp(y+(b-prev[1])/z,0,20000)
    }
    queue()
  }
  canvas.onpointercancel=canvas.onlostpointercapture=e=>{
    if(fingers.delete(e.pointerId)){drag=null;moved=true;queue()}
  }
  canvas.onpointerleave=()=>{ghost=null;queue()}
  canvas.onpointerup=e=>{
    if(!fingers.delete(e.pointerId))return
    const u=e.offsetX,v=e.offsetY,{draft,analysis}=app.state(),points=draft.points
    const moving=drag;drag=null
    if(moving?.preview)return app.replace(moving.preview,moving.id)
    if(moved)return
    if(mode==='pen')return app.replace([...points,roundPoint(target(u,v))],points.length)
    if(mode==='insert'){
      const hit=closest(points,local(u,v))
      if(hit.d*z>24)return app.tell('Zum Einfügen die Linie antippen.')
      const a=points.slice()
      a.splice(hit.i,0,roundPoint(hit.q))
      app.replace(a,hit.i);tool('pan');return
    }
    if(!app.editing()&&analysis){
      const issue=analysis.issues.find(q=>dist(analysis.route[q.index],local(u,v))*z<15)
      if(issue)return app.locate(issue.index,true)
    }
    const i=handle(u,v)
    if(i>=0)return app.select(i)
    if(analysis){
      const hit=closest(analysis.route,local(u,v))
      if(hit.d*z<23)app.locate(hit.i,false)
    }
  }
  canvas.onwheel=e=>{e.preventDefault();zoom(Math.exp(-clamp(e.deltaY,-200,200)*.0025),e.offsetX,e.offsetY)}
  canvas.onkeydown=e=>{
    if(!e.key.startsWith('Arrow'))return
    e.preventDefault();x+=((e.key==='ArrowRight')-(e.key==='ArrowLeft'))*65/z
    y+=((e.key==='ArrowUp')-(e.key==='ArrowDown'))*65/z;queue()
  }
  for(const id of ['pen','insert','pan'])$(id).onclick=()=>{app.edit();tool(id)}
  $('snap').onclick=()=>{
    snap=!snap;$('snap').setAttribute('aria-pressed',String(snap))
    app.tell(snap?'Straßenknoten rasten ein':'Freies Zeichnen')
  }
  $('plus').onclick=()=>zoom(1.7);$('minus').onclick=()=>zoom(1/1.7);$('fit').onclick=fit
  resize();fit();new ResizeObserver(resize).observe(canvas)
  return {tool,focus,fit,queue}
}
