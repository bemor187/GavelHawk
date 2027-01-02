"""Offline end-to-end checks on the store build (2026-12-27).

Store build rules (src/sites/*/adapter.js): GovDeals starts off and its user
agreement bars background reading (alerts off); GSA Auctions starts on and
allows background checks. So:

1. GovDeals off by default: Check now reads nothing and sends no alert, and a
   listing page shows no panel.
2. GovDeals turned on in Settings (as a user can): listing panel (Watch, note,
   My bid), results badge, manual bid capture, account page import.
3. GSA Auctions background checks: outbid alert once; saved search alerts once
   for a new card and not for cards already there; closed lot settles to lost.

Run:  python3 tests/e2e_checks.py      (~40 s, one browser)
"""
import json, sys, tempfile, time
from playwright.sync_api import sync_playwright
import harness

GD_SEARCH = "/en/search?kWord=truck"
GSA_SEARCH = "/auctions/search?q=truck"
GSA_ASSET = "/auctions/preview/"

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


def gsa_when(ms):
    """Time text for a GSA lot: 'Jan 05, 2027 12:00 PM CT' (CST, UTC-6)."""
    t = time.gmtime(ms / 1000 - 6 * 3600)
    return time.strftime("%b %d, %Y %I:%M %p", t).replace(" 0", " ") + " CT"


def gsa_listing(title, price, when_ms):
    return (f'<!doctype html><html><head><meta charset="utf-8"><title>GSAAuctions - {title}</title></head>'
            f'<body><main><h1>{title}</h1>'
            f'<div>Current Bid <b>${price:,.2f}</b></div>'
            f'<div>Closing Time <span>{gsa_when(when_ms)}</span></div>'
            f'</main></body></html>')


def gsa_results(cards, when_ms):
    rows = "".join(
        f'<div class="_gsaCard_abc"><a href="{GSA_ASSET}{lot}">{title}</a>'
        f'<div class="_bidAmount_abc">${price:,.2f}</div>'
        f'<div class="_dateValue_abc">{gsa_when(when_ms)}</div></div>'
        for lot, title, price in cards)
    return ('<!doctype html><html><head><meta charset="utf-8"><title>GSAAuctions Search</title></head>'
            f'<body>{rows}</body></html>')


def main():
    out, ok = {}, True
    with sync_playwright() as p, tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        site = harness.FakeSite()
        ctx, sw, ext = harness.launch(p, tmp, site=site)
        ends = int(time.time() * 1000) + 3 * 86400_000
        closed = int(time.time() * 1000) - 60_000

        # GovDeals fixtures (the site starts off; this test never asks it for alerts).
        site.add_lot("4321-1001", ends, price=1500)
        site.add_lot("4321-1002", ends, fixture="govdeals/listing-signed-out.html")
        site.pages[GD_SEARCH] = results_html()
        # GSA fixtures (the site starts on and allows background checks).
        site.pages[GSA_ASSET + "101"] = gsa_listing("GSA truck", 1500, ends)
        site.pages[GSA_ASSET + "102"] = gsa_listing("GSA closed lot", 777, closed)
        site.pages[GSA_SEARCH] = gsa_results([(501, "Existing truck", 50)], ends)

        def cur_sw():
            return harness.current_sw(ctx)

        def notes():
            return cur_sw().evaluate("() => self.__notes || []")

        cur_sw().evaluate(HOOK)
        dash = harness.ext_page(ctx, ext)

        # ---- 1. GovDeals off by default: no background read, no panel ----
        cur_sw().evaluate("""(e) => GHStore.put({ id: 'govdeals:4321-1001', site: 'govdeals', key: '4321-1001',
            url: 'https://www.govdeals.com/en/asset/4321/1001', title: 'Test truck',
            price: 900, myMaxBid: 1000, endsAt: e, watched: true, lastChecked: Date.now() })""", ends)
        dash.evaluate("(u) => chrome.runtime.sendMessage({ type: 'saveSearch', search: { name: 'GD Trucks', url: u, maxPrice: null } })",
                      "https://www.govdeals.com" + GD_SEARCH)
        time.sleep(2)   # a hidden-tab search check would run here if alerts were on
        r_off = dash.evaluate("() => chrome.runtime.sendMessage({ type: 'checkNow' })")
        out["off_check"] = {"reply": r_off, "notes": notes(),
                            "price": (cur_sw().evaluate("() => GHStore.get('govdeals:4321-1001')") or {}).get("price")}
        pg_off = ctx.new_page()
        pg_off.goto("https://www.govdeals.com/en/asset/4321/1002")
        pg_off.wait_for_timeout(1500)
        out["off_panel"] = pg_off.query_selector("#gh-panel") is not None
        pg_off.close()

        # ---- 2. GovDeals turned on in Settings: page features work ----
        cur_sw().evaluate("""() => chrome.storage.local.get('settings').then(r => chrome.storage.local.set({
            settings: { ...r.settings, enabledSites: [...new Set([...(r.settings.enabledSites || []), 'govdeals'])] } }))""")
        time.sleep(0.3)
        pg = ctx.new_page()
        pg.goto("https://www.govdeals.com/en/asset/4321/1002")
        pg.wait_for_selector("#gh-panel .gh-watch", timeout=20000)
        pg.click("#gh-panel .gh-watch")
        pg.wait_for_function("() => /Watching/.test(document.querySelector('#gh-panel .gh-watch').textContent)", timeout=10000)
        pg.fill("#gh-panel .gh-note", "check the casters")
        time.sleep(1.5)
        pg.fill("#gh-panel .gh-mybid", "25"); pg.dispatch_event("#gh-panel .gh-mybid", "change")
        time.sleep(1)
        out["panel_record"] = cur_sw().evaluate("() => GHStore.get('govdeals:4321-1002')")
        pg.goto("https://www.govdeals.com" + GD_SEARCH)
        pg.wait_for_function("() => [...document.querySelectorAll('.gh-badge')].some(b => b.textContent.includes('casters'))", timeout=20000)
        out["badges"] = pg.evaluate("() => [...document.querySelectorAll('.gh-badge')].map(b => b.textContent)")

        # M3.2 manual bid capture. LOCAL FAKE PAGE ONLY (FakeSite): no real bid exists.
        pg.goto("https://www.govdeals.com/en/asset/4321/1001")
        pg.wait_for_selector("#gh-panel", timeout=20000)
        pg.fill("#bid-box-input-bid-amount", "1300")
        pg.click("#btnPostBid")
        pg.click("#btnAcceptbid")
        time.sleep(1.5)
        out["manual_bid_record"] = cur_sw().evaluate("() => GHStore.get('govdeals:4321-1001')")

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

        # ---- 3. GSA Auctions (on by default, alerts allowed): background checks ----
        cur_sw().evaluate(HOOK)
        dash.evaluate("(u) => chrome.runtime.sendMessage({ type: 'saveSearch', search: { name: 'GSA Trucks', url: u, maxPrice: null } })",
                      "https://www.gsaauctions.gov" + GSA_SEARCH)
        time.sleep(8)   # saveSearch runs its first (silent) check in a hidden tab
        out["after_save"] = notes()

        # Watch a GSA lot with My bid $1,000 (price on the page is $1,500).
        cur_sw().evaluate("""(e) => GHStore.put({ id: 'gsaauctions:101', site: 'gsaauctions', key: '101',
            url: 'https://www.gsaauctions.gov/auctions/preview/101', title: 'GSA truck',
            price: 900, myMaxBid: 1000, endsAt: e, watched: true, lastChecked: Date.now() })""", ends)
        r1 = dash.evaluate("() => chrome.runtime.sendMessage({ type: 'checkNow' })")
        time.sleep(0.5)   # notify() is async: let it post to the notifications stub
        n1 = notes()
        out["check1"] = {"reply": r1, "notes": n1}
        site.pages[GSA_SEARCH] = gsa_results([(501, "Existing truck", 50), (502, "Brand New Listing", 75)], ends)
        r2 = dash.evaluate("() => chrome.runtime.sendMessage({ type: 'checkNow' })")
        time.sleep(0.5)
        n2 = notes()
        out["check2"] = {"reply": r2, "notes": n2[len(n1):]}
        out["watch_item"] = cur_sw().evaluate("() => GHStore.get('gsaauctions:101')")
        out["badge"] = cur_sw().evaluate("() => chrome.action.getBadgeText({})")

        # M3.4 settle after close: bid on a lot that has closed, not high bidder -> lost.
        cur_sw().evaluate(HOOK)
        cur_sw().evaluate("""(e) => GHStore.put({ id: 'gsaauctions:102', site: 'gsaauctions', key: '102',
            url: 'https://www.gsaauctions.gov/auctions/preview/102', title: 'GSA closed lot', price: 500, myMaxBid: 600,
            status: 'bidding', endsAt: e, watched: true, lastChecked: e - 600000 })""", closed)
        before = len(notes())
        dash.evaluate("() => chrome.runtime.sendMessage({ type: 'checkNow' })")
        time.sleep(0.5)
        out["settled"] = cur_sw().evaluate("() => GHStore.get('gsaauctions:102')")
        out["settle_notes"] = notes()[before:]

        ctx.close(); site.close()

    t1 = [n["title"] for n in out["check1"]["notes"]]
    t2 = [n["title"] for n in out["check2"]["notes"]]
    checks = {
        "GovDeals off: Check now sends no alert": out["off_check"]["notes"] == [],
        "GovDeals off: listing not read in the background": out["off_check"]["price"] == 900,
        "GovDeals off: no panel on a listing page": out["off_panel"] is False,
        "GovDeals on: panel Watch creates a watched record": (out.get("panel_record") or {}).get("watched") is True,
        "GovDeals on: panel note saved on the record": (out.get("panel_record") or {}).get("notes") == "check the casters",
        "GovDeals on: panel My bid saved": (out.get("panel_record") or {}).get("myMaxBid") == 25,
        "GovDeals on: results badge shows star and note": any("★" in b and "casters" in b for b in out.get("badges", [])),
        "GovDeals on: manual bid recorded (source manual, 1300)": any(
            b.get("amount") == 1300 and b.get("source") == "manual"
            for b in (out.get("manual_bid_record") or {}).get("myBids", [])),
        "account page import sets statuses": (out.get("acct") or {}).get("res", {}).get("imported") == 3
            and [out["acct"].get(k) for k in "abc"] == ["winning", "outbid", "bidding"],
        "no alert when the search is first saved": out["after_save"] == [],
        "outbid alert on first check": t1.count("Outbid") == 1,
        "no search alert on first check (nothing new)": not any("new:" in t for t in t1),
        "outbid not repeated on second check": "Outbid" not in t2,
        "one search alert for the new card": [t for t in t2 if "new:" in t] == ["1 new: GSA Trucks"],
        "alert names the new listing": any("Brand New Listing" in n["message"] for n in out["check2"]["notes"]),
        "watchlist price refreshed from page": (out.get("watch_item") or {}).get("price") == 1500,
        "badge shows 1 new": out["badge"] == "1",
        "closed lot settles to lost with final price": (out.get("settled") or {}).get("status") == "lost"
            and (out.get("settled") or {}).get("finalPrice") == 777,
        "lost notification sent": any(n["title"] == "Lost" for n in out.get("settle_notes", [])),
        "status history recorded": any(h.get("to") == "lost" for h in (out.get("settled") or {}).get("history", [])),
    }
    for k, v in checks.items():
        print(("PASS " if v else "FAIL ") + k)
        ok &= v
    if not ok:
        print(json.dumps(out, indent=1, default=str))
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
