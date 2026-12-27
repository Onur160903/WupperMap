"""Test the complete wheel-map workflow against local assets only."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright, expect
from gebiet_browser import Handler, ROOT


class CityFiles(Handler):
    def do_GET(self):
        path = Path(self.translate_path(self.path)).resolve()
        if path == ROOT / "stadtcheck-baseline.json":
            return SimpleHTTPRequestHandler.do_GET(self)
        return super().do_GET()


def check(browser, base):
    errors = []
    page = browser.new_page(viewport={"width": 1440, "height": 900}, locale="de-DE")
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("response", lambda r: errors.append(r.url) if r.status >= 400 else None)

    def local_only(route):
        if route.request.url.startswith(base):
            route.continue_()
        else:
            errors.append(route.request.url)
            route.abort()

    page.route("**/*", local_only)
    loc = page.locator
    page.goto(base + "stadtcheck.html")
    expect(loc("#ready")).to_be_visible(timeout=20000)
    expect(loc("#filters b")).to_have_text(["17.442", "340", "1.047", "16.055"])
    expect(loc("#outcome")).to_contain_text("Vorne rechts · Radkontakt fehlt bei 456,96 m")
    expect(loc("#rows button")).to_have_count(211)
    expect(loc("#rows button").first).to_contain_text("Kluser Höhe")
    expect(loc("#rows strong").first).to_have_text("11")

    for width, height in [(320, 640), (390, 844), (768, 1024), (840, 880), (1440, 900)]:
        page.set_viewport_size({"width": width, "height": height})
        page.wait_for_function("canvas.width === canvas.clientWidth && canvas.height === canvas.clientHeight")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
        for scheme in ("light", "dark"):
            page.emulate_media(color_scheme=scheme, reduced_motion="reduce")
            if folder := os.getenv("WUPPER_SHOTS"):
                page.screenshot(path=str(Path(folder) / f"stadtcheck-{width}-{scheme}.png"))

    # Select a real red marker far from the original pick and from controls.
    point = loc("#canvas").evaluate("""canvas => {
        const {width:w, height:h} = canvas
        const pixels = canvas.getContext('2d').getImageData(0,0,w,h).data
        for (let y=h-48;y>0;y--) for (let x=96;x<w-96;x++){
            const i=(y*w+x)*4
            if (pixels[i]===255 && pixels[i+1]===117 && pixels[i+2]===103)
                return {x,y}
        }
    }""")
    assert point
    loc("#canvas").click(position=point)
    expect(loc("#name")).not_to_have_text("Hipkendahl")
    expect(loc("#streetId")).to_contain_text("Fehler")
    print("Map pick", loc("#name").inner_text(), loc("#outcome").inner_text())
    loc("#plus").click()
    expect(loc("#minus")).to_be_enabled()
    loc("#minus").click()
    expect(loc("#minus")).to_be_disabled()
    for key, count in (("pass", 209), ("warn", 155), ("fail", 123)):
        loc(f"[data-filter={key}]").click()
        expect(loc("#rows button")).to_have_count(count)
    loc("#rows button").first.click()
    expect(loc("#heading")).to_have_text("Feld L12")
    expect(loc("#rows button")).to_have_count(11)
    expect(loc("#name")).to_have_text("Kluser Höhe")
    loc("#rows button").nth(1).click()
    expect(loc("#game")).to_have_attribute("href", "spieltest.html?way=105735610")
    page.reload()
    expect(loc("#streetId")).to_contain_text("105735610", timeout=20000)
    expect(loc("#rows button")).to_have_count(11)
    loc("#back").click()
    expect(loc("#rows button")).to_have_count(123)

    loc("#query").fill("4218645")
    loc("#query").press("Enter")
    expect(loc("#streetId")).to_contain_text("Ohne Befund")
    expect(loc("[data-filter=all]")).to_have_attribute("aria-pressed", "true")
    loc("#query").fill("Westkotter Str.")
    expect(loc("#matches button").first).to_contain_text("Westkotter Straße")
    loc("#query").press("Escape")
    expect(loc("#matches")).to_be_hidden()
    with page.expect_download() as save:
        loc("[download]").click()
    reference = json.loads((ROOT / "stadtcheck-baseline.json").read_text("utf-8"))
    assert json.loads(save.value.path().read_text("utf-8")) == reference

    page.goto(base + "stadtcheck.html?way=0")
    expect(loc("#status")).to_contain_text("fehlt", timeout=20000)
    page.set_viewport_size({"width": 390, "height": 844})
    loc("#query").fill("Hipkendahl")
    loc("#query").press("Enter")
    expect(loc("#status")).to_be_hidden()
    expect(loc("#game")).to_have_attribute("href", "spieltest.html?way=35111852")
    expect(loc("#replay")).to_have_attribute("href", "radcheck.html?way=35111852&limit=30&weather=dry")
    loc("#replay").click()
    expect(loc("#street")).to_have_text("Hipkendahl", timeout=25000)
    loc("#fault").click()
    expect(loc("#where")).to_have_text("456,96 m")
    expect(loc("#title")).to_contain_text("Vorne rechts")
    page.close()
    assert not errors, errors
    print("Stadtcheck passed, including live replay at 456.96 m")


def main():
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(CityFiles, directory=ROOT)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.getenv("WUPPER_CHROME"), args=["--disable-webgl"])
            try:
                check(browser, f"http://127.0.0.1:{server.server_port}/")
            finally:
                browser.close()
                server.shutdown()


if __name__ == "__main__":
    main()
