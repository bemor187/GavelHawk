"""End-to-end timing test for "N seconds before close" bids, fully offline.

The listing, GovDeals' bid-box API and server clock are served by a local
HTTPS server with browser-wide host mapping (tests/harness.py), so no
request reaches the live site, including tabs the extension opens itself. Each case
schedules a bid closing ~90 s out and checks when it fired.

Run:  python3 tests/e2e_snipe.py [case ...]      (about 90 s per case)
Cases: popup_fallback settime_dry console5 console2 skew popup2 restart offline_real
"""
import sys, tempfile, time, json
from playwright.sync_api import sync_playwright
import harness

TOL_MS = 500
results = []


def now_ms():
    return time.time() * 1000


def wait_result(sw_get, since, timeout=150):
    end = time.time() + timeout
    while time.time() < end:
        r = sw_get()
        if r and r.get("at", 0) >= since:
            return r
        time.sleep(0.25)
    return None


def run_case(name, lead, skew_ms=0, via="console", restart=False, dry=True):
    out = {"case": name, "lead": lead, "skew_ms": skew_ms, "via": via}
    with sync_playwright() as p, tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        site = harness.FakeSite(skew_ms=skew_ms)
        ctx, sw, ext = harness.launch(p, tmp, site=site)
        key = "4321-1001"
        url = "https://www.govdeals.com/en/asset/4321/1001"
        ends_server = round((now_ms() + skew_ms + 90_000) / 1000) * 1000   # whole second, like the API
        site.add_lot(key, ends_server)
        dash = harness.ext_page(ctx, ext)
        logs = []
        dash.on("console", lambda m: logs.append(m.text))
        start = now_ms()
        if via == "console":
            r = dash.evaluate("""(m) => chrome.runtime.sendMessage(m)""",
                              {"type": "scheduleBid", "url": url, "amount": 1, "title": "test",
                               "endsAt": ends_server, "leadSec": lead, "dryRun": dry})
            out["scheduled"] = r
        else:
            pop = harness.ext_page(ctx, ext, "src/popup/popup.html")
            pop.fill("#url", url)
            pop.dispatch_event("#url", "change")
            pop.wait_for_function("() => /Closes/.test(document.getElementById('ends').textContent)", timeout=60000)
            out["popup_ends_text"] = pop.text_content("#ends")
            pop.select_option("#lead", str(lead))
            pop.fill("#amount", "1")
            if dry:
                if pop.query_selector("#dry") is None:
                    out["error"] = "popup has no dry-run option"
                    ctx.close(); return out
                pop.check("#dry")
            pop.click("button[type=submit]")
            time.sleep(1)
            out["bids_after_submit"] = sw.evaluate("() => chrome.storage.local.get('bids').then(r => r.bids)")
        if restart:
            # Wait until armed, then stop the service worker mid-snipe.
            for _ in range(200):
                bids = harness.current_sw(ctx).evaluate("() => chrome.storage.local.get('bids').then(r => r.bids || {})")
                if any(b.get("armed") for b in bids.values()):
                    break
                time.sleep(0.5)
            time.sleep(8)
            cdp = ctx.new_cdp_session(dash)
            try:
                cdp.send("ServiceWorker.enable")
                cdp.send("ServiceWorker.stopAllWorkers")
                out["restart"] = "stopped service worker"
            except Exception as e:
                out["restart"] = f"could not stop worker: {e}"
        get = lambda: dash.evaluate("() => chrome.storage.local.get('lastBidResult').then(r => r.lastBidResult)")
        res = wait_result(get, start)
        out["result"] = res
        if res:
            expected_local_fire = ends_server - skew_ms - lead * 1000
            fb = (res.get("detail") or {}).get("firedBeforeEndMs")
            if fb is None:  # older builds only put it in the message text
                import re
                m = re.search(r"([\d.]+)s before close", res.get("message", ""))
                fb = float(m.group(1)) * 1000 if m else None
            out["firedBeforeEndMs"] = fb
            out["reported_vs_expected_ms"] = None if fb is None else fb - lead * 1000
            out["result_at_minus_expected_ms"] = round(res["at"] - expected_local_fire)
        if not dry:
            tabs = [pg for pg in ctx.pages if "/asset/4321/1001" in pg.url]
            out["accepted_clicks"] = tabs[0].evaluate("() => window.__fixtureAccepted || 0") if tabs else None
        out["fixture_requests"] = len(site.hits)
        ctx.close()
        site.close()
    return out


CASES = {
    "console5": dict(lead=5),
    "console2": dict(lead=2),
    "skew": dict(lead=3, skew_ms=4000),          # server clock 4 s ahead of the PC
    "popup2": dict(lead=2, via="popup"),
    "restart": dict(lead=5, restart=True),
    "offline_real": dict(lead=3, dry=False),      # clicks fixture buttons on an offline fake page only
}

def popup_fallback_check():
    """popup.js loadEnd() with a tab that has no content script (like a tab
    opened before GavelHawk was installed/reloaded) must fall back to reading
    the listing in a hidden tab."""
    out = {"case": "popup_fallback"}
    with sync_playwright() as p, tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        site = harness.FakeSite()
        ctx, sw, ext = harness.launch(p, tmp, site=site)
        ends = round((now_ms() + 600_000) / 1000) * 1000
        site.add_lot("4321-1001", ends)
        blank = ctx.new_page(); blank.goto("about:blank")
        pop = harness.ext_page(ctx, ext, "src/popup/popup.html")
        out["ends_text"] = pop.evaluate("""async () => {
            const [t] = await chrome.tabs.query({ url: 'about:blank' });
            await loadEnd('https://www.govdeals.com/en/asset/4321/1001', t.id);
            return document.getElementById('ends').textContent; }""")
        out["ok"] = out["ends_text"].startswith("Closes")
        ctx.close(); site.close()
    return out


def settime_dry_check():
    """A dryRun bid with no lead time (set-time path) must not click anything."""
    out = {"case": "settime_dry"}
    with sync_playwright() as p, tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        site = harness.FakeSite()
        ctx, sw, ext = harness.launch(p, tmp, site=site)
        site.add_lot("4321-1001", round((now_ms() + 600_000) / 1000) * 1000)
        dash = harness.ext_page(ctx, ext)
        start = now_ms()
        dash.evaluate("(m) => chrome.runtime.sendMessage(m)", {"type": "scheduleBid",
            "url": "https://www.govdeals.com/en/asset/4321/1001", "amount": 1, "when": int(now_ms() + 2000), "dryRun": True})
        res = wait_result(lambda: dash.evaluate("() => chrome.storage.local.get('lastBidResult').then(r => r.lastBidResult)"), start, 60)
        tabs = [pg for pg in ctx.pages if "/asset/4321/1001" in pg.url]
        out["result"] = res
        out["clicks"] = tabs[0].evaluate("() => [window.__fixtureBidNow || 0, window.__fixtureAccepted || 0]") if tabs else None
        out["ok"] = bool(res) and res["title"] == "Dry run OK" and out["clicks"] == [0, 0]
        ctx.close(); site.close()
    return out


SINGLE = {"popup_fallback": popup_fallback_check, "settime_dry": settime_dry_check}


if __name__ == "__main__":
    names = sys.argv[1:] or ["popup_fallback", "settime_dry", "console5", "console2", "skew", "popup2", "restart"]
    ok = True
    for n in names:
        if n in SINGLE:
            r = SINGLE[n](); ok &= r["ok"]
            print(("PASS " if r["ok"] else "FAIL ") + n + " " + json.dumps(r, default=str)); continue
        r = run_case(n, **CASES[n])
        res = r.get("result") or {}
        good = bool(res) and res.get("title", "").startswith(("Dry run OK", "Bid placed")) \
            and r.get("reported_vs_expected_ms") is not None and abs(r["reported_vs_expected_ms"]) <= TOL_MS \
            and abs(r.get("result_at_minus_expected_ms", 1e9)) <= 1500
        if CASES[n].get("dry") is False:
            good = good and r.get("accepted_clicks") == 1
        ok &= good
        print(("PASS " if good else "FAIL ") + n + " " + json.dumps(r, default=str))
    sys.exit(0 if ok else 1)
