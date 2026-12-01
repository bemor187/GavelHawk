// Dashboard query engine (src/core/query.js) at 5,000 generated records:
// every filter, in both show and hide mode, alone and in pairs, checked
// against a naive reference implementation; search speed; stats; CSV round trip.
module.exports = ({ test, assert, loadScripts }) => {
  const { GHQuery: Q, GHStore } = loadScripts(["src/core/store.js", "src/core/query.js"]);
  const { generate } = require("../lib/gen-records");
  const NOW = 1796000000000;
  // Through makeRecord, so keywords exist like in the real store.
  const recs = generate(5000, 42, NOW).map((r) => GHStore.makeRecord(r));
  const ix = Q.buildIndex(recs);

  // ---------- naive reference ----------
  const words = (s) => String(s || "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const hay = (r) => [r.title, r.notes, r.location, r.category, r.site, ...(r.tags || []), ...(r.keywords || [])].flatMap(words);
  const eff = (r) => (r.finalPrice != null ? r.finalPrice : r.price);
  const COND = {
    site: (r, f) => f.values.includes(r.site),
    status: (r, f) => f.values.includes(r.status),
    category: (r, f) => f.values.map((x) => x.toLowerCase()).includes(String(r.category).toLowerCase()),
    tag: (r, f) => (r.tags || []).some((t) => f.values.map((x) => x.toLowerCase()).includes(t.toLowerCase())),
    price: (r, f) => eff(r) != null && (f.min == null || eff(r) >= f.min) && (f.max == null || eff(r) <= f.max),
    ends: (r, f) => r.endsAt != null && (f.from == null || r.endsAt >= f.from) && (f.to == null || r.endsAt <= f.to),
    miles: (r, f) => r.miles != null && (f.max == null || r.miles <= f.max)
  };
  function naive(q) {
    const toks = words(q.text);
    return recs.filter((r) => {
      if (!q.showHidden && r.hidden) return false;
      if (q.watchedOnly && !r.watched) return false;
      if (toks.length) { const h = hay(r); if (!toks.every((t) => h.some((w) => w.startsWith(t)))) return false; }
      for (const [k, f] of Object.entries(q.filters || {})) { const m = COND[k](r, f); if (f.mode === "hide" ? m : !m) return false; }
      return true;
    }).map((r) => r.id).sort();
  }
  const ids = (q) => Array.from(Q.run(ix, q).rows, (r) => r.id).sort();

  const SAMPLE = {
    site: { values: ["allsurplus"] },
    status: { values: ["won", "lost"] },
    category: { values: ["Trucks", "boats"] },
    tag: { values: ["project"] },
    price: { min: 1000, max: 5000 },
    ends: { from: NOW - 30 * 86400000, to: NOW + 3 * 86400000 },
    miles: { max: 80 }
  };

  test("5,000 records: every filter alone, show and hide, matches the reference", () => {
    assert.equal(recs.length, 5000);
    for (const [k, f] of Object.entries(SAMPLE))
      for (const mode of ["show", "hide"]) {
        const q = { filters: { [k]: { ...f, mode } }, showHidden: true };
        const got = ids(q), want = naive(q);
        assert.deepEqual(got, want, `${k}/${mode}`);
        assert.ok(want.length > 0 && want.length < 5000, `${k}/${mode} should be a real subset (${want.length})`);
      }
  });

  test("5,000 records: every pair of filters x modes x hidden/watched toggles", () => {
    const keys = Object.keys(SAMPLE);
    let combos = 0;
    for (let i = 0; i < keys.length; i++)
      for (let j = i + 1; j < keys.length; j++)
        for (const m1 of ["show", "hide"]) for (const m2 of ["show", "hide"])
          for (const showHidden of [false, true]) for (const watchedOnly of [false, true]) {
            const q = { filters: { [keys[i]]: { ...SAMPLE[keys[i]], mode: m1 }, [keys[j]]: { ...SAMPLE[keys[j]], mode: m2 } }, showHidden, watchedOnly };
            assert.deepEqual(ids(q), naive(q), JSON.stringify(q));
            combos++;
          }
    assert.equal(combos, 21 * 4 * 4);
  });

  test("text search: prefix AND matching across title/notes/location/tags", () => {
    for (const text of ["ford", "ford truck", "joh dee", "rust", "winona", "project", "2001 chev", "zzzz", "  "]) {
      const q = { text, showHidden: true };
      assert.deepEqual(ids(q), naive(q), text);
    }
    assert.equal(Q.run(ix, { text: "zzzz" }).rows.length, 0);
    assert.ok(Q.run(ix, { text: "ford" }).rows.every((r) => /ford/i.test(r.title)));
  });

  test("text + all filters together", () => {
    const filters = Object.fromEntries(Object.entries(SAMPLE).map(([k, f]) => [k, { ...f, mode: k === "status" ? "hide" : "show" }]));
    filters.site = { values: ["govdeals"], mode: "show" };
    filters.category = { values: ["Trucks", "Vehicles", "Heavy Equipment"], mode: "show" };
    const q = { text: "truck", filters, showHidden: false };
    assert.deepEqual(ids(q), naive(q));
  });

  test("speed: search + filters under 200 ms at 5,000 records", () => {
    const t0 = Date.now();
    const ix2 = Q.buildIndex(recs);
    const buildMs = Date.now() - t0;
    const qs = ["f", "ford", "ford truck 20", "office chairs", "check rust"].map((text) => ({ text, filters: { status: { mode: "hide", values: ["ended"] }, price: { mode: "show", min: 10 } } }));
    let worst = 0;
    for (const q of qs) { const s = Date.now(); Q.run(ix2, q); worst = Math.max(worst, Date.now() - s); }
    const s = Date.now(); Q.run(ix2, {}); worst = Math.max(worst, Date.now() - s);
    console.log(`       index build ${buildMs} ms, worst query ${worst} ms`);
    assert.ok(worst < 200, `worst query ${worst} ms`);
  });

  test("sorting", () => {
    const asc = Q.run(ix, { sort: { key: "price", dir: "asc" }, showHidden: true }).rows.map(eff);
    for (let i = 1; i < asc.length; i++) assert.ok(asc[i - 1] <= asc[i]);
    const desc = Q.run(ix, { sort: { key: "endsAt", dir: "desc" }, showHidden: true }).rows.map((r) => r.endsAt);
    for (let i = 1; i < desc.length; i++) assert.ok(desc[i - 1] >= desc[i]);
    for (const k of Q.SORT_KEYS) Q.run(ix, { sort: { key: k, dir: "asc" } });
  });

  test("stats: counts, won spend, win rate", () => {
    const st = Q.stats(recs);
    const won = recs.filter((r) => r.status === "won"), lost = recs.filter((r) => r.status === "lost");
    assert.equal(st.total, 5000);
    assert.equal(st.byStatus.won, won.length);
    assert.equal(st.wonSpend, won.reduce((a, r) => a + eff(r), 0));
    assert.equal(st.winRate, won.length / (won.length + lost.length));
    assert.equal(Q.stats([]).winRate, null);
  });

  test("facets list every site/status with counts", () => {
    const f = Q.facets(recs);
    assert.equal(f.site.reduce((a, x) => a + x.count, 0), 5000);
    assert.deepEqual(Array.from(f.status, (x) => x.value).sort(), ["bidding", "ended", "lost", "outbid", "watching", "winning", "won"]);
  });

  test("CSV round trip, including commas, quotes, newlines and formula-looking text", () => {
    const tricky = GHStore.makeRecord({ id: "govdeals:1-2", site: "govdeals", key: "1-2", url: "https://www.govdeals.com/en/asset/1/2",
      title: 'Desk, "oak", 6\'', notes: "line one\nline two", tags: ["a", "b c"], price: 12.5, endsAt: Date.UTC(2026, 0, 2, 3, 4, 5),
      status: "won", finalPrice: 15, watched: true, location: "=HYPERLINK(\"x\")" });
    const back = Q.fromCSV(Q.toCSV([tricky, ...recs.slice(0, 50)]));
    assert.equal(back.length, 51);
    const b = back[0];
    assert.equal(b.title, tricky.title);
    assert.equal(b.notes, tricky.notes);
    assert.deepEqual(Array.from(b.tags), ["a", "b c"]);
    assert.equal(b.price, 12.5);
    assert.equal(b.endsAt, tricky.endsAt);
    assert.equal(b.status, "won");
    assert.equal(b.watched, true);
    assert.equal(b.location, tricky.location, "formula guard is undone on import");
    assert.ok(Q.toCSV([tricky]).includes(`"'=HYPERLINK`), "formula-looking cells are neutralised for spreadsheets");
    assert.equal(back[1].id, recs[0].id);
    const evil = Q.fromCSV("id,url,title\ngovdeals:1-3,javascript:alert(1),x\n");
    assert.equal(evil[0].url, "", "non-http URLs are dropped on import");
    assert.equal(Q.fromCSV("not,a,gavelhawk\n1,2,3\n").length, 0);
  });
};
