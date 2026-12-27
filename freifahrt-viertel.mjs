// A streetscape derived from the available frontage and slope. All shops,
// colours and fixtures are fictional. Leave the measured footprint untouched.
const signs=[
  ['KAFFEERÖSTEREI','#145044','#fff0cf'],['BUCHLADEN','#973e29','#fff4dc'],
  ['KIOSK','#f5bd4b','#252833'],['RADWERK','#163955','#e1efed'],
  ['BACKSTUBE','#763c25','#ffe4a9'],['BLUMEN','#43533d','#ffead9'],
  ['WERKSTATT','#243447','#ffbf49'],['ATELIER','#e6dac4','#4e3229']
]
export const districtColors={
  ivy:[29,76,62,58],rust:[143,55,33,58],cream:[182,170,135,58],
  iron:[32,40,47,58],timber:[126,79,42,58],enamel:[188,192,185,58],
  recycle:[33,64,78,59],bin:[49,60,55,59],awning:[154,58,43,60],
  display:[34,56,66,57],shrub:[60,94,34,56],chimney:[97,71,62,58],
  ...Object.fromEntries(signs.map((_,i)=>['shop'+i,[255,255,255,120+i*4]]))
}

// One small mipmapped texture for all signs. Fixed local system fonts keep
// the capture independent of network access and font-loading order.
export function shopSigns(gl){
  const sheet=document.createElement('canvas')
  sheet.width=1024;sheet.height=1024
  const ctx=sheet.getContext('2d')
  ctx.textAlign='center';ctx.textBaseline='middle'
  signs.forEach(([text,bg,fg],i)=>{
    ctx.fillStyle=bg;ctx.fillRect(0,i*128,1024,128)
    ctx.fillStyle=fg
    ctx.font=i%4===0?'bold 81px Georgia, serif':'900 84px Arial, sans-serif'
    ctx.fillText(text,512,i*128+69,880)
    for(const x of [36,988])ctx.fillRect(x-4,i*128+28,8,72)
  })
  const texture=gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D,texture)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,sheet)
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
  return {
    bind(u){
      gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,texture)
      gl.uniform1i(u.shops,2);gl.activeTexture(gl.TEXTURE0)
    },
    dispose(){gl.deleteTexture(texture)}
  }
}

export function streetFront({base,top,entry,length,point,front,ledge,emit,eco,world,major}){
  const [x,y]=point(0,0,0)
  const seed=Math.abs(Math.round(x*13+y*7))
  const trim=['ivy','rust','iron','timber'][seed%4]
  const clearance=(s,d)=>{
    const [u,v]=point(s,0,d)
    return world.ground(u,v)+.84
  }
  // Prefer one level section beside the entrance for a glazed shop bay.
  const dir=entry<length/2?1:-1
  const w=Math.min(6.6,Math.max(entry,length-entry)-2.15)
  const start=entry+dir*1.52,stop=start+dir*w
  const a=Math.min(start,stop),b=Math.max(start,stop)
  const low=Math.min(clearance(a,.3),clearance(b,.3)),high=Math.max(clearance(a,.3),clearance(b,.3))
  const shop=(major||seed%5===0)&&w>=3.65&&high-low<1.4&&top-high>4
  if(shop){
    const z=high+.24,h=2.27
    ledge(a,b,low-.28,z-low+.28,.23,'stone')
    front(a,b,z,h,.19,trim)
    const n=Math.ceil(w/2.1)
    for(let i=0;i<n;i++){
      const l=a+w*i/n+.072,r=a+w*(i+1)/n-.072
      front(l,r,z+.065,h-.13,.215,'display')
      front(l,r,z+1.79,.075,.23,trim)
      if(!eco){
        // Lit shelf, a backboard and small stacks behind the lower rail.
        front(l,r,z+.31,.06,.244,'timber')
        for(let j=0;j<4;j++){
          const s=l+(r-l)*(j+.2)/4
          front(s,s+(r-l)*.18,z+.38,.21+.14*Math.sin(seed+i+j),.248,['cream','rust','ivy','timber'][(j+i)%4])
        }
      }
    }
    const sign='shop'+(seed%signs.length)
    const p=point(a,z+h,.31),q=point(b,z+h,.31)
    const r=point(b,z+h+w/8,.31),s=point(a,z+h+w/8,.31)
    emit(p,q,r,sign,1,[0,1,3]);emit(p,r,s,sign,1,[0,3,2])
    ledge(a-.11,b+.11,r[2],.1,.42,'zinc')
    // Project the awning below the lettering, with a matching valance.
    const nStripes=eco?1:13
    for(let i=0;i<nStripes;i++){
      const l=a+w*i/nStripes,t=a+w*(i+1)/nStripes
      const color=i%2?'cream':seed%2?'awning':'ivy'
      const l0=point(l,z+h,.25),r0=point(t,z+h,.25)
      const l1=point(l,z+h-.29,1.12),r1=point(t,z+h-.29,1.12)
      emit(l0,r0,l1,color);emit(r0,r1,l1,color)
      front(l,t,z+h-.47,.18,1.12,color,.77)
    }
  }
  // Deepen the cornice and add a chimney at selected roof edges.
  if(!eco&&length>7){
    front(.04,length-.04,top-.36,.19,.09,'stone',.84)
    if(seed%3===0){
      const s=length*.82
      ledge(s-.31,s+.31,top,.97,.28,'chimney')
      ledge(s-.38,s+.38,top+.95,.12,.34,'zinc')
    }
  }
  let balconies=0
  return (l,u,z)=>{
    if(shop&&u>a-.1&&l<b+.1&&z<high+2.7+w/8)return true
    if(eco||balconies>=4||z<base+3.45||z>base+12||length<8)return false
    const s=(l+u)/2
    if(Math.abs(s-entry)<1.26||Math.abs(s-length*.74)<1.25){
      balconies++
      const floor=z-.56
      ledge(s-1.28,s+1.28,floor,.14,1.04,'stone')
      for(const h of [.23,.96])front(s-1.28,s+1.28,floor+h,.066,1.05,'iron')
      for(let j=-4;j<=4;j++)front(s+j*.31-.024,s+j*.31+.024,floor+.14,.86,1.052,'iron')
      for(const k of [-1,1]){
        const end=s+k*1.24
        const l=point(end,floor+.97,0),r=point(end,floor+.97,1.05)
        const u=point(end,floor+1.03,0),v=point(end,floor+1.03,1.05)
        emit(l,r,u,'iron');emit(u,r,v,'iron')
      }
      front(s-.92,s-.06,floor+.66,.28,1.09,trim)
      front(s-.95,s-.03,floor+.94,.23,1.1,'shrub')
    }
    return false
  }
}

// Pavement-side furniture. Check both ends of a site at junctions, then
// keep all objects beyond the driving and parking lanes.
export function furniture(world,point,s,side,edge,emit,seed){
  const d=edge+1.83
  const [x,y,z]=point(s,d*side)
  for(const delta of [-1,0,1]){
    const [a,b]=point(s+delta,(d-.42)*side),road=world.locate(a,b)
    if(!road||road.distance<road.road.width/2+1.28)return
  }
  const area=world.near(x,y,1.1)
  if(area.buildings.length||area.rails.length)return
  function box(u,v,w,t,h,r,m){
    const corners=[[-w,-t],[w,-t],[w,t],[-w,t]].map(([i,j])=>{
      const p=point(s+u+i,(d+v+j)*side)
      return [p[0],p[1],z+h]
    })
    const lid=corners.map(([a,b,c])=>[a,b,c+r])
    for(let i=0;i<4;i++){
      const j=(i+1)%4,tone=[.87,.71,.63,.94][i]
      emit(corners[i],corners[j],lid[i],m,tone);emit(lid[i],lid[j],corners[j],m,tone)
    }
    emit(lid[0],lid[1],lid[2],m,1.12);emit(lid[0],lid[2],lid[3],m,1.12)
  }
  if(seed%3===0){
    for(const u of [-.69,.69])box(u,0,.052,.23,-.27,.64,'iron')
    for(let i=-1;i<=1;i++)box(0,i*.16,.92,.07,.37,.075,'timber')
    for(const u of [-.69,.69])box(u,.2,.043,.045,.36,.53,'iron')
    box(0,.22,.92,.036,.57,.27,'timber')
  }else if(seed%3===1){
    for(const u of [-.36,.36]){
      box(u,0,.27,.25,-.2,1.04,'bin')
      box(u,0,.31,.29,.84,.105,u<0?'recycle':'ivy')
      box(u,-.251,.08,.008,.57,.11,'enamel')
    }
  }else{
    box(0,0,.93,.35,-.24,.67,'stone')
    box(0,0,.99,.39,.39,.11,'zinc')
    for(const i of [-1,0,1])box(i*.58,0,.298,.31,.5,.38+.1*Math.sin(i+seed),'shrub')
  }
}
