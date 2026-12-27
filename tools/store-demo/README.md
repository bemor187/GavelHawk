# Store screenshot demo

`python3 tools/store-demo/build.py . docs/store/dashboard-demo.html` builds one HTML page from the
real dashboard code with a stand-in for Chrome's extension APIs (`stub.js`) and made-up sample lots
kept in memory (`memstore.js`). It exists only to take Web Store screenshots of the dashboard; it is
not packed into the extension.
