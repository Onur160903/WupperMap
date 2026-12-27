import {catalogue,lookup,pickRoad,startOn,streetName} from './freifahrt-weg.mjs'

const $=id=>document.getElementById(id)
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b))
const wards=[['Elberfeld',10767,11923],['Barmen',14439,13612],['Vohwinkel',5042,9289],
  ['Cronenberg',9367,6284],['Ronsdorf',14316,8608],['Beyenburg',21352,10777],
  ['Langerfeld',18077,13969],['Uellendahl',11267,15137],['Sonnborn',7099,10459],['Oberbarmen',15979,13797]]

function path(points){
  const line=new Path2D()
  line.moveTo(...points[0])
  for(let i=1;i<points.length;i++)line.lineTo(...points[i])
  return line
}
function flat(polygons){
  const p=new Path2D()
  for(const a of polygons){
    p.moveTo(a[0],a[1])
    for(let i=2;i<a.length;i+=2)p.lineTo(a[i],a[i+1])
    p.closePath()
  }
  return p
}
function linework(roads){
  const main=new Path2D(),local=new Path2D()
  for(const s of roads){
    const p=s.major?main:local
    p.moveTo(...s.a);p.lineTo(...s.b)
  }
  return {main,local}
}
export function cartography(city){
  let overview
  // Use the same metre grid as the physics so a hit and its marker coincide.
  return (canvas,{x,y,scale},car,plan,selected,hit,full=false)=>{
    const ctx=canvas.getContext('2d')
    const ratio=Math.min(2,window.devicePixelRatio),w=canvas.clientWidth,h=canvas.clientHeight
    if(!w||!h)return
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
      canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio)
    }
    const r=Math.hypot(w,h)/scale/2
    const sx=t=>w/2+(t-x)*scale,sy=t=>h/2-(t-y)*scale
    const stroke=(p,c,width)=>{ctx.strokeStyle=c;ctx.lineWidth=width/scale;ctx.stroke(p)}
    const paint=(p,c)=>{ctx.fillStyle=c;ctx.fill(p)}
    ctx.setTransform(ratio,0,0,ratio,0,0)
    ctx.fillStyle='#13242e';ctx.fillRect(0,0,w,h)
    ctx.save()
    ctx.translate(w/2,h/2);ctx.scale(scale,-scale);ctx.translate(-x,-y)
    ctx.lineJoin='round';ctx.lineCap='round'
    let layer
    if(r>1050){
      overview??={...linework([...city.ways.values()].flat()),parks:flat(city.net.parks),water:flat(city.net.water)}
      layer=overview
    }else{
      const data=city.near(x,y,r),land=city.land(x,y,r)
      layer={...linework(data.roads),parks:flat(land.parks),water:flat(land.water),data}
    }
    paint(layer.parks,'#1a403b');paint(layer.water,'#18709c')
    if(layer.data)for(const b of layer.data.buildings)paint(path(b.ring),'#334452')
    stroke(layer.local,'#738896',Math.max(.7,5.6*scale))
    stroke(layer.main,'#cad2cf',Math.max(1.35,8*scale))
    if(layer.data&&scale>.34){
      for(const rail of layer.data.rails)stroke(path([rail.a,rail.b]),'#ffdc55',Math.max(1.9,scale*.16))
    }
    if(selected)for(const s of city.ways.get(selected.road.way))stroke(path([s.a,s.b]),'#58dbcd',Math.max(3,scale*4))
    if(plan){
      const route=path(plan.points)
      stroke(route,'#183b43',6);stroke(route,'#52ffe2',3.5)
    }
    if(car.traffic&&scale>.34){
      for(const a of car.traffic.vehicles){
        ctx.save();ctx.translate(a.x,a.y);ctx.rotate(-a.yaw)
        ctx.fillStyle=a.parked?'#53677a':'#225692'
        ctx.fillRect(-1,-2.16,2,4.32)
        ctx.strokeStyle=a.parked?'#9dacb4':'#e6f4ff';ctx.lineWidth=1/scale
        ctx.strokeRect(-1,-2.16,2,4.32);ctx.restore()
      }
      for(const l of car.traffic.lights){
        ctx.beginPath();ctx.arc(l.x,l.y,Math.max(.32,2.4/scale),0,2*Math.PI)
        ctx.fillStyle={green:'#61ffc7',amber:'#ffcc50',red:'#f95055'}[l.color];ctx.fill()
        ctx.lineWidth=1/scale;ctx.strokeStyle='#18242d';ctx.stroke()
      }
    }
    ctx.restore()
    if(full){
      const placed=[]
      ctx.font='650 13px Archivo, sans-serif';ctx.textAlign='center';ctx.lineWidth=4;ctx.lineJoin='round'
      const label=(title,x,y)=>{
        const radius=ctx.measureText(title).width/2+6
        if(x<radius||x>w-radius||y<18||y>h-9||
          (x-radius<68&&y<205&&w>680)||(x-radius<120&&y<114&&w<=680)||
          (x+radius>w-128&&y>h-36)||placed.some(p=>Math.abs(p.x-x)<radius+p.radius&&Math.abs(p.y-y)<25))return
        if(Math.abs(x-sx(car.x))<radius+13&&Math.abs(y-sy(car.y))<22)return
        ctx.strokeStyle='#071a24';ctx.fillStyle='#f8f6ea';ctx.strokeText(title,x,y);ctx.fillText(title,x,y)
        placed.push({x,y,radius})
        return true
      }
      if(scale<.15){
        for(const [name,x,y] of wards)label(name,sx(x),sy(y)+24)
      }else if(layer.data){
        const used=new Set()
        for(const s of [...layer.data.roads].sort((a,b)=>b.length-a.length)){
          if(!s.name||used.has(s.name))continue
          const x=sx((s.a[0]+s.b[0])/2),y=sy((s.a[1]+s.b[1])/2)
          if(label(s.name,x,y))used.add(s.name)
        }
      }
    }
    function marker(p,c,size){
      const dot=new Path2D();dot.arc(sx(p.x),sy(p.y),size,0,Math.PI*2)
      ctx.fillStyle=c;ctx.fill(dot);ctx.lineWidth=2;ctx.strokeStyle='#061623';ctx.stroke(dot)
    }
    if(plan)marker(plan.dest,'#60ffdf',6)
    if(selected)marker(selected,'#60ffdf',8)
    if(hit)marker(hit,'#ff6460',5)
    ctx.save()
    ctx.translate(sx(car.x),sy(car.y));ctx.rotate(car.yaw)
    const arrow=path([[0,-12],[9,9],[0,6],[-9,9]])
    arrow.closePath();ctx.lineJoin='round';ctx.lineWidth=3;ctx.strokeStyle='#081621'
    ctx.stroke(arrow);paint(arrow,'#ffa14d')
    ctx.restore()
  }
}

export function mapDialog(city,draw,getCar,getPlan,spawn,navigate){
  const picker=$('picker'),canvas=$('atlas'),query=$('streetQuery'),results=$('results')
  const streets=catalogue(city)
  let centre,choice,drag,frame
  function select(p){
    choice=p
    $('selection').textContent=p?streetName(p.road)+' · '+Math.round(city.ground(p.x,p.y))+' m ü. NHN':'Keine freie Fahrbahn in der Nähe. Bitte näher heranzoomen.'
    $('spawn').disabled=$('route').disabled=!p
    schedule()
  }
  function fit(){
    return Math.min(canvas.clientWidth/24000,canvas.clientHeight/20000)
  }
  function schedule(){
    if(!frame)frame=requestAnimationFrame(()=>{
      frame=null
      if(!picker.open)return
      draw(canvas,centre,getCar(),getPlan(),choice,null,true)
      const unit=10**Math.floor(Math.log10(130/centre.scale))
      const d=(unit*5*centre.scale<=125?5:unit*2*centre.scale<=125?2:1)*unit
      $('scaleLabel').textContent=d<1000?d+' m':d/1000+' km'
      $('scaleLabel').style.width=d*centre.scale+'px'
    })
  }
  const go=(x,y,scale)=>{centre={x:clamp(x,0,24000),y:clamp(y,0,20000),scale:clamp(scale,fit(),10)};schedule()}
  function zoom(k,u=0,v=0){
    const {x,y,scale}=centre
    const next=clamp(scale*k,fit(),10),offset=1/scale-1/next
    go(x+u*offset,y-v*offset,next)
  }
  function atCar(){
    const {x,y}=getCar()
    go(x,y,1.4);select(pickRoad(city,x,y,45))
  }
  $('centre').onclick=atCar
  $('all').onclick=()=>go(12000,10000,fit())
  $('plus').onclick=()=>zoom(2);$('minus').onclick=()=>zoom(.5)
  canvas.onwheel=e=>{
    e.preventDefault()
    zoom(e.deltaY<0?1.45:1/1.45,e.offsetX-canvas.clientWidth/2,e.offsetY-canvas.clientHeight/2)
  }
  const pickAt=(x,y)=>select(pickRoad(city,x,y,clamp(16/centre.scale,6,500)))
  canvas.onpointerdown=e=>{
    results.hidden=true
    if(!e.isPrimary)return
    canvas.setPointerCapture(e.pointerId)
    drag={...centre,id:e.pointerId,u:e.clientX,v:e.clientY,moved:false}
  }
  canvas.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return
    const u=e.clientX-drag.u,v=e.clientY-drag.v
    if(Math.hypot(u,v)>4)drag.moved=true
    if(drag.moved)go(drag.x-u/drag.scale,drag.y+v/drag.scale,drag.scale)
  }
  canvas.onpointerup=e=>{
    if(drag?.id!==e.pointerId)return
    if(!drag.moved){
      const x=centre.x+(e.offsetX-canvas.clientWidth/2)/centre.scale
      const y=centre.y-(e.offsetY-canvas.clientHeight/2)/centre.scale
      pickAt(x,y)
      if(choice&&centre.scale<.4)go(choice.x,choice.y,1)
    }
    drag=null
  }
  canvas.onpointercancel=()=>{drag=null}
  canvas.onkeydown=e=>{
    const {x,y,scale}=centre,pan=60/scale
    const actions={ArrowUp:()=>go(x,y+pan,scale),ArrowDown:()=>go(x,y-pan,scale),
      ArrowLeft:()=>go(x-pan,y,scale),ArrowRight:()=>go(x+pan,y,scale),
      '+':()=>zoom(2),'-':()=>zoom(.5),Enter:()=>pickAt(x,y)}
    if(actions[e.key]){e.preventDefault();actions[e.key]()}
  }
  function search(submit){
    results.replaceChildren()
    const matches=lookup(streets,query.value)
    for(const {way,name} of matches){
      const b=document.createElement('button')
      b.type='button';b.textContent=name
      b.onclick=()=>{
        query.value=name;results.hidden=true
        const p=startOn(city,way)
        if(p)go(p.x,p.y,1.4)
        select(p)
      }
      results.append(b)
    }
    results.hidden=!query.value.trim()
    if(submit&&query.value.trim()&&matches.length)results.firstChild.click()
    else{
      select(null)
      results.hidden=!matches.length||!query.value.trim()
      $('selection').textContent=matches.length?'Wähle einen Treffer oder tippe eine Straße auf der Karte an.':'Keine Straße gefunden.'
    }
  }
  query.oninput=()=>search(false)
  $('search').onsubmit=e=>{e.preventDefault();search(true)}
  $('spawn').onclick=()=>{if(choice){spawn(choice);picker.close()}}
  $('route').onclick=()=>{
    if(!choice)return
    if(navigate(choice))picker.close()
    else $('selection').textContent='Kein verbundener Weg gefunden. Wähle eine andere Straße oder starte hier.'
  }
  $('clear').onclick=()=>{navigate(null);picker.close()}
  window.addEventListener('resize',()=>{if(picker.open)schedule()})
  return ()=>{
    query.value='';results.hidden=true;$('clear').hidden=!getPlan()
    picker.showModal();atCar()
    if(!matchMedia('(pointer:coarse)').matches)query.focus()
  }
}
