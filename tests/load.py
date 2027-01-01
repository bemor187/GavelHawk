"""Load test: loads GavelHawk unpacked in Playwright's bundled Chromium,
opens the dashboard and popup, and fails on any console error or uncaught
exception. Also checks that settings saved by an older version (with keys
that were removed later) still load and are cleaned on save.

Run:  python3 tests/load.py            (needs: pip install playwright; playwright install chromium)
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
        # M2.4: legacy watchlist/notes keys migrate into IndexedDB records.
        sw = ctx.service_workers[-1]
        res = sw.evaluate("""async () => {
            await chrome.storage.local.set({ storeVersion: 0,
              watchlist: { '4321-1001': { key: '4321-1001', url: 'https://www.govdeals.com/en/asset/4321/1001',
                title: 'Legacy truck', price: 50, myBid: 40, endsAt: Date.now() + 86400000 } },
              notes: { '4321-1001': { text: 'legacy note', title: 'Legacy truck', url: 'https://www.govdeals.com/en/asset/4321/1001', updated: 1 },
                       '9-9': { text: 'note only', title: 'Boat', url: 'https://www.govdeals.com/en/asset/9/9', updated: 2 } } });
            const r = await GHMigrate.run();
            const again = await GHMigrate.run();
            const left = await chrome.storage.local.get(['watchlist', 'notes', 'legacyV02', 'storeVersion']);
            return { r, again, truck: await GHStore.get('govdeals:4321-1001'), boat: await GHStore.get('govdeals:9-9'),
                     count: await GHStore.count(), left: Object.keys(left), storeVersion: left.storeVersion };
        }""")
        if res["r"].get("migrated") != 2: errors.append(f"migration: expected 2 records, got {res['r']}")
        if not res["again"].get("skipped"): errors.append("migration ran twice")
        t = res["truck"] or {}
        if t.get("myMaxBid") != 40 or t.get("notes") != "legacy note" or not t.get("watched"):
            errors.append(f"migration: truck record wrong: {t}")
        if (res["boat"] or {}).get("watched") is not False: errors.append("migration: note-only record should not be watched")
        if "watchlist" in res["left"] or "notes" in res["left"] or "legacyV02" not in res["left"]:
            errors.append(f"migration: legacy keys not moved to legacyV02: {res['left']}")
        page = ctx.new_page(); watch(page, "dashboard-after-migration")
        page.goto(f"chrome-extension://{ext}/src/dashboard/dashboard.html#watchlist")   # old link -> Auctions, Watching view
        page.wait_for_timeout(1000)
        if "Legacy truck" not in page.text_content("#auctionRows"): errors.append("dashboard: migrated item not listed")
        page.goto(f"chrome-extension://{ext}/src/dashboard/dashboard.html#notes")
        page.wait_for_timeout(500)
        notes_html = page.evaluate("() => [...document.querySelectorAll('#noteList textarea')].map(t => t.value).join('|')")
        if "legacy note" not in notes_html or "note only" not in notes_html:
            errors.append(f"dashboard: notes tab missing migrated notes ({notes_html!r})")
        page.close()
        ctx.close()
    if errors:
        print("LOAD TEST FAILED"); [print(" -", e) for e in errors]; sys.exit(1)
    print("load test: OK (service worker, dashboard, popup clean; old settings clean; legacy data migrates to IndexedDB)")

if __name__ == "__main__":
    main()
