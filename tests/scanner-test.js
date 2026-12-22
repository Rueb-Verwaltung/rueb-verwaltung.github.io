// Büro: Scanner mit Live-Kamera (C133/C108) – ganzer Weg mit nachgestellter Kamera: Blatt 1 → automatisch aufgenommen → Blatt 2 → automatisch,
// Seitenübersicht, Ordnervorschlag, NICHTS im OneDrive vor der Bestätigung, danach genau eine Datei im bestätigten Ordner, nichts im Gerätespeicher.
// Braucht den Testserver auf Port 8780. Bilder landen in $BILDER (Standard: /tmp/scanner-bilder).
const { chromium, devices } = require("playwright"); const fs = require("fs"), path = require("path");
const AUS = process.env.BILDER || "/tmp/scanner-bilder"; fs.mkdirSync(AUS, { recursive: true });
let ok = true; const pruef = (n, b, info) => { console.log((b ? "OK   " : "FEHL ") + n); if (!b) { ok = false; if (info !== undefined) console.log("     ", JSON.stringify(info).slice(0, 900)); } };
(async () => {
  // Film für die nachgestellte Kamera: leerer Tisch, Blatt 1 (gewölbt), Bewegung, Blatt 2, leer
  let b = await chromium.launch(), p = await b.newPage(); await p.goto("http://localhost:8780/scan-eingang/"); await p.addScriptTag({ path: path.join(__dirname, "scanner-szenen.js") });
  const bilder = await p.evaluate(async () => { const jp = (c) => c.toDataURL("image/jpeg", 0.8).split(",")[1], g = { W: 1440, H: 1920, tisch: "dunkel" };
    const a = SZENEN.foto({ ...g, kipp: 20, dreh: 3, welle: 0.1 }).canvas, z = SZENEN.foto({ ...g, kipp: 14, dreh: -6, voll: 0.5, saat: 3 }).canvas, l = document.createElement("canvas"); l.width = 1440; l.height = 1920; const x = l.getContext("2d"); x.fillStyle = "#34363c"; x.fillRect(0, 0, 1440, 1920); return [jp(l), jp(a), jp(z)]; });
  await b.close(); const [leer, eins, zwei] = bilder.map((s) => Buffer.from(s, "base64")), film = path.join(AUS, "kamera.mjpeg");
  fs.writeFileSync(film, Buffer.concat([...Array(20).fill(leer), ...Array(150).fill(eins), ...Array(20).fill(leer), ...Array(500).fill(zwei)]));

  b = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--use-file-for-fake-video-capture=" + film] });
  let status = { version: 1, testmodus: true, todos: {}, protokoll: [{ zeit: "2026-11-03T10:00:00Z", id: "alt1", von: "s.pdf", nach: "2026-11-02 R Wartung.pdf", ordner: "Haus/Heizung", absender: "Beispiel Haustechnik GmbH", todo: false }] };
  let stoerung = false; const hoch = []; const ctx = await b.newContext({ ...devices["Pixel 7"], permissions: ["camera"] });
  await ctx.route("https://graph.microsoft.com/**", async (r) => { const u = decodeURIComponent(r.request().url()), m = r.request().method(), json = (o, s = 200) => r.fulfill({ status: s, contentType: "application/json", body: JSON.stringify(o) });
    if (u.endsWith("/$batch")) return json({ responses: JSON.parse(r.request().postData()).requests.map((q) => ({ id: q.id, status: 404, body: {} })) });
    if (u.includes("status.json:/content") && m === "PUT") { status = JSON.parse(r.request().postData()); return json({ eTag: "s2" }); }
    if (u.includes("status.json?")) return json({ eTag: "s1", "@microsoft.graph.downloadUrl": "https://dl.test/status" });
    if (/Original\/.+:\/(content|createUpload)/.test(u) && m !== "GET" && stoerung) { stoerung = false; return json({}, 503); }
    if (/\.(pdf|jpg|png)/.test(u) && m === "PUT") { const d = r.request().postDataBuffer(), n = /root:\/(.+?):\/content/.exec(u)[1]; hoch.push({ pfad: n, d }); return json({ id: "NEU1", name: n.split("/").pop() }); }
    if (/\.(pdf|jpg|png)/.test(u) && m === "POST" && u.includes("createUploadSession")) { hoch.push({ pfad: /root:\/(.+?):\/createUpload/.exec(u)[1], teile: [] }); return json({ uploadUrl: "https://hoch.test/x" }); }
    if (/Scans\/Original:\/children/.test(u)) return json({ value: ["2026-12-20 Kamera-Scan 0915 - Foto 1.jpg", "2026-12-20 Kamera-Scan 0915 - Foto 2.jpg", "2026-12-20 Kamera-Scan 0916.jpg"].map((name, i) => ({ id: "F" + i, name, file: {} })) });
    if (u.includes("/children")) return json({ value: [] });
    const el = /root:\/([^?:]+)\?/.exec(u); if (el && m === "GET" && !/\.\w+$/.test(el[1])) return json({ id: "O-" + el[1], name: el[1], folder: {} }); if (m === "PATCH") { hoch.push({ pfad: "PATCH " + u, body: JSON.parse(r.request().postData()) }); return json({ id: "x" }); } return json({}, 404); });
  await ctx.route("https://dl.test/**", (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(status) }));
  await ctx.route("https://hoch.test/**", (r) => { const h = hoch[hoch.length - 1], d = r.request().postDataBuffer(); h.teile.push(d); h.d = Buffer.concat(h.teile); const [, e, g] = /-(\d+)\/(\d+)/.exec(r.request().headers()["content-range"]); return r.fulfill({ status: +e + 1 === +g ? 201 : 202, headers: { "access-control-allow-origin": "*" }, contentType: "application/json", body: JSON.stringify(+e + 1 === +g ? { id: "NEU1", name: h.pfad.split("/").pop() } : {}) }); });
  p = await ctx.newPage(); const fehler = []; p.on("pageerror", (e) => fehler.push(e.message)); p.on("console", (m) => { if (process.env.LAUT) console.log("  >", m.text()); });
  // Handys liefern hochkant ein hohes Bild; die nachgestellte Kamera würde es auf die angefragte Breite zuschneiden
  await p.addInitScript(() => { const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = () => g({ video: true }); localStorage.setItem("se.token", JSON.stringify({ access: "t", refresh: "r", bis: Date.now() + 3600e3, access_token: "t", refresh_token: "r", expires: Date.now() + 3600e3, ablauf: Date.now() + 3600e3 })); localStorage.setItem("se.konto", JSON.stringify({ name: "Test", mail: "t@x.test" })); });
  await p.goto("http://localhost:8780/scan-eingang/"); await p.waitForSelector("#kamera-scan", { timeout: 15000 });
  const vorher = await p.evaluate(() => Object.keys(localStorage).sort());
  await p.click("#kamera-scan"); await p.waitForSelector("#scanner[open] video");
  await p.waitForSelector(".sc-rahmen polygon:not([hidden])", { state: "attached", timeout: 20000 }).catch(async (e) => { await p.screenshot({ path: AUS + "/0-fehler.png" }); console.log(await p.evaluate(() => { const v = document.querySelector("video"); return [v?.videoWidth, v?.videoHeight, v?.readyState, v?.currentTime, document.querySelector(".sc-hinweis")?.textContent].join(" "); }), fehler); throw e; }); await p.waitForTimeout(250); await p.screenshot({ path: AUS + "/1-kamera.png" });
  await p.waitForFunction(() => /· 2$/.test(document.querySelector(".sc-stapel b")?.textContent || ""), null, { timeout: 45000 }).catch(() => {});
  await p.waitForTimeout(3500);
  const anzahl = await p.textContent(".sc-stapel b"); pruef("zwei Blätter automatisch aufgenommen, keins doppelt", /· 2$/.test(anzahl), anzahl); await p.screenshot({ path: AUS + "/2-serie.png" });
  await p.click('[data-k="fertig"]'); await p.waitForFunction(() => document.querySelectorAll(".sc-kachel img").length >= 2 && !document.querySelector(".sc-dreh"), null, { timeout: 60000 }); await p.screenshot({ path: AUS + "/3-seiten.png" });
  pruef("keine Warnung an den Seiten", (await p.$$(".sc-kachel em")).length === 0, await p.$$eval(".sc-kachel em", (l) => l.map((e) => e.textContent)));
  await p.click(".sc-kachel"); await p.waitForSelector(".sc-gross img"); await p.screenshot({ path: AUS + "/4-seite.png" });
  await p.click('[data-a="ecken"]'); await p.waitForSelector(".ks-ecke"); const e = await (await p.$(".ks-ecke")).boundingBox(); await p.mouse.move(e.x + 22, e.y + 22); await p.mouse.down(); await p.mouse.move(e.x + 24, e.y + 25); await p.screenshot({ path: AUS + "/5-ecken.png" }); await p.mouse.up();
  await p.click('[data-k="ok"]'); await p.waitForFunction(() => !document.querySelector(".sc-dreh"), null, { timeout: 60000 });
  await p.goBack(); await p.waitForTimeout(400); pruef("Zurück-Geste verwirft nichts ohne Rückfrage", await p.isVisible("#dlg2[open]"), await p.evaluate(() => [...document.querySelectorAll("dialog[open]")].map((d) => d.id)));
  await p.click("#dlg2 [data-zu]"); await p.waitForTimeout(300); pruef("Seiten nach Abbrechen noch da", (await p.$$(".sc-kachel")).length === 2);
  await p.click('[data-k="weiter"]'); await p.waitForSelector("#pform", { timeout: 90000 }); await p.waitForTimeout(400); await p.screenshot({ path: AUS + "/6-bestaetigen.png" });
  const vor = await p.evaluate(() => ({ name: document.querySelector("#p-name").value, ordner: document.querySelector("#p-ordner").value })); pruef("Ordner aus bisherigen Ablagen vorgeschlagen", vor.ordner === "Haus/Heizung", vor);
  pruef("vor der Bestätigung liegt nichts im OneDrive", hoch.length === 0, hoch.map((h) => h.pfad));
  await p.click("#p-ok"); await p.waitForTimeout(700); pruef("Testmodus: nichts abgelegt, Scan bleibt erhalten, Hinweis sichtbar", hoch.length === 0 && await p.isVisible("#pform") && /Testmodus/.test(await p.textContent(".blatt-meldung")));
  await p.evaluate(() => { S.status.testmodus = false; }); status.testmodus = false;
  await p.fill("#p-ordner", "Haus/Rechnungen"); await p.fill("#p-name", "2026-12-22 R Wartung Heizung.pdf"); stoerung = true; await p.click("#p-ok"); await p.waitForFunction(() => /fehlen noch/.test(document.querySelector(".blatt-meldung")?.textContent || ""), null, { timeout: 20000 }).catch(() => {});
  pruef("Foto-Upload gestört: Meldung, Blatt bleibt offen, PDF nur einmal", hoch.filter((h) => /\.pdf$/.test(h.pfad)).length === 1 && await p.isVisible("#pform") && await p.$eval("#p-ordner", (e) => e.readOnly), await p.textContent(".blatt-meldung"));
  await p.click("#p-ok"); await p.waitForFunction(() => !document.querySelector("dialog[open]"), null, { timeout: 20000 }).catch(() => {});
  const bild = /\.png$/.test(hoch[1]?.pfad) ? "png" : "jpg";   // die nachgestellte Kamera liefert PNG, Handys JPEG; das Originalformat bleibt
  pruef("PDF im bestätigten Ordner, Originalfotos im Unterordner „Original“ mit gleichem Namen, sonst nichts", JSON.stringify(hoch.map((h) => h.pfad.replace(/^.*?(?=Haus\/)/, ""))) === JSON.stringify(["Haus/Rechnungen/2026-12-22 R Wartung Heizung.pdf", ...[1, 2].map((n) => `Haus/Rechnungen/Original/2026-12-22 R Wartung Heizung - Foto ${n}.${bild}`)]), hoch.map((h) => h.pfad));
  const fotos = await p.evaluate((l) => l, hoch.slice(1).map((h) => [h.d?.length || 0, h.d?.[0], h.d?.[1]])); pruef("Fotos sind vollständige Bilddateien", fotos.length === 2 && fotos.every(([n, a, b]) => n > 100000 && (bild === "png" ? a === 0x89 && b === 0x50 : a === 0xff && b === 0xd8)), fotos);
  const pr = status.protokoll[status.protokoll.length - 1]; pruef("Ablage im Protokoll (daraus lernen die Regeln)", pr.ordner === "Haus/Rechnungen" && !pr.test && pr.id === "NEU1", pr);
  if (hoch[0]?.d) { fs.writeFileSync(AUS + "/ergebnis.pdf", hoch[0].d); const t = await p.evaluate(async (b64) => { const j = await import("./vendor/pdfjs/pdf.min.mjs"); j.GlobalWorkerOptions.workerSrc = new URL("vendor/pdfjs/pdf.worker.min.mjs", location.href).href; const d = await j.getDocument({ data: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) }).promise; return { n: d.numPages, t: (await (await d.getPage(1)).getTextContent()).items.map((x) => x.str).join(" ") }; }, hoch[0].d.toString("base64")); pruef("PDF: nur die 2 aufbereiteten Seiten, Text durchsuchbar", t.n === 2 && /1\.234,56/.test(t.t) && /24\.12\.2026/.test(t.t), t); }
  // Umweg über den Eingang: Fotos gehen in Scans/Original und ziehen beim späteren Ablegen mit um
  hoch.length = 0; await p.evaluate(() => { const j = new Blob([new Uint8Array(2000)], { type: "image/jpeg" }); neuenScanPruefen(new Blob(["%PDF-1.4"], { type: "application/pdf" }), "", 1, () => { window.fertig1 = true; }, [j]); }); await p.waitForSelector("#p-eingang"); await p.click("#p-eingang"); await p.waitForFunction(() => window.fertig1, null, { timeout: 10000 }).catch(() => {});
  pruef("„In den Eingang legen“: PDF in Scans, Foto in Scans/Original", hoch.length === 2 && /Scans\/[^/]+ Kamera-Scan \d{4}\.pdf$/.test(hoch[0].pfad) && /Scans\/Original\/[^/]+ Kamera-Scan \d{4}\.jpg$/.test(hoch[1].pfad), hoch.map((h) => h.pfad));
  hoch.length = 0; const f = await p.evaluate(async () => { await uebernehmen({ id: "P9", name: "2026-12-20 Kamera-Scan 0915.pdf" }, {}, { dateiname: "2026-12-20 R Strom.pdf", zielordner: "Haus/Strom", zweitordner: "", todo: null }); return document.querySelector("#meldung").textContent; });
  pruef("Ablegen aus dem Eingang nimmt genau die zugehörigen Fotos mit", JSON.stringify(hoch.map((h) => h.body?.name)) === JSON.stringify(["2026-12-20 R Strom.pdf", "2026-12-20 R Strom - Foto 1.jpg", "2026-12-20 R Strom - Foto 2.jpg"]) && /Original$/.test(hoch[1].body.parentReference.id), [hoch, f]);
  const nach = await p.evaluate(async () => ({ ls: Object.keys(localStorage), text: JSON.stringify(localStorage).includes("Haustechnik GmbH stellen") || /hiermit stellen/.test(JSON.stringify(localStorage)), idb: (await indexedDB.databases()).map((d) => d.name), caches: (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => r.url)))).flat().filter((u) => /blob:|\.pdf|\.jpe?g/.test(u)) }));
  pruef("weder Foto, PDF noch Dokumenttext im Gerätespeicher", !nach.text && !nach.caches.length, nach); console.log("     neue Schlüssel:", nach.ls.filter((k) => !vorher.includes(k)).join(", ") || "keine", "| IndexedDB:", nach.idb.join(", ") || "keine");
  pruef("Scanner aufgeräumt, keine Skriptfehler", !(await p.$("#scanner")) && !fehler.length, fehler);
  await b.close(); console.log(ok ? "SCANNER BESTANDEN" : "FEHLER"); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
