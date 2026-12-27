import {drive,profile} from './fahrwerk-core.mjs'
import {course} from './trial.mjs'

// A separate second opinion. The suspension follows the decoded collision
// mesh in Cannon, not the pilot trace. Only compact results leave the worker.
export function suspension(after,spec){
  const {route,length,triangles}=after
  const line=spec.reverse?[...route].reverse().map(([x,y,z,s])=>[x,y,z,length-s]):route
  const track=course(line,6,false,triangles)
  const {finished,reason,checks,losses,lost,events,minGap,history}=drive({
    track,wet:spec.wet,limit:spec.limit
  },profile('reference'))
  const status=finished&&!lost&&minGap>0?'pass':'fail'
  return {status,finished,reason,checks,losses,lost,events,minGap,seconds:history.at(-1).time}
}
