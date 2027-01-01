"""Background checks (M1.3), fully offline against the fake GovDeals site.

1. Outbid: a watched item with "My bid" below the current price -> one
   "Outbid" notification on Check now; a second check doesn't repeat it.
2. Saved search: the first check only records what's there; a second check
   with one new card alerts once, for that card only.

Run:  python3 tests/e2e_checks.py      (~30 s, one browser)
"""
import json, sys, tempfile, time
from playwright.sync_api import sync_playwright
import harness

SEARCH = "/en/search?kWord=truck"

HOOK = """() => {
  self.__notes = [];
  chrome.notifications.create = (id, o) => { self.__notes.push({ title: o.title, message: o.message }); };
  return true;
}"""


def results_html(extra_card=False):
    html = (harness.FIX / "govdeals/results.html").read_text(encoding="utf-8")
    if extra_card:
        card = ('<div class="card-search"><a class="link-click" href="/en/asset/8888/4004" title="Brand New Listing">'
                'Brand New Listing</a><p class="card-amount" name="pAssetCurrentBid" title="50">USD 50.00</p>'
                '<p class="card-grey" name="pAssetLocation">Austin, Texas, USA</p></div>')
        html = html.replace('<div class="results-grid">', '<div class="results-grid">' + card)
    return html


def main():
    out, ok = {}, True
    with sync_playwright() as p, tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        site = harness.FakeSite()
        ctx, sw, ext = harness.launch(p, tmp, site=site)
        ends = int(time.time() * 1000) + 3 * 86400_000
        site.add_lot("4321-1001", ends, price=1500)
        site.pages[SEARCH] = results_html()
        sw.evaluate(HOOK)
        dash = harness.ext_page(ctx, ext)
        # Watch the listing with My bid $1,000 (price on the page is $1,500).
        sw.evaluate("""(e) => GHStore.put({ id: 'govdeals:4321-1001', site: 'govdeals', key: '4321-1001',
            url: 'https://www.govdeals.com/en/asset/4321/1001', title: 'Test truck',
            price: 900, myMaxBid: 1000, endsAt: e, watched: true, lastChecked: Date.now() })""", ends)
        # The hidden ".swiper" carousel card counts as already seen? No: parser skips it.
        dash.evaluate("(u) => chrome.runtime.sendMessage({ type: 'saveSearch', search: { name: 'Trucks', url: u, maxPrice: null } })",
                      "https://www.govdeals.com" + SEARCH)
        time.sleep(8)   # saveSearch runs its first (silent) check in a hidden tab
        notes = lambda: harness.current_sw(ctx).evaluate("() => self.__notes || []")
        out["after_save"] = notes()

        r1 = dash.evaluate("() => chrome.runtime.sendMessage({ type: 'checkNow' })")
        n1 = notes()
        out["check1"] = {"reply": r1, "notes": n1}
        site.pages[SEARCH] = results_html(extra_card=True)
        r2 = dash.evaluate("() => chrome.runtime.sendMessage({ type: 'checkNow' })")
        n2 = notes()
        out["check2"] = {"reply": r2, "notes": n2[len(n1):]}
        out["watch_item"] = harness.current_sw(ctx).evaluate("() => GHStore.get('govdeals:4321-1001')")
        out["badge"] = sw.evaluate("() => chrome.action.getBadgeText({})")

        # Listing panel -> records (content script has no IndexedDB; goes via messages).
        site.add_lot("4321-1002", ends, fixture="govdeals/listing-signed-out.html")
        pg = ctx.new_page()
        pg.goto("https://www.govdeals.com/en/asset/4321/1002")
        pg.wait_for_selector("#gh-panel .gh-watch", timeout=20000)
        pg.click("#gh-panel .gh-watch")
        pg.wait_for_function("() => /Watching/.test(document.querySelector('#gh-panel .gh-watch').textContent)", timeout=10000)
        pg.fill("#gh-panel .gh-note", "check the casters")
        time.sleep(1.5)
        pg.fill("#gh-panel .gh-mybid", "25"); pg.dispatch_event("#gh-panel .gh-mybid", "change")
        time.sleep(1)
        out["panel_record"] = harness.current_sw(ctx).evaluate("() => GHStore.get('govdeals:4321-1002')")
        pg.goto("https://www.govdeals.com" + SEARCH)
        pg.wait_for_function("() => [...document.querySelectorAll('.gh-badge')].some(b => b.textContent.includes('casters'))", timeout=20000)
        out["badges"] = pg.evaluate("() => [...document.querySelectorAll('.gh-badge')].map(b => b.textContent)")

        # M3.2 manual bid capture. LOCAL FAKE PAGE ONLY (FakeSite): no real bid exists.
        pg.goto("https://www.govdeals.com/en/asset/4321/1001")
        pg.wait_for_selector("#gh-panel", timeout=20000)
        pg.fill("#bid-box-input-bid-amount", "1300")
        pg.click("#btnPostBid")
        pg.click("#btnAcceptbid")
        time.sleep(1.5)
        out["manual_bid_record"] = harness.current_sw(ctx).evaluate("() => GHStore.get('govdeals:4321-1001')")

        # M3.4 settle after close: bid on a lot that has closed, not high bidder -> lost.
        closed = int(time.time() * 1000) - 60_000
        site.add_lot("4321-1005", closed, price=777)
        harness.current_sw(ctx).evaluate("""(e) => GHStore.put({ id: 'govdeals:4321-1005', site: 'govdeals', key: '4321-1005',
            url: 'https://www.govdeals.com/en/asset/4321/1005', title: 'Closed lot', price: 500, myMaxBid: 600,
            status: 'bidding', endsAt: e, watched: true, lastChecked: e - 600000 })""", closed)
        before = len(notes())
        dash.evaluate("() => chrome.runtime.sendMessage({ type: 'checkNow' })")
        out["settled"] = harness.current_sw(ctx).evaluate("() => GHStore.get('govdeals:4321-1005')")
        out["settle_notes"] = notes()[before:]

        # M3.3 account page import (synthetic, unverified layout), as the popup does it.
        site.pages["/en/account/bids"] = (harness.FIX / "govdeals/account-bids.html").read_text(encoding="utf-8")
        pg.goto("https://www.govdeals.com/en/account/bids")
        time.sleep(1.5)
        out["acct"] = dash.evaluate("""async () => {
            const [t] = await chrome.tabs.query({ url: 'https://www.govdeals.com/en/account/*' });
            const r = await chrome.tabs.sendMessage(t.id, { type: 'readAccount', kind: 'bids' });
            const res = await chrome.runtime.sendMessage({ type: 'importAccount', site: r.site, items: r.items });
            const g = (id) => GHStore.get(id).then(x => x && x.status);
            return { res, a: await g('govdeals:4321-1001'), b: await g('govdeals:4321-1003'), c: await g('govdeals:7777-2004') };
        }""")
        pg.close()
        ctx.close(); site.close()

    t1 = [n["title"] for n in out["check1"]["notes"]]
    t2 = [n["title"] for n in out["check2"]["notes"]]
    checks = {
        "no alert when the search is first saved": out["after_save"] == [],
        "outbid alert on first check": t1.count("Outbid") == 1,
        "no search alert on first check (nothing new)": not any("new:" in t for t in t1),
        "outbid not repeated on second check": "Outbid" not in t2,
        "one search alert for the new card": [t for t in t2 if "new:" in t] == ["1 new: Trucks"],
        "alert names the new listing": any("Brand New Listing" in n["message"] for n in out["check2"]["notes"]),
        "watchlist price refreshed from page": out["watch_item"].get("price") == 1500,
        "badge shows 1 new": out["badge"] == "1",
        "panel Watch creates a watched record": (out.get("panel_record") or {}).get("watched") is True,
        "panel note saved on the record": (out.get("panel_record") or {}).get("notes") == "check the casters",
        "panel My bid saved": (out.get("panel_record") or {}).get("myMaxBid") == 25,
        "results badge shows star and note": any("★" in b and "casters" in b for b in out.get("badges", [])),
        "manual bid recorded (source manual, 1300)": any(b.get("amount") == 1300 and b.get("source") == "manual"
                                                         for b in (out.get("manual_bid_record") or {}).get("myBids", [])),
        "closed lot settles to lost with final price": (out.get("settled") or {}).get("status") == "lost"
            and (out.get("settled") or {}).get("finalPrice") == 777,
        "lost notification sent": any(n["title"] == "Lost" for n in out.get("settle_notes", [])),
        "status history recorded": any(h.get("to") == "lost" for h in (out.get("settled") or {}).get("history", [])),
        "account page import sets statuses": (out.get("acct") or {}).get("res", {}).get("imported") == 3
            and [out["acct"].get(k) for k in "abc"] == ["winning", "outbid", "bidding"],
    }
    for k, v in checks.items():
        print(("PASS " if v else "FAIL ") + k)
        ok &= v
    if not ok:
        print(json.dumps(out, indent=1, default=str))
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
