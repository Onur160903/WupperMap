import {credit} from './draft.mjs'

// A shared origin lets several exported streets meet in one metric scene.
// Subtract the projected coordinates before conversion to GPU float32.
export function roadOffset(plan,sceneOrigin){
  for(const p of [plan?.origin,sceneOrigin]){
    if(!Array.isArray(p)||p.length!==3||!p.every(Number.isFinite))throw Error('Ungültiger Kartenursprung.')
  }
  const [e,n,h]=plan.origin
  return [e-sceneOrigin[0],h-sceneOrigin[2],sceneOrigin[1]-n]
}

// One indexed surface for WebGL and GLB, using the same diagonal as the model checks.
export function roadBuffers({route,edges,plan},{padEnds=true}={}){
  if(route.length<2||route.length!==edges.length||route.length!==plan.stations.length)
    throw Error('Fahrbahn und Prüfplan passen nicht zusammen.')
  const [east,north,height]=route[0]
  const count=route.length*2
  const positions=new Float32Array(count*3),normals=new Float32Array(count*3)
  const uv=new Float32Array(count*2),indices=new Uint32Array(6*(route.length-1))
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
  // An exact ray at an open edge can fall outside after Float32 rounding.
  // Include one conservative float step plus 50 micrometres for plan rounding.
  // For welded tiles export unpadded ends and generate the shared seam once.
  const endPadding=[0,0]
  for(let i=0;i<edges.length;i++){
    let dx=0,dz=0
    if(padEnds&&(i===0||i===route.length-1)){
      const [x,y]=route[i],[prevX,prevY]=route[i===0?1:i-1]
      const pad=0.00005+(Math.hypot(x-east,y-north)+plan.width)*2**-23
      endPadding[i===0?0:1]=pad
      const scale=pad/Math.hypot(x-prevX,y-prevY)
      dx=(x-prevX)*scale
      dz=(prevY-y)*scale
    }
    for(let side=0;side<2;side++){
      const j=2*i+side,[x,y,z]=edges[i][side]
      positions.set([x-east+dx,z-height,north-y+dz],3*j)
      uv.set([side,route[i][3]/5],2*j)
      for(let k=0;k<3;k++){
        const v=positions[3*j+k]
        if(!Number.isFinite(v))throw Error('Ungültige Koordinaten.')
        min[k]=Math.min(min[k],v)
        max[k]=Math.max(max[k],v)
      }
    }
    const j=2*i
    if(i+1<edges.length)indices.set([j,j+1,j+2,j+1,j+3,j+2],6*i)
  }
  for(let i=0;i<indices.length;i+=3){
    const a=3*indices[i],b=3*indices[i+1],c=3*indices[i+2]
    const p=positions
    const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2]
    const u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2]
    const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u
    if(!(ny>0)){
      const s=plan.stations[Math.floor(i/6)+1].s
      throw Error('Fahrbahn bei '+Math.round(s)+' m gefaltet oder zu schmal. Kurve vor dem GLB-Export korrigieren.')
    }
    for(const j of [a,b,c]){
      normals[j]+=nx;normals[j+1]+=ny;normals[j+2]+=nz
    }
  }
  for(let j=0;j<normals.length;j+=3){
    const length=Math.hypot(normals[j],normals[j+1],normals[j+2])
    for(let k=0;k<3;k++)normals[j+k]/=length
  }
  return {positions,normals,uv,indices,min,max,endPadding}
}

// glTF 2.0 binary, one material, no external URLs or runtime dependencies.
export function roadGLB(analysis,name='WupperMap',options){
  const {plan,issues=[]}=analysis
  const {positions,normals,uv,indices,min,max,endPadding}=roadBuffers(analysis,options)
  const arrays=[positions,normals,uv,indices]
  let bytes=0
  const bufferViews=arrays.map((a,i)=>{
    const view={buffer:0,byteOffset:bytes,byteLength:a.byteLength,target:i===3?34963:34962}
    bytes+=a.byteLength
    return view
  })
  const wuppermap={schema:'wuppermap/road/1',horizontalCRS:'EPSG:25832',height:'NHN (m)',
    originOrder:['easting','northing','height'],endPadding,plan,issues,credit}
  const doc={
    asset:{version:'2.0',generator:'WupperMap',copyright:credit},
    scene:0,scenes:[{nodes:[0]}],nodes:[{name,mesh:0,extras:{wuppermap}}],
    meshes:[{primitives:[{attributes:{POSITION:0,NORMAL:1,TEXCOORD_0:2},indices:3,material:0}]}],
    materials:[{name:'Asphalt',pbrMetallicRoughness:{
      baseColorFactor:[0.12,0.14,0.17,1],metallicFactor:0,roughnessFactor:0.92}}],
    buffers:[{byteLength:bytes}],bufferViews,
    accessors:[
      {bufferView:0,componentType:5126,count:positions.length/3,type:'VEC3',min,max},
      {bufferView:1,componentType:5126,count:normals.length/3,type:'VEC3'},
      {bufferView:2,componentType:5126,count:uv.length/2,type:'VEC2'},
      {bufferView:3,componentType:5125,count:indices.length,type:'SCALAR'}
    ]
  }
  const json=new TextEncoder().encode(JSON.stringify(doc))
  const size=Math.ceil(json.length/4)*4
  const out=new Uint8Array(28+size+bytes),view=new DataView(out.buffer)
  const word=(i,n)=>view.setUint32(i,n,true)
  word(0,0x46546c67);word(4,2);word(8,out.length)
  word(12,size);word(16,0x4e4f534a)
  out.set(json,20);out.fill(32,20+json.length,20+size)
  word(20+size,bytes);word(24+size,0x004e4942)
  let offset=28+size
  for(const a of arrays){
    const write=a===indices?'setUint32':'setFloat32'
    for(const n of a){view[write](offset,n,true);offset+=4}
  }
  return out
}
