# Builds one self-contained demo page of the real GavelHawk dashboard with a
# stubbed chrome.* API and made-up sample lots, for store screenshots.
import re, json, pathlib, sys
R = pathlib.Path(sys.argv[1]); out = pathlib.Path(sys.argv[2])
html = (R/"src/dashboard/dashboard.html").read_text()
css = (R/"src/dashboard/theme.css").read_text() + "\n" + (R/"src/dashboard/dashboard.css").read_text()
html = re.sub(r'<link rel="stylesheet" href="theme.css">\s*<link rel="stylesheet" href="dashboard.css">', "<style>\n"+css+"\n</style>", html)
prelude = (pathlib.Path(__file__).parent/"stub.js").read_text()
def inline(m):
    src = m.group(1)
    p = (R/"src/dashboard"/src).resolve()
    code = p.read_text().replace("</script", "<\\/script")
    extra = ""
    if src.endswith("core/store.js"): extra = "\n" + (pathlib.Path(__file__).parent/"memstore.js").read_text()
    return "<script>\n" + code + extra + "\n</script>"
html = re.sub(r'<script src="([^"]+)"></script>', inline, html)
html = html.replace("<head>", "<head>\n<script>\n" + prelude + "\n</script>", 1)
out.write_text(html); print(out, len(html))
