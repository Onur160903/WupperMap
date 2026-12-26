// Local road furniture and a procedural fastback, in metres. Car space is
// right, forward, up. The static city and the vehicle share one depth buffer.
const sin=Math.sin,cos=Math.cos
const add=(a,b,f=1)=>a.map((v,i)=>v+(b[i]-v)*f)
const lifted=([x,y,z],h=.84)=>[x,y,z+h]
function stripe(emit,a,b,c,d,material,shade=1){
  emit(a,b,c,material,shade)
  emit(c,b,d,material,shade)
}

export function circuit(track,emit,lamps,eco=false){
  const {route,edges,triangles,width,gates,missing}=track
  for(const [a,b,c] of triangles)emit(lifted(a),lifted(b),lifted(c),'tarmac')
  const solid=(a,b,c,d,m,t=1)=>stripe(emit,a,b,c,d,m,t)
  function beam(p,q,r,m){
    const shift=(v,x,y)=>[v[0]+x,v[1]+y,v[2]]
    for(const [x,y,u,v] of [[-r,-r,r,-r],[r,-r,r,r],[r,r,-r,r],[-r,r,-r,-r]]){
      solid(shift(p,x,y),shift(p,u,v),shift(q,x,y),shift(q,u,v),m,.86+(x>0?.14:0))
    }
  }
  // Visual aprons let the full wheelbase fit at the start and across the finish.
  for(const [a,b] of [[0,1],[route.length-1,route.length-2]]){
    const d=Math.hypot(route[b][0]-route[a][0],route[b][1]-route[a][1])
    const end=add(route[a],route[b],-16/d)
    const point=(i,x,h)=>lifted(add(edges[a][0],edges[a][1],x).map((v,j)=>v+i*(end[j]-route[a][j])),h)
    const patch=(x,y,i,j,h,m)=>solid(point(i,x,h),point(i,y,h),point(j,x,h),point(j,y,h),m)
    patch(0,1,0,1,.84,'tarmac')
    for(const x of [0,.974])patch(x,x+.026,0,1,.86,'paint')
    for(let k=0;k<16;k++)for(let row=0;row<2;row++){
      const z=.2+row*.024
      patch(k/16,(k+1)/16,z,z+.024,.868,(k+row)%2?'paint':'fault')
    }
  }
  function tree(p,seed){
    const r=1.6+.52*sin(seed*3.1)
    beam(lifted(p,-.6),lifted(p,3.8),.115,'slate')
    const ring=(y,k)=>Array.from({length:7},(_,i)=>{
      const a=i*.897598+seed,d=r*k*(1+.11*cos(i*4+seed))
      return [p[0]+sin(a)*d,p[1]+cos(a)*d,p[2]+2.5+r*y]
    })
    const rings=[ring(0,.29),ring(.59,1),ring(1.28,.92),ring(2,.31),ring(2.16,0)]
    for(let j=1;j<rings.length;j++)for(let k=0;k<7;k++){
      const l=(k+1)%7
      solid(rings[j-1][k],rings[j-1][l],rings[j][k],rings[j][l],'leaves',
        .56+j*.19+.22*sin(k*.8976+seed))
    }
  }
  let lighting=14,green=8
  for(let i=1;i<route.length;i++){
    const s=route[i][3],prev=route[i-1][3]
    const open=missing&&s>missing[0]&&prev<missing[1]
    const map=(k,offset,h)=>lifted(add(edges[k][0],edges[k][1],.5+offset/width),h)
    const band=(l,r,h,m,j=1,t=0)=>{
      const a=map(i-1,l,h),b=map(i-1,r,h),c=map(i,l,h),d=map(i,r,h)
      solid(add(a,c,t),add(b,d,t),add(a,c,j),add(b,d,j),m)
    }
    if(!open&&i%2)band(-.055,.055,.857,'paint',.69)
    for(const side of [-1,1]){
      const x=width/2*side
      const a=map(i-1,x,.84),b=map(i,x,.84)
      if(!open||side===-1){
        band(x-.19*side,x-.09*side,.86,'paint')
        band(x,x+.29*side,.847,i%4<2?'kerb':'slate')
        solid(a,lifted(a,-.52),b,lifted(b,-.52),'slate')
      }else{
        band(0,x,.79,'fault')
        band(0,x,.82,'caution',.17)
        band(0,x,.82,'caution',.66,.48)
      }
      const walkA=map(i-1,x+side*.36,.945),walkB=map(i,x+side*.36,.945)
      solid(walkA,walkB,map(i-1,x+side*1.58,.945),map(i,x+side*1.58,.945),'slate',i%2?1.55:1.43)
      solid(walkA,walkB,lifted(walkA,-.24),lifted(walkB,-.24),'paint',.55)
      if(!eco&&s>=green&&Math.sin(i*3+side*7)>.02){
        const base=map(i,x+side*1.46,.94)
        if(!route.some(p=>Math.hypot(base[0]-p[0],base[1]-p[1])<width/2+1.15))
          tree(base,i+side)
      }
      if(s>=lighting){
        const pole=map(i,x+side*1.21,.945)
        const top=lifted(pole,5.75)
        const light=map(i,x-side*.55,6.61)
        beam(pole,top,.061,'slate')
        solid(top,light,lifted(top,-.12),lifted(light,-.12),'paint',.54)
        const end=add(light,top,.29)
        solid(light,end,lifted(light,-.105),lifted(end,-.105),side<0?'reflect':'lit')
        lamps.push([lifted(light,-.077),1.2,side<0?'reflect':'lit'])
      }
      if(i%3===0){
        const p=map(i,x+.43*side,.84)
        beam(p,lifted(p,.76),.05,'slate')
        beam(lifted(p,.76),lifted(p,.92),.054,side>0?'beacon':'reflect')
        lamps.push([lifted(p,.86),.24,side>0?'beacon':'reflect'])
      }
    }
    if(s>=lighting)lighting+=34
    if(s>=green)green+=16
  }
  for(const s of gates){
    const end=s===gates.at(-1),i=Math.max(1,route.findIndex(p=>p[3]>=s))
    const t=(s-route[i-1][3])/(route[i][3]-route[i-1][3])
    const q=[0,1].map(k=>add(edges[i-1][k],edges[i][k],t))
    const r=[0,1].map(k=>lifted(add(q[k],q[1-k],-.28/width)))
    const m=end?'beacon':'aqua'
    for(const p of r){
      beam(p,lifted(p,4.7),.107,'slate')
      beam(lifted(p,.3),lifted(p,3.8),.112,m)
      lamps.push([lifted(p,4),.84,m])
    }
    const bar=(f,z)=>lifted(add(r[0],r[1],f),z)
    solid(bar(0,4.4),bar(1,4.4),bar(0,4.85),bar(1,4.85),'slate')
    solid(bar(0,4.34),bar(1,4.34),bar(0,4.45),bar(1,4.45),m)
    if(end){
      for(let j=0;j<20;j++)for(let row=0;row<2;row++){
        const a=j/20,b=(j+1)/20,h=4.5+row*.21
        solid(bar(a,h),bar(b,h),bar(a,h+.21),bar(b,h+.21),(j+row)%2?'paint':'fault')
      }
    }else{
      solid(bar(0,4.84),bar(1,4.84),bar(0,4.93),bar(1,4.93),m)
    }
  }
}

// The body is a sequence of eight-sided transverse sections. Each wheel
// spins around its own axle and the front pair steer around their hubs.
function model(){
  const parts=[[]]
  let out=parts[0]
  const triangle=(a,b,c,color)=>out.push([a,b,c,color])
  function quad(a,b,c,d,color){triangle(a,b,c,color);triangle(a,c,d,color)}
  function cap(r,c){for(let i=1;i<r.length-1;i++)triangle(r[0],r[i],r[i+1],c)}
  function link(a,b,c){
    for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length
      quad(a[i],a[j],b[j],b[i],Array.isArray(c)?c[i]||c[0]:c)
    }
  }
  function box(x,y,z,w,l,h,c,d=c){
    const face=z=>[[x-w/2,y-l/2,z],[x+w/2,y-l/2,z],[x+w/2,y+l/2,z],[x-w/2,y+l/2,z]]
    const a=face(z-h/2),b=face(z+h/2)
    link(a,b,c);cap(a,c);cap(b,d)
  }
  const dark=0x101524,steel=0x39435a,chrome=0xcad3dc
  const body=(y,w,h)=>[[-w*.87,y,.16],[w*.87,y,.16],[w,y,.38],[w,y,h-.125],
    [w*.87,y,h],[-w*.87,y,h],[-w,y,h-.125],[-w,y,.38]]
  const sections=[body(-2.28,.88,.86),body(-1.88,1.005,.98),body(-1.26,1.015,1.04),
    body(.55,.955,.92),body(1.37,1.01,.92),body(2.07,.965,.8),body(2.29,.87,.61)]
  cap(sections[0],0xe85a16);cap(sections.at(-1),0xff9424)
  for(let i=1;i<sections.length;i++)link(sections[i-1],sections[i],
    [dark,0x55261c,0xdc490b,0xff8616,0xffab29,0xffc252,0xff6411,0x902b0c])
  const glass=(y,w,h,t)=>[[-w,y,h],[w,y,h],[w*.875,y,t],[-w*.875,y,t]]
  const rear=glass(-1.67,.88,.975,1.03),top=glass(-.57,.82,1,1.43),next=glass(.46,.79,.92,1.405),front=glass(1.27,.85,.91,.94)
  link(rear,top,[dark,0x1e2b43,0x283954,0x212f47])
  link(top,next,[dark,0x354563,0x192940,0x41536d])
  link(next,front,[dark,0x24364e,0x59748b,0x273953])
  quad([-.65,-1.62,1.057],[.65,-1.62,1.057],[.59,-1.48,1.111],[-.59,-1.48,1.111],0x141d2a)
  for(const side of [-1,1]){
    quad([side*.87,-1.72,1.02],[side*.64,-1.72,1.02],[side*.63,-.575,1.444],[side*.735,-.575,1.444],0xff881a)
    quad([side*.72,-.575,1.45],[side*.622,-.575,1.45],[side*.597,.46,1.42],[side*.703,.46,1.42],0xffa51f)
    box(side*.962,.69,1.06,.22,.21,.115,dark,0xff9424)
    box(side*.97,0,.235,.085,1.93,.115,dark,steel)
    box(side*.51,-2.015,1.025,.066,.18,.24,dark)
    box(side*.635,-2.282,.65,.5,.047,.165,dark)
    box(side*.571,-2.318,.705,.57,.036,.058,-1)
    box(side*.718,-2.32,.621,.28,.036,.038,-1)
    box(side*.635,-2.28,.275,.31,.06,.122,chrome)
    box(side*.635,-2.315,.275,.261,.021,.081,0x080911)
    box(side*.62,2.273,.607,.38,.081,.075,0xfffaea)
  }
  box(0,-2.264,.447,1.73,.093,.149,dark)
  box(0,-2.333,.465,.445,.024,.102,0xffdc85)
  box(0,-2.296,.70,1.65,.022,.13,dark)
  box(0,-2.323,.703,.77,.033,.034,-1)
  for(const i of [-2,-1,0,1,2])box(i*.066,-2.35,.463,.038,.007,.063,dark)
  for(const side of [-1,1]){
    box(side*.847,-2.336,.669,.026,.014,.124,-1)
    box(side*.559,-2.333,.634,.051,.014,.027,chrome)
    box(side*.858,-2.274,.373,.108,.115,.049,-1)
  }
  box(0,-2.31,.182,1.79,.16,.111,dark,steel)
  box(0,-2.01,1.152,2.048,.177,.056,dark,0x505568)
  box(0,-.644,1.443,.45,.054,.04,-1)
  box(0,-1.301,1.201,1.05,.012,.013,0x60718c)
  for(const side of [-1,1])for(const forward of [-1,1]){
    out=[]
    parts.push({side,forward,out})
    const wheel=(x,r)=>Array.from({length:18},(_,i)=>[side*x,sin(i*Math.PI/9)*r,cos(i*Math.PI/9)*r])
    const inner=wheel(-.12,.353),outer=wheel(.12,.353)
    link(inner,outer,0x090d17)
    cap(outer,0x101321);cap(inner,dark)
    cap(wheel(.128,.25),steel)
    cap(wheel(.13,.21),dark)
    for(let i=0;i<6;i++){
      const t=i*Math.PI/3
      triangle([side*.133,0,0],[side*.133,sin(t)*.235,cos(t)*.235],[side*.133,sin(t+.28)*.235,cos(t+.28)*.235],chrome)
    }
    cap(wheel(.14,.073),0xfa802a)
  }
  return parts
}

export function vehicleBuffer(){
  const [chassis,...tires]=model()
  const array=new ArrayBuffer(16*4096)
  const f=new Float32Array(array),c=new Uint8Array(array)
  return car=>{
    let n=0
    const yaw=car.yaw,bank=-.042*car.steer*Math.min(car.v/9,1),pitch=Math.atan(car.grade)-(car.brake?.032:0)
    const ax=cos(yaw),ay=-sin(yaw),fx=-ay,fy=ax,cp=cos(pitch),sp=sin(pitch)
    function emit(x,y,z,col,a=224){
      const zz=z-bank*x
      const front=cp*y-sp*zz
      f[n++]=car.x+ax*x+fx*front
      f[n++]=car.y+ay*x+fy*front
      f[n++]=car.z+.87+sp*y+cp*zz
      const k=n++*4
      c[k]=col>>16;c[k+1]=col>>8;c[k+2]=col;c[k+3]=a
    }
    for(const q of chassis){
      const col=q[3]===-1?(car.brake?0xff7858:0xff1624):q[3]
      for(let j=0;j<3;j++)emit(...q[j],col,q[3]===-1?255:224)
    }
    const spin=car.s/.353,cs=cos(spin),sn=sin(spin)
    for(const {side,forward,out} of tires){
      const angle=forward>0?car.steer*.34:0,u=cos(angle),v=sin(angle)
      for(const q of out)for(let j=0;j<3;j++){
        const [x,y,z]=q[j],a=cs*y+sn*z
        emit(.903*side+u*x+v*a,forward*1.32-v*x+u*a,.353+cs*z-sn*y,q[3])
      }
    }
    const count=n/4
    for(const side of [-1,1])emit(side*.63,-2.37,.7,car.brake?0xff4c20:0xc41c0e)
    return {bytes:c.subarray(0,n*4),count}
  }
}
