const colors={pass:'#5cd7bd',warn:'#ffb561',fail:'#ff7466'}
const ink='#08121d'

function paths(lines,close=false){
  const path=new Path2D()
  for(const [a,...rest] of lines){
    if(!a)continue
    path.moveTo(...a)
    for(const p of rest)path.lineTo(...p)
    if(close)path.closePath()
  }
  return path
}

export function areaMap(canvas,{cx,cy,data,lines,centres},report,onPick){
  const c=canvas.getContext('2d')
  const background=[
    [paths(data.parks,true),'#133138'],[paths(data.water,true),'#164662'],
    [paths(data.buildings,true),'#23374a'],[paths(data.rail),'#506277',1],
    [paths(data.major),'#354a5c',2.8],[paths(data.roads),'#304457',1.8]
  ]
  const stages=['pass','warn','fail']
  const entries=report.rows.map((row,i)=>({
    row,path:paths([lines[i]]),point:row.first?[row.first.x,row.first.y]:centres[i]
  }))
  const groups=stages.map(key=>entries.filter(e=>e.row.status===key))
  const items=groups.flat()
  const scale=document.getElementById('scale')
  const plus=document.getElementById('plus'),minus=document.getElementById('minus')
  let l=Infinity,r=-Infinity,b=Infinity,t=-Infinity
  for(const line of lines)for(const [x,y] of line){
    l=Math.min(l,x);r=Math.max(r,x);b=Math.min(b,y);t=Math.max(t,y)
  }
  let level=0,selected,filter,px,py,zoom
  const draw=()=>{
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w||!h||!selected)return
    const ratio=Math.min(2,window.devicePixelRatio||1)
    canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio)
    c.scale(ratio,ratio)
    c.lineJoin=c.lineCap='round'
    c.fillStyle='#0c1926'
    c.fillRect(0,0,w,h)
    zoom=Math.min((w-58)/Math.max(1,r-l),(h-64)/Math.max(1,t-b))*2**level
    const focus=entries[report.rows.indexOf(selected)]
    const [u,v]=level?focus.point:[(l+r)/2,(b+t)/2]
    px=w/2-zoom*u;py=h/2+zoom*v
    c.save()
    c.translate(px,py)
    c.scale(zoom,-zoom)
    c.save()
    c.translate(cx,cy)
    for(const [path,color,weight] of background){
      if(weight){c.lineWidth=weight/zoom;c.strokeStyle=color;c.stroke(path)}
      else{c.fillStyle=color;c.fill(path)}
    }
    c.restore()
    const visible=e=>filter==='all'||filter===e.row.status
    for(const e of items){
      c.strokeStyle=colors[e.row.status]
      c.globalAlpha=visible(e)?(e.row.status==='pass'?0.76:1):0.16
      c.lineWidth=(e.row.status==='pass'?2.4:3.5)/zoom
      c.stroke(e.path)
    }
    c.globalAlpha=1
    const color=colors[selected.status]
    for(const [weight,hue] of [[10,ink],[7,'white'],[4,color]]){
      c.lineWidth=weight/zoom;c.strokeStyle=hue;c.stroke(focus.path)
    }
    c.restore()
    function marker(e,active){
      const {row:{status},point:[x,y]}=e
      c.save()
      c.translate(px+zoom*x,py-zoom*y)
      c.beginPath()
      c.arc(0,0,active?11:status==='fail'?7:4,0,Math.PI*2)
      c.fillStyle=colors[status];c.fill()
      c.lineWidth=2;c.strokeStyle=active?'white':ink;c.stroke()
      if(status==='fail'||active){
        c.fillStyle=ink;c.font='800 '+(active?14:11)+'px Manrope'
        c.textAlign='center';c.textBaseline='middle'
        c.fillText(status==='pass'?'✓':'!',0,0)
      }
      c.restore()
    }
    for(const e of items)if(e!==focus&&e.row.first&&visible(e))marker(e,false)
    marker(focus,true)
    const x=px+focus.point[0]*zoom,y=py-focus.point[1]*zoom
    const name=selected.name
    c.font='800 13px Manrope'
    const width=Math.min(c.measureText(name).width+24,w-92)
    const left=Math.max(8,Math.min(x-width/2,w-width-((y<150)?68:8)))
    const top=y<50?y+18:y-48
    c.fillStyle=ink;c.strokeStyle=color;c.lineWidth=1.5
    c.beginPath();c.roundRect(left,top,width,29,8);c.fill();c.stroke()
    c.fillStyle='white';c.textBaseline='middle';c.textAlign='center'
    c.fillText(name,left+width/2,top+14.5,width-12)
    const unit=10**Math.floor(Math.log10(110/zoom))
    const length=[5,2,1].find(m=>m*unit*zoom<=110)*unit
    scale.textContent=length.toLocaleString('de-DE')+' m'
    scale.style.width=length*zoom+'px'
    minus.disabled=level===0;plus.disabled=level===4
  }
  canvas.onclick=({offsetX,offsetY})=>{
    const x=(offsetX-px)/zoom,y=(py-offsetY)/zoom
    // A wheel may be several metres off the road. Use the actual marker
    // first so it is still clickable at high zoom or near a crossing.
    const visible=items.filter(e=>filter==='all'||filter===e.row.status)
    let nearest,dist=Infinity
    for(const entry of visible){
      if(!entry.row.first)continue
      const d=Math.hypot(entry.point[0]-x,entry.point[1]-y)*zoom
      if(d<dist&&d<=(entry.row.status==='fail'?9:6)){nearest=entry;dist=d}
    }
    if(nearest){onPick(nearest.row);return}
    // Narrow the hit stroke before accepting nearby geometry. This lets a
    // narrow side road win even when it runs parallel to a larger road.
    c.save();c.resetTransform()
    let match
    for(const tolerance of [5,14,24]){
      c.lineWidth=tolerance/zoom
      match=visible.find(e=>c.isPointInStroke(e.path,x,y))
      if(match)break
    }
    c.restore()
    if(match)onPick(match.row)
  }
  plus.onclick=()=>{level=Math.min(4,level+1);draw()}
  minus.onclick=()=>{level=Math.max(0,level-1);draw()}
  return (row,key)=>{selected=row;filter=key;draw()}
}
