import test from 'node:test'
import assert from 'node:assert/strict'
import { createAudio, createCues } from './audio.mjs'

// Inspect the scheduled Web Audio graph without needing a sound card in CI.
function fixture(t) {
  const contexts=[]
  const param=()=>({
    value:0,
    setValueAtTime(value){assert.ok(Number.isFinite(value));this.value=value},
    linearRampToValueAtTime(value){this.setValueAtTime(value)},
    exponentialRampToValueAtTime(value){assert.ok(value>0);this.setValueAtTime(value)},
    setTargetAtTime(value,time,constant){assert.ok(constant>0);this.setValueAtTime(value)},
    cancelScheduledValues(){}
  })
  class Context {
    state='suspended'
    currentTime=0
    sampleRate=44100
    sources=[]
    filters=[]
    constructor(){contexts.push(this)}
    node(){
      return {gain:param(),frequency:param(),Q:param(),
        connect(node){this.target=node;return node},disconnect(){this.target=null}}
    }
    createGain(){return this.node()}
    createBiquadFilter(){const f=this.node();this.filters.push(f);return f}
    createBuffer(channels,length){return {getChannelData:()=>new Float32Array(length)}}
    createBufferSource(){return this.createOscillator()}
    createOscillator(){
      const source={...this.node(),start(t){this.startAt=t},stop(t){this.stopAt=t}}
      this.sources.push(source)
      return source
    }
    async resume(){this.state='running'}
    async suspend(){this.state='suspended'}
    async close(){this.state='closed'}
  }
  globalThis.window=Object.assign(new EventTarget(),{AudioContext:Context})
  globalThis.document=Object.assign(new EventTarget(),{hidden:false})
  t.after(()=>{delete globalThis.window;delete globalThis.document})
  return contexts
}

test('cues default to silent, support the five UI actions and release their context', async t=>{
  const contexts=fixture(t)
  const cues=createCues()
  assert.equal(cues.play('scan'),false)
  assert.equal(contexts.length,0)
  assert.equal(await cues.enable(),true)
  const ctx=contexts[0]
  for(const name of ['select','scan','pass','fail','mark'])assert.equal(cues.play(name),true)
  assert.equal(cues.play('missing'),false)
  assert.equal(ctx.sources.length,5)
  assert.ok(ctx.sources.every(v=>v.stopAt>0&&v.stopAt<.3))
  cues.disable()
  assert.equal(cues.play('pass'),false)
  assert.equal(await cues.enable(),true)
  assert.equal(contexts.length,1)
  cues.dispose()
  assert.equal(ctx.state,'closed')
  assert.equal(await cues.enable(),false)
})

test('hidden and cached pages cannot trigger cues or restore disabled sound', async t=>{
  const contexts=fixture(t)
  const cues=createCues()
  await cues.enable()
  const ctx=contexts[0]
  document.hidden=true
  document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(ctx.state,'suspended')
  assert.equal(cues.play('mark'),false)
  document.hidden=false
  document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(ctx.state,'running')
  window.dispatchEvent(new Event('pagehide'))
  assert.equal(cues.play('mark'),false)
  cues.disable()
  window.dispatchEvent(new Event('pageshow'))
  assert.equal(cues.play('mark'),false)
  cues.dispose()
})

test('no Web Audio support leaves actions silent', async t=>{
  fixture(t)
  delete window.AudioContext
  const cues=createCues()
  assert.equal(await cues.enable(),false)
  assert.equal(cues.play('fail'),false)
  cues.dispose()
})

test('speed, throttle, rain and braking control a reused graph that stops on pause',async t=>{
  const contexts=fixture(t)
  const button={setAttribute(k,v){this[k]=v}}
  const audio=createAudio(button,{value:'32'})
  audio.travel(true,false)
  audio.drive(10,false,0,true)
  assert.equal(contexts.length,0)
  await button.onclick()
  assert.equal(button['aria-pressed'],'true')
  const ctx=contexts[0]
  audio.drive(8,false,0,false)
  const [noise,engine,body]=ctx.sources.slice(-3)
  const coast=engine.target.gain.value
  const [air,road,spray,skid]=ctx.filters
  assert.equal(noise.loop,true)
  assert.equal(spray.target.gain.value,0)
  assert.equal(skid.target.gain.value,0)
  ctx.currentTime+=.01
  audio.drive(8,false,0,true)
  assert.ok(engine.target.gain.value>coast)
  ctx.currentTime+=.1
  audio.travel(true,true)
  audio.drive(8,true,.2,false)
  assert.ok(spray.target.gain.value>0)
  assert.ok(skid.target.gain.value>0)
  ctx.currentTime+=.1
  audio.update(.9,.04,24,false)
  assert.ok(air.target.gain.value>0)
  assert.equal(road.target.gain.value,0)
  assert.equal(body.target.gain.value,0)
  assert.equal(ctx.filters.length,4)
  audio.travel(false,false)
  for(const source of [noise,engine,body]){
    assert.ok(source.stopAt>ctx.currentTime&&source.stopAt<ctx.currentTime+.2)
  }
  const count=ctx.sources.length
  audio.drive(14,false,0,true)
  assert.equal(ctx.sources.length,count)
})

test('free driving follows the measured shaft speed and shifts only on a gear change',async t=>{
  const contexts=fixture(t)
  const button={setAttribute(){}}
  const audio=createAudio(button,{value:'32'})
  audio.travel(true,false)
  await button.onclick()
  const ctx=contexts[0]
  audio.drive(10,false,0,true,3600,2)
  const [engine,body]=ctx.sources.slice(-2)
  assert.equal(engine.frequency.value,240)
  assert.equal(body.frequency.value,120)
  const voices=ctx.sources.length
  ctx.currentTime+=.4
  audio.drive(14,false,0,true,4500,2)
  assert.equal(body.frequency.value,150)
  assert.equal(ctx.sources.length,voices)
  ctx.currentTime+=.4
  audio.drive(14,false,0,true,3000,3)
  assert.equal(body.frequency.value,100)
  assert.equal(ctx.sources.length,voices+1)
  audio.dispose()
})
