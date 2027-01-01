// C211: Fernseher – Handy und TV-Seite in zwei getrennten Browser-Umgebungen, OneDrive nachgestellt, Vermittlung mit dem echten Code aus push/tv.js
// Eigener Testserver, kein Playwright nötig. Start: node tests/tv-c211-test.mjs (CHROME=Pfad zum Browser, SHOT=Ordner für Bilder)
import http from "http"; import fs from "fs"; import path from "path"; import os from "os"; import { spawn } from "child_process"; import { fileURLToPath, pathToFileURL } from "url"; import { createRequire } from "module";
const HIER = path.dirname(fileURLToPath(import.meta.url)), WURZEL = path.join(HIER, "..");
let O = "";   // Adresse des Testservers, steht nach dem Start fest (freier Port, damit mehrere Läufe nebeneinander gehen)
const profil = fs.mkdtempSync(path.join(os.tmpdir(), "rb-tv-")), kopie = path.join(profil, "tv.mjs");
fs.copyFileSync(path.join(WURZEL, "push/tv.js"), kopie);
const { tv, TvRaum } = await import(pathToFileURL(kopie));
let ok = true; const pruef = (n, b, info) => { console.log((b ? "OK   " : "FEHL ") + n); if (!b) { ok = false; if (info !== undefined) console.log("      ", JSON.stringify(info)?.slice(0, 600)); } };
const warten = (ms) => new Promise((f) => setTimeout(f, ms));

/* ---------- Vermittlung ---------- */
const raeume = new Map(), env = { TV: { idFromName: (n) => n, get: (n) => { if (!raeume.has(n)) { const m = new Map(); raeume.set(n, new TvRaum({ storage: { get: async (k) => m.get(k), put: async (k, v) => { m.set(k, v); }, setAlarm: async () => {}, deleteAll: async () => m.clear() } })); } const r = raeume.get(n); return { fetch: (u, o) => r.fetch(new Request(u, o)) }; } } };
let eingerichtet = true; const post = [];
const ruf = (pfad, body, tok) => tv(new Request("https://w.test" + pfad, { method: body ? "POST" : "GET", body: body ? JSON.stringify(body) : undefined }), env, async () => tok === "gut");
{
  const raum = "ab".repeat(16), d = "x".repeat(40);
  pruef("Vermittlung: Angebot nur mit Anmeldung", (await ruf("/tv/angebot", { raum, d }, "")).status === 401);
  pruef("Vermittlung: Antwort ohne Angebot abgelehnt", (await ruf("/tv/antwort", { raum, d })).status === 409);
  pruef("Vermittlung: Angebot liegt, Fernseher liest es ohne Anmeldung", (await ruf("/tv/angebot", { raum, d }, "gut")).status === 200 && (await ruf("/tv/angebot?raum=" + raum)).inhalt.d === d);
  pruef("Vermittlung: genau eine Antwort", (await ruf("/tv/antwort", { raum, d })).status === 200 && (await ruf("/tv/antwort", { raum, d })).status === 409);
  pruef("Vermittlung: Antwort lesen nur mit Anmeldung", (await ruf("/tv/antwort?raum=" + raum)).status === 401 && (await ruf("/tv/antwort?raum=" + raum, null, "gut")).inhalt.d === d);
  pruef("Vermittlung: ungültiger Raum und Übergröße abgelehnt", (await ruf("/tv/angebot?raum=../x")).status === 400 && (await ruf("/tv/angebot", { raum, d: "x".repeat(40000) }, "gut")).status === 400);
  const j = Date.now; Date.now = () => j() + 4 * 60e3; const spaet = (await ruf("/tv/antwort?raum=" + raum, null, "gut")).inhalt.d; Date.now = j; pruef("Vermittlung: nach drei Minuten leer", spaet === "");
  pruef("Vermittlung: andere Adressen bleiben beim Push-Dienst", await ruf("/status") === null); raeume.clear();
}

/* ---------- Server: App, OneDrive, Vermittlung ---------- */
const clip = fs.readFileSync(path.join(HIER, "medien-clip.webm")), svg = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#285"/><circle cx="400" cy="300" r="200" fill="#fd6"/></svg>';
const TYP = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/json" };
const abrufe = [], schreib = []; let stromGeht = true;
const eintrag = (id, name, mehr) => ({ id, name, file: {}, webUrl: "https://od.test/" + id, thumbnails: [{ medium: { url: O + "/__dl/bild" }, large: { url: O + "/__dl/bild" } }], ...mehr });
const server = http.createServer(async (q, r) => {
  const u = new URL(q.url, O), teile = []; for await (const c of q) teile.push(c); const body = Buffer.concat(teile).toString();
  const json = (o, s = 200) => { r.writeHead(s, { "content-type": "application/json" }); r.end(JSON.stringify(o)); };
  const film = () => {
    const g = /bytes=(\d+)-(\d+)/.exec(q.headers.range || ""), ab = /bytes=(\d+)-$/.exec(q.headers.range || "");
    if (ab) { r.writeHead(206, { "content-type": "video/webm", "accept-ranges": "bytes", "content-range": `bytes ${ab[1]}-${clip.length - 1}/${clip.length}` }); return r.end(clip.subarray(+ab[1])); }   // so fragt das Videoelement am Handy
    if (!g) { r.writeHead(200, { "content-type": "video/webm", "accept-ranges": "bytes" }); return r.end(clip); } abrufe.push([u.pathname.split("/")[1], +g[1], +g[2]]); r.writeHead(206); r.end(clip.subarray(+g[1], +g[2] + 1)); };
  if (u.pathname.startsWith("/__dienst/")) {
    if (!eingerichtet) return json({ fehler: "nicht angemeldet" }, 401); if (body) post.push(body);
    const t = await tv(new Request("https://w.test" + u.pathname.slice(9) + u.search, { method: q.method, body: body || undefined }), env, async () => q.headers.authorization === "Bearer gut"); return t ? json(t.inhalt, t.status) : json({}, 404);
  }
  if (u.pathname.startsWith("/__dl/")) { if (u.pathname.endsWith("bild")) { r.writeHead(200, { "content-type": "image/svg+xml" }); return r.end(svg); } return film(); }
  if (u.pathname.startsWith("/__graph/")) {
    const p = decodeURIComponent(u.pathname); if (q.method !== "GET" && !p.endsWith("$batch")) schreib.push(q.method + p);
    if (q.headers.authorization !== "Bearer gut") return json({}, 401);
    if (/root:\/Filme$/.test(p)) return json({ id: "FI" });
    if (/items\/FI\/children$/.test(p)) return json({ value: [eintrag("F1", "1 Strand.heic", { image: {} }), eintrag("F2", "2 Wald.jpg", { image: {} }), eintrag("V1", "3 Fest.webm", { video: { duration: 90000 }, size: clip.length }), eintrag("V2", "4 Alt.wmv", { video: {}, size: 5 })] });
    if (/v1\.0.*thumbnails\/0\/\w+\/content$/.test(p)) { r.writeHead(200, { "content-type": "image/svg+xml" }); return r.end(svg); }
    if (/v1\.0.*items\/V1\/contentStream$/.test(p) && stromGeht) return film();
    const i = /items\/([FV]\d)$/.exec(p); if (i) return json({ id: i[1], size: clip.length, "@microsoft.graph.downloadUrl": O + "/__dl/" + i[1] });
    return json({}, 404);
  }
  let f = path.join(WURZEL, decodeURIComponent(u.pathname)); if (u.pathname.endsWith("/")) f = path.join(f, "index.html");
  if (!f.startsWith(path.resolve(WURZEL)) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  let d = fs.readFileSync(f); if (f.endsWith("fernseher.js")) d = d.toString().replace("STUECK = 2 * MB", "STUECK = 9000");   // kleine Stücke, damit der kurze Film viele braucht
  if (u.pathname === "/laden.js") d = d.toString().replace('"https://graph.microsoft.com/"', `"${O}/__graph/"`);   // auch der Service Worker fragt nur das nachgestellte OneDrive
  r.writeHead(200, { "content-type": TYP[path.extname(f)] || "application/octet-stream", "cache-control": "no-store" }); r.end(d);
});
await new Promise((f) => server.listen(+process.env.PORT || 0, f)); O = `http://localhost:${server.address().port}`;

/* ---------- Browser über das DevTools-Protokoll ---------- */
let exe = process.env.CHROME; if (!exe) try { exe = createRequire(import.meta.url)("playwright").chromium.executablePath(); } catch {}
exe ||= ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/usr/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find((x) => fs.existsSync(x));
const chrome = spawn(exe, ["--headless=new", "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check", "--mute-audio", ...(process.platform === "linux" ? ["--no-sandbox"] : []), "--user-data-dir=" + profil, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => { chrome.kill(); process.exit(1); });   // bei Abbruch keinen Browser zurücklassen
const adresse = await new Promise((f, n) => { let t = ""; chrome.stderr.on("data", (d) => { t += d; const m = /ws:\/\/\S+/.exec(t); if (m) f(m[0]); }); setTimeout(() => n(new Error("Browser startet nicht: " + t)), 20000); });
const ws = new WebSocket(adresse); await new Promise((f) => { ws.onopen = f; }); let lauf = 0; const offen = new Map(), fehler = [];
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { const [f, n] = offen.get(m.id); offen.delete(m.id); if (m.error) n(new Error(m.error.message)); else f(m.result); } else if (m.method === "Runtime.exceptionThrown") fehler.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); };
const cdp = (method, params = {}, sessionId) => new Promise((f, n) => { offen.set(++lauf, [f, n]); ws.send(JSON.stringify({ id: lauf, method, params, sessionId })); });
async function seite(url, { breite, hoehe, vorher = "" }) {
  const { browserContextId } = await cdp("Target.createBrowserContext"), { targetId } = await cdp("Target.createTarget", { url: "about:blank", browserContextId }), { sessionId: s } = await cdp("Target.attachToTarget", { targetId, flatten: true });
  await cdp("Page.enable", {}, s); await cdp("Runtime.enable", {}, s); await cdp("Emulation.setDeviceMetricsOverride", { width: breite, height: hoehe, deviceScaleFactor: 1, mobile: false }, s);
  await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `const echt = fetch.bind(window); window.fetch = (u, o) => echt(String(u?.url || u).replace("https://rueb-push.rueb-verwaltung.workers.dev", "${O}/__dienst").replace("https://graph.microsoft.com", "${O}/__graph"), o);` + vorher }, s);
  await cdp("Page.navigate", { url }, s);
  const p = { zu: () => cdp("Target.closeTarget", { targetId }), frage: async (x) => { const r = await cdp("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true }, s); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; },
    bis: async (x, ms = 15000) => { const e = Date.now() + ms; while (Date.now() < e) { if (await p.frage(x).catch(() => false)) return true; await warten(100); } return false; },
    // echter Tipp, damit der Browser ihn als Nutzereingabe wertet
    tippe: async (sel) => { if (!(await p.bis(`!!document.querySelector(${JSON.stringify(sel)})?.getClientRects().length`))) throw new Error("fehlt: " + sel); const b = await p.frage(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`); for (const type of ["mousePressed", "mouseReleased"]) await cdp("Input.dispatchMouseEvent", { type, x: b[0], y: b[1], button: "left", clickCount: 1 }, s); },
    bild: async (n) => { if (process.env.SHOT) fs.writeFileSync(path.join(process.env.SHOT, n + ".png"), Buffer.from((await cdp("Page.captureScreenshot", {}, s)).data, "base64")); } };
  return p;
}
const ANGEMELDET = `localStorage.setItem("rb.token", JSON.stringify({ access: "gut", refresh: "y", ablauf: Date.now() + 3600e3 })); localStorage.setItem("rb.starthilfeFertig", "true");`;
try {
  const T = await seite(O + "/tv/", { breite: 1280, hoehe: 720 }), codeDa = `/^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(document.querySelector("#code").textContent) && !document.querySelector("#code").hidden`;
  await T.bis(`document.activeElement?.id === "knopf"`); await T.bild("tv-1-start"); pruef("TV: Start ist mit OK auf der Fernbedienung bedienbar", await T.frage(`document.activeElement.id`) === "knopf");
  await T.tippe("#knopf"); pruef("TV: Code und QR-Bild", await T.bis(codeDa) && await T.frage(`!!document.querySelector("#qr svg")`)); await warten(400); await T.bild("tv-2-code");
  const code = await T.frage(`document.querySelector("#code").textContent`);

  const P = await seite(O + "/#fernseher/" + code.replace("-", ""), { breite: 390, hoehe: 844, vorher: ANGEMELDET });
  pruef("Handy: QR-Link öffnet Medien und fragt nach, verbindet nicht von selbst", await P.bis(`document.querySelector(".fs input")?.value === ${JSON.stringify(code)}`) && (await warten(1500), !(await P.frage(`RB_FERNSEHER.verbunden()`))) && post.length === 0); await P.bild("handy-1-code"); pruef("Handy: kein Diktieren am Code-Feld", await P.frage(`!document.querySelector(".fs .rb-diktat")`));
  await P.frage(`document.querySelector(".fs input").value = "abc"`); await P.tippe(".fs button.haupt"); pruef("Handy: unvollständiger Code wird erklärt", /acht Zeichen/.test(await P.frage(`document.querySelector(".fs .meldung").textContent`)));
  await P.frage(`document.querySelector(".fs input").value = ${JSON.stringify(code.toLowerCase())}`); await P.tippe(".fs button.haupt");
  const verb = await P.bis(`RB_FERNSEHER.verbunden()`, 40000); pruef("Verbunden (Code klein geschrieben)", verb, await P.frage(`document.querySelector(".fs")?.innerText`)); if (!verb) throw new Error("keine Verbindung");
  pruef("Vermittlung sieht nur Verschlüsseltes", post.length === 2 && !post.some((x) => /candidate:|"sdp|fingerprint:/i.test(x) || x.includes(code.replace("-", "")))); await P.bild("handy-2-verbunden");
  await P.tippe(".fs [data-zu]"); await warten(400); await P.tippe('[data-ordner="FI"]');   // Fenster zu = ein Schritt im Verlauf zurück, das läuft kurz nach

  await P.tippe('[data-sicht="0"]'); pruef("Foto (HEIC) erscheint auf dem Fernseher", await T.bis(`document.querySelector("#buehne img")?.naturalWidth === 800 && document.querySelector("#tafel").hidden`)); await T.bild("tv-3-foto");
  pruef("Foto bleibt auch am Handy zu sehen", await P.bis(`!!document.querySelector(".med-gross img")`)); await P.bild("handy-3-foto");
  const erstes = await T.frage(`document.querySelector("#buehne img").src`); await P.tippe(".med-gross [data-nach]"); pruef("Blättern wechselt das Foto auf dem Fernseher", await T.bis(`document.querySelectorAll("#buehne img").length === 1 && document.querySelector("#buehne img").src !== ${JSON.stringify(erstes)}`));

  await P.tippe(".med-gross [data-nach]"); const V = `document.querySelector("#buehne video")`;
  pruef("Video läuft auf dem Fernseher, mit Ton", await T.bis(`${V}?.currentTime > 0.5 && !${V}.muted`), await T.frage(`document.body.innerText`));
  pruef("Video kommt in Teilstücken mit Anmeldung nur vom Handy", abrufe.length > 1 && abrufe.every((a) => a[0] === "__graph" && a[2] - a[1] < 9000), abrufe);
  pruef("Handy zeigt die Fernbedienung statt des Videos", await P.bis(`/1:30/.test(document.querySelector(".fern")?.innerText || "")`) && await P.frage(`!document.querySelector(".med-gross video")`)); await P.bild("handy-4-video"); await T.bild("tv-4-video");
  await P.tippe("[data-spiel]"); pruef("Pause", await T.bis(`${V}.paused`)); await P.tippe("[data-spiel]"); pruef("Weiter", await T.bis(`!${V}.paused`));
  await P.frage(`(() => { const b = document.querySelector(".fern input"); b.value = 60; b.dispatchEvent(new Event("input")); b.dispatchEvent(new Event("change")); })()`);
  pruef("Spulen über den Balken", await T.bis(`${V}.currentTime >= 60 && !${V}.seeking && ${V}.readyState > 2`), await T.frage(`[${V}.currentTime, ${V}.readyState]`));
  await P.tippe('[data-um="-10"]'); pruef("10 Sekunden zurück", await T.bis(`${V}.currentTime >= 49 && ${V}.currentTime < 59`));
  await P.bis(`document.querySelector(".fern input").value >= 49 && document.querySelector(".fern input").value < 59`);
  await P.tippe(".med-gross [data-nach]"); pruef("Defektes Video: Hinweis auf beiden Geräten", await T.bis(`/nicht abspielen/.test(document.querySelector("#meldung").textContent)`, 25000) && await P.bis(`/Fernseher nicht abspielen/.test(document.querySelector(".med-gross .hinweis")?.textContent || "")`));
  stromGeht = false; abrufe.length = 0; await P.tippe(".med-gross [data-vor]");
  pruef("Zurück zum Video: gleiche Stelle, Ausweichweg ohne contentStream", await T.bis(`${V}?.currentTime >= 48 && ${V}.readyState > 2`) && abrufe.length > 0 && abrufe.every((a) => a[0] === "__dl"), abrufe);
  await P.tippe(".med-gross [data-zu]"); pruef("Schließen am Handy leert den Fernseher", await T.bis(`!document.querySelector("#buehne video") && !document.querySelector("#tafel").hidden`));
  pruef("Stelle gemerkt", await P.frage(`JSON.parse(localStorage.getItem("rb.medien.stellen") || "{}").V1 >= 48`));

  // Diashow (C252): Anhalten und Fortsetzen wirken auf dem Fernseher, Fotos wechseln von selbst
  const show = (l) => P.frage(`localStorage.setItem("rb.diashow.sek", "4"); RB_MEDIEN.zeigen(${l}, 0, { diashow: true })`), v1 = `{ id: "V1", name: "3 Fest.webm", file: {}, video: {}, size: ${clip.length} }`, f = (n) => `{ id: "${n}", name: "${n}.jpg", file: {}, image: {} }`;
  await warten(600); stromGeht = true; await show(`[${v1}]`); pruef("Diashow: Video beginnt auf dem Fernseher von vorn", await T.bis(`${V}?.currentTime > 0.3 && ${V}.currentTime < 30`));
  await P.frage(`document.querySelector("[data-show]").click()`); pruef("Diashow: Pause hält den Fernseher an", await T.bis(`${V}.paused`));
  await P.frage(`document.querySelector("[data-show]").click()`); pruef("Diashow: Weiter läuft auf dem Fernseher", await T.bis(`!${V}.paused`));
  await P.frage(`document.querySelector(".med-gross [data-spiel]").click()`); pruef("Diashow: Fernbedienung und Pause-Knopf gehen zusammen", await T.bis(`${V}.paused`) && /Weiter/.test(await P.frage(`document.querySelector("[data-show]").textContent`)));
  const zu = async () => { await P.tippe(".med-gross [data-zu]"); await T.bis(`!document.querySelector("#buehne :is(img, video)")`); await warten(400); };   // Schließen geht einen Schritt im Verlauf zurück
  await zu(); await show(`[${f("F1")}, ${f("F2")}]`); await T.bis(`!!document.querySelector("#buehne img")`); const bild1 = await T.frage(`document.querySelector("#buehne img")?.src`);
  pruef("Diashow: Fotos wechseln auf dem Fernseher von selbst", await T.bis(`(document.querySelector("#buehne img")?.src || ${JSON.stringify(bild1)}) !== ${JSON.stringify(bild1)}`, 12000));
  await P.frage(`document.querySelector("[data-show]").click()`); await zu();

  await P.tippe('[data-sicht="2"]'); await T.bis(`${V}?.currentTime > 0`); await P.tippe(".med-gross [data-tv]"); await P.tippe("[data-trennen]"); await warten(400);
  pruef("Trennen: Fernseher zeigt neuen Code", await T.bis(codeDa) && await T.frage(`document.querySelector("#code").textContent`) !== code);
  pruef("Trennen: Handy spielt nicht von selbst weiter", await P.bis(`!!document.querySelector(".med-gross [data-weiter]")`) && await P.frage(`!document.querySelector(".med-gross video")`)); await P.bild("handy-5-getrennt");
  await P.tippe(".med-gross [data-weiter]"); const H = `document.querySelector(".med-gross video")`;
  pruef("Weiterschauen am Handy: Video läuft an derselben Stelle", await P.bis(`${H}?.currentTime >= 48 && ${H}.readyState > 2 && !${H}.paused`), await P.frage(`[${H}?.currentTime, ${H}?.readyState, ${H}?.error?.message, document.querySelector(".med-gross .hinweis")?.textContent]`));
  pruef("Auf dem Fernseher liegt keine Anmeldung", await T.frage(`localStorage.length + sessionStorage.length`) === 0);
  eingerichtet = false; await P.tippe(".med-gross [data-tv]"); await P.frage(`document.querySelector(".fs input").value = "ABCD2345"`); await P.tippe(".fs button.haupt");
  pruef("Vor der Einrichtung: klare Meldung auf beiden Geräten", await P.bis(`/noch nicht eingerichtet/.test(document.querySelector(".fs")?.innerText || "")`) && await T.bis(`/Noch nicht eingerichtet/.test(document.body.innerText)`));
  pruef("Nur gelesen, nichts geschrieben", schreib.length === 0, schreib); pruef("Keine Skriptfehler", fehler.length === 0, fehler);
} catch (e) { pruef("Ablauf: " + e.message, false, fehler); }
ws.close(); chrome.kill(); server.close(); console.log(ok ? "FERNSEHER: BESTANDEN" : "FERNSEHER: FEHLER"); await warten(500); try { fs.rmSync(profil, { recursive: true, force: true, maxRetries: 5 }); } catch {} process.exit(ok ? 0 : 1);
