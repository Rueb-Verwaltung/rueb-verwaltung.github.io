/* Excel-Inhalt in beide Richtungen (C112)
   OneDrive → App: Jede registrierte Excel wird Blatt für Blatt Zelle für Zelle live aus OneDrive gelesen
                   (Microsoft-Excel-Schnittstelle, angezeigt wie in Excel formatiert). Kein eigener Datenbestand:
                   was in Excel steht, steht in der App.
   App → OneDrive: Eine geänderte Zelle wird einzeln in die Excel zurückgeschrieben. Formeln, Formate und alle
                   anderen Zellen bleiben unberührt. Vorher wird die Zelle neu gelesen: Hat sie inzwischen jemand
                   in Excel geändert, fragt die App, statt zu überschreiben.
   Ohne Netz: Änderungen warten auf diesem Gerät und werden mit derselben Prüfung nachgeschrieben.
   Alte .xls-Dateien kann die Schnittstelle nicht lesen → Hinweis und „In Excel öffnen“.
   Abspaltbar: braucht nur AUTH.token() und RB_EXCEL (Register). Keine Inhalte im Code oder Repo. */
(function () {
  const GRAPH = "https://graph.microsoft.com/v1.0/me/drive";
  const MAX_ZEILEN = 2000, BLOCK = 250;
  const WARTE = "rb.xlsWarte";
  const escH = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  async function api(pfad, opt = {}) {
    const tok = await AUTH.token(); if (!tok) throw new Error("Nicht angemeldet");
    let res;
    try {
      res = await fetch(GRAPH + pfad, { ...opt, headers: { Authorization: "Bearer " + tok, ...(opt.body ? { "Content-Type": "application/json" } : {}), ...(opt.headers || {}) } });
    } catch (e) { throw Object.assign(new Error("Keine Verbindung"), { offline: true }); }
    if (!res.ok) {
      let t = ""; try { t = (await res.json()).error?.code || ""; } catch {}
      throw Object.assign(new Error(res.status === 423 || /locked/i.test(t) ? "Datei ist gerade gesperrt (in Excel geöffnet?)" : `Excel ${res.status} ${t}`), { status: res.status, code: t });
    }
    return res.status === 204 ? {} : res.json();
  }
  const wb = (id) => `/items/${encodeURIComponent(id)}/workbook`;
  const ws = (id, blatt) => `${wb(id)}/worksheets/${encodeURIComponent(blatt)}`;

  /* ---------- Adressen ---------- */
  const spalteBuchst = (n) => { let s = ""; n++; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
  const spalteNr = (b) => [...b.toUpperCase()].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1;
  function startVon(adresse) {   // "Blatt 1!B3:F20" → {z:2, s:1}
    const a = String(adresse).split("!").pop().split(":")[0].replace(/\$/g, "");
    const m = /^([A-Z]+)(\d+)$/i.exec(a); return m ? { s: spalteNr(m[1]), z: +m[2] - 1 } : { s: 0, z: 0 };
  }
  const zelle = (z, s) => spalteBuchst(s) + (z + 1);

  /* ---------- Werte wie in Excel eingeben ---------- */
  function eingabeWert(t) {
    const s = String(t);
    if (s.startsWith("=")) return { formel: s };
    if (s.startsWith("'")) return { wert: s };   // erzwungener Text
    const tr = s.trim();
    if (tr === "") return { wert: "" };
    if (/^-?\d{1,3}(\.\d{3})*(,\d+)?\s*(€|%)?$|^-?\d+(,\d+)?\s*(€|%)?$/.test(tr)) {
      let n = Number(tr.replace(/[€\s]/g, "").replace(/%$/, "").replace(/\./g, "").replace(",", "."));
      if (/%$/.test(tr)) n = n / 100;
      return { wert: n };
    }
    const d = /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/.exec(tr);
    if (d) {
      const j = d[3].length === 2 ? 2000 + +d[3] : +d[3];
      const ms = Date.UTC(j, +d[2] - 1, +d[1]);
      if (!isNaN(ms)) return { wert: Math.round((ms - Date.UTC(1899, 11, 30)) / 864e5) };
    }
    if (/^(wahr|falsch)$/i.test(tr)) return { wert: /^wahr$/i.test(tr) };
    return { wert: s };
  }
  const gleich = (a, b) => String(a ?? "") === String(b ?? "");

  /* ---------- Lesen (OneDrive → App) ---------- */
  async function blaetter(id) {
    const j = await api(`${wb(id)}/worksheets?$select=id,name,visibility,position`);
    return (j.value || []).sort((a, b) => a.position - b.position);
  }
  async function blattLesen(id, blatt) {
    const u = await api(`${ws(id, blatt)}/usedRange(valuesOnly=true)?$select=address,rowCount,columnCount`);
    const st = startVon(u.address), zeilen = Math.min(u.rowCount || 0, MAX_ZEILEN), spalten = u.columnCount || 0;
    const erg = { adresse: u.address, start: st, zeilen, spalten, gekuerzt: (u.rowCount || 0) > MAX_ZEILEN, text: [], formeln: [] };
    if (!zeilen || !spalten) return erg;
    for (let z = 0; z < zeilen; z += BLOCK) {
      const bis = Math.min(zeilen, z + BLOCK) - 1;
      const adr = `${zelle(st.z + z, st.s)}:${zelle(st.z + bis, st.s + spalten - 1)}`;
      const r = await api(`${ws(id, blatt)}/range(address='${adr}')?$select=text,formulas`);
      erg.text.push(...(r.text || [])); erg.formeln.push(...(r.formulas || []));
    }
    return erg;
  }
  async function zelleLesen(id, blatt, adr) {
    const r = await api(`${ws(id, blatt)}/range(address='${adr}')?$select=text,formulas`);
    return { text: r.text?.[0]?.[0] ?? "", formel: r.formulas?.[0]?.[0] ?? "" };
  }

  /* ---------- Schreiben (App → OneDrive) ---------- */
  // vorher = Formel/Wert, wie die App die Zelle zuletzt gelesen hat. Gibt {ok} oder {konflikt, jetzt} zurück.
  async function zelleSchreiben(id, blatt, adr, vorher, eingabe, erzwingen = false) {
    const jetzt = await zelleLesen(id, blatt, adr);
    if (!erzwingen && !gleich(jetzt.formel, vorher)) return { konflikt: true, jetzt };
    const w = eingabeWert(eingabe);
    const body = w.formel != null ? { formulas: [[w.formel]] } : { values: [[w.wert]] };
    const r = await api(`${ws(id, blatt)}/range(address='${adr}')`, { method: "PATCH", body: JSON.stringify(body) });
    return { ok: true, text: r.text?.[0]?.[0] ?? "", formel: r.formulas?.[0]?.[0] ?? "" };
  }

  /* ---------- Warteschlange ohne Netz ---------- */
  const warte = () => { try { return JSON.parse(localStorage.getItem(WARTE) || "[]"); } catch { return []; } };
  const warteSetzen = (l) => { try { localStorage.setItem(WARTE, JSON.stringify(l)); } catch {} };
  async function nachschreiben() {
    const l = warte(); if (!l.length || !navigator.onLine) return { geschrieben: 0, konflikte: l.filter((x) => x.konflikt).length };
    let geschrieben = 0;
    for (const x of l) {
      if (x.konflikt) continue;
      try {
        const r = await zelleSchreiben(x.id, x.blatt, x.adr, x.vorher, x.neu);
        if (r.ok) { x.erledigt = true; geschrieben++; } else { x.konflikt = true; x.jetzt = r.jetzt.formel; }
      } catch (e) { if (e.offline) break; x.fehler = e.message; }
    }
    const rest = l.filter((x) => !x.erledigt); warteSetzen(rest);
    return { geschrieben, konflikte: rest.filter((x) => x.konflikt).length };
  }
  window.addEventListener("online", () => nachschreiben().catch(() => {}));

  /* ---------- Ansicht ---------- */
  function stil() {
    if (document.getElementById("xls-stil")) return;
    const st = document.createElement("style"); st.id = "xls-stil";
    st.textContent = `
      .xls { position: fixed; inset: 0; z-index: 60; display: flex; flex-direction: column; background: var(--grund); color: var(--text); }
      .xls-kopf { display: flex; align-items: center; gap: 8px; padding: max(10px, env(safe-area-inset-top)) 12px 8px; border-bottom: 1px solid var(--linie); }
      .xls-kopf h2 { flex: 1; min-width: 0; margin: 0; font-size: 16px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .xls-kopf button, .xls-kopf a { min-height: 40px; padding: 0 12px; border: 1px solid var(--linie); border-radius: 10px; background: var(--flaeche); color: var(--text); font: inherit; text-decoration: none; display: inline-flex; align-items: center; cursor: pointer; }
      .xls-tabs { display: flex; gap: 6px; overflow-x: auto; padding: 8px 12px; border-bottom: 1px solid var(--linie); }
      .xls-tabs button { flex: none; min-height: 36px; padding: 0 12px; border: 1px solid var(--linie); border-radius: 18px; background: var(--flaeche); color: var(--text-2); font: inherit; cursor: pointer; }
      .xls-tabs button[aria-pressed="true"] { background: var(--akzent); color: var(--grund); border-color: var(--akzent); }
      .xls-info { padding: 6px 12px; font-size: 12.5px; color: var(--text-2); }
      .xls-netz { flex: 1; overflow: auto; -webkit-overflow-scrolling: touch; }
      .xls-netz table { border-collapse: collapse; font-size: 13.5px; font-variant-numeric: tabular-nums; }
      .xls-netz th, .xls-netz td { border: 1px solid var(--linie); padding: 6px 8px; white-space: nowrap; max-width: 260px; overflow: hidden; text-overflow: ellipsis; }
      .xls-netz th { position: sticky; top: 0; background: var(--flaeche-2); color: var(--text-2); font-weight: 600; font-size: 12px; z-index: 1; }
      .xls-netz th.z { left: 0; z-index: 2; }
      .xls-netz td.z { position: sticky; left: 0; background: var(--flaeche-2); color: var(--text-2); font-size: 12px; text-align: right; }
      .xls-netz td.c { background: var(--flaeche); cursor: pointer; }
      .xls-netz td.c.f { color: var(--text-2); }
      .xls-netz td.c:hover, .xls-netz td.c:focus { outline: 2px solid var(--akzent); outline-offset: -2px; }
      .xls-netz td.c.neu { background: color-mix(in srgb, var(--marke) 18%, var(--flaeche)); }
      .xls-edit { display: grid; gap: 8px; padding: 10px 12px max(10px, env(safe-area-inset-bottom)); border-top: 1px solid var(--linie); background: var(--flaeche); }
      .xls-edit label { font-size: 12.5px; color: var(--text-2); }
      .xls-edit input { width: 100%; box-sizing: border-box; min-height: 44px; padding: 8px 10px; border: 1px solid var(--linie); border-radius: 10px; background: var(--grund); color: var(--text); font: inherit; }
      .xls-edit .reihe { display: flex; gap: 8px; }
      .xls-edit button { flex: 1; min-height: 44px; border: 1px solid var(--linie); border-radius: 10px; background: var(--flaeche-2); color: var(--text); font: inherit; cursor: pointer; }
      .xls-edit button.haupt { background: var(--akzent); color: var(--grund); border-color: var(--akzent); font-weight: 600; }
      .xls-liste { display: grid; gap: 6px; margin-top: 10px; }
      .xls-liste .zeile { display: flex; gap: 8px; align-items: center; justify-content: space-between; padding: 8px 10px; background: var(--flaeche-2); border: 1px solid var(--linie); border-radius: 10px; }
      .xls-liste .zeile span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .xls-liste select { max-width: 50%; min-height: 36px; border-radius: 8px; border: 1px solid var(--linie); background: var(--grund); color: var(--text); font: inherit; }
      .xls-liste button { min-height: 36px; padding: 0 10px; border: 1px solid var(--linie); border-radius: 8px; background: var(--flaeche); color: var(--text); font: inherit; cursor: pointer; flex: none; }
      .xls-suche { width: 100%; box-sizing: border-box; min-height: 40px; margin-top: 8px; padding: 6px 10px; border: 1px solid var(--linie); border-radius: 10px; background: var(--grund); color: var(--text); font: inherit; }
      details.xls-modul summary { cursor: pointer; padding: 8px 0; font-weight: 600; }
    `;
    document.head.appendChild(st);
  }

  async function oeffnen(id, eintrag = {}) {
    stil();
    const name = eintrag.name || "Excel";
    const box = document.createElement("div"); box.className = "xls"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", name);
    box.innerHTML = `<div class="xls-kopf"><button type="button" data-zu aria-label="Schließen">←</button><h2>${escH(name.replace(/\.xls[xm]?$/i, ""))}</h2>
        <button type="button" data-neu aria-label="Neu aus OneDrive laden">↻</button>${eintrag.webUrl ? `<a href="${escH(eintrag.webUrl)}" target="_blank" rel="noopener">In Excel</a>` : ""}</div>
      <div class="xls-tabs" role="group" aria-label="Blätter"></div><div class="xls-info">Wird aus OneDrive gelesen …</div><div class="xls-netz"></div><div class="xls-edit" hidden></div>`;
    document.body.appendChild(box);
    const zu = () => { box.remove(); window.removeEventListener("keydown", taste); };
    const taste = (e) => { if (e.key === "Escape") zu(); };
    window.addEventListener("keydown", taste);
    box.querySelector("[data-zu]").addEventListener("click", zu);
    const info = box.querySelector(".xls-info"), netz = box.querySelector(".xls-netz"), edit = box.querySelector(".xls-edit"), tabs = box.querySelector(".xls-tabs");

    if (/\.xls$/i.test(name)) {
      info.textContent = "Alte Excel-Datei (.xls): Microsoft kann sie nur in Excel selbst bearbeiten. Einmal in Excel als .xlsx speichern, dann gleicht die App sie Zelle für Zelle ab.";
      return box;
    }
    let liste = [], aktiv = null, daten = null, geaendert = new Set();
    try { liste = (await blaetter(id)).filter((b) => b.visibility === "Visible" || !b.visibility); }
    catch (e) { info.textContent = e.offline ? "Keine Verbindung – Excel-Inhalt gibt es nur online." : "Konnte die Datei nicht öffnen: " + e.message; return box; }
    tabs.innerHTML = liste.map((b) => `<button type="button" data-blatt="${escH(b.name)}" aria-pressed="false">${escH(b.name)}</button>`).join("");

    async function zeigen(blatt) {
      aktiv = blatt; edit.hidden = true; geaendert = new Set();
      tabs.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.blatt === blatt));
      info.textContent = "Wird aus OneDrive gelesen …"; netz.innerHTML = "";
      try { daten = await blattLesen(id, blatt); }
      catch (e) { info.textContent = "Blatt nicht lesbar: " + e.message; return; }
      malen();
    }
    function malen() {
      const { start, zeilen, spalten, text, formeln } = daten;
      if (!zeilen) { info.textContent = "Blatt ist leer. Tippen Sie auf „+ Zeile“, um zu beginnen."; }
      else info.textContent = `${zeilen} Zeilen · ${spalten} Spalten · live aus OneDrive${daten.gekuerzt ? ` · nur die ersten ${MAX_ZEILEN} Zeilen` : ""}. Zelle antippen zum Ändern.`;
      const sp = Math.max(spalten, 1);
      let h = `<table><thead><tr><th class="z"></th>${Array.from({ length: sp }, (_, s) => `<th>${spalteBuchst(start.s + s)}</th>`).join("")}</tr></thead><tbody>`;
      for (let z = 0; z <= zeilen; z++) {
        const neueZeile = z === zeilen;
        h += `<tr><td class="z">${start.z + z + 1}</td>`;
        for (let s = 0; s < sp; s++) {
          const adr = zelle(start.z + z, start.s + s), f = neueZeile ? "" : formeln[z]?.[s];
          h += `<td class="c${String(f ?? "").startsWith("=") ? " f" : ""}${geaendert.has(adr) ? " neu" : ""}" tabindex="0" data-z="${z}" data-s="${s}">${neueZeile ? (s === 0 ? `<span class="leise">+ Zeile</span>` : "") : escH(text[z]?.[s] ?? "")}</td>`;
        }
        h += "</tr>";
      }
      netz.innerHTML = h + "</tbody></table>";
      netz.querySelectorAll("td.c").forEach((td) => {
        const los = () => bearbeiten(+td.dataset.z, +td.dataset.s);
        td.addEventListener("click", los);
        td.addEventListener("keydown", (e) => { if (e.key === "Enter") los(); });
      });
    }
    function bearbeiten(z, s) {
      const { start, formeln, text } = daten;
      const adr = zelle(start.z + z, start.s + s);
      const vorher = formeln[z]?.[s] ?? "";
      const anzeige = String(vorher).startsWith("=") ? vorher : (text[z]?.[s] ?? "");
      edit.hidden = false;
      edit.innerHTML = `<label for="xls-wert">${escH(aktiv)} · Zelle ${adr}${String(vorher).startsWith("=") ? " · Formel" : ""}</label>
        <input id="xls-wert" value="${escH(anzeige)}" autocomplete="off" enterkeyhint="done">
        <div class="reihe"><button type="button" data-ab>Abbrechen</button><button type="button" class="haupt" data-ok>In Excel speichern</button></div>`;
      const inp = edit.querySelector("input"); inp.focus(); inp.select();
      edit.querySelector("[data-ab]").addEventListener("click", () => { edit.hidden = true; });
      const ok = async () => {
        const neu = inp.value;
        if (neu === anzeige) { edit.hidden = true; return; }
        edit.querySelector("[data-ok]").disabled = true; info.textContent = `Schreibe ${adr} in die Excel …`;
        try {
          let r = await zelleSchreiben(id, aktiv, adr, vorher, neu);
          if (r.konflikt) {
            const ja = confirm(`Zelle ${adr} wurde inzwischen in Excel geändert.\n\nJetzt in Excel: ${r.jetzt.text || "(leer)"}\nIhre Eingabe: ${neu || "(leer)"}\n\nIhre Eingabe trotzdem speichern?`);
            if (!ja) { await zeigen(aktiv); return; }
            r = await zelleSchreiben(id, aktiv, adr, vorher, neu, true);
          }
          await zeigen(aktiv); geaendert.add(adr); malen();
          info.textContent = `${adr} gespeichert – steht jetzt so in der Excel im OneDrive.`;
        } catch (e) {
          if (e.offline) {
            warteSetzen([...warte(), { id, name, blatt: aktiv, adr, vorher, neu, zeit: new Date().toISOString() }]);
            if (daten.zeilen <= z) { daten.zeilen = z + 1; daten.text[z] = []; daten.formeln[z] = []; }
            daten.text[z][s] = neu; daten.formeln[z][s] = neu; geaendert.add(adr); malen(); edit.hidden = true;
            info.textContent = `Keine Verbindung: ${adr} wartet auf diesem Gerät und wird beim nächsten Netz mit Prüfung nachgeschrieben.`;
          } else { info.textContent = `Nicht gespeichert: ${e.message}`; edit.querySelector("[data-ok]").disabled = false; }
        }
      };
      edit.querySelector("[data-ok]").addEventListener("click", ok);
      inp.addEventListener("keydown", (e) => { if (e.key === "Enter") ok(); });
    }
    tabs.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => zeigen(b.dataset.blatt)));
    box.querySelector("[data-neu]").addEventListener("click", () => aktiv && zeigen(aktiv));
    if (liste.length) await zeigen(liste[0].name); else info.textContent = "Keine sichtbaren Blätter.";
    return box;
  }

  /* ---------- Karte unter Mehr ---------- */
  async function karte(el) {
    if (!el || !window.RB_EXCEL) return;
    stil();
    el.innerHTML = `<h2>Excel-Dateien</h2><p class="leise">Wird geladen …</p>`;
    let reg;
    try {
      if (RB_EXCEL.faellig() && navigator.onLine) ({ reg } = await RB_EXCEL.suchen());
      else ({ reg } = await RB_EXCEL.laden());
      await nachschreiben().catch(() => {});
    } catch (e) { el.innerHTML = `<h2>Excel-Dateien</h2><p class="leise">${escH(e.message)}</p>`; return; }
    const alle = Object.entries(reg.dateien || {});
    const neu = RB_EXCEL.offen(reg);
    const w = warte();
    const gruppen = {};
    for (const [id, d] of alle) if (d.status !== "neu") (gruppen[d.modul] = gruppen[d.modul] || []).push([id, d]);
    const reihen = (l) => l.sort((a, b) => a[1].name.localeCompare(b[1].name, "de")).map(([id, d]) =>
      `<div class="zeile" data-name="${escH((d.name + " " + d.pfad).toLowerCase())}"><span title="${escH(d.pfad)}">${escH(d.name)}</span><button type="button" data-oeffne="${escH(id)}">Öffnen</button></div>`).join("");
    el.innerHTML = `<h2>Excel-Dateien</h2>
      <p>${alle.length} Excel-Dateien im OneDrive sind der App bekannt (Sicherungsordner ausgenommen). Jede lässt sich hier Zelle für Zelle lesen und ändern – Änderungen landen direkt in der Excel, Änderungen in Excel sofort hier.</p>
      ${w.length ? `<p class="fehler">${w.length} Änderung(en) warten auf Netz${w.some((x) => x.konflikt) ? ", davon mit Konflikt (inzwischen in Excel geändert) – bitte Datei öffnen und prüfen" : ""}.</p>` : ""}
      ${neu.length ? `<p><strong>${neu.length} neue Excel gefunden.</strong> Modul prüfen und bestätigen:</p>
        <div class="xls-liste">${neu.map(([id, d]) => `<div class="zeile"><span title="${escH(d.pfad)}">${escH(d.name)}</span>
          <select data-modul="${escH(id)}" aria-label="Modul für ${escH(d.name)}">${[...new Set([d.modul, ...RB_EXCEL.MODULE])].map((m) => `<option ${m === d.modul ? "selected" : ""}>${escH(m)}</option>`).join("")}</select></div>`).join("")}</div>
        <div class="mehr-knoepfe" style="margin-top:8px"><button type="button" id="xls-ok">Zuordnung bestätigen</button></div>` : ""}
      <input class="xls-suche" type="search" placeholder="Excel suchen …" aria-label="Excel suchen">
      ${Object.keys(gruppen).sort((a, b) => a.localeCompare(b, "de")).map((m) => `<details class="xls-modul"><summary>${escH(m)} (${gruppen[m].length})</summary><div class="xls-liste">${reihen(gruppen[m])}</div></details>`).join("")}
      <div class="mehr-knoepfe" style="margin-top:10px"><button type="button" id="xls-scan">Jetzt nach neuen Excel suchen</button></div>
      <p class="leise" style="font-size:12.5px">Stand Register: ${reg.stand ? new Date(reg.stand).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" }) : "–"}. Die Suche läuft einmal am Tag von selbst.</p>`;
    el.querySelectorAll("[data-oeffne]").forEach((b) => b.addEventListener("click", async () => {
      const id = b.dataset.oeffne, d = reg.dateien[id];
      let webUrl = d.webUrl;
      if (!webUrl) try { webUrl = (await api(`/items/${encodeURIComponent(id)}?$select=webUrl`)).webUrl; } catch {}
      oeffnen(id, { ...d, webUrl });
    }));
    const suche = el.querySelector(".xls-suche");
    suche.addEventListener("input", () => {
      const q = suche.value.trim().toLowerCase();
      el.querySelectorAll("details.xls-modul").forEach((det) => {
        let n = 0;
        det.querySelectorAll(".zeile").forEach((z) => { const an = !q || z.dataset.name.includes(q); z.hidden = !an; n += an; });
        det.hidden = !n; det.open = !!q && n > 0;
      });
    });
    el.querySelector("#xls-ok")?.addEventListener("click", async () => {
      const z = {}; el.querySelectorAll("[data-modul]").forEach((s) => { z[s.dataset.modul] = s.value; });
      try { await RB_EXCEL.bestaetigen(z); } catch (e) { alert(e.message); }
      karte(el);
    });
    el.querySelector("#xls-scan").addEventListener("click", async (e) => {
      e.target.disabled = true; e.target.textContent = "Suche läuft …";
      try { await RB_EXCEL.suchen((n) => { e.target.textContent = `Suche läuft … ${n}`; }); } catch (err) { alert(err.message); }
      karte(el);
    });
  }

  window.RB_XLS = { oeffnen, karte, blaetter, blattLesen, zelleLesen, zelleSchreiben, eingabeWert, nachschreiben, warte, spalteBuchst, startVon };
})();
