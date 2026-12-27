import {neighbourhood} from './network.mjs'
import {createScene,routeAt} from './scene.mjs'
import {faces} from './surface.mjs'
import {frame} from './trial.mjs'
import {viewFor} from './trial-view.mjs'

// Keep the full measured strip, including the decoded GLB end padding.
// Both strip formats use [left,right,nextLeft], [right,nextRight,nextLeft].
// The lamp shader associates each vertex with its edge by object identity.
function localStrip(track,cx,cy){
  const local=([x,y,...rest])=>[x-cx,y-cy,...rest]
  const route=track.route.map(local)
  const edges=route.map((_,i)=>{
    if(!i)return track.triangles[0].slice(0,2).map(local)
    const [,right,left]=track.triangles[2*i-1]
    return [local(left),local(right)]
  })
  return {...track,route,edges,triangles:faces(route,edges)}
}

// Reuse a single canvas. On long roads swap the scenery every 600 m while
// retaining the original pilot stations and the car's driven XY and heading.
export function chase(net,canvas,track,{wet=false}={}){
  const eco=canvas.clientWidth<600
  const gl=canvas.getContext('webgl',{alpha:false,antialias:!eco})
  if(!gl||gl.isContextLost())return null
  let render,cx,cy,part
  function dispose(){
    render?.dispose()
    render=null
  }
  function scenery(index){
    dispose()
    const start=index*600,end=Math.min(start+600,track.length)
    const centre=routeAt(track.route,(start+end)/2)
    const area=neighbourhood(net,centre,560)
    cx=area.cx;cy=area.cy;part=index
    const course=localStrip(track,cx,cy)
    const data={...area.data,course,route:course.route,eco,mode:wet?2:0}
    try{render=createScene(canvas,data,area.relief)}
    catch(error){console.warn(error)}
  }
  scenery(0)
  if(!render)return null
  return {dispose,draw(tick){
    if(!render||gl.isContextLost())return false
    const index=Math.max(0,Math.ceil(tick.s/600)-1)
    if(index!==part)scenery(index)
    if(!render)return false
    const {p,grade}=frame(track.route,tick.s)
    const car={s:tick.s,x:tick.x-cx,y:tick.y-cy,z:p[2],yaw:tick.yaw,grade,
      v:tick.kmh/3.6,steer:tick.steer*Math.PI/180/.34,brake:tick.brake>.08}
    const view=viewFor(track.route,car,canvas.clientWidth,canvas.clientHeight,false,tick.yaw)
    render(view,car)
    return true
  }}
}
