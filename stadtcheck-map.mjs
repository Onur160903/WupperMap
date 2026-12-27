import {xy} from './network.mjs'

const ink='#071623',palette={pass:'#58d8bd',warn:'#ffb452',fail:'#ff7567'}
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b))
function terrain(lines){
  const path=new Path2D()
  for(const [x,y,...rest] of lines){
    path.moveTo(x,y)
    for(let i=0;i<rest.length;i+=2)path.lineTo(rest[i],rest[i+1])
  }
  return path
}

export function streetMap(canvas,net,sections,pick){
  const c=canvas.getContext('2d')
  const $=id=>document.getElementById(id)
  const land=terrain(net.parks),river=terrain(net.river),water=terrain(net.water),outline=terrain(net.outline)
  let l=Infinity,r=-Infinity,b=Infinity,t=-Infinity
  const lines=new Map(),layers=new Map(),marks=[]
  for(const row of sections){
    const points=row.ids.map(i=>xy(net,i))
    lines.set(row,points)
    const key=row.grid+row.status
    if(!layers.has(key))layers.set(key,{path:new Path2D(),status:row.status,
      left:Infinity,right:-Infinity,top:-Infinity,bottom:Infinity})
    const part=layers.get(key)
    part.path.moveTo(...points[0])
    for(const [x,y] of points){
      part.path.lineTo(x,y)
      part.left=Math.min(part.left,x);part.right=Math.max(part.right,x)
      part.bottom=Math.min(part.bottom,y);part.top=Math.max(part.top,y)
    }
    l=Math.min(l,part.left);r=Math.max(r,part.right)
    b=Math.min(b,part.bottom);t=Math.max(t,part.top)
    if(row.first)marks.push(row)
  }
  const initial=[(l+r)/2,(b+t)/2]
  const named=sections.filter(s=>!s.name.startsWith('OSM ')).sort((a,b)=>b.metres-a.metres)
  let centre=initial,level=1,row,filter,cell,peek,frame
  let zoom,px,py,drag
  const visible=item=>filter==='all'||item.status===filter
  const marked=item=>visible(item)&&(item.status==='fail'||filter==='warn'||level>=4)
  function draw(){
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w||!h||!row)return
    const ratio=Math.min(2,window.devicePixelRatio||1)
    canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio)
    c.scale(ratio,ratio)
    c.lineJoin=c.lineCap='round'
    c.fillStyle='#0b1c2a';c.fillRect(0,0,w,h)
    zoom=Math.min((w-24)/(r-l),(h-30)/(t-b))*level
    px=w/2-zoom*centre[0];py=h/2+zoom*centre[1]
    c.save()
    c.translate(px,py);c.scale(zoom,-zoom)
    c.fillStyle='#112e31';c.fill(land)
    c.fillStyle='#17516c';c.fill(water)
    c.strokeStyle='#287394';c.lineWidth=Math.max(2/zoom,15);c.stroke(river)
    c.strokeStyle='#6b8496';c.lineWidth=1/zoom;c.setLineDash([4/zoom,4/zoom]);c.stroke(outline)
    c.setLineDash([])
    const grid=peek??cell
    if(grid){
      const x=grid.x*1000,y=grid.y*1000
      c.fillStyle='#d2e7ff16';c.fillRect(x,y,1000,1000)
      c.strokeStyle='#c2d6ec';c.lineWidth=1.5/zoom;c.strokeRect(x,y,1000,1000)
    }
    for(const status of ['pass','warn','fail']){
      const active=visible({status})
      c.strokeStyle=active?palette[status]:'#365063'
      const thin=status==='pass'||!active
      c.globalAlpha=!active ? .58 : thin&&filter==='all' ? .64 : 1
      c.lineWidth=clamp(zoom*5,thin?1:status==='fail'?2:1.55,9)/zoom
      for(const p of layers.values()){
        if(p.status!==status||px+p.right*zoom<0||px+p.left*zoom>w||
          py-p.bottom*zoom<0||py-p.top*zoom>h)continue
        c.stroke(p.path)
      }
    }
    c.globalAlpha=1
    const pts=lines.get(row)
    c.beginPath();c.moveTo(...pts[0])
    for(const p of pts)c.lineTo(...p)
    for(const [weight,hue] of [[10,ink],[7,'white'],[4,palette[row.status]]]){
      c.lineWidth=weight/zoom;c.strokeStyle=hue;c.stroke()
    }
    c.restore()
    for(const status of ['warn','fail']){
      const radius=level<2?(w<500?2.1:2.8):level<6?4:6
      c.beginPath()
      for(const item of marks){
        if(!marked(item)||item.status!==status||item===row)continue
        const x=px+item.point[0]*zoom,y=py-item.point[1]*zoom
        if(x<0||x>w||y<0||y>h)continue
        c.moveTo(x+radius,y);c.arc(x,y,radius,0,Math.PI*2)
      }
      c.lineWidth=level<6?1:2;c.strokeStyle=ink;c.stroke()
      c.fillStyle=palette[status];c.fill()
    }
    const x=px+row.point[0]*zoom,y=py-row.point[1]*zoom
    if(level>=5){
      // Only label real, visible ways, longest first. Avoid covering fault
      // markers, the selected road name and the map controls with text.
      const used=new Set([row.name]),occupied=[[x-142,y-66,x+142,y+56]]
      for(const item of marks)if(marked(item)){
        const u=px+item.point[0]*zoom,v=py-item.point[1]*zoom
        if(u>0&&u<w&&v>0&&v<h)occupied.push([u-8,v-8,u+8,v+8])
      }
      c.font='750 12px Manrope';c.textAlign='center';c.textBaseline='middle'
      c.lineWidth=4;c.strokeStyle=ink;c.fillStyle='#d2e7ec'
      for(const item of named){
        if(item.metres*zoom<48||used.size>12)break
        if(!visible(item)||used.has(item.name))continue
        const u=px+item.centre[0]*zoom,v=py-item.centre[1]*zoom-12
        if(u<0||u>w||v<72||v>h-46)continue
        const half=c.measureText(item.name).width/2+8
        if(u-half<4||u+half>w-(v<186?72:4))continue
        if(occupied.some(([a,b,r,t])=>a<u+half&&b<v+11&&r>u-half&&t>v-11))continue
        c.strokeText(item.name,u,v);c.fillText(item.name,u,v)
        used.add(item.name)
        occupied.push([u-half,v-20,u+half,v+20])
      }
    }
    if(x>=0&&x<w&&y>=0&&y<h){
      c.beginPath();c.arc(x,y,10,0,Math.PI*2)
      c.fillStyle=palette[row.status];c.fill()
      c.strokeStyle='white';c.lineWidth=2;c.stroke()
      c.font='800 14px Manrope';c.textAlign='center';c.textBaseline='middle'
      c.fillStyle=ink;c.fillText(row.status==='pass'?'✓':'!',x,y)
      c.font='800 13px Manrope'
      const width=Math.min(c.measureText(row.name).width+22,w-88)
      const left=clamp(x-width/2,8,w-width-64),top=y<92?y+18:y-48
      c.beginPath();c.roundRect(left,top,width,29,6)
      c.fillStyle=ink;c.fill();c.strokeStyle=palette[row.status];c.lineWidth=1.5;c.stroke()
      c.fillStyle='white';c.fillText(row.name,left+width/2,top+14.5,width-12)
    }
    const unit=10**Math.floor(Math.log10(95/zoom))
    const distance=[5,2,1].find(m=>m*unit*zoom<=95)*unit
    $('scale').textContent=distance>=1000?distance/1000+' km':distance+' m'
    $('scale').style.width=distance*zoom+'px'
    $('minus').disabled=level===1
    $('plus').disabled=level===128
    $('reset').disabled=level===1&&!cell
  }
  function refresh(){
    if(!frame)frame=requestAnimationFrame(()=>{frame=null;draw()})
  }
  function nearest(u,v){
    const x=(u-px)/zoom,y=(py-v)/zoom
    let best,d=level<2?6:9
    for(const item of marks){
      if(!marked(item))continue
      const gap=Math.hypot(item.point[0]-x,item.point[1]-y)*zoom
      if(gap<d){best=item;d=gap}
    }
    if(best)return best
    d=12/zoom
    for(const [item,points] of lines){
      if(!visible(item))continue
      for(let i=1;i<points.length;i++){
        const [a,b]=points[i-1],[u,v]=points[i]
        if(x<Math.min(a,u)-d||x>Math.max(a,u)+d||y<Math.min(b,v)-d||y>Math.max(b,v)+d)continue
        const dx=u-a,dy=v-b
        const f=clamp(((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1),0,1)
        const gap=Math.hypot(x-a-dx*f,y-b-dy*f)
        if(gap<d){best=item;d=gap}
      }
    }
    return best
  }
  const bound=([x,y])=>[clamp(x,l,r),clamp(y,b,t)]
  function change(factor,point=centre){
    const next=clamp(level*factor,1,128)
    centre=next===1?initial:bound(point.map((p,i)=>p+(centre[i]-p)*level/next))
    level=next
    refresh()
  }
  canvas.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return
    canvas.setPointerCapture(e.pointerId)
    drag={x:e.clientX,y:e.clientY,centre}
  }
  canvas.onpointermove=e=>{
    if(!drag||!e.isPrimary)return
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y
    if(!drag.moved&&Math.hypot(dx,dy)<5)return
    drag.moved=true
    if(level>1){
      centre=bound([drag.centre[0]-dx/zoom,drag.centre[1]+dy/zoom])
      refresh()
    }
  }
  canvas.onpointerup=e=>{
    if(!drag||!e.isPrimary)return
    if(!drag.moved){
      const next=nearest(e.offsetX,e.offsetY)
      if(next)pick(next)
    }
    drag=null
  }
  canvas.onpointercancel=()=>{drag=null}
  canvas.onwheel=e=>{
    if(e.ctrlKey||!e.deltaY)return
    e.preventDefault()
    change(e.deltaY<0?1.5:1/1.5,[(e.offsetX-px)/zoom,(py-e.offsetY)/zoom])
  }
  $('plus').onclick=()=>change(2)
  $('minus').onclick=()=>change(.5)
  $('locate').onclick=()=>{centre=row.point;level=48;refresh()}
  new ResizeObserver(refresh).observe(canvas)
  document.fonts.ready.then(refresh)
  return {
    preview(target){peek=target;refresh()},
    show(selected,key,target,mode){
      row=selected;filter=key;cell=target;peek=null
      if(mode==='city'){centre=initial;level=1}
      if(mode==='street'){centre=row.point;level=48}
      if(mode==='grid'){centre=[cell.x*1000+500,cell.y*1000+500];level=13}
      refresh()
    }
  }
}
