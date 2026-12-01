"""Load test: loads GavelHawk unpacked in Playwright's bundled Chromium,
opens the dashboard and popup, and fails on any console error or uncaught
exception. Also checks that settings saved by an older version (with keys
that were removed later) still load and are cleaned on save.

Run:  python tests/load.py            (needs: pip install playwright; playwright install chromium)
Exit code 0 = clean.
"""
import pathlib, sys, tempfile, time
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent

def launch(p, tmp):
    ctx = p.chromium.launch_persistent_context(
        tmp, headless=True, channel="chromium",  # full Chromium: headless shell has no extensions
        args=[f"--disable-extensions-except={ROOT}", f"--load-extension={ROOT}"])
    sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker", timeout=15000)
    ext_id = sw.url.split("/")[2]
    return ctx, sw, ext_id

def main():
    errors = []
    with sync_playwright() as p, tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        ctx, sw, ext = launch(p, tmp)
        ok = sw.evaluate("() => typeof globalThis.GH === 'object' && typeof chrome.alarms === 'object'")
        if not ok:
            errors.append("service worker: GH helpers or chrome.alarms missing")
        # Wait for onInstalled to write its defaults, or it may overwrite the seed below.
        for _ in range(50):
            if sw.evaluate("() => chrome.storage.local.get('settings').then(r => !!r.settings)"):
                break
            time.sleep(0.1)
        # Settings from an older version, with retired keys.
        sw.evaluate("""() => chrome.storage.local.set({ settings: { homeZip: '12345', maxMiles: 50,
            costPerMile: 0.7, roundTrip: true } })""")

        def watch(page, name):
            page.on("console", lambda m: m.type == "error" and errors.append(f"{name} console: {m.text}"))
            page.on("pageerror", lambda e: errors.append(f"{name} exception: {e}"))

        for name, path in [("dashboard", "src/dashboard/dashboard.html"), ("popup", "src/popup/popup.html")]:
            page = ctx.new_page()
            watch(page, name)
            page.goto(f"chrome-extension://{ext}/{path}")
            page.wait_for_timeout(1500)
            if name == "dashboard":
                page.goto(f"chrome-extension://{ext}/{path}#settings")
                page.wait_for_timeout(300)
                zip_val = page.input_value("input[name=homeZip]")
                if zip_val != "12345":
                    errors.append(f"dashboard: saved ZIP not shown (got {zip_val!r})")
                page.click("#settingsForm button")
                page.wait_for_timeout(500)
                saved = sw.evaluate("() => chrome.storage.local.get('settings').then(r => r.settings)")
                for k in ("costPerMile", "roundTrip"):
                    if k in saved:
                        errors.append(f"settings: retired key {k} still stored after save")
                if saved.get("maxMiles") != 50:
                    errors.append(f"settings: maxMiles lost on save ({saved.get('maxMiles')!r})")
            page.close()
        ctx.close()
    if errors:
        print("LOAD TEST FAILED"); [print(" -", e) for e in errors]; sys.exit(1)
    print("load test: OK (service worker, dashboard, popup clean; old settings load and clean)")

if __name__ == "__main__":
    main()
