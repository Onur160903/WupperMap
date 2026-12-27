import {car} from './radbild.mjs'
import {wheels} from './trial.mjs'

const orange='#ff933d',sky='#a2e8ff',red='#ff5f43',mint='#99f7c9'
function canvas2d(el){
  const w=el.clientWidth,h=el.clientHeight,dpr=Math.min(devicePixelRatio||1,2)
  if(el.width!==Math.round(w*dpr)||el.height!==Math.round(h*dpr)){
    el.width=Math.round(w*dpr);el.height=Math.round(h*dpr)
  }
  const c=el.getContext('2d')
  c.setTransform(dpr,0,0,dpr,0,0)
  c.clearRect(0,0,w,h)
  return [c,w,h]
}

function path(points){
  const line=new Path2D()
  for(const [x,y] of points)line.lineTo(x,y)
  return line
}

// Generate aggregate once. The repeating pattern is fixed to world space
// when panning. A thin overlap avoids antialiasing pinholes between cells.
function aggregate(c){
  const tile=document.createElement('canvas')
  tile.width=tile.height=144
  const g=tile.getContext('2d'),image=g.createImageData(144,144)
  let seed=812
  for(let i=0;i<image.data.length;i+=4){
    seed=Math.imul(seed,1664525)+1013904223|0
    const grit=44+(seed>>>27)
    image.data.set([grit,grit+3,grit+6,255],i)
  }
  g.putImageData(image,0,0)
  const pattern=c.createPattern(tile,'repeat')
  pattern.setTransform(new DOMMatrix().scale(.024))
  return pattern
}

function road(a){
  const triangles=a.triangles.map(tri=>{const p=path(tri);p.closePath();return p})
  const edges=[0,1].map(i=>path(a.edges.map(e=>e[i])))
  const stripe=new Path2D()
  for(const i of [0,1]){
    let length=0
    for(let k=1;k<a.edges.length;k++){
      const p=a.edges[k-1][i],q=a.edges[k][i]
      const dx=q[0]-p[0],dy=q[1]-p[1],d=Math.hypot(dx,dy)
      const space=.82
      for(let s=Math.ceil(length/space)*space;s<length+d;s+=space){
        if(Math.round(s/space)%2)continue
        const u=(s-length)/d,v=Math.min(1,(s-length+space)/d)
        stripe.moveTo(p[0]+u*dx,p[1]+u*dy)
        stripe.lineTo(p[0]+v*dx,p[1]+v*dy)
      }
      length+=d
    }
  }
  return {triangles,edges,stripe,center:path(a.route)}
}
const circle=(c,x,y,r,color,outline,width=1.5)=>{
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill()
  if(outline){c.strokeStyle=outline;c.lineWidth=width;c.stroke()}
}
function ground(c,geometry,pattern,scale,wire){
  c.lineJoin='round'
  c.lineWidth=.27;c.strokeStyle='#0c1012'
  for(const line of geometry.edges)c.stroke(line)
  c.fillStyle=c.strokeStyle=pattern
  c.lineWidth=1/scale
  for(const t of geometry.triangles){c.fill(t);c.stroke(t)}
  if(wire){
    c.strokeStyle='#b9daef70'
    for(const t of geometry.triangles)c.stroke(t)
  }
  c.lineWidth=.115;c.strokeStyle='#e7e5d6'
  for(const e of geometry.edges)c.stroke(e)
  c.strokeStyle='#a1a39e';c.lineWidth=.21;c.stroke(geometry.stripe)
  c.lineWidth=.08;c.strokeStyle='#efeede9f';c.setLineDash([.95,1.36]);c.stroke(geometry.center);c.setLineDash([])
}
function ghost(c,frame,project,scale){
  c.save()
  c.translate(...project(frame));c.rotate(frame.yaw)
  c.filter='grayscale(1)'
  c.globalAlpha=.5
  car(c,scale,frame.steer)
  c.filter='none'
  c.globalAlpha=1
  c.scale(scale,scale);c.lineWidth=1.8/scale;c.strokeStyle=sky;c.fillStyle='#78d1ff38'
  c.beginPath();c.roundRect(-.99,-2.16,1.98,4.38,.36);c.fill();c.stroke()
  c.restore()
}

function dots(c,f,project,scale,w,h,selected,ghost=false){
  const radius=Math.min(6,Math.max(3,scale*.103))
  const [cx,cy]=project(f)
  for(const [k,p] of f.hits.entries()){
    if(ghost&&!p.code)continue
    const [x,y]=project(p)
    const color=p.code?red:p.reference===null?'#aab4bf':mint
    circle(c,x,y,radius,color,'#16191d',1.8)
    if(k===selected||p.code)circle(c,x,y,radius+5,'transparent','#ffe9dc',2)
    if(!p.code)continue
    // Both front wheels can fail at once. Place each caption outwards from
    // the car, with extra lateral clearance even on a narrow phone.
    const [ox,oy]=project(f.hits[k^1])
    const dx=x-cx+x-ox,dy=y-cy+y-oy,d=Math.hypot(dx,dy)
    const ex=Math.max(-w/2+18,Math.min(w/2-18,x+dx*40/d))
    const ey=Math.max(-h/2+12,Math.min(h/2-12,y+dy*40/d))
    const len=Math.hypot(ex-x,ey-y)
    if(len<18||Math.abs(x)>w/2||Math.abs(y)>h/2)continue
    c.beginPath();c.moveTo(x+(ex-x)*(radius+5)/len,y+(ey-y)*(radius+5)/len);c.lineTo(ex,ey)
    c.strokeStyle='#fff5da';c.lineWidth=1.5;c.stroke()
    c.fillStyle='#8c1f11';c.fillRect(ex-13,ey-10,26,20)
    c.textAlign='center';c.font='500 12px Plex, monospace';c.fillStyle='#fff';c.fillText(wheels[k],ex,ey+4)
  }
}

function scene(c,x,w,h,track,a,b,mode,wire,pattern,selected){
  c.save()
  c.beginPath();c.rect(x,0,w,h);c.clip()
  c.fillStyle='#1b2225';c.fillRect(x,0,w,h)
  const manual=mode==='manual',single=mode!=='split'
  const separation=manual?0:Math.hypot(a.x-b.x,a.y-b.y)
  const scale=Math.min(w/(single?12:7.15),h/(manual?10.5:9.25))
  // Match panning exactly across both panes until the original car stops.
  // A remains in view then. B and the ghost view follow the repaired lap.
  const follow=single||x?b:a
  const mix=manual?0:Math.min(1,Math.max(0,(4-separation)/1.6))
  const peer=follow===a?b:a,weight=.5*mix*mix*(3-2*mix)
  const cx=follow.x+(peer.x-follow.x)*weight,cy=follow.y+(peer.y-follow.y)*weight
  const yaw=manual?b.yaw:0,cs=Math.cos(yaw),sn=Math.sin(yaw)
  const project=p=>[((p.x-cx)*cs-(p.y-cy)*sn)*scale,-((p.x-cx)*sn+(p.y-cy)*cs)*scale]
  c.translate(x+w/2,h*(manual?.62:.5))
  c.save()
  c.scale(scale,-scale);c.rotate(yaw);c.translate(-cx,-cy)
  const radius=Math.ceil((w+h)/scale)
  c.fillStyle='#52636a'
  for(let i=Math.floor(cx)-radius;i<=cx+radius;i++)for(let j=Math.floor(cy)-radius;j<=cy+radius;j++)
    c.fillRect(i,j,1.5/scale,1.5/scale)
  ground(c,track,pattern,scale,wire)
  c.restore()
  if(mode==='ghost'&&separation<20)ghost(c,a,project,scale)
  c.save();c.translate(...project(follow));c.rotate(follow.yaw-yaw)
  car(c,scale,follow.steer)
  c.restore()
  dots(c,follow,project,scale,w,h,selected)
  if(mode==='ghost'&&separation<20)dots(c,a,project,scale,w,h,selected,true)
  c.restore()
  const targets=[]
  function collect(frame,onlyFaults=false){
    frame.hits.forEach((p,i)=>{
      if(onlyFaults&&!p.code)return
      const [u,v]=project(p)
      if(Math.abs(u)<=w/2)targets.push({x:x+w/2+u,y:h*(manual?.62:.5)+v,i})
    })
  }
  collect(follow)
  if(mode==='ghost'&&separation<20)collect(a,true)
  return targets
}

function mini(el,track,apex,a,b,mode){
  const [c,w,h]=canvas2d(el)
  const angle=Math.atan2(apex[1]-track[0][1],apex[0]-track[0][0])
  const co=Math.cos(angle),si=Math.sin(angle)
  const rotate=([x,y])=>[x*co+y*si,x*si-y*co]
  const points=track.map(rotate)
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1])
  const left=Math.min(...xs),top=Math.min(...ys),width=Math.max(...xs)-left,height=Math.max(...ys)-top
  const scale=Math.min((w-45)/width,(h-40)/height)
  const fit=([x,y])=>[(x-left-width/2)*scale+w/2,(y-top-height/2)*scale+h/2]
  c.lineCap=c.lineJoin='round'
  c.lineWidth=5;c.strokeStyle='#a7b0b4';c.stroke(path(points.map(fit)))
  c.lineWidth=2;c.strokeStyle='#171d21';c.stroke(path(points.map(fit)))
  c.font='500 11px Plex, monospace';c.fillStyle='#465154'
  c.textAlign='left';c.fillText('START',12,h-10)
  c.textAlign='right';c.fillText('KEHRE',w-12,18)
  const [sx,sy]=fit(points[0])
  c.fillStyle='#151819';c.fillRect(sx-4,sy-4,8,8)
  for(const [f,color,r] of mode==='manual'?[[b,orange,6]]:[[a,sky,9],[b,orange,5]])
    circle(c,...fit(rotate([f.x,f.y])),r,color,'#16191d')
}

export function viewer(result,canvas,map,onSelect){
  const orig=road(result.before),joined=road(result.after)
  const pattern=aggregate(canvas.getContext('2d'))
  const route=result.after.route,apex=route.find(p=>p[3]===result.apex)
  let targets=[]
  const pick=e=>{
    let best=22,nearest=null
    for(const {x,y,i} of targets){
      const distance=Math.hypot(e.offsetX-x,e.offsetY-y)
      if(distance<best){nearest=i;best=distance}
    }
    return nearest
  }
  canvas.onpointermove=e=>{canvas.style.cursor=pick(e)===null?'default':'pointer'}
  canvas.onclick=e=>{
    const i=pick(e)
    if(i!==null)onSelect(i)
  }
  // Rotate the narrow loop for legibility but include the whole return leg.
  return (a,b,mode,wire,selected)=>{
    const [c,w,h]=canvas2d(canvas)
    if(!w||!h)return
    if(mode==='split'){
      targets=scene(c,0,w/2,h,orig,a,b,mode,wire,pattern,selected)
      targets.push(...scene(c,w/2,w/2,h,joined,a,b,mode,wire,pattern,selected))
      c.fillStyle='#f8f8f3';c.fillRect(w/2-1,0,2,h)
    }else targets=scene(c,0,w,h,joined,a,b,mode,wire,pattern,selected)
    mini(map,route,apex,a,b,mode)
  }
}
