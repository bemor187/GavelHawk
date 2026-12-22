// Pickup planner (M10.5): your wins that still need collecting, by deadline,
// grouped into trips when pickups sit near each other, plus a calendar file.
// Pure helpers, no I/O; plain script like the other core files.
(function () {
  if (globalThis.GHPickup) return;
  const DAY = 864e5;

  const isWin = (r) => r.status === "won" && !r.pickedUp && !r.hidden;

  // Road-ish miles between two {lat, lon} (straight line × 1.2, as elsewhere).
  function miles(a, b) {
    if (!a || !b) return null;
    const R = 3958.8, rad = (x) => (x * Math.PI) / 180;
    const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 1.2);
  }

  // items: [{ ...record, ll: {lat, lon} | null }]. A trip is pickups within
  // groupMiles of the trip's first stop (earliest deadline first). Items with no
  // known place each get their own trip. Trips are sorted by their earliest deadline.
  function plan(items, { groupMiles = 25, home = null } = {}) {
    const byDeadline = [...items].sort((a, b) => (a.pickupBy ?? Infinity) - (b.pickupBy ?? Infinity));
    const trips = [];
    for (const it of byDeadline) {
      const trip = it.ll && trips.find((t) => t.anchor && miles(t.anchor, it.ll) <= groupMiles);
      if (trip) trip.items.push(it);
      else trips.push({ anchor: it.ll || null, items: [it] });
    }
    return trips.map((t) => ({
      items: t.items,
      deadline: Math.min(...t.items.map((x) => x.pickupBy ?? Infinity)),
      milesFromHome: home && t.anchor ? miles(home, t.anchor) : null,
      where: t.items[0].location || t.items[0].zip || ""
    })).map((t) => ({ ...t, deadline: Number.isFinite(t.deadline) ? t.deadline : null }))
      .sort((a, b) => (a.deadline ?? Infinity) - (b.deadline ?? Infinity));
  }

  // ---------- calendar (.ics) ----------
  const esc = (s) => String(s ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  const ymd = (ms) => { const d = new Date(ms); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`; };
  const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  // Lines over 75 characters continue on the next line after a space (RFC 5545).
  const fold = (line) => { const out = []; let l = line; while (l.length > 75) { out.push(l.slice(0, 75)); l = " " + l.slice(75); } out.push(l); return out.join("\r\n"); };

  // One all-day event on each win's deadline day, with a reminder the day before.
  // Wins without a deadline are left out (the dashboard asks you to set one).
  function ics(items, now = Date.now()) {
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//GavelHawk//Pickup planner//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
    let n = 0;
    for (const it of items) {
      if (it.pickupBy == null) continue;
      n++;
      lines.push("BEGIN:VEVENT", `UID:${esc(String(it.id).replace(/[^A-Za-z0-9:._-]/g, "_"))}@gavelhawk`, `DTSTAMP:${stamp(now)}`,
        `DTSTART;VALUE=DATE:${ymd(it.pickupBy)}`, `DTEND;VALUE=DATE:${ymd(it.pickupBy + DAY)}`,
        `SUMMARY:${esc("Pickup deadline: " + (it.title || "auction win"))}`,
        ...(it.location ? [`LOCATION:${esc(it.location)}`] : []),
        `DESCRIPTION:${esc([it.url, it.finalPrice != null ? "Won for $" + it.finalPrice : "", it.pickupBySource === "page" ? "Deadline read from the listing: check it there." : ""].filter(Boolean).join("\n"))}`,
        "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc("Pick up " + (it.title || "your win") + " by tomorrow")}`, "TRIGGER:-P1D", "END:VALARM",
        "END:VEVENT");
    }
    lines.push("END:VCALENDAR");
    return { text: lines.map(fold).join("\r\n") + "\r\n", count: n };
  }

  globalThis.GHPickup = { isWin, miles, plan, ics };
})();
