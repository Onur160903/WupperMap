// OSM ways are [name, highway, wayId, flags, denseNodeIndices].
// Geometry is never used to infer connectivity. Coordinate units are decimetres.
export const major = w => /^(motorway|trunk|primary|secondary|tertiary)(_link)?$/.test(w[1])
export const road = w => !(w[3]&4) && (major(w)||/^(residential|unclassified|living_street|service|road)$/.test(w[1]))
export const clean = s => s.toLowerCase().replaceAll('ß','ss').normalize('NFD').replace(/[\u0300-\u036f\s.-]/g,'')
export const xy = (net,i) => [net.nodes[2*i]/10,net.nodes[2*i+1]/10]
export const metres = (n,a,b) => Math.hypot(n.nodes[a*2]-n.nodes[b*2],n.nodes[a*2+1]-n.nodes[b*2+1])/10
export const length = (n,ids) => ids.reduce((s,v,i)=>i?s+metres(n,ids[i-1],v):0,0)
export async function loadCity(full=false){
  const read=async (name,format='arrayBuffer')=>{
    for(let i=0;i<3;i++){
      try{
        const r=await fetch('./city/'+name)
        if(!r.ok)throw Error(name+' '+r.status)
        return await r[format]()
      }catch(error){
        if(i===2)throw error
        await new Promise(resolve=>setTimeout(resolve,300*(i+1)))
      }
    }
  }
  const meta=await read('manifest.json','json')
  async function unpack(key){
    const files=[]
    for(let i=0;i<meta.packs[key].length;i+=2){
      files.push(...await Promise.all(meta.packs[key].slice(i,i+2).map(name=>read(name))))
    }
    return new Response(new Blob(files).stream().pipeThrough(new DecompressionStream('gzip'))).json()
  }
  const [net,blocks,ground]=await Promise.all([unpack('net'),full&&unpack('blocks'),full&&unpack('ground')])
  return {...net,meta,blocks,ground:full&&decode(ground)}
}

export function decode(a){
  let z=0
  return Int16Array.from(a,d=>z+=d)
}
export function elevation(grid,x,y){
  const a=(x-10)/20,b=(y-10)/20,i=Math.floor(a),j=Math.floor(b)
  if(i<0||j<0||i>=1199||j>=999) throw RangeError('Outside DGM bounds')
  const k=i+j*1200,u=a-i,v=b-j
  return ((grid[k]*(1-u)+grid[k+1]*u)*(1-v)+(grid[k+1200]*(1-u)+grid[k+1201]*u)*v)/10
}
export function lineFor(net,way){
  const ids=[...way[4]],used=new Set([way[2]])
  if(!way[0]||way[2]===-1)return ids
  const group=net.roads.filter(w=>road(w)&&w[0]===way[0])
  for(let turn=0;turn<2;turn++){
    while(ids[0]!==ids.at(-1)){
      const end=ids.at(-1)
      const choices=group.filter(w=>!used.has(w[2])&&(w[4][0]===end||w[4].at(-1)===end))
      if(choices.length!==1)break
      const w=choices[0]
      used.add(w[2])
      ids.push(...(w[4][0]===end?w[4]:[...w[4]].reverse()).slice(1))
    }
    ids.reverse()
  }
  return ids
}
// A* on the undirected test graph. Does not implement navigation rules.
export function connect(net,start,end){
  const adj=new Map()
  function link(a,b){
    if(!adj.has(a))adj.set(a,[])
    adj.get(a).push(b)
  }
  for(const w of net.roads)if(road(w)){
    const a=w[4]
    for(let i=1;i<a.length;i++){link(a[i-1],a[i]);link(a[i],a[i-1])}
  }
  const dist=new Map([[start,0]]),parent=new Map(),heap=[[0,start]],done=new Set()
  while(heap.length){
    const [,u]=heap[0],tail=heap.pop()
    if(heap.length){
      let k=0
      while(k*2+1<heap.length){
        let j=k*2+1
        if(heap[j+1]?.[0]<heap[j][0])j++
        if(heap[j][0]>=tail[0])break
        heap[k]=heap[j]; k=j
      }
      heap[k]=tail
    }
    if(done.has(u))continue
    done.add(u)
    if(u===end){
      const ids=[u]
      while(parent.has(ids.at(-1)))ids.push(parent.get(ids.at(-1)))
      return ids.reverse()
    }
    for(const v of adj.get(u)||[]){
      const d=dist.get(u)+metres(net,u,v)
      if(d>=(dist.get(v)??Infinity))continue
      parent.set(v,u);dist.set(v,d)
      const score=d+metres(net,v,end)
      let k=heap.length
      while(k>0&&heap[(k-1)>>1][0]>score){heap[k]=heap[(k-1)>>1];k=(k-1)>>1}
      heap[k]=[score,v]
    }
  }
  return []
}

export function resolve(net,params){
  const way=net.roads.find(w=>w[2]===Number(params.get('way'))&&road(w))
  if(!way)throw Error('Straße im Datensatz nicht gefunden')
  const start=net.roads.find(w=>w[2]===Number(params.get('from'))&&road(w))
  const mid=w=>w[4][Math.floor(w[4].length/2)]
  const ids=start?connect(net,mid(start),mid(way)):params.get('segment')==='1'?way[4]:lineFor(net,way)
  const title=w=>w[0]||'OSM '+w[2]
  return {ids,title:start?title(start)+' → '+title(way):title(way)}
}

export function sample(net,ids,offsets){
  const points=[]
  let s=0
  const add=(x,y,id,lift)=>points.push([x,y,elevation(net.ground,x,y)+lift,s,id])
  add(...xy(net,ids[0]),ids[0]+1,offsets?.[0]??0)
  for(let i=1;i<ids.length;i++){
    const [x,y]=xy(net,ids[i-1]),[u,v]=xy(net,ids[i])
    const d=Math.hypot(x-u,y-v)
    if(!d)continue
    const n=Math.max(Math.ceil(d/5),ids.length===2?6:1),before=s
    for(let j=1;j<=n;j++){
      s=before+d*j/n
      const lift=offsets?offsets[i-1]+(offsets[i]-offsets[i-1])*j/n:0
      add(j===n?u:x+(u-x)*j/n,j===n?v:y+(v-y)*j/n,j===n?ids[i]+1:null,lift)
    }
  }
  return points
}
export function split(points){
  const sections=[]
  let left=0
  for(let i=1;i<points.length;i++){
    if(i===points.length-1||points[i][3]-points[left][3]>=1000){
      sections.push(points.slice(left,i+1))
      left=i
    }
  }
  return sections
}

export function model(net,params){
  const {ids,title}=resolve(net,params)
  const all=sample(net,ids,net.draft?.offsets), sections=split(all)
  if(!sections.length)throw Error('Keine Verbindung')
  const at=Number(params.get('at'))
  const target=net.draft&&Number.isFinite(at)&&at>0?sections.findIndex(a=>a.at(-1)[3]>=at-1e-4):-1
  const part=target>=0?target:Math.min(sections.length-1,Math.max(0,parseInt(params.get('part'))||0))
  const points=sections[part],mid=points[Math.floor(points.length/2)]
  const {cx,cy,data,relief}=neighbourhood(net,mid,params.has('eco')?720:1040)
  const route=points.map(([x,y,z,s,id],i)=>[x-cx,y-cy,z,s-points[0][3],id??((!i||i===points.length-1)?net.meta.nodes+1+i:null)])
  return [{title,part,offset:points[0][3],width:net.draft?.width,count:sections.length,full:all.at(-1)[3],origin:[360000+cx,5668000+cy],
    timestamp:net.meta.sources.streets,route,...data},relief]
}

// Centre the render coordinates on a real cell of the 20 m height grid.
export function neighbourhood(net,centre,radius){
  const [cx,cy]=centre.slice(0,2).map(x=>10+20*Math.round((x-10)/20))
  const data={parks:[],water:[],rail:[],roads:[],major:[],buildings:[]}
  const r=radius/20
  const relief={step:20,cols:r*2+1,rows:r*2+1,terrain:[],heights:[]}
  for(let y=-r;y<=r;y++)for(let x=-r;x<=r;x++){
    const i=Math.min(1199,Math.max(0,(cx-10)/20+x)),j=Math.min(999,Math.max(0,(cy-10)/20+y))
    relief.terrain.push(net.ground[j*1200+i])
  }
  const inside=(x,y)=>Math.abs(x-cx)<radius&&Math.abs(y-cy)<radius
  function local(a,start=0){
    const p=[]
    for(let i=start;i<a.length;i+=2)p.push([a[i]-cx,a[i+1]-cy])
    return p
  }
  for(const a of net.blocks)if(inside(a[1],a[2])){
    data.buildings.push(local(a,1));relief.heights.push(a[0])
  }
  for(const k of ['parks','water','rail'])for(const a of net[k]){
    for(let i=0;i<a.length;i+=2)if(inside(a[i],a[i+1])){data[k].push(local(a));break}
  }
  for(const w of net.roads)if(w[2]!==-1&&road(w)&&w[4].some(i=>inside(...xy(net,i)))){
    data[major(w)?'major':'roads'].push(w[4].map(i=>{
      const [x,y]=xy(net,i);return [x-cx,y-cy]
    }))
  }
  return {cx,cy,data,relief}
}
