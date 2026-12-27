"""Exercise the area worker, map, JSON export and hand-off in a real browser."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import subprocess
from threading import Thread

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parent


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        path = Path(self.translate_path(self.path)).resolve()
        if (path.parent == ROOT and path.suffix in
                {".mjs", ".css", ".html", ".svg", ".woff2", ".js", ".png"}) or (
                path.parent == ROOT / "city" and path.is_file()):
            return super().do_GET()
        self.send_error(404)


def check(browser, base):
    errors = []
    page = browser.new_page(viewport={"width": 1440, "height": 900}, locale="de-DE")
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("response", lambda r: errors.append(r.url) if r.status >= 400 else None)
    loc = page.locator
    workspace = loc("#workspace")
    page.goto(base + "gebiet.html?way=35111852&n=100")
    expect(workspace).to_be_visible(timeout=30000)
    expect(loc("#rows button")).to_have_count(100)
    expect(loc("#outcome")).to_contain_text("Vorne rechts · Radkontakt fehlt bei 456,96 m")
    expect(loc("#filters b")).to_have_text(["100", "3", "7", "90"])
    print(loc("#subtitle").inner_text(), flush=True)

    for w, h in [(1440, 900), (960, 720), (800, 900), (768, 1024), (320, 640), (412, 892)]:
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_function("canvas.width === canvas.clientWidth && canvas.height > 100")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), w
        if folder := os.getenv("WUPPER_SHOTS"):
            page.screenshot(path=str(Path(folder) / f"gebiet-{w}.png"), full_page=True)

    loc("#plus").click()
    expect(loc("#minus")).to_be_enabled()
    loc("#minus").click()
    expect(loc("#minus")).to_be_disabled()
    # Select the southernmost red road actually drawn on the canvas.
    point = loc("#canvas").evaluate("""canvas => {
        const {width:w, height:h} = canvas
        const pixels = canvas.getContext('2d').getImageData(0,0,w,h).data
        for(let i=pixels.length-4; i>=0; i-=4)
            if(pixels[i]===255 && pixels[i+1]===116 && pixels[i+2]===102)
                return {x:(i/4)%w, y:Math.floor(i/4/w)}
    }""")
    assert point
    loc("#canvas").click(position=point)
    expect(loc("#name")).to_have_text("In der Gelpe")
    for key, count in (("pass", 90), ("warn", 7), ("fail", 3)):
        loc(f"[data-filter={key}]").click()
        expect(loc("#rows button")).to_have_count(count)
    loc("#rows button").last.click()
    expect(loc("#name")).to_have_text("In der Gelpe")
    expect(loc("#replay")).to_have_attribute("href", "radcheck.html?way=29601844&limit=30&weather=dry")
    assert "filter=fail&pick=29601844" in page.url
    page.reload()
    expect(workspace).to_be_visible(timeout=30000)
    expect(loc("#name")).to_have_text("In der Gelpe")
    expect(loc("#rows button")).to_have_count(3)
    with page.expect_download() as save:
        loc("#download").click()
    report = json.loads(save.value.path().read_text("utf-8"))
    expected = json.loads(subprocess.check_output(["node", "gebiet-cli.mjs"], cwd=ROOT))
    assert report == expected, "The browser worker and CLI produced different reports"

    loc("#rows button").first.click()
    loc("#replay").click()
    expect(loc("#street")).to_have_text("Hipkendahl", timeout=25000)
    loc("#fault").click()
    expect(loc("#where")).to_have_text("456,96 m")
    expect(loc("#title")).to_contain_text("Vorne rechts")
    print("Radcheck", loc("#title").inner_text(), loc("#where").inner_text(), flush=True)

    page.goto(base + "gebiet.html?way=0")
    expect(loc("#status")).to_contain_text("nicht gefunden", timeout=30000)
    loc("#query").fill("Westkotter Str.")
    loc("#query").press("Enter")
    expect(loc("#area")).to_have_text("Rund um Westkotter Straße")
    loc("#n").select_option("1km")
    loc("#weather").select_option("wet")
    loc("#limit").select_option("70")
    expect(workspace).to_be_visible(timeout=30000)
    expect(loc("#filters b")).to_have_text(["838", "25", "63", "750"])
    print(loc("#subtitle").inner_text(), flush=True)
    loc("#query").fill("OSM 35111852")
    loc("#matches button").first.click()
    loc("#n").select_option("25")
    loc("#limit").select_option("50")
    expect(workspace).to_be_visible(timeout=30000)
    expect(loc("#filters b")).to_have_text(["25", "2", "5", "18"])
    expect(loc("#outcome")).to_contain_text("456,67 m")
    expect(loc("#replay")).to_have_attribute("href", "radcheck.html?way=35111852&limit=50&weather=wet")
    page.close()
    assert not errors, errors
    print("Area checks passed")


def main():
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=ROOT)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.getenv("WUPPER_CHROME"), args=["--disable-webgl"])
            try:
                check(browser, os.getenv("WUPPER_URL", f"http://127.0.0.1:{server.server_port}/"))
            finally:
                browser.close()
                server.shutdown()


if __name__ == "__main__":
    main()
