// Store build policy (2026-12-27): GavelHawk follows each auction site's terms.
// See docs/bidding-terms.md. If one of these fails, a change gave a site more
// automation than its terms allow; read the terms again before relaxing a test.
module.exports = ({ test, assert, loadScripts }) => {
  const fs = require("fs"), path = require("path");
  const ROOT = path.join(__dirname, "..", "..");
  const SITES = path.join(ROOT, "src", "sites");
  const ids = fs.readdirSync(SITES).filter((d) => fs.existsSync(path.join(SITES, d, "site.json")));
  const ALL = ["src/shared/cost.js", "src/sites/registry.js", "src/sites/generic.js", ...ids.map((d) => `src/sites/${d}/adapter.js`)];
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
  // The only site whose terms (read 2026-12-21) have no clause against bidding tools.
  const FULL = ["gsaauctions"];

  test("store policy: only GSA Auctions gets background checks, timed bids or snipes", () => {
    const { GHSites } = loadScripts(ALL);
    for (const s of GHSites.all()) {
      const full = FULL.includes(s.id);
      assert.equal(!!s.capabilities.alerts, full, s.id + " alerts");
      assert.equal(!!s.capabilities.snipe, full, s.id + " snipe");
      assert.equal(GHSites.canBid(s, "at", { bidSites: [s.id] }), full, s.id + " set-time bid");
      assert.equal(!!s.capabilities.account, false, s.id + " account-page import");
    }
    assert.deepEqual([...GHSites.all().filter((s) => s.capabilities.bid).map((s) => s.id)].sort(), ["bidspotter", "gsaauctions", "publicsurplus"]);
  });

  test("store policy: no background search on any site; Search opens a tab you look at", () => {
    const { GHSites } = loadScripts(ALL);
    for (const s of GHSites.all()) {
      const m = GHSites.searchMode(s);
      assert.ok(m === null || m === "visible", `${s.id} search mode ${m}`);
    }
    assert.ok(!manifest.permissions.includes("offscreen"), "no fetch-mode site, so no offscreen permission");
  });

  test("store policy: every site says in Settings what GavelHawk does there and why", () => {
    const { GHSites } = loadScripts(ALL);
    for (const s of GHSites.all()) assert.ok(s.termsNote && s.termsNote.length > 20, s.id);
  });

  test("store policy: ShopGoodwill and the GovDeals page hook are out of the build", () => {
    const hosts = manifest.host_permissions.join(" ");
    assert.ok(!/shopgoodwill/i.test(hosts), "ShopGoodwill's terms name unauthorized browser extensions");
    assert.ok(!manifest.content_scripts.some((c) => c.world === "MAIN"), "no script in a site's own page world");
    assert.ok(manifest.description.length <= 132, "Web Store limit: 132 characters");
  });

  test("store policy: GovDeals and AllSurplus start off", () => {
    const { GH } = loadScripts(ALL);
    const d = GH.cleanSettings(undefined);
    for (const id of ["govdeals", "allsurplus"]) assert.ok(!GH.siteEnabled(id, d), id);
  });
};
