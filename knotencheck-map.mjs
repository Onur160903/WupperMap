const pass='#60e6c6',open='#ff8c80',covered='#ffbd75'

export function drawPlan(canvas,site,move,frames,index,showAll){
  const {clientWidth:w,clientHeight:h}=canvas
  if(!w||!h)return
  const ctx=canvas.getContext('2d'),dpr=Math.min(devicePixelRatio,2)
  canvas.width=w*dpr
  canvas.height=h*dpr
  const scale=Math.min(w-32,h-86)/20
  document.getElementById('scale').style.width=2*scale+'px'
  ctx.setTransform(dpr,0,0,dpr,0,0)
  ctx.fillStyle='#0a1724'
  ctx.fillRect(0,0,w,h)
  ctx.translate(w/2,h/2+13)
  ctx.scale(scale,scale)
  const line=(points,colour,width=1,dash=[])=>{
    ctx.beginPath()
    for(const [x,y] of points)ctx.lineTo(x,y)
    ctx.strokeStyle=colour
    ctx.lineWidth=width/scale
    ctx.setLineDash(dash)
    ctx.stroke()
    ctx.setLineDash([])
  }
  const circle=(x,y,r,fill,stroke,width=1)=>{
    ctx.beginPath()
    ctx.arc(x,y,r,0,2*Math.PI)
    if(fill){ctx.fillStyle=fill;ctx.fill()}
    if(stroke){ctx.lineWidth=width/scale;ctx.strokeStyle=stroke;ctx.stroke()}
  }
  for(let i=-Math.ceil(w/scale);i<=w/scale;i+=1)line([[i,-20],[i,20]],'#152638')
  for(let i=-20;i<=20;i++)line([[-60,i],[60,i]],'#152638')
  const local=([x,y])=>[x-site.x,site.y-y]
  const active=a=>a.label===move.from||a.label===move.to
  const ordered=[...site.arms].sort((a,b)=>Number(active(a))-Number(active(b)))
  for(const a of ordered){
    if(!showAll&&!active(a))continue
    ctx.beginPath()
    for(const tri of a.triangles){
      ctx.moveTo(...local(tri[0]))
      ctx.lineTo(...local(tri[1]))
      ctx.lineTo(...local(tri[2]))
      ctx.closePath()
    }
    ctx.fillStyle=active(a)?'#30475c':'#203446'
    ctx.fill()
  }
  for(const a of ordered){
    const colour=active(a)?'#8ba8bf':showAll?'#627d94':'#33465a'
    for(const side of [0,1])line(a.edges.map(e=>local(e[side])),colour,1.3,active(a)||showAll?[]:[.32,.22])
    line(a.edges.map(([p,q])=>local([(p[0]+q[0])/2,(p[1]+q[1])/2])),colour,1.3,[.9,.45])
  }
  ctx.setLineDash([.16,.22])
  circle(0,0,3,null,'#c9daf595',1.4)
  ctx.setLineDash([])
  if(Math.max(move.seam.leftOpen,move.seam.rightOpen)>.001){
    line(move.seam.chord,'#211934',7)
    line(move.seam.chord,'#d5a5ff',3)
    for(const [x,y] of move.seam.chord)circle(x,y,.2,'#d5a5ff','#211934',1.5)
  }
  const path=frames.map(f=>[f.x,f.y])
  line(path,'#07252b',5)
  line(path,pass,2.4)
  for(const f of frames){
    for(const p of f.probes)if(p.pair===null)
      circle(...local([p.east,p.north]),.16,p.all===null?open:covered,'#09131f')
  }
  const arrow=(f,size)=>{
    ctx.save()
    ctx.translate(f.x,f.y)
    ctx.rotate(f.yaw)
    line([[-size,size/2],[0,-size/2],[size,size/2]],pass,3)
    ctx.restore()
  }
  arrow(frames[3],.38)
  arrow(frames.at(-1),.38)
  const f=frames[index]
  ctx.save()
  ctx.translate(f.x,f.y)
  ctx.rotate(f.yaw)
  ctx.beginPath()
  ctx.roundRect(-.9,-2,1.8,4,.34)
  ctx.lineWidth=1.6/scale
  ctx.strokeStyle='#c8fffa'
  ctx.fillStyle='#123332e6'
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle='#61b7b6'
  ctx.fillRect(-.6,-1.2,1.2,.6)
  ctx.fillRect(-.6,.93,1.2,.36)
  line([[-.4,-1.78],[.4,-1.78]],'#fff',2.4)
  ctx.restore()
  for(const p of f.probes){
    const coords=local([p.east,p.north])
    if(p.pair===null)circle(...coords,.55,null,p.all===null?open:covered,2)
    circle(...coords,Math.max(.26,4/scale),p.all===null?open:p.pair===null?covered:pass,'#08121d',1.7)
  }
  // Keep the labels clear of one another when a road forks at a small angle.
  const labels=[],radius=15/scale
  for(const a of ordered){
    const ends=a.edges.map(([p,q])=>local([(p[0]+q[0])/2,(p[1]+q[1])/2]))
    let [x,y]=ends.find(p=>Math.hypot(...p)>=8)??ends.at(-1)
    const length=Math.hypot(x,y)||1
    let angle=Math.atan2(y/length,x/length)
    for(let n=0;n<36;n++,angle+=.14){
      x=Math.cos(angle)*9
      y=Math.sin(angle)*9
      if(labels.every(p=>Math.hypot(x-p[0],y-p[1])>2.2*radius))break
    }
    labels.push([x,y])
    circle(x,y,radius,active(a)?pass:'#172536',active(a)?'#0d202a':'#a2b9cb',1.8)
    ctx.font='800 '+(14/scale)+'px Archivo, sans-serif'
    ctx.textAlign='center'
    ctx.textBaseline='middle'
    ctx.fillStyle=active(a)?'#09251e':'#f4faff'
    ctx.fillText(a.label,x,y)
  }
}
