/* Rüb – Inhalte aus dem OneDrive laden (C208). Die eine Stelle dafür, von allen Modulen und ihren Service Workern genutzt.
   Microsoft schafft ab 01.04.2027 die Download-Adressen ab, die ohne Anmeldung gelten. Geladen wird deshalb immer zuerst über
   /items/{id}/contentStream mit der vorhandenen Anmeldung; scheitert das, bleibt die alte Adresse der Rückfall, solange es sie gibt.
     RB_LADEN.datei(x, { signal, bereich })   x = { id } (gern mit alter Adresse) → Response, wie fetch
     RB_LADEN.lesen(res, { max, fort, typ })  Antwort als Blob, mit Obergrenze und Fortschritt
     RB_LADEN.bild(id, groesse, { signal })   Vorschaubild von Microsoft als Blob
     RB_LADEN.strom(x)                        Adresse für <video>/<audio>, "" = hier nicht möglich
     RB_LADEN.herunterladen(x)                sehr große Datei dem Browser übergeben, ohne Umweg über den Arbeitsspeicher
     RB_LADEN.ganzHochladen(…)                Rückfall, wenn OneDrive die Teilstück-Adresse nicht mehr annimmt
   Video und Musik können keinen Anmeldekopf mitschicken. Sie rufen eine Adresse der App auf („od-strom/{id}“), die der Service Worker
   beantwortet: Er lässt sich das Token von der offenen Seite geben und reicht genau den verlangten Bereich durch. Nichts wird gesammelt.
   Das Token steht nur im Anmeldekopf an graph.microsoft.com, nie in Adresse, Speicher, Protokoll oder Fehlermeldung. */
(function () {
  "use strict";
  const HOST = "https://graph.microsoft.com/", GRAPH = HOST + "v1.0/me/drive", ALT = "@microsoft.graph.downloadUrl", FENSTER = typeof window !== "undefined";
  const PRAEFIXE = ["rb.", "ka.", "se.", "fa.", "rc."];
  const TYPEN = { mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm", ogv: "video/ogg", "3gp": "video/3gpp", mp3: "audio/mpeg", m4a: "audio/mp4", m4b: "audio/mp4", aac: "audio/aac", wav: "audio/wav", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", flac: "audio/flac" };
  const abbruch = () => new DOMException("Abgebrochen", "AbortError");
  const itemUrl = (id) => `${GRAPH}/items/${encodeURIComponent(id)}`;
  const pause = (ms, signal) => new Promise((ok, nein) => {
    if (signal?.aborted) return nein(abbruch());
    const weg = () => { clearTimeout(uhr); nein(abbruch()); }, uhr = setTimeout(() => { signal?.removeEventListener("abort", weg); ok(); }, ms);
    signal?.addEventListener("abort", weg, { once: true });
  });

  /* ---------- Anmeldung ----------
     abgelehnt = Token, das Microsoft gerade mit 401 abgewiesen hat: als abgelaufen vermerken, dann holt AUTH ein neues.
     Eine 401 für eine einzelne Datei darf niemanden abmelden: Gelingt das Erneuern nicht, gilt die bisherige Anmeldung weiter.
     Höchstens einmal je Minute, sonst fragte jede Datei erneut nach. */
  let erneuertUm = 0;
  async function token(abgelehnt) {
    if (typeof AUTH === "undefined") return null;
    if (!abgelehnt) return AUTH.token();
    const vorher = [];
    for (const p of PRAEFIXE) try { const roh = localStorage.getItem(p + "token"), t = JSON.parse(roh); if (t?.refresh && t.access === abgelehnt) vorher.push([p + "token", roh, t]); } catch {}
    if (!vorher.length) return AUTH.token();   // inzwischen schon erneuert
    if (Date.now() - erneuertUm < 60e3) return null;
    erneuertUm = Date.now(); let neu = null;
    try { for (const [k, , t] of vorher) localStorage.setItem(k, JSON.stringify({ ...t, ablauf: 0 })); neu = await AUTH.token(); }
    finally { for (const [k, roh] of vorher) try { const jetzt = JSON.parse(localStorage.getItem(k)); if (!jetzt || jetzt.access === abgelehnt) localStorage.setItem(k, roh); } catch {} }
    return neu;
  }

  /* ---------- Abruf bei Graph ---------- */
  const WARTEN_MAX = 30e3;
  async function abruf(adresse, { signal, bereich, token: hole = token, netz = (a, o) => fetch(a, o) } = {}) {
    if (!adresse.startsWith(HOST)) throw new Error("Diese Adresse bekommt keine Anmeldung.");
    let tok = await hole(); if (!tok) throw Object.assign(new Error("Nicht angemeldet"), { anmelden: true });
    for (let erneuert = false, versuch = 0; ;) {
      if (signal?.aborted) throw abbruch();
      const res = await netz(adresse, { cache: "no-store", signal, headers: { Authorization: "Bearer " + tok, ...(bereich ? { Range: bereich } : {}) } });
      if (res.status === 401 && !erneuert) {
        erneuert = true; const neu = await hole(tok).catch(() => null);
        if (neu && neu !== tok) { tok = neu; continue; }
      } else if ((res.status === 429 || res.status === 503) && versuch < 3) {
        const s = parseFloat(res.headers.get("retry-after")), ms = s >= 0 ? s * 1000 : 1000 * 2 ** versuch;
        if (ms <= WARTEN_MAX) { versuch++; res.body?.cancel().catch(() => {}); await pause(ms, signal); continue; }
      }
      return res;
    }
  }
  // Neuer Weg, sonst alte Adresse. Liefert wie fetch auch Fehlerantworten; wirft nur ohne Netz, ohne Anmeldung und bei Abbruch.
  async function datei(x, opt = {}) {
    const { signal, bereich, netz = (a, o) => fetch(a, o) } = opt; let res = null, grund = null, alt = x[ALT] || "";
    const beendet = (e) => signal?.aborted || e.name === "AbortError";
    if (x.id) try { res = await abruf(itemUrl(x.id) + "/contentStream", opt); if (res.ok) return res; } catch (e) { if (beendet(e)) throw e; grund = e; }
    if (!alt && x.id && !grund?.anmelden) try {
      const m = await abruf(`${itemUrl(x.id)}?$select=id,${ALT}`, { ...opt, bereich: "" }); if (m.ok) alt = (await m.json())[ALT] || "";
    } catch (e) { if (beendet(e)) throw e; }
    // Die alte Adresse gilt für sich und bekommt nie eine Anmeldung
    if (alt) try { const r = await netz(alt, { cache: "no-store", signal, credentials: "omit", ...(bereich ? { headers: { Range: bereich } } : {}) }); if (r.ok || !res) return r; } catch (e) { if (beendet(e)) throw e; grund ||= e; }
    if (res) return res;
    throw grund || new Error("Datei nicht abrufbar");
  }
  async function lesen(res, { max = Infinity, fort, typ } = {}) {
    if (!res.ok) throw Object.assign(new Error("OneDrive " + res.status), { status: res.status });
    const zuGross = () => Object.assign(new Error("Zu groß"), { zuGross: true });
    const ganz = +res.headers.get("content-length") || 0, teile = []; let da = 0; typ ||= (res.headers.get("content-type") || "").split(";")[0];
    if (ganz > max) { res.body?.cancel().catch(() => {}); throw zuGross(); }
    if (!res.body) return new Blob([await res.blob()], { type: typ });
    for (const l = res.body.getReader(); ;) {
      const { done, value } = await l.read(); if (done) break;
      teile.push(value); da += value.length; if (da > max) { l.cancel().catch(() => {}); throw zuGross(); }
      fort?.(da, ganz);
    }
    return new Blob(teile, { type: typ });
  }
  async function bild(id, groesse, opt) {
    const b = await lesen(await abruf(`${itemUrl(id)}/thumbnails/0/${groesse}/content`, opt), { max: 30 * 1048576 });
    if (!b.size || /json|html|text/.test(b.type)) throw new Error("Kein Vorschaubild");
    return b;
  }
  // Laut Microsoft bis 250 MB in einem Stück, mit Anmeldung direkt an Graph. ziel = „…:/content?…“
  const GANZ_MAX = 250 * 1000 * 1000;
  async function ganzHochladen(ziel, d, { token: hole = token } = {}) {
    if (!ziel.startsWith(HOST)) throw new Error("Diese Adresse bekommt keine Anmeldung.");
    if (d.size > GANZ_MAX) throw new Error("Die Datei ist zu groß zum Hochladen.");
    const tok = await hole(); if (!tok) throw Object.assign(new Error("Nicht angemeldet"), { anmelden: true });
    return fetch(ziel, { method: "PUT", body: d, headers: { Authorization: "Bearer " + tok, "Content-Type": d.type || "application/octet-stream" } });
  }

  /* ---------- Seite: Verbindung zum Service Worker ---------- */
  const zufall = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  // Nachricht mit Rückkanal; null = keine Antwort in der Frist
  const fragen = (ziel, daten, frist) => new Promise((ok) => {
    const k = new MessageChannel(), uhr = setTimeout(() => { k.port1.close(); ok(null); }, frist);
    k.port1.onmessage = (e) => { clearTimeout(uhr); k.port1.close(); ok(e.data); };
    ziel.postMessage(daten, [k.port2]);
  });
  let geprueft = null;   // { sw, zeit, da: Promise } je steuerndem Service Worker
  async function bereit() {
    const sw = FENSTER && navigator.serviceWorker; if (!sw) return "";
    if (!sw.controller) {   // allererster Start: Er übernimmt die Seite gleich selbst
      if (!await sw.getRegistration().catch(() => null)) return "";
      if (!sw.controller) await Promise.race([pause(1500), new Promise((ok) => sw.addEventListener("controllerchange", ok, { once: true }))]);
      if (!sw.controller) return "";
    }
    // Eine ältere Fassung antwortet nicht: nach einer Minute noch einmal fragen, sie kann inzwischen ersetzt sein
    if (geprueft?.sw !== sw.controller || (geprueft.nein && Date.now() - geprueft.zeit > 60e3)) {
      const g = geprueft = { sw: sw.controller, zeit: Date.now(), nein: false };
      g.da = fragen(g.sw, { rbStrom: "da" }, 1500).then((a) => { g.nein = !a?.basis; return a?.basis || ""; });
    }
    return geprueft.da;
  }
  const endung = (x) => (/\.([a-z0-9]+)$/i.exec(x.name || "") || [])[1]?.toLowerCase();
  async function strom(x) {
    const basis = x.id ? await bereit() : ""; if (!basis) return "";
    const typ = TYPEN[endung(x)] || [x.typ, x.file?.mimeType].find((t) => /^(video|audio)\//.test(t || "")) || "";
    return `${basis}${encodeURIComponent(x.id)}${typ ? "?typ=" + encodeURIComponent(typ) : ""}`;
  }
  const istStrom = (url) => /\/od-strom\//.test(url || "") && url.startsWith(location.origin);
  // Der Browser lädt selbst. Die Adresse gilt genau einmal und verrät nichts. true = OneDrive liefert
  async function herunterladen(x) {
    if (!x.id || !await bereit()) return false;
    const sw = navigator.serviceWorker.controller, schein = zufall(); if (!sw) return false;
    const a = await fragen(sw, { rbStrom: "schein", schein, id: x.id, name: x.name || "Datei" }, 3000); if (!a?.adresse) return false;
    const f = document.createElement("iframe"); f.hidden = true; f.src = a.adresse; document.body.append(f);
    // Während des Ladens wach halten, sonst beendet der Browser den Service Worker
    const wach = setInterval(() => sw.postMessage({ rbStrom: "wach" }), 15e3); setTimeout(() => { clearInterval(wach); f.remove(); }, 20 * 60e3);
    const erg = await fragen(sw, { rbStrom: "laeuft", schein }, 40e3); if (!erg?.ok) { clearInterval(wach); f.remove(); }
    return !!erg?.ok;
  }

  if (FENSTER) {
    window.RB_LADEN = { datei, lesen, bild, abruf, token, strom, istStrom, bereit, herunterladen, ganzHochladen, GRAPH };
    const sw = navigator.serviceWorker;
    sw?.addEventListener("message", (e) => {
      if (e.data?.rbStrom !== "token" || !e.ports[0]) return;
      const p = e.ports[0]; token(e.data.abgelehnt).then((t) => p.postMessage({ token: t || "" }), () => p.postMessage({ token: "" }));
    });
    sw?.startMessages?.();
    return;
  }

  /* ---------- Service Worker ----------
     Eingebunden mit importScripts, dann als Erstes in „fetch“: if (RB_STROM.passt(e)) return RB_STROM.antworten(e); */
  const BASIS = new URL("od-strom/", self.location.href), scheine = new Map();   // Schein → { id, name, seite, fertig, ok }
  const leer = (status) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });
  const kopf = (typ, res) => {
    const h = new Headers({ "Content-Type": typ, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Accept-Ranges": "bytes" });
    for (const n of ["content-length", "content-range"]) if (res.headers.get(n)) h.set(n, res.headers.get(n));
    return h;
  };
  // Das Token kommt je Abruf frisch von der Seite, die abspielt, und wird hier nicht aufbewahrt
  const vonSeite = (seite) => async (abgelehnt) => (await fragen(seite, { rbStrom: "token", abgelehnt }, 25e3))?.token || null;
  const holen = (id, seite, bereich, signal) => abruf(itemUrl(id) + "/contentStream", { bereich, signal, token: vonSeite(seite) });

  async function abspielen(e, id, typ) {
    const r = e.request;
    // Fehlt die Kennung der Seite, zählt die sichtbare. Fremde Seiten erreichen diesen Service Worker mit <video> und <audio> nie
    const seite = e.clientId ? await self.clients.get(e.clientId) : (await self.clients.matchAll({ type: "window" })).find((c) => c.visibilityState === "visible");
    // Nur für Video und Ton der eigenen Seiten, nie als Seite, Skript oder Rahmen
    if (!seite || r.mode === "navigate" || !["video", "audio", ""].includes(r.destination)) return leer(403);
    const bereich = r.headers.get("range") || "", res = await holen(id, seite, bereich, r.signal);
    if (!res.ok) return leer([404, 416].includes(res.status) ? res.status : 502);
    if (res.status === 206 && !res.headers.get("content-range")) { res.body?.cancel().catch(() => {}); return leer(502); }
    return new Response(res.body, { status: res.status, headers: kopf(/^(video|audio)\/[\w.+-]+$/.test(typ || "") ? typ : "application/octet-stream", res) });
  }
  async function alsDownload(schluessel) {
    const s = scheine.get(schluessel); if (!s || s.benutzt) return leer(404); s.benutzt = true;
    try {
      const seite = await self.clients.get(s.seite), res = seite && await holen(s.id, seite); if (!res?.ok) { s.melden(false); return leer(502); }
      const h = kopf("application/octet-stream", res); h.set("Content-Disposition", `attachment; filename="${s.name.replace(/[^\w .()-]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(s.name).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16))}`);
      s.melden(true); return new Response(res.body, { headers: h });
    } catch { s.melden(false); return leer(502); }
  }
  self.RB_STROM = {
    passt(e) { return e.request.url.startsWith(BASIS.href); },
    antworten(e) {
      const u = new URL(e.request.url); let teile = []; try { teile = u.pathname.slice(BASIS.pathname.length).split("/").map(decodeURIComponent); } catch {}
      const lauf = e.request.method !== "GET" ? leer(405) : teile.length === 2 && teile[0] === "laden" ? alsDownload(teile[1])
        : teile.length === 1 && /^[\w!.-]{1,200}$/.test(teile[0]) ? abspielen(e, teile[0], u.searchParams.get("typ")) : leer(404);
      e.respondWith(Promise.resolve(lauf).catch(() => leer(502)));
    },
  };
  self.addEventListener("message", (e) => {
    const d = e.data, p = e.ports[0]; if (!d?.rbStrom || !p) return;
    if (d.rbStrom === "da") p.postMessage({ basis: BASIS.href });
    else if (d.rbStrom === "schein" && /^[0-9a-f]{32}$/.test(d.schein) && /^[\w!.-]{1,200}$/.test(d.id) && e.source?.id) {
      const s = { id: d.id, name: String(d.name).slice(0, 200), seite: e.source.id, benutzt: false }; s.fertig = new Promise((ok) => { s.melden = ok; });
      scheine.set(d.schein, s); setTimeout(() => scheine.delete(d.schein), 60e3); p.postMessage({ adresse: BASIS.href + "laden/" + d.schein });
    } else if (d.rbStrom === "laeuft") e.waitUntil(Promise.resolve(scheine.get(d.schein)?.fertig).then((ok) => p.postMessage({ ok: !!ok })));
  });
})();
