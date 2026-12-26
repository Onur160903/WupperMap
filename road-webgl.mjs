// Standalone adapter for unmodified WupperMap GLBs. No fetches, external
// resources or scene graph. Use a full glTF loader for other files.
export function readRoadGLB(buffer){
  const check=ok=>{if(!ok)throw Error('Invalid WupperMap road GLB')}
  check(buffer instanceof ArrayBuffer&&buffer.byteLength>=28&&buffer.byteLength<=32*1024*1024)
  const data=new DataView(buffer)
  const word=i=>data.getUint32(i,true)
  check(word(0)===0x46546c67&&word(4)===2&&word(8)===buffer.byteLength&&word(16)===0x4e4f534a)
  const n=word(12),start=28+n
  check(n%4===0&&start<=buffer.byteLength&&word(24+n)===0x004e4942&&word(20+n)===buffer.byteLength-start)
  const doc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(buffer,20,n)))
  const node=doc.nodes?.[0],meta=node?.extras?.wuppermap
  check(doc.asset?.version==='2.0'&&node?.mesh===0&&meta?.schema==='wuppermap/road/1')
  check(!['matrix','translation','rotation','scale','children'].some(key=>key in node))
  const {plan}=meta
  const xyz=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)
  check(plan?.schema==='wuppermap/plan/1'&&xyz(plan.origin)&&Array.isArray(plan.stations))
  const count=plan.stations.length*2
  check(count>=4&&count<=100000&&plan.stations.every(p=>Number.isFinite(p?.s)&&xyz(p.center)&&xyz(p.left)&&xyz(p.right)))
  const prim=doc.meshes?.[0]?.primitives?.[0],attrs=prim?.attributes
  check(attrs?.POSITION===0&&attrs.NORMAL===1&&attrs.TEXCOORD_0===2&&prim.indices===3&&(prim.mode??4)===4)
  check(doc.buffers?.length===1&&!doc.buffers[0].uri&&doc.buffers[0].byteLength===word(20+n))
  let offset=0
  function read(i,type,rows,columns){
    const a=doc.accessors?.[i],v=doc.bufferViews?.[i],length=rows*columns
    check(a?.bufferView===i&&a.type===type&&a.count===rows&&a.componentType===(i===3?5125:5126))
    check(!a.byteOffset&&!a.sparse&&!a.normalized&&v?.buffer===0&&!v.byteStride&&v.byteOffset===offset)
    check(v.byteLength===length*4&&start+offset+v.byteLength<=buffer.byteLength)
    const result=i===3?new Uint32Array(length):new Float32Array(length)
    for(let j=0;j<length;j++,offset+=4){
      const value=i===3?word(start+offset):data.getFloat32(start+offset,true)
      check(i===3?value<count:Number.isFinite(value))
      result[j]=value
    }
    return result
  }
  const positions=read(0,'VEC3',count,3),normals=read(1,'VEC3',count,3)
  const uv=read(2,'VEC2',count,2),indices=read(3,'SCALAR',(count-2)*3,1)
  check(start+offset===buffer.byteLength)
  return {positions,normals,uv,indices,meta}
}

// The host supplies its WebGL 2 program, material, camera and collision rules.
// Keep vertex bindings local to this VAO and leave the caller's bindings intact.
export function uploadRoad(gl,road,{position=0,normal=1,uv=2}={}){
  const slots=[position,normal,uv],max=gl.getParameter(gl.MAX_VERTEX_ATTRIBS)
  if(new Set(slots).size!==3||!slots.every(n=>Number.isInteger(n)&&n>=0&&n<max))
    throw Error('Expected three distinct attribute locations')
  const previous=gl.getParameter(gl.VERTEX_ARRAY_BINDING),array=gl.getParameter(gl.ARRAY_BUFFER_BINDING)
  const vao=gl.createVertexArray(),buffers=[]
  if(!vao)throw Error('Unable to allocate vertex array')
  let disposed=false
  function dispose(){
    if(disposed)return
    disposed=true
    gl.deleteVertexArray(vao)
    for(const buffer of buffers)gl.deleteBuffer(buffer)
  }
  function bind(target,values){
    const buffer=gl.createBuffer()
    if(!buffer)throw Error('Unable to allocate road buffer')
    buffers.push(buffer)
    gl.bindBuffer(target,buffer)
    gl.bufferData(target,values,gl.STATIC_DRAW)
  }
  const count=road.indices.length
  try{
    gl.bindVertexArray(vao)
    for(const [slot,size,values] of [[position,3,road.positions],[normal,3,road.normals],[uv,2,road.uv]]){
      bind(gl.ARRAY_BUFFER,values)
      gl.enableVertexAttribArray(slot)
      gl.vertexAttribPointer(slot,size,gl.FLOAT,false,0,0)
    }
    bind(gl.ELEMENT_ARRAY_BUFFER,road.indices)
  }catch(e){dispose();throw e}
  finally{gl.bindVertexArray(previous);gl.bindBuffer(gl.ARRAY_BUFFER,array)}
  return {dispose,draw(){
    if(disposed)throw Error('Road already released')
    const old=gl.getParameter(gl.VERTEX_ARRAY_BINDING)
    gl.bindVertexArray(vao)
    try{gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_INT,0)}
    finally{gl.bindVertexArray(old)}
  }}
}
