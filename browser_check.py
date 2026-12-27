"""Responsive smoke tests against a temporary loopback server."""
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import tempfile
import threading
from playwright.sync_api import sync_playwright, expect


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check(browser, url, width, height):
    errors = []
    phone = width <= 760
    page = browser.new_page(viewport={"width": width, "height": height},
                            has_touch=phone, is_mobile=phone, locale="de-DE")
    if os.getenv("WUPPER_THROTTLE"):
        cdp = page.context.new_cdp_session(page)
        cdp.send("Emulation.setCPUThrottlingRate", {"rate": int(os.environ["WUPPER_THROTTLE"])})
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda m: print(m.text[:300],flush=True) if m.type=="error" else None)
    page.on("requestfailed", lambda r: print(r.url,r.failure,flush=True))
    page.on("response", lambda r: errors.append(r.status) if r.status >= 400 else None)
    # Measure output at the Web Audio destination without a system recording.
    page.add_init_script("""{
      const connect=AudioNode.prototype.connect
      AudioNode.prototype.connect=function(node,...args){
        if(node===this.context.destination){
          const analyser=this.context.createAnalyser()
          connect.call(this,analyser)
          window.peak=()=>{
            const samples=new Float32Array(analyser.fftSize)
            analyser.getFloatTimeDomainData(samples)
            return Math.max(...samples.map(Math.abs))
          }
        }
        return connect.call(this,node,...args)
      }
    }""")
    page.goto(url)
    select = page.locator
    expect(select("#load")).to_be_hidden(timeout=20000)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert page.evaluate("document.getElementById('overlay').width > 100")
    has_3d = select("#world").is_visible()
    print("WebGL" if has_3d else "2D", width, flush=True)
    if os.getenv("WUPPER_REQUIRE_GL"):
        assert has_3d
    folder = os.getenv("WUPPER_SHOTS")

    def snap(label):
        if folder:
            page.screenshot(path=str(Path(folder) / f"{label}-{width}.png"), full_page=True)

    def press(name):
        if phone:
            select("#"+name).tap()
        else:
            select("#"+name).click()

    snap("city")
    expect(select("#sound")).to_have_attribute("aria-pressed", "false")
    if has_3d:
        press("sound")
        expect(select("#sound")).to_have_attribute("aria-pressed", "true")
        press("weather")
        press("follow")
        press("play")
        page.wait_for_timeout(1950)
        snap("chase")
        peak=page.evaluate("window.peak()")
        assert 0.001 < peak < 1, peak
        expect(select("#trip")).to_be_visible()
        press("weather")
        page.wait_for_timeout(1650)
        snap("rain")
        press("play")
        press("sound")
        expect(select("#sound")).to_have_attribute("aria-pressed", "false")
        page.wait_for_timeout(240)
        assert page.evaluate("window.peak()") < 0.001
        press("follow")
        press("weather")
        press("center")
    press("plus")
    expect(select("#minus")).to_be_enabled()
    press("center")
    expect(select("#minus")).to_be_disabled()
    expect(select("#height")).to_contain_text("157,2 m")
    select("#position").press("ArrowRight")
    assert int(select("#position").input_value()) > 0
    select("#position").press("End")
    expect(select("#height")).to_contain_text("203,1 m")
    select("#position").press("Home")
    press("play")
    expect(select("#play")).to_contain_text("Pause")
    page.wait_for_function("document.querySelector('#position').valueAsNumber > 8", timeout=25000)
    press("play")
    snap("flight")
    if has_3d:
        press("dimension")
        expect(select("#city")).to_be_visible()
        press("dimension")
    press("audit")
    expect(select("#state")).to_have_text("251 von 251 Treffern")
    press("simulate")
    expect(select("#state")).to_have_text("5 Punkte ohne Boden")
    expect(select("#play")).to_be_disabled()
    snap("fault")
    with page.expect_download() as downloaded:
        press("report")
    import json
    samples = json.loads(downloaded.value.path().read_bytes())
    assert len(samples) == 251 and sum(p["hitZ"] is None for p in samples) == 5
    press("simulate")
    expect(select("#play")).to_be_enabled()
    press("dismiss")
    press("info")
    expect(select("#about")).to_be_visible()
    with page.expect_download() as downloaded:
        select('a[download][href="westkotter.xyz"]').click()
    assert downloaded.value.path().read_bytes() == Path(__file__).with_name("westkotter.xyz").read_bytes()
    page.keyboard.press("Escape")
    expect(select("#about")).not_to_be_visible()
    press("browse")
    expect(select("#query")).to_be_enabled(timeout=20000)
    page.wait_for_timeout(350)
    snap("atlas")
    select("#query").fill("Westkotter Strasse")
    select("#list button").first.click()
    press("start")
    select("#query").fill("Friedrich-Engels-Allee")
    select("#list button").first.click()
    expect(select("#open")).to_be_visible()
    snap("route")
    press("open")
    expect(select("#load")).to_be_hidden(timeout=30000)
    expect(select("#parts")).to_be_visible()
    snap("cross")
    press("next")
    expect(select("#part")).to_contain_text("2 /",timeout=30000)
    press("browse")
    expect(select("#query")).to_be_enabled(timeout=20000)
    press("flag")
    select("#issues button").first.click()
    press("open")
    expect(select("#load")).to_be_hidden(timeout=30000)
    if os.getenv("WUPPER_ECO"):
        press("info")
        select("#eco").click()
        expect(select("#load")).to_be_hidden(timeout=30000)
    press("audit")
    expect(select("#reason")).to_contain_text("0,76")
    snap("flag")
    if width == 412:
        press("bench")
        expect(select("#metrics")).to_be_visible(timeout=35000)
        snap("perf")
        with page.expect_download() as downloaded:
            press("saveRun")
        record = json.loads(downloaded.value.path().read_bytes())
        assert record["fps"] > 0 and record["ms"] >= 7900
        print({k:record[k] for k in ("renderer","fps","p95","slow","width","height")})
        page.keyboard.press("Escape")
        press("browse")
        expect(select("#query")).to_be_enabled(timeout=20000)
        press("fit")
        press("import")
        def upload(obj):
            select("#file").set_input_files({"name":"check.json","mimeType":"application/json","buffer":json.dumps(obj).encode()})
        upload([{"s":0,"roadZ":1,"hitZ":1},{"s":5,"roadZ":1,"hitZ":None}])
        expect(select("#verdict")).to_contain_text("NO_SURFACE")
        upload({"type":"LineString","coordinates":[[7.148,51.256],[7.15,51.258]]})
        expect(select("h1")).to_have_text("Eigener Entwurf",timeout=30000)
        press("audit")
        expect(select("#state")).to_contain_text("Treffern")
    assert not errors, errors
    page.close()
    print(f"PASS {width} x {height}")


def check_road_gl(p, glb):
    import base64
    result = p.evaluate("""async encoded => {
        const {readRoadGLB,uploadRoad}=await import('./road-webgl.mjs')
        const road=readRoadGLB(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)).buffer)
        const canvas=document.createElement('canvas')
        canvas.width=canvas.height=33
        const gl=canvas.getContext('webgl2',{antialias:false})
        const program=gl.createProgram()
        function shader(kind,source){
            const s=gl.createShader(kind)
            gl.shaderSource(s,source)
            gl.compileShader(s)
            if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s))
            gl.attachShader(program,s)
        }
        shader(gl.VERTEX_SHADER,`#version 300 es
            layout(location=0) in vec3 position;
            layout(location=1) in vec3 normal;
            layout(location=2) in vec2 uv;
            uniform vec2 center;
            out vec2 data;
            void main(){
              data=vec2(normal.y,uv.x);
              gl_Position=vec4((position.xz-center)*vec2(.1,-.1),0.,1.);
            }`)
        shader(gl.FRAGMENT_SHADER,`#version 300 es
            precision highp float;
            in vec2 data;
            out vec4 color;
            void main(){color=vec4(data,0.,1.);}`)
        gl.linkProgram(program)
        if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
        gl.useProgram(program)
        const old=gl.createVertexArray()
        gl.bindVertexArray(old)
        gl.enable(gl.CULL_FACE)
        const deck=uploadRoad(gl,road)
        const [x,,z]=road.meta.plan.stations[1].center
        gl.uniform2f(gl.getUniformLocation(program,'center'),x/2,z/2)
        deck.draw()
        const pixel=new Uint8Array(4)
        gl.readPixels(16,16,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
        deck.dispose()
        return [road.indices.length/3,gl.getError(),gl.getParameter(gl.VERTEX_ARRAY_BINDING)===old,...pixel]
    }""", base64.b64encode(glb).decode("ascii"))
    assert result[:3] == [702, 0, True] and result[3] > 200 and 60 < result[4] < 195, result
    print("PASS WebGL 2 road GLB", result, flush=True)


def check_workshop(browser, url, width, height):
    import json
    errors = []
    phone = width <= 760
    p = browser.new_page(viewport=dict(width=width, height=height), is_mobile=phone,
                         has_touch=phone, locale="de-DE")
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("response", lambda r: errors.append((r.status, r.url)) if r.status >= 400 else None)
    el = p.locator
    p.set_default_timeout(16000)
    def click(name):
        target = el("#"+name)
        target.tap() if phone else target.click()

    def save(name):
        with p.expect_download() as downloaded:
            click(name)
        return downloaded.value.path().read_bytes()

    def upload(name, filename, data):
        el("#"+name).set_input_files(dict(name=filename, mimeType="application/octet-stream", buffer=data))

    def snap(name):
        if os.getenv("WUPPER_SHOTS"):
            p.screenshot(path=str(Path(os.environ["WUPPER_SHOTS"])/f"{name}-{width}.png"))

    p.goto(url+"atlas.html?way=717470328")
    expect(el("#build")).to_have_attribute("href", "werkstatt.html?way=717470328", timeout=35000)
    click("build")
    expect(el("#preview")).to_be_enabled(timeout=35000)
    assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
    expect(el("#issuesCount")).to_have_text("16")
    click("export")
    expect(el("#glb")).to_be_disabled()
    expect(el("#glbNote")).to_contain_text("40,9 m gefaltet")
    p.keyboard.press("Escape")
    click("seeAll")
    el("#list .issue").filter(has_text="Rechte Radspur · 0,96 m").first.click()
    expect(el("#station")).to_contain_text("41 m")
    click("preview")
    expect(el("#height")).to_contain_text("Fahrbahn", timeout=35000)
    if os.getenv("WUPPER_REQUIRE_GL"):
        expect(el("#world")).to_be_visible()
    assert el("#position").input_value() == "41"
    snap("mesh-road")
    click("studio")
    expect(el("#station")).to_contain_text("41 m", timeout=35000)
    click("compare")
    click("example")
    expect(el("#delta")).to_contain_text("1 neu")
    diff = json.loads(save("saveDiff"))
    assert diff["simulation"] and diff["added"][0]["lane"] == "right"
    el("#changes button").first.click()
    expect(el("#compareDialog")).not_to_be_visible()
    click("editTab")
    el("#width").press("Home")
    el("#width").press("ArrowRight")
    el("#width").press("ArrowRight")
    expect(el("#issuesCount")).to_have_text("6")
    expect(el("#effect")).to_contain_text("Spurfehler")
    click("showOld")
    expect(el("#showOld")).to_have_attribute("aria-pressed", "true")
    click("undo")
    expect(el("#width")).to_have_value("3.5")
    click("redo")
    expect(el("#width")).to_have_value("4")
    click("new")
    click("snap")
    canvas = el("#surface")
    box = canvas.bounding_box()
    for x, y in [(.22,.41),(.49,.53),(.71,.34)]:
        pos = {"x": box["width"]*x, "y": box["height"]*y}
        canvas.tap(position=pos) if phone else canvas.click(position=pos)
    expect(el("#pointTitle")).to_have_text("Punkt 3 / 3")
    el("#lift").fill("1.5")
    el("#lift").press("Tab")
    el("#name").fill("Kurventest")
    el("#name").press("Tab")
    click("export")
    line = save("geojson")
    mesh = save("mesh")
    glb = save("glb")
    assert glb[:4] == b"glTF" and int.from_bytes(glb[8:12],"little") == len(glb)
    doc = json.loads(glb[20:20+int.from_bytes(glb[12:16],"little")])
    plan = json.loads(save("plan"))
    assert doc["nodes"][0]["extras"]["wuppermap"]["plan"]["stations"] == plan["stations"]
    report = save("report")
    assert json.loads(line)["properties"]["wuppermap"]["offsets"] == [0,0,1.5]
    assert len(plan["stations"])*2 == mesh.count(b"\nv ")
    assert json.loads(report)["plan"]["stations"] == plan["stations"]
    p.keyboard.press("Escape")
    click("compare")
    el("#objArea summary").click()
    upload("objFile", "road.obj", mesh)
    expect(el("#delta")).to_contain_text("0 neu")
    obj = save("saveRun")
    assert json.loads(obj)["source"] == "obj"
    upload("oldRun", "a.json", report)
    upload("newRun", "b.json", obj)
    click("diff")
    expect(el("#delta")).to_contain_text("0 neu")
    p.keyboard.press("Escape")
    click("new")
    upload("file", "road.geojson", line)
    expect(el("#name")).to_have_value("Kurventest")
    click("export")
    assert json.loads(save("report")) == json.loads(report)
    p.keyboard.press("Escape")
    p.reload()
    expect(el("#name")).to_have_value("Kurventest", timeout=35000)
    snap("custom")
    p.goto(url+"atlas.html?review=1")
    expect(el("#stats")).to_be_visible(timeout=35000)
    expect(el("#review a")).to_have_count(5)
    snap("review")
    click("foldTitle")
    el("#foldSearch").fill("Bremkamp")
    expect(el("#foldList a").first).to_contain_text("Bremkamp")
    el("#review a").first.click()
    expect(el("#findings button").first).to_contain_text("Rechte Radspur · 0,96 m", timeout=35000)
    snap("triage")
    click("editTab")
    click("restore")
    expect(el("#issuesCount")).to_have_text("16")
    if os.getenv("WUPPER_REQUIRE_GL") and width == 412:
        p.goto(url+"werkstatt.html?way=241095951")
        expect(el("#export")).to_be_enabled(timeout=35000)
        click("export")
        snap("game-export")
        check_road_gl(p,save("glb"))
    assert not errors, errors
    p.close()
    print(f"PASS workshop {width} x {height}", flush=True)


def check_drive(browser, url, width, height):
    import json
    errors = []
    phone = width <= 760
    p = browser.new_page(viewport=dict(width=width, height=height), is_mobile=phone,
                         has_touch=phone, locale="de-DE")
    p.set_default_timeout(22000)
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("requestfailed", lambda r: print("drive request", r.url, r.failure, flush=True))
    p.on("console", lambda m: print(m.text[:240], flush=True) if m.type == "error" else None)
    p.on("response", lambda r: errors.append((r.status, r.url)) if r.status >= 400 else None)
    el = p.locator
    def click(name):
        target = el("#"+name)
        target.tap() if phone else target.click()

    def snap(name):
        if os.getenv("WUPPER_SHOTS"):
            p.screenshot(path=str(Path(os.environ["WUPPER_SHOTS"])/f"{name}-{width}.png"))

    def open_drive(search=""):
        p.goto(url+"fahren.html"+search)
        expect(el("#loading")).to_be_hidden(timeout=30000)
        if os.getenv("WUPPER_REQUIRE_GL"):
            expect(el("#world")).to_be_visible()
        if os.getenv("WUPPER_FLAT"):
            expect(el("#world")).not_to_be_visible()

    def save():
        with p.expect_download() as downloaded:
            click("save")
        return downloaded.value.path().read_bytes()

    open_drive()
    snap("drive")
    if os.getenv("WUPPER_REQUIRE_GL"):
        click("camera")
        expect(el("#camera")).to_have_attribute("aria-pressed", "true")
        click("camera")
    click("sound")
    expect(el("#sound")).to_have_attribute("aria-pressed", "true")
    if phone:
        session = p.context.new_cdp_session(p)
        def touch(action, *keys):
            points=[]
            for i,key in enumerate(keys):
                b=el("#"+key).bounding_box()
                points.append({"x":b["x"]+b["width"]/2,"y":b["y"]+b["height"]/2,"id":i+1})
            session.send("Input.dispatchTouchEvent",dict(type=action,touchPoints=points))
        touch("touchStart","gas")
        p.wait_for_function('document.querySelector("#number").textContent*1 > 16')
        touch("touchStart","gas","right")
        p.wait_for_timeout(680)
        touch("touchEnd")
        click("flag")
    else:
        p.keyboard.down("w")
        p.wait_for_function('document.querySelector("#number").textContent*1 > 16')
        p.keyboard.down("d")
        p.wait_for_timeout(680)
        p.keyboard.up("w")
        p.keyboard.up("d")
        p.keyboard.press("m")
    p.wait_for_timeout(190)
    click("menu")
    expect(el("#panel")).to_be_visible()
    run=json.loads(save())
    assert any(e["code"]=="MARK" for e in run["events"])
    assert max(a[3] for a in run["samples"])>.1
    assert not run["automatic"]
    click("watch")
    click("replayPlay")
    p.wait_for_function('document.querySelector("#seek").valueAsNumber > 0.1')
    click("back")
    click("resume")
    click("menu")
    click("restart")
    expect(el("#intro")).to_be_visible()
    open_drive("?gap=1&sky=rain&review=1")
    expect(el("#replayNote")).to_contain_text("Bodenkontakt")
    snap("missing")
    click("back")
    data=save()
    report=json.loads(data)
    assert report["finished"] and report["automatic"]
    assert report["events"][0]["wheels"]==["VR","HR"]
    click("restart")
    click("menu")
    def load(content):
        el("#recording").set_input_files(dict(name="drive.json",mimeType="application/json",buffer=content))
    load(b'{}')
    expect(el("#fileStatus")).to_be_visible()
    load(data)
    expect(el("#replayNote")).to_contain_text("Bodenkontakt")
    click("edit")
    expect(el("#name")).to_have_value("Westkotter Straße",timeout=35000)
    expect(el("#station")).to_contain_text("m")
    p.goto(url+"werkstatt.html?way=717470328&at=40.89708&segment=1&lab=1")
    expect(el("#options button")).to_have_count(6,timeout=35000)
    el("#options button").filter(has_text="Breite 4 m").click()
    expect(el("#labText")).to_contain_text("0 Spurfehler")
    snap("variants")
    click("applyVariant")
    expect(el("#issuesCount")).to_have_text("6")
    click("drive")
    expect(el("#intro")).to_be_visible(timeout=35000)
    click("menu")
    click("instant")
    expect(el("#replay")).to_be_visible()
    click("back")
    trial=json.loads(save())
    assert trial["width"]==4 and trial["finished"] and 0<trial["faultSeconds"]<1
    p.goto(url+"atlas.html")
    expect(el("#query")).to_be_enabled(timeout=35000)
    el('[data-layer="bend"]').click()
    expect(el("#spots .bend").first).to_be_visible()
    el('[data-layer="none"]').click()
    expect(el("#spots button")).to_have_count(0)
    el('[data-layer="height"]').click()
    el("#spots button").filter(has_text="!").first.click()
    expect(el("#build")).to_contain_text("Kurvenlabor")
    assert not errors,errors
    p.close()
    print(f"PASS drive {width} x {height}",flush=True)


def check_review(browser,url,width,height):
    import io, json, zipfile
    p=browser.new_page(viewport=dict(width=width,height=height),locale="de-DE",
                       is_mobile=width<760,has_touch=width<760)
    errors=[]
    p.on("pageerror",lambda e: errors.append(str(e)))
    p.on("response", lambda r: errors.append((r.status, r.url)) if r.status >= 400 else None)
    el=p.locator
    p.set_default_timeout(22000)

    def click(name):
        el("#"+name).click()

    def shot(name):
        if os.getenv("WUPPER_SHOTS"):
            p.screenshot(path=str(Path(os.environ["WUPPER_SHOTS"])/f"{name}-{width}.png"))

    def bundle(count):
        with p.expect_download() as downloaded:
            click("save")
        with zipfile.ZipFile(io.BytesIO(downloaded.value.path().read_bytes())) as z:
            assert not z.testzip()
            assert len([n for n in z.namelist() if n.endswith(".glb")])==count
            return json.loads(z.read("review.json"))

    p.goto(url+"pruefen.html")
    expect(el("#list")).to_be_enabled(timeout=40000)
    p.evaluate("document.fonts.ready")
    expect(el("#street")).to_have_text("Bachstraße")
    expect(el("#counter")).to_have_text("177 Messungen")
    assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
    shot("proof")
    click("sound")
    expect(el("#sound")).to_have_attribute("aria-pressed","true")
    click("play")
    expect(el("#play")).to_have_attribute("aria-pressed","true")
    click("play")
    click("in")
    click("angle")
    expect(el("#angle")).to_have_text("3D")
    click("angle")
    click("reset")
    assert bundle(0)["splitAt"] is None
    click("try")
    expect(el("#counter")).to_have_text("180 Messungen")
    expect(el("#summary")).to_contain_text("0 kritisch")
    p.evaluate("window.scrollTo(0,0)")
    shot("corrected")
    click("partB")
    entry=bundle(2)
    assert entry["pilot"]["cleanAll"] and not entry["pilot"]["seamTested"]
    assert 5.57 < entry["seam"]["rightOpen"] < 5.58
    assert len(entry["issues"])==2 and 128<entry["splitAt"]<129
    p.goto(entry["url"])
    expect(el("#partB")).to_have_attribute("aria-pressed","true",timeout=35000)
    p.evaluate("sessionStorage.setItem('line','existing-import')")
    click("run")
    expect(el("#street")).to_contain_text("Teil B",timeout=35000)
    assert p.evaluate("sessionStorage.getItem('line')") == "existing-import"
    p.goto(entry["url"])
    expect(el("#list")).to_be_enabled(timeout=35000)
    click("partA")
    click("edit")
    expect(el("#name")).to_have_value("Bachstraße · Teil A", timeout=35000)
    assert p.evaluate("sessionStorage.getItem('line')") == "existing-import"
    click("preview")
    expect(el("h1").first).to_contain_text("Teil A", timeout=30000)
    p.goto(entry["url"])
    expect(el("#list")).to_be_enabled(timeout=35000)
    click("list")
    expect(el("#qCount")).to_contain_text("169")
    shot("city-review")
    click("qNext")
    expect(el("#qPage")).to_contain_text("2 /")
    el('#queue button[data-filter="proposal"]').click()
    expect(el("#qCount")).to_contain_text("74 Treffer")
    el('#queue button[data-filter="refs"]').click()
    el("#qSearch").fill("Westkotter")
    el('#qList button[data-way="241095951"]').click()
    expect(el("#street")).to_have_text("Westkotter Straße")
    assert len(bundle(1)["parts"])==1
    click("list")
    el("#qList button").first.click()
    expect(el("#verdict")).to_contain_text("blockiert")
    assert not errors,errors
    p.close()
    print("PASS review",width,flush=True)


def check_observations(p,url,width,height):
    import json, re
    el=p.locator
    def save(selector):
        with p.expect_download() as downloaded:
            el(selector).click()
        return downloaded.value.path().read_bytes()

    el('[data-tool="versions"]').click()
    expect(el('#diffLink')).to_be_visible(timeout=35000)
    expect(el('#diffOld')).to_have_text('169')
    expect(el('#diffNew')).to_have_text('95')
    expect(el('#diffLink')).to_have_attribute('href',re.compile('way=477145551.*ref=1.*split=1'))
    assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
    result=json.loads(save('#diffSave'))
    assert result['gate']=='scenario' and result['counts']['repaired']==dict(ways=74,references=1)
    el('#diffSwap').click()
    expect(el('#diffNew')).to_have_text('169')
    assert json.loads(save('#diffSave'))['counts']['regressions']==dict(ways=74,references=1)
    el('#diffFiles summary').click()
    release=p.request.get(url+'city/release.json.gz').body()
    for selector in ('#chooseA','#chooseB'):
        el(selector).set_input_files(dict(name="release.json.gz",mimeType="application/gzip",buffer=release))
    el('#diffLoad').click()
    expect(el('#diffTitle')).to_have_text('Dateivergleich')
    result=json.loads(save('#diffSave'))
    assert result['gate']=='pass' and not any(result['groups'].values())
    el('#diffReset').click()
    expect(el('#diffNew')).to_have_text('95')
    el('#diffSearch').fill("216180568")
    el('#diffList button').first.click()
    assert "way=216180568" in el('#diffLink').get_attribute('href')
    el('[data-tool="frames"]').click()
    el('#frameCompare').click()
    el('#frameSingle').click()
    if os.getenv('WUPPER_FLAT'):
        expect(el('#frameText')).to_contain_text('WebGL fehlt')
        expect(el('#frameJSON')).to_be_disabled()
        return
    if not os.getenv('WUPPER_REQUIRE_GL'):
        p.wait_for_function("!document.querySelector('#frameJSON').disabled || document.querySelector('#frameText').textContent.includes('WebGL fehlt')",timeout=50000)
        if el('#frameJSON').is_disabled():
            return
    expect(el('#frameJSON')).to_be_enabled(timeout=50000)
    expect(el('#frameSingle')).to_be_enabled(timeout=50000)
    result=json.loads(save('#frameJSON'))
    assert result['schema']=='wuppermap/frames/1'
    assert {s['mode'] for s in result['samples']}=={'standard','eco'}
    for s in result['samples']:
        assert s['triangles']>0 and s['p95Ms']>0 and s['fps']>0
        assert s['intervalsMs'] and sum(s['intervalsMs'])>=1599
    assert len(save('#frameCSV').splitlines())==3
    assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
    el('#frameAll').click()
    el('#frameStop').click()
    expect(el('#frameText')).to_contain_text('Abgebrochen')
    expect(el('#frameJSON')).to_be_enabled()
    assert len(json.loads(save('#frameJSON'))['samples'])==2


def check_repairs(browser,url,width,height):
    import json
    from zipfile import ZipFile
    from urllib.parse import parse_qs, urlsplit
    p=browser.new_page(viewport=dict(width=width,height=height),locale="de-DE",
                       is_mobile=width<760,has_touch=width<760)
    errors=[]
    p.on("pageerror",lambda e: errors.append(str(e)))
    p.on("response",lambda r: errors.append((r.status,r.url)) if r.status>=400 else None)
    el=p.locator
    try:
        p.goto(url+"reparatur.html?way=35111852")
        expect(el("#street")).to_have_text("Hipkendahl", timeout=25000)
        expect(el("#verdict")).to_have_text("Vorschlag")
        expect(el("#score")).to_have_text("0 → 12 / 12")
        expect(el("#matrix button")).to_have_count(12)
        expect(el("#fixed")).to_have_text("6")
        expect(el("#pack")).to_be_enabled()
        expect(el("#apply")).to_be_enabled()
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
        p.evaluate("document.fonts.ready")
        if os.getenv("WUPPER_SHOTS"):
            p.screenshot(path=str(Path(os.environ["WUPPER_SHOTS"])/f"repair-{width}.png"))
        for mode in ("before","after","both"):
            switch=el("[data-mode="+mode+"]")
            switch.click()
            expect(switch).to_have_attribute("aria-pressed","true")
        for action in ("fit","in","out","focus"):
            el("[data-rm="+action+"]").click()
        el("#matrix button").last.click()
        expect(el("#details")).to_contain_text("Rück · nass · 70")
        el("#toJoin").click()
        el("#neighbour").select_option("723123385")
        el("#compareJoin").click()
        expect(el("#joinStatus")).to_contain_text("Fahrbahnränder")
        expect(el("#joinResults")).to_be_hidden()
        el("#variant").select_option("cut")
        expect(el("#join")).to_be_hidden()
        expect(el("#why")).to_contain_text("Netzknoten")
        expect(el("#shift")).to_have_text("8,11 m")
        expect(el("#pack")).to_be_disabled()
        expect(el("#apply")).to_be_disabled()
        assert parse_qs(urlsplit(p.url).query)["v"]==["cut"]
        el("#next").click()
        expect(el("#street")).not_to_have_text("Hipkendahl")
        el("#prev").click()
        expect(el("#street")).to_have_text("Hipkendahl")
        el("#all").click()
        expect(el("#results button")).to_have_count(169)
        el("[data-filter=review]").click()
        el("#results button").first.click()
        expect(el("#pack")).to_be_disabled()
        el("#all").click()
        el("[data-filter=ready]").click()
        el("#query").fill("Hipkendahl")
        expect(el("#results button")).to_have_count(1)
        if width==412:
            el("#rerun").click()
            expect(el("#progress")).to_contain_text("Bestätigt",timeout=120000)
        el("#results button").first.click()
        expect(el("#pack")).to_be_enabled()
        with p.expect_download() as job:
            el("#export").click()
        review=json.loads(job.value.path().read_bytes())
        assert review["modelOnly"] and review["way"]==35111852
        with p.expect_download() as job:
            el("#pack").click()
        with ZipFile(job.value.path()) as z:
            assert z.testzip() is None and len(z.namelist())==6
            assert json.loads(z.read("review.json"))==review
            assert z.read("candidate.glb").startswith(b"glTF")
            line=json.loads(z.read("candidate.geojson"))
            assert json.loads(z.read("original.geojson"))!=line
        p.evaluate("sessionStorage.setItem('line','preserve')")
        el("#apply").click()
        p.wait_for_url("**/werkstatt.html?**")
        expect(el("#drive")).to_be_enabled(timeout=18000)
        key=parse_qs(urlsplit(p.url).query)["piece"][0]
        assert p.evaluate("sessionStorage.getItem('line')")=="preserve"
        assert p.evaluate("k=>JSON.parse(sessionStorage.getItem(k))","line/"+key)==line
        p.goto(url+"reparatur.html?way=500728235")
        expect(el("#street")).to_have_text("Obere Rutenbeck",timeout=18000)
        expect(el("#score")).to_have_text("6 → 12 / 12")
        expect(el("#variant")).to_have_value("anchor")
        expect(el("#compareStep")).to_be_hidden()
        expect(el("#pack")).to_be_enabled()
        p.goto(url+"reparatur.html?way=92881194&v=reduce")
        expect(el("#street")).to_have_text("OSM 92881194",timeout=18000)
        expect(el("#score")).to_have_text("12 → 12 / 12")
        expect(el("#faults")).to_have_text("1 → 0")
        expect(el("#pack")).to_be_enabled()
        el("#toJoin").click()
        expect(el("#neighbour")).to_be_focused()
        el("#neighbour").select_option("220840431")
        el("#compareJoin").click()
        expect(el("#joinStatus")).to_contain_text("194,16 m")
        expect(el("#joinEvent")).to_contain_text("12 von 12 Fahrten mit Kontaktverlust")
        expect(el("#joinEvent")).to_contain_text("151,49 m")
        expect(el("#joinEvent")).to_contain_text("Vorderrad links")
        expect(el("#planKey")).to_contain_text("Kreis")
        original_plan=el("#joinPlan").evaluate("c=>c.toDataURL()")
        el("#oneStrip").click()
        expect(el("#oneStrip")).to_have_attribute("aria-pressed","true")
        assert original_plan!=el("#joinPlan").evaluate("c=>c.toDataURL()")
        el("#twoStrips").click()
        assert original_plan==el("#joinPlan").evaluate("c=>c.toDataURL()")
        expect(el("#joinIssues")).to_contain_text("Gebäude")
        expect(el("#joinCounts td")).to_have_text(["0","0","12","3","9","0"])
        expect(el("#pack")).to_be_enabled()
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if os.getenv("WUPPER_SHOTS"):
            el("#join").screenshot(path=str(Path(os.environ["WUPPER_SHOTS"])/f"join-{width}.png"))
        with p.expect_download() as job:
            el("#joinReport").click()
        joined=json.loads(job.value.path().read_bytes())
        assert joined["modelOnly"] and joined["next"]["way"]==220840431
        assert len(joined["separate"])==len(joined["continuous"])==12
        assert all("MISS" in r["codes"] for r in joined["separate"])
        assert parse_qs(urlsplit(p.url).query)["next"]==["220840431"]
        p.reload()
        expect(el("#joinEvent")).to_contain_text("151,49 m",timeout=18000)
        el("#neighbour").select_option("37795914")
        expect(el("#joinResults")).to_be_hidden()
        assert "next" not in parse_qs(urlsplit(p.url).query)
        el("#compareJoin").click()
        expect(el("#joinStatus")).to_contain_text("463,28 m")
        p.goto(url+"reparatur.html?way=154906377&v=anchor")
        expect(el("#street")).to_have_text("Laaken",timeout=18000)
        expect(el("#score")).to_have_text("6 → 9 / 12")
        expect(el("#toJoin")).to_be_hidden()
        expect(el("#details")).to_contain_text("28,66 m")
        expect(el("#pack")).to_be_disabled()
        expect(el("#apply")).to_be_disabled()
        p.goto(url+"reparatur.html?way=139513886")
        expect(el("#street")).to_have_text("Uellendahl",timeout=18000)
        expect(el("#score")).to_have_text("0 → 12 / 12")
        expect(el("#compareStep")).to_contain_text("11/12")
        el("#compareStep").click()
        expect(el("#pack")).to_be_disabled()
        expect(el("#score")).to_have_text("0 → 11 / 12")
        expect(el("#details")).to_contain_text("91,23 m")
        el("#compareStep").click()
        expect(el("#pack")).to_be_enabled()
        expect(el("#score")).to_have_text("0 → 12 / 12")
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not errors,errors
        print("repairs",width,"ok",flush=True)
    finally:
        p.close()


def check_radcheck(browser,url,width,height):
    from urllib.parse import parse_qs, urlsplit
    phone=width<760
    p=browser.new_page(viewport=dict(width=width,height=height),locale="de-DE",
                       is_mobile=phone,has_touch=phone)
    errors=[]
    p.on("pageerror",lambda e: errors.append(str(e)))
    p.on("response",lambda r: errors.append((r.status,r.url)) if r.status>=400 else None)
    el=p.locator

    def press(selector):
        button=el(selector)
        button.tap() if phone else button.click()

    def check_frame(side,tick,distance,kind):
        expect(el("#"+side)).to_have_attribute("aria-pressed","true")
        expect(el("#seek")).to_have_value(str(tick))
        expect(el("#distance")).to_have_text(distance)
        expect(el("#"+side+" small")).to_have_text(distance)
        expect(el("#wheels")).to_be_visible()
        expect(el("#tyres button")).to_have_count(4)
        expect(el("#tyres button[aria-pressed=true]")).to_have_count(1)
        right=el("#tyres button").nth(1)
        expect(right).to_have_attribute("aria-pressed","true")
        expect(right).to_have_attribute("data-kind",kind)
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")

    try:
        p.goto(url+"radcheck.html?way=35111852")
        expect(el("#option")).to_have_value("opening",timeout=25000)
        expect(el("#details")).to_be_visible()
        if os.getenv("WUPPER_REQUIRE_GL"):
            expect(el("#world")).to_be_visible()
        if os.getenv("WUPPER_FLAT"):
            expect(el("#view")).to_be_disabled()
            expect(el("#wheels")).to_be_visible()
        # Play through from the start. Fast playback must not skip the first
        # bad tick or include the other wheel that loses contact later.
        el("#rate").select_option("16")
        p.wait_for_function("() => {const t=document.querySelector('#seek').valueAsNumber; return t>0 && t<1107}")
        expect(el("#diagnosis")).to_have_attribute("data-kind","bad",timeout=20000)
        expect(el("#tyres button[data-kind=bad]")).to_have_count(1)
        check_frame("before",1107,"456,96 m","bad")
        def camera():
            return el("#wheels").evaluate("c=>[c.width,c.height,c.offsetTop,c.offsetLeft]")
        original_camera=camera()
        if os.getenv("WUPPER_SHOTS"):
            p.screenshot(path=str(Path(os.environ["WUPPER_SHOTS"])/f"radcheck-{width}.png"))
        press("#after")
        check_frame("after",1108,"457,04 m","ok")
        assert camera()==original_camera
        expect(el("#tyres button[data-kind=ok]")).to_have_count(4)
        expect(el("#fault")).to_have_text("Zum Ziel")
        # A clean drive still pauses at the matched sample after replay.
        press("#replay")
        expect(el("#rate")).to_have_value("1")
        expect(el("#rate")).to_be_disabled()
        expect(el("#rate")).to_be_enabled(timeout=12000)
        expect(el("#rate")).to_have_value("16")
        check_frame("after",1108,"457,04 m","ok")
        press("#before")
        check_frame("before",1107,"456,96 m","bad")
        press("#replay")
        expect(el("#rate")).to_be_disabled()
        expect(el("#rate")).to_be_enabled(timeout=12000)
        check_frame("before",1107,"456,96 m","bad")
        # Also keep a manually chosen wheel in focus across the switch.
        press("#tyres button:nth-child(3)")
        press("#after")
        expect(el("#tyres button").nth(2)).to_have_attribute("aria-pressed","true")
        el("#limit").select_option("50")
        expect(el("#diagnosis")).to_have_attribute("data-kind","bad",timeout=20000)
        check_frame("before",748,"457,10 m","bad")
        assert parse_qs(urlsplit(p.url).query)["limit"]==["50"]

        # Pick an exact section by name. With no repair available, only
        # explicitly labelled width experiments should remain selectable.
        el("#query").fill("1")
        expect(el("#results button:visible")).to_have_count(41)
        press("#results button:last-child")
        expect(el("#results button:visible")).to_have_count(81)
        el("#query").fill("Westkotter Str.")
        result=el("#results button").filter(has_text="241095951")
        result.tap() if phone else result.click()
        expect(el("#section")).to_contain_text("241095951",timeout=15000)
        expect(el("#results")).to_be_hidden()
        expect(el("#details")).to_be_hidden()
        expect(el("#option option:not([value^=width])")).to_have_count(0)
        p.wait_for_function("() => document.querySelector('#seek').valueAsNumber>0")
        el("#option").select_option("width8")
        expect(el("#after")).to_have_attribute("aria-pressed","true")
        expect(el("#note")).to_contain_text("Breitenversuch ohne Empfehlung")
        original=el("#seek").input_value()
        press("#before")
        press("#after")
        expect(el("#after")).to_have_attribute("aria-pressed","true")
        expect(el("#wheels")).to_be_visible()
        expect(el("#seek")).to_have_value(original)
        expect(el("#details")).to_be_hidden()
        q=parse_qs(urlsplit(p.url).query)
        assert q["way"]==["241095951"] and q["v"]==["width8"],q
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not errors,errors
        print("radcheck",width,"ok",flush=True)
    finally:
        p.close()


def check_digest(browser,url,width,height):
    import json
    from urllib.parse import parse_qs, urlsplit

    phone=width<760
    p=browser.new_page(viewport=dict(width=width,height=height),locale="de-DE",
                       is_mobile=phone,has_touch=phone)
    errors=[]
    p.on("pageerror",lambda e: errors.append(str(e)))
    p.on("response",lambda r: errors.append((r.status,r.url)) if r.status>=400 else None)

    # Keep this page independent of the full map, including optional background fetches.
    def reject_map(route):
        errors.append(("Unexpected city data request",route.request.url))
        route.abort()

    p.route("**/city/**",reject_map)
    el=p.locator
    try:
        p.goto(url+"bericht.html",wait_until="networkidle")
        expect(el("#fixLink")).to_have_attribute("href","reparatur.html")
        expect(el("#fixLink")).to_contain_text("Reparaturvorschläge")
        for selector,value in [("#cityFail","169"),("#batchFail","7"),("#openJoins","75")]:
            expect(el(selector)).to_have_text(value)
        replay=parse_qs(urlsplit(el("#replay").get_attribute("href")).query)
        assert replay.get("way")==["477145551"] and replay.get("s")==["130.3534"],replay
        links=el("#failList a")
        expect(links).to_have_count(7)
        for link in links.all():
            query=parse_qs(urlsplit(link.get_attribute("href")).query)
            assert query.get("segment")==["1"] and query.get("way"),query
        p.evaluate("document.fonts.ready")
        dims=p.evaluate("[document.documentElement.scrollWidth,innerWidth]")
        assert dims[0]<=dims[1]<=width+1,("bericht",dims,width)
        with p.expect_download() as downloaded:
            button=el("#downloadBrief")
            button.tap() if phone else button.click()
        brief=json.loads(downloaded.value.path().read_bytes())
        assert brief["schema"]=="wuppermap/pulse/1"
        assert not errors,errors
    finally:
        p.close()
    print(f"PASS digest {width} x {height}",flush=True)


def check_lab(browser,url,width,height):
    import json
    phone=width<760
    p=browser.new_page(viewport=dict(width=width,height=height),locale="de-DE",
                       is_mobile=phone,has_touch=phone,reduced_motion="no-preference")
    p.set_default_timeout(22000)
    errors=[]
    p.on("pageerror",lambda e: errors.append(str(e)))
    p.on("response", lambda r: errors.append((r.status,r.url)) if r.status>=400 else None)
    el=p.locator

    def click(selector):
        target=el(selector)
        target.tap() if phone else target.click()

    def download(selector):
        with p.expect_download() as downloaded:
            click(selector)
        return downloaded.value.path().read_bytes()

    def layout(label):
        p.evaluate("document.fonts.ready")
        dims=p.evaluate("[document.documentElement.scrollWidth,innerWidth]")
        assert dims[0]<=dims[1]<=width+1,(label,dims,width)
        if os.getenv("WUPPER_SHOTS"):
            p.screenshot(path=str(Path(os.environ["WUPPER_SHOTS"])/f"lab-{label}-{width}.png"))

    p.goto(url+"labor.html?tool=junction&node=3905")
    expect(el("#jCanvas")).to_be_visible(timeout=40000)
    expect(el("#jTitle")).to_contain_text("Westkotter")
    expect(el("#jSite")).to_have_value("3905")
    layout("junction")
    expect(el("#labSound")).to_have_attribute("aria-pressed","false")
    click("#labSound")
    expect(el("#labSound")).to_have_attribute("aria-pressed","true")
    el("#jSpeed").select_option("4")
    served=int(el("#jServed").inner_text())
    p.wait_for_function("n=>Number(document.querySelector('#jServed').textContent)>n",arg=served)
    click("#jToggle")
    expect(el("#jToggle")).to_have_text("Start")
    click('[data-inlet="1"]')
    click('[data-turn="0"]')
    expect(el('[data-turn="0"]')).to_have_attribute("aria-pressed","false")
    el("#jGreen").press("ArrowRight")
    plan=download("#jExport")
    data=json.loads(plan)
    assert data["node"]==3905 and data["green"][1]==17 and not data["turns"][1][0]
    click("#jReset")
    expect(el("#jGreen")).to_have_value("16")
    el("#jImport").set_input_files(dict(name="signal.json",mimeType="application/json",buffer=plan))
    expect(el("#toast")).to_contain_text("Signalplan importiert")
    click('[data-inlet="1"]')
    expect(el("#jGreen")).to_have_value("17")
    expect(el('[data-turn="0"]')).to_have_attribute("aria-pressed","false")
    el("#jSearch").fill("73311")
    el("#jSite").select_option("73311")
    expect(el("#jArms button")).to_have_count(4)
    el("#jSite").select_option("3905")
    assert json.loads(download("#jExport"))==data
    click("#labSound")
    expect(el("#labSound")).to_have_attribute("aria-pressed","false")

    # A local Markdown draft must work entirely offline. Do not open the public form.
    p.context.set_offline(True)
    try:
        click("#community")
        expect(el("#reportIssue")).to_be_visible()
        el("#issueType").select_option(index=2)
        el("#issueText").fill("Ampelphase am Modellknoten lokal testen.")
        layout("issue")
        issue=download("#issueSave").decode("utf-8")
        assert "Ampelphase am Modellknoten" in issue and "node=3905" in issue
        assert "tool=junction" in issue and "127.0.0.1" not in issue
        assert len(p.context.pages)==1
        click("#reportIssue .dismiss")
        expect(el("#reportIssue")).not_to_be_visible()
    finally:
        p.context.set_offline(False)

    click('[data-tool="deck"]')
    el("#deck-kind").select_option("tunnel")
    expect(el("#deck-way")).to_have_value("38992599")
    expect(el("#deck-title")).to_contain_text("Kohlenstraße")
    expect(el("#deck-status")).to_contain_text("unter Ziel")
    click("#deck-apply")
    expect(el("#deck-status")).to_contain_text("Ziel an allen Querungen erreicht")
    assert float(el("#deck-lift").input_value())<0
    click("#deck-view")
    expect(el("#deck-view")).to_have_text("3D-Ansicht")
    click("#deck-scan")
    expect(el("#deck-check")).to_contain_text("0 Höhenkonflikte")
    layout("tunnel")
    glb=download("#deck-glb")
    assert glb[:4]==b"glTF" and int.from_bytes(glb[8:12],"little")==len(glb)
    doc=json.loads(glb[20:20+int.from_bytes(glb[12:16],"little")])
    structure=doc["nodes"][0]["extras"]["wuppermap"]["plan"]["structure"]
    assert structure["id"]==38992599 and structure["kind"]=="tunnel"
    assert structure["settings"]["shift"]==float(el("#deck-lift").input_value())
    assert structure["crossings"] and all(c["available"]>=structure["settings"]["target"]
                                          for c in structure["crossings"])

    click('[data-tool="pilot"]')
    el("#pilot-road").select_option("477145551")
    expect(el("#pilot-title")).to_contain_text("Bachstraße")
    expect(el("#pilot-result")).to_contain_text("Abgebrochen")
    original=json.loads(download("#pilot-save"))
    assert original["status"]=="fail" and not original["finished"]
    assert any(e["code"]=="MISS" for e in original["events"])
    el("#pilot-variant").select_option("2")
    expect(el("#pilot-result")).to_contain_text("Ohne Befund")
    click("#pilot-run")
    p.wait_for_function("document.querySelector('#pilot-time').valueAsNumber>0")
    click("#pilot-run")
    layout("pilot")
    variant=json.loads(download("#pilot-save"))
    assert variant["schema"]=="wuppermap/pilot/1" and variant["way"]==477145551
    assert variant["part"]==2 and variant["status"]=="pass" and variant["finished"]
    assert 0<variant["metres"]<original["metres"] and variant["checks"]>0
    if not os.getenv("WUPPER_LAB_BASE_ONLY"):
        check_observations(p,url,width,height)
    assert not errors,errors
    p.close()
    print(f"PASS lab {width} x {height}",flush=True)
    check_digest(browser,url,width,height)


def main():
    with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
        import shutil
        shutil.copytree(Path(__file__).with_name("city"), Path(folder)/"city")
        for name in ("index.html", "atlas.html", "atlas.mjs","sky.mjs","drive.mjs","audio.mjs","cinema.css","import.mjs","atlas.css","network.mjs", "style.css", "icon.svg", "map.mjs", "route.mjs", "data.json", "westkotter.xyz",
                     "werkstatt.html","werkstatt.mjs","werkstatt.css","editor-map.mjs","draft.mjs","tracks.mjs","mesh.mjs","road-glb.mjs","road-webgl.mjs",
                     "fahren.html","fahren.css","fahren.mjs","motorsport.mjs","auto-coupe.mjs","trial.mjs","trial-view.mjs","lab.mjs","variants.mjs",
                     "freifahrt-licht.mjs","freifahrt-spiegel.mjs","freifahrt-viertel.mjs",
                     "identity.css","archivo.woff2","ibm-plex-mono.woff2","pruefen.html","pruefen.css","pruefen.mjs","community.mjs",
                     "labor.html","labor.css","labor.mjs","pilot.mjs","pilot-view.mjs","pilot.css","pilot.json",
                     "junction.mjs","junction-view.mjs","junction.css","deck.mjs","deck-view.mjs","deck.css","observe.css",
                     "observe.mjs","observations.mjs","frames.mjs","frames.css","pulse.json","seam.mjs",
                     "bericht.html","bericht.css","bericht.mjs",
                     "radcheck.html","radcheck.css","radcheck.mjs","radlauf.mjs","radstrecken.mjs","radkamera.mjs","radbild.mjs",
                     "reparatur.html","reparatur.css","reparatur.mjs","repair-core.mjs","repairs.json","connection.mjs",
                     "repair-map.mjs","repair-map.css","repair-worker.mjs","guard.mjs","fixes.mjs","refine.mjs",
                     "diorama.mjs","queue.mjs","queue.css","release-core.mjs","handoff.mjs",
                     "relief.json", "scene.mjs", "buildings.mjs", "surface.mjs", "road-check.mjs", "probe.mjs"):
            (Path(folder) / name).write_bytes(Path(__file__).with_name(name).read_bytes())
        handler = functools.partial(Handler, directory=folder)
        class LocalServer(ThreadingHTTPServer):
            request_queue_size = 64
        with LocalServer(("127.0.0.1", 0), handler) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            browser = pw.chromium.launch(executable_path=os.getenv("WUPPER_CHROME"),
                                         args=["--disable-webgl"] if os.getenv("WUPPER_FLAT") else [])
            try:
                for w, h in [(1440, 900), (412, 884), (320, 640), (768, 1024), (1366, 768)]:
                    if os.getenv("WUPPER_ONLY") and str(w) not in os.getenv("WUPPER_ONLY").split(","):
                        continue
                    url = f"http://127.0.0.1:{server.server_port}/"
                    if os.getenv("WUPPER_RADCHECK_ONLY"):
                        check_radcheck(browser,url,w,h)
                        continue
                    if os.getenv("WUPPER_REPAIR_ONLY"):
                        check_repairs(browser,url,w,h)
                        continue
                    if os.getenv("WUPPER_LAB_ONLY"):
                        check_lab(browser,url,w,h)
                        continue
                    if os.getenv("WUPPER_REVIEW_ONLY"):
                        check_review(browser,url,w,h)
                        continue
                    if os.getenv("WUPPER_DRIVE_ONLY"):
                        check_drive(browser, url, w, h)
                        continue
                    if not os.getenv("WUPPER_STUDIO_ONLY"):
                        check(browser, url, w, h)
                    if w in (1440, 412, 320) and not os.getenv("WUPPER_VIEW_ONLY"):
                        check_workshop(browser, url, w, h)
                        if not os.getenv("WUPPER_STUDIO_ONLY"):
                            check_review(browser,url,w,h)
                            check_drive(browser, url, w, h)
                            if w in (1440,412):
                                check_radcheck(browser,url,w,h)
                                check_repairs(browser,url,w,h)
                                check_lab(browser,url,w,h)
            finally:
                browser.close()
                server.shutdown()


if __name__ == "__main__":
    main()
