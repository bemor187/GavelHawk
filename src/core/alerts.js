// New-match alerts for saved searches. Pure helpers, no I/O; plain script like
// the other core files. The background worker finds the fresh lots
// (checkSearches / checkCrossSearch); this decides what to keep and whether to
// send a notification.
(function () {
  if (globalThis.GHAlerts) return;
  const KEEP = 25;   // newest matches kept per saved search, for the dashboard list

  // A search alerts unless you muted it (alert: false) or turned off new-match
  // notifications in Settings.
  const wantsNotify = (srch, s) => srch.alert !== false && s?.notifyNewMatches !== false;

  // Add fresh lots to a saved search: newest first, no repeats by url, capped.
  // Returns a new search object; the caller saves it.
  function remember(srch, fresh, now = Date.now()) {
    if (!fresh || !fresh.length) return srch;
    const add = fresh.filter((r) => r && r.url).map((r) => ({
      url: r.url, title: r.title || "", price: r.price ?? null, site: r.site || null,
      endsAt: r.endsAt ?? null, location: r.location || "", miles: r.miles ?? null, at: now
    }));
    const seen = new Set(), list = [];
    for (const it of [...add, ...(srch.newItems || [])]) {
      if (seen.has(it.url)) continue;
      seen.add(it.url); list.push(it);
    }
    return { ...srch, newItems: list.slice(0, KEEP), newCount: (srch.newCount || 0) + add.length };
  }

  // Notification text for fresh lots, or null when nothing should be sent.
  function message(srch, fresh, s, money = (n) => "$" + n) {
    if (!fresh || !fresh.length || !wantsNotify(srch, s)) return null;
    const top = fresh[0];
    return { title: `${fresh.length} new: ${srch.name}`,
      body: `${top.title}${top.price != null ? " — " + money(top.price) : ""}` +
        (fresh.length > 1 ? `\n+${fresh.length - 1} more in your dashboard` : "") };
  }

  globalThis.GHAlerts = { KEEP, wantsNotify, remember, message };
})();
