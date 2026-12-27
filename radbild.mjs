// Wheel inspection in the city's east/north frame. Keep the camera fixed
// across both passes, including changes to the centreline and heading.
const mint='#5ff0cf',coral='#ff796d',white='#eaf4fc'
const names=['Vorne links','Vorne rechts','Hinten links','Hinten rechts']
export {names}

export function car(c,scale,steer){
  c.save()
  c.scale(scale,scale)
  const shape=(d,fill,stroke,width=.022)=>{
    const p=new Path2D(d)
    if(fill){c.fillStyle=fill;c.fill(p)}
    if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke(p)}
  }
  const shell='M-.71 -2.05 Q0 -2.19 .71 -2.05 Q.91 -2 .93 -1.61 L.97 -.85 L.89 -.29 L.92 .94 L.97 1.49 L.89 2.01 Q.81 2.22 0 2.22 Q-.81 2.22 -.89 2.01 L-.97 1.49 L-.92 .94 L-.89 -.29 L-.97 -.85 L-.93 -1.61 Q-.91 -2 -.71 -2.05Z'
  c.shadowBlur=scale*.36;c.shadowColor='#010b14db';c.shadowOffsetY=scale*.13
  const paint=c.createLinearGradient(-1,0,1,0)
  for(const [x,tint] of [[0,'#c45317'],[.11,'#ffb665'],[.18,'#ff8628'],[.55,'#ff9838'],[.85,'#ef7519'],[.96,'#ffaf50'],[1,'#b6511e']])paint.addColorStop(x,tint)
  shape(shell,paint,'#06101a',.06)
  c.shadowBlur=c.shadowOffsetY=0
  shape('M-.76 -.84 Q0 -1.13 .76 -.84 L.76 1.14 L.65 1.68 Q0 1.83 -.65 1.68 L-.76 1.14Z','#122536','#ffc380')
  shape('M-.69 -.79 Q0 -1.04 .69 -.79 L.56 -.27 Q0 -.42 -.56 -.27Z','#284960')
  shape('M-.6 -.26 Q0 -.45 .6 -.26 L.64 1.02 Q0 1.18 -.64 1.02Z',paint,'#ffbb6e')
  shape('M-.56 1.14 Q0 1.31 .56 1.14 L.57 1.56 Q0 1.72 -.57 1.56Z','#28465a')
  for(const sign of [-1,1]){
    c.save();c.scale(sign,1)
    shape('M.14 -2.07 L.38 -2.05 L.36 -1.01 L.14 -1.03Z M.14 -.286 L.33 -.26 L.35 1.02 L.14 1.05Z M.14 1.78 L.36 1.76 L.37 2.16 L.14 2.17Z','#ffdea0')
    shape('M.63 -1.8 L.54 -1.2 L.69 -1.1 M.82 -.7 L.84 .97',null,'#b64e19')
    shape('M.46 -1.99 L.8 -1.92 L.86 -1.75 L.51 -1.85Z','#ecfaff','#994917')
    shape('M.8 -.54 L1.12 -.65 L1.15 -.49 L.8 -.42Z','#ff9236','#57351c')
    shape('M.31 2.04 L.86 1.92 L.81 2.1 L.31 2.17Z','#ff3834','#671829',.04)
    for(const y of [-1.32,1.32]){
      c.save();c.translate(.8,y)
      // Undo the mirrored drawing coordinate system for steering only.
      if(y<0)c.rotate(sign*steer*Math.PI/180)
      c.beginPath();c.roundRect(-.164,-.353,.328,.706,.056)
      c.fillStyle='#061320';c.fill()
      c.strokeStyle='#ffcb81';c.lineWidth=.024;c.stroke()
      c.fillStyle='#8495a5';c.fillRect(.105,-.23,.035,.46)
      c.fillStyle='#34495c'
      for(const row of [-.27,-.21,.19,.25])c.fillRect(-.12,row,.195,.024)
      c.restore()
    }
    c.restore()
  }
  shape('M-.91 1.82 L.91 1.82 L.94 1.97 L-.94 1.97Z','#182532','#526171')
  c.restore()
}

function surface(c,track,scale){
  const area=new Path2D()
  for(const [a,b,d] of track.triangles){
    area.moveTo(a[0],a[1]);area.lineTo(b[0],b[1]);area.lineTo(d[0],d[1]);area.closePath()
  }
  // Fill each triangle independently. Opposite winding at a fold can
  // otherwise erase a real surface or paint over a gap in an outline.
  c.fillStyle='#354a5c'
  for(const [a,b,d] of track.triangles){
    c.beginPath();c.moveTo(a[0],a[1]);c.lineTo(b[0],b[1]);c.lineTo(d[0],d[1]);c.fill()
  }
  c.lineWidth=1/scale;c.strokeStyle='#839caf66';c.stroke(area)
  const line=points=>{
    c.beginPath()
    for(const [x,y] of points)c.lineTo(x,y)
    c.stroke()
  }
  c.lineWidth=.065;c.strokeStyle='#bdced9'
  for(const edge of [0,1])line(track.edges.map(pair=>pair[edge]))
  c.setLineDash([1.12,1.5]);c.lineWidth=.09;c.strokeStyle='#c7d7e099';line(track.route);c.setLineDash([])
}

export function inspectWheels(canvas,track,pair,side,focus){
  const c=canvas.getContext('2d'),w=canvas.clientWidth,h=canvas.clientHeight
  const dpr=Math.min(devicePixelRatio||1,2)
  if(!w||!h)return
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)
  }
  const f=pair[side],a=pair[0],b=pair[1],sin=Math.sin(a.yaw),cos=Math.cos(a.yaw)
  const dx=b.x-a.x,dy=b.y-a.y
  const spanX=Math.abs(dx*cos-dy*sin),spanY=Math.abs(dx*sin+dy*cos)
  const scale=Math.min(w/(7.6+spanX),h/(7.5+spanY))
  const project=p=>[w/2+((p.x-a.x-dx/2)*cos-(p.y-a.y-dy/2)*sin)*scale,
    h*.53-((p.x-a.x-dx/2)*sin+(p.y-a.y-dy/2)*cos)*scale]
  c.setTransform(dpr,0,0,dpr,0,0)
  c.fillStyle='#122837';c.fillRect(0,0,w,h)
  c.strokeStyle='#6b9eb224';c.lineWidth=1;c.beginPath()
  for(let x=w/2%scale;x<w;x+=scale){c.moveTo(x,0);c.lineTo(x,h)}
  for(let y=h*.53%scale;y<h;y+=scale){c.moveTo(0,y);c.lineTo(w,y)}
  c.stroke()
  c.save();c.translate(w/2,h*.53);c.scale(scale,-scale);c.rotate(a.yaw);c.translate(-a.x-dx/2,-a.y-dy/2)
  surface(c,track,scale)
  c.restore()
  c.save();c.translate(...project(f));c.rotate(f.yaw-a.yaw);car(c,scale,f.steer);c.restore()
  const points=f.hits.map(project)
  for(const [i,p] of f.hits.entries()){
    const [x,y]=points[i],color=p.code?coral:p.hit===null?'#b4c3cd':mint
    const radius=Math.min(9,Math.max(5.5,scale*.137))
    c.lineWidth=2;c.strokeStyle='#07151e';c.fillStyle=color
    c.beginPath();c.arc(x,y,radius,0,Math.PI*2);c.fill();c.stroke()
    c.beginPath()
    if(p.code){
      for(const sign of [-1,1]){c.moveTo(x-3,y-3*sign);c.lineTo(x+3,y+3*sign)}
    }else if(p.hit!==null){c.moveTo(x-3,y);c.lineTo(x-1,y+2);c.lineTo(x+3,y-2)}
    else{c.moveTo(x-3,y);c.lineTo(x+3,y)}
    c.stroke()
    if(i!==focus)continue
    c.strokeStyle=color
    c.beginPath();c.arc(x,y,radius+6,0,Math.PI*2);c.stroke()
    const right=x>=w/2,dir=right?1:-1
    const label=names[i],result=shortHit(p)
    const pad=w<360?7:13
    c.font='800 '+(w<360?11:13)+'px Archivo, sans-serif'
    const size=Math.ceil(Math.max(c.measureText(label).width,c.measureText(result).width))+2*pad
    const left=right?w-size-pad:pad
    const tight=Math.min(x,w-x)<size+pad+20
    const top=tight?(y<h*.53?5:h-53):Math.max(7,Math.min(h-55,y+(y>h*.55?-68:18)))
    const end=left+(right?0:size),mid=top+24
    c.beginPath()
    if(tight){
      const sign=y<h*.53?-1:1
      c.moveTo(x,y+sign*(radius+6));c.lineTo(Math.max(left+8,Math.min(x,left+size-8)),top+(sign<0?48:0))
    }else{
      c.moveTo(x+dir*(radius+6),y);c.lineTo(x+dir*27,y);c.lineTo(end,mid)
    }
    c.stroke()
    c.beginPath();c.roundRect(left,top,size,48,9);c.fillStyle='#091624f5';c.fill();c.lineWidth=1.4;c.stroke()
    c.fillStyle=white;c.fillText(label,left+pad,top+19)
    c.fillStyle=color;c.fillText(result,left+pad,top+36)
  }
  return {scale,points}
}
export function shortHit(p){
  if(p.code)return {OUT:'Außerhalb',MISS:'Kein Kontakt',STEP:'Höhensprung'}[p.code]
  return p.hit===null?'Kein Bezug':'Kontakt'
}
