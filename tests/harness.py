"""Shared Playwright helpers for GavelHawk browser tests.

OFFLINE ONLY. `FakeSite` is a local HTTPS server, and the browser is launched
with --host-resolver-rules that send www.govdeals.com, maestro.lqdt1.com and
api.zippopotam.us to it (other govdeals/lqdt1 hosts fail to resolve). That
applies browser-wide, including tabs the extension opens itself with
chrome.tabs.create, which Playwright's page.route does NOT cover (found
2026-11-30). Nothing in these tests can reach the live site or place a bid.
"""
import datetime, json, pathlib, ssl, tempfile, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = pathlib.Path(__file__).resolve().parent.parent
FIX = ROOT / "tests" / "fixtures"

# Fetches GovDeals' app makes on a listing; pagehook.js forwards their responses.
_PAGE_FETCH = """<script>
(function () {
  var m = location.pathname.match(/asset\\/(\\d+)\\/(\\d+)/);
  if (!m) return;
  fetch("https://maestro.lqdt1.com/buyers/servertimestamp").catch(function () {});
  fetch("https://maestro.lqdt1.com/bids/bidbox/GD/" + m[1] + "/" + m[2] + "/0").catch(function () {});
})();
</script>"""


FAKE_HOSTS = ["www.govdeals.com", "govdeals.com", "www.gsaauctions.gov", "gsaauctions.gov",
              "maestro.lqdt1.com", "api.zippopotam.us"]


def launch(p, tmp, headless=True, site=None):
    args = [f"--disable-extensions-except={ROOT}", f"--load-extension={ROOT}"]
    if site:
        rules = ", ".join(f"MAP {h} 127.0.0.1:{site.port}" for h in FAKE_HOSTS)
        rules += ", MAP *.lqdt1.com ~NOTFOUND, MAP *.govdeals.com ~NOTFOUND"
        args += [f"--host-resolver-rules={rules}", "--ignore-certificate-errors"]
    ctx = p.chromium.launch_persistent_context(
        tmp, headless=headless, channel="chromium",  # full Chromium: headless shell has no extensions
        args=args, ignore_https_errors=True)
    sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker", timeout=15000)
    ext_id = sw.url.split("/")[2]
    # Wait for onInstalled to write default settings.
    for _ in range(50):
        if sw.evaluate("() => chrome.storage.local.get('settings').then(r => !!r.settings)"):
            break
        time.sleep(0.1)
    return ctx, sw, ext_id


def current_sw(ctx):
    """The live service worker (it changes after a restart)."""
    return ctx.service_workers[-1] if ctx.service_workers else ctx.wait_for_event("serviceworker", timeout=15000)


def _self_signed(dirpath):
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.x509.oid import NameOID
    key = ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "gavelhawk-fixture")])
    now = datetime.datetime.now(datetime.timezone.utc)
    cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key())
            .serial_number(x509.random_serial_number()).not_valid_before(now - datetime.timedelta(days=1))
            .not_valid_after(now + datetime.timedelta(days=2))
            .add_extension(x509.SubjectAlternativeName([x509.DNSName(h) for h in FAKE_HOSTS]), False)
            .sign(key, hashes.SHA256()))
    c, k = pathlib.Path(dirpath, "c.pem"), pathlib.Path(dirpath, "k.pem")
    c.write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    k.write_bytes(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                    serialization.NoEncryption()))
    return str(c), str(k)


def _iso(ms, frac=False):
    t = time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(ms / 1000))
    return t + (".%03d" % (ms % 1000) if frac else "") + "Z"


class FakeSite:
    """Local HTTPS stand-in for GovDeals: listing fixtures with a controllable
    close time and server clock.

    add_lot("4321-1001", ends_at_ms)   ends_at_ms is on the server clock.
    skew_ms: server clock minus real clock.
    """

    def __init__(self, skew_ms=0):
        self.lots = {}
        self.pages = {}      # exact path (with query) -> html, e.g. search results
        self.skew_ms = skew_ms
        self.hits = []
        site = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_GET(self):
                code, ctype, body = site.respond(self.headers.get("Host", ""), self.path)
                data = body.encode("utf-8")
                self.send_response(code)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Access-Control-Allow-Origin", "*")
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(data)

        self._tmp = tempfile.mkdtemp()
        cert, key = _self_signed(self._tmp)
        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), H)
        sslctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        sslctx.load_cert_chain(cert, key)
        self.httpd.socket = sslctx.wrap_socket(self.httpd.socket, server_side=True)
        self.port = self.httpd.server_address[1]
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()

    def close(self):
        self.httpd.shutdown()

    def add_lot(self, key, ends_at_ms, fixture="govdeals/listing.html", price=None):
        self.lots[key] = {"ends_at_ms": ends_at_ms, "fixture": fixture, "price": price}

    def respond(self, host, path):
        self.hits.append(host + path)
        host = host.split(":")[0]
        if "servertimestamp" in path:
            return 200, "application/json", json.dumps(
                {"serverUtcDateTime": _iso(int(time.time() * 1000 + self.skew_ms), frac=True)})
        if "/bidbox/" in path:
            parts = path.split("/bidbox/")[1].split("/")
            lot = self.lots.get(f"{parts[1]}-{parts[2]}") if len(parts) > 2 else None
            if not lot:
                return 404, "application/json", "{}"
            return 200, "application/json", json.dumps(
                {"assetAuctionEndDateUTC": _iso(lot["ends_at_ms"]), "autoExtensionCount": 0})
        if host.endswith("gsaauctions.gov") and path in self.pages:
            return 200, "text/html", self.pages[path]
        if host.endswith("govdeals.com") and path in self.pages:
            return 200, "text/html", self.pages[path]
        if host.endswith("govdeals.com") and "/asset/" in path:
            key = "-".join(path.split("/asset/")[1].split("?")[0].split("/")[:2])
            lot = self.lots.get(key)
            if not lot:
                return 404, "text/html", "no such fixture lot"
            html = (FIX / lot["fixture"]).read_text(encoding="utf-8")
            # Page timer shows the close to the minute, in ET (fixed EST offset).
            t = time.gmtime(lot["ends_at_ms"] / 1000 - 5 * 3600)
            stamp = time.strftime("%b %d, %Y %I:%M %p", t).replace(" 0", " ") + " EST"
            html = html.replace("21h50m(Nov 21, 2026 12:22 PM EST)", "1m(" + stamp + ")")
            if lot.get("price") is not None:
                html = html.replace("$1,236.00 USD (10 Bids)", "${:,.2f} USD (11 Bids)".format(lot["price"]))
            html = html.replace("</body>", _PAGE_FETCH + "</body>")
            return 200, "text/html", html
        return 404, "text/plain", "not in fixture site"


def ext_page(ctx, ext_id, path="src/dashboard/dashboard.html"):
    pg = ctx.new_page()
    pg.goto(f"chrome-extension://{ext_id}/{path}")
    return pg
