"""Fahrlinien und federnde Durchfahrt im Browser auf echten Streckendaten."""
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
    page = browser.new_page(viewport={"width": 1440, "height": 1050}, locale="de-DE", has_touch=True)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("response", lambda r: errors.append(r.url) if r.status >= 400 else None)
    loc = page.locator

    def shot(name):
        if folder := os.getenv("WUPPER_SHOTS"):
            page.screenshot(path=Path(folder) / f"fahrwerk-{name}.png", full_page=True)

    def layout():
        assert page.evaluate("""() => document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll('button')].every(b=>b.scrollWidth <= b.clientWidth+1)"""), page.viewport_size

    page.goto(base + "fahrwerk.html")
    expect(loc("#report")).to_be_enabled(timeout=40000)
    expect(loc("#profiles .tally")).to_have_text(["17 / 21", "14 / 21", "4 / 21", "14 / 21"])
    page.evaluate("document.fonts.ready")
    shot("desk")
    for w in (1440, 1024, 768, 390, 320):
        page.set_viewport_size({"width": w, "height": 980})
        layout()
        if w == 390:
            shot("mobile")
    page.set_viewport_size({"width": 1360, "height": 960})
    box = loc("#scene").bounding_box()
    x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x - 100, y)
    page.mouse.up()
    expect(loc("#offset")).to_have_value("-100")
    loc("#zero").click()
    expect(loc("#offset")).to_have_value("0")
    session = page.context.new_cdp_session(page)
    for kind, delta in (("touchStart", 0), ("touchMove", 42), ("touchMove", 95), ("touchEnd", None)):
        points = [] if delta is None else [{"x": x + delta, "y": y}]
        session.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": points})
    expect(loc("#offset")).to_have_value("100")
    loc("#offset").fill("-70")
    expect(loc("#score")).to_contain_text("119 von 124")
    loc("#fault").click()
    expect(loc("#wheels .miss")).to_have_count(1)
    expect(loc("#diagnosis")).to_contain_text("4,7 mm")
    loc("#xray").click()
    shot("xray")
    loc("#top").click()
    shot("top")
    loc("#top").click()
    loc("#continuous").click()
    loc("#fault").click()
    expect(loc("#wheels .miss").first).to_be_visible()
    expect(loc("#station")).to_have_text("452,00 m")
    expect(loc("#diagnosis")).to_contain_text("2,3 mm")
    expect(loc("#clearance")).to_contain_text("cm")
    for w in (320, 390, 768, 1024, 1440):
        page.set_viewport_size({"width": w, "height": 960})
        layout()
    shot("dynamic")
    with page.expect_download() as downloaded:
        loc("#report").click()
    report = json.loads(downloaded.value.path().read_bytes())
    assert len(report["studies"]) == 4 and report["selected"]["measurement"]["finished"]
    loc(".profile").nth(2).click()
    expect(loc("#time")).to_contain_text("56,")
    loc("#setup summary").click()
    loc("#form input[name=cg]").fill("0.12")
    loc("#apply").click()
    expect(loc("#current")).to_contain_text("*", timeout=10000)
    expect(loc("#report")).to_be_enabled(timeout=15000)
    assert "cg=0.12" in page.url
    loc(".profile").first.click()
    assert "sport.cg=0.12" in page.url
    loc("#fault").click()
    loc("#sample").click()
    expect(loc("#report")).to_be_enabled(timeout=40000)
    assert "station=451." in page.url
    loc(".profile").nth(2).click()
    expect(loc("#form input[name=cg]")).to_have_value("0.12")
    loc("#reset").click()
    expect(loc("#current")).not_to_contain_text("*", timeout=10000)
    loc("#sweep").click()
    loc("#query").fill("Westkotter")
    loc("#results button").first.click()
    expect(loc("#name")).to_contain_text("Westkotter", timeout=20000)
    page.close()
    assert not errors, errors
    print("Fahrwerk OK, 5 Breiten, Radverlust, Ansichten, Durchfahrt, Download, Profil, Suche")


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
