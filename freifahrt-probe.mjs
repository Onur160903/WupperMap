import {corners,stepCar} from './freifahrt-physik.mjs'
import {trafficWorld} from './freifahrt-verkehr.mjs'

// Real control inputs, with the same 90 Hz steps and grip as the manual drive.
// The last phase holds the brake. The car can be taken over at any tick.
export function example(tick){
  if(tick<250)return {gas:true}
  if(tick<300)return {brake:true}
  if(tick<480)return {left:true}
  if(tick<600)return {gas:true}
  return {handbrake:true}
}

export function recorder(){
  // Bounded in memory. Keep the four seconds preceding the last distinct hit.
  const buffer=new Array(361)
  let count=0,clip=null
  return {
    add(car,input,weather){
      buffer[count++%buffer.length]={car:{...car},input:{...input},weather}
    },
    capture(){
      const start=Math.max(0,count-buffer.length)
      clip=Array.from({length:count-start},(_,i)=>buffer[(start+i)%buffer.length])
    },
    clear(keep=false){count=0;if(!keep)clip=null},
    get clip(){return clip}
  }
}

export function packet(clip,city){
  const {car}=clip.at(-1),loc=city.locate(car.x,car.y)
  return {
    schema:'wuppermap.free-drive.contact.v1',hz:90,
    frame:'Local WupperMap metres, east/north, ground height, clockwise radians from north',
    model:'Four wheel contacts, planar collisions, OSM footprints, generated rails and traffic, terrain draped on DGM20',
    way:loc?.road.way??null,street:loc?.road.name||null,
    obstacle:car.hit,footprint:corners(car),samples:clip
  }
}

// Branch from the measured state, including tyre and suspension memory.
// Beyond the recorded contact hold the final steering and weather constant.
export function brakeTrial(clip,city,ticks){
  if(!Number.isInteger(ticks)||ticks<1||ticks>=clip.length)throw RangeError('Bremszeit außerhalb der Messung')
  const start=clip.length-1-ticks
  const frames=clip.slice(0,start+1)
  const car={...frames.at(-1).car}
  const distance=car.distance
  for(let i=start+1;i<=start+900;i++){
    const ref=clip[Math.min(i,clip.length-1)]
    const input={...ref.input,gas:false,brake:false,handbrake:true}
    // Replay the measured trajectory of other vehicles. After the last
    // sample their positions stay fixed. Do not invent a driver response.
    car.traffic=ref.car.traffic
    stepCar(car,input,trafficWorld(city,car.traffic))
    frames.push({car:{...car},input,weather:ref.weather})
    if(car.hit||car.v===0)break
  }
  return {frames,start,distance:car.distance-distance,hit:car.hit,stopped:car.v===0&&!car.hit}
}
