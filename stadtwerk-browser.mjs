// Optional visual and interaction checks. Core regression tests need only Node.
import {createRequire} from 'node:module'
import {createServer} from 'node:http'
import {readFile,mkdir} from 'node:fs/promises'
import {extname,join} from 'node:path'
import assert from 'node:assert/strict'
const {chromium}=createRequire(import.meta.url)('playwright')
const types={'.html':'text/html','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.bin':'application/octet-stream','.woff2':'font/woff2','.svg':'image/svg+xml'}
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://127.0.0.1').pathname
  if(/^\/(?:city\/|vendor\/cannon-es\/)?[a-z0-9._-]+$/i.test(path)&&Object.hasOwn(types,extname(path))){
    try{
      const data=await readFile(new URL('.'+path,import.meta.url))
      res.writeHead(200,{'Content-Type':types[extname(path)]})
      res.end(data)
      return
    }catch{}
  }
  res.writeHead(404);res.end()
})
await new Promise(r=>server.listen(0,'127.0.0.1',r))
const url='http://127.0.0.1:'+server.address().port+'/stadtwerk.html'
let browser
try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH})
  const page=await browser.newPage({viewport:{width:1440,height:1000}})
  const errors=[]
  page.setDefaultTimeout(15000)
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  page.on('response',r=>{if(r.status()>=400){console.error(r.status(),r.url());errors.push(r.url())}})
  const click=id=>page.click('#'+id)
  const value=id=>page.textContent('#'+id)
  const open=async query=>{
    await page.goto(url+query)
    await page.waitForSelector('#work',{state:'visible'})
    await page.evaluate(()=>document.fonts.ready)
  }
  const download=async id=>{
    const [item]=await Promise.all([page.waitForEvent('download'),click(id)])
    return readFile(await item.path())
  }
  const shot=async label=>{
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
    if(process.env.WUPPER_SHOTS){
      await mkdir(process.env.WUPPER_SHOTS,{recursive:true})
      await page.screenshot({path:join(process.env.WUPPER_SHOTS,'stadtwerk-'+label+'.png')})
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Überbreite bei '+label)
  }
  await open('?way=83196141')
  assert.equal(await value('heading'),'Schmitteborn')
  assert.match(await value('detail'),/35,7 cm/)
  await shot('original')
  await click('play')
  await page.waitForFunction(()=>document.querySelector('#play').textContent==='Weiter')
  assert.equal(await page.inputValue('#time'),'109')
  await click('wheel')
  await shot('wheel-original')
  await click('after')
  assert.match(await value('verdict'),/Kein Radfehler/)
  assert.match(await value('detail'),/35,7 → 21,1 cm/)
  await click('jump')
  await shot('wheel')
  await click('accept')
  assert.equal((await download('glb')).toString('ascii',0,4),'glTF')
  const repair=JSON.parse(await download('report'))
  assert.equal(repair.decision,'take:'+repair.choice)
  await page.locator('#variants summary').last().click()
  await page.locator('#variants button').click()
  assert.equal(await page.isDisabled('#glb'),true)
  assert.equal(JSON.parse(await download('report')).choice,'z40')
  await open('?way=83196141')
  assert.equal(await page.getAttribute('#after','aria-pressed'),'true')
  await click('before')
  await page.reload()
  await page.waitForSelector('#work',{state:'visible'})
  assert.equal(await page.getAttribute('#before','aria-pressed'),'true')
  await click('discard')
  assert.equal(await page.isDisabled('#glb'),true)
  await page.selectOption('#group','twenty')
  assert.equal(await page.locator('#cases option:not([value=""])').count(),20)
  await click('scan')
  await page.waitForSelector('#batch',{timeout:45000})
  const batch=JSON.parse(await download('batch'))
  assert.equal(batch.repair.proposals,2)
  await page.selectOption('#cases','10596869')
  assert.equal(await page.isDisabled('#accept'),true)
  await page.setViewportSize({width:820,height:900})
  await shot('tablet')
  await page.setViewportSize({width:390,height:844})
  await page.emulateMedia({colorScheme:'dark'})
  await open('?way=83196141')
  await shot('mobile')
  await open('?modus=route')
  await shot('route-mobile')
  await page.setViewportSize({width:820,height:900})
  await shot('route-tablet')
  await page.setViewportSize({width:1440,height:1000})
  await page.emulateMedia({colorScheme:'light'})
  await shot('route')
  assert.equal(await page.inputValue('#start'),'22267')
  const file=await download('report')
  const route=JSON.parse(file)
  assert.equal(route.first.code,'MISS')
  const compare=()=>page.setInputFiles('#file',{name:'version.json',mimeType:'application/json',buffer:file})
  await compare()
  await page.waitForSelector('#comparison button')
  assert.match(await value('comparison'),/0 neue Ereignisse/)
  await page.selectOption('#profile','compact')
  await compare()
  await page.waitForFunction(()=>document.querySelector('#notice').textContent.includes('Fahrbedingungen'))
  await click('reverse')
  assert.equal(await page.inputValue('#end'),'22267')
  await click('matrix')
  assert.equal(await page.locator('#results .entry').count(),12)
  await page.locator('#results .entry').nth(3).click()
  assert.equal(await page.inputValue('#wet'),'wet')
  await click('suite')
  await page.waitForFunction(()=>document.querySelector('#notice').textContent.includes('neu berechnet'))
  const routes=JSON.parse(await download('batch')).routes
  assert.equal(routes.length,10)
  assert.equal(routes.flatMap(r=>r.runs).length,120)
  await click('choose')
  const rect=await page.locator('#canvas').boundingBox()
  for(const f of [.47,.53])await page.mouse.click(rect.x+f*rect.width,rect.y+rect.height*.5)
  assert.equal(await page.getAttribute('#choose','aria-pressed'),'false')
  assert.equal(await page.inputValue('#reference'),'-1')
  await click('play')
  await page.waitForFunction(()=>document.querySelector('#play').textContent==='Pause')
  await click('play')
  await page.setViewportSize({width:320,height:740})
  await shot('narrow')
  assert.deepEqual(errors,[])
  console.log('Stadtwerk · Radstopp, Export, Vergleich, Karte, 20 Fälle, 10 Strecken und vier Breiten geprüft.')
}finally{
  await browser?.close()
  server.close()
}
