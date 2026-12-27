// Run against the local HTTP server or Pages. No test hooks in the game.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const base=process.argv[2]||'http://127.0.0.1:8080/'
const url=new URL('freifahrt.html',base)

async function verify(){
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:['--enable-unsafe-swiftshader']})
  try{
    for(const [width,height,fallback] of [[1280,760,false],[390,844,false],[320,640,true]]){
      const touch=width<600,errors=[]
      const p=await browser.newPage({viewport:{width,height},hasTouch:touch})
      p.on('pageerror',e=>errors.push(e.message))
      p.on('console',m=>{if(/GL_INVALID|WebGL: INVALID|Framebuffer is incomplete/i.test(m.text()))errors.push(m.text())})
      p.on('response',r=>{if(r.status()>=400)errors.push([r.status(),r.url()])})
      if(fallback)await p.addInitScript(()=>{
        const get=HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext=function(name,...args){
          return name.startsWith('webgl')?null:get.call(this,name,...args)
        }
      })
      const at=id=>p.locator('#'+id),txt=id=>at(id).innerText(),click=id=>at(id).click()
      const shown=id=>at(id).waitFor({state:'visible'})
      const search=async name=>{
        await at('streetQuery').fill(name)
        await at('streetQuery').press('Enter')
        assert.ok((await txt('selection')).startsWith(name))
      }
      const sizes=async()=>{
        const ok=await p.evaluate(()=>{
          const visible=[...document.querySelectorAll('header button,#locator,#dash,#nav,#wheels,#pedals button')]
            .map(el=>el.getBoundingClientRect()).filter(r=>r.width)
          return !visible.some((a,i)=>a.right>innerWidth+.1||a.bottom>innerHeight+.1||a.left<0||a.top<0||
            visible.slice(i+1).some(b=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top))
        })
        assert.ok(ok,'HUD overlap at '+JSON.stringify(p.viewportSize()))
      }
      await p.goto(url.href+'?fahrwerk=an')
      await shown('cockpit')
      assert.equal(await at('cockpit').getAttribute('data-view'),fallback?'2d':'3d')
      assert.equal(await txt('street'),'Westkotter Straße')
      assert.equal(await txt('next'),'Wuppermannstraße')
      assert.equal(await at('wheels').locator('div').count(),4)
      assert.match(await txt('wheels'),/\d+ N/)
      assert.match(await txt('signal'),/Rot · 23 m/)
      await sizes()
      if(touch){
        await p.setViewportSize({width:height,height:width})
        await sizes()
        if(fallback){
          await p.setViewportSize({width:568,height:320})
          await sizes()
        }
        await p.setViewportSize({width,height})
      }
      await click('map')
      await click('all');await click('plus');await click('centre')
      await at('streetQuery').fill('Hipken')
      assert.ok(await at('spawn').isDisabled()&&await at('route').isDisabled())
      await at('streetQuery').fill('unbekannt9999')
      assert.equal(await txt('selection'),'Keine Straße gefunden.')
      await search('Wuppermannstraße');await click('route')
      await p.waitForFunction(()=>document.querySelector('#turn').innerText==='Links in 32 m')
      if(!touch){
        await click('pause')
        await p.locator('#share summary').click()
        await at('weather').selectOption('2')
        const link=await at('permalink').inputValue()
        assert.ok(link.startsWith(url.href+'#start=')&&link.includes('&ziel=')&&link.endsWith('&wetter=2'))
        await Promise.all([p.waitForEvent('load'),p.goto(link)])
        await shown('cockpit')
        assert.equal(await txt('turn'),'Links in 32 m')
        assert.equal(await at('weather').inputValue(),'2')
        await click('pause');await click('restart')
        await p.waitForFunction(()=>document.querySelector('#turn').innerText==='Links in 32 m')
      }
      await click('locator');await click('clear')
      await click('map');await search('Hipkendahl');await click('spawn')
      await p.waitForFunction(()=>document.querySelector('#street').innerText==='Hipkendahl')
      await click('camera')
      if(!fallback){
        for(const name of ['Freie Kamera','Motorhaube','Cockpit','Verfolgerkamera']){
          await click('camera')
          assert.ok((await txt('message')).startsWith(name))
        }
      }
      await click('pause')
      if(!fallback)await at('debug').check()
      if(!touch){
        await click('junction')
        await shown('demo')
        await at('demo').waitFor({state:'hidden',timeout:45000})
        assert.equal(await txt('street'),'Wuppermannstraße')
        assert.equal(await txt('hits'),'0 Kontakte')
        assert.equal(await txt('speed'),'0')
        await p.keyboard.press('Escape')
        await at('traffic').uncheck()
        await click('restart')
      }else{
        await at('traffic').uncheck()
        await click('guard')
      }

      let release
      if(touch){
        const cdp=await p.context().newCDPSession(p)
        const touchPoints=[]
        for(const name of ['left','gas']){
          const b=await p.locator('[data-key='+name+']').boundingBox()
          touchPoints.push({x:b.x+b.width/2,y:b.y+b.height/2,id:touchPoints.length+1})
        }
        await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints})
        release=()=>cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
      }else{
        await p.keyboard.down('a');await p.keyboard.down('w')
        release=async()=>{await p.keyboard.up('a');await p.keyboard.up('w')}
      }
      await p.waitForFunction(()=>document.querySelector('#hits').innerText==='1 Kontakt')
      await release()
      await click('pause')
      const type=touch?'rail':'building'
      assert.match(await txt('report'),touch?/Leitplanke/:/Gebäude/)
      const download=p.waitForEvent('download')
      await click('save')
      const saved=await download
      const packet=JSON.parse(readFileSync(await saved.path(),'utf8'))
      assert.equal(packet.obstacle.kind,type)
      assert.ok(packet.obstacle.speed>6&&packet.obstacle.speed<8)
      assert.equal(packet.hz,90)
      assert.equal(packet.samples.at(-1).car.hit.id,packet.obstacle.id)
      await saved.delete()
      await click('review')
      assert.equal(await txt('clock'),'0,00 s')
      await at('earlier').selectOption('45')
      assert.match(await txt('outcome'),/Stopp nach .* ohne Kontakt/)
      assert.ok(await at('replay').evaluate(el=>el.scrollWidth<=el.clientWidth))
      await at('earlier').selectOption('0')
      assert.equal(await txt('clock'),'0,00 s')
      await at('frame').press('Home')
      assert.ok((await txt('clock')).startsWith('-'))
      await click('play')
      await p.waitForFunction(()=>document.querySelector('#clock').innerText==='0,00 s')
      await p.locator('#replay .close').click()
      await click('recover')
      await p.keyboard.down('s')
      await p.waitForFunction(()=>document.querySelector('#gear').innerText==='R')
      await p.keyboard.up('s')
      await p.keyboard.press('r')
      await p.waitForFunction(()=>document.querySelector('#gear').innerText==='N')
      await click('pause')
      await at('weather').selectOption('2');await click('resume')
      await p.keyboard.down('w')
      await p.waitForFunction(()=>Number(document.querySelector('#speed').innerText)>4)
      await p.keyboard.press('Escape')
      await p.keyboard.up('w')
      const pausedSpeed=await txt('speed')
      await p.waitForTimeout(250)
      assert.equal(await txt('speed'),pausedSpeed)
      await click('restart')
      if(!fallback)assert.equal(await at('world').evaluate(c=>c.getContext('webgl').getError()),0)
      if(!touch){
        await p.goto(url.href+'?kamera=cockpit')
        await shown('cockpit')
        await p.keyboard.down('w')
        await p.waitForFunction(()=>document.querySelector('#hits').innerText==='1 Kontakt',null,{timeout:45000})
        await p.keyboard.up('w')
        await click('pause')
        assert.match(await txt('report'),/Fahrzeug/)
        const trafficDownload=p.waitForEvent('download')
        await click('save')
        const impact=JSON.parse(readFileSync(await (await trafficDownload).path(),'utf8'))
        assert.equal(impact.obstacle.kind,'traffic')
        assert.equal(impact.samples.at(-1).car.wheels.length,4)
        assert.ok(impact.samples.at(-1).car.traffic.vehicles.some(v=>v.id===impact.obstacle.id))
        await click('review')
        await at('earlier').selectOption('90')
        assert.match(await txt('outcome'),/Stopp nach|Kontakt nach/)
        assert.equal(await at('world').evaluate(c=>c.getContext('webgl').getError()),0)
        await p.goto(url.href+'?demo=verkehr')
        await shown('replay')
        assert.match(await txt('replayTitle'),/Fahrzeug · 62 km/)
        await at('earlier').selectOption('45')
        assert.match(await txt('outcome'),/^Kontakt nach/)
        await at('earlier').selectOption('90')
        assert.match(await txt('outcome'),/Stopp nach 8,66 m ohne Kontakt/)
        await p.goto(url.href+'?from=241095951&way=34073651')
        await shown('cockpit')
        assert.equal(await txt('next'),'Alfredstraße · 34 m')
        await p.goto(url.href+'?demo=abbiegen')
        await shown('demo')
        await p.keyboard.down('w')
        await at('demo').waitFor({state:'hidden'})
        await p.keyboard.up('w')
        await shown('cockpit')
      }
      if(width!==390){
        await p.goto(url.href+'?demo='+(touch?'leitplanke':'haus'))
        await shown('replay')
        assert.match(await txt('replayTitle'),touch?/Leitplanke · 26 km/:/Gebäude · 25 km/)
        await at('earlier').selectOption('18')
        assert.match(await txt('outcome'),/^Kontakt nach/)
        await at('earlier').selectOption('45')
        assert.match(await txt('outcome'),touch?/Stopp nach 1,02 m ohne Kontakt/:/Stopp nach 3,30 m ohne Kontakt/)
        await p.locator('#replay .close').click()
        await shown('save')
      }
      assert.deepEqual(errors,[])
      console.log(width,fallback?'2D':'WebGL',type,packet.obstacle.id,packet.samples.length,'samples OK')
      await p.close()
    }
  }finally{await browser.close()}
}
verify().catch(e=>{console.error(e);process.exitCode=1})
