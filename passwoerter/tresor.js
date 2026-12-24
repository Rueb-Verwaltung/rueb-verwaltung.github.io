/* Passwörter – Tresor: verschlüsselte Datei im KeePass-Format (KDBX 4, AES-256, Argon2id) im eigenen OneDrive.
   Verschlüsselt wird nur auf dem Gerät. OneDrive bekommt ausschließlich die verschlüsselte Datei.
   Hauptpasswort und entschlüsselte Daten liegen nur im Arbeitsspeicher, nie im Gerätespeicher, nie im Protokoll.
   Keine eigene Kryptografie: Format aus kdbxweb, Argon2 aus hash-wasm (lib/LIESMICH.md). */
"use strict";
window.TRESOR = (function () {
  const K = window.kdbxweb;
  const ORDNERPFAD = "Rüb-Verwaltung App/Passwörter", DATEI = ORDNERPFAD + "/Familie.kdbx", SICHERUNG = ORDNERPFAD + "/Sicherung";
  const CLIENT = "d6c8954f-e242-407e-a7d3-45919bc259c7", TENANT = "6340eda6-50c9-41ee-97fc-6651dae5e2a6";
  const LAUFWERK = "https://graph.microsoft.com/v1.0/me/drive";
  // Argon2id: 64 MB Speicher, 4 Durchläufe, 2 Bahnen (über der OWASP-Mindestempfehlung, läuft auch auf älteren Handys)
  const ARGON = { M: 64 * 1024 * 1024, I: 4, P: 2 };
  const BEREICHE = ["Banken", "Behörden", "Einkauf", "Haus und Vermietung", "Technik"];
  const fehler = (text, art) => Object.assign(new Error(text), { art });

  K.CryptoEngine.setArgon2Impl(async (passwort, salz, speicherKiB, durchlaeufe, laenge, bahnen, typ, version) => {
    if (version !== 0x13) throw fehler("Diese Argon2-Fassung wird nicht unterstützt.");
    const f = typ === K.CryptoEngine.Argon2TypeArgon2id ? hashwasm.argon2id : hashwasm.argon2d;
    const erg = await f({ password: new Uint8Array(passwort), salt: new Uint8Array(salz), memorySize: speicherKiB, iterations: durchlaeufe, hashLength: laenge, parallelism: bahnen, outputType: "binary" });
    return erg.buffer.slice(erg.byteOffset, erg.byteOffset + erg.byteLength);
  });

  /* ---------- Anmeldung: nutzt die vorhandene Anmeldung der Rüb-App, Zugriffstoken nur im Arbeitsspeicher ---------- */
  let TOKEN = null;
  function anmeldungen() {
    return ["rb.", "ka.", "se.", "fa.", "rc."].map((p) => { try { return JSON.parse(localStorage.getItem(p + "token")); } catch { return null; } })
      .filter((t) => t && t.refresh).sort((a, b) => (b.ablauf || 0) - (a.ablauf || 0)).map((t) => t.refresh);
  }
  async function token() {
    if (TOKEN && Date.now() < TOKEN.ablauf) return TOKEN.access;
    for (const refresh of [...new Set(anmeldungen())]) {
      const res = await fetch(`https://login.microsoftonline.com/${TENANT}/oauth2/v2.0/token`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: CLIENT, scope: "openid profile offline_access Files.ReadWrite", grant_type: "refresh_token", refresh_token: refresh }) });
      const j = await res.json().catch(() => ({}));
      if (res.ok && j.access_token) { TOKEN = { access: j.access_token, ablauf: Date.now() + (j.expires_in - 60) * 1000 }; return TOKEN.access; }
      if (res.status >= 500 || res.status === 429) throw new TypeError("Microsoft antwortet gerade nicht.");
    }
    throw fehler("Bitte zuerst auf der Startseite anmelden.", "anmelden");
  }

  /* ---------- OneDrive ---------- */
  const url = (p) => `${LAUFWERK}/root:/${ORDNER.pfad(p).split("/").filter(Boolean).map(encodeURIComponent).join("/")}`;
  async function ruf(adresse, { method = "GET", body, headers = {} } = {}) {
    const res = await fetch(adresse, { method, body, cache: "no-store", headers: { Authorization: "Bearer " + await token(), ...headers } });
    if (res.status === 404) return null;
    if (res.status === 401) { TOKEN = null; throw fehler("Bitte zuerst auf der Startseite anmelden.", "anmelden"); }
    if (res.status === 412) throw fehler("Inzwischen geändert.", "konflikt");
    if (res.status === 409) throw fehler("Gibt es schon.", "vorhanden");
    if (!res.ok) throw fehler(`OneDrive-Fehler (${res.status})`);
    return res.json();
  }
  // Der App-Ordner muss sicher gefunden sein; sonst entstünde bei einer Störung ein zweiter, leerer Tresor
  async function ortKlar() {
    await ORDNER.klaeren(await token());
    if (!ORDNER.stand().neu) throw fehler("Der App-Ordner im OneDrive wurde nicht gefunden. Es wurde nichts geändert.");
  }
  async function ordnerSicher(p) {
    if (await ruf(`${url(p)}?$select=id`)) return;
    const teile = p.split("/"), name = teile.pop(), eltern = teile.join("/");
    if (eltern !== "Rüb-Verwaltung App") await ordnerSicher(eltern);
    try { await ruf(`${url(eltern)}:/children`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, folder: {}, "@microsoft.graph.conflictBehavior": "fail" }) }); }
    catch (e) { if (e.art !== "vorhanden") throw e; }
  }
  async function holen() {
    await ortKlar();
    const m = await ruf(`${url(DATEI)}?select=id,eTag,@microsoft.graph.downloadUrl`);
    if (!m) return null;
    const res = await fetch(m["@microsoft.graph.downloadUrl"], { cache: "no-store" });
    if (!res.ok) throw fehler(`Der Tresor konnte nicht geladen werden (${res.status}).`);
    return { bytes: await res.arrayBuffer(), etag: m.eTag };
  }
  const BIN = { "Content-Type": "application/octet-stream" };
  // Vor dem ersten Speichern des Tages den bisherigen (verschlüsselten) Stand kopieren
  let gesichert = "";
  async function sichern(bytes) {
    const tag = new Date().toLocaleDateString("sv");
    if (gesichert === tag) return;
    await ordnerSicher(SICHERUNG);
    try { await ruf(`${url(`${SICHERUNG}/Familie-${tag}.kdbx`)}:/content?@microsoft.graph.conflictBehavior=fail`, { method: "PUT", body: bytes, headers: BIN }); }
    catch (e) { if (e.art !== "vorhanden" && e.art !== "konflikt") throw e; }
    gesichert = tag;
  }

  /* ---------- Tresor ---------- */
  let db = null, bytes = null, etag = null, schluessel = null;   // schluessel: Hauptpasswort, im Speicher verschleiert (ProtectedValue)
  const zugang = (pv) => new K.Credentials(pv);
  async function entschluesseln(b, pv) {
    try { return await K.Kdbx.load(b, zugang(pv)); }
    catch (e) {
      if (e.code === K.Consts.ErrorCodes.InvalidKey) throw fehler("Das Hauptpasswort stimmt nicht.", "passwort");
      throw fehler("Die Tresor-Datei ist beschädigt oder kein KeePass-Format. Bitte im OneDrive eine frühere Version oder die Sicherung wiederherstellen.", "defekt");
    }
  }
  function verschluesselungSetzen(d) {
    d.setKdf(K.Consts.KdfId.Argon2id);
    const p = d.header.kdfParameters, V = K.VarDictionary.ValueType;
    p.set("M", V.UInt64, K.Int64.from(ARGON.M)); p.set("I", V.UInt64, K.Int64.from(ARGON.I)); p.set("P", V.UInt32, ARGON.P);
  }
  const anzahl = (d) => { let n = 0; for (const e of d.getDefaultGroup().allEntries()) n += e ? 1 : 0; return n; };
  // Verschlüsseln und vor dem Hochladen gegenprüfen: Die neue Fassung muss sich öffnen lassen und gleich viele Einträge haben
  async function packen(d, pv) {
    d.cleanup({ historyRules: true });
    const b = await d.save();
    const probe = await entschluesseln(b, pv);
    if (anzahl(probe) !== anzahl(d)) throw fehler("Die Gegenprüfung ist fehlgeschlagen. Es wurde nichts gespeichert.");
    return b;
  }

  async function anlegen(passwort) {
    await ortKlar();
    if (await ruf(`${url(DATEI)}?$select=id`)) throw fehler("Es gibt schon einen Tresor. Bitte neu laden.", "vorhanden");
    const pv = K.ProtectedValue.fromString(passwort);
    const d = K.Kdbx.create(zugang(pv), "Familie");
    d.setVersion(4); verschluesselungSetzen(d);
    d.getDefaultGroup().name = "Allgemein";
    for (const n of BEREICHE) d.createGroup(d.getDefaultGroup(), n);
    d.createRecycleBin(); d.getGroup(d.meta.recycleBinUuid).name = "Papierkorb";
    const b = await packen(d, pv);
    await ordnerSicher(ORDNERPFAD);
    const m = await ruf(`${url(DATEI)}:/content?@microsoft.graph.conflictBehavior=fail`, { method: "PUT", body: b, headers: BIN });
    d.removeLocalEditState();
    db = d; bytes = b; etag = m.eTag; schluessel = pv;
  }
  async function oeffnen(passwort) {
    const f = await holen();
    if (!f) throw fehler("Es gibt noch keinen Tresor. Bitte neu laden.");
    const pv = K.ProtectedValue.fromString(passwort);
    db = await entschluesseln(f.bytes, pv); bytes = f.bytes; etag = f.etag; schluessel = pv;
  }

  let kette = Promise.resolve();
  // Ändern und speichern, immer nacheinander. Hat das andere Gerät inzwischen gespeichert, werden beide Stände zusammengeführt.
  function aendern(mutator) {
    const lauf = kette.then(() => aendernJetzt(mutator));
    kette = lauf.catch(() => {});
    return lauf;
  }
  async function aendernJetzt(mutator) {
    if (!db) throw fehler("Der Tresor ist gesperrt.");
    try {
      const erg = mutator(db);
      for (let versuch = 0; versuch < 4; versuch++) {
        const b = await packen(db, schluessel);
        await sichern(bytes);
        try {
          const m = await ruf(`${url(DATEI)}:/content`, { method: "PUT", body: b, headers: { ...BIN, "If-Match": etag } });
          if (!m) throw fehler("Der Tresor wurde im OneDrive nicht gefunden. Es wurde nichts gespeichert.");
          db.removeLocalEditState(); bytes = b; etag = m.eTag;
          return erg;
        } catch (e) {
          if (e.art !== "konflikt") throw e;
          const f = await holen();
          if (!f) throw fehler("Der Tresor wurde im OneDrive nicht gefunden. Es wurde nichts gespeichert.");
          let fern;
          try { fern = await entschluesseln(f.bytes, schluessel); }
          catch (x) { throw x.art === "passwort" ? fehler("Das Hauptpasswort wurde auf einem anderen Gerät geändert. Bitte sperren und neu öffnen.") : x; }
          db.merge(fern); bytes = f.bytes; etag = f.etag;
        }
      }
      throw fehler("Speichern nicht möglich, bitte noch einmal versuchen.");
    } catch (e) {
      // Nichts Halbes behalten: zurück auf den letzten gespeicherten Stand
      try { db = await entschluesseln(bytes, schluessel); } catch { db = null; }
      if (e instanceof TypeError) throw fehler("Keine Verbindung. Es wurde nichts gespeichert.", "netz");
      throw e;
    }
  }
  function hauptpasswortAendern(alt, neu) {
    const lauf = kette.then(async () => {
      const f = await holen();
      if (!f) throw fehler("Der Tresor wurde im OneDrive nicht gefunden.");
      const d = await entschluesseln(f.bytes, K.ProtectedValue.fromString(alt)), pv = K.ProtectedValue.fromString(neu);
      await d.credentials.setPassword(pv);
      d.meta.keyChanged = new Date(); verschluesselungSetzen(d);
      const b = await packen(d, pv);
      await sichern(f.bytes);
      let m;
      try { m = await ruf(`${url(DATEI)}:/content`, { method: "PUT", body: b, headers: { ...BIN, "If-Match": f.etag } }); }
      catch (e) { throw e.art === "konflikt" ? fehler("Gerade hat ein anderes Gerät gespeichert. Bitte noch einmal versuchen.") : e; }
      if (!m) throw fehler("Der Tresor wurde im OneDrive nicht gefunden.");
      d.removeLocalEditState(); db = d; bytes = b; etag = m.eTag; schluessel = pv;
    });
    kette = lauf.catch(() => {});
    return lauf;
  }

  /* ---------- Einträge ---------- */
  const text = (v) => (v instanceof K.ProtectedValue ? v.getText() : v || "");
  const korb = () => (db.meta.recycleBinUuid && !db.meta.recycleBinUuid.empty ? db.getGroup(db.meta.recycleBinUuid) : undefined);
  function imKorb(e) { const k = korb(); for (let g = e.parentGroup; g; g = g.parentGroup) if (g === k) return true; return false; }
  function finden(id) { for (const e of db.getDefaultGroup().allEntries()) if (e.uuid.id === id) return e; throw fehler("Der Eintrag wurde inzwischen gelöscht."); }
  const alsObjekt = (e) => ({ id: e.uuid.id, titel: text(e.fields.get("Title")), nutzer: text(e.fields.get("UserName")), url: text(e.fields.get("URL")), notiz: text(e.fields.get("Notes")),
    bereich: e.parentGroup?.name || "", bereichId: e.parentGroup?.uuid.id || "", geloescht: imKorb(e), geaendert: e.times.lastModTime || null });
  // Liste ohne Passwörter; das Passwort wird erst beim Ansehen oder Kopieren geholt
  const liste = () => [...db.getDefaultGroup().allEntries()].map(alsObjekt).sort((a, b) => a.titel.localeCompare(b.titel, "de"));
  const passwort = (id) => text(finden(id).fields.get("Password"));
  const verlauf = (id) => finden(id).history.map((h) => ({ zeit: h.times.lastModTime, passwort: text(h.fields.get("Password")) })).reverse()
    .filter((h, i, a) => h.passwort && h.passwort !== passwort(id) && a.findIndex((x) => x.passwort === h.passwort) === i);
  function bereiche() { const k = korb(); return [...db.getDefaultGroup().allGroups()].filter((g) => { for (let x = g; x; x = x.parentGroup) if (x === k) return false; return true; }).map((g) => ({ id: g.uuid.id, name: g.name || "Allgemein" })); }
  function felderSetzen(e, w) {
    e.fields.set("Title", w.titel); e.fields.set("UserName", w.nutzer || ""); e.fields.set("URL", w.url || ""); e.fields.set("Notes", w.notiz || "");
    e.fields.set("Password", K.ProtectedValue.fromString(w.passwort || ""));
  }
  const speichern = (id, w) => aendern((d) => {
    const g = d.getGroup(w.bereichId) || d.getDefaultGroup();
    if (!id) { const e = d.createEntry(g); felderSetzen(e, w); e.times.update(); return e.uuid.id; }
    const e = finden(id);
    e.pushHistory(); felderSetzen(e, w); e.times.update();
    if (e.parentGroup !== g) d.move(e, g);
    return id;
  });
  const loeschen = (id) => aendern((d) => { d.remove(finden(id)); });
  const zurueckholen = (id) => aendern((d) => { d.move(finden(id), d.getDefaultGroup()); });
  // Übernahme aus einer Tabelle; genau gleiche Einträge (Name, Benutzer, Passwort) werden übersprungen
  const uebernehmen = (neue) => aendern((d) => {
    const schl = (t, n, p) => JSON.stringify([t.toLowerCase(), n.toLowerCase(), p]);
    const da = new Set(liste().filter((x) => !x.geloescht).map((x) => schl(x.titel, x.nutzer, passwort(x.id))));
    let dazu = 0, doppelt = 0;
    for (const w of neue) {
      const s = schl(w.titel, w.nutzer, w.passwort);
      if (da.has(s)) { doppelt++; continue; }
      da.add(s);
      const name = w.bereich.trim();
      const g = name ? bereiche().find((b) => b.name.toLowerCase() === name.toLowerCase()) : null;
      const ziel = g ? d.getGroup(g.id) : name ? d.createGroup(d.getDefaultGroup(), name) : d.getDefaultGroup();
      const e = d.createEntry(ziel); felderSetzen(e, w); e.times.update(); dazu++;
    }
    return { dazu, doppelt };
  });
  // Schwachstellen: mehrfach benutzt oder kurz. Reine PINs (bis 8 Ziffern) sind keine frei gewählten Passwörter.
  function pruefen() {
    const alle = liste().filter((e) => !e.geloescht), nach = new Map(), funde = new Map();
    for (const e of alle) {
      const p = passwort(e.id);
      if (!p || /^\d{1,8}$/.test(p)) continue;
      if (!nach.has(p)) nach.set(p, []);
      nach.get(p).push(e.id);
      if (p.length < 10) funde.set(e.id, ["kurz"]);
    }
    for (const ids of nach.values()) if (ids.length > 1) for (const id of ids) funde.set(id, [...(funde.get(id) || []), `${ids.length}-mal benutzt`]);
    return funde;
  }

  /* ---------- Passwörter erzeugen (Zufall des Geräts, ohne Verzerrung) ---------- */
  function zufall(n) { const max = Math.floor(2 ** 32 / n) * n, a = new Uint32Array(1); do crypto.getRandomValues(a); while (a[0] >= max); return a[0] % n; }
  function erzeugen(laenge = 20, sonder = true) {
    const arten = ["abcdefghijkmnpqrstuvwxyz", "ABCDEFGHJKLMNPQRSTUVWXYZ", "23456789", ...(sonder ? ["!#%+-=?_.:"] : [])], alle = arten.join("");
    for (;;) { const p = Array.from({ length: laenge }, () => alle[zufall(alle.length)]).join(""); if (arten.every((a) => [...p].some((c) => a.includes(c)))) return p; }
  }
  // Hauptpasswort: 4 × 4 gut lesbare Zeichen, rund 79 Bit, von Hand abschreibbar
  function hauptpasswortVorschlag() { const z = "abcdefghjkmnpqrstuvwxyz23456789"; return Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => z[zufall(z.length)]).join("")).join("-"); }

  return { vorhanden: async () => { await ortKlar(); return !!(await ruf(`${url(DATEI)}?$select=id`)); }, anlegen, oeffnen, hauptpasswortAendern, offen: () => !!db,
    liste, passwort, verlauf, bereiche, speichern, loeschen, zurueckholen, uebernehmen, pruefen, erzeugen, hauptpasswortVorschlag, ort: () => ORDNER.pfad(DATEI) };
})();
