// Original traffic models, built in local right / forward / up coordinates.
// Keep the shader's wheel, paint, glazing, trim and emissive channels.
import {meshWriter} from './scene.mjs'

const paint=[[49,106,146],[188,194,194],[139,49,39],[39,55,64],[207,180,118],[32,99,87],[229,226,217]]
const colors={
  ...Object.fromEntries(paint.map((rgb,i)=>['car'+i,[...rgb,224]])),
  glass:[34,65,84,225],rim:[153,163,165,226],rubber:[26,30,36,222],trim:[32,36,42,227],
  dipped:[220,244,255,255],tail:[126,18,16,255],stop:[255,41,20,255],amber:[255,164,22,255],
  plate:[184,194,191],shadow:[24,30,33],red:[255,29,18,255],green:[37,255,141,255],
  lens:[33,42,45],frame:[16,26,32],post:[94,103,106],line:[208,208,198,49],
  jacket:[154,89,50],coat:[68,92,91],jeans:[45,55,71],scarf:[176,136,68],skin:[159,113,80]
}

function quad(emit,a,b,c,d,m,k=1){
  emit(a,b,c,m,k)
  emit(c,b,d,m,k)
}

function basis(city,{x,y,yaw},base=.84,tilt=true){
  const u=Math.sin(yaw),v=Math.cos(yaw)
  const ground=(w,l)=>city.ground(x+w*v+l*u,y-w*u+l*v)
  const z=ground(0,0)+base
  const side=tilt?(ground(.82,0)-ground(-.82,0))/1.64:0
  const pitch=tilt?(ground(0,1.32)-ground(0,-1.32))/2.64:0
  return (w,l,h)=>[x+w*v+l*u,y-w*u+l*v,z+h+w*side+l*pitch]
}

// A four-sided, optionally tapered bar. Used for posts and jointed limbs.
function bar(emit,p,[x,y,z],[u,v,w],r,m,t=r){
  const lo=[p(x-r,y-r,z),p(x-r,y+r,z),p(x+r,y+r,z),p(x+r,y-r,z)]
  const hi=[p(u-t,v-t,w),p(u-t,v+t,w),p(u+t,v+t,w),p(u+t,v-t,w)]
  for(let i=0;i<4;i++)quad(emit,lo[i],lo[(i+1)%4],hi[i],hi[(i+1)%4],m,.77+i*.075)
  quad(emit,hi[0],hi[1],hi[3],hi[2],m)
}

function wheel(emit,p,side,l,phase,detail){
  const n=detail?16:8,centre=p(side*.906,l,.322)
  const at=(a,r,w)=>p(side*w,l+Math.cos(a)*r,.322+Math.sin(a)*r)
  for(let i=0;i<n;i++){
    const a=2*Math.PI*i/n,b=2*Math.PI*(i+1)/n
    const u=at(a,.322,.91),v=at(b,.322,.91)
    quad(emit,u,v,at(a,.322,.67),at(b,.322,.67),'rubber',.85+.15*Math.cos(a))
    if(detail){
      const x=at(a,.218,.916),y=at(b,.218,.916)
      quad(emit,u,v,x,y,'rubber')
      emit(centre,x,y,'trim')
      if(i%2===0)quad(emit,at(a+phase,.047,.92),at(a+phase,.212,.92),
        at(b+phase,.047,.92),at(b+phase,.212,.92),'rim')
    }else{
      emit(centre,u,v,'rubber')
      emit(p(side*.918,l,.322),at(a,.175,.918),at(b,.175,.918),'rim',.82)
    }
  }
}

function vehicle(emit,lamps,city,car,tick,detail){
  const p=basis(city,car,car.parked?.813:.84),body='car'+car.style
  const wagon=car.style===1||car.style===5,compact=car.style===2||car.style===6
  const top=wagon?1.63:compact?1.51:1.415
  const back=wagon?-1.57:compact?-1.24:-.94
  const tail=wagon?-1.97:compact?-1.84:-1.72
  // Successive belt and sill sections taper toward the bumpers. Tyres are
  // proud of the body and have a dark arch even on silver bodywork.
  const belt=[[-2.13,.77,.85],[-1.88,.858,.966],[-1.26,.877,1.004],
    [1.12,.877,.937],[1.81,.834,.866],[2.12,.76,.756]]
  const rear=car.parked?'trim':car.brake?'stop':'tail'
  const head=car.parked?'glass':'dipped'
  const flash=!car.parked&&tick%72<36
  quad(emit,p(-.89,-2,.036),p(.89,-2,.036),p(-.89,2,.036),p(.89,2,.036),'shadow')
  for(const [i,[l,w,h]] of belt.entries()){
    if(!i)continue
    const [a,b,z]=belt[i-1]
    quad(emit,p(-b,a,z),p(b,a,z),p(-w,l,h),p(w,l,h),body,1.09)
    for(const k of [-1,1]){
      quad(emit,p(b*k,a,z),p(w*k,l,h),p((b+.012)*k,a,z-.132),p((w+.012)*k,l,h-.132),body,.94)
      quad(emit,p((b+.012)*k,a,z-.132),p((w+.012)*k,l,h-.132),p(b*k,a,.244),p(w*k,l,.244),body,.73)
    }
  }
  for(const k of [-1,1]){
    const [l,w,h]=k<0?belt[0]:belt.at(-1),d=l+k*.009
    quad(emit,p(-w,l,.244),p(w,l,.244),p(-w,l,h),p(w,l,h),body,.8)
    quad(emit,p(-.662,d,.277),p(.662,d,.277),p(-.645,d,.45),p(.645,d,.45),'trim')
    quad(emit,p(-.223,d+k*.006,.386),p(.223,d+k*.006,.386),
      p(-.223,d+k*.006,.488),p(.223,d+k*.006,.488),'plate')
    for(const side of [-1,1]){
      const z=k<0?.705:.625
      const light=k<0?rear:head
      quad(emit,p(.305*side,d,z),p(.744*side,d,z-.026),p(.34*side,d,z+.069),p(.741*side,d,z+.08),light)
      if(!car.parked)lamps.push([p(.612*side,d+k*.045,z+.045),k<0&&!car.brake?.37:.89,light])
      if(flash&&car.indicator===side){
        quad(emit,p(.55*side,d,z-.071),p(.741*side,d,z-.071),p(.55*side,d,z-.03),p(.741*side,d,z-.03),'amber')
        lamps.push([p(.68*side,d+k*.05,z-.04),1,'amber'])
      }
    }
  }
  quad(emit,p(-.648,back,top),p(.648,back,top),p(-.648,.37,top),p(.648,.37,top),body,1.12)
  quad(emit,p(-.787,1.15,.944),p(.787,1.15,.944),p(-.648,.37,top),p(.648,.37,top),'glass')
  quad(emit,p(-.803,tail,.969),p(.803,tail,.969),p(-.648,back,top),p(.648,back,top),'glass',.78)
  if(car.brake)quad(emit,p(-.25,back-.08,top-.058),p(.25,back-.08,top-.058),
    p(-.25,back-.057,top-.022),p(.25,back-.057,top-.022),'stop')
  for(const k of [-1,1]){
    const side=(w,l,z)=>p(k*w,l,z)
    quad(emit,side(.803,tail,.969),side(.787,1.15,.944),side(.648,back,top),side(.648,.37,top),'glass',.9)
    quad(emit,side(.808,tail,.969),side(.813,tail+.2,.969),side(.653,back,top),side(.655,back+.16,top),body)
    quad(emit,side(.803,1.15,.944),side(.808,1.076,.944),side(.654,.37,top),side(.654,.288,top),body)
    quad(emit,side(.82,-.4,.986),side(.82,-.309,.982),side(.67,-.39,top),side(.67,-.31,top),'trim')
    quad(emit,side(.868,-.899,.26),side(.868,.899,.26),side(.902,-.899,.158),side(.902,.899,.158),'trim')
    for(const l of [-1.34,1.34])wheel(emit,p,k,l,-(car.s||0)/.322,detail)
    if(detail){
      for(const l of [-.47,.56]){
        quad(emit,side(.898,l,.77),side(.898,l+.18,.77),side(.898,l,.794),side(.898,l+.18,.794),'rim')
      }
      bar(emit,p,[k*.86,.836,.933],[k*.89,.84,1.012],.068,'trim',.047)
    }
  }
}

function signal(emit,lamps,city,light,eco){
  // Origin of the head is offset from the line centre to the near pavement.
  const road=basis(city,light),w=light.width/2
  const {x,y}=light.post
  const p=basis(city,{x,y,yaw:light.yaw},.8,false)
  quad(emit,road(-w+.18,-.16,.031),road(w-.23,-.16,.031),
    road(-w+.18,.16,.031),road(w-.23,.16,.031),'line')
  bar(emit,p,[0,0,-.17],[0,0,2.77],.065,'post')
  bar(emit,p,[0,0,2.32],[0,0,3.54],.234,'frame')
  quad(emit,p(-.254,-.235,2.302),p(.254,-.235,2.302),p(-.254,-.235,3.56),p(.254,-.235,3.56),'plate')
  quad(emit,p(-.229,-.244,2.329),p(.229,-.244,2.329),p(-.229,-.244,3.533),p(.229,-.244,3.533),'frame')
  for(const [i,color] of ['red','amber','green'].entries()){
    const z=3.294-i*.361,active=light.color===color
    const disc=a=>p(.137*Math.cos(a),-.258,z+.137*Math.sin(a))
    const n=eco?8:14
    for(let j=0;j<n;j++)emit(p(0,-.259,z),disc(2*Math.PI*j/n),disc(2*Math.PI*(j+1)/n),active?color:'lens')
    quad(emit,p(-.142,-.246,z+.15),p(.142,-.246,z+.15),p(-.142,-.41,z+.111),p(.142,-.41,z+.111),'trim')
    if(active)lamps.push([p(0,-.315,z),1,color])
  }
}

function walker(emit,city,a){
  const p=basis(city,a,.801,false),coat=a.id%2?'coat':'jacket'
  const bob=.032*(1-a.stride**2)
  for(const k of [-1,1]){
    const swing=k*a.stride
    const ankle=[k*.101,swing*.285,.108+.047*Math.max(0,swing)]
    const knee=[k*.103,swing*.128+.089,.502+bob]
    bar(emit,p,[k*.104,0,.892+bob],knee,.103,'jeans',.078)
    bar(emit,p,knee,ankle,.078,'jeans',.057)
    bar(emit,p,[ankle[0],ankle[1]+.049,ankle[2]-.107],ankle,.078,'trim',.06)
    bar(emit,p,[k*.212,0,1.345+bob],[k*.222,-swing*.243,.883+bob],.074,coat,.051)
  }
  bar(emit,p,[0,0,.775+bob],[0,.015,1.421+bob],.181,coat,.191)
  bar(emit,p,[0,0,1.389+bob],[0,.045,1.49+bob],.153,'scarf',.127)
  bar(emit,p,[0,.039,1.47+bob],[0,.039,1.672+bob],.089,'skin',.107)
  bar(emit,p,[0,0,1.622+bob],[0,0,1.733+bob],.112,'trim',.092)
}

export function trafficMesh(city,state,eco=false){
  const {emit,finish}=meshWriter(true,state?256*1024:16,colors),lamps=[]
  if(!state)return finish()
  for(const car of state.vehicles)vehicle(emit,lamps,city,car,state.tick,!eco&&car.near)
  for(const light of state.lights)signal(emit,lamps,city,light,eco)
  for(const a of state.walkers)walker(emit,city,a)
  return finish(lamps)
}
