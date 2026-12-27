"""Verify junction selection, probes, GLB replay and download in Chromium."""
from functools import partial
from http.server import ThreadingHTTPServer
import json
import os
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright, expect
from gebiet_browser import Handler, ROOT


def check(browser, base):
    errors = []
    page = browser.new_page(viewport={"width": 1366, "height": 900}, locale="de-DE")
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("response", lambda r: errors.append(r.url) if r.status >= 400 else None)
    loc = page.locator
    page.goto(base + "knotencheck.html?way=92881194")
    expect(loc("#movement")).to_contain_text("A → C · OSM 92881194 → OSM 220840431", timeout=30000)
    expect(loc("#seam")).to_contain_text("1,308 m offen")
    expect(loc("#rows button")).to_have_count(6)
    expect(loc("#node option")).to_have_count(5)
    expect(loc("#game")).to_have_attribute("href", "spieltest.html?way=92881194")
    expect(loc("#outcome")).to_contain_text("Hinten rechts")
    loc("#frame").press("Home")
    expect(loc("#step")).to_have_text("1 / 33")
    loc("#jump").click()
    expect(loc("#step")).to_have_text("20 / 33")
    loc("#run").click()
    expect(loc("#result")).to_contain_text("12/12, durchgehend 0/12", timeout=30000)
    expect(loc("#result")).to_contain_text("248,268")
    with page.expect_download() as save:
        loc("#download").click()
    report = json.loads(save.value.path().read_text("utf-8"))
    assert len(report["sites"]) == 5
    assert report["replays"][0]["separate"][0]["miss"]["wheel"] == "VL"
    assert report["selection"]["frames"][19]["probes"][3]["all"] is None
    for w, h in [(1366, 900), (920, 740), (768, 1024), (320, 640), (390, 844)]:
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_function("canvas.width === canvas.clientWidth && canvas.height > 100")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), w
        if folder := os.getenv("WUPPER_SHOTS"):
            page.screenshot(path=str(Path(folder) / f"knotencheck-{w}.png"), full_page=True)
    loc("#rows button").first.click()
    expect(loc("#outcome")).to_contain_text("Ast C verdeckt")
    before = loc("#canvas").screenshot()
    loc("#pair").click()
    expect(loc("#outcome")).to_contain_text("Keine Fläche auf den beiden Ästen")
    assert before != loc("#canvas").screenshot()
    loc("#all").click()
    loc("#node").select_option("53156")
    expect(loc("#comparison")).to_be_hidden()
    loc("#query").fill("Oststraße")
    expect(loc("#matches button").first).to_contain_text("Oststraße")
    loc("#query").fill("154867857")
    loc("#query").press("Enter")
    expect(loc("#way")).to_have_text("Oststraße", timeout=30000)
    loc("#node").select_option("73311")
    expect(loc("#rows button")).to_have_count(12)
    loc("#rows button").first.click()
    expect(loc("#outcome")).to_contain_text("verdeckt")
    page.reload()
    expect(loc("#rows button")).to_have_count(12, timeout=30000)
    expect(loc("#movement")).to_contain_text("A → B")
    page.goto(base + "knotencheck.html?way=0")
    expect(loc("#status")).to_contain_text("Kein passender", timeout=30000)
    loc("#query").fill("24404254")
    loc("#query").press("Enter")
    expect(loc("#way")).to_have_text("Bachstraße", timeout=30000)
    loc("#node").select_option("3909")
    expect(loc("#rows button")).to_have_count(2)
    page.close()
    assert not errors, errors
    print("Junction browser checks passed")


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=ROOT)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.getenv("WUPPER_CHROME"))
            try:
                check(browser, f"http://127.0.0.1:{server.server_port}/")
            finally:
                browser.close()
                server.shutdown()
