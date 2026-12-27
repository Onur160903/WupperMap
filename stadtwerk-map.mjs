import {road,major,xy} from './network.mjs'
import {vehicles} from './fahrzeugtest-core.mjs'
import {wheels} from './trial.mjs'
import {num,wheelNames,errors} from './stadtwerk-player.mjs'

const $=id=>document.getElementById(id)
const clamp=(v,l,h)=>Math.max(l,Math.min(v,h))

// Group short, local shapes once. A playback tick only redraws the vehicle.
// Streets are measured in metres and the canvas uses north up.
function atlas(net){
  const paths={},labels=new Map(),lots=new Map()
  function append(path,points,start=0){
    path.moveTo(points[start],points[start+1])
    for(let i=start+2;i<points.length;i+=2)path.lineTo(points[i],points[i+1])
  }
  for(const key of ['parks','water','river','rail','local','arterial']){
    paths[key]=new Path2D()
    for(const shape of net[key]||[])append(paths[key],shape)
  }
  for(const w of net.roads.filter(road)){
    const [name,,,,ids]=w
    append(paths[major(w)?'arterial':'local'],ids.flatMap(id=>xy(net,id)))
    if(name&&ids.length>(labels.get(name)?.len??0))labels.set(name,{pos:xy(net,ids[ids.length>>1]),len:ids.length})
  }
  for(const block of net.blocks){
    const id=Math.floor(block[1]/250)*1000+Math.floor(block[2]/250)
    if(!lots.has(id))lots.set(id,new Path2D())
    append(lots.get(id),block,1)
    lots.get(id).closePath()
  }
  return (ctx,to,w,h,x,y,z,ignored)=>{
    ctx.fillStyle='#102236'
    ctx.fillRect(0,0,w,h)
    ctx.save()
    ctx.translate(...to([0,0]))
    ctx.scale(z,-z)
    ctx.lineJoin='round'
    const stroke=(k,color,size)=>{
      ctx.strokeStyle=color;ctx.lineWidth=size;ctx.stroke(paths[k])
    }
    ctx.fillStyle='#183d3d';ctx.fill(paths.parks)
    ctx.fillStyle='#12628f';ctx.fill(paths.water)
    stroke('river','#1873aa',Math.max(14,2/z))
    stroke('rail','#475164',Math.max(3,1/z))
    if(z>.11){
      ctx.fillStyle='#293e54';ctx.strokeStyle='#405770';ctx.lineWidth=1/z
      for(let i=Math.floor((x-w/2/z)/250)-1;i<=Math.ceil((x+w/2/z)/250)+1;i++){
        for(let j=Math.floor((y-h/2/z)/250)-1;j<=Math.ceil((y+h/2/z)/250)+1;j++){
          const path=lots.get(i*1000+j)
          if(path){ctx.fill(path);if(z>.56)ctx.stroke(path)}
        }
      }
    }
    for(const [k,size,c] of [['local',5,'#40586e'],['arterial',9,'#667b90']]){
      stroke(k,'#102236',Math.max(1.7/z,size+2))
      stroke(k,c,Math.max((k==='local'?.85:1.75)/z,size))
    }
    ctx.restore()
    if(z<.065)return
    const used=[]
    ctx.fillStyle='#bacbd9';ctx.strokeStyle='#102236';ctx.lineWidth=3
    ctx.font='600 12px Manrope,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle'
    for(const [name,{pos}] of labels){
      if(ignored===name)continue
      const [u,v]=to(pos)
      if(u<0||u>w||v<70||v>h-65)continue
      const radius=ctx.measureText(name).width*.5+16
      if(u<radius||u>w-radius||used.some(([a,b,r])=>Math.abs(u-a)<r+radius&&Math.abs(v-b)<36))continue
      used.push([u,v,radius])
      ctx.strokeText(name,u,v);ctx.fillText(name,u,v)
    }
  }
}

function vehicle(ctx,position,frame,z,profile,offset,tipAt){
  const [, , , ,yaw,,missing]=frame,p=vehicles[profile]
  const scale=clamp(z,10,50)
  const half=p.width/2,tip=p.length/2
  ctx.save()
  ctx.translate(...position)
  ctx.rotate(yaw)
  ctx.translate(offset*z,0)
  ctx.scale(scale,scale)
  function box(x,y,w,h,r,fill,line,width=.06){
    ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=fill;ctx.fill()
    if(line){ctx.strokeStyle=line;ctx.lineWidth=width;ctx.stroke()}
  }
  box(-half-.14,-tip-.11,p.width+.28,p.length+.26,.45,'#091625a0')
  box(-half,-tip,p.width,p.length,.36,'#ff852c','#071829',.11)
  box(-half+.16,-tip+.05,p.width-.32,.11,.05,'#ffe196')
  box(-half+.15,-tip*.56,p.width-.3,tip*1.14,.28,'#152c41','#98411d')
  box(-half+.24,-tip*.28,p.width-.48,tip*.67,.12,'#ff9b43','#ffc475')
  for(const side of [-1,1]){
    box(side*half-.11,-tip*.49,.22,.11,.05,'#ff9d54')
    box(side*(half-.35)-.18,-tip+.08,.36,.15,.06,'#fffada')
    box(side*(half-.35)-.19,tip-.22,.38,.16,.06,'#df292b','#8b2437')
  }
  for(let i=0;i<4;i++){
    const u=(i%2?1:-1)*p.trackWidth/2,v=(i<2?-1:1)*p.wheelbase/2
    const bad=missing.includes(wheels[i])
    box(u-.15,v-.35,.30,.70,.075,bad?'#f6362a':'#0a161c',bad?'#fff':'#94efed',.065)
    if(bad){
      ctx.beginPath();ctx.arc(u,v,.46,0,Math.PI*2);ctx.strokeStyle='#fff';ctx.lineWidth=.09;ctx.stroke()
      ctx.strokeStyle='#e42921';ctx.lineWidth=.055;ctx.stroke()
    }
  }
  ctx.restore()
  if(!tipAt?.wheel)return
  const i=wheels.indexOf(tipAt.wheel)
  const a=offset*z+(i%2?1:-1)*p.trackWidth/2*scale,b=(i<2?-1:1)*p.wheelbase/2*scale
  return [position[0]+a*Math.cos(yaw)-b*Math.sin(yaw),position[1]+a*Math.sin(yaw)+b*Math.cos(yaw),...position]
}
function callout(ctx,[u,v,cx,cy],event,w,h){
  if(u<0||u>w||v<0||v>h)return
  const error=event.code
  const detail=event.hit!=null&&event.reference!=null?num((event.hit-event.reference)*100,1)+' cm':errors[error]||'Außerhalb'
  const color=error?'#ff9b7a':'#64edd8'
  const width=124,height=57
  const right=u<width+46?true:w-u<width+46?false:u>cx
  const x=clamp(right?u+68:u-width-68,7,w-width-7)
  const up=v<height+102?false:h-v<height+102?true:v<cy
  const y=clamp(up?v-height-48:v+48,63,h-height-72)
  ctx.save()
  ctx.lineWidth=1.6;ctx.strokeStyle=color
  ctx.beginPath();ctx.moveTo(u,v)
  ctx.lineTo(right?x-15:x+width+15,y+height/2)
  ctx.lineTo(right?x:x+width,y+height/2)
  ctx.stroke()
  ctx.beginPath();ctx.arc(u,v,4,0,Math.PI*2);ctx.fillStyle=color;ctx.fill()
  ctx.beginPath();ctx.roundRect(x,y,width,height,5)
  ctx.fillStyle='#071a2a';ctx.fill();ctx.stroke()
  ctx.textAlign='left';ctx.textBaseline='middle'
  ctx.font='700 13px Manrope,sans-serif';ctx.fillStyle='#fff'
  ctx.fillText(wheelNames[event.wheel],x+10,y+17)
  ctx.font='500 13px Plex,monospace';ctx.fillStyle=color
  ctx.fillText(detail,x+10,y+39,width-18)
  ctx.restore()
}

export function mapView(net,select){
  const canvas=$('canvas'),ctx=canvas.getContext('2d')
  const image=document.createElement('canvas'),bg=image.getContext('2d'),paint=atlas(net)
  let x=0,y=0,z=.1,w,h,ratio,scene,frame,drag,queued=false,anchor,incident
  const to=([a,b])=>[w/2+(a-x)*z,h/2-(b-y)*z]
  const from=([u,v])=>[x+(u-w/2)/z,y-(v-h/2)/z]
  function marker(p,fill,r,label=''){
    const [u,v]=to(p)
    bg.beginPath();bg.arc(u,v,r,0,Math.PI*2);bg.fillStyle=fill;bg.fill()
    bg.strokeStyle='#122031';bg.lineWidth=1.6;bg.stroke()
    if(label){
      bg.font='bold 13px Manrope,sans-serif';bg.textAlign='center';bg.textBaseline='middle'
      bg.fillStyle='#101a22';bg.fillText(label,u,v)
    }
  }
  function show(){
    if(!scene||!frame||!w)return
    ctx.setTransform(1,0,0,1,0,0)
    ctx.drawImage(image,0,0)
    ctx.setTransform(ratio,0,0,ratio,0,0)
    const point=vehicle(ctx,to([frame[2],frame[3]]),frame,z,scene.profile,scene.offset,incident)
    if(point)callout(ctx,point,incident,w,h)
  }
  function draw(){
    queued=false
    if(!w||!scene)return
    bg.setTransform(ratio,0,0,ratio,0,0)
    paint(bg,to,w,h,x,y,z,scene.name)
    const {points,width,events,nearby,changed}=scene
    for(const p of nearby)marker([p.x,p.y],p.choice?'#73ead5':'#ffd788',z>.14?6:3)
    bg.lineJoin=bg.lineCap='round'
    const breadth=Math.max(width*z,6)
    const color=changed?'#16867e':'#285cd2'
    if(z>1.3){
      bg.fillStyle=color;bg.lineWidth=.85
      bg.strokeStyle=z>2?'#ffffff36':color
      for(const [a,b,c] of scene.triangles){
        const [u,v]=to(a)
        const margin=z*12
        if(u< -margin||u>w+margin||v< -margin||v>h+margin)continue
        bg.beginPath();bg.moveTo(u,v);bg.lineTo(...to(b));bg.lineTo(...to(c));bg.closePath()
        bg.fill();bg.stroke()
      }
    }
    bg.beginPath()
    for(const p of points)bg.lineTo(...to(p))
    if(z<=1.3){
      bg.lineWidth=breadth+4;bg.strokeStyle='#0c2435';bg.stroke()
      bg.lineWidth=breadth;bg.strokeStyle=color;bg.stroke()
    }
    bg.lineWidth=Math.min(3,breadth/3);bg.strokeStyle='#c9f8ff'
    if(z>1)bg.setLineDash([4*z,3*z])
    bg.stroke();bg.setLineDash([])
    for(const e of events)marker([e.x,e.y],e.wheel||e.code==='STOP'?'#ff8b67':'#ffce67',5)
    marker(points[0],'#fff',12,'A');marker(points.at(-1),'#fff',12,'B')
    if(anchor)marker(anchor,'#ffdc62',15,'A')
    const metres=[1,2,5,10,20,50,100,200,500,1000,2000,5000].findLast(m=>m*z<85)||1
    $('scale').style.width=metres*z+'px'
    $('scale').textContent=metres>=1000?metres/1000+' km':metres+' m'
    show()
  }
  function schedule(){
    if(!queued){queued=true;requestAnimationFrame(draw)}
  }
  function fit(){
    if(!scene||!w)return
    let l=Infinity,r=-Infinity,b=Infinity,t=-Infinity
    for(const [a,d] of scene.points){l=Math.min(l,a);r=Math.max(r,a);b=Math.min(b,d);t=Math.max(t,d)}
    x=(l+r)/2;y=(b+t)/2
    z=Math.min((w-105)/(r-l||1),(h-148)/(t-b||1),10)
    schedule()
  }
  function city(){x=12100;y=11900;z=Math.min((w-45)/22000,(h-100)/15000);schedule()}
  function focus(){x=frame[2];y=frame[3];z=30;schedule()}
  function zoom(factor,u=w/2,v=h/2){
    const [a,b]=from([u,v])
    z=clamp(z*factor,.005,50)
    x=a-(u-w/2)/z;y=b+(v-h/2)/z
    schedule()
  }
  $('plus').onclick=()=>zoom(1.7)
  $('minus').onclick=()=>zoom(1/1.7)
  $('fit').onclick=fit;$('city').onclick=city;$('wheel').onclick=focus
  canvas.onwheel=e=>{e.preventDefault();zoom(e.deltaY<0?1.35:1/1.35,e.offsetX,e.offsetY)}
  canvas.onpointerdown=e=>{
    if(!e.isPrimary)return
    drag={u:e.offsetX,v:e.offsetY,x,y,moved:false};canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove=e=>{
    if(!drag||!e.isPrimary)return
    const du=e.offsetX-drag.u,dv=e.offsetY-drag.v
    if(!drag.moved&&Math.hypot(du,dv)<4)return
    drag.moved=true
    x=drag.x-du/z;y=drag.y+dv/z;schedule()
  }
  canvas.onpointerup=e=>{
    if(!drag||!e.isPrimary)return
    if(!drag.moved)select(...from([e.offsetX,e.offsetY]),z)
    drag=null
  }
  canvas.onpointercancel=()=>{drag=null}
  new ResizeObserver(()=>{
    w=canvas.clientWidth;h=canvas.clientHeight;ratio=Math.min(devicePixelRatio,2)
    if(!w||!h)return
    canvas.width=image.width=Math.round(w*ratio)
    canvas.height=image.height=Math.round(h*ratio)
    fit()
  }).observe(canvas)
  return {
    set(data,at,refit=true){scene=data;frame=at;anchor=null;if(refit)fit();else schedule()},
    tick(at,marker){
      frame=at;incident=marker
      const [u,v]=to([at[2],at[3]])
      if(u<40||v<40||u>w-40||v>h-40){x=at[2];y=at[3];schedule()}
      else show()
    },
    anchor(point){anchor=point;schedule()},
    city,fit,focus
  }
}
