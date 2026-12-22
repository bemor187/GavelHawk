// M10.5 pickup planner and M10.6 uShip shipping-quote link.
module.exports = ({ test, assert, loadScripts, loadPage }) => {
  const { GHPickup } = loadScripts(["src/core/pickup.js"]);
  const { GH } = loadScripts(["src/shared/cost.js"]);
  const ctx = loadScripts(["src/sites/registry.js", "src/sites/generic.js"]);
  const { GHGeneric } = ctx;
  const close = Date.UTC(2026, 11, 18, 17, 0);   // Fri Dec 18 2026

  test("pickup deadline: last date of a range, by-date, N days after close", () => {
    const range = GHGeneric.pickupDeadline("Dec 28, 2026 - Dec 30, 2026 9 AM - 3 PM", close);
    assert.equal(new Date(range).getUTCDate(), 30);
    const by = GHGeneric.pickupDeadline("Must be removed by January 5, 2027", close);
    assert.equal(new Date(by).getUTCMonth(), 0);
    assert.equal(GHGeneric.pickupDeadline("within 5 days", close), close + 5 * 864e5);
    const biz = new Date(GHGeneric.pickupDeadline("within 3 business days of close", close));
    assert.equal(biz.getDay(), 3, "Fri + 3 business days = Wed");
    assert.equal(GHGeneric.pickupDeadline("12/22/2026", close) > close, true);
  });

  test("pickup deadline: no date, or a date before the close, is no deadline", () => {
    assert.equal(GHGeneric.pickupDeadline("By appointment", close), null);
    assert.equal(GHGeneric.pickupDeadline("Dec 1, 2026", close), null);
    assert.equal(GHGeneric.pickupDeadline("", close), null);
  });

  test("pickup deadline is read from a listing page by its label", () => {
    const page = loadPage("govdeals/listing.html", "https://www.govdeals.com/en/asset/4321/1001", ["src/sites/registry.js", "src/sites/generic.js"]);
    page.document.body.insertAdjacentHTML?.("beforeend", "");
    // minidom may lack insertAdjacentHTML; build the label by hand.
    const dl = page.document.createElement("div");
    const lab = page.document.createElement("strong"); lab.textContent = "Removal Deadline:";
    const val = page.document.createElement("span"); val.textContent = "Dec 30, 2026 3:00 PM";
    dl.appendChild(lab); dl.appendChild(val); page.document.body.appendChild(dl);
    const ms = page.GHGeneric.pickupByOnPage(close, page.document);
    assert.equal(new Date(ms).getUTCDate(), 30);
  });

  test("planner: wins only, grouped by distance, soonest deadline first", () => {
    const a = { lat: 27.45, lon: -80.33 }, near = { lat: 27.5, lon: -80.35 }, far = { lat: 28.54, lon: -81.38 };
    assert.equal(GHPickup.isWin({ status: "won" }), true);
    assert.equal(GHPickup.isWin({ status: "won", pickedUp: 1 }), false);
    assert.equal(GHPickup.isWin({ status: "winning" }), false);
    const trips = GHPickup.plan([
      { id: "1", status: "won", pickupBy: 300, ll: a, location: "Fort Pierce, FL" },
      { id: "2", status: "won", pickupBy: 100, ll: far, location: "Orlando, FL" },
      { id: "3", status: "won", pickupBy: 200, ll: near },
      { id: "4", status: "won", pickupBy: null, ll: null }
    ], { groupMiles: 25, home: a });
    assert.equal(trips.length, 3);
    assert.equal(trips[0].items[0].id, "2");
    assert.equal(trips[1].items.map((x) => x.id).join(","), "3,1");
    assert.equal(trips[1].deadline, 200);
    assert.ok(trips[0].milesFromHome > 100);
    assert.equal(trips[2].deadline, null);
  });

  test("calendar: one all-day event per deadline, escaped, folded, with a reminder", () => {
    const r = GHPickup.ics([
      { id: "govdeals:1-2", title: "Truck; F-150, white", pickupBy: Date.UTC(2026, 11, 30, 17), location: "Fort Pierce, FL", url: "https://x/1", finalPrice: 900 },
      { id: "x:9", title: "No date", pickupBy: null }
    ], Date.UTC(2026, 11, 22));
    assert.equal(r.count, 1);
    assert.match(r.text, /BEGIN:VCALENDAR\r\n/);
    assert.match(r.text, /DTSTART;VALUE=DATE:20261230/);
    assert.match(r.text, /DTEND;VALUE=DATE:20261231/);
    assert.match(r.text, /SUMMARY:Pickup deadline: Truck\\; F-150\\, white/);
    assert.match(r.text, /TRIGGER:-P1D/);
    assert.ok(r.text.split("\r\n").every((l) => l.length <= 75));
    assert.equal((r.text.match(/BEGIN:VEVENT/g) || []).length, 1);
  });

  test("uShip link: https on uship.com only, hidden until set, off on some sites", () => {
    assert.equal(GH.cleanSettings({}).ushipLink, "");
    assert.equal(GH.shipQuoteLink(GH.cleanSettings({}), "govdeals"), null);
    const s = GH.cleanSettings({ ushipLink: "https://www.uship.com/?ref=abc" });
    assert.equal(GH.shipQuoteLink(s, "govdeals"), "https://www.uship.com/?ref=abc");
    assert.equal(GH.shipQuoteLink(s, "municibid"), null);
    assert.equal(GH.shipQuoteLink(s, "liveauctioneers"), null);
    assert.equal(GH.shipQuoteLink({ ...s, showShipQuote: false }, "govdeals"), null);
    for (const bad of ["http://www.uship.com/x", "https://uship.com.evil.example/x", "javascript:alert(1)", "https://user:pw@uship.com/", "https://evil.example/?u=uship.com"])
      assert.equal(GH.cleanSettings({ ushipLink: bad }).ushipLink, "", bad);
  });

  test("sponsor slot: hidden until a link is set, then shown with the disclosure", async () => {
    const mk = (settings) => {
      const page = loadPage("govdeals/listing.html", "chrome-extension://test/src/dashboard/dashboard.html", ["src/shared/cost.js"]);
      const el = page.document.createElement("aside");
      el.setAttribute("id", "gh-sponsor"); el.setAttribute("hidden", "");
      page.document.body.appendChild(el);
      page.chrome.storage.local.set({ settings });
      return { page, el };
    };
    const run = async (settings) => {
      const { page, el } = mk(settings);
      const vm = require("vm"), fs = require("fs"), path = require("path");
      vm.runInContext(fs.readFileSync(path.join(__dirname, "../../src/shared/sponsor.js"), "utf8"), page);
      await page.GHSponsor.render();
      return el;
    };
    const off = await run({});
    assert.equal(off.hidden, true, "off: " + off.innerHTML);
    const on = await run({ ushipLink: "https://www.uship.com/?ref=abc" });
    assert.equal(on.hidden, false);
    assert.match(on.innerHTML, /Sponsored/);
    assert.match(on.innerHTML, /Affiliate link/);
    assert.match(on.innerHTML, /rel="noopener sponsored"/);
    const muted = await run({ ushipLink: "https://www.uship.com/?ref=abc", showShipQuote: false });
    assert.equal(muted.hidden, true, "muted: " + muted.innerHTML);
  });
};
