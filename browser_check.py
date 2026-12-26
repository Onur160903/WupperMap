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


def main():
    with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
        import shutil
        shutil.copytree(Path(__file__).with_name("city"), Path(folder)/"city")
        for name in ("index.html", "atlas.html", "atlas.mjs","sky.mjs","drive.mjs","audio.mjs","cinema.css","import.mjs","atlas.css","network.mjs", "style.css", "icon.svg", "map.mjs", "route.mjs", "data.json", "westkotter.xyz",
                     "werkstatt.html","werkstatt.mjs","werkstatt.css","editor-map.mjs","draft.mjs","tracks.mjs","mesh.mjs","road-glb.mjs","road-webgl.mjs",
                     "fahren.html","fahren.css","fahren.mjs","motorsport.mjs","trial.mjs","trial-view.mjs","lab.mjs","variants.mjs",
                     "identity.css","barlow.woff2","manrope.woff2","pruefen.html","pruefen.css","pruefen.mjs",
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
            finally:
                browser.close()
                server.shutdown()


if __name__ == "__main__":
    main()
