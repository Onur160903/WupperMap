import {createScene,routeAt} from './scene.mjs'
import {frame,pose} from './trial.mjs'
import {rain} from './drive.mjs'

const sin=Math.sin,cos=Math.cos
export function viewFor(route,car,width,height,overhead,heading,mount){
  const narrow=width/height<1.04
  const {x,y,z,grade}=car
  const speed=car.v/35
  const yaw=heading
  const pitch=overhead?1.18:(mount?.pitch??(narrow?.18:.192))-Math.atan(Math.max(-.36,Math.min(.36,grade)))*.88
  const forward=[sin(yaw)*cos(pitch),cos(yaw)*cos(pitch),-sin(pitch)]
  const right=[cos(yaw),-sin(yaw),0]
  const up=[sin(yaw)*sin(pitch),cos(yaw)*sin(pitch),cos(pitch)]
  const range=mount?.range??(overhead?6:(narrow?10.3:9.9)+speed*1.3)
  const rise=mount?.rise??(overhead?39:(narrow?3.89:3.68)+speed*.48)
  const eye=[x-range*sin(yaw),y-range*cos(yaw),z+.84+rise-(overhead?0:range*Math.max(-.28,Math.min(.28,grade)))]
  const lensY=(narrow?1.28:height<540?1.44:1.75)-speed*.13
  const lens=[lensY*height/width,lensY]
  function project(p){
    const dx=p[0]-eye[0],dy=p[1]-eye[1],dz=p[2]-eye[2]
    const dot=v=>v[0]*dx+v[1]*dy+v[2]*dz
    const d=dot(forward)
    return d<2?null:[(1+lens[0]*dot(right)/d)*width/2,(1-lens[1]*dot(up)/d)*height/2,d]
  }
  return {forward,right,up,lens,eye,project}
}

function resize(c){
  const w=c.clientWidth,h=c.clientHeight,k=Math.min(1.7,devicePixelRatio||1)
  if(c.width!==Math.round(w*k)||c.height!==Math.round(h*k)){
    c.width=Math.round(w*k);c.height=Math.round(h*k)
  }
  const ctx=c.getContext('2d')
  ctx.setTransform(k,0,0,k,0,0);ctx.clearRect(0,0,w,h)
  return [ctx,w,h]
}

function localChart(data){
  const make=items=>{
    const p=new Path2D()
    for(const line of items){
      if(!line.length)continue
      p.moveTo(...line[0])
      for(let i=1;i<line.length;i++)p.lineTo(...line[i])
    }
    return p
  }
  const {course:track}=data
  const route=make([data.route])
  const blocks=make(data.buildings),roads=make([...data.roads,...data.major])
  const water=make(data.water),green=make(data.parks)
  return (ctx,w,h,car,small,events)=>{
    ctx.save()
    ctx.fillStyle=small?'#081421dd':'#142133'
    ctx.fillRect(0,0,w,h)
    const k=small?Math.min(w,h)/178:Math.min(w,h)/43
    const y=h*(small?.67:.63)
    ctx.translate(w*.5,y);ctx.scale(k,-k)
    ctx.rotate(car.yaw)
    ctx.translate(-car.x,-car.y)
    ctx.fillStyle='#153b3e';ctx.fill(green);ctx.fillStyle='#106085';ctx.fill(water)
    ctx.lineJoin='round'
    ctx.strokeStyle=small?'#405468':'#344459';ctx.lineWidth=small?2:5.5;ctx.stroke(roads)
    if(!small){
      ctx.fillStyle='#40516a';ctx.fill(blocks)
      ctx.strokeStyle='#63728c';ctx.lineWidth=.2;ctx.stroke(blocks)
    }
    ctx.lineWidth=small?6:track.width+.38;ctx.strokeStyle=small?'#fcad4c':'#76eed2';ctx.stroke(route)
    if(!small){
      ctx.lineWidth=track.width;ctx.strokeStyle='#202e42';ctx.stroke(route)
      ctx.setLineDash([2,4]);ctx.lineWidth=.12;ctx.strokeStyle='#cad8e6';ctx.stroke(route);ctx.setLineDash([])
    }
    function dot(s,color,r){
      const p=routeAt(data.route,s)
      ctx.beginPath();ctx.arc(p[0],p[1],r,0,7);ctx.fillStyle=color;ctx.fill()
    }
    for(const s of track.gates)dot(s,'#56f4c8',small?5:1.3)
    for(const e of events)dot(e.s,e.code==='MARK'?'#ffcd76':'#ff7164',small?5:1)
    if(track.missing){
      const [a,b]=track.missing
      ctx.fillStyle='#ff594e'
      for(let s=a;s<=b;s+=.35){
        const {p,ux,uy}=frame(data.route,s)
        ctx.beginPath();ctx.moveTo(p[0],p[1]);ctx.lineTo(p[0]+uy*track.width/2,p[1]-ux*track.width/2)
        ctx.lineWidth=small?6:.45;ctx.strokeStyle=ctx.fillStyle;ctx.stroke()
      }
    }
    ctx.restore()
    ctx.save();ctx.translate(w*.5,y)
    if(small){
      ctx.beginPath();ctx.moveTo(0,-10);ctx.lineTo(7,7);ctx.lineTo(0,4);ctx.lineTo(-7,7);ctx.closePath()
      ctx.strokeStyle='#112136';ctx.lineWidth=3;ctx.stroke();ctx.fillStyle='#fff';ctx.fill()
    }else{
      ctx.scale(k,k);ctx.fillStyle='#ff9022';ctx.fillRect(-1,-2.16,2,4.32)
      ctx.fillStyle='#162638';ctx.fillRect(-.81,-1.33,1.62,2.77)
      ctx.fillStyle=car.brake?'#ffedcd':'#ff3121';ctx.fillRect(-.83,1.92,1.66,.19)
    }
    ctx.restore()
  }
}

export function display(data,relief,world,overlay,radar){
  const {course:track,route}=data,chart=localChart(data)
  let render
  try{render=createScene(world,data,relief)}
  catch(e){console.error(e)}
  world.hidden=!render
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches
  let heading,last
  return {webgl:!!render,draw(state,overhead,events,freeze=false){
    const [ctx,w,h]=resize(overlay)
    const car={...state,...pose(route,state)}
    const angle=frame(route,Math.min(track.length,state.s+2),5.5).yaw+state.angle*.4
    if(heading===undefined||freeze||Math.abs(state.t-last)>.3)heading=angle
    else heading+=Math.atan2(sin(angle-heading),cos(angle-heading))*(1-Math.exp(-Math.max(0,state.t-last)*8))
    last=state.t
    if(render){
      const view=viewFor(route,car,w,h,overhead,heading)
      render(view,car)
      // Screen-space light bloom, projected from the physical gate and car.
      if(!overhead){
        for(const s of track.gates){
          if(s-car.s<9||s-car.s>150)continue
          const p=routeAt(route,s),a=view.project([p[0],p[1],p[2]+6.65])
          if(a&&a[1]>h*.15&&a[1]<h*.55&&a[0]>50&&a[0]<w-50){
            ctx.save();ctx.translate(a[0],a[1])
            const label=s===track.length?'ZIEL':Math.ceil(s-car.s)+' m'
            ctx.font='bold 12px "Segoe UI",sans-serif'
            const size=ctx.measureText(label).width+18
            ctx.fillStyle='#081620ee';ctx.beginPath()
            ctx.roundRect(-size*.5,-12,size,23,7);ctx.fill()
            ctx.textAlign='center';ctx.fillStyle=s===track.length?'#ffb35a':'#76ffe1'
            ctx.fillText(label,0,4);ctx.restore()
          }
          break
        }
      }
      if(data.mode===2)rain(ctx,w,h,reduce?0:state.t*1000,data.eco)
    }else chart(ctx,w,h,car,false,events)
    const [mini,mw,mh]=resize(radar)
    chart(mini,mw,mh,car,true,events)
  }}
}
