import {routeAt} from './scene.mjs'

// A projected 3D route marker. It follows the sampled centre line and is not a physics body.
export function marker(ctx,route,p,screen){
  const before=routeAt(route,Math.max(0,p[3]-3))
  const after=routeAt(route,Math.min(route.at(-1)[3],p[3]+3))
  const dx=after[0]-before[0],dy=after[1]-before[1],d=Math.hypot(dx,dy)||1
  const u=dx/d,v=dy/d,slope=(after[2]-before[2])/d
  const vertex=([x,y,z])=>screen([p[0]+u*y+v*x,p[1]+v*y-u*x,p[2]+.53+z+slope*y])
  const faces=[]
  function face(color,points,glow=false){
    const a=points.map(vertex)
    if(a.some(q=>!q))return
    const depth=a.reduce((s,q)=>s+q[2],0)/a.length
    faces.push({color,a,depth,glow})
  }
  function ring(x,y0,y1,z){
    return [[-x,y0,z],[x,y0,z],[x,y1,z],[-x,y1,z]]
  }
  function join(a,b,colors){
    for(let i=0;i<4;i++){
      const j=(i+1)%4
      face(colors[i]||colors[0],[a[i],a[j],b[j],b[i]])
    }
  }
  ctx.save()
  const shadow=ring(1.09,-2.36,2.25,0).map(vertex)
  if(shadow.every(Boolean)){
    ctx.beginPath()
    shadow.forEach(([x,y])=>ctx.lineTo(x,y))
    ctx.fillStyle='#030713af';ctx.shadowColor='#080c18';ctx.shadowBlur=12;ctx.fill();ctx.shadowBlur=0
  }
  for(const side of [-1,1]){
    for(const y of [-1.34,1.34]){
      const wheel=x=>Array.from({length:12},(_,i)=>[side*x,y+Math.sin(i*Math.PI/6)*.35,.35+Math.cos(i*Math.PI/6)*.35])
      const inner=wheel(.69),outer=wheel(1.005)
      for(let i=0;i<12;i++){
        const j=(i+1)%12
        face('#090e18',[inner[i],inner[j],outer[j],outer[i]])
      }
      face('#192331',outer)
      face('#92a4bc',outer.map(([x,t,z])=>[x*1.01,y+(t-y)*.57,.35+(z-.35)*.57]))
    }
    const beam=[[-.21,2.12,0],[.21,2.12,0],[1.68,13,0],[-1.68,13,0]].map(([x,y,z])=>vertex([x+side*.7,y,z]))
    if(beam.every(Boolean)){
      const g=ctx.createLinearGradient(beam[0][0],beam[0][1],beam[3][0],beam[3][1])
      g.addColorStop(0,'#ceebff72');g.addColorStop(1,'#ceebff00')
      ctx.beginPath();beam.forEach(([x,y])=>ctx.lineTo(x,y));ctx.fillStyle=g;ctx.fill()
    }
  }
  const sill=ring(.94,-2.13,2.18,.21),belt=ring(.99,-2.18,2.19,.67),deck=ring(.93,-2.1,2.11,1)
  join(sill,belt,['#132337','#263752','#0f1729','#33435c'])
  join(belt,deck,['#e98a29','#ee9232','#f99933','#ffbb5c'])
  face('#ffc86a',deck)
  const glass=ring(.88,-1.7,1.43,1.01),roof=ring(.74,-.96,.68,1.57)
  join(glass,roof,['#182744','#32516b','#547498','#39577a'])
  face('#ffd083',roof)
  face('#444968',ring(.60,-.79,.52,1.59))
  for(const side of [-1,1]){
    const x=side*.70
    face('#ff3528',[[x-.22,-2.195,.67],[x+.22,-2.195,.67],[x+.22,-2.195,.84],[x-.22,-2.195,.84]],true)
    face('#d8f6ff',[[x-.2,2.20,.7],[x+.2,2.20,.7],[x+.2,2.20,.84],[x-.2,2.20,.84]],true)
  }
  face('#e3eef9',[[-.23,-2.19,.4],[.23,-2.19,.4],[.23,-2.19,.54],[-.23,-2.19,.54]])
  for(const {color,a,glow} of faces.sort((a,b)=>b.depth-a.depth)){
    ctx.beginPath();a.forEach(([x,y])=>ctx.lineTo(x,y));ctx.closePath()
    ctx.fillStyle=ctx.strokeStyle=color
    ctx.lineWidth=.55
    if(glow){ctx.shadowColor=color;ctx.shadowBlur=10}
    ctx.fill();ctx.stroke();ctx.shadowBlur=0
  }
  ctx.restore()
}

export function rain(ctx,w,h,time,eco){
  ctx.save()
  ctx.lineWidth=.9
  for(let i=0;i<(eco?2:4);i++){
    ctx.strokeStyle='rgba(195,225,255,'+(.085+i*.027)+')'
    ctx.beginPath()
    const n=Math.min(250,Math.ceil(w*h/3700))
    for(let j=0;j<n;j++){
      const t=(j+i*113)*17.21
      const y=((Math.sin(t)*.5+.5)*(h+70)+time*(.67+i*.22))%(h+70)-35
      const x=(Math.cos(t*2.7)*.5+.5)*(w+125)-.11*y
      ctx.moveTo(x,y);ctx.lineTo(x-1.6-i*.6,y+11+5*i)
    }
    ctx.stroke()
  }
  ctx.restore()
}

export function mini(canvas,route){
  const c=canvas.getContext('2d')
  const xs=route.map(p=>p[0]),ys=route.map(p=>p[1])
  const x=(Math.min(...xs)+Math.max(...xs))/2,y=(Math.min(...ys)+Math.max(...ys))/2
  const k=151/Math.max(1,Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys))
  const pos=p=>[100+(p[0]-x)*k,100-(p[1]-y)*k]
  const path=new Path2D()
  for(const p of route)path.lineTo(...pos(p))
  return p=>{
    c.clearRect(0,0,200,200)
    c.lineWidth=5;c.strokeStyle='#ffb357';c.lineJoin='round';c.stroke(path)
    c.lineWidth=3;c.strokeStyle='#0c1520'
    for(const [q,r,color] of [[route.at(-1),6,'#ffb357'],[p,10,'#fff']]){
      c.beginPath();c.arc(...pos(q),r,0,2*Math.PI);c.fillStyle=color;c.fill();c.stroke()
    }
  }
}
