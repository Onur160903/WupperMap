"""Exercise browser-only vehicle measurements against an independent Cannon run."""
from functools import partial
from http.server import ThreadingHTTPServer
import json
import os
from threading import Thread
from pathlib import Path

from playwright.sync_api import sync_playwright, expect
from gebiet_browser import ROOT, Handler


class TestServer(Handler):
    def do_GET(self):
        path = self.translate_path(self.path)
        if Path(path).resolve() == ROOT / "vendor" / "cannon-es" / "cannon-es.mjs":
            from http.server import SimpleHTTPRequestHandler
            return SimpleHTTPRequestHandler.do_GET(self)
        return super().do_GET()


def check(browser, base):
    errors = []
    page = browser.new_page(viewport={"width": 1440, "height": 950})
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("response", lambda r: errors.append(r.url) if r.status >= 400 else None)
    loc = page.locator
    page.goto(base + "spieltest.html?way=35111852")
    expect(loc("#score")).to_have_text("67 / 124 Treffer", timeout=25000)
    page.evaluate("document.fonts.ready")
    for scheme in ("dark", "light"):
        page.emulate_media(color_scheme=scheme)
        for width in (320, 390, 768, 810, 1024, 1440):
            page.set_viewport_size({"width": width, "height": 940})
            loc("#demo").click()
            expect(loc("#verdict")).to_contain_text("3 von 64")
            assert page.evaluate("""() => document.documentElement.scrollWidth <= innerWidth &&
                [...document.querySelectorAll('button')].every(b=>b.scrollWidth <= b.clientWidth+1)"""), width
            loc("#seek").press("End")
            expect(loc("#time")).to_have_text("250,0 ms")
            loc("#diff").click()
            if os.getenv("WUPPER_SHOTS") and width in (390, 1440):
                page.screenshot(path=os.path.join(os.environ["WUPPER_SHOTS"], f"spieltest-{scheme}-{width}.png"),
                                full_page=True)
                if width == 1440 and scheme == "light":
                    loc(".bench").screenshot(path=os.path.join(os.environ["WUPPER_SHOTS"], "spieltest.png"))
    loc("#after").click()
    expect(loc("#score")).to_have_text("99 / 124 Treffer")
    expect(loc("#verdict")).to_contain_text("Noch keine Messung")
    loc("#before").click()
    expect(loc("#verdict")).to_contain_text("3 von 64")
    data = []
    for key in ("plan", "surface"):
        with page.expect_download() as downloaded:
            loc("#" + key).click()
        data.append(json.loads(downloaded.value.path().read_bytes()))
    assert data[0]["origin"] == data[1]["origin"] and data[1]["triangles"]
    file = page.evaluate("""async ([p,s])=>{
      const {demoDrive}=await import('./spielprobe.mjs')
      return demoDrive(p,s,120)
    }""", data)
    requests = []
    page.on("request", lambda r: requests.append(r.url) if r.url != base + "icon.svg" or r.method != "GET" else None)

    def measure(content):
        loc("#file").set_input_files({"name": "fahrt.json", "mimeType": "application/json", "buffer": content})

    measure(json.dumps(file).encode())
    expect(loc("#verdict")).to_contain_text("0 von 124")
    measure(b"null")
    expect(loc("#verdict")).to_contain_text("abgelehnt")
    expect(loc("#more")).to_be_hidden()
    loc("#after").click()
    measure(json.dumps(file).encode())
    expect(loc("#verdict")).to_contain_text("stimmt nicht")
    assert not requests, requests
    loc("#start").select_option("driver")
    expect(loc("#score")).to_have_text("124 / 124 Treffer")
    loc("#query").fill("Westkotter")
    loc("#results button").first.click()
    expect(loc("#street")).to_contain_text("Westkotter")
    expect(loc("#verdict")).to_contain_text("Noch keine Messung")
    assert "35111852" not in loc("#slow").get_attribute("href")
    page.goto(base + "spieltest.html?way=35111852&weather=bad&limit=1")
    expect(loc("#score")).to_have_text("67 / 124 Treffer", timeout=25000)
    expect(loc("#weather")).to_have_value("dry")
    expect(loc("#limit")).to_have_value("30")
    page.close()
    assert not errors, errors
    print("Spieltest OK: 12 layouts, downloads, control, import, isolation, bad data, both starts, search")


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(TestServer, directory=ROOT)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=os.getenv("WUPPER_CHROME"))
                check(browser, f"http://127.0.0.1:{server.server_port}/")
                browser.close()
        finally:
            server.shutdown()
