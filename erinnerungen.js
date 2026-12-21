/* Erinnerungen (C114): Fotos und Videos aus dem OneDrive-Ordner „Erinnerungen“ ansehen.
   Nur lesen: Die App legt nichts an, verschiebt, benennt oder löscht nichts.
   Ordnerstruktur bestimmt der Nutzer (z. B. Jahre, Anlässe); die App zeigt Ordner als Kacheln,
   Bilder und Videos als Vorschau-Raster, Antippen öffnet groß (Wischen/Pfeiltasten blättern).
   Bilder kommen als Vorschaubild von Microsoft (auch HEIC wird so anzeigbar), Videos über einen
   kurzlebigen Download-Link. Nichts wird auf dem Gerät gespeichert, keine Namen oder Inhalte im Code.
   Abspaltbar: braucht nur AUTH.token(). */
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
  const vorschau = (x, g = "medium") => x.thumbnails?.[0]?.[g]?.url || x.thumbnails?.[0]?.large?.url || "";
  const dauer = (ms) => { if (!ms) return ""; const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

  /* Eine Seite Ordnerinhalt; weiter = @odata.nextLink */
  async function inhalt(ordnerId, weiter) {
    const pfad = weiter || (ordnerId ? `/items/${encodeURIComponent(ordnerId)}/children` : `/root:/${(window.ORDNER ? window.ORDNER.pfad(ORDNER) : ORDNER).split("/").map(encodeURIComponent).join("/")}:/children`) + "?$top=120&$expand=thumbnails";
    const d = await api(pfad);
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
      .eri-ordner span { font-size: 12.5px; color: var(--text-2); }
      .eri-raster { display: grid; grid-template-columns: repeat(auto-fill, minmax(108px, 1fr)); gap: 3px; }
      .eri-raster button { position: relative; aspect-ratio: 1; padding: 0; border: 0; border-radius: 4px; overflow: hidden; background: var(--flaeche-2); cursor: pointer; }
      .eri-raster img { width: 100%; height: 100%; object-fit: cover; display: block; }
      .eri-raster .v { position: absolute; right: 4px; bottom: 4px; padding: 1px 6px; border-radius: 8px; background: rgba(0,0,0,.6); color: #fff; font-size: 11.5px; }
      .eri-raster .ohne { display: grid; place-items: center; width: 100%; height: 100%; font-size: 11px; color: var(--text-2); padding: 4px; overflow-wrap: anywhere; }
      .eri-mehr { display: block; margin: 14px auto 0; min-height: 44px; padding: 0 18px; border: 1px solid var(--linie); border-radius: 10px; background: var(--flaeche); color: var(--text); font: inherit; cursor: pointer; }
      .eri-gross { position: fixed; inset: 0; z-index: 61; display: flex; flex-direction: column; background: #000; color: #fff; }
      .eri-gross .leiste { display: flex; align-items: center; gap: 8px; padding: max(8px, env(safe-area-inset-top)) 10px 8px; }
      .eri-gross .leiste span { flex: 1; min-width: 0; font-size: 13.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; opacity: .85; }
      .eri-gross button, .eri-gross a { min-width: 44px; min-height: 44px; border: 1px solid rgba(255,255,255,.3); border-radius: 10px; background: rgba(255,255,255,.08); color: #fff; font: inherit; text-decoration: none; display: inline-grid; place-items: center; padding: 0 10px; cursor: pointer; }
      .eri-gross .buehne { flex: 1; min-height: 0; display: grid; place-items: center; touch-action: pan-y pinch-zoom; }
      .eri-gross img, .eri-gross video { max-width: 100%; max-height: 100%; object-fit: contain; }
      .eri-gross .hinweis { padding: 20px; text-align: center; opacity: .85; }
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
    let medien = [], weiter = null, gross = null;

    const zu = () => { if (gross) return grossZu(); box.remove(); removeEventListener("keydown", taste); if (location.hash === "#erinnerungen") history.replaceState(null, "", location.pathname + location.search); };
    const taste = (e) => {
      if (e.key === "Escape") zu();
      else if (gross && e.key === "ArrowRight") zeige(gross.i + 1);
      else if (gross && e.key === "ArrowLeft") zeige(gross.i - 1);
    };
    addEventListener("keydown", taste);
    box.querySelector("[data-zu]").addEventListener("click", zu);
    box.querySelector("[data-neu]").addEventListener("click", () => laden());

    function pfadMalen() {
      pfadEl.innerHTML = stapel.map((s, i) => i === stapel.length - 1 ? `<span>${escH(s.name)}</span>` : `<button type="button" data-ebene="${i}">${escH(s.name)}</button><span>›</span>`).join("");
      pfadEl.querySelectorAll("[data-ebene]").forEach((b) => b.addEventListener("click", () => { stapel = stapel.slice(0, +b.dataset.ebene + 1); laden(); }));
      box.querySelector("h2").textContent = stapel.length > 1 ? stapel[stapel.length - 1].name : "Erinnerungen";
    }

    function kachel(x, i) {
      const u = vorschau(x);
      return `<button type="button" data-i="${i}" aria-label="${escH((istVideo(x) ? "Video " : "Foto ") + (datumText(x) || x.name))}">${u ? `<img src="${escH(u)}" alt="" loading="lazy" decoding="async">` : `<span class="ohne">${escH(x.name)}</span>`}${istVideo(x) ? `<span class="v">▶ ${escH(dauer(x.video?.duration))}</span>` : ""}</button>`;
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
      fl.querySelectorAll("[data-ordner]").forEach((b) => b.addEventListener("click", () => { stapel.push({ id: b.dataset.ordner, name: b.dataset.name }); laden(); }));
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

    /* ---------- Großansicht ---------- */
    async function zeige(i) {
      if (i < 0 || i >= medien.length) return;
      if (!gross) {
        const g = document.createElement("div"); g.className = "eri-gross"; g.setAttribute("role", "dialog"); g.setAttribute("aria-label", "Großansicht");
        g.innerHTML = `<div class="leiste"><button type="button" data-zu aria-label="Zurück">←</button><span></span><button type="button" data-vor aria-label="Vorheriges">‹</button><button type="button" data-nach aria-label="Nächstes">›</button><a data-od target="_blank" rel="noopener">OneDrive</a></div><div class="buehne"></div>`;
        document.body.appendChild(g);
        g.querySelector("[data-zu]").addEventListener("click", grossZu);
        g.querySelector("[data-vor]").addEventListener("click", () => zeige(gross.i - 1));
        g.querySelector("[data-nach]").addEventListener("click", () => zeige(gross.i + 1));
        let x0 = null;
        g.addEventListener("touchstart", (e) => { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
        g.addEventListener("touchend", (e) => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 60) zeige(gross.i + (dx < 0 ? 1 : -1)); });
        gross = { el: g, i };
      }
      gross.i = i;
      const x = medien[i], g = gross.el, b = g.querySelector(".buehne");
      g.querySelector(".leiste span").textContent = [datumText(x), x.name].filter(Boolean).join(" · ") + `  (${i + 1}/${medien.length}${weiter ? "+" : ""})`;
      const od = g.querySelector("[data-od]"); if (x.webUrl) { od.href = x.webUrl; od.hidden = false; } else od.hidden = true;
      g.querySelector("[data-vor]").disabled = i === 0; g.querySelector("[data-nach]").disabled = i === medien.length - 1;
      b.innerHTML = `<p class="hinweis">Wird geladen …</p>`;
      try {
        if (istVideo(x)) {
          const d = await api(`/items/${encodeURIComponent(x.id)}`);
          if (gross?.i !== i) return;
          const url = d["@microsoft.graph.downloadUrl"];
          b.innerHTML = url ? `<video controls playsinline preload="metadata" ${vorschau(x, "large") ? `poster="${escH(vorschau(x, "large"))}"` : ""}><source src="${escH(url)}"></video>` : `<p class="hinweis">Video nicht abrufbar.</p>`;
          b.querySelector("video")?.addEventListener("error", () => { b.innerHTML = `<p class="hinweis">Dieses Videoformat kann der Browser nicht abspielen. Oben auf „OneDrive“ tippen.</p>`; }, true);
        } else {
          let url = "";
          try { url = (await api(`/items/${encodeURIComponent(x.id)}/thumbnails/0/c2048x2048`)).url; } catch {}
          if (gross?.i !== i) return;
          url = url || vorschau(x, "large");
          b.innerHTML = url ? `<img src="${escH(url)}" alt="${escH(datumText(x) || x.name)}">` : `<p class="hinweis">Keine Vorschau. Oben auf „OneDrive“ tippen.</p>`;
        }
      } catch (e) { if (gross?.i === i) b.innerHTML = `<p class="hinweis">${escH(e.offline ? "Keine Verbindung." : e.message)}</p>`; }
      if (i >= medien.length - 3 && weiter) mehrLaden();
    }
    function grossZu() { if (!gross) return; gross.el.querySelector("video")?.pause(); gross.el.remove(); gross = null; }

    laden();
    return box;
  }

  addEventListener("hashchange", () => { if (location.hash === "#erinnerungen") oeffnen(); });
  addEventListener("DOMContentLoaded", () => { if (location.hash === "#erinnerungen") oeffnen(); });
  window.RB_ERI = { oeffnen, inhalt, istBild, istVideo, ORDNER };
})();
