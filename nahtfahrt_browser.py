"""End-to-end comparison, manual driving and the two exported artifacts."""
from functools import partial
from http.server import ThreadingHTTPServer
import json
import os
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright, expect
from spieltest_browser import ROOT, TestServer


def check(browser, base):
    errors = []
    page = browser.new_page(viewport={"width": 1440, "height": 1024}, locale="de-DE", has_touch=True)
    loc = page.locator
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("response", lambda r: errors.append(r.url) if r.status >= 400 else None)

    def shot(name):
        if folder := os.getenv("WUPPER_SHOTS"):
            page.screenshot(path=Path(folder) / f"nahtfahrt-{name}.png", full_page=True)

    def layout():
        assert page.evaluate("""() => document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll('button')].every(b=>b.scrollWidth <= b.clientWidth+1)"""), page.viewport_size

    def download(id):
        with page.expect_download() as started:
            loc(id).click()
        return started.value.path().read_bytes()

    page.goto(base + "nahtfahrt.html?fahrt=2")
    expect(loc("#lab")).to_be_visible(timeout=20000)
    page.evaluate("document.fonts.ready")
    expect(loc("#contacts")).to_contain_text("Vorne rechts")
    expect(loc("#contacts")).to_contain_text("130,35 m")
    expect(loc("#contacts")).to_contain_text("4 Räder am Boden")
    expect(loc(".probe").first).to_contain_text("VR · Soll 154,81 m · Kein Treffer")
    expect(loc(".probe").last).to_contain_text("Ist 154,73 m")
    loc("[data-wheel='2']").click()
    expect(loc(".probe").first).to_contain_text("HL · Soll 154,95 m")
    # Green front-left wheel in the 1440 px test frame.
    loc("#view").tap(position={"x": 273, "y": 112})
    expect(loc("[data-wheel='0']")).to_have_attribute("aria-pressed", "true")
    loc("[data-wheel='1']").click()
    expect(loc("#matrix tr")).to_have_count(12)
    expect(loc("#json")).to_be_enabled(timeout=40000)
    shot("desktop")
    for w in (1440, 1024, 872, 768, 390, 320):
        page.set_viewport_size({"width": w, "height": 980})
        layout()
        if w == 390:
            shot("mobile")
    page.set_viewport_size({"width": 1360, "height": 960})
    assert download("#glb")[:4] == b"glTF"
    report = json.loads(download("#json"))
    assert report["cannon"]["complete"]
    assert sum(x["checks"] for x in report["cannon"]["results"]) == 170748
    assert all(x["status"] == "pass" for x in report["cannon"]["results"])
    assert len(report["rows"]) == 12
    assert len(report["pilotTrace"]["exportedSurface"]) == 1988
    assert report["pilotTrace"]["originalUntilStop"][-3][-1] == "MISS"
    assert all(x["before"]["status"] == "fail" and x["after"]["status"] == "pass"
               for x in report["rows"])
    loc("#matrix button").nth(7).click()
    expect(loc("#direction")).to_have_value("1")
    expect(loc("#contacts")).to_contain_text("Vorne links")
    expect(loc("#contacts")).to_contain_text("131,06 m")
    loc("#weather").select_option("1")
    loc("#speed").select_option(index=0)
    assert "fahrt=10" in page.url
    trace = json.loads(download("#json"))["pilotTrace"]
    assert trace["reverse"] and trace["wet"] and trace["limit"] == 30
    loc("#wire").check()
    loc("[data-mode=ghost]").click()
    expect(loc("#right")).to_have_text("A · Geist")
    shot("ghost")
    loc("#reset").click()
    expect(loc("#clock")).to_have_value("0")
    loc("#clock").fill("17.95")
    loc("#play").click()
    expect(loc("#play")).to_have_text("Weiterfahren")
    expect(loc("#clock")).to_have_value("18")
    loc("#play").click()
    page.wait_for_function("document.querySelector('#clock').valueAsNumber>18.3")
    loc("#play").click()
    loc("#fault").click()
    expect(loc("#clock")).to_have_value("18")
    loc("#bend").click()
    expect(loc("#play")).to_have_text("Pause")
    expect(loc("#play")).to_have_text("Weiterfahren", timeout=10000)
    expect(loc("#clock")).to_have_value("18")
    loc("[data-mode=manual]").click()
    expect(loc("#speed")).to_be_disabled()
    page.keyboard.down("w")
    page.wait_for_function("document.querySelector('#station').textContent!=='0,00 m'")
    page.keyboard.up("w")
    loc("#pause").click()
    own = json.loads(download("#save"))
    assert own["reverse"] and own["wet"] and own["topKmh"] > 0
    loc("#again").click()
    gas = loc("[data-key=w]").bounding_box()
    page.mouse.move(gas["x"]+10, gas["y"]+10)
    page.mouse.down()
    page.wait_for_function("document.querySelector('#station').textContent!=='0,00 m'")
    page.mouse.up()
    loc("#pause").click()
    shot("manual")
    loc("#matrix button").first.click()
    expect(loc("#replay")).to_be_visible()
    expect(loc("#manual")).to_be_hidden()
    page.close()
    assert not errors, errors
    print("Nahtfahrt OK - 6 layouts, 12 tests, fault stop, ghost, manual, GLB and JSON.")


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
