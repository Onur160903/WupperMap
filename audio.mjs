// Local Web Audio only. No sound is fetched or created before opt-in.
// Each transient is a frequency sweep with a fast attack and a soft decay.
// [initial Hz, final Hz, seconds, gain, waveform]
const cues = {
  green:[570,1150,.072,.062,'sine'], amber:[410,215,.088,.07,'triangle'],
  joint:[220,54,.104,.15,'triangle'], relay:[1870,315,.022,.12,'triangle'],
  contact:[158,60,.167,.18,'sawtooth'],
  select:[1620,580,.034,.095,'sine'], scan:[280,860,.103,.08,'triangle'],
  pass:[740,1190,.138,.11,'sine'], fail:[253,89,.205,.135,'triangle'],
  mark:[1260,410,.079,.13,'triangle'], on:[530,930,.09,.11,'sine'],
  lift:[100,318,.24,.062,'triangle'], stop:[310,129,.105,.07,'sine'],
  start:[42,114,.34,.102,'sawtooth'], shift:[128,43,.073,.085,'triangle'],
  check:[680,1030,.105,.137,'sine'], finish:[615,1530,.25,.115,'sine']
}
const clamp=(v,max=1)=>Math.max(0,Math.min(max,v))
function output(level){
  let context,bus,enabled=false,away=false,disposed=false,sleep
  const voices=new Set()
  const active=()=>enabled&&!away&&!document.hidden&&!disposed
  function sync(){
    if(!context)return
    clearTimeout(sleep)
    bus.gain.setTargetAtTime(active()?level():0,context.currentTime,.009)
    if(!active()){
      const hidden=away||document.hidden
      if(hidden){
        for(const v of voices)v.stop()
        bus.gain.cancelScheduledValues(context.currentTime)
        bus.gain.value=0
        context.suspend().catch(()=>{})
      }else sleep=setTimeout(()=>{
        if(!active()&&!disposed)context.suspend().catch(()=>{})
      },180)
    }
  }
  async function enable(carry=false){
    if(disposed||away||document.hidden)return false
    try{
      if(!context){
        const Ctx=window.AudioContext||window.webkitAudioContext
        if(!Ctx)return false
        context=new Ctx({latencyHint:'interactive'})
        bus=context.createGain()
        bus.gain.value=0
        bus.connect(context.destination)
      }
      // Restoring the previous section must not bypass autoplay policy.
      if(carry&&context.state!=='running')return false
      enabled=true
      sync()
      if(context.state!=='running')await context.resume()
      return active()
    }catch{disable();return false}
  }
  function disable(){
    enabled=false
    sync()
  }
  function play(name){
    if(!active()||!level()||!Object.hasOwn(cues,name)||voices.size>=8)return false
    const [a,b,d,g,type]=cues[name]
    const voice=context.createOscillator(),amp=context.createGain(),t=context.currentTime
    voice.type=type
    voice.frequency.setValueAtTime(a,t)
    voice.frequency.exponentialRampToValueAtTime(b,t+d)
    amp.gain.setValueAtTime(0,t)
    amp.gain.linearRampToValueAtTime(g,t+.004)
    amp.gain.exponentialRampToValueAtTime(.0001,t+d)
    voice.connect(amp).connect(bus)
    voices.add(voice)
    voice.onended=()=>{voices.delete(voice);voice.disconnect();amp.disconnect()}
    voice.start(t);voice.stop(t+d+.01)
    return true
  }
  function visibility(e){
    if(e.type==='pagehide')away=true
    if(e.type==='pageshow')away=false
    sync()
    if(active()&&context.state!=='running')context.resume().catch(disable)
  }
  document.addEventListener('visibilitychange',visibility)
  window.addEventListener('pagehide',visibility)
  window.addEventListener('pageshow',visibility)
  function dispose(){
    if(disposed)return
    disposed=true;enabled=false
    clearTimeout(sleep)
    document.removeEventListener('visibilitychange',visibility)
    window.removeEventListener('pagehide',visibility)
    window.removeEventListener('pageshow',visibility)
    context?.close().catch(()=>{})
  }
  return {enable,disable,play,dispose,sync,active,get enabled(){return enabled},
    get context(){return context},get bus(){return bus}}
}

export function createCues(){
  const {enable,disable,play,dispose}=output(()=>.42)
  return {enable:()=>enable(),disable,play,dispose}
}

// One cached stereo noise loop feeds the air, tyre, spray and slip filters.
// The motion graph exists only during playback. UI transients use their own bus.
function motion(context,bus,noise,play){
  const mix=context.createGain()
  mix.gain.value=0
  mix.connect(bus)
  const aim=(p,value,seconds=.07)=>p.setTargetAtTime(value,context.currentTime,seconds)
  aim(mix.gain,1,.04)
  const wind=context.createBufferSource()
  wind.buffer=noise;wind.loop=true
  function channel(source){
    const g=context.createGain()
    g.gain.value=0
    source.connect(g).connect(mix)
    return g.gain
  }
  function band(type,q){
    const f=context.createBiquadFilter()
    f.type=type;f.Q.value=q
    wind.connect(f)
    return {gain:channel(f),freq:f.frequency}
  }
  const air=band('lowpass',.5),road=band('bandpass',.85)
  const spray=band('bandpass',.6),skid=band('bandpass',3.3)
  spray.freq.value=3200
  const engine=context.createOscillator(),body=context.createOscillator()
  engine.type='triangle';body.type='sine'
  const combustion=channel(engine),resonance=channel(body)
  wind.start();engine.start();body.start()
  let previous=-1,velocity=0,gear=-1,shifted=-1,lastBrake=false,lastGas=false
  const ratios=[4.1,2.4,1.74,1.36,1.08,.88]
  function update(v,brake,slip,gas,wet,fly,grade=0,rpm,selectedGear){
    const t=context.currentTime,dt=t-previous
    if(dt<.025&&brake===lastBrake&&gas===lastGas)return
    const acceleration=previous<0?0:(v-velocity)/Math.max(.01,dt)
    velocity=v;previous=t;lastBrake=brake;lastGas=gas
    const rolling=clamp(v/35),travel=clamp(v/3)
    const load=brake?0:gas==null?clamp(.19+acceleration*.15+grade*2):Number(gas)
    const speedGear=Math.min(5,Math.floor(v/6.4))
    const next=selectedGear??speedGear
    if(!fly&&gear>=0&&gear!==next&&t-shifted>.28){
      play('shift')
      shifted=t
    }
    gear=fly?-1:next
    // Four cylinders, four-stroke: two firing pulses per crank revolution.
    // Guided rides without a drivetrain retain the speed-based envelope.
    const firing=Number.isFinite(rpm)?rpm/30:Math.max(29,4.12*v*ratios[speedGear])+load*10
    const torque=fly?0:(t-shifted<.09?.48:1)*(.034+load*.079+rolling*.022)
    aim(engine.frequency,2*firing,.048)
    aim(body.frequency,firing,.055)
    aim(combustion,torque*.78,.035);aim(resonance,torque,.047)
    aim(air.freq,310+rolling*(fly?1440:810)+grade*160,.12)
    aim(air.gain,(fly?.115:.014)+rolling**1.6*(fly?.43:.29),.105)
    aim(road.freq,390+rolling*900)
    aim(road.gain,fly?0:travel*(.047+rolling*.117))
    aim(spray.gain,wet?.044+rolling*(fly?.075:.21):0,.12)
    aim(skid.freq,1000+rolling*670-slip*240,.035)
    aim(skid.gain,fly?0:travel*clamp(slip*.39+(brake?.06+rolling*.18:0),.46),.023)
  }
  return {update,stop(){
    aim(mix.gain,0,.026)
    for(const source of [wind,engine,body])source.stop(context.currentTime+.155)
    wind.onended=()=>mix.disconnect()
  }}
}

export function createAudio(button,volume){
  const level=()=>clamp(Number(volume.value)/100)
  const out=output(level)
  let moving=false,wet=false,noise,graph
  function sync(){
    button.setAttribute('aria-pressed',String(out.enabled))
    button.title=out.enabled?'Ton ausschalten':'Ton einschalten'
    button.setAttribute('aria-label',button.title)
    out.sync()
  }
  function halt(){
    graph?.stop()
    graph=null
  }
  function sound(){
    if(!moving||!out.active()||!level())return
    if(!graph){
      const ctx=out.context
      if(!noise){
        noise=ctx.createBuffer(2,ctx.sampleRate*2,ctx.sampleRate)
        for(let i=0;i<2;i++){
          const a=noise.getChannelData(i)
          for(let j=0;j<a.length;j++)a[j]=Math.random()*2-1
        }
      }
      graph=motion(ctx,out.bus,noise,out.play)
    }
    return graph
  }
  const effect=name=>out.play(({click:'select',warn:'fail'})[name]||name)
  button.onclick=async()=>{
    if(out.enabled){halt();out.disable();sync();return}
    if(!level())volume.value=38
    const enabled=await out.enable()
    sync()
    if(enabled)effect('on')
    else if(!out.enabled){
      button.title='Audio im Browser nicht verfügbar'
      button.setAttribute('aria-label',button.title)
    }
  }
  volume.oninput=()=>{if(!level())halt();sync()}
  volume.onchange=()=>effect('click')
  function carry(url){
    if(!out.enabled)return
    try{sessionStorage.setItem('ride-audio',JSON.stringify([url.href,volume.value,Date.now()]))}catch{}
  }
  try{
    const saved=JSON.parse(sessionStorage.getItem('ride-audio'))
    sessionStorage.removeItem('ride-audio')
    if(saved&&saved[0]===location.href&&Date.now()-saved[2]<60000){
      volume.value=saved[1]
      if(level())out.enable(true).then(sync)
    }
  }catch{}
  sync()
  return {effect,carry,dispose(){halt();out.dispose()},travel(active,rain){
    moving=active;wet=rain
    if(!moving)halt()
  },drive(speed,braking,slip,gas,rpm,gear){
    sound()?.update(clamp(speed,35),braking,clamp(slip),gas,wet,false,0,rpm,gear)
  },update(pace,slope,speed=30,follow=false){
    sound()?.update(clamp(pace)*clamp(speed,35),false,0,null,wet,!follow,clamp(slope+.2,.4)-.2)
  }}
}
