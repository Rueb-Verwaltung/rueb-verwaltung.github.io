/* Musik (C91, erste Stufe): Musikdateien aus OneDrive abspielen. Nur lesen: Die App legt nichts an,
   verschiebt, teilt oder löscht nichts. Quelle ist der Ordner „Musik“, solange es ihn nicht gibt „To Do/Musik“.
   Ordner und Dateien mit PRIVAT im Namen werden nie gezeigt oder gespielt (eigener, geschützter Bereich folgt).
   Die Musik läuft weiter, wenn die Ansicht geschlossen wird; Bedienung dann über die kleine Leiste unten
   und den Sperrbildschirm. Abspaltbar: braucht nur AUTH.token() und RB_MEDIEN.verlauf (Zurück-Geste), optional ORDNER. */
(function () {
  const GRAPH = "https://graph.microsoft.com/v1.0/me/drive";
  const ORTE = ["Musik", "To Do/Musik"], HOECHSTENS = 1000;
  const escH = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  async function api(pfad) {
    const tok = await AUTH.token(); if (!tok) throw new Error("Nicht angemeldet");
    let res;
    try { res = await fetch(pfad.startsWith("https://") ? pfad : GRAPH + pfad, { headers: { Authorization: "Bearer " + tok } }); }
    catch { throw Object.assign(new Error("Keine Verbindung"), { offline: true }); }
    if (!res.ok) throw Object.assign(new Error("OneDrive " + res.status), { status: res.status });
    return res.json();
  }
  const privat = (x) => /privat/i.test(x.name);
  const istTon = (x) => !!x.file && /\.(mp3|m4a|aac|wav|ogg|opus|flac)$/i.test(x.name);
  const istFremd = (x) => !!x.file && /\.(wma|aiff?|ape)$/i.test(x.name);
  // Anzeigename: Endung und Zusätze der Quelle weg
  const titel = (x) => x.audio?.title || x.name.replace(/\.[a-z0-9]+$/i, "").replace(/\s*\[[^\]]*\.(cc|com|net|to)\s*\]/gi, "").replace(/_/g, " ").trim();
  const zeit = (s) => (isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "–:––");
  const nachName = (l) => l.sort((a, b) => a.name.localeCompare(b.name, "de", { numeric: true }));

  let wurzelId = null;
  async function wurzel() {
    if (wurzelId) return wurzelId;
    for (const o of ORTE) {
      const p = (window.ORDNER ? window.ORDNER.pfad(o) : o).split("/").map(encodeURIComponent).join("/");
      try { return (wurzelId = (await api(`/root:/${p}?$select=id`)).id); } catch (e) { if (e.status !== 404) throw e; }
    }
    throw Object.assign(new Error("Ordner fehlt"), { status: 404 });
  }
  async function inhalt(id) {
    let url = `/items/${encodeURIComponent(id || await wurzel())}/children?$select=id,name,folder,file,audio&$top=200`, alle = [];
    while (url) { const d = await api(url); alle = alle.concat(d.value || []); url = d["@odata.nextLink"]; }
    alle = nachName(alle.filter((x) => !privat(x)));
    return { ordner: alle.filter((x) => x.folder), titel: alle.filter(istTon), fremd: alle.filter(istFremd).length };
  }
  async function alleTitel(id, liste = []) {
    const i = await inhalt(id); liste.push(...i.titel);
    for (const o of i.ordner) { if (liste.length >= HOECHSTENS) break; await alleTitel(o.id, liste); }
    return liste.slice(0, HOECHSTENS);
  }

  /* ---------- Spieler ---------- */
  const ton = new Audio(); ton.preload = "auto";
  const S = { reihe: [], i: -1, zufall: false, meldung: "", vorab: null, fehler: 0, lauf: 0 };
  const jetzt = () => S.reihe[S.i] || null;
  const mischen = (l) => { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
  const adresse = async (x) => { if (x.url) return x.url; const u = (await api(`/items/${encodeURIComponent(x.id)}`))["@microsoft.graph.downloadUrl"]; if (!u) throw new Error("Datei nicht abrufbar"); return u; };

  async function spiele(i) {
    if (i < 0 || i >= S.reihe.length) return;
    const lauf = ++S.lauf; S.i = i; S.meldung = ""; const x = jetzt(); zeigen();
    try {
      const url = S.vorab && S.vorab.id === x.id && Date.now() - S.vorab.seit < 20 * 60e3 ? S.vorab.url : (ton.pause(), await adresse(x));
      if (lauf !== S.lauf) return;
      S.vorab = null; ton.src = url; await ton.play(); S.fehler = 0;
      if ("mediaSession" in navigator && window.MediaMetadata) navigator.mediaSession.metadata = new MediaMetadata({ title: titel(x), artist: x.audio?.artist || "", album: x.audio?.album || "Musik", artwork: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }] });
    } catch (e) {
      if (lauf !== S.lauf || e.name === "AbortError") return;
      if (e.name === "NotAllowedError") S.meldung = "Zum Abspielen auf ▶ tippen.";
      else if (e.offline || e.status || e.message === "Nicht angemeldet") S.meldung = e.offline ? "Keine Verbindung – Musik gibt es nur online." : e.message;
      else {
        // Nicht abspielbar: überspringen, nach drei Fehlern in Folge anhalten
        S.fehler++; const m = `„${titel(x)}“ lässt sich nicht abspielen.`;
        if (S.fehler < 3 && i + 1 < S.reihe.length) { await spiele(i + 1); if (!S.meldung) S.meldung = m; } else S.meldung = m;
      }
    }
    zeigen();
  }
  function starten(liste, i, gemischt) {
    S.zufall = !!gemischt; S.fehler = 0; S.vorab = null;
    S.reihe = liste.slice();
    if (gemischt) { mischen(S.reihe); i = 0; }
    return spiele(i);
  }
  function zufall() {
    S.zufall = !S.zufall; S.vorab = null; const x = jetzt();
    if (S.zufall) { S.reihe = [x, ...mischen(S.reihe.filter((y) => y !== x))]; S.i = 0; }
    else { nachName(S.reihe); S.i = S.reihe.indexOf(x); }
    zeigen();
  }
  const pause = () => { if (!jetzt()) return; if (!ton.src) return spiele(S.i); if (ton.paused) ton.play().catch(() => spiele(S.i)); else ton.pause(); };
  const vor = () => spiele(S.i + 1);
  const zurueck = () => { if (ton.currentTime > 4 || S.i === 0) ton.currentTime = 0; else spiele(S.i - 1); };
  function stopp() { S.lauf++; ton.pause(); ton.removeAttribute("src"); ton.load(); S.reihe = []; S.i = -1; S.meldung = ""; if ("mediaSession" in navigator) navigator.mediaSession.metadata = null; zeigen(); }

  ton.addEventListener("ended", () => { if (S.i + 1 < S.reihe.length) vor(); else zeigen(); });
  ["play", "pause", "loadedmetadata"].forEach((n) => ton.addEventListener(n, () => zeigen()));
  ton.addEventListener("timeupdate", () => {
    fortschritt();
    // Nächsten Titel rechtzeitig holen, damit es auch bei gesperrtem Bildschirm weitergeht
    const n = S.reihe[S.i + 1];
    if (n && ton.duration - ton.currentTime < 30 && S.vorab?.id !== n.id) {
      const v = (S.vorab = { id: n.id, seit: 0, url: "" });
      adresse(n).then((url) => { v.url = url; v.seit = Date.now(); }, () => { if (S.vorab === v) S.vorab = null; });
    }
  });
  if ("mediaSession" in navigator) for (const [k, f] of [["play", () => ton.play()], ["pause", () => ton.pause()], ["nexttrack", vor], ["previoustrack", zurueck], ["seekto", (d) => { ton.currentTime = d.seekTime; }]]) try { navigator.mediaSession.setActionHandler(k, f); } catch {}

  /* ---------- Anzeige ---------- */
  const BILD = { spiel: "M8 5.5v13l10-6.5z", halt: "M8 5.5v13M16 5.5v13", vor: "M6 6v12l8.5-6zM18 6v12", zurueck: "M18 6v12l-8.5-6zM6 6v12", zufall: "M4 7h3.5l8 10H20M4 17h3.5l2.3-2.9M13.4 9.6 15.500 7H20M17.500 4.500 20 7l-2.500 2.500M17.500 14.500 20 17l-2.500 2.500", zu: "M6 6l12 12M18 6 6 18" };
  const symbol = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${BILD[n]}"/></svg>`;
  const knopf = (tat, name, bild, mehr = "") => `<button type="button" data-mu="${tat}" aria-label="${name}" ${mehr}>${symbol(bild)}</button>`;

  function stil() {
    if (document.getElementById("mu-stil")) return;
    const st = document.createElement("style"); st.id = "mu-stil";
    st.textContent = `
      .mu { position: fixed; inset: 0; z-index: 60; display: flex; flex-direction: column; background: var(--grund); color: var(--text); }
      .mu-kopf { display: flex; align-items: center; gap: 8px; padding: max(10px, env(safe-area-inset-top)) 12px 8px; border-bottom: 1px solid var(--linie); }
      .mu-kopf h2 { flex: 1; min-width: 0; margin: 0; font-size: 17px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .mu button { font: inherit; color: var(--text); cursor: pointer; }
      .mu-kopf button { min-width: 44px; min-height: 44px; border: 1px solid var(--linie); border-radius: 10px; background: var(--flaeche); }
      .mu-flaeche { flex: 1; overflow: auto; padding: 12px; }
      .mu-innen { max-width: 720px; margin: 0 auto; }
      .mu-info { color: var(--text-2); font-size: 14.5px; line-height: 1.5; }
      .mu-start { display: flex; gap: 8px; margin-bottom: 12px; }
      .mu-start button { flex: 1; min-height: 48px; border: 1px solid var(--linie); border-radius: 12px; background: var(--flaeche); font-weight: 600; }
      .mu-start button:disabled { opacity: .5; }
      .mu-liste { list-style: none; margin: 0 0 14px; padding: 0; border: 1px solid var(--linie); border-radius: 12px; background: var(--flaeche); overflow: hidden; }
      .mu-liste li + li { border-top: 1px solid var(--linie); }
      .mu-liste button { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 52px; padding: 8px 14px; border: 0; background: none; text-align: left; }
      .mu-liste b, .mu-liste .t { flex: 1; min-width: 0; overflow-wrap: anywhere; }
      .mu-liste small { flex: none; font-size: 13px; color: var(--text-2); }
      .mu-liste [aria-current] { background: var(--flaeche-2); font-weight: 600; }
      .mu-spieler { border-top: 1px solid var(--linie); background: var(--flaeche); padding: 10px 14px max(12px, env(safe-area-inset-bottom)); }
      .mu-spieler > * { max-width: 720px; margin: 0 auto; }
      .mu-titel { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .mu-meldung { color: var(--text-2); font-size: 13.5px; }
      .mu-lauf { display: flex; align-items: center; gap: 10px; font-size: 13px; color: var(--text-2); font-variant-numeric: tabular-nums; }
      .mu-lauf input { flex: 1; min-width: 0; height: 32px; accent-color: var(--akzent); }
      .mu-tasten { display: flex; justify-content: space-between; align-items: center; }
      .mu-tasten button, .mu-leiste button { min-width: 48px; min-height: 48px; border: 0; border-radius: 999px; background: none; color: var(--text); display: grid; place-items: center; cursor: pointer; }
      .mu-tasten button[aria-pressed="true"] { background: var(--flaeche-2); color: var(--akzent); }
      .mu-tasten [data-mu="pause"] { width: 60px; height: 60px; background: var(--text); color: var(--grund); }
      .mu-tasten svg, .mu-leiste svg { width: 26px; height: 26px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
      .mu-tasten button:disabled { opacity: .35; }
      .mu-leiste { display: flex; align-items: center; max-width: 720px; margin: 0 auto; padding: 2px 8px 2px 16px; border-bottom: 1px solid var(--linie); }
      .mu-leiste a { flex: 1; min-width: 0; padding: 12px 0; color: var(--text); font-weight: 600; font-size: 14.5px; text-decoration: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }`;
    document.head.appendChild(st);
  }
  const taten = { pause, vor, zurueck, zufall, stopp };
  const verbinden = (el) => el.querySelectorAll("[data-mu]").forEach((b) => b.addEventListener("click", () => taten[b.dataset.mu]()));

  function zeigen() {
    stil();
    const x = jetzt(), laeuft = !ton.paused && !ton.ended;
    // Kleine Leiste über dem Menü
    // In „Medien“ sitzt die Leiste in dessen Fußzeile, sonst über dem Menü
    const unten = document.querySelector("[data-mu-leiste]") || document.getElementById("unten"); let l = document.querySelector(".mu-leiste");
    if (l && l.parentElement !== unten) { l.remove(); l = null; }
    if (!x) l?.remove();
    else if (unten) {
      if (!l) { l = document.createElement("div"); l.className = "mu-leiste"; l.setAttribute("role", "group"); l.setAttribute("aria-label", "Musik"); unten.prepend(l); }
      l.innerHTML = `<a href="#musik">${escH(S.meldung || titel(x))}</a>${knopf("pause", laeuft ? "Pause" : "Abspielen", laeuft ? "halt" : "spiel")}${knopf("stopp", "Musik beenden", "zu")}`;
      verbinden(l);
    }
    window.RB_LEISTE?.();
    const box = document.querySelector(".mu"); if (!box) return;
    box.querySelectorAll("[data-titel]").forEach((b) => (b.dataset.titel === x?.id ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current")));
    const sp = box.querySelector(".mu-spieler"); sp.hidden = !x; if (!x) return;
    sp.innerHTML = `<div class="mu-titel">${escH(titel(x))}</div><div class="mu-meldung" role="status">${escH(S.meldung || [x.audio?.artist, `Titel ${S.i + 1} von ${S.reihe.length}`].filter(Boolean).join(" · "))}</div>
      <div class="mu-lauf"><span data-ist></span><input type="range" min="0" max="1000" value="0" aria-label="Stelle im Titel"><span data-soll></span></div>
      <div class="mu-tasten">${knopf("zufall", "Zufällige Reihenfolge", "zufall", `aria-pressed="${S.zufall}"`)}${knopf("zurueck", "Vorheriger Titel", "zurueck")}${knopf("pause", laeuft ? "Pause" : "Abspielen", laeuft ? "halt" : "spiel")}${knopf("vor", "Nächster Titel", "vor", S.i + 1 < S.reihe.length ? "" : "disabled")}${knopf("stopp", "Musik beenden", "zu")}</div>`;
    verbinden(sp);
    const r = sp.querySelector("input");
    r.addEventListener("input", () => { r.dataset.zieht = "1"; });
    r.addEventListener("change", () => { delete r.dataset.zieht; if (isFinite(ton.duration)) ton.currentTime = (r.value / 1000) * ton.duration; });
    fortschritt();
  }
  function fortschritt() {
    const sp = document.querySelector(".mu-spieler"), r = sp?.querySelector("input"); if (!r) return;
    if (!r.dataset.zieht) r.value = ton.duration ? (ton.currentTime / ton.duration) * 1000 : 0;
    sp.querySelector("[data-ist]").textContent = zeit(ton.currentTime); sp.querySelector("[data-soll]").textContent = zeit(ton.duration);
  }

  function oeffnen() {
    stil();
    if (document.querySelector(".mu")) return;
    const box = document.createElement("div"); box.className = "mu"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Musik");
    box.innerHTML = `<div class="mu-kopf"><button type="button" data-zu aria-label="Zurück">←</button><h2>Musik</h2></div><div class="mu-flaeche"><div class="mu-innen"></div></div><div class="mu-spieler" hidden></div>`;
    document.body.appendChild(box);
    const fl = box.querySelector(".mu-innen"); let stapel = [{ id: null, name: "Musik" }], ladung = 0;
    // Zurück-Geste (iPhone, Android), Taste und ←: eine Ebene höher, zuletzt zu (medien.js)
    const weg = window.RB_MEDIEN.verlauf("#musik", { tiefe: () => stapel.length, auf: (n) => { stapel = stapel.slice(0, n); laden(); }, zu: () => { box.remove(); removeEventListener("keydown", taste); } });
    const zurueckOderZu = () => weg.zuTiefe(stapel.length - 1);
    const taste = (e) => { if (e.key === "Escape") zurueckOderZu(); };
    addEventListener("keydown", taste); box.querySelector("[data-zu]").addEventListener("click", zurueckOderZu);

    async function laden() {
      const hier = stapel[stapel.length - 1], n = ++ladung; box.querySelector("h2").textContent = hier.name;
      fl.innerHTML = `<p class="mu-info">Wird aus OneDrive geladen …</p>`;
      let d;
      try { d = await inhalt(hier.id); }
      catch (e) {
        if (n !== ladung) return;
        const wo = window.ORDNER?.WURZEL ? `im Ordner „${escH(window.ORDNER.WURZEL)}“` : "auf der obersten Ebene";
        fl.innerHTML = e.status === 404 && !hier.id ? `<p class="mu-info"><b>Noch kein Ordner „Musik“ im OneDrive.</b><br>Legen Sie ihn ${wo} an und laden Sie die Musik hinein, am besten ein Unterordner je CD.</p>`
          : `<p class="mu-info">${e.offline ? "Keine Verbindung – Musik gibt es nur online." : "Konnte nicht laden: " + escH(e.message)}</p>`;
        return;
      }
      if (n !== ladung) return;
      const leer = !d.ordner.length && !d.titel.length;
      fl.innerHTML = `${leer ? `<p class="mu-info">Hier liegt noch keine Musik.</p>` : `<div class="mu-start"><button type="button" data-alle="">Alles abspielen</button><button type="button" data-alle="1">Zufällig</button></div>`}
        ${d.ordner.length ? `<ul class="mu-liste">${d.ordner.map((o) => `<li><button type="button" data-ordner="${escH(o.id)}"><b>${escH(o.name)}</b><small>${o.folder.childCount ?? ""} ›</small></button></li>`).join("")}</ul>` : ""}
        ${d.titel.length ? `<ul class="mu-liste">${d.titel.map((x) => `<li><button type="button" data-titel="${escH(x.id)}"><span class="t">${escH(titel(x))}</span><small>${x.audio?.duration ? zeit(x.audio.duration / 1000) : ""}</small></button></li>`).join("")}</ul>` : ""}
        ${d.fremd ? `<p class="mu-info">${d.fremd} Datei(en) in einem Format, das Handys nicht abspielen (z. B. WMA).</p>` : ""}`;
      fl.querySelectorAll("[data-ordner]").forEach((b, i) => b.addEventListener("click", () => { stapel.push({ id: b.dataset.ordner, name: d.ordner[i].name }); weg.tiefer(); laden(); }));
      fl.querySelectorAll("[data-titel]").forEach((b, i) => b.addEventListener("click", () => starten(d.titel, i)));
      fl.querySelectorAll("[data-alle]").forEach((b) => b.addEventListener("click", async () => {
        const text = b.textContent; b.disabled = true; b.textContent = "Wird geladen …";
        try { const l = await alleTitel(hier.id); if (l.length) await starten(l, 0, !!b.dataset.alle); else b.textContent = "Keine Titel"; }
        catch (e) { fl.insertAdjacentHTML("afterbegin", `<p class="mu-info" role="alert">${escH(e.message)}</p>`); }
        b.disabled = false; b.textContent = text;
      }));
      zeigen();
    }
    laden(); zeigen();
  }
  const ausAdresse = () => { if (location.hash === "#musik") oeffnen(); };
  addEventListener("hashchange", ausAdresse); addEventListener("DOMContentLoaded", ausAdresse);
  window.RB_MUSIK = { oeffnen, starten, zeigen, titel, anhalten: () => ton.pause(), laeuft: () => !ton.paused, stand: () => ({ i: S.i, namen: S.reihe.map((x) => x.name), zufall: S.zufall }) };
})();
