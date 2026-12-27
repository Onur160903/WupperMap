// WM 26. All profiles are in metres, origin on the road under the
// wheelbase midpoint. The game uses +X right, +Y forward and +Z up.
// A material ID occupies the last byte of each interleaved vertex.
// The terrain fitter recognises the *entire* unsprung assembly by ID 222.
const wheel=222, sideMirror=223, paint=224, glass=225, metal=226, trim=227, instrument=228, rearView=229, lamp=255
const black=0x10151c, ink=0x070b10, slate=0x262e38, silver=0xd4dce4, copper=0xf57817
const sides=[-1,1]
const {sin,cos,PI}=Math
const mix=(a,b,t)=>a+(b-a)*t
const lerp=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t))
const range=n=>Array.from({length:n+1},(_,i)=>i/n)

// The shell has mirrored, two-sided strips. Smooth equal-material corners
// by their interior angle, not their triangle count. A crease over 42° stays
// sharp. Reconcile opposite winding before accumulation. The shader finally
// flips the normal toward the eye, just as it does for flat surfaces.
function smoothNormals(data,raw){
  const vertices=new Map(),output=new Float32Array(data.length/4*3)
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
  const edge=(a,b)=>[data[b]-data[a],data[b+1]-data[a+1],data[b+2]-data[a+2]]
  for(let f=0;f<data.length;f+=12){
    const tag=raw[f+3]>>>24
    if(tag!==paint&&tag!==glass)continue
    const a=edge(f,f+4),b=edge(f,f+8)
    const n=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
    const length=Math.hypot(...n)
    if(length<1e-10)continue
    for(let i=0;i<3;i++)n[i]/=length
    for(let i=0;i<3;i++){
      const index=f+i*4
      const u=edge(index,f+(i+1)%3*4),v=edge(index,f+(i+2)%3*4)
      const key=[tag,...[0,1,2].map(j=>Math.round(data[index+j]*10000))].join(':')
      if(!vertices.has(key))vertices.set(key,[])
      vertices.get(key).push({index:index/4*3,n,angle:Math.atan2(length,dot(u,v))})
    }
  }
  const threshold=cos(42*PI/180)
  for(const corners of vertices.values())for(const {index,n} of corners){
    const sum=[0,0,0]
    for(const other of corners){
      const cosine=dot(n,other.n)
      if(Math.abs(cosine)<threshold)continue
      const weight=other.angle*Math.sign(cosine)
      for(let j=0;j<3;j++)sum[j]+=other.n[j]*weight
    }
    const length=Math.hypot(...sum)
    for(let j=0;j<3;j++)output[index+j]=sum[j]/length
  }
  return output
}

function mesh(fixedMaterial){
  const vertices=[]
  function vertex(p,rgb,m){
    vertices.push(...p,((fixedMaterial??m)<<24)|((rgb&255)<<16)|(rgb&65280)|(rgb>>16))
  }
  function tri(a,b,c,col,m=trim){
    vertex(a,col,m);vertex(b,col,m);vertex(c,col,m)
  }
  function quad(a,b,c,d,col,m){
    if(Array.isArray(col)){
      const [u,v,w,q]=col.length===2?[col[0],col[0],col[1],col[1]]:col
      vertex(a,u,m);vertex(b,v,m);vertex(c,w,m)
      vertex(a,u,m);vertex(c,w,m);vertex(d,q,m)
    }else{
      tri(a,b,c,col,m);tri(a,c,d,col,m)
    }
  }
  function sweep(rows,colours,materials=[]){
    for(let i=1;i<rows.length;i++){
      const a=rows[i-1],b=rows[i]
      for(let j=0;j<a.length-1;j++){
        quad(a[j],b[j],b[j+1],a[j+1],colours[j],materials[j])
      }
    }
  }
  function box(x,y,z,w,l,h,col,m){
    const row=side=>[[-w,-l],[w,-l],[w,l],[-w,l],[-w,-l]].map(
      ([u,v])=>[x+u/2,y+v/2,z+side*h/2])
    const [a,b]=sides.map(row)
    sweep([a,b],Array(4).fill(col),Array(4).fill(m))
    quad(a[0],a[1],a[2],a[3],col,m)
    quad(b[0],b[1],b[2],b[3],col,m)
  }
  // Loft a strip, with a second coordinate function for the opposite edge.
  function strip(n,left,right,col,m){
    sweep(range(n).map(t=>[left(t),right(t)]),[col],[m])
  }
  function build(smooth=false){
    // Strips may collapse to one point at the rim, mirror or wheel arch.
    // Cull the zero-area halves before computing normals or sending faces.
    const input=new Float32Array(vertices)
    let next=0
    for(let i=0;i<input.length;i+=12){
      const x=input[i+4]-input[i],y=input[i+5]-input[i+1],z=input[i+6]-input[i+2]
      const u=input[i+8]-input[i],v=input[i+9]-input[i+1],w=input[i+10]-input[i+2]
      if((y*w-z*v)**2+(z*u-x*w)**2+(x*v-y*u)**2<1e-20)continue
      for(let j=0;j<12;j++)vertices[next++]=vertices[i+j]
    }
    const data=new Float32Array(vertices.slice(0,next))
    const raw=new Uint32Array(data.buffer)
    for(let i=3;i<next;i+=4)raw[i]=vertices[i]
    return {data,raw,normals:smooth?smoothNormals(data,raw):null}
  }
  return {tri,quad,sweep,box,strip,build}
}

// The upper section is continuous across the bonnet, cabin floor and deck.
// Lower sections follow the arch itself, leaving a hollow, lined wheel well.
const rear=-2.239,nose=2.137,axle=1.32,radius=.353,arch=.421,foot=arch+.021
const bulb=(y,center,length)=>Math.exp(-(((y-center)/length)**2))
const width=y=>.909+.078*bulb(y,-1.34,.72)+.061*bulb(y,1.33,.68)
  -.08*bulb(y,2.38,.36)-.055*bulb(y,-2.62,.45)
const shoulder=y=>.835+.057*bulb(y,-1.36,.74)+.031*bulb(y,1.32,.68)
  -.155*bulb(y,2.39,.53)-.017*bulb(y,-2.4,.28)
const deck=y=>.833-.155*bulb(y,2.38,.76)+.037*bulb(y,-2.3,.24)
const fascia=(s,t)=>(s<0?rear:nose)+s*.149*(1-.45*t*t-.55*t**8)
const edge=(s,x,y)=>[s*x,y,deck(y)+.016*(1-x*x/.64)]
function shell(g){
  for(const s of sides){
    const section=(y,h)=>{
      const w=width(y), z=shoulder(y), rim=h>.16?1:0
      const side=(x,t)=>[s*x,y,mix(h,z,t)]
      return [[s*(w-.048+.067*rim),y,h], side(w-.039+.053*rim,.16),
        side(w-.029+.032*rim,.34),side(w-.012+.009*rim,.53),side(w+.003,.74),side(w+.003,.83),side(w,.89),
        side(w-.015,.96),[s*(w-.048),y,z],[s*.793,y,mix(deck(y),z,.63)],
        edge(s,.685,y),edge(s,.553,y),edge(s,.464,y),edge(s,.318,y),edge(s,0,y)]
    }
    const panels=(stations,underCabin=false)=>{
      g.sweep(stations.map(([y,h])=>section(y,h).slice(0,underCabin?10:15)),
        [[0xad3f08,0xc24808],[0xc24808,0xd95609],[0xda5809,0xec6511],[0xec6511,0xfc7615],
          [0xe35009,0xef6112],[0xef6112,0xff8522],[0xff8522,0xffa43f],[0xffa43f,0xff8a28],
          [0xff8321,0xed6514],[0xed6514,0xf57b18],0xff8222,0xfe942f,0xf98219,copper],Array(14).fill(paint))
    }
    const skirt=(a,b,n,underCabin=false)=>{
      const ys=range(n).map(t=>mix(a,b,t))
      panels(ys.map(y=>[y,.156]),underCabin)
      g.sweep(ys.map(y=>{
        const w=width(y)
        return [[s*(w-.048),y,.156],[s*(w+.014),y,.131],[s*(w+.016),y,.104],[s*.5,y,.113]]
      }),[0x8c320b,slate,ink],[paint])
    }
    skirt(rear,-axle-foot,8)
    skirt(-axle+foot,axle-foot,16,true)
    skirt(axle+foot,nose,8)
    for(const dir of sides){
      const center=dir*axle
      const arc=range(26).map(t=>[center-arch*cos(t*PI),radius+arch*sin(t*PI)])
      const path=[[center-foot,.156],...arc,[center+foot,.156]]
      panels(path)
      g.sweep(path.map(([y,h])=>{
        const w=width(y)
        return [[s*(w+(h>.16?.019:-.048)),y,h],[s*(w+.007),y,h-.012],
          [s*.545,y,h-.024],[s*.545,y,.112]]
      }),[0x8e300a,black,ink],[paint])
    }
    // Rocker, door shut lines, handle and a recessed side extractor.
    const rib=(y,z,d=.006)=>[s*(width(y)+d),y,z]
    for(const [a,b] of [[-.835,-.665],[.749,.612]]){
      const seam=(t,d)=>rib(mix(a,b,t)+d,.722-.438*t,.009-.039*t**1.3)
      g.strip(7,t=>seam(t,0),t=>seam(t,.008),0x6a2b11)
    }
    g.strip(16,t=>rib(mix(-.656,.606,t),.275,-.03),
      t=>rib(mix(-.656,.606,t),.27,-.03),0x81360b)
    g.box(s*.94,-.594,.724,.03,.173,.027,black)
    g.box(s*.955,-.595,.727,.012,.141,.014,silver,metal)
    g.strip(6,t=>rib(.489+.323*t,.319+.263*t),t=>rib(.614+.209*t,.287+.115*t),ink)
    g.strip(6,t=>rib(.491+.323*t,.32+.263*t,.011),t=>rib(.507+.308*t,.31+.252*t,.011),0x983606,paint)
    // Twin creases and recessed bonnet heat vents.
    const hood=(x,y,d)=>[s*x,y,edge(s,x,y)[2]+d]
    g.strip(11,t=>hood(.315+.225*t,2.115-t,.006),t=>hood(.322+.239*t,2.115-t,.012),0xffae45,paint)
    g.strip(6,t=>hood(.249+.025*t,1.25+.278*t,.006),t=>hood(.422-.047*t,1.25+.278*t,.006),ink)
    for(let j=0;j<5;j++){
      const y=1.264+.053*j
      g.quad(hood(.273,y,.01),hood(.404-.009*j,y,.01),hood(.401-.009*j,y+.025,.02),
        hood(.273,y+.025,.02),slate)
    }
  }
  g.box(0,0,.138,1.1,4.52,.053,ink)
}

// Curved bumper surfaces. Decals and lamps use the very same surface so
// the leading edges stay flush, even when seen from a low grazing angle.
function bumpers(g,lights,wing){
  for(const dir of sides){
    const y=dir===1?nose:rear,w=width(y),front=dir===1
    const face=(x,z,d=0)=>[x,fascia(dir,x/w)+dir*d,z]
    const strip=(obj,a,b,z,h,d,col,m,n=10)=>obj.strip(n,
      t=>face(mix(a,b,t),z,d),t=>face(mix(a,b,t),z+h,d),col,m)
    const panel=(obj,corners,d,col,m)=>{
      const [a,b,c,e]=corners
      obj.strip(8,t=>face(...lerp(a,b,t),d),t=>face(...lerp(e,c,t),d),col,m)
    }
    for(const s of sides){
      const pts=[0,.318,.464,.553,.685,.793,w-.048,w-.015,w].sort((a,b)=>a-b)
      g.sweep(pts.map(x=>{
        const top=x<=.685?edge(s,x,y)[2]:x===.793?mix(deck(y),shoulder(y),.63):shoulder(y)
        const z=x===w?mix(.156,top,.89):x===w-.015?mix(.156,top,.96):top
        const dx=s*x
        return [[dx,y,z],face(dx,z-.022),face(dx,z-.047),face(dx,front?.492:.535),
          face(dx*.985,.31),face(dx*.975,.19),face(dx,.15,.011),face(dx,.107,.013),[dx,y,.11]]
      }),[0xff9837,copper,0xb6450f,0xee6814,0xc4420b,slate,black,ink],[paint,paint,paint,paint,paint])
      // Wrap lower bumper around to the sill.
      const end=(x,z)=>[s*(w-x),y,z]
      g.quad(end(.048,.156),end(0,mix(.156,shoulder(y),.89)),face(s*w,.524),face(s*w,.147,.011),copper,paint)
      g.quad(end(.048,.156),end(.029,mix(.156,shoulder(y),.34)),end(-.003,mix(.156,shoulder(y),.83)),
        end(0,mix(.156,shoulder(y),.89)),0xce510d,paint)
      if(front){
        const badge=corners=>panel(g,corners.map(([x,z])=>[x*s,z]),.014,black)
        badge([[0,.558],[.036,.531],[.036,.511],[0,.538]])
        badge([[.036,.531],[.073,.572],[.094,.572],[.036,.511]])
        const lampShape=[[.348,.556],[.79,.642],[.782,.523],[.412,.5]]
        const bezel=(coords,d,col,m)=>panel(g,coords.map(([x,z])=>[x*s,z]),d,col,m)
        bezel(lampShape,.008,ink)
        bezel([[.369,.548],[.776,.621],[.76,.595],[.408,.532]],.019,0xdefaff,lamp)
        // Three projectors and a vertical air curtain.
        for(let i=0;i<3;i++){
          const x=.497+.1*i,z=.518+.014*i
          strip(g,s*(x-.032),s*(x+.032),z,.023,.021,0xb3ddff,lamp,2)
        }
        bezel([[.49,.436],[.797,.462],[.741,.211],[.602,.199]],.016,ink)
        for(let i=0;i<4;i++)strip(g,s*(.604-.021*i),s*(.734+.012*i),.229+.049*i,.014,.026,slate,trim,3)
        bezel([[0,.424],[.412,.424],[.545,.177],[0,.177]],.012,ink)
        for(let i=0;i<5;i++)strip(g,0,s*(.5-.023*i),.202+.043*i,.012,.02,0x30363c,trim,4)
        continue
      }
      const back=(obj,corners,d,col,m)=>panel(obj,corners.map(([x,z])=>[s*x,z]),d,col,m)
      back(g,[[0,.751],[.849,.762],[.81,.596],[0,.582]],.01,ink)
      back(g,[[.139,.721],[.834,.738],[.785,.617],[.23,.638]],.015,0x601022)
      back(lights,[[.125,.712],[.812,.724],[.781,.694],[.172,.683]],.022,0xff2934,lamp)
      back(lights,[[.391,.644],[.779,.686],[.767,.652],[.454,.627]],.022,0xff1826,lamp)
      for(let i=0;i<5;i++){
        const a=.218+.06*i
        back(g,[[a,.668],[a+.033,.668],[a+.053,.651],[a+.027,.651]],.018,0xf43b2c,lamp)
      }
      // Black diffuser and twin, concentric stainless outlets.
      back(g,[[0,.337],[.816,.408],[.882,.151],[0,.151]],.018,black)
      back(g,[[.621,.438],[.858,.462],[.841,.439],[.616,.417]],.018,0xc31419)
      for(const x of [.121,.296,.459]){
        g.box(s*x,-2.268,.186,.024,.285,.156,ink)
        g.box(s*x,-2.409,.198,.021,.009,.118,slate)
      }
      const tip=(a,r,l)=>[s*(.665+1.24*r*cos(a)),l+.013*cos(a)+.008*sin(a),.264+r*sin(a)]
      g.sweep(range(28).map(t=>[tip(2*PI*t,.092,-2.25),tip(2*PI*t,.092,-2.399),
        tip(2*PI*t,.078,-2.4),tip(2*PI*t,.072,-2.382),tip(2*PI*t,0,-2.383)]),
        [0x76808a,silver,0x292d2f,ink],[metal,metal])
      wing.box(s*.502,-2.171,.777,.032,.126,.30,black)
    }
    if(!front){
      strip(g,-.249,.249,.398,.125,.015,ink)
      strip(g,-.23,.23,.409,.103,.02,0x27323c)
      strip(g,-.219,-.184,.412,.097,.022,0x3668b0,metal,2)
      // Engraved WM 26 lettering on a fictional test plate.
      const letters=[
        [[0,1],[.18,0],[.5,.51],[.82,0],[1,1]],
        [[0,0],[0,1],[.5,.47],[1,1],[1,0]],
        [[0,.9],[.16,1],[.86,1],[1,.85],[1,.66],[0,.09],[0,0],[1,0]],
        [[.9,1],[.6,1],[0,.58],[0,.11],[.16,0],[.84,0],[1,.1],[1,.42],[.84,.52],[0,.52]]
      ]
      letters.forEach((path,i)=>{
        const offset=-.137+.082*i+(i>1?.018:0)
        for(let j=1;j<path.length;j++){
          const [a,b]=path[j-1],[u,v]=path[j],angle=Math.atan2(v-b,u-a)
          const stroke=(x,z,k)=>face(offset+x*.052-k*.005*sin(angle),.426+.069*z+k*.005*cos(angle),.025)
          g.quad(stroke(a,b,1),stroke(u,v,1),stroke(u,v,-1),stroke(a,b,-1),silver,metal)
        }
      })
      // Inset chevron monogram.
      for(const s of sides){
        panel(g,[[0,.697],[s*.046,.65],[s*.046,.624],[0,.67]],.024,silver,metal)
        panel(g,[[s*.044,.65],[s*.095,.721],[s*.117,.721],[s*.044,.624]],.024,silver,metal)
      }
    }
  }
  wing.sweep(range(24).map(t=>{
    const x=1.752*t-.876,tip=x*x
    return [[x,-2.05+.096*tip,.898+.042*tip],[x,-2.255+.025*tip,.943+.044*tip],
      [x,-2.264+.025*tip,.917+.044*tip],[x,-2.05+.096*tip,.878+.042*tip]]
  }),[0x262e36,black,ink])
  for(const side of sides)wing.box(side*.875,-2.113,.975,.02,.262,.064,black)

}

function canopy(g,windows){
  const front=(q,t)=>[q*mix(.79,.603,t),mix(.902,.133,t)+(.144-.056*t)*(1-q*q),
    mix(.838,1.282,t)+mix(.025,.056,t)*(1-q*q)+.033*sin(t*PI)]
  const back=(q,t)=>[q*mix(.79,.603,t),mix(-1.545,-.636,t)-(.194-.103*t)*(1-q*q),
    mix(.863,1.269,t)+mix(.007,.062,t)*(1-q*q)+.017*sin(t*PI)]
  const roof=(q,t)=>{
    const p=lerp(back(q,1),front(q,1),t)
    return [p[0]+q*.012*sin(t*PI),p[1],p[2]+.057*sin(t*PI)]
  }
  const lines=range(28).map(t=>2*t-1)
  windows.sweep(lines.map(q=>range(10).map(t=>roof(q,t))),
    Array(10).fill(copper),Array(10).fill(paint))
  for(const end of [front,back]){
    const target=end===front?windows:g
    target.sweep(lines.map(q=>[0,.045,.18,.36,.54,.72,.92,.968,1].map(t=>end(q,t))),
      [ink,0x1c3446,0x1f384b,0x223e51,0x264456,0x294859,black,copper],
      [trim,glass,glass,glass,glass,glass,trim,paint])
    // Block any gaps under the curved cowl on steep viewing angles.
    g.strip(22,t=>end(2*t-1,0),t=>{
      const [x,y]=end(2*t-1,0)
      return [x,y,.807]
    },ink)
    for(const s of sides){
      const size=end===front?.068:.14
      target.sweep(range(9).map(t=>[end(s,t),end(s*(1-size),t),end(s*(.971-size),t)].map(
        ([x,y,z])=>[x,y+(end===front?.005:-.005),z+.003])),
        [0xed6812,ink],[paint])
    }
  }
  for(const s of sides){
    // A, roof rail and swept sail panel. The window is inset from all four
    // borders. Its lower edge continues the shoulder across the door.
    const side=(t,u)=>{
      const lo=lerp(back(s,t),front(s,t),u)
      const top=roof(s,u)
      return [lo[0]+(top[0]-s*.603)*t+s*.013*sin(t*PI)*sin(u*PI),
        lo[1],lo[2]+.057*sin(u*PI)*t+.023*sin(u*PI)*(1-t)]
    }
    const rows=[0,.087,.13,.21,.33,.41,.5,.61,.72,.81,.875,.917,1]
    windows.sweep(rows.map(t=>[0,.273-.125*t,.294-.124*t,.418,.449,.559,.676,.798,.91,.94,1].map(u=>side(t,u))),
      [0xf77714,ink,0x192f3e,black,0x20394b,0x20394b,0x20394b,0x20394b,ink,copper],
      [paint,trim,glass,trim,glass,glass,glass,glass,trim,paint])
    for(const [a,b,col,m] of [[0,.087,copper,paint],[.087,.13,black,trim],
      [.875,.917,ink,trim],[.917,1,copper,paint]]){
      const profile=(u,t)=>{
        const [x,y,z]=side(t,u)
        return [x+s*.005,y,z]
      }
      windows.strip(14,t=>profile(t,a),t=>profile(t,b),col,m)
    }
    g.strip(15,t=>side(0,t),t=>{
      const [x,y]=side(0,t)
      return [x,y,.802]
    },copper,paint)
    // Mirror stem, painted cap, turn repeater and inset reflective surface.
    g.quad([s*.75,.548,.917],[s*.75,.474,.908],[s*.906,.51,.958],[s*.902,.53,.988],black)
    const mirror=(u,r,y)=>{
      // The driver sits on the left. Aim each flat mirror independently.
      const x=.093*r*cos(u),z=.053*r*sin(u)+.011*r*cos(u)
      return [s*(.94+x),y-(s<0?.29:.525)*x+.072*z,1+z]
    }
    g.sweep(range(18).map(t=>[[0,.586],[.73,.567],[1,.516],[1,.446],[.83,.441],[0,.441]]
      .map(([r,y])=>mirror(2*PI*t,r,y))),[copper,copper,0xb84309,black,0x94b6c8],
      [paint,paint,paint,trim,sideMirror])
    g.box(s*1.013,.456,1.002,.027,.072,.012,0xffc15e,lamp)
  }
  // Body-coloured shark fin and shoulder extractors flanking the rear glass.
  for(const s of sides){
    windows.tri([s*.023,-.59,1.346],[s*.014,-.397,1.359],[0,-.572,1.453],copper,paint)
    for(let i=0;i<4;i++){
      const y=-1.945+.049*i
      const slot=(x,d)=>[s*x,y+d,deck(y+d)+.008+.01*(.67-x)]
      g.quad(slot(.374,0),slot(.652,0),slot(.661,.025),slot(.345,.025),black)
    }
  }
  windows.tri([-.023,-.59,1.346],[.023,-.59,1.346],[0,-.572,1.453],copper,paint)
}

// The dash, wheel and instruments are present only in first person. The
// exterior windshield is opaque in this single-pass renderer.
const driver=-.38
function cabin(g,steering){
  const dash=(x,y,z)=>[x,y-.068*(1-x*x),z+.025*(1-x*x)]
  // Continuous padded A-pillars, leaving both side windows unobstructed.
  for(const s of sides){
    const lower=[s*.79,.94,.829],upper=[s*.592,.092,1.336]
    g.sweep(range(9).map(t=>{
      const [x,y,z]=lerp(lower,upper,t)
      return [[x+s*.012,y-.08,z],[x-s*.045,y-.066,z-.008],[x-s*.075,y-.04,z-.001],
        [x-s*.084,y+.006,z+.016],[x-s*.065,y+.045,z+.017]]
    }),[0x1b222a,black,0x15191e,ink])
  }
  g.sweep(range(16).map(t=>{
    const u=t*2-1,x=.644*u,z=1.368-.066*u*u,y=.166-.059*u*u
    return [[x,y,z-.013],[x,y,z+.016],[x,-.154,z+.035]]
  }),[black,slate])
  // Tilt the mirror toward the driver's eye. Red/green encode UV for the
  // separate rear-facing camera, from the bottom left to the top right.
  const frame=(u,v,d)=>[[-u,-v],[u,-v],[u,v],[-u,v],[-u,-v]].map(
    ([x,z])=>[-.032+x,.316-.277*x-.152*z+d,1.297+z])
  const pane=frame(.132,.035,0)
  g.sweep([pane,frame(.142,.044,-.004),frame(.144,.046,.006),frame(.138,.041,.039)],
    Array(4).fill(ink))
  g.quad(pane[0],pane[1],pane[2],pane[3],[0,0xff0000,0xffff00,0x00ff00],rearView)
  g.box(-.032,.359,1.341,.046,.042,.065,black)
  g.box(-.032,.222,1.369,.048,.291,.025,black)
  g.sweep(range(20).map(t=>{
    const x=1.58*t-.79
    return [[.436,.346],[.46,.653],[.454,.724],[.481,.738],[.474,.805],
      [.491,.825],[.497,.832],[.559,.86],[.812,.851],[1.113,.814]]
      .map(([y,z])=>dash(x,y,z))
  }),[black,slate,0x535e6a,ink,0x414951,0xf6811c,black,0x262e37,0x1a2028],
    [trim,trim,metal,trim,trim,instrument])
  for(const s of sides){
    const x=s*.669
    g.box(x,.409,.798,.146,.039,.096,ink)
    for(let i=0;i<5;i++)g.box(x,.386,.764+.017*i,.128,.014,.006,0x798590,metal)
    g.box(x,.379,.797,.026,.008,.015,slate)
    const door=z=>[s*.742,.657,z]
    g.quad(door(.213),door(.889),[s*.748,-.42,.854],[s*.749,-.411,.2],slate)
    g.box(s*.734,.06,.809,.014,1.08,.014,copper,instrument)
    g.box(s*.688,.048,.686,.114,.684,.078,black)
  }
  g.box(.046,.415,.745,.258,.099,.156,ink)
  for(const s of sides)for(let i=0;i<6;i++)g.box(.047+.064*s,.353,.715+.017*i,.104,.027,.009,slate)
  // Instrument pod and sunshade along the eye line.
  g.box(driver,.573,.925,.574,.097,.182,ink)
  g.sweep(range(14).map(t=>{
    const u=t*2-1,x=driver+u*.318,z=1.048-.153*u**6
    return [[x,.425,z-.022],[x,.425,z],[x,.59,z+.018],[x,.82,.863]]
  }),[black,0x292f36,slate])
  for(const s of sides){
    const x=driver+s*.207
    g.box(x,.516,.929,.116,.005,.076,black)
    g.box(x,.506,.969,.114,.003,.004,0x526576,instrument)
  }
  // Miniature axle diagram. Its four patches follow actual wheel contact.
  const cx=driver-.204
  g.box(cx,.505,.93,.01,.004,.046,0x81949e,instrument)
  for(const s of sides)g.box(cx,.505,.93+.021*s,.066,.004,.005,0xc3d7de,instrument)
  // Flat-bottom steering wheel in local X/Z, rotated about the column.
  const circle=(a,r,d)=>[sin(a)*r,d,Math.max(-.86,cos(a))*r]
  for(let i=0;i<48;i++){
    const ring=j=>range(8).map(t=>circle(j*PI/24,.174+cos(t*2*PI)*.018,sin(t*2*PI)*.021))
    const col=i===47||i===0?0xff9a28:Math.abs(cos((i+.5)*PI/24))<.32?slate:black
    steering.sweep([ring(i),ring(i+1)],Array(8).fill(col),Array(8).fill(col===0xff9a28?instrument:trim))
  }
  for(const s of sides){
    steering.quad([s*.026,0,.025],[s*.174,0,.023],[s*.165,0,-.045],[s*.027,0,-.059],slate)
    steering.quad([s*.038,.006,0],[s*.017,.006,-.165],[0,.006,-.165],[0,.006,0],black)
    steering.box(s*.111,-.01,-.013,.061,.014,.041,ink)
    steering.box(s*.115,-.022,-.012,.025,.009,.014,0x8795a1,metal)
    steering.box(s*.130,.046,.006,.034,.015,.142,0x808a94,metal)
  }
  steering.box(0,-.012,-.009,.143,.05,.101,black)
  for(const s of sides){
    steering.quad([0,-.038,.009],[s*.013,-.038,-.007],[s*.013,-.038,-.016],[0,-.038,.001],silver,metal)
    steering.quad([s*.012,-.038,-.007],[s*.031,-.038,.013],[s*.038,-.038,.013],
      [s*.012,-.038,-.016],silver,metal)
  }
}

function digit(n,cyan=0xd4f7ff){
  const g=mesh()
  const bits=[0x3f,0x06,0x5b,0x4f,0x66,0x6d,0x7d,0x07,0x7f,0x6f,0x73,0x54][n]
  for(const [k,x,z,w,h] of [[0,0,.036,.038,.007],[1,.021,.018,.007,.031],
    [2,.021,-.018,.007,.031],[3,0,-.036,.038,.007],[4,-.021,-.018,.007,.031],
    [5,-.021,.018,.007,.031],[6,0,0,.038,.007]]){
    g.quad([x-w/2,0,z-h/2],[x+w/2,0,z-h/2],[x+w/2,0,z+h/2],[x-w/2,0,z+h/2],
      bits&(1<<k)?cyan:0x132129,instrument)
  }
  if(n===10)g.quad([-.01,0,-.003],[0,0,-.003],[.024,0,-.036],[.014,0,-.036],cyan,instrument)
  return g.build()
}

// Positive local X faces the kerb, mirrored as one assembly at placement.
// The hub, rim, disc and contact patch spin. The caliper only steers.
function wheelParts(){
  const tyre=mesh(wheel),caliper=mesh(wheel)
  const polar=(a,x,r)=>[x,r*sin(a),r*cos(a)]
  const lathe=(rows,colours,n=36)=>tyre.sweep(range(n).map(
    t=>rows.map(([x,r])=>polar(2*PI*t,x,r))),colours)
  lathe([[-.118,.202],[-.127,.29],[-.123,.323],[-.103,.348],[-.082,radius],
    [-.046,radius],[-.04,.349],[-.034,radius],[.034,radius],[.04,.349],[.046,radius],
    [.082,radius],[.105,.348],[.123,.323],[.127,.29],[.123,.258],[.123,.247]],
    [ink,black,0x1e2227,0x2a2a2c,0x27282b,ink,ink,0x232528,ink,ink,
      0x24262a,0x313236,0x24262c,0x181a1d,0x222327,0x121215])
  // Diagonal tread cuts and a thin moulded sidewall ridge.
  for(let i=0;i<36;i++){
    const a=PI*i/18
    for(const s of sides)tyre.quad(polar(a,s*.119,.33),polar(a+.05,s*.093,.353),
      polar(a+.032,s*.056,.353),polar(a-.012,s*.11,.342),0x111315)
  }
  lathe([[.126,.297],[.128,.295],[.128,.291]],[0x37373a,0x111318])
  // Rolled rim, inner barrel, rotor friction surface and its centre bell.
  lathe([[.123,.256],[.129,.25],[.13,.244],[.108,.238],[-.118,.238],[-.118,.202]],
    [0x70747c,0xe3e4e6,0x454954,0x12161a,0x292c30])
  lathe([[.062,.204],[.07,.2],[.07,.114],[.079,.106],[.079,.036]],
    [0x434a4f,0x8c9498,0x363a3f,0x292e31])
  for(let i=0;i<32;i++){
    const a=PI*i/16
    for(const r of [.151,.18]){
      const u=a+(r>.16?.066:0)
      tyre.quad(polar(u-.028,.071,r-.004),polar(u+.028,.071,r-.004),
        polar(u+.028,.071,r+.004),polar(u-.028,.071,r+.004),ink)
    }
  }
  // Forged, bifurcated spokes, diamond-cut face and five recessed bolts.
  for(let i=0;i<5;i++){
    const a=i*PI*.4
    for(const s of sides){
      const cross=(r,t,w,x)=>[[t-w,x-.006],[t-w*.69,x],[t+w*.7,x],[t+w,x-.006],[t+w,x-.018]]
        .map(([u,d])=>polar(a+u*s,d,r))
      tyre.sweep([cross(.044,.17,.22,.11),cross(.121,.126,.112,.12),
        cross(.22,.273,.056,.127),cross(.242,.297,.055,.123)],
        [0x303944,0xc0c8ce,0x7d848a,slate])
    }
    const bolt=polar(a,.132,.046)
    for(let j=0;j<6;j++){
      const point=k=>[.132,bolt[1]+.01*sin(k*PI/3),bolt[2]+.01*cos(k*PI/3)]
      tyre.tri(point(j),point(j+1),bolt,ink)
    }
  }
  lathe([[.104,.06],[.128,.057],[.129,.032],[.131,.029],[.131,0]],
    [slate,0x828992,copper,black],20)
  caliper.sweep(range(6).map(t=>{
    const a=PI*(-.65+.3*t)
    return [[.041,.214],[.077,.219],[.083,.207],[.083,.143],[.061,.132]].map(
      ([x,r])=>polar(a,x,r))
  }),[0x730d14,0xff5e39,0xde1b12,0x921622])
  caliper.box(.084,-.174,.001,.005,.014,.080,0xf0f0ef)
  return [tyre.build(),caliper.build()]
}

function model(){
  const shellMesh=mesh(),windshield=mesh(),lights=mesh(),wing=mesh(),dash=mesh(),steering=mesh()
  shell(shellMesh)
  bumpers(shellMesh,lights,wing)
  canopy(shellMesh,windshield)
  cabin(dash,steering)
  const thirdStop=mesh()
  thirdStop.box(0,-2.268,.929,.421,.009,.016,0x911722,lamp)
  const [tyre,caliper]=wheelParts()
  const digits=Array.from({length:10},(_,i)=>digit(i))
  const gears=Array.from({length:12},(_,i)=>digit(i,0xffa429))
  const bar=mesh()
  bar.quad([-.009,0,0],[.009,0,0],[.009,0,.013],[-.009,0,.013],0xff8727,instrument)
  const patch=mesh()
  patch.quad([-.011,0,-.014],[.011,0,-.014],[.011,0,.014],[-.011,0,.014],0x8be4c1,instrument)
  return {patch:patch.build(),thirdStop:thirdStop.build(),body:shellMesh.build(true),windows:windshield.build(true),lights:lights.build(),wing:wing.build(),
    dash:dash.build(),steering:steering.build(),tyre,caliper,digits,gears,bar:bar.build()}
}

let shared
export function coupeBuffer(){
  // Mesh data is immutable and shared. Each renderer owns one reusable
  // staging buffer sized for the high-water mark, including the two glows.
  const {body,windows,lights,wing,thirdStop,dash,steering,tyre,caliper,digits,gears,bar,patch}=shared??=model()
  const length=m=>m.data.length
  const size=length(body)+length(lights)+length(wing)+length(thirdStop)+4*(length(tyre)+length(caliper))+
    Math.max(length(windows),length(dash)+length(steering)+3*length(digits[0])+length(gears[10])+20*length(bar)+4*length(patch))+8
  const normals=new Float32Array(size/4*3)
  const points=new Float32Array(size),packed=new Uint32Array(points.buffer),bytes=new Uint8Array(points.buffer)
  return (car,cockpit=false)=>{
    let n=0
    const yaw=car.yaw,grade=Math.atan(car.grade??0)
    const bank=car.roll??(-.042*car.steer*Math.min(car.v/9,1))
    const pitch=grade+(car.pitch??(car.brake?-.032:0))
    const ax=cos(yaw),ay=-sin(yaw),fx=-ay,fy=ax,cp=cos(pitch),sp=sin(pitch)
    const roadCos=cos(grade),roadSin=sin(grade)
    const rise=.113*Math.max(0,Math.min(1,(car.v-19)/10))
    function emit(x,y,z,colour,c=cp,s=sp){
      const f=c*y-s*z
      points[n++]=car.x+ax*x+fx*f
      points[n++]=car.y+ay*x+fy*f
      points[n++]=car.z+.84+s*y+c*z
      packed[n++]=colour
    }
    function add({data,raw,normals:local},x0=0,y0=0,z0=0,tint=0){
      if(local){
        // Inverse-transpose of body roll, pitch, terrain lean, then yaw.
        const lean=car.bodyLean??0,slope=car.bodySlope??0
        let j=n/4*3
        for(let i=0;i<local.length;i+=3){
          const u=local[i+1],v=local[i+2],z=sp*u+cp*v
          const x=local[i]+bank*v-lean*z,y=cp*u-sp*v-slope*z
          normals[j++]=ax*x+fx*y
          normals[j++]=ay*x+fy*y
          normals[j++]=z
        }
      }
      for(let i=0;i<data.length;i+=4){
        const x=x0+data[i]
        emit(x,y0+data[i+1],z0+data[i+2]-bank*x,tint||raw[i+3])
      }
    }
    normals.fill(0)
    add(body)
    add(wing,0,0,rise)
    add(thirdStop,0,0,rise,car.brake?0xff416bff:0)
    add(lights,0,0,0,car.brake?0xff5467ff:0)
    if(cockpit){
      add(dash)
      const u=cos(car.steer*2.7),v=sin(car.steer*2.7)
      for(let i=0;i<steering.data.length;i+=4){
        const f=steering.data,x=driver+u*f[i]+v*f[i+2],z=u*f[i+2]-v*f[i]
        emit(x,.266+f[i+1]+z*.27,.743+z-bank*x,steering.raw[i+3])
      }
      const speed=Math.min(999,Math.round(Math.abs(car.v)*3.6))
      for(let i=0;i<3;i++)add(digits[Math.floor(speed/10**i)%10],driver+.063*(1-i),.51,.935)
      const gear=car.gear<0?10:Math.abs(car.v)<.1?11:car.gear??1
      add(gears[gear],driver+.207,.504,.923)
      for(let i=0;i<4;i++){
        const w=car.wheels?.[i]
        const warning=w?.contact===false?0xe42a3bff:Math.abs(w?.slip)>.18?0xe41f8aff:0
        add(patch,driver-.204+(i%2?.036:-.036),.5,.93+(i<2?.021:-.021),warning)
      }
      const level=Math.min(20,Math.ceil(20*(car.rpm??0)/7200))
      for(let i=0;i<20;i++)add(bar,driver+(i-9.5)*.020,.51,.983,i<level?(i>=18?0xe42a3bff:0):0xe428221e)
    }else add(windows)
    for(let i=0;i<4;i++){
      const side=i%2?1:-1,forward=i<2?1:-1
      const angle=forward>0?car.steer*.34:0,u=cos(angle),v=sin(angle)
      const spin=car.wheels?.[i]?.spin??car.s/radius
      function assembly({data,raw},cs,sn){
        for(let j=0;j<data.length;j+=4){
          const x=side*data[j],y=data[j+1],z=data[j+2],a=cs*y+sn*z
          emit(side*.8+u*x+v*a,forward*axle-v*x+u*a,radius+cs*z-sn*y,raw[j+3],roadCos,roadSin)
        }
      }
      assembly(tyre,cos(spin),sin(spin))
      assembly(caliper,1,0)
    }
    const count=n/4
    for(const s of sides)emit(s*.62,-2.39,.707-bank*s*.62,car.brake?0xff204cff:0xff0e1cc4)
    if(n>size)throw Error('Fahrzeugpuffer zu klein')
    return {bytes:bytes.subarray(0,n*4),normals:normals.subarray(0,count*3),count}
  }
}
