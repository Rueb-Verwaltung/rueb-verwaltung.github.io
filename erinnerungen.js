/* Erinnerungen (C114): Fotos und Videos aus dem OneDrive-Ordner „Erinnerungen“ ansehen.
   Nur lesen: Die App legt nichts an, verschiebt, benennt oder löscht nichts.
   Ordnerstruktur bestimmt der Nutzer (z. B. Jahre, Anlässe); die App zeigt Ordner als Kacheln,
   Bilder und Videos als Vorschau-Raster, Antippen öffnet groß (Wischen/Pfeiltasten blättern).
   Kacheln sind Vorschaubilder von Microsoft (auch HEIC wird so anzeigbar), die Großansicht lädt das Original
   nach (C205), Videos kommen in Teilstücken (laden.js, C208). Nichts wird auf dem Gerät gespeichert, keine Namen oder Inhalte im Code.
   Diashow (C252): zufällige Fotos und Videos aus dem offenen Ordner samt Unterordnern; Ordner und Dateien mit PRIVAT im Namen bleiben draußen.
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

  const kinder = (id) => id ? `/items/${encodeURIComponent(id)}/children` : `/root:/${(window.ORDNER ? window.ORDNER.pfad(ORDNER) : ORDNER).split("/").map(encodeURIComponent).join("/")}:/children`;
  /* Eine Seite Ordnerinhalt; weiter = @odata.nextLink */
  async function inhalt(ordnerId, weiter) {
    const pfad = weiter || kinder(ordnerId) + "?$top=120&$expand=thumbnails";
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

  /* Diashow (C252): liest die Ordner nach und nach in zufälliger Reihenfolge; gezogen wird aus allem, was schon gefunden ist.
     Jedes Bild kommt einmal dran, bevor sich eines wiederholt. Formate, die kein Browser abspielt (AVI, WMV …), bleiben draußen. */
  const FELDER = "?$select=id,name,size,webUrl,file,folder,image,photo,video,fileSystemInfo&$top=200", SPIELBAR = /\.(mp4|m4v|mov|webm|3gp)$/i;
  function sammler(ordnerId, melden) {
    const offen = [kinder(ordnerId) + FELDER]; let frisch = [], gesehen = [], laeuft = 0, gelesen = 0, halt = false, letztes = null;
    const s = { fehler: null, anzahl: () => frisch.length + gesehen.length, fertig: () => halt || (!offen.length && !laeuft), stopp() { halt = true; offen.length = 0; },
      // notfalls: lieber wiederholen als stehen bleiben, solange ein Ordner noch auf sich warten lässt
      ziehen(notfalls) {
        if (!frisch.length && (notfalls || s.fertig())) { frisch = gesehen; gesehen = []; }
        if (!frisch.length) return null;
        let i = Math.floor(Math.random() * frisch.length); if (frisch[i] === letztes && frisch.length > 1) i = (i + 1) % frisch.length;
        const x = letztes = frisch[i]; frisch[i] = frisch[frisch.length - 1]; frisch.pop(); gesehen.push(x); return x;
      } };
    async function lesen(pfad, versuch = 0) {
      try {
        const d = await api(pfad); if (halt) return; gelesen++;
        for (const x of d.value || []) {
          if (/privat/i.test(x.name)) continue;
          if (x.folder) { if (x.folder.childCount !== 0) offen.push(kinder(x.id) + FELDER); }
          else if (x.file && (istVideo(x) ? SPIELBAR.test(x.name) : istBild(x))) frisch.push(x);
        }
        if (d["@odata.nextLink"]) offen.push(d["@odata.nextLink"]);
      } catch (e) {
        if (halt) return;
        // OneDrive bremst oder das Netz ist kurz weg: später noch einmal, sonst fehlt nur dieser Ordner
        if (gelesen && versuch < 3 && (e.offline || e.status === 429 || e.status >= 500)) { await new Promise((f) => setTimeout(f, 5000 * (versuch + 1))); return halt ? undefined : lesen(pfad, versuch + 1); }
        s.fehler = e;
      }
    }
    (function los() {
      while (!halt && laeuft < 3 && offen.length) { laeuft++; lesen(offen.splice(Math.floor(Math.random() * offen.length), 1)[0]).then(() => { laeuft--; los(); if (!halt) melden(s); }); }
    })();
    return s;
  }

  function stil() {
    if (document.getElementById("eri-stil")) return;
    const st = document.createElement("style"); st.id = "eri-stil";
    st.textContent = `
      .eri { position: fixed; inset: 0; z-index: 60; display: flex; flex-direction: column; background: var(--grund); color: var(--text); }
      .eri-fuss { flex: none; background: var(--flaeche); } .eri-werkzeug { max-width: 720px; margin: 0 auto; padding: 8px 16px; border-top: 1px solid var(--linie); }
      .eri-werkzeug[hidden] { display: none; }
      .eri-werkzeug button { width: 100%; min-height: 48px; border: 1px solid var(--linie); border-radius: 12px; background: var(--flaeche-2); color: var(--text); font: inherit; font-weight: 600; cursor: pointer; }
      .eri-fuss .mu-leiste { border-top: 1px solid var(--linie); border-bottom: 0; }
      .eri-pfad { display: flex; gap: 4px; overflow-x: auto; padding: 6px 16px; font-size: 13px; color: var(--text-2); white-space: nowrap; }
      .eri-pfad button { border: 0; background: none; color: var(--akzent); font: inherit; padding: 4px 2px; cursor: pointer; }
      .eri-flaeche { flex: 1; overflow: auto; -webkit-overflow-scrolling: touch; padding: 10px 16px 16px; }
      .eri-pfad:not(:has(button)), .eri-mehr[hidden] { display: none !important; }   /* oberste Ebene: Der Titel steht schon im Kopf */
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
    box.innerHTML = `<div class="med-oben"><button type="button" data-zu aria-label="Schließen">←</button><h2>Erinnerungen</h2><button type="button" data-neu aria-label="Neu laden">↻</button></div>
      <nav class="eri-pfad" aria-label="Ordnerpfad"></nav><div class="eri-flaeche"><p class="eri-info">Wird aus OneDrive geladen …</p></div><div class="eri-fuss" data-mu-leiste><div class="eri-werkzeug" hidden><button type="button" data-diashow>▶ Diashow</button></div></div>`;
    window.RB_MEDIEN.leiste(box, "#erinnerungen"); document.body.appendChild(box);
    const pfadEl = box.querySelector(".eri-pfad"), fl = box.querySelector(".eri-flaeche");
    let stapel = [{ id: null, name: ORDNER }];   // Ordnerpfad
    let medien = [], weiter = null;

    // Zurück-Geste (iPhone, Android): eine Ordnerebene höher, zuletzt zu; ← und Escape schließen ganz
    const weg = window.RB_MEDIEN.verlauf("#erinnerungen", { tiefe: () => stapel.length, auf: (n) => { stapel = stapel.slice(0, n); laden(); }, zu: () => { showAb(); box.remove(); removeEventListener("keydown", taste); window.RB_MUSIK?.zeigen(); } });
    const zu = () => weg.zuTiefe(0);
    const taste = (e) => {
      if (e.key === "Escape" && !window.RB_MEDIEN.offen() && !document.querySelector(".mu")) zu();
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
      return `<button type="button" data-i="${i}" aria-label="${escH((istVideo(x) ? "Video " : "Foto ") + (datumText(x) || x.name))}">${window.RB_MEDIEN.hatKachel(x) ? window.RB_MEDIEN.kachelHtml(x) : `<span class="ohne">${escH(x.name)}</span>`}${istVideo(x) ? `<span class="v">▶ ${escH(dauer(x.video?.duration))}</span>` : ""}</button>`;
    }

    /* Start, sobald genug für eine bunte Mischung da ist, spätestens nach 4 Sekunden mit dem, was gefunden wurde */
    const werkzeug = box.querySelector(".eri-werkzeug"), showKnopf = box.querySelector("[data-diashow]"); let show = null, showUhr = 0;
    function showAb() { clearTimeout(showUhr); show?.stopp(); show = null; showKnopf.disabled = false; showKnopf.textContent = "▶ Diashow"; }
    showKnopf.addEventListener("click", () => {
      showAb(); showKnopf.disabled = true; showKnopf.textContent = "Diashow wird zusammengestellt …"; let spaet = false, an = false;
      const pruefen = (s) => {
        if (an || s !== show) return;
        if (window.RB_MEDIEN.offen() || document.querySelector(".mu, dialog[open]")) return showAb();   // inzwischen etwas anderes geöffnet
        if (!s.anzahl()) { if (s.fertig()) { const e = s.fehler; showAb(); alert(e ? (e.offline ? "Keine Verbindung – die Diashow gibt es nur online." : "Konnte nicht laden: " + e.message) : "Hier gibt es keine Fotos oder Videos für die Diashow."); } return; }
        if (!spaet && !s.fertig() && s.anzahl() < 100) return;
        an = true; clearTimeout(showUhr); showKnopf.disabled = false; showKnopf.textContent = "▶ Diashow";
        const reihe = [], mehr = (notfalls) => { for (let i = 0; i < (notfalls ? 1 : 6); i++) { const x = s.ziehen(notfalls); if (!x) break; reihe.push(x); } }; mehr();
        window.RB_MEDIEN.zeigen(reihe, 0, { mehr, diashow: true, ende: () => { if (s === show) showAb(); } });
      };
      const s = show = sammler(stapel[stapel.length - 1].id, pruefen); showUhr = setTimeout(() => { spaet = true; pruefen(s); }, 4000);
    });

    async function laden() {
      showAb(); werkzeug.hidden = true; pfadMalen();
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
      werkzeug.hidden = false;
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

    laden(); window.RB_MUSIK?.zeigen();
    return box;
  }

  addEventListener("hashchange", () => { if (location.hash === "#erinnerungen") oeffnen(); });
  addEventListener("DOMContentLoaded", () => { if (location.hash === "#erinnerungen") oeffnen(); });
  window.RB_ERI = { oeffnen, inhalt, istBild, istVideo, ORDNER };
})();
