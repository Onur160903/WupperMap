import {course} from './trial.mjs'
import {pilot} from './pilot.mjs'

// Keep steering and grip warnings visible without mistaking them for a
// failed contact. Event.wheels accumulates *later* wheels in the same event.
export function recordDrive(route,{wet=false,limit=30,width=6,triangles=null}={}){
  const track=course(route,width,false,triangles),frames=[]
  const run=pilot(track,{wet,limit,onTick:frame=>frames.push(frame)})
  const first=frames.findIndex(f=>f.hits.some(h=>h.code)||f.codes.includes('STOP'))
  return {track,run,frames,first}
}

// The pilot advances in uniform time steps, starting at t=0.
export function frameAtTime({frames},seconds){
  const last=frames.length-1
  if(!last)return 0
  return Math.max(0,Math.min(last,Math.round(seconds*last/frames[last].time)))
}

// A projected station can move backwards on a hairpin. Search the complete
// recording and prefer the first visit if two readings are equally close.
export function frameNear({frames},station){
  let best=0,distance=Infinity
  for(let i=0;i<frames.length;i++){
    const d=Math.abs(frames[i].s-station)
    if(d<distance){distance=d;best=i}
  }
  return best
}
