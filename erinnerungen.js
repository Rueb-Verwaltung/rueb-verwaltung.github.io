/* Erinnerungen (C114): Fotos und Videos aus dem OneDrive-Ordner „Erinnerungen“ ansehen.
   Nur lesen: Die App legt nichts an, verschiebt, benennt oder löscht nichts.
   Ordnerstruktur bestimmt der Nutzer (z. B. Jahre, Anlässe); die App zeigt Ordner als Kacheln,
   Bilder und Videos als Vorschau-Raster, Antippen öffnet groß (Wischen/Pfeiltasten blättern).
   Kacheln sind Vorschaubilder von Microsoft (auch HEIC wird so anzeigbar), die Großansicht lädt das Original
   nach (C205), Videos kommen über einen kurzlebigen Download-Link. Nichts wird auf dem Gerät gespeichert, keine Namen oder Inhalte im Code.
   Die Großansicht kommt aus medien.js (C118). Abspaltbar: braucht nur AUTH.token() und RB_MEDIEN. */
(function () {
  const GRAPH = "https://graph.microsoft.com/v1.0/me/drive";
  const ORDNER = "Erinnerungen";
  const escH = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  async function api(pfadOderUrl) {
    const tok = await AUTH.token(); if (!tok) throw new Error("Nicht angemeldet");
    let res;
    try { res = await fetch(pfadOderUrl.startsWith("https://") ? pfadOderUrl : GRAPH + pfadOderUrl, { headers: { Authorization: "Bearer " + tok } }); }
    catch { throw Object.assign(new Error("Keine Verbindung"), { offline: true }); }
    if (!res.ok) throw Object.assign(new Error("OneDrive " + res.status), { status: res.status });
    return res.json();
  }

  const istBild = (x) => !!(x.image || x.photo || /^image\//.test(x.file?.mimeType || "") || /\.(jpe?g|png|gif|heic|heif|webp|bmp|tiff?)$/i.test(x.name));
  const istVideo = (x) => !!(x.video || /^video\//.test(x.file?.mimeType || "") || /\.(mp4|mov|m4v|3gp|avi|mkv|wmv|mts)$/i.test(x.name));
  const datum = (x) => x.photo?.takenDateTime || x.fileSystemInfo?.createdDateTime || x.createdDateTime || "";
  const datumText = (x) => { const d = datum(x); return d ? new Date(d).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) : ""; };
  const dauer = (ms) => { if (!ms) return ""; const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

  /* Eine Seite Ordnerinhalt; weiter = @odata.nextLink */
  async function inhalt(ordnerId, weiter) {
    const pfad = weiter || (ordnerId ? `/items/${encodeURIComponent(ordnerId)}/children` : `/root:/${(window.ORDNER ? window.ORDNER.pfad(ORDNER) : ORDNER).split("/").map(encodeURIComponent).join("/")}:/children`) + "?$top=120&$expand=thumbnails";
    const d = await (weiter ? api(pfad) : window.RB_MEDIEN.mitVorschau(api, pfad));   // Kacheln in passender Größe (C205)
    const ordner = [], medien = [];
    for (const x of d.value || []) {
      if (x.folder) ordner.push(x);
      else if (x.file && (istBild(x) || istVideo(x))) medien.push(x);
    }
    return { ordner, medien, weiter: d["@odata.nextLink"] || null };
  }
  const sortOrdner = (l) => l.sort((a, b) => a.name.localeCompare(b.name, "de", { numeric: true }));
  const sortMedien = (l) => l.sort((a, b) => (datum(a) || a.name).localeCompare(datum(b) || b.name));

  function stil() {
    if (document.getElementById("eri-stil")) return;
    const st = document.createElement("style"); st.id = "eri-stil";
    st.textContent = `
      .eri { position: fixed; inset: 0; z-index: 60; display: flex; flex-direction: column; background: var(--grund); color: var(--text); }
      .eri-kopf { display: flex; align-items: center; gap: 8px; padding: max(10px, env(safe-area-inset-top)) 12px 8px; border-bottom: 1px solid var(--linie); }
      .eri-kopf h2 { flex: 1; min-width: 0; margin: 0; font-size: 17px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .eri-kopf button { min-width: 44px; min-height: 44px; border: 1px solid var(--linie); border-radius: 10px; background: var(--flaeche); color: var(--text); font: inherit; cursor: pointer; }
      .eri-pfad { display: flex; gap: 4px; overflow-x: auto; padding: 6px 12px; font-size: 13px; color: var(--text-2); white-space: nowrap; }
      .eri-pfad button { border: 0; background: none; color: var(--akzent); font: inherit; padding: 4px 2px; cursor: pointer; }
      .eri-flaeche { flex: 1; overflow: auto; -webkit-overflow-scrolling: touch; padding: 10px 12px max(16px, env(safe-area-inset-bottom)); }
      .eri-info { color: var(--text-2); font-size: 14px; line-height: 1.5; max-width: 560px; }
      .eri-ordner { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; margin-bottom: 14px; }
      .eri-ordner button { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; min-height: 64px; padding: 12px; text-align: left;
        border: 1px solid var(--linie); border-radius: 12px; background: var(--flaeche); color: var(--text); font: inherit; cursor: pointer; }
      .eri-ordner b { font-size: 15px; overflow-wrap: anywhere; }
      .eri-ordner span { font-size: 13px; color: var(--text-2); }
      .eri-raster { display: grid; grid-template-columns: repeat(auto-fill, minmax(108px, 1fr)); gap: 3px; }
      .eri-raster button { position: relative; aspect-ratio: 1; padding: 0; border: 0; border-radius: 4px; overflow: hidden; background: var(--flaeche-2); cursor: pointer; }
      .eri-raster img { width: 100%; height: 100%; object-fit: cover; display: block; }
      .eri-raster .v { position: absolute; right: 4px; bottom: 4px; padding: 1px 6px; border-radius: 8px; background: rgba(0,0,0,.6); color: #fff; font-size: 11.5px; }
      .eri-raster .ohne { display: grid; place-items: center; width: 100%; height: 100%; font-size: 12px; color: var(--text-2); padding: 4px; overflow-wrap: anywhere; }
      .eri-mehr { display: block; margin: 14px auto 0; min-height: 44px; padding: 0 18px; border: 1px solid var(--linie); border-radius: 10px; background: var(--flaeche); color: var(--text); font: inherit; cursor: pointer; }
    `;
    document.head.appendChild(st);
  }

  function oeffnen() {
    stil();
    if (document.querySelector(".eri")) return;
    const box = document.createElement("div"); box.className = "eri"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Erinnerungen");
    box.innerHTML = `<div class="eri-kopf"><button type="button" data-zu aria-label="Schließen">←</button><h2>Erinnerungen</h2><button type="button" data-neu aria-label="Neu laden">↻</button></div>
      <nav class="eri-pfad" aria-label="Ordnerpfad"></nav><div class="eri-flaeche"><p class="eri-info">Wird aus OneDrive geladen …</p></div>`;
    document.body.appendChild(box);
    const pfadEl = box.querySelector(".eri-pfad"), fl = box.querySelector(".eri-flaeche");
    let stapel = [{ id: null, name: ORDNER }];   // Ordnerpfad
    let medien = [], weiter = null;

    // Zurück-Geste (iPhone, Android): eine Ordnerebene höher, zuletzt zu; ← und Escape schließen ganz
    const weg = window.RB_MEDIEN.verlauf("#erinnerungen", { tiefe: () => stapel.length, auf: (n) => { stapel = stapel.slice(0, n); laden(); }, zu: () => { box.remove(); removeEventListener("keydown", taste); } });
    const zu = () => weg.zuTiefe(0);
    const taste = (e) => {
      if (e.key === "Escape" && !window.RB_MEDIEN.offen()) zu();
    };
    addEventListener("keydown", taste);
    box.querySelector("[data-zu]").addEventListener("click", zu);
    box.querySelector("[data-neu]").addEventListener("click", () => laden());

    function pfadMalen() {
      pfadEl.innerHTML = stapel.map((s, i) => i === stapel.length - 1 ? `<span>${escH(s.name)}</span>` : `<button type="button" data-ebene="${i}">${escH(s.name)}</button><span>›</span>`).join("");
      pfadEl.querySelectorAll("[data-ebene]").forEach((b) => b.addEventListener("click", () => weg.zuTiefe(+b.dataset.ebene + 1)));
      box.querySelector("h2").textContent = stapel.length > 1 ? stapel[stapel.length - 1].name : "Erinnerungen";
    }

    function kachel(x, i) {
      return `<button type="button" data-i="${i}" aria-label="${escH((istVideo(x) ? "Video " : "Foto ") + (datumText(x) || x.name))}">${window.RB_MEDIEN.kachelbild(x) ? window.RB_MEDIEN.kachelHtml(x) : `<span class="ohne">${escH(x.name)}</span>`}${istVideo(x) ? `<span class="v">▶ ${escH(dauer(x.video?.duration))}</span>` : ""}</button>`;
    }

    async function laden() {
      pfadMalen();
      fl.innerHTML = `<p class="eri-info">Wird aus OneDrive geladen …</p>`;
      let erst;
      try { erst = await inhalt(stapel[stapel.length - 1].id); }
      catch (e) {
        if (e.status === 404 && stapel.length === 1) {
          fl.innerHTML = `<p class="eri-info"><b>Noch kein Ordner „${ORDNER}“ im OneDrive.</b><br>So geht es los: In OneDrive (${window.ORDNER?.WURZEL ? `im Ordner „${window.ORDNER.WURZEL}“` : "oberste Ebene"}) einen Ordner „${ORDNER}“ anlegen und die Fotos und Videos von der Festplatte hineinladen – am besten in Unterordnern nach Jahr oder Anlass (z. B. „1995“, „2018 Hochzeit“). Die App zeigt dann alles hier an, Ordner für Ordner. Sie liest nur und verändert nichts.</p>`;
        } else fl.innerHTML = `<p class="eri-info">${e.offline ? "Keine Verbindung – Erinnerungen gibt es nur online." : "Konnte nicht laden: " + escH(e.message)}</p>`;
        return;
      }
      medien = sortMedien(erst.medien); weiter = erst.weiter;
      const ordner = sortOrdner(erst.ordner);
      if (!ordner.length && !medien.length && !weiter) {
        fl.innerHTML = `<p class="eri-info">${stapel.length === 1 ? `Der Ordner „${ORDNER}“ ist noch leer. Fotos und Videos dort hineinladen, gern in Unterordnern nach Jahr oder Anlass.` : "Dieser Ordner enthält keine Fotos oder Videos."}</p>`;
        return;
      }
      fl.innerHTML = `${ordner.length ? `<div class="eri-ordner">${ordner.map((o) => `<button type="button" data-ordner="${escH(o.id)}" data-name="${escH(o.name)}"><b>${escH(o.name)}</b><span>${o.folder.childCount ?? ""} Einträge</span></button>`).join("")}</div>` : ""}
        <div class="eri-raster">${medien.map(kachel).join("")}</div><button type="button" class="eri-mehr" ${weiter ? "" : "hidden"}>Weitere laden</button>`;
      fl.querySelectorAll("[data-ordner]").forEach((b) => b.addEventListener("click", () => { stapel.push({ id: b.dataset.ordner, name: b.dataset.name }); weg.tiefer(); laden(); }));
      rasterVerbinden();
      fl.querySelector(".eri-mehr").addEventListener("click", mehrLaden);
      fl.scrollTop = 0;
    }
    function rasterVerbinden() {
      fl.querySelectorAll(".eri-raster [data-i]").forEach((b) => { if (!b.dataset.an) { b.dataset.an = 1; b.addEventListener("click", () => zeige(+b.dataset.i)); } });
    }
    async function mehrLaden() {
      if (!weiter) return;
      const knopf = fl.querySelector(".eri-mehr"); knopf.disabled = true; knopf.textContent = "Wird geladen …";
      try {
        const n = await inhalt(null, weiter);
        const start = medien.length; medien.push(...n.medien); weiter = n.weiter;
        fl.querySelector(".eri-raster").insertAdjacentHTML("beforeend", n.medien.map((x, k) => kachel(x, start + k)).join(""));
        rasterVerbinden();
      } catch (e) { alert(e.message); }
      knopf.disabled = false; knopf.textContent = "Weitere laden"; knopf.hidden = !weiter;
    }

    // Großansicht: gemeinsamer Betrachter (medien.js); die Liste wächst beim Nachladen mit
    const zeige = (i) => window.RB_MEDIEN.zeigen(medien, i, { mehr: () => weiter && mehrLaden() });

    laden();
    return box;
  }

  addEventListener("hashchange", () => { if (location.hash === "#erinnerungen") oeffnen(); });
  addEventListener("DOMContentLoaded", () => { if (location.hash === "#erinnerungen") oeffnen(); });
  window.RB_ERI = { oeffnen, inhalt, istBild, istVideo, ORDNER };
})();
