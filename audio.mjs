// Local effects only. Every moving sound follows the animation clock.
export function createAudio(button,volume){
  let context,bus,air,filter,motor,osc,road,rumble,skid,enabled=false,moving=false,wet=false
  const level=()=>Number(volume.value)/100
  function aim(param,value,seconds=.08){
    param.setTargetAtTime(value,context.currentTime,seconds)
  }
  function sync(){
    button.setAttribute('aria-pressed',String(enabled))
    button.setAttribute('aria-label',enabled?'Ton ausschalten':'Ton einschalten')
    button.title=button.getAttribute('aria-label')
    if(!context)return
    aim(bus.gain,enabled&&!document.hidden?level():0,.015)
    aim(air.gain,moving?.34:0,.14)
    aim(motor.gain,moving?.085:0,.11)
    aim(road.gain,moving&&wet?.13:0,.18)
    if(!moving)aim(skid.gain,0,.025)
  }
  function setup(){
    const Ctx=window.AudioContext||window.webkitAudioContext
    if(!Ctx)throw Error('Web Audio fehlt')
    context=new Ctx()
    bus=context.createGain()
    bus.gain.value=0
    bus.connect(context.destination)
    function channel(){
      const g=context.createGain()
      g.gain.value=0;g.connect(bus)
      return g
    }
    const noise=context.createBuffer(2,context.sampleRate*3,context.sampleRate)
    for(let i=0;i<2;i++){
      const values=noise.getChannelData(i)
      for(let j=0;j<values.length;j++)values[j]=Math.random()*2-1
    }
    const wind=context.createBufferSource()
    wind.buffer=noise;wind.loop=true
    filter=context.createBiquadFilter();filter.type='lowpass';filter.frequency.value=600
    air=channel();wind.connect(filter).connect(air)
    const splash=context.createBiquadFilter()
    splash.type='bandpass';splash.frequency.value=2900;splash.Q.value=.85
    road=channel();wind.connect(splash).connect(road)
    const tire=context.createBiquadFilter()
    tire.type='bandpass';tire.frequency.value=1270;tire.Q.value=3
    skid=channel();wind.connect(tire).connect(skid)
    wind.start()
    motor=channel()
    osc=context.createOscillator();rumble=context.createOscillator()
    osc.type='triangle';osc.frequency.value=72
    rumble.type='sine';rumble.frequency.value=35
    for(const source of [osc,rumble]){source.connect(motor);source.start()}
  }
  function effect(kind){
    if(!enabled||document.hidden||!context)return
    const [a,b,d,g,type]=({
      click:[1050,390,.044,.085,'sine'], on:[410,830,.15,.12,'sine'],
      lift:[140,490,.36,.11,'triangle'], stop:[340,155,.12,.08,'sine'],
      check:[580,960,.16,.12,'sine'], warn:[230,75,.32,.16,'triangle'],
      finish:[820,1320,.24,.085,'sine']
    })[kind]||[]
    if(!a)return
    const sound=context.createOscillator(),amp=context.createGain(),t=context.currentTime
    sound.type=type
    sound.frequency.setValueAtTime(a,t)
    sound.frequency.exponentialRampToValueAtTime(b,t+d)
    amp.gain.setValueAtTime(.0001,t)
    amp.gain.linearRampToValueAtTime(g,t+.006)
    amp.gain.exponentialRampToValueAtTime(.0001,t+d)
    sound.connect(amp).connect(bus);sound.start(t);sound.stop(t+d+.02)
  }
  button.onclick=async()=>{
    try{
      if(!context)setup()
      enabled=!enabled
      if(enabled){
        if(!level())volume.value=38
        await context.resume()
      }
      sync();effect('on')
      if(!enabled)setTimeout(()=>{if(!enabled)context.suspend()},160)
    }catch{
      enabled=false;sync()
      button.title='Audio im Browser nicht verfügbar'
      button.setAttribute('aria-label',button.title)
    }
  }
  volume.oninput=sync
  volume.onchange=()=>effect('click')
  // Carry consent only across an automatic section change in the same tab.
  function carry(url){
    if(!enabled)return
    try{sessionStorage.setItem('ride-audio',JSON.stringify([url.href,volume.value,Date.now()]))}catch{}
  }
  try{
    const saved=JSON.parse(sessionStorage.getItem('ride-audio'))
    sessionStorage.removeItem('ride-audio')
    if(saved&&saved[0]===location.href&&Date.now()-saved[2]<60000){
      volume.value=saved[1]
      if(level()){
        setup()
        if(context.state==='running')enabled=true
      }
    }
  }catch{}
  document.addEventListener('visibilitychange',sync)
  window.addEventListener('pagehide',()=>{if(context)context.suspend()})
  window.addEventListener('pageshow',()=>{if(enabled)context?.resume()})
  sync()
  return {effect,carry,travel(active,rain){
    moving=active;wet=rain
    sync()
  },drive(speed,braking,slip){
    if(!enabled||!moving)return
    const rev=52+Math.min(6.4,speed%6.4)*14+Math.floor(speed/6.4)*7
    aim(osc.frequency,rev,.075);aim(rumble.frequency,rev*.502,.09)
    aim(motor.gain,.068+speed*.0019,.08)
    aim(filter.frequency,240+speed*27,.12)
    aim(air.gain,.08+speed*.011,.12)
    aim(skid.gain,Math.min(.4,slip*.36+(braking?speed*.009:0)),.04)
  },update(pace,slope){
    if(!enabled||!moving)return
    const f=56+pace*43+Math.min(.2,Math.max(-.2,slope))*80
    aim(osc.frequency,f,.22);aim(rumble.frequency,f*.503,.2)
    aim(filter.frequency,380+pace*590,.23)
  }}
}
