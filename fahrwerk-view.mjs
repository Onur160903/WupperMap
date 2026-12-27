import {wheels} from './trial.mjs'

const colors={full:'#4ae6b2',edge:'#ffcd56',miss:'#ff715a'}
const rgba=(hex,alpha)=>hex+Math.round(255*alpha).toString(16).padStart(2,'0')
const plus=([x,y,z],[u,v,w],k=1)=>[x+u*k,y+v*k,z+w*k]
const diff=(a,b,k)=>a.map((v,i)=>(v-b[i])/k)
const circle=fn=>Array.from({length:28},(_,i)=>fn(i*Math.PI/14))

// Parallel projection in a right-handed local frame. The left/right and
// front/rear mounting pairs give the chassis orientation including roll.
export function paint(canvas,section,p,pose,scan,active,xray,top){
  const c=canvas.getContext('2d'),w=canvas.clientWidth,h=canvas.clientHeight
  const dpr=Math.min(devicePixelRatio||1,2)
  if(!w||!h)return
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)
  }
  c.setTransform(dpr,0,0,dpr,0,0)
  const {start,origin,triangles}=section
  const yaw=scan?start.yaw:pose.yaw,cs=Math.cos(yaw),sn=Math.sin(yaw)
  const ref=scan?[start.x-origin[0],start.y-origin[1],pose.z]:[pose.x,pose.y,pose.z]
  const angle=top?0:.58,tilt=top?Math.PI/2:.74
  const a=Math.cos(angle),b=Math.sin(angle),v=Math.sin(tilt),z=Math.cos(tilt)
  const scale=Math.min(w/Math.max(6.6,p.length*b+p.width*a+3.2),h/(p.length*v*a+p.width*v*b+2.55))
  const basis=(x,y,d)=>[ref[0]+x*cs+y*sn,ref[1]-x*sn+y*cs,ref[2]+d]
  function project([x,y,d]){
    const r=(x-ref[0])*cs-(y-ref[1])*sn,f=(x-ref[0])*sn+(y-ref[1])*cs
    return [w/2+scale*(a*r+b*f),h*.5+scale*((b*r-a*f)*v-(d-ref[2])*z)]
  }
  const path=(points,fill,stroke,width=1,close=!!fill)=>{
    c.beginPath()
    for(const p of points)c.lineTo(...project(p))
    if(close)c.closePath()
    if(fill){c.fillStyle=fill;c.fill()}
    if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke()}
  }
  const line=(list,stroke,width)=>path(list,null,stroke,width)
  const bg=c.createLinearGradient(0,0,0,h)
  bg.addColorStop(0,'#1b2633');bg.addColorStop(1,'#0f1822')
  c.fillStyle=bg;c.fillRect(0,0,w,h)
  c.lineJoin='round';c.lineCap='round'
  const span=Math.ceil(Math.max(w,h)/scale+3)
  for(let i=-span;i<=span;i++){
    line([basis(i,span,-.5),basis(i,-span,-.5)],'#aabfd421')
    line([basis(span,i,-.5),basis(-span,i,-.5)],'#aabfd421')
  }
  const local=t=>diff(t.slice(0,3),origin,1)
  for(let j=0;j<triangles.length;j+=2){
    const tri=triangles[j]
    if(Math.hypot(tri[0][0]-origin[0]-ref[0],tri[0][1]-origin[1]-ref[1])>span+10)continue
    for(const face of [tri,triangles[j+1]])if(face)path(face.map(local),'#374553','#71829973',.9)
    const [left,right,next]=tri.map(local),end=local(triangles[j+1][1])
    line([left,next],'#c1cbd2',2)
    line([right,end],'#c1cbd2',2)
    if((j/2)%2===0)line([plus(left,diff(right,left,2)),plus(next,diff(end,next,2))],'#bdc9d7aa',2.2)
  }

  if(scan){
    // Isolate the measured station from nearby road. The bar is a transverse
    // scale of possible *centre* offsets, not a map of surface materials.
    const d=-p.rideHeight
    const at=(x,y)=>basis(x,y,d)
    const rear=-p.wheelbase/2-.64,front=p.wheelbase/2+.63
    scan.frames.forEach(({dx,state},i)=>{
      const x=dx-.049,u=dx+.049,tint=colors[state]
      path([at(x,rear),at(u,rear),at(u,front),at(x,front)],rgba(tint,i===active?.8:.32))
      for(const y of [rear,front]){
        const end=y+Math.sign(y)*.22
        path([at(x,y),at(u,y),at(u,end),at(x,end)],tint,'#112533',.5)
      }
    })
    const dx=scan.frames[active].dx
    c.setLineDash([6,4]);line([at(dx,rear-.35),at(dx,front+.35)],'#fff',1.8);c.setLineDash([])
  }

  const mounts=pose.hits.map(q=>[q.x,q.y,q.top])
  const axis=diff(mounts[1],mounts[0],p.trackWidth),nose=diff(mounts[0],mounts[2],p.wheelbase)
  const up=diff(mounts[0],[pose.hits[0].endX,pose.hits[0].endY,pose.hits[0].bottom],p.restLength+p.radius)
  const mid=[pose.x,pose.y,pose.z],side=p.width/2,len=p.length/2
  const pt=(x,y,d)=>plus(plus(plus(mid,axis,x),nose,y),up,d)
  const car=(list,fill,stroke,l)=>path(list.map(t=>pt(...t)),fill,stroke,l)
  const tube=(l,color,k)=>car(l,null,color,k)
  const base=-p.height/2
  c.shadowBlur=scale*.36;c.shadowColor='#030a0cdd'
  car([[-side,-len,-p.rideHeight],[side,-len,-p.rideHeight],[side,len,-p.rideHeight],[-side,len,-p.rideHeight]],'#070e1599')
  c.shadowBlur=0
  car([[-side,-len,base],[side,-len,base],[side,len,base],[-side,len,base]],'#18212e',pose.gap<=0&&pose.gap!=null?'#ff7755':'#8297a4',1.6)
  const wheelInfo=pose.hits.map((hit,i)=>{
    const A=mounts[i],height=hit.height
    const t=height==null?p.radius+p.restLength:(hit.top-height)/up[2]
    const spring=hit.spring??Math.max(p.restLength-p.travel,t-p.radius)
    const C=plus(A,up,-spring),contact=plus(A,up,-t)
    const steer=i>1?0:pose.steer*Math.PI/180
    const sideAxis=plus(axis.map(v=>v*Math.cos(steer)),nose,-Math.sin(steer))
    const rollAxis=plus(nose.map(v=>v*Math.cos(steer)),axis,Math.sin(steer))
    return {i,A,C,contact,sideAxis,rollAxis,color:height==null?colors.miss:colors.full,spring}
  })
  for(const [a,b] of [[0,1],[2,3]]){
    const beam=[wheelInfo[a].C,wheelInfo[b].C]
    line(beam,'#0a1119',scale*.11);line(beam,'#9babb4',scale*.055)
  }
  const tyres=info=>{
    const {A,C,color,spring,sideAxis,rollAxis}=info
    const tire=(r,u,t)=>plus(plus(plus(C,rollAxis,r*Math.sin(t)),up,r*Math.cos(t)),sideAxis,u)
    const ring=(r,u)=>circle(t=>tire(r,u,t))
    const radius=p.radius,thick=radius*.35
    const normal=project(plus(C,sideAxis,1))[1]-project(C)[1]>=0?1:-1
    const far=-thick*normal,near=-far
    const A1=ring(radius,far),A2=ring(radius,near)
    path(A1,'#101722','#090e15',1.6)
    for(let i=0;i<A1.length;i++){
      const n=(i+1)%A1.length
      path([A1[i],A1[n],A2[n],A2[i]],i%2?'#222b36':'#303c49','#10151d',.9)
    }
    path(A2,'#0f1721','#41505f',1)
    path(ring(radius*.67,near),'#252c37','#d3dde1',1.4)
    for(let i=0;i<5;i++){
      const angle=Math.PI*2*i/5+(pose.s??section.start.kmh/3.6*pose.time)/radius
      path([tire(radius*.19,near,angle-.5),tire(radius*.66,near,angle),tire(radius*.66,near,angle+.18),
        tire(radius*.19,near,angle+.45)],'#adb9c4')
    }
    path(ring(radius*.2,near),'#ff931d','#20242c')
    if(xray){
      const strut=plus(A,up,.14)
      line([C,strut],'#0f1926',4.5)
      line([C,strut],'#c3d6e5',2)
      line(Array.from({length:41},(_,k)=>plus(plus(C,up,(spring+.14)*k/40),axis,Math.sin(k*Math.PI/4)*.1)),color,2.4)
      line([plus(strut,axis,-.12),plus(strut,axis,.12)],'#c4d2df',2.4)
    }
  }
  if(!xray)for(const info of [wheelInfo[0],wheelInfo[2],wheelInfo[1],wheelInfo[3]])tyres(info)

  // A low coupe silhouette follows the actual vehicle length and width. A
  // second outline in cutaway mode keeps the hardware easy to inspect.
  c.globalAlpha=xray?.25:1
  const panels=p.key==='van'?[
    [.99,.87,.19],[.89,.99,.24],[.79,.99,.36],[.52,.88,1.31],
    [-.82,.88,1.32],[-.96,.96,.93],[-.99,.98,.46],[-1,.91,.16]
  ]:p.key==='compact'?[
    [.99,.72,.13],[.85,.94,.18],[.46,.99,.24],[.16,.83,.76],
    [-.61,.80,.74],[-.90,.96,.36],[-.94,.97,.20],[-1,.84,.14]
  ]:[
    [ .99,.76,.13],[ .85,.97,.18],[ .40,.99,.24],[ .14,.80,.63],
    [-.40,.79,.64],[-.72,.99,.28],[-.93,.98,.20],[-1,.81,.14]
  ]
  const place=(i,sign)=>[sign*side*panels[i][1],len*panels[i][0],panels[i][2]]
  const low=(i,sign)=>[sign*side*(i===0||i===7?.83:1),len*panels[i][0],.05]
  for(let i=0;i<7;i++){
    const glass=i===2||i===4
    car([place(i,-1),place(i,1),place(i+1,1),place(i+1,-1)],glass?'#294559':['#ff912a','#ffab42','#dae5e7','#ff9123','#343e48','#ff8a24','#ffc369'][i],'#9c4016',.85)
    if(!glass)for(const d of [-1,1])car([place(i,d*.22),place(i,d*.09),place(i+1,d*.09),place(i+1,d*.22)],'#fff2cc')
    car([low(i,1),place(i,1),place(i+1,1),low(i+1,1)],i>=2&&i<=4?'#152b3c':'#d85215','#fd9c43',1.3)
  }
  for(const d of [-1,1]){
    tube([[d*side*.85,len*.78,.24],[d*side*.48,len*.82,.24]],'#f6fbf4',scale*.055)
    car([[d*side,len*.34,.17],[d*side*1.17,len*.39,.21],[d*side*1.18,len*.29,.17],[d*side,len*.24,.13]],'#f38020','#6e2d10')
  }
  car([place(7,-1),place(7,1),[side*.85,-len,base],[-side*.85,-len,base]],'#c54318','#662812')
  tube([[-side*.83,-len,.05],[side*.83,-len,.05]],'#3e121c',scale*.1)
  for(const d of [-1,1])tube([[d*side*.77,-len,.05],[d*side*.27,-len,.05]],'#ff5038',scale*.046)
  tube([[-side*.78,-len,base],[side*.78,-len,base]],'#111922',scale*.065)
  c.globalAlpha=1
  if(xray){
    if(pose.lowest!=null){
      for(let i=0;i<9;i++){
        const [x,y]=project(pt((Math.floor(i/3)-1)*side,(i%3-1)*len,base))
        const current=i===pose.lowest,r=current?6:2
        c.beginPath();c.moveTo(x,y-r);c.lineTo(x+r,y);c.lineTo(x,y+r);c.lineTo(x-r,y);c.closePath()
        c.fillStyle=current?pose.gap<=0?colors.miss:colors.edge:'#b8c5d3'
        c.fill();c.strokeStyle='#101926';c.lineWidth=1;c.stroke()
      }
    }
    for(const i of [0,1,2,3])tyres(wheelInfo[i])
    for(const [a,b] of [[0,1],[2,3],[0,2],[1,3]])line([mounts[a],mounts[b]],'#ffd4a2',1.4)
  }
  for(const {contact,i,color} of wheelInfo){
    const [x,y]=project(contact),d=i%2?1:-1
    const gap=pose.hits[i].tipGap
    const hint=gap>0?(1000*gap).toFixed(1).replace('.',',')+' mm':''
    const label=hint?wheels[i]+' · '+hint:wheels[i]
    c.font='500 13px Plex, monospace'
    const half=Math.max(17,Math.ceil(c.measureText(label).width/2)+7)
    const tx=Math.max(half+4,Math.min(w-half-4,x+d*(scale*.85+half-17)))
    const ty=Math.min(h-20,Math.max(18,y+(i<2?-1:1)*scale*.43))
    c.beginPath();c.moveTo(x,y);c.lineTo(tx,ty);c.strokeStyle='#121d27';c.lineWidth=3.6;c.stroke()
    c.strokeStyle=color;c.lineWidth=1.6;c.stroke()
    c.beginPath();c.arc(x,y,5,0,Math.PI*2);c.fillStyle=color;c.fill();c.strokeStyle='#18202a';c.lineWidth=1.6;c.stroke()
    c.beginPath();c.roundRect(tx-half,ty-11,2*half,22,3);c.fillStyle='#0a1622';c.fill()
    c.strokeStyle=color;c.lineWidth=1;c.stroke()
    c.fillStyle=color;c.textAlign='center';c.textBaseline='middle'
    c.fillText(label,tx,ty+1)
  }
  return scale*a
}
