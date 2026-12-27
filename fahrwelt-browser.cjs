// Run against a local checkout or the published Pages URL.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const url=new URL('fahrwelt.html?gap=1',process.argv[2]||'http://127.0.0.1:8080/')
async function verify(){
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:['--enable-unsafe-swiftshader']})
  try{
    for(const [width,height,fallback] of [[1366,850,false],[360,780,false],[320,690,true]]){
      const p=await browser.newPage({viewport:{width,height},hasTouch:width<600})
      const errors=[]
      p.on('pageerror',e=>errors.push(e.message))
      p.on('response',r=>{if(r.status()>=400)errors.push([r.status(),r.url()])})
      if(fallback)await p.addInitScript(()=>{
        const get=HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext=function(name,...args){
          return name.startsWith('webgl')?null:get.call(this,name,...args)
        }
      })
      const at=id=>p.locator('#'+id),txt=id=>at(id).innerText()
      await p.goto(url.href)
      await p.waitForSelector('#go:enabled')
      await at('numbers').waitFor()
      assert.equal(await txt('runs'),'120')
      assert.equal(await txt('found'),'42 / 340')
      assert.equal(await txt('subset'),'2 / 20')
      assert.equal(await txt('fails'),'84')
      assert.equal(await at('world').isVisible(),!fallback)
      assert.equal(await p.locator('#jump option').count(),7)
      for(const size of [320,360,600,740,768,981,1024,1440,width]){
        await p.setViewportSize({width:size,height})
        const check=await p.evaluate(()=>{
          const [a,b]=Array.from(document.querySelectorAll('.toolbar label'),l=>l.getBoundingClientRect())
          return document.documentElement.scrollWidth<=innerWidth && a.right<=b.left
        })
        assert.ok(check,'Overflow or overlapping controls at '+size)
      }
      if(!fallback){
        for(const weather of ['2','1','3','0'])await at('weather').selectOption(weather)
        for(const camera of ['free','top','follow','orbit'])await at('camera').selectOption(camera)
      }
      await at('go').click()
      await at('ab').waitFor({timeout:30000})
      assert.match(await txt('status'),/70,34 m.*Vorne rechts/i)
      assert.match(await txt('result'),/3 von 4/)
      assert.match(await txt('wheels'),/VR\s*MISS/)
      const metres=await txt('metres')
      for(const id of ['after','before','after']){
        await at(id).click()
        assert.equal(await txt('score'),id==='before'?'3 / 4':'4 / 4')
        assert.equal(await txt('metres'),metres)
        assert.equal(await at(id).getAttribute('aria-pressed'),'true')
      }
      await at('go').click()
      await p.waitForFunction(()=>Number(document.getElementById('metres').textContent)>90)
      await at('go').click()
      assert.equal(await txt('score'),'4 / 4')
      await at('hole').click()
      assert.ok(!new URL(p.url()).searchParams.has('gap'))
      await at('go').click()
      await p.waitForFunction(()=>Number(document.getElementById('metres').textContent)>90)
      await at('go').click()
      assert.equal(await txt('score'),'4 / 4')
      await at('jump').selectOption({index:4})
      assert.ok(Number((await txt('metres')).replace('.',''))>90)
      await at('reset').click()
      await at('auto').uncheck()
      assert.ok(await at('touch').isVisible())
      await p.keyboard.down('w')
      await p.waitForFunction(()=>Number(document.getElementById('speed').textContent)>0)
      await p.keyboard.up('w')
      await at('go').click()
      assert.deepEqual(errors,[])
      console.log(width,fallback?'2D':'3D','OK, VR 3/4 → 4/4 → 3/4, intact past 90 m, controls, report')
      await p.close()
    }
  }finally{await browser.close()}
}
verify().catch(e=>{console.error(e);process.exitCode=1})
