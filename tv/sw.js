/* TV-Seite (C211): macht aus den Teilstücken vom Handy eine gewöhnliche Videoadresse (/tv/strom/<nr>).
   So kann der Fernseher spulen und lange Videos abspielen, ohne sie ganz zu laden. Gespeichert wird nichts. */
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", function (e) {
  var m = /^\/tv\/strom\/(\d+)$/.exec(new URL(e.request.url).pathname);
  if (m) e.respondWith(stueck(e, +m[1]).catch(function () { return new Response("", { status: 503 }); }));
});
async function stueck(e, nr) {
  var von = +((/bytes=(\d+)-/.exec(e.request.headers.get("range") || "") || [])[1] || 0);
  var seite = e.clientId ? await self.clients.get(e.clientId) : null;
  if (!seite) seite = (await self.clients.matchAll({ type: "window" })).filter(function (c) { return /\/tv\//.test(c.url); })[0];
  if (!seite) throw new Error("keine Seite");
  var a = await new Promise(function (ok, nein) {
    var k = new MessageChannel(), uhr = setTimeout(function () { nein(new Error("Zeit")); }, 45000);
    k.port1.onmessage = function (n) { clearTimeout(uhr); if (n.data.fehler) nein(new Error(n.data.fehler)); else ok(n.data); };
    seite.postMessage({ nr: nr, von: von }, [k.port2]);
  });
  return new Response(a.daten, { status: 206, headers: { "Content-Type": a.typ, "Accept-Ranges": "bytes", "Cache-Control": "no-store",
    "Content-Length": String(a.daten.byteLength), "Content-Range": "bytes " + a.von + "-" + (a.von + a.daten.byteLength - 1) + "/" + a.ganz } });
}