// Capture an A/B run with the actual renderer. Both panels share physics
// ticks, input, camera and weather. Only the right half of the mesh changes.
const {chromium}=require('playwright')
const {writeFileSync,mkdirSync}=require('node:fs')
const {join}=require('node:path')
const out=process.argv[2]
if(!out)throw Error('Provide an output directory for the PNG sequence.')
mkdirSync(out,{recursive:true})
async function capture(){
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:['--enable-unsafe-swiftshader']})
  try{
    const p=await browser.newPage()
    await p.route('**/preview.html',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><body style="margin:0"></body>'}))
    await p.goto(new URL('preview.html',process.argv[3]||'http://127.0.0.1:8080/').href)
    await p.evaluate(async()=>{
      const [{street,orbit},{simulate,pose},{createScene},data,relief]=await Promise.all([
        import('./fahrwelt-core.mjs'),import('./trial.mjs'),import('./scene.mjs'),
        fetch('data.json').then(r=>r.json()),fetch('relief.json').then(r=>r.json())
      ])
      for(const [name,file] of [['Barlow','barlow'],['Plex','ibm-plex-mono'],['Manrope','manrope']]){
        document.fonts.add(await new FontFace(name,'url('+file+'.woff2)').load())
      }
      const sides=[true,false].map(gap=>{
        const track=street(data.route,gap),sim=simulate(track)
        const canvas=document.createElement('canvas')
        canvas.style='width:600px;height:480px'
        document.body.append(canvas)
        return {track,sim,canvas,render:createScene(canvas,{...data,course:track,mode:0},relief)}
      })
      const canvas=document.createElement('canvas')
      canvas.width=1200;canvas.height=666
      const c=canvas.getContext('2d')
      window.frameAt=tick=>{
        c.fillStyle='#f8f8f3';c.fillRect(0,0,1200,666)
        c.fillStyle='#13161c';c.font='47px Barlow';c.fillText('Westkotter Straße',24,54)
        c.font='19px Plex';c.fillText('WUPPERMAP   /   WUPPERTAL',888,46)
        const codes=[]
        for(const [i,{track,sim,canvas,render}] of sides.entries()){
          while(Math.round(sim.car.t*90)<tick)sim.advance(1/90,{auto:true})
          const car={...sim.car,...pose(track.route,sim.car)}
          const hits=track.contact(car,car,null,true)
          const view=orbit(car,600,480,{range:10.8,angle:0,pitch:1.04,x:0,y:0,z:0})
          render(view,car)
          c.save();c.translate(i*600,0)
          c.drawImage(canvas,0,80)
          c.fillStyle='#13161c';c.fillRect(0,80,600,46)
          c.fillStyle='white';c.font='bold 21px Manrope'
          c.fillText(i?'B   Lücke geschlossen':'A   Testlücke rechts',23,111)
          c.font='21px Plex';c.fillText(car.s.toFixed(2).replace('.',',')+' m',482,111)
          for(const p of hits){
            const [x,y]=view.project([p.x,p.y,p.reference+1.15])
            c.beginPath();c.arc(x,y+80,10,0,Math.PI*2);c.fillStyle=p.code?'#ff674e':'#64ffcc';c.fill()
            c.lineWidth=3;c.strokeStyle='#13161c';c.stroke()
            if(p.code){
              c.beginPath();c.moveTo(x-4,y+76);c.lineTo(x+4,y+84);c.moveTo(x+4,y+76);c.lineTo(x-4,y+84);c.stroke()
            }
          }
          c.fillStyle='#13161c';c.font='bold 26px Manrope'
          const n=hits.filter(p=>!p.code).length
          c.fillText(n+' / 4',22,606)
          c.fillStyle=n===4?'#085543':'#a43215'
          c.fillText(n===4?'Alle Räder haben Kontakt':'Vorne rechts fehlt der Boden',110,606)
          codes.push(hits.map(p=>p.code))
          c.restore()
        }
        c.fillStyle='#f8f8f3';c.fillRect(599,80,2,480)
        c.fillStyle='#424852';c.font='16px Plex'
        c.fillText('Modellversuch · 90 Hz · identische Fahrt',24,648)
        c.fillText('© OpenStreetMap-Mitwirkende · Geobasis NRW',765,648)
        if(tick===474&&(codes[0][1]!=='MISS'||codes[1].some(Boolean)))throw Error('Unexpected stop')
        return canvas.toDataURL().split(',')[1]
      }
    })
    for(let i=0;i<55;i++){
      const tick=i<27?201+i*9:Math.min(474,444+(i-27)*3)
      const png=await p.evaluate(t=>window.frameAt(t),tick)
      writeFileSync(join(out,String(i).padStart(3,'0')+'.png'),Buffer.from(png,'base64'))
    }
  }finally{await browser.close()}
}
capture().catch(error=>{console.error(error);process.exitCode=1})
