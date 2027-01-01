"""Dashboard v2 (M4) in a real browser with 5,000 generated records.

Loads tests/lib/gen-records.js into the service worker, stores 5,000 records
in IndexedDB, opens the dashboard and checks: rendering cap, search speed
(< 200 ms), filter results against GHQuery run in the page, saved views,
stats strip, hide/unhide, CSV export download. No network at all.

Run:  python3 tests/e2e_dashboard.py      (~40 s, one browser)
"""
import json, sys, tempfile, time
from playwright.sync_api import sync_playwright
import harness

GEN = (harness.ROOT / "tests" / "lib" / "gen-records.js").read_text(encoding="utf-8")


def main():
    out, checks = {}, {}
    with sync_playwright() as p, tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        ctx, sw, ext = harness.launch(p, tmp)
        errors = []
        sw.evaluate("(src) => { (0, eval)(src); }", GEN)
        t0 = time.time()
        sw.evaluate("async () => { await GHStore.putMany(GHGenRecords.generate(5000, 42, Date.now())); }")
        out["store_ms"] = round((time.time() - t0) * 1000)
        out["count"] = sw.evaluate("() => GHStore.count()")
        pg = ctx.new_page()
        pg.on("console", lambda m: m.type == "error" and errors.append(m.text))
        pg.on("pageerror", lambda e: errors.append(str(e)))
        t0 = time.time()
        pg.goto(f"chrome-extension://{ext}/src/dashboard/dashboard.html#auctions")
        pg.wait_for_function("() => window.__ghDash && __ghDash.rowCount() > 0", timeout=30000)
        out["first_render_ms"] = round((time.time() - t0) * 1000)
        out["rendered_default"] = pg.evaluate("() => __ghDash.renderedRows()")
        out["matches_default"] = pg.evaluate("() => __ghDash.rowCount()")

        # Search speed: type into the search box like a user.
        times = []
        for text in ["f", "fo", "for", "ford", "ford tr", "check rust", "winona project"]:
            pg.fill("#q", text)
            pg.wait_for_timeout(250)
            times.append(pg.evaluate("() => __ghDash.lastMs()"))
        out["search_ms"] = times
        out["count_text"] = pg.text_content("#count")

        # Filters through the page API, compared with GHQuery run directly in the page.
        q = {"text": "truck", "filters": {"status": {"mode": "hide", "values": ["lost", "ended"]},
             "price": {"mode": "show", "min": 1000, "max": 9000}, "miles": {"mode": "show", "max": 200}},
             "showHidden": False, "watchedOnly": False, "sort": {"key": "price", "dir": "desc"}}
        pg.evaluate("(q) => __ghDash.setQuery(q)", q)
        pg.wait_for_timeout(300)
        out["filtered_rows"] = pg.evaluate("() => __ghDash.rowCount()")
        out["expected_rows"] = pg.evaluate("""async (q) => { const ix = GHQuery.buildIndex(await GHStore.all());
            return GHQuery.run(ix, q).rows.length; }""", q)

        # Built-in saved view "Lost".
        pg.evaluate("() => __ghDash.setQuery({})")
        pg.click("#views >> text=Lost")
        pg.wait_for_timeout(300)
        out["lost_view_rows"] = pg.evaluate("() => __ghDash.rowCount()")
        out["lost_expected"] = sw.evaluate("async () => (await GHStore.all()).filter(r => r.status === 'lost' && !r.hidden).length")
        out["stats_text"] = pg.text_content("#stats")

        # Hide the first row, it should drop out (Show hidden off).
        pg.evaluate("() => __ghDash.setQuery({})")
        pg.wait_for_timeout(300)
        before = pg.evaluate("() => __ghDash.rowCount()")
        first_id = pg.evaluate("() => document.querySelector('#auctionRows tr[data-key]')?.dataset.key")
        btn = pg.query_selector("#auctionRows tr[data-key] [data-act=hide], #auctionRows tr[data-key] .hide")
        if btn:
            btn.click(); pg.wait_for_timeout(800)
        out["hide"] = {"before": before, "after": pg.evaluate("() => __ghDash.rowCount()"), "id": first_id,
                       "stored_hidden": sw.evaluate("(id) => GHStore.get(id).then(r => r && r.hidden)", first_id) if first_id else None,
                       "button_found": bool(btn)}

        # CSV export of the current rows.
        try:
            with pg.expect_download(timeout=10000) as dl:
                pg.click("text=Export CSV")
            path = dl.value.path()
            text = open(path, encoding="utf-8").read()
            out["csv_lines"] = len([l for l in text.splitlines() if l.strip()]) - 1
            out["csv_name"] = dl.value.suggested_filename
        except Exception as e:
            out["csv_error"] = str(e)
        out["errors"] = errors
        ctx.close()

    checks["5,000 records stored"] = out["count"] == 5000
    checks["renders at most 300 rows"] = 0 < out["rendered_default"] <= 300
    checks["search under 200 ms (every keystroke)"] = all(t is not None and t < 200 for t in out["search_ms"])
    checks["filtered table matches GHQuery"] = out["filtered_rows"] == out["expected_rows"] and out["expected_rows"] > 0
    checks["Lost view shows every lost record"] = out["lost_view_rows"] == out["lost_expected"] > 0
    checks["stats strip shows win rate"] = "%" in (out["stats_text"] or "")
    checks["hide removes the row and saves hidden"] = out["hide"]["button_found"] and out["hide"]["after"] == out["hide"]["before"] - 1 and out["hide"]["stored_hidden"] is True
    checks["CSV export has one line per row"] = out.get("csv_lines") == out["hide"]["after"]
    checks["no console errors"] = not out["errors"]
    ok = True
    for k, v in checks.items():
        print(("PASS " if v else "FAIL ") + k)
        ok &= bool(v)
    print(json.dumps({k: out[k] for k in ["store_ms", "first_render_ms", "search_ms", "count_text", "filtered_rows", "lost_view_rows"] if k in out}))
    if not ok:
        print(json.dumps(out, indent=1, default=str)[:3000])
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
