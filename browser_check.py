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
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("response", lambda r: errors.append(r.status) if r.status >= 400 else None)
    page.goto(url)
    select = page.locator
    expect(select("#state")).to_have_text("Durchgehend verbunden")
    expect(select("#count")).to_have_text("63")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert page.evaluate("document.getElementById('overlay').width > 100")
    if folder := os.getenv("WUPPER_SHOTS"):
        page.screenshot(path=str(Path(folder) / f"map-{width}.png"), full_page=True)
    press = lambda name: select("#"+name).tap() if phone else select("#"+name).click()
    press("nodes")
    expect(select("#nodes")).to_have_attribute("aria-pressed", "true")
    press("plus")
    expect(select("#minus")).to_be_enabled()
    press("center")
    expect(select("#minus")).to_be_disabled()
    press("rewind")
    expect(select("#height")).to_have_text("157,2 m")
    select("#position").press("ArrowRight")
    assert int(select("#position").input_value()) > 0
    select("#position").press("End")
    expect(select("#height")).to_have_text("203,1 m")
    press("play")
    expect(select("#play")).to_have_attribute("aria-label", "Pausieren")
    press("simulate")
    expect(select("#state")).to_have_text("Strecke unterbrochen")
    expect(select("#play")).to_be_disabled()
    if folder:
        page.screenshot(path=str(Path(folder) / f"gap-{width}.png"), full_page=True)
    press("simulate")
    expect(select("#play")).to_be_enabled()
    press("info")
    expect(select("#about")).to_be_visible()
    page.keyboard.press("Escape")
    expect(select("#about")).not_to_be_visible()
    assert not errors, errors
    page.close()
    print(f"PASS {width} x {height}")


def main():
    with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
        for name in ("index.html", "style.css", "icon.svg", "map.mjs", "route.mjs", "data.json"):
            (Path(folder) / name).write_bytes(Path(__file__).with_name(name).read_bytes())
        handler = functools.partial(Handler, directory=folder)
        with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            browser = pw.chromium.launch(executable_path=os.getenv("WUPPER_CHROME"))
            try:
                for w, h in [(1440, 900), (412, 884), (320, 640), (768, 1024), (1366, 768)]:
                    check(browser, f"http://127.0.0.1:{server.server_port}/", w, h)
            finally:
                browser.close()
                server.shutdown()


if __name__ == "__main__":
    main()
