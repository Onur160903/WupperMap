import {createScene,meshWriter} from './scene.mjs'
import {buildings} from './buildings.mjs'
import {vehicleBuffer} from './motorsport.mjs'
import {trafficMesh} from './freifahrt-verkehr.mjs'
import {districtColors,streetFront,furniture} from './freifahrt-viertel.mjs'

// Grid boundaries at 50 + 100*n coincide with the DGM's 10 + 20*n samples.
// The vehicle and the circuit renderer both put tyre contact at z + 84 cm.
const size=100, half=size/2, level=.84
const tile=x=>Math.floor((x+half)/size)
// Use the common cornice height to vary finishes per building. The fourth
// byte selects masonry coordinates in the shader, keeping both faces aligned.
function facade(a,b,c){
  const tone=Math.sin(Math.round(Math.max(a[2],b[2],c[2])*10)*17.73)
  if(tone<-.55)return Math.abs(b[0]-a[0])>Math.abs(b[1]-a[1])?
    [142,88,71,52]:[142,88,71,53]
  if(tone<0)return [100,117,131]
  if(tone<.63)return [153,144,135]
  return [154,129,103]
}
const colors={
  ...districtColors,
  earth:[71,88,53,47],parks:[52,81,48,47],leaves:[55,94,39,56],bark:[57,48,40],
  lime:[88,118,43,56],ash:[44,78,47,56],
  sprig:[71,106,38,64],shoot:[96,127,45,64],
  zinc:[58,66,74,51],stone:[139,132,118,51],skirt:[94,91,86,51],
  glass:[26,48,57,51],door:[22,37,41,51],brass:[178,139,73,51],
  wall:facade,roof:(a,b,c)=>{
    const tag=Math.abs(b[0]-a[0])>Math.abs(b[1]-a[1])?54:55
    return Math.sin(Math.max(a[2],b[2],c[2])*4)<-.3?[111,59,43,tag]:[65,74,85,tag]
  },ridge:[175,166,153],window:[26,48,69],
  rail:[115,128,142],pole:[65,75,91],slate:[97,107,117],stripe:[195,197,196,49],
  pavement:[82,87,98,48]
}
const raised=([x,y,z],h)=>[x,y,z+h]
function quad(emit,a,b,c,d,material,shade=1){
  emit(a,b,c,material,shade)
  emit(c,b,d,material,shade)
}

// Keep the footprint, eave height and window grid from buildings.mjs.
// Only decorate public-facing walls. The window emitter supplies two
// triangles per pane, with its bottom left corner first on both of them.
function frontage(world,emit,eco){
  let face,omit=false
  function wall(a,b,top,shade){
    const x=(a[0]+b[0])/2,y=(a[1]+b[1])/2,length=Math.hypot(b[0]-a[0],b[1]-a[1])
    if(length<4||top-a[2]<4)return
    const road=world.locate(x,y)
    if(!road||road.distance>24)return
    const dx=(b[0]-a[0])/length,dy=(b[1]-a[1])/length
    const facing=(road.x-x)*dy-(road.y-y)*dx
    if(facing<=0)return
    const point=(s,z,d)=>[a[0]+dx*s+dy*d,a[1]+dy*s-dx*d,z]
    const front=(p,q,z,h,d,material,tone=1)=>quad(emit,point(p,z,d),point(q,z,d),
      point(p,z+h,d),point(q,z+h,d),material,tone*shade)
    function ledge(p,q,z,h,d,material){
      front(p,q,z,h,d,material)
      const seam=(u,v,tone)=>quad(emit,point(p,u,0),point(q,u,0),point(p,u,d),point(q,u,d),v,tone*shade)
      seam(z,'zinc',.54)
      seam(z+h,material,1.26)
      for(const s of [p,q])quad(emit,point(s,z,0),point(s,z,d),
        point(s,z+h,0),point(s,z+h,d),material,.72*shade)
    }
    ledge(0,length,top-.10,.24,.22,'zinc')
    if(!eco)front(.17,.28,a[2],top-a[2]-.1,.11,'zinc')
    const count=Math.floor(length/2.85)
    const entry=(Math.floor(count*.42)+.5)*length/count
    const doorstep=point(entry,0,.24)
    const base=world.ground(doorstep[0],doorstep[1])+level
    const entrance=facing>road.distance*.6&&road.distance>road.road.width/2+1.35&&top-base>2.8
    function path(){
      const kerb=world.locate(doorstep[0],doorstep[1])
      if(!kerb)return
      const run=kerb.distance-kerb.road.width/2-.84
      if(run<=0||run>8)return
      const n=Math.ceil(run),u=(kerb.x-doorstep[0])/kerb.distance,v=(kerb.y-doorstep[1])/kerb.distance
      function paver(i,side){
        const x=doorstep[0]+u*run*i/n-v*side,y=doorstep[1]+v*run*i/n+u*side
        return [x,y,world.ground(x,y)+level-.06]
      }
      for(let i=0;i<n;i++)quad(emit,paver(i,-1),paver(i,1),paver(i+1,-1),paver(i+1,1),'pavement',1.17)
    }
    let first=true,decorate
    return (p,q,r)=>{
      if(first){
        first=false
        const sill=p[2]-.23
        front(0,length,a[2],sill-a[2],.04,'skirt',.74)
        front(0,length,sill,.16,.13,'stone')
        // On steep streets the uphill foundation can expose a whole extra
        // storey on the downhill side. Keep its openings above local ground.
        if(!eco&&sill-base>2.4)for(let i=0;i<count;i++){
          const s=(i+.5)*length/count
          const [x,y]=point(s,0,.2)
          const floor=world.ground(x,y)+level
          for(let z=sill-2;z>floor+.52&&z>=sill-8;z-=3){
            if(entrance&&s===entry&&z<base+2.7)continue
            front(s-.76,s+.76,z-.06,1.35,.095,'stone')
            const a=point(s-.69,z,.13),b=point(s+.69,z,.13)
            emit(a,b,raised(b,1.21),'window',.73,[0,1,3])
            emit(a,raised(b,1.21),raised(a,1.21),'window',.73,[0,3,2])
            front(s-.82,s+.82,z-.1,.1,.18,'stone',1.18)
          }
        }
        if(entrance){
          decorate=streetFront({base,top,entry,length,point,front,ledge,emit,eco,world,major:road.road.major})
          path()
          const s=entry
          front(s-1.08,s+1.08,base-.42,2.95,.15,'stone',.87)
          front(s-.92,s+.92,base-.32,2.68,.19,'door')
          for(const dir of [-1,1]){
            const u=s+.43*dir
            front(u-.36,u+.36,base+.44,1.8,.22,'glass',1.45)
            front(s+.12*dir-.02,s+.12*dir+.02,base+.79,.57,.25,'brass')
          }
          ledge(s-1.32,s+1.32,base+2.42,.14,1.07,'zinc')
          front(s-1.26,s+1.26,base+2.52,.04,1.09,'stone')
        }
      }
      const along=v=>(v[0]-a[0])*dx+(v[1]-a[1])*dy
      const l=along(p),u=along(q)
      if(decorate?.(l,u,p[2]))return true
      if(entrance&&Math.abs((l+u)/2-entry)<.1&&p[2]<base+2.6)return true
      if(!eco){
        front(l-.13,u+.13,p[2]-.13,.12,.17,'stone',1.06)
        front(l-.08,u+.08,r[2]+.01,.07,.12,'zinc')
      }
      return false
    }
  }
  return (a,b,c,material,shade,uv)=>{
    if(material==='wall'&&a[2]===b[2])face=wall(a,b,c[2],shade)
    if(uv){
      if(uv[1]===1)omit=face?.(a,b,c)
      if(omit)return
    }
    emit(a,b,c,material,shade,uv)
  }
}

// Asymmetrical crowns with brighter sun-facing upper facets. Reuse city
// coordinates as a seed so reloading a tile never moves the canopy.
function tree(world,emit,x,y,eco){
  const seed=Math.sin(x*.72+y*1.35),z=world.ground(x,y)+level
  for(const [u,v] of [[.14,0],[0,.14]]){
    quad(emit,[x-u,y-v,z-.4],[x+u,y+v,z-.4],[x-u,y-v,z+3.9],[x+u,y+v,z+3.9],'bark')
  }
  const paint=seed<-.4?'lime':seed>.75?'ash':'leaves'
  function crown(u,v,h,r){
    const n=eco?5:7
    const rim=(i,upper)=>{
      const t=(i%n+(upper?.51:0))*2*Math.PI/n+seed
      const d=r*(.83+.14*Math.cos(3*t+u))
      return [u+d*Math.cos(t),v+d*Math.sin(t),h+r*((upper?.45:-.39)+.17*Math.sin(2*t+v))]
    }
    const top=[u+.2,v,h+r],base=[u,v,h-r*.89]
    for(let i=0;i<n;i++){
      const a=rim(i,false),b=rim(i+1,false),c=rim(i,true),d=rim(i+1,true)
      const tone=.95+.26*Math.sin(i+seed)
      emit(a,b,base,paint,tone*.44)
      emit(a,b,c,paint,tone*.72)
      emit(b,c,d,paint,tone*.84)
      emit(c,d,top,paint,tone*1.16)
    }
    // Soft, broken silhouettes on the outer limbs. Use the same positions
    // at every camera angle, even in the cubemap and the sun pass.
    if(!eco)for(let i=0;i<14;i++){
      const a=i*2.4+seed+u,t=i/7-.88,e=Math.sqrt(1-t*t)
      const dx=Math.cos(a),dy=Math.sin(a),w=r*(.25+.06*Math.sin(i+v))
      const px=u+dx*r*e*.82,py=v+dy*r*e*.82,pz=h+r*t*.89
      const point=(b,c)=>[px+w*(b*dy-c*.22*dx),py-w*(b*dx+c*.22*dy),pz+w*c]
      const l=point(-1,-1),m=point(1,-1),q=point(-1,1),p=point(1,1)
      const hue=seed<-.4?'shoot':'sprig',bright=.83+t*.3+(dy-dx)*.14
      emit(l,m,q,hue,bright,[0,1,2])
      emit(q,m,p,hue,bright,[2,1,3])
    }
  }
  crown(x,y,z+4.95+seed*.5,2.35)
  if(!eco){
    crown(x+1.28,y+seed,z+3.93,1.5)
    crown(x-1.42,y-seed,z+4.31,1.69)
    for(let i=0;i<5;i++){
      const a=i*2.4+seed
      crown(x+1.53*Math.cos(a),y+1.53*Math.sin(a),z+4.2+i*.42,.97+.21*Math.sin(a))
    }
  }
}

// Line-local coordinates: along the OSM segment, right of it, above ground.
// Split long lines before assigning ownership, including motorways spanning
// several tiles. End caps belong only at the two original ends.
function spans(a,b,owns,ground,draw){
  const length=Math.hypot(b[0]-a[0],b[1]-a[1])
  if(!length)return
  const dx=(b[0]-a[0])/length,dy=(b[1]-a[1])/length
  const point=(s,r=0,h=0)=>{
    const x=a[0]+s*dx+r*dy,y=a[1]+s*dy-r*dx
    return [x,y,ground(x,y)+level+h]
  }
  const n=Math.ceil(length/32)
  for(let i=0;i<n;i++){
    const s=(i+.5)*length/n
    if(owns(a[0]+s*dx,a[1]+s*dy))draw(point,i*length/n,i===n-1?length:(i+1)*length/n,length)
  }
}

function terrain(world,cx,cy,owns,emit,eco){
  const land=world.land(cx,cy,half)
  const step=5,n=size/step,x0=cx-half,y0=cy-half
  const cover=Array(n*n).fill('earth')
  // Rasterise the real park and water polygons once per tile. The same
  // triangle grid on both sides of their boundaries avoids coplanar faces.
  for(const kind of ['parks','water'])for(const line of land[kind]){
    for(let row=0;row<n;row++){
      const y=y0+(row+.5)*step,cuts=[]
      for(let i=0,j=line.length-2;i<line.length;j=i,i+=2){
        const a=line[i+1],b=line[j+1]
        if((a>y)!==(b>y))cuts.push(line[i]+(line[j]-line[i])*(y-a)/(b-a))
      }
      cuts.sort((a,b)=>a-b)
      for(let j=1;j<cuts.length;j+=2){
        const start=Math.max(0,Math.round((cuts[j-1]-x0)/step))
        const end=Math.min(n,Math.round((cuts[j]-x0)/step))
        for(let i=start;i<end;i++)cover[row*n+i]=kind
      }
    }
  }
  const grid=Array.from({length:(n+1)**2},(_,i)=>{
    const x=x0+i%(n+1)*step,y=y0+Math.floor(i/(n+1))*step
    return [x,y,world.ground(x,y)+level-.12]
  })
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const k=j*(n+1)+i,a=grid[k],b=grid[k+1],c=grid[k+n+1],d=grid[k+n+2]
    const kind=cover[j*n+i]
    const shade=Math.max(.68,Math.min(1.23,.95+.11*(b[2]-c[2])))
    quad(emit,a,b,c,d,kind,shade)
    if(kind!=='parks'||eco)continue
    const seed=Math.sin(a[0]*12.99+a[1]*17.77)
    if(seed<.85)continue
    const x=a[0]+2+seed,y=a[1]+2+Math.cos(a[0]-a[1])
    const street=world.locate(x,y)
    if(street&&street.distance<street.road.width/2+4)continue
    tree(world,emit,x,y,true)
  }
  for(const kind of ['river','rail'])for(const line of land[kind]){
    for(let i=2;i<line.length;i+=2){
      const x=line[i-2],y=line[i-1],u=line[i],v=line[i+1]
      if(Math.min(x,u)>cx+half||Math.max(x,u)<cx-half||
        Math.min(y,v)>cy+half||Math.max(y,v)<cy-half)continue
      spans([x,y],[u,v],owns,world.ground,(point,lo,hi)=>{
        const water=kind==='river',halfWidth=water?5:1.55,n=Math.ceil((hi-lo)/2)
        for(let j=0;j<n;j++){
          const a=lo+(hi-lo)*j/n,b=lo+(hi-lo)*(j+1)/n
          const band=(offset,r,h,m)=>quad(emit,point(a,offset-r,h),point(a,offset+r,h),
            point(b,offset-r,h),point(b,offset+r,h),m)
          band(0,halfWidth,-.07,water?'water':'pole')
          if(!water&&!eco)for(const side of [-.72,.72])band(side,.06,-.045,'rail')
        }
      })
    }
  }
}

function lamp(point,s,edge,emit,lamps,world){
  const base=point(s,edge+1.43),light=point(s,edge-.5)
  if(world.locate(base[0],base[1])?.onRoad)return
  const [x,y,z]=base,top=z+5.9
  for(const [u,v] of [[.066,0],[0,.066]]){
    quad(emit,[x-u,y-v,z-.2],[x+u,y+v,z-.2],[x-u,y-v,top],[x+u,y+v,top],'slate')
  }
  const tip=[light[0],light[1],top+.27]
  quad(emit,[x,y,top-.12],[x,y,top],raised(tip,-.11),tip,'slate')
  const bulb=[tip[0],tip[1],top+.105]
  const a=point(s-.27,edge-.5),b=point(s+.27,edge-.5)
  quad(emit,[a[0],a[1],top+.08],[b[0],b[1],top+.08],
    [a[0],a[1],top+.21],[b[0],b[1],top+.21],'lit')
  lamps.push([bulb,.84])
}

function street(road,owns,world,degree,emit,lamps,eco){
  const {a,b,width,major,from,to}=road,r=width/2
  const start=degree.get(from)>2?4.7:0,end=degree.get(to)>2?4.7:0
  const period=major?32:43
  spans(a,b,owns,world.ground,(point,lo,hi,length)=>{
    const n=Math.ceil((hi-lo)/1.8)
    if(!eco&&length>9){
      for(let s=5.1;s<length-3;s+=20)if(s>=lo&&s<hi){
        furniture(world,point,s,road.id%2?1:-1,r,emit,road.id+Math.floor(s))
      }
    }
    if(major&&length>=11){
      const trees=Math.ceil(length/23)
      for(let j=0;j<trees;j++){
        const s=(j+.5)*length/trees
        if(s<lo||s>=hi)continue
        for(const side of [-1,1]){
          const [x,y]=point(s,side*(r+3.9))
          const hit=world.locate(x,y)
          if(!hit||hit.distance<hit.road.width/2+3)continue
          const area=world.near(x,y,2.9)
          if(area.buildings.length||area.rails.length)continue
          tree(world,emit,x,y,eco)
        }
      }
    }
    const posts=[]
    const firstPost=major&&length<15&&length>11&&road.id%3===1?length/2:10
    for(let s=firstPost;s<length-5;s+=period){
      posts.push(s)
      if(s>=lo&&s<hi)lamp(point,s,r,emit,lamps,world)
    }
    const pool=s=>posts.reduce((light,p)=>Math.max(light,1/(1+((s-p)/5.5)**2)),0)
    for(let i=0;i<n;i++){
      const u=lo+(hi-lo)*i/n,v=lo+(hi-lo)*(i+1)/n
      const near=pool(u),far=pool(v)
      for(const side of [-1,1]){
        const e=side*r
        // The extra row under the white edge paint keeps it flush on hills
        // where a 4 m chord across a kink in the DGM would bury the stripe.
        const row=major?[0,e-side*.28,e]:[0,e]
        for(let j=1;j<row.length;j++){
          const x=row[j-1],y=row[j],f=.5+x/width,g=.5+y/width
          const p=point(u,x),q=point(v,x),a=point(u,y),b=point(v,y)
          emit(p,a,q,'tarmac',1,[[f,near],[g,near],[f,far]])
          emit(q,a,b,'tarmac',1,[[f,far],[g,near],[g,far]])
        }
        // Leave asphalt continuous at junctions. Shoulders are below it.
        quad(emit,point(u,e-side*.08,-.04),point(u,e+side*1.25,-.04),
          point(v,e-side*.08,-.04),point(v,e+side*1.25,-.04),'pavement')
        if(major&&u>=start&&v<=length-end){
          const inner=e-side*.33,outer=e-side*.22
          quad(emit,point(u,inner,.016),point(u,outer,.016),point(v,inner,.016),point(v,outer,.016),'stripe',.82)
        }
      }
      if(width>=6){
        // Clip the paint at intersections and keep the dash phase continuous
        // when a long street is split by a tile boundary.
        const first=Math.max(u,start),last=Math.min(v,length-end)
        for(let k=Math.floor(first/7)*7;k<last;k+=7){
          const l=Math.max(first,k),h=Math.min(last,k+2.65)
          if(h>l)quad(emit,point(l,-.075,.016),point(l,.075,.016),point(h,-.075,.016),point(h,.075,.016),'stripe')
        }
      }
    }
    for(const sign of [-1,1]){
      if(sign<0?lo>0:hi<length)continue
      const s=sign<0?0:length
      const arc=(t,d=r,h=0)=>point(s+sign*d*Math.sin(t),d*Math.cos(t),h)
      for(let j=0;j<12;j++){
        const a=Math.PI*j/12,b=Math.PI*(j+1)/12
        emit(point(s),arc(a),arc(b),'tarmac')
        quad(emit,arc(a,r-.08,-.04),arc(a,r+1.25,-.04),
          arc(b,r-.08,-.04),arc(b,r+1.25,-.04),'pavement')
      }
    }
  })
}

// Both steel faces coincide with the physics envelope, 8 cm from the axis.
// The beam follows the slope even on long, curved hillside roads.
function barrier(rail,owns,ground,emit,lamps){
  spans(rail.a,rail.b,owns,ground,(point,lo,hi,length)=>{
    const n=Math.ceil((hi-lo)/2)
    for(let i=0;i<n;i++){
      const u=lo+(hi-lo)*i/n,v=lo+(hi-lo)*(i+1)/n
      for(const side of [-.08,.08]){
        for(const [bottom,top,tone] of [[.44,.52,.62],[.52,.68,1.22],[.68,.78,.85]]){
          quad(emit,point(u,side,bottom),point(u,side,top),point(v,side,bottom),point(v,side,top),'rail',tone)
        }
      }
      quad(emit,point(u,-.08,.78),point(u,.08,.78),point(v,-.08,.78),point(v,.08,.78),'rail',1.45)
      if(i===0&&lo===0||i===n-1&&hi===length){
        const s=u===0?0:length
        quad(emit,point(s,-.08,.44),point(s,.08,.44),point(s,-.08,.78),point(s,.08,.78),'kerb')
      }
    }
    for(let s=.24;s<length;s+=3){
      if(s<lo||s>=hi)continue
      for(const side of [-.055,.055])quad(emit,point(s-.056,side,-.2),point(s+.056,side,-.2),
        point(s-.056,side,.49),point(s+.056,side,.49),'pole')
      if(s%9<1){
        for(const r of [-.081,.081])quad(emit,point(s-.09,r,.52),point(s+.09,r,.52),
          point(s-.09,r,.69),point(s+.09,r,.69),'beacon')
        lamps.push([point(s,0,.79),.32,'beacon'])
      }
    }
  })
}

// Bound the emitted geometry, including large factories that can extend far
// outside the owning tile. Test each side plane before submitting draw calls.
function visibility(bytes){
  const points=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4)
  let x=Infinity,y=Infinity,z=Infinity,u=-Infinity,v=-Infinity,w=-Infinity
  for(let i=0;i<points.length;i+=4){
    x=Math.min(x,points[i]);u=Math.max(u,points[i])
    y=Math.min(y,points[i+1]);v=Math.max(v,points[i+1])
    z=Math.min(z,points[i+2]);w=Math.max(w,points[i+2])
  }
  return ({eye,forward,right,up,lens})=>{
    if(x-eye[0]>188||eye[0]-u>188||y-eye[1]>188||eye[1]-v>188)return false
    function inside(axis,scale){
      const a=forward[0]+axis[0]*scale,b=forward[1]+axis[1]*scale,c=forward[2]+axis[2]*scale
      return a*((a>0?u:x)-eye[0])+b*((b>0?v:y)-eye[1])+c*((c>0?w:z)-eye[2])>=0
    }
    return inside(right,lens[0])&&inside(right,-lens[0])&&inside(up,lens[1])&&inside(up,-lens[1])
  }
}

export function freeTile(world,ix,iy,eco=false){
  const cx=ix*size,cy=iy*size,owns=(x,y)=>tile(x)===ix&&tile(y)===iy
  const {emit,finish}=meshWriter(true,65536,colors),lamps=[]
  const area=world.near(cx,cy,half+16)
  terrain(world,cx,cy,owns,emit,eco)
  const degree=new Map()
  for(const road of area.roads)for(const id of [road.from,road.to])degree.set(id,(degree.get(id)||0)+1)
  for(const road of area.roads)street(road,owns,world,degree,emit,lamps,eco)
  for(const rail of area.rails)barrier(rail,owns,world.ground,emit,lamps)
  const houses=area.buildings.filter(({ring})=>{
    const xs=ring.map(p=>p[0]),ys=ring.map(p=>p[1])
    return owns((Math.min(...xs)+Math.max(...xs))/2,(Math.min(...ys)+Math.max(...ys))/2)
  })
  buildings({buildings:houses.map(h=>h.ring),route:[[cx,cy]],eco},
    {heights:houses.map(h=>h.height)},(x,y)=>world.ground(x,y)+level,frontage(world,emit,eco))
  const mesh=finish(lamps)
  mesh.visible=visibility(mesh.bytes)
  return mesh
}

// Keep only the 5 × 5 neighbourhood on the GPU. A normal boundary crossing
// reuses twenty buffers. No rebuild for camera, weather or steering changes.
export function cityStream(world,eco=false){
  const cache=new Map()
  let x,y,parts
  return (car,upload)=>{
    const u=tile(car.x),v=tile(car.y)
    if(x===u&&y===v)return parts
    x=u;y=v
    const keep=new Set()
    for(let i=x-2;i<=x+2;i++)for(let j=y-2;j<=y+2;j++){
      const key=i+10000*j
      keep.add(key)
      if(!cache.has(key))cache.set(key,upload(freeTile(world,i,j,eco)))
    }
    for(const [key,part] of cache)if(!keep.has(key)){
      part.dispose()
      cache.delete(key)
    }
    parts=[...cache.values()]
    return parts
  }
}

// The circuit car already follows longitudinal grade. Account for the local
// cross slope under each tyre as well. Keep the XY collision footprint fixed
// and fit one plane to the four heights for the body, lights and spoiler.
export function freeVehicle(world,detail=false){
  const vehicle=vehicleBuffer({detail})
  return (car,cockpit=false)=>{
    const body=vehicle(car,cockpit),{bytes}=body
    const points=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4)
    const s=Math.sin(car.yaw),c=Math.cos(car.yaw),axle=1.32/Math.hypot(1,car.grade)
    function support(side,along){
      const wheel=car.wheels?.[(along>0?0:2)+(side<0?0:1)]
      if(wheel)return wheel.z-car.z-along*car.grade
      const x=car.x+s*along+c*side,y=car.y+c*along-s*side
      const street=world.locate(x,y)
      const edge=street?street.distance-street.road.width/2:Infinity
      const drop=edge<=0?0:edge<=1.25?.04:.12
      return world.ground(x,y)-drop-car.z-along*car.grade
    }
    const fl=support(-.8,axle),fr=support(.8,axle),rl=support(-.8,-axle),rr=support(.8,-axle)
    const lift=(fl+fr+rl+rr)/4,lean=(fr+rr-fl-rl)/3.2,pitch=(fl+fr-rl-rr)/(4*axle)
    const twist=(fr+rl-fl-rr)/4
    for(let i=0;i<points.length;i+=4){
      const x=points[i]-car.x,y=points[i+1]-car.y
      const side=c*x-s*y,along=s*x+c*y,tyre=bytes[i*4+15]===222
      if(!tyre&&car.wheels)points[i+2]+=car.heave+car.bodyLean*side+car.bodySlope*along
      else points[i+2]+=lift+lean*side+pitch*along+(tyre?Math.sign(side*along)*twist:0)
    }
    return body
  }
}

export function createFreeScene(canvas,world,eco=false){
  return createScene(canvas,{course:true,eco},null,
    {tiles:cityStream(world,eco),vehicle:freeVehicle(world,true),traffic:state=>trafficMesh(world,state,eco)})
}
